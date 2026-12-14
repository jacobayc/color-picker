/**
 * Pure Web Audio API original winter carol synthesizer (music-box celesta,
 * warm 3/4 waltz harp accompaniment, soft winter pad, and delicate chimes).
 * Muted by default; activates cleanly upon user interaction.
 */
export class WinterAudio {
  constructor() {
    this.ctx = null;
    this.enabled = false;
    this.masterGain = null;
    this.delayNode = null;
    this.schedulerTimer = null;
    this.nextStepTime = 0;
    this.currentStep = 0;

    // 3/4 cozy winter waltz at ~104 BPM -> 1 eighth-note step = 0.288s
    // 6 steps per bar, 16 bars = 96 steps seamless original carol loop
    this.stepDuration = 0.288;
    this.loopSteps = 96;

    this._initScore();
  }

  _initScore() {
    // Note frequency helper (MIDI -> Hz)
    const m = (midi) => 440 * Math.pow(2, (midi - 69) / 12);

    // Original 16-bar 3/4 Winter Carol melody (F major / D minor warm festive feel)
    // Each entry: [stepIndex (0..95), midiNote, durationInSteps, velocity]
    this.melodyEvents = [
      // Bar 1 (Fmaj7): gentle rising motif
      [0, 69, 2, 0.85],   // A4
      [2, 72, 1, 0.72],   // C5
      [3, 74, 2, 0.82],   // D5
      [5, 72, 1, 0.68],   // C5
      // Bar 2 (Dm7)
      [6, 77, 3, 0.9],    // F5
      [9, 76, 2, 0.78],   // E5
      [11, 74, 1, 0.68],  // D5
      // Bar 3 (Bbmaj7)
      [12, 72, 2, 0.82],  // C5
      [14, 70, 1, 0.7],   // Bb4
      [15, 69, 2, 0.78],  // A4
      [17, 67, 1, 0.65],  // G4
      // Bar 4 (C7sus4 -> C7)
      [18, 67, 4, 0.82],  // G4
      [22, 72, 2, 0.7],   // C5 pickup

      // Bar 5 (Fmaj7): playful answer
      [24, 69, 2, 0.85],  // A4
      [26, 72, 1, 0.72],  // C5
      [27, 74, 2, 0.85],  // D5
      [29, 76, 1, 0.75],  // E5
      // Bar 6 (Am7)
      [30, 77, 3, 0.92],  // F5
      [33, 79, 2, 0.84],  // G5
      [35, 77, 1, 0.72],  // F5
      // Bar 7 (Gm7 -> C7)
      [36, 76, 2, 0.82],  // E5
      [38, 74, 1, 0.72],  // D5
      [39, 72, 2, 0.8],   // C5
      [41, 70, 1, 0.68],  // Bb4
      // Bar 8 (Fmaj7 resolution)
      [42, 69, 5, 0.86],  // A4

      // Bar 9 (Bbmaj7): B-section luminous winter lift
      [48, 74, 2, 0.86],  // D5
      [50, 77, 1, 0.76],  // F5
      [51, 81, 2, 0.92],  // A5
      [53, 79, 1, 0.78],  // G5
      // Bar 10 (F/A)
      [54, 77, 3, 0.88],  // F5
      [57, 72, 2, 0.76],  // C5
      [59, 74, 1, 0.7],   // D5
      // Bar 11 (Gm7)
      [60, 76, 2, 0.84],  // E5
      [62, 74, 1, 0.74],  // D5
      [63, 72, 2, 0.8],   // C5
      [65, 70, 1, 0.7],   // Bb4
      // Bar 12 (C9)
      [66, 72, 4, 0.85],  // C5
      [70, 74, 2, 0.72],  // D5

      // Bar 13 (Dm7): warm nostalgic return
      [72, 77, 2, 0.88],  // F5
      [74, 76, 1, 0.75],  // E5
      [75, 74, 2, 0.82],  // D5
      [77, 72, 1, 0.72],  // C5
      // Bar 14 (Bbmaj7)
      [78, 74, 2, 0.82],  // D5
      [80, 72, 1, 0.72],  // C5
      [81, 70, 2, 0.78],  // Bb4
      [83, 69, 1, 0.7],   // A4
      // Bar 15 (Gm7 -> C7)
      [84, 67, 2, 0.78],  // G4
      [86, 69, 1, 0.72],  // A4
      [87, 70, 2, 0.8],   // Bb4
      [89, 72, 1, 0.76],  // C5
      // Bar 16 (Fmaj7 warm home)
      [90, 69, 2, 0.78],  // A4
      [92, 65, 4, 0.84],  // F4
    ].map(([step, midi, dur, vel]) => ({ step, freq: m(midi), dur, vel }));

    // 16-bar 3/4 waltz bass & harp arpeggio chords (1 chord per bar)
    const chords = [
      [53, 60, 64, 69], // Bar 1: Fmaj7
      [50, 57, 60, 65], // Bar 2: Dm7
      [46, 53, 57, 62], // Bar 3: Bbmaj7
      [48, 55, 58, 64], // Bar 4: C7
      [53, 60, 65, 69], // Bar 5: F
      [45, 52, 57, 60], // Bar 6: Am7
      [43, 50, 55, 58], // Bar 7: Gm7
      [53, 60, 65, 69], // Bar 8: F
      [46, 53, 58, 62], // Bar 9: Bb
      [45, 53, 60, 65], // Bar 10: F/A
      [43, 50, 55, 58], // Bar 11: Gm7
      [48, 55, 60, 64], // Bar 12: C
      [50, 57, 62, 65], // Bar 13: Dm
      [46, 53, 58, 62], // Bar 14: Bb
      [43, 50, 55, 58], // Bar 15: Gm7
      [53, 60, 65, 69], // Bar 16: F
    ];

    this.harpEvents = [];
    chords.forEach((chord, bar) => {
      const baseStep = bar * 6;
      // 3/4 waltz arpeggio pattern: Bass (beat 1) -> Mid (beat 2) -> Upper (beat 3)
      this.harpEvents.push({ step: baseStep + 0, freq: m(chord[0]), dur: 4.5, vel: 0.72, isBass: true });
      this.harpEvents.push({ step: baseStep + 2, freq: m(chord[1]), dur: 2.5, vel: 0.45, isBass: false });
      this.harpEvents.push({ step: baseStep + 3, freq: m(chord[2]), dur: 2.2, vel: 0.42, isBass: false });
      this.harpEvents.push({ step: baseStep + 4, freq: m(chord[3]), dur: 2.5, vel: 0.46, isBass: false });
    });

    // Index events by step for O(1) lookup in scheduler
    this.melodyByStep = new Map();
    for (const ev of this.melodyEvents) {
      if (!this.melodyByStep.has(ev.step)) this.melodyByStep.set(ev.step, []);
      this.melodyByStep.get(ev.step).push(ev);
    }
    this.harpByStep = new Map();
    for (const ev of this.harpEvents) {
      if (!this.harpByStep.has(ev.step)) this.harpByStep.set(ev.step, []);
      this.harpByStep.get(ev.step).push(ev);
    }
  }

