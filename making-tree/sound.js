/**
 * Pure Web Audio API winter chime & gentle ambient pad synthesizer.
 * Muted by default; activates cleanly upon user interaction.
 */
export class WinterAudio {
  constructor() {
    this.ctx = null;
    this.enabled = false;
    this.padGain = null;
    this.padOscs = [];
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

  toggle() {
    this.enabled = !this.enabled;
    if (this.enabled) {
      this._ensureContext();
      this._startAmbientPad();
      this.playTick(660, 0.06);
    } else {
      this._stopAmbientPad();
    }
    return this.enabled;
  }

  _startAmbientPad() {
    if (!this.ctx || this.padOscs.length > 0) return;
    const now = this.ctx.currentTime;
    const master = this.ctx.createGain();
    master.gain.setValueAtTime(0.0001, now);
    master.gain.exponentialRampToValueAtTime(0.032, now + 1.8);

    const filter = this.ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.value = 520;
    filter.connect(master);
    master.connect(this.ctx.destination);

    // Warm Fmaj9 winter night chord
    const freqs = [174.61, 220.0, 261.63, 329.63, 392.0];
    this.padOscs = freqs.map((f, idx) => {
      const osc = this.ctx.createOscillator();
      osc.type = idx % 2 === 0 ? 'sine' : 'triangle';
      osc.frequency.value = f;
      osc.detune.value = (idx - 2) * 3.5;
      const g = this.ctx.createGain();
      g.gain.value = 0.2;
      osc.connect(g);
      g.connect(filter);
      osc.start(now);
      return osc;
    });
    this.padGain = master;
  }

  _stopAmbientPad() {
    if (!this.ctx || !this.padGain) return;
    const now = this.ctx.currentTime;
    try {
      this.padGain.gain.cancelScheduledValues(now);
      this.padGain.gain.setValueAtTime(Math.max(this.padGain.gain.value, 0.0001), now);
      this.padGain.gain.exponentialRampToValueAtTime(0.0001, now + 0.5);
    } catch {
      // ignore
    }
    const oscs = this.padOscs;
    this.padOscs = [];
    this.padGain = null;
    setTimeout(() => {
      oscs.forEach((o) => {
        try { o.stop(); } catch { /* ignore */ }
      });
    }, 550);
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
