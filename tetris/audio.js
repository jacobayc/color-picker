/**
 * TE-84 Tactile Blocks — Procedural Web Audio Engine
 * Zero external assets: crisp electro-mechanical SFX & lookahead chiptune BGM.
 */

const NOTE_FREQ = (() => {
  const names = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B'];
  const map = { R: 0 };
  for (let oct = 1; oct <= 7; oct++) {
    for (let i = 0; i < 12; i++) {
      const midi = (oct + 1) * 12 + i;
      map[`${names[i]}${oct}`] = 440 * Math.pow(2, (midi - 69) / 12);
    }
  }
  return map;
})();

// Korobeiniki-inspired high-energy arcade arrangement (32 bars = 128 16th steps / 64 8th steps)
// Stored as [note, durationIn8ths]
const BGM_MELODY = [
  ['E5', 2], ['B4', 1], ['C5', 1], ['D5', 2], ['C5', 1], ['B4', 1],
  ['A4', 2], ['A4', 1], ['C5', 1], ['E5', 2], ['D5', 1], ['C5', 1],
  ['B4', 3], ['C5', 1], ['D5', 2], ['E5', 2],
  ['C5', 2], ['A4', 2], ['A4', 4],

  ['R', 1], ['D5', 2], ['F5', 1], ['A5', 2], ['G5', 1], ['F5', 1],
  ['E5', 3], ['C5', 1], ['E5', 2], ['D5', 1], ['C5', 1],
  ['B4', 2], ['B4', 1], ['C5', 1], ['D5', 2], ['E5', 2],
  ['C5', 2], ['A4', 2], ['A4', 4],

  // B-section (lush synth contrast)
  ['E5', 4], ['C5', 4], ['D5', 4], ['B4', 4],
  ['C5', 4], ['A4', 4], ['G#4', 4], ['B4', 4],
  ['E5', 4], ['C5', 4], ['D5', 4], ['B4', 4],
  ['C5', 2], ['E5', 2], ['A5', 4], ['G#5', 8],
];

const BGM_BASS = [
  ['E2', 1], ['E3', 1], ['E2', 1], ['E3', 1], ['E2', 1], ['E3', 1], ['E2', 1], ['E3', 1],
  ['A2', 1], ['A3', 1], ['A2', 1], ['A3', 1], ['A2', 1], ['A3', 1], ['A2', 1], ['A3', 1],
  ['G#2', 1], ['G#3', 1], ['G#2', 1], ['G#3', 1], ['E2', 1], ['E3', 1], ['E2', 1], ['E3', 1],
  ['A2', 1], ['A3', 1], ['A2', 1], ['A3', 1], ['A2', 1], ['E3', 1], ['A2', 1], ['B2', 1],

  ['D2', 1], ['D3', 1], ['D2', 1], ['D3', 1], ['D2', 1], ['D3', 1], ['D2', 1], ['D3', 1],
  ['C2', 1], ['C3', 1], ['C2', 1], ['C3', 1], ['C2', 1], ['C3', 1], ['C2', 1], ['C3', 1],
  ['G#2', 1], ['G#3', 1], ['G#2', 1], ['G#3', 1], ['E2', 1], ['E3', 1], ['E2', 1], ['E3', 1],
  ['A2', 1], ['A3', 1], ['A2', 1], ['A3', 1], ['A2', 1], ['A3', 1], ['A2', 1], ['R', 1],

  ['A2', 2], ['A3', 2], ['A2', 2], ['A3', 2], ['E2', 2], ['E3', 2], ['E2', 2], ['E3', 2],
  ['A2', 2], ['A3', 2], ['A2', 2], ['A3', 2], ['E2', 2], ['E3', 2], ['E2', 2], ['G#2', 2],
  ['A2', 2], ['A3', 2], ['A2', 2], ['A3', 2], ['E2', 2], ['E3', 2], ['E2', 2], ['E3', 2],
  ['A2', 2], ['A3', 2], ['A2', 2], ['A3', 2], ['E2', 2], ['E3', 2], ['G#2', 2], ['B2', 2],
];

function flattenSequence(seq) {
  const out = [];
  for (const [note, len] of seq) {
    out.push({ freq: NOTE_FREQ[note] || 0, len });
    for (let i = 1; i < len; i++) {
      out.push({ freq: 0, len: 0 });
    }
  }
  return out;
}