  _ensureContext() {
    if (!this.ctx) {
      const AudioCtx = window.AudioContext || window.webkitAudioContext;
      if (!AudioCtx) return null;
      this.ctx = new AudioCtx();
    }
    if (this.ctx.state === 'suspended') {
      this.ctx.resume();
    }
    return this.ctx;
  }

  _setupMasterBus() {
    if (this.masterGain || !this.ctx) return;
    const ctx = this.ctx;

    this.masterGain = ctx.createGain();
    this.masterGain.gain.value = 0.0001;
    this.masterGain.connect(ctx.destination);

    // Warm living-room stereo-like echo bus for music-box sparkle
    this.delayNode = ctx.createDelay(1.0);
    this.delayNode.delayTime.value = this.stepDuration * 1.5;

    const feedback = ctx.createGain();
    feedback.gain.value = 0.28;

    const delayFilter = ctx.createBiquadFilter();
    delayFilter.type = 'lowpass';
    delayFilter.frequency.value = 2400;

    const wetGain = ctx.createGain();
    wetGain.gain.value = 0.26;

    this.delayNode.connect(delayFilter);
    delayFilter.connect(feedback);
    feedback.connect(this.delayNode);
    delayFilter.connect(wetGain);
    wetGain.connect(this.masterGain);
  }

