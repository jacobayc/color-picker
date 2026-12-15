export function createMountainAudio() {
  let ctx = null;
  let unlocked = false;
  let muted = false;

  let masterGain = null;
  let windLowGain = null;
  let windHighGain = null;
  let windLowFilter = null;
  let windHighFilter = null;

  let forestGain = null;
  let turbineGain = null;
  let turbineLfo = null;

  let droneGain = null;
  let droneWashGain = null;
  let droneFilter = null;
  let droneOscs = [];

  let noiseBuffer = null;
  let windPhase = 0;
  let birdTimer = 8;
  let lastStepIdx = null;

  function buildNoiseBuffer(audioCtx) {
    const seconds = 4;
    const len = audioCtx.sampleRate * seconds;
    const buf = audioCtx.createBuffer(1, len, audioCtx.sampleRate);
    const data = buf.getChannelData(0);
    // Smooth pink-ish noise
    let b0 = 0, b1 = 0, b2 = 0, b3 = 0, b4 = 0, b5 = 0, b6 = 0;
    for (let i = 0; i < len; i++) {
      const white = Math.random() * 2 - 1;
      b0 = 0.99886 * b0 + white * 0.0555179;
      b1 = 0.99332 * b1 + white * 0.0750759;
      b2 = 0.96900 * b2 + white * 0.1538520;
      b3 = 0.86650 * b3 + white * 0.3104856;
      b4 = 0.55000 * b4 + white * 0.5329522;
      b5 = -0.7616 * b5 - white * 0.0168980;
      const pink = (b0 + b1 + b2 + b3 + b4 + b5 + b6 + white * 0.5362) * 0.11;
      b6 = white * 0.115926;
      data[i] = Math.max(-0.95, Math.min(0.95, pink));
    }
    return buf;
  }

  function startLoopNoise(audioCtx, filterType, freq, q, gainVal) {
    const src = audioCtx.createBufferSource();
    src.buffer = noiseBuffer;
    src.loop = true;
    const filter = audioCtx.createBiquadFilter();
    filter.type = filterType;
    filter.frequency.value = freq;
    filter.Q.value = q;
    const gain = audioCtx.createGain();
    gain.gain.value = gainVal;
    src.connect(filter);
    filter.connect(gain);
    gain.connect(masterGain);
    src.start(0);
    return { src, filter, gain };
  }

  function initGraph() {
    if (ctx) return;
    const AudioCtx = window.AudioContext || window.webkitAudioContext;
    if (!AudioCtx) return;

    ctx = new AudioCtx();
    noiseBuffer = buildNoiseBuffer(ctx);

    masterGain = ctx.createGain();
    masterGain.gain.value = muted ? 0.0001 : 0.38;
    masterGain.connect(ctx.destination);

    // 1. Alpine Ridge Wind (Low + Breeze layers)
    const wLow = startLoopNoise(ctx, 'bandpass', 240, 0.85, 0.08);
    windLowFilter = wLow.filter;
    windLowGain = wLow.gain;

    const wHigh = startLoopNoise(ctx, 'bandpass', 820, 1.15, 0.03);
    windHighFilter = wHigh.filter;
    windHighGain = wHigh.gain;

    // 2. Daegwallyeong Fir Forest Rustle
    const fLayer = startLoopNoise(ctx, 'bandpass', 1850, 1.25, 0.0);
    forestGain = fLayer.gain;

    // 3. Distant Wind Turbine Rhythmic Whoosh
    const tLayer = startLoopNoise(ctx, 'bandpass', 125, 1.8, 0.0);
    const tModGain = ctx.createGain();
    tModGain.gain.value = 0.0;
    tLayer.gain.disconnect();
    tLayer.gain.gain.value = 0.65;
    tLayer.gain.connect(tModGain);
    tModGain.connect(masterGain);
    turbineGain = tModGain;

    turbineLfo = ctx.createOscillator();
    turbineLfo.frequency.value = 0.44;
    const tLfoAmp = ctx.createGain();
    tLfoAmp.gain.value = 0.025;
    turbineLfo.connect(tLfoAmp);
    tLfoAmp.connect(tLayer.gain.gain);
    turbineLfo.start(0);

    // 4. Quadcopter Drone Prop Hum + Air-Wash
    droneFilter = ctx.createBiquadFilter();
    droneFilter.type = 'lowpass';
    droneFilter.frequency.value = 520;
    droneFilter.Q.value = 1.4;

    droneGain = ctx.createGain();
    droneGain.gain.value = 0.0;
    droneFilter.connect(droneGain);
    droneGain.connect(masterGain);

    const baseFreqs = [152, 158, 165, 171];
    droneOscs = baseFreqs.map((bf, idx) => {
      const osc = ctx.createOscillator();
      osc.type = idx % 2 === 0 ? 'triangle' : 'sine';
      osc.frequency.value = bf;
      const g = ctx.createGain();
      g.gain.value = idx % 2 === 0 ? 0.16 : 0.22;
      osc.connect(g);
      g.connect(droneFilter);
      osc.start(0);
      return { osc, baseFreq: bf };
    });

    const dWash = startLoopNoise(ctx, 'bandpass', 640, 1.2, 0.0);
    droneWashGain = dWash.gain;
  }

  function unlock() {
    if (!ctx) initGraph();
    if (!ctx) return;
    if (ctx.state === 'suspended') {
      ctx.resume().catch(() => {});
    }
    unlocked = true;
    if (masterGain) {
      masterGain.gain.setTargetAtTime(muted ? 0.0001 : 0.38, ctx.currentTime, 0.25);
    }
  }

  function setMuted(nextMuted) {
    muted = Boolean(nextMuted);
    if (!ctx || !masterGain) return;
    if (!muted && ctx.state === 'suspended') {
      ctx.resume().catch(() => {});
    }
    masterGain.gain.setTargetAtTime(muted ? 0.0001 : 0.38, ctx.currentTime, 0.18);
  }

  function isMuted() {
    return muted;
  }

  function triggerFootstep() {
    if (!ctx || !noiseBuffer || muted || ctx.state !== 'running') return;
    const now = ctx.currentTime;

    // 1. Crisp crystalline snow crunch burst (45ms)
    const crunchSrc = ctx.createBufferSource();
    crunchSrc.buffer = noiseBuffer;
    const crunchFilter = ctx.createBiquadFilter();
    crunchFilter.type = 'bandpass';
    crunchFilter.frequency.value = 2500 + Math.random() * 1900;
    crunchFilter.Q.value = 1.6;
    const crunchGain = ctx.createGain();
    crunchGain.gain.setValueAtTime(0.001, now);
    crunchGain.gain.exponentialRampToValueAtTime(0.085, now + 0.008);
    crunchGain.gain.exponentialRampToValueAtTime(0.0008, now + 0.068);
    crunchSrc.connect(crunchFilter);
    crunchFilter.connect(crunchGain);
    crunchGain.connect(masterGain);
    crunchSrc.start(now, Math.random() * 2.5, 0.09);

    // 2. Soft compacted snow pack thud (85ms)
    const thudSrc = ctx.createBufferSource();
    thudSrc.buffer = noiseBuffer;
    const thudFilter = ctx.createBiquadFilter();
    thudFilter.type = 'bandpass';
    thudFilter.frequency.value = 290 + Math.random() * 140;
    thudFilter.Q.value = 1.1;
    const thudGain = ctx.createGain();
    thudGain.gain.setValueAtTime(0.001, now);
    thudGain.gain.exponentialRampToValueAtTime(0.095, now + 0.012);
    thudGain.gain.exponentialRampToValueAtTime(0.0008, now + 0.095);
    thudSrc.connect(thudFilter);
    thudFilter.connect(thudGain);
    thudGain.connect(masterGain);
    thudSrc.start(now, Math.random() * 2.5, 0.11);

    // 3. Trekking pole snow plant tap (24ms)
    const tapSrc = ctx.createBufferSource();
    tapSrc.buffer = noiseBuffer;
    const tapFilter = ctx.createBiquadFilter();
    tapFilter.type = 'bandpass';
    tapFilter.frequency.value = 1750 + Math.random() * 550;
    tapFilter.Q.value = 3.2;
    const tapGain = ctx.createGain();
    tapGain.gain.setValueAtTime(0.001, now + 0.015);
    tapGain.gain.exponentialRampToValueAtTime(0.028, now + 0.022);
    tapGain.gain.exponentialRampToValueAtTime(0.0005, now + 0.055);
    tapSrc.connect(tapFilter);
    tapFilter.connect(tapGain);
    tapGain.connect(masterGain);
    tapSrc.start(now + 0.015, Math.random() * 2.5, 0.06);

    // 4. Occasional very subtle gear / carabiner clink (~35% of steps)
    if (Math.random() < 0.35) {
      const osc = ctx.createOscillator();
      osc.type = 'sine';
      osc.frequency.value = 4150 + Math.random() * 1050;
      const g = ctx.createGain();
      g.gain.setValueAtTime(0.0005, now + 0.02);
      g.gain.exponentialRampToValueAtTime(0.015, now + 0.026);
      g.gain.exponentialRampToValueAtTime(0.0003, now + 0.062);
      osc.connect(g);
      g.connect(masterGain);
      osc.start(now + 0.02);
      osc.stop(now + 0.07);
    }
  }

  function triggerWinterBird() {
    if (!ctx || muted || ctx.state !== 'running') return;
    const now = ctx.currentTime;
    const baseF = 2850 + Math.random() * 550;
    for (let i = 0; i < 2; i++) {
      const t0 = now + i * 0.14;
      const osc = ctx.createOscillator();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(baseF, t0);
      osc.frequency.exponentialRampToValueAtTime(baseF * 1.18, t0 + 0.07);
      const g = ctx.createGain();
      g.gain.setValueAtTime(0.0003, t0);
      g.gain.exponentialRampToValueAtTime(0.022, t0 + 0.025);
      g.gain.exponentialRampToValueAtTime(0.0003, t0 + 0.11);
      osc.connect(g);
      g.connect(masterGain);
      osc.start(t0);
      osc.stop(t0 + 0.12);
    }
  }

  function update(state, dt = 0.016) {
    if (!ctx || !unlocked || !state || ctx.state !== 'running') return;
    const safeDt = Math.min(dt, 0.1);
    const now = ctx.currentTime;

    windPhase += safeDt * 0.52;
    const gust = 0.65 + 0.25 * Math.sin(windPhase) + 0.15 * Math.cos(windPhase * 1.63);

    // Ridge exposure weight (higher near summit/turbine ridge, sheltered in parkji/forest)
    const ridgeFactor = state.z < -40 ? 1.0 : state.z < 60 ? 0.52 : 0.35;
    const altFactor = Math.min(1.4, Math.max(0.5, (state.y - 45) / 65));
    const modeWindScale = state.mode === 'drone' ? 0.42 : 1.0;

    windLowGain.gain.setTargetAtTime(0.11 * gust * ridgeFactor * altFactor * modeWindScale, now, 0.25);
    windLowFilter.frequency.setTargetAtTime(210 + 140 * gust * ridgeFactor, now, 0.25);
    windHighGain.gain.setTargetAtTime(0.045 * gust * ridgeFactor * modeWindScale, now, 0.25);
    windHighFilter.frequency.setTargetAtTime(760 + 360 * gust, now, 0.25);

    // Forest pine needle rustle when inside Daegwallyeong Fir Forest (z > 85)
    const forestWeight = state.z > 75 ? Math.min(1, (state.z - 75) / 60) : 0;
    forestGain.gain.setTargetAtTime(0.068 * forestWeight * gust * modeWindScale, now, 0.3);

    // Rare delicate daytime winter forest bird call
    if (forestWeight > 0.5 && (state.starOpacity || 0) < 0.3 && state.mode === 'look360') {
      birdTimer -= safeDt;
      if (birdTimer <= 0) {
        triggerWinterBird();
        birdTimer = 14 + Math.random() * 12;
      }
    }

    // Distant turbine blade whoosh near turbine meadow (z in [-135, -30], |x| < 58)
    const distToMeadow = state.z >= -135 && state.z <= -30 && Math.abs(state.x) < 58 ? 1 - Math.abs(state.x) / 58 : 0;
    turbineGain.gain.setTargetAtTime(0.055 * distToMeadow * (state.mode === 'drone' ? 0.55 : 1), now, 0.35);

    // Snow Footsteps + Pole + Subtle Gear Clink
    if (state.mode === 'look360' && (state.walkBlend || 0) > 0.25) {
      const stepIdx = Math.floor((state.stepPhase || 0) / Math.PI);
      if (lastStepIdx === null) {
        lastStepIdx = stepIdx;
      } else if (stepIdx !== lastStepIdx) {
        lastStepIdx = stepIdx;
        triggerFootstep();
      }
    } else {
      lastStepIdx = null;
    }

    // Quadcopter Drone Hum & Prop Wash
    const isDrone = state.mode === 'drone';
    const throttle = isDrone && state.drone ? state.drone.throttle || 0 : 0;
    if (isDrone) {
      droneGain.gain.setTargetAtTime(0.11 + throttle * 0.14, now, 0.18);
      droneWashGain.gain.setTargetAtTime(0.032 + throttle * 0.055, now, 0.18);
      droneFilter.frequency.setTargetAtTime(480 + throttle * 460, now, 0.12);
      droneOscs.forEach((o) => {
        o.osc.frequency.setTargetAtTime(o.baseFreq * (1 + throttle * 0.28), now, 0.10);
      });
    } else {
      droneGain.gain.setTargetAtTime(0.0, now, 0.22);
      droneWashGain.gain.setTargetAtTime(0.0, now, 0.22);
    }
  }

  return { unlock, setMuted, isMuted, update };
}