export class TetrisAudio {
  constructor({ sfxEnabled = true, bgmEnabled = true } = {}) {
    this.sfxEnabled = sfxEnabled;
    this.bgmEnabled = bgmEnabled;
    this.ctx = null;
    this.masterGain = null;
    this.sfxGain = null;
    this.bgmGain = null;
    this.noiseBuffer = null;

    this.melodySteps = flattenSequence(BGM_MELODY);
    this.bassSteps = flattenSequence(BGM_BASS);
    this.totalSteps = this.melodySteps.length;

    this.bgmPlaying = false;
    this.bgmTimer = null;
    this.nextNoteTime = 0;
    this.stepIndex = 0;
    this.baseBpm = 136;
    this.targetBpm = 136;
    this.currentBpm = 136;
    this.isDanger = false;
    this.lastSoftDropAt = 0;
    this.lastMoveAt = 0;
  }

  unlock() {
    if (!this.ctx) {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return false;
      this.ctx = new AC();

      this.masterGain = this.ctx.createGain();
      this.masterGain.gain.value = 0.72;
      this.masterGain.connect(this.ctx.destination);

      this.sfxGain = this.ctx.createGain();
      this.sfxGain.gain.value = this.sfxEnabled ? 0.85 : 0;
      this.sfxGain.connect(this.masterGain);

      this.bgmGain = this.ctx.createGain();
      this.bgmGain.gain.value = this.bgmEnabled ? 0.24 : 0;
      this.bgmGain.connect(this.masterGain);

      this.noiseBuffer = this._createNoiseBuffer();
    }
    if (this.ctx.state === 'suspended') {
      this.ctx.resume().catch(() => {});
    }
    return true;
  }

  _createNoiseBuffer() {
    const sampleRate = this.ctx.sampleRate;
    const length = sampleRate * 0.5;
    const buffer = this.ctx.createBuffer(1, length, sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < length; i++) {
      data[i] = Math.random() * 2 - 1;
    }
    return buffer;
  }

  setSfxEnabled(enabled) {
    this.sfxEnabled = Boolean(enabled);
    if (this.sfxGain && this.ctx) {
      this.sfxGain.gain.setTargetAtTime(this.sfxEnabled ? 0.85 : 0, this.ctx.currentTime, 0.02);
    }
  }

  setBgmEnabled(enabled) {
    this.bgmEnabled = Boolean(enabled);
    if (this.bgmGain && this.ctx) {
      this.bgmGain.gain.setTargetAtTime(this.bgmEnabled ? 0.24 : 0, this.ctx.currentTime, 0.04);
    }
    if (!this.bgmEnabled) {
      this._stopScheduler();
    } else if (this.bgmPlaying) {
      this._startScheduler();
    }
  }

  setUrgency(level = 1, isDanger = false, isFever = false) {
    this.isDanger = Boolean(isDanger);
    const levelBoost = Math.min(20, Math.max(0, (level - 1) * 2.2));
    const dangerFactor = this.isDanger ? 1.18 : 1.0;
    const feverBoost = isFever ? 10 : 0;
    this.targetBpm = Math.min(198, (this.baseBpm + levelBoost + feverBoost) * dangerFactor);
  }

  startBgm(reset = false) {
    this.bgmPlaying = true;
    if (reset) {
      this.stepIndex = 0;
    }
    if (!this.bgmEnabled) return;
    if (!this.unlock()) return;
    this._startScheduler();
  }

  stopBgm() {
    this.bgmPlaying = false;
    this._stopScheduler();
  }

  _startScheduler() {
    if (this.bgmTimer || !this.ctx || !this.bgmEnabled) return;
    this.nextNoteTime = Math.max(this.ctx.currentTime + 0.04, this.nextNoteTime);
    this.bgmTimer = window.setInterval(() => this._scheduleLoop(), 25);
  }

  _stopScheduler() {
    if (this.bgmTimer) {
      window.clearInterval(this.bgmTimer);
      this.bgmTimer = null;
    }
  }