  toggle() {
    this.enabled = !this.enabled;
    if (this.enabled) {
      this._ensureContext();
      this._startCarolLoop();
    } else {
      this._stopCarolLoop();
    }
    return this.enabled;
  }

  pauseForBackground() {
    if (!this.enabled) return;
    if (this.schedulerTimer) {
      clearInterval(this.schedulerTimer);
      this.schedulerTimer = null;
    }
    if (this.ctx && this.ctx.state === 'running') {
      this.ctx.suspend().catch(() => {});
    }
  }

  resumeFromBackground() {
    if (!this.enabled || !this.ctx) return;
    if (this.ctx.state === 'suspended') {
      this.ctx.resume().catch(() => {});
    }
    if (!this.schedulerTimer) {
      this._startCarolLoop();
    }
  }

  _startCarolLoop() {
    if (!this.ctx || this.schedulerTimer) return;
    this._setupMasterBus();

    const now = this.ctx.currentTime;
    this.masterGain.gain.cancelScheduledValues(now);
    this.masterGain.gain.setValueAtTime(Math.max(this.masterGain.gain.value, 0.0001), now);
    this.masterGain.gain.linearRampToValueAtTime(0.85, now + 0.6);

    this.currentStep = 0;
    this.nextStepTime = now + 0.08;

    const lookaheadMs = 60;
    const scheduleAheadSec = 0.22;

    this.schedulerTimer = setInterval(() => {
      if (!this.enabled || !this.ctx) return;
      while (this.nextStepTime < this.ctx.currentTime + scheduleAheadSec) {
        this._scheduleStep(this.currentStep, this.nextStepTime);
        this.nextStepTime += this.stepDuration;
        this.currentStep = (this.currentStep + 1) % this.loopSteps;
      }
    }, lookaheadMs);
  }

  _stopCarolLoop() {
    if (this.schedulerTimer) {
      clearInterval(this.schedulerTimer);
      this.schedulerTimer = null;
    }
    if (this.ctx && this.masterGain) {
      const now = this.ctx.currentTime;
      try {
        this.masterGain.gain.cancelScheduledValues(now);
        this.masterGain.gain.setValueAtTime(Math.max(this.masterGain.gain.value, 0.0001), now);
        this.masterGain.gain.exponentialRampToValueAtTime(0.0001, now + 0.45);
      } catch {
        // ignore
      }
    }
  }

  _scheduleStep(step, time) {
    const melodyNotes = this.melodyByStep.get(step);
    if (melodyNotes) {
      for (const n of melodyNotes) {
        this._playCelestaNote(n.freq, time, n.dur * this.stepDuration, n.vel * 0.085);
      }
    }

    const harpNotes = this.harpByStep.get(step);
    if (harpNotes) {
      for (const h of harpNotes) {
        this._playHarpNote(h.freq, time, h.dur * this.stepDuration, h.vel * 0.065, h.isBass);
      }
    }

    // Subtle festive bell shimmer on the first beat of every 2 bars
    if (step % 12 === 0) {
      this._playSleighShimmer(time, 0.016);
    }
  }

