// audio.js — all sound is synthesized with WebAudio: an engine hum whose
// pitch follows speed, tyre skid noise, countdown beeps, a lap chime and
// a finish cheer. No audio files, no network. Everything is guarded so
// headless runs (no user gesture) never throw.
export class EngineAudio {
  constructor() {
    this.ctx = null;
    this.muted = false;
    this.engineOsc = null;
    this.engineOsc2 = null;
    this.engineGain = null;
    this.skidGain = null;
    this.started = false;
  }

  ensure() {
    if (this.ctx) {
      if (this.ctx.state === 'suspended') this.ctx.resume().catch(() => {});
      return;
    }
    try {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return;
      this.ctx = new AC();
      const ctx = this.ctx;
      // Engine: two detuned saws through a lowpass.
      this.engineGain = ctx.createGain();
      this.engineGain.gain.value = 0;
      const filter = ctx.createBiquadFilter();
      filter.type = 'lowpass';
      filter.frequency.value = 900;
      this.engineOsc = ctx.createOscillator();
      this.engineOsc.type = 'sawtooth';
      this.engineOsc.frequency.value = 70;
      this.engineOsc2 = ctx.createOscillator();
      this.engineOsc2.type = 'square';
      this.engineOsc2.frequency.value = 35;
      const g2 = ctx.createGain();
      g2.gain.value = 0.4;
      this.engineOsc.connect(filter);
      this.engineOsc2.connect(g2);
      g2.connect(filter);
      filter.connect(this.engineGain);
      this.engineGain.connect(ctx.destination);
      this.engineOsc.start();
      this.engineOsc2.start();
      // Skid: looped noise through a bandpass.
      const len = ctx.sampleRate * 1;
      const buf = ctx.createBuffer(1, len, ctx.sampleRate);
      const data = buf.getChannelData(0);
      for (let i = 0; i < len; i++) data[i] = Math.random() * 2 - 1;
      const noise = ctx.createBufferSource();
      noise.buffer = buf;
      noise.loop = true;
      const bp = ctx.createBiquadFilter();
      bp.type = 'bandpass';
      bp.frequency.value = 1100;
      bp.Q.value = 0.8;
      this.skidGain = ctx.createGain();
      this.skidGain.gain.value = 0;
      noise.connect(bp);
      bp.connect(this.skidGain);
      this.skidGain.connect(ctx.destination);
      noise.start();
      this.started = true;
    } catch (e) {
      this.ctx = null;
    }
  }

  setEngine(speed, drifting, racing) {
    if (!this.ctx || !this.started || this.muted) return;
    try {
      const t = this.ctx.currentTime;
      const rpm = 55 + Math.abs(speed) * 2.4;
      this.engineOsc.frequency.setTargetAtTime(rpm, t, 0.08);
      this.engineOsc2.frequency.setTargetAtTime(rpm * 0.5, t, 0.08);
      this.engineGain.gain.setTargetAtTime(racing ? 0.055 : 0.02, t, 0.1);
      this.skidGain.gain.setTargetAtTime(drifting ? 0.05 : 0, t, 0.06);
    } catch (e) {}
  }

  beep(freq = 440, dur = 0.16, type = 'sine', vol = 0.18) {
    if (!this.ctx || this.muted) return;
    try {
      const ctx = this.ctx;
      const o = ctx.createOscillator();
      const g = ctx.createGain();
      o.type = type;
      o.frequency.value = freq;
      g.gain.setValueAtTime(vol, ctx.currentTime);
      g.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + dur);
      o.connect(g);
      g.connect(ctx.destination);
      o.start();
      o.stop(ctx.currentTime + dur);
    } catch (e) {}
  }

  chime() {
    this.beep(880, 0.12);
    setTimeout(() => this.beep(1318, 0.22), 110);
  }

  cheer() {
    if (!this.ctx || this.muted) return;
    try {
      const ctx = this.ctx;
      const len = ctx.sampleRate * 0.8;
      const buf = ctx.createBuffer(1, len, ctx.sampleRate);
      const d = buf.getChannelData(0);
      for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / len);
      const src = ctx.createBufferSource();
      src.buffer = buf;
      const bp = ctx.createBiquadFilter();
      bp.type = 'bandpass';
      bp.frequency.value = 900;
      const g = ctx.createGain();
      g.gain.value = 0.25;
      src.connect(bp);
      bp.connect(g);
      g.connect(ctx.destination);
      src.start();
    } catch (e) {}
    this.beep(523, 0.2, 'triangle', 0.2);
    setTimeout(() => this.beep(659, 0.2, 'triangle', 0.2), 160);
    setTimeout(() => this.beep(784, 0.4, 'triangle', 0.22), 320);
  }

  toggleMute() {
    this.muted = !this.muted;
    if (this.engineGain) this.engineGain.gain.value = 0;
    if (this.skidGain) this.skidGain.gain.value = 0;
    return this.muted;
  }
}