  _scheduleLoop() {
    if (!this.ctx || !this.bgmPlaying || !this.bgmEnabled) return;
    const scheduleAhead = 0.12;
    while (this.nextNoteTime < this.ctx.currentTime + scheduleAhead) {
      // Smoothly glide BPM
      this.currentBpm += (this.targetBpm - this.currentBpm) * 0.16;
      const eighthDur = 60 / this.currentBpm / 2;

      this._scheduleBgmStep(this.stepIndex, this.nextNoteTime, eighthDur);
      this.nextNoteTime += eighthDur;
      this.stepIndex = (this.stepIndex + 1) % this.totalSteps;
    }
  }

  _scheduleBgmStep(idx, t, eighthDur) {
    const mel = this.melodySteps[idx];
    const bass = this.bassSteps[idx % this.bassSteps.length];

    // Lead melody (filtered square / pulse warmth)
    if (mel && mel.freq > 0) {
      const dur = Math.max(0.06, mel.len * eighthDur * 0.88);
      const osc = this.ctx.createOscillator();
      const filter = this.ctx.createBiquadFilter();
      const gain = this.ctx.createGain();
      osc.type = 'square';
      osc.frequency.setValueAtTime(mel.freq, t);
      filter.type = 'lowpass';
      filter.frequency.setValueAtTime(this.isDanger ? 2600 : 1950, t);
      gain.gain.setValueAtTime(0.0001, t);
      gain.gain.linearRampToValueAtTime(0.28, t + 0.008);
      gain.gain.exponentialRampToValueAtTime(0.001, t + dur);
      osc.connect(filter);
      filter.connect(gain);
      gain.connect(this.bgmGain);
      osc.start(t);
      osc.stop(t + dur + 0.02);
    }

    // Bass (punchy triangle)
    if (bass && bass.freq > 0) {
      const dur = Math.max(0.07, bass.len * eighthDur * 0.82);
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(bass.freq, t);
      gain.gain.setValueAtTime(0.0001, t);
      gain.gain.linearRampToValueAtTime(0.45, t + 0.006);
      gain.gain.exponentialRampToValueAtTime(0.001, t + dur);
      osc.connect(gain);
      gain.connect(this.bgmGain);
      osc.start(t);
      osc.stop(t + dur + 0.02);
    }

    // Percussion groove: kick on even beats, crisp hat on offbeats
    const beatPos = idx % 8;
    if (beatPos === 0 || beatPos === 4) {
      this._scheduleKick(t, this.bgmGain, 0.34);
    }
    if (beatPos === 2 || beatPos === 6 || (this.isDanger && beatPos % 2 === 1)) {
      this._scheduleHat(t, this.bgmGain, beatPos % 2 === 1 ? 0.06 : 0.11);
    }
  }

  _scheduleKick(t, dest, vol) {
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(128, t);
    osc.frequency.exponentialRampToValueAtTime(42, t + 0.09);
    gain.gain.setValueAtTime(vol, t);
    gain.gain.exponentialRampToValueAtTime(0.001, t + 0.11);
    osc.connect(gain);
    gain.connect(dest);
    osc.start(t);
    osc.stop(t + 0.12);
  }

  _scheduleHat(t, dest, vol) {
    if (!this.noiseBuffer) return;
    const src = this.ctx.createBufferSource();
    src.buffer = this.noiseBuffer;
    const filter = this.ctx.createBiquadFilter();
    filter.type = 'highpass';
    filter.frequency.value = 6500;
    const gain = this.ctx.createGain();
    gain.gain.setValueAtTime(vol, t);
    gain.gain.exponentialRampToValueAtTime(0.001, t + 0.04);
    src.connect(filter);
    filter.connect(gain);
    gain.connect(dest);
    src.start(t);
    src.stop(t + 0.045);
  }

  _canSfx() {
    if (!this.sfxEnabled) return false;
    return this.unlock();
  }

  move() {
    if (!this._canSfx()) return;
    const now = performance.now();
    if (now - this.lastMoveAt < 26) return;
    this.lastMoveAt = now;

    const t = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const filter = this.ctx.createBiquadFilter();
    const gain = this.ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(340, t);
    osc.frequency.exponentialRampToValueAtTime(210, t + 0.022);
    filter.type = 'bandpass';
    filter.frequency.value = 900;
    gain.gain.setValueAtTime(0.16, t);
    gain.gain.exponentialRampToValueAtTime(0.001, t + 0.028);
    osc.connect(filter);
    filter.connect(gain);
    gain.connect(this.sfxGain);
    osc.start(t);
    osc.stop(t + 0.032);
  }