  _playCelestaNote(freq, time, dur, vol) {
    const ctx = this.ctx;
    if (!ctx || !this.masterGain) return;

    // Fundamental sine + gentle bell overtone
    const osc1 = ctx.createOscillator();
    const osc2 = ctx.createOscillator();
    osc1.type = 'sine';
    osc2.type = 'triangle';
    osc1.frequency.setValueAtTime(freq, time);
    osc2.frequency.setValueAtTime(freq * 2, time);

    const g1 = ctx.createGain();
    const g2 = ctx.createGain();
    const release = Math.max(0.55, dur * 1.35);

    g1.gain.setValueAtTime(0.0001, time);
    g1.gain.linearRampToValueAtTime(vol, time + 0.012);
    g1.gain.exponentialRampToValueAtTime(0.0001, time + release);

    g2.gain.setValueAtTime(0.0001, time);
    g2.gain.linearRampToValueAtTime(vol * 0.22, time + 0.008);
    g2.gain.exponentialRampToValueAtTime(0.0001, time + Math.min(0.4, release * 0.45));

    osc1.connect(g1);
    osc2.connect(g2);
    g1.connect(this.masterGain);
    g2.connect(this.masterGain);
    if (this.delayNode) g1.connect(this.delayNode);

    osc1.start(time);
    osc2.start(time);
    osc1.stop(time + release + 0.05);
    osc2.stop(time + release + 0.05);
  }

  _playHarpNote(freq, time, dur, vol, isBass) {
    const ctx = this.ctx;
    if (!ctx || !this.masterGain) return;

    const osc = ctx.createOscillator();
    osc.type = isBass ? 'sine' : 'triangle';
    osc.frequency.setValueAtTime(freq, time);

    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(isBass ? 420 : 1200, time);

    const gain = ctx.createGain();
    const release = Math.max(0.65, dur * 1.2);
    gain.gain.setValueAtTime(0.0001, time);
    gain.gain.linearRampToValueAtTime(vol, time + 0.025);
    gain.gain.exponentialRampToValueAtTime(0.0001, time + release);

    osc.connect(filter);
    filter.connect(gain);
    gain.connect(this.masterGain);

    osc.start(time);
    osc.stop(time + release + 0.05);
  }

  _playSleighShimmer(time, vol) {
    const ctx = this.ctx;
    if (!ctx || !this.masterGain) return;

    // Tiny glassy high chime cluster reminiscent of distant winter bells
    const freqs = [2793.83, 3520.0, 4186.01];
    freqs.forEach((f, idx) => {
      const osc = ctx.createOscillator();
      const g = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(f, time + idx * 0.018);
      g.gain.setValueAtTime(0.0001, time + idx * 0.018);
      g.gain.linearRampToValueAtTime(vol * (1 - idx * 0.22), time + idx * 0.018 + 0.008);
      g.gain.exponentialRampToValueAtTime(0.0001, time + idx * 0.018 + 0.32);
      osc.connect(g);
      g.connect(this.masterGain);
      osc.start(time + idx * 0.018);
      osc.stop(time + idx * 0.018 + 0.35);
    });
  }

  playTick(freq = 540, vol = 0.035) {
    if (!this.enabled) return;
    const ctx = this._ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(freq, now);
    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.linearRampToValueAtTime(vol, now + 0.01);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.16);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + 0.18);
  }

  playHangChime() {
    if (!this.enabled) return;
    const ctx = this._ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime;
    const notes = [523.25, 659.25, 783.99, 1046.5];
    notes.forEach((freq, i) => {
      const start = now + i * 0.07;
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(freq, start);
      gain.gain.setValueAtTime(0.0001, start);
      gain.gain.linearRampToValueAtTime(0.055, start + 0.015);
      gain.gain.exponentialRampToValueAtTime(0.0001, start + 0.85);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(start);
      osc.stop(start + 0.9);
    });
  }

  playLightUpCeremony() {
    if (!this.enabled) return;
    const ctx = this._ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime;
    const arp = [261.63, 329.63, 392.0, 493.88, 523.25, 659.25, 783.99, 987.77, 1046.5];
    arp.forEach((freq, i) => {
      const start = now + i * 0.11;
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(freq, start);
      gain.gain.setValueAtTime(0.0001, start);
      gain.gain.linearRampToValueAtTime(0.05, start + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.0001, start + 1.4);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(start);
      osc.stop(start + 1.45);
    });
  }
}