  rotate(is180 = false) {
    if (!this._canSfx()) return;
    const t = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = 'sine';
    const base = is180 ? 520 : 420;
    osc.frequency.setValueAtTime(base, t);
    osc.frequency.exponentialRampToValueAtTime(base * 1.45, t + 0.045);
    gain.gain.setValueAtTime(0.18, t);
    gain.gain.exponentialRampToValueAtTime(0.001, t + 0.06);
    osc.connect(gain);
    gain.connect(this.sfxGain);
    osc.start(t);
    osc.stop(t + 0.065);
  }

  softDrop() {
    if (!this._canSfx()) return;
    const now = performance.now();
    if (now - this.lastSoftDropAt < 48) return;
    this.lastSoftDropAt = now;

    const t = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(190, t);
    osc.frequency.exponentialRampToValueAtTime(120, t + 0.026);
    gain.gain.setValueAtTime(0.09, t);
    gain.gain.exponentialRampToValueAtTime(0.001, t + 0.03);
    osc.connect(gain);
    gain.connect(this.sfxGain);
    osc.start(t);
    osc.stop(t + 0.035);
  }

  hardDrop(distance = 0) {
    if (!this._canSfx()) return;
    const t = this.ctx.currentTime;
    const impact = Math.min(1, 0.45 + distance * 0.04);

    // Punchy sub thump
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(145, t);
    osc.frequency.exponentialRampToValueAtTime(42, t + 0.095);
    gain.gain.setValueAtTime(0.42 * impact, t);
    gain.gain.exponentialRampToValueAtTime(0.001, t + 0.11);
    osc.connect(gain);
    gain.connect(this.sfxGain);
    osc.start(t);
    osc.stop(t + 0.12);

    // Tactile plastic snap noise
    if (this.noiseBuffer) {
      const src = this.ctx.createBufferSource();
      src.buffer = this.noiseBuffer;
      const filter = this.ctx.createBiquadFilter();
      filter.type = 'bandpass';
      filter.frequency.value = 1800;
      filter.Q.value = 1.2;
      const ng = this.ctx.createGain();
      ng.gain.setValueAtTime(0.18 * impact, t);
      ng.gain.exponentialRampToValueAtTime(0.001, t + 0.038);
      src.connect(filter);
      filter.connect(ng);
      ng.connect(this.sfxGain);
      src.start(t);
      src.stop(t + 0.042);
    }
  }

  lock() {
    if (!this._canSfx()) return;
    const t = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = 'square';
    osc.frequency.setValueAtTime(150, t);
    osc.frequency.exponentialRampToValueAtTime(75, t + 0.035);
    gain.gain.setValueAtTime(0.09, t);
    gain.gain.exponentialRampToValueAtTime(0.001, t + 0.04);
    osc.connect(gain);
    gain.connect(this.sfxGain);
    osc.start(t);
    osc.stop(t + 0.045);
  }

  hold() {
    if (!this._canSfx()) return;
    const t = this.ctx.currentTime;
    [360, 540].forEach((freq, i) => {
      const start = t + i * 0.032;
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(freq, start);
      gain.gain.setValueAtTime(0.16, start);
      gain.gain.exponentialRampToValueAtTime(0.001, start + 0.055);
      osc.connect(gain);
      gain.connect(this.sfxGain);
      osc.start(start);
      osc.stop(start + 0.06);
    });
  }

  clear({ lines = 1, combo = 0, tSpin = false, b2b = false, perfectClear = false, fever = false } = {}) {
    if (!this._canSfx()) return;
    const t = this.ctx.currentTime;
    const comboMult = Math.pow(2, Math.min(combo, 12) / 12);
    const feverMult = fever ? 1.122 : 1.0;
    const mult = comboMult * feverMult;

    if (perfectClear) {
      const notes = [523.25, 659.25, 783.99, 1046.5, 1318.5, 1567.98];
      notes.forEach((f, i) => {
        this._tone(f * feverMult, t + i * 0.055, 0.24, 'triangle', 0.26);
        this._tone(f * 0.5 * feverMult, t + i * 0.055, 0.24, 'sawtooth', 0.08);
      });
      return;
    }

    if (tSpin) {
      const base = [440, 554.37, 659.25, 880];
      base.slice(0, Math.min(4, lines + 2)).forEach((f, i) => {
        const s = t + i * 0.04;
        this._tone(f * mult, s, 0.19, 'sawtooth', 0.13);
        this._tone(f * 1.5 * mult, s, 0.14, 'sine', 0.11);
      });
      return;
    }

    if (lines >= 4) {
      const fanfare = [523.25, 659.25, 783.99, 1046.5];
      fanfare.forEach((f, i) => {
        const s = t + i * 0.048;
        this._tone(f * mult, s, 0.26, 'sawtooth', 0.15);
        this._tone(f * mult * 0.5, s, 0.26, 'triangle', 0.18);
      });
      if (b2b) {
        this._tone(1318.5 * feverMult, t + 0.22, 0.28, 'sine', 0.18);
      }
      return;
    }

    const chord =
      lines === 3 ? [493.88, 622.25, 739.99] :
      lines === 2 ? [440, 554.37, 659.25] :
      [392, 493.88];
    chord.forEach((f, i) => {
      this._tone(f * mult, t + i * 0.036, 0.14 + lines * 0.03, 'triangle', 0.21);
    });
  }

  _tone(freq, start, dur, type = 'triangle', vol = 0.2) {
    const osc = this.ctx.createOscillator();
    const filter = this.ctx.createBiquadFilter();
    const gain = this.ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, start);
    filter.type = 'lowpass';
    filter.frequency.value = type === 'sawtooth' ? 2400 : 4800;
    gain.gain.setValueAtTime(0.0001, start);
    gain.gain.linearRampToValueAtTime(vol, start + 0.01);
    gain.gain.exponentialRampToValueAtTime(0.001, start + dur);
    osc.connect(filter);
    filter.connect(gain);
    gain.connect(this.sfxGain);
    osc.start(start);
    osc.stop(start + dur + 0.02);
  }

  feverStart() {
    if (!this._canSfx()) return;
    const t = this.ctx.currentTime;
    const notes = [392, 493.88, 587.33, 783.99, 987.77];
    notes.forEach((f, i) => {
      this._tone(f, t + i * 0.042, 0.22, 'sawtooth', 0.13);
      this._tone(f * 2, t + i * 0.042, 0.16, 'sine', 0.09);
    });
  }

  levelUp() {
    if (!this._canSfx()) return;
    const t = this.ctx.currentTime;
    [523.25, 659.25, 783.99].forEach((f, i) => {
      this._tone(f, t + i * 0.06, 0.18, 'triangle', 0.18);
    });
  }

  coreBreak() {
    if (!this._canSfx()) return;
    const t = this.ctx.currentTime;
    [587.33, 739.99, 880, 1174.66].forEach((f, i) => {
      this._tone(f, t + i * 0.05, 0.28, 'triangle', 0.24);
      this._tone(f * 1.5, t + i * 0.05, 0.2, 'sine', 0.1);
    });
  }

  garbageWarn() {
    if (!this._canSfx()) return;
    const t = this.ctx.currentTime;
    this._tone(210, t, 0.08, 'square', 0.08);
  }

  garbageRise() {
    if (!this._canSfx()) return;
    const t = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(92, t);
    osc.frequency.linearRampToValueAtTime(140, t + 0.12);
    gain.gain.setValueAtTime(0.18, t);
    gain.gain.exponentialRampToValueAtTime(0.001, t + 0.14);
    osc.connect(gain);
    gain.connect(this.sfxGain);
    osc.start(t);
    osc.stop(t + 0.15);
  }

  gameOver() {
    if (!this._canSfx()) return;
    const t = this.ctx.currentTime;
    [392, 349.23, 311.13, 261.63, 196].forEach((f, i) => {
      this._tone(f, t + i * 0.085, 0.24, 'sawtooth', 0.12);
    });
  }

  finish() {
    if (!this._canSfx()) return;
    const t = this.ctx.currentTime;
    [523.25, 659.25, 783.99, 1046.5, 783.99, 1046.5].forEach((f, i) => {
      const dur = i === 5 ? 0.42 : 0.11;
      const offset = [0, 0.08, 0.16, 0.24, 0.36, 0.44][i];
      this._tone(f, t + offset, dur, 'triangle', 0.24);
    });
  }
}
