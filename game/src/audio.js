// audio.js — every sound is synthesized with WebAudio: engine, wind, ring chime, alarms.
export class GameAudio {
  constructor() { this.ctx = null; this.muted = false; }
  ensure() {
    if (this.ctx) { if (this.ctx.state === 'suspended') this.ctx.resume(); return; }
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    const ctx = this.ctx = new AC();
    this.master = ctx.createGain(); this.master.gain.value = this.muted ? 0 : 0.9;
    this.master.connect(ctx.destination);
    // Engine: two detuned saws through a lowpass, pitch follows throttle + rpm.
    this.engineOsc = ctx.createOscillator(); this.engineOsc.type = 'sawtooth';
    this.engineOsc2 = ctx.createOscillator(); this.engineOsc2.type = 'square';
    this.engineFilter = ctx.createBiquadFilter(); this.engineFilter.type = 'lowpass';
    this.engineFilter.frequency.value = 420;
    this.engineGain = ctx.createGain(); this.engineGain.gain.value = 0;
    this.engineOsc.connect(this.engineFilter); this.engineOsc2.connect(this.engineFilter);
    this.engineFilter.connect(this.engineGain); this.engineGain.connect(this.master);
    this.engineOsc.start(); this.engineOsc2.start();
    // Wind: filtered noise, louder with airspeed.
    const len = ctx.sampleRate * 2, buf = ctx.createBuffer(1, len, ctx.sampleRate);
    const data = buf.getChannelData(0);
    for (let i = 0; i < len; i++) data[i] = Math.random() * 2 - 1;
    this.wind = ctx.createBufferSource(); this.wind.buffer = buf; this.wind.loop = true;
    this.windFilter = ctx.createBiquadFilter(); this.windFilter.type = 'bandpass';
    this.windFilter.frequency.value = 700;
    this.windGain = ctx.createGain(); this.windGain.gain.value = 0;
    this.wind.connect(this.windFilter); this.windFilter.connect(this.windGain);
    this.windGain.connect(this.master); this.wind.start();
  }
  setMuted(m) { this.muted = m; if (this.master) this.master.gain.value = m ? 0 : 0.9; }
  updateEngine(throttle, speed, flying) {
    if (!this.ctx) return;
    const t = this.ctx.currentTime, rpm = 52 + throttle * 88 + speed * 0.22;
    this.engineOsc.frequency.setTargetAtTime(rpm, t, 0.08);
    this.engineOsc2.frequency.setTargetAtTime(rpm * 1.5 + 3, t, 0.08);
    this.engineFilter.frequency.setTargetAtTime(300 + throttle * 900, t, 0.1);
    this.engineGain.gain.setTargetAtTime(flying ? 0.05 + throttle * 0.075 : 0, t, 0.12);
    this.windGain.gain.setTargetAtTime(flying ? Math.min(0.11, speed * 0.0011) : 0, t, 0.15);
    this.windFilter.frequency.setTargetAtTime(420 + speed * 9, t, 0.15);
  }
  tone(freq, dur, type = 'sine', vol = 0.16, when = 0, slideTo = null) {
    if (!this.ctx) return;
    const ctx = this.ctx, t0 = ctx.currentTime + when;
    const osc = ctx.createOscillator(), gain = ctx.createGain();
    osc.type = type; osc.frequency.setValueAtTime(freq, t0);
    if (slideTo) osc.frequency.exponentialRampToValueAtTime(slideTo, t0 + dur);
    gain.gain.setValueAtTime(0, t0);
    gain.gain.linearRampToValueAtTime(vol, t0 + 0.015);
    gain.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    osc.connect(gain); gain.connect(this.master); osc.start(t0); osc.stop(t0 + dur + 0.05);
  }
  ringChime(combo) { const base = 660 * Math.pow(1.059, Math.min(combo, 8));
    this.tone(base, 0.35, 'sine', 0.2); this.tone(base * 1.5, 0.45, 'sine', 0.16, 0.07);
    this.tone(base * 2, 0.55, 'triangle', 0.12, 0.14); }
  nearMiss() { this.tone(320, 0.22, 'triangle', 0.1, 0, 210); }
  warning() { this.tone(880, 0.12, 'square', 0.05); }
  crash() { this.tone(120, 0.7, 'sawtooth', 0.28, 0, 38); this.tone(64, 0.9, 'sine', 0.3, 0, 30); }
  touchdown() { this.tone(196, 0.25, 'triangle', 0.18); this.tone(294, 0.4, 'triangle', 0.16, 0.12); }
  fanfare() { [523, 659, 784, 1047].forEach((f, i) => this.tone(f, 0.55, 'triangle', 0.18, i * 0.16)); }
  click() { this.tone(740, 0.07, 'triangle', 0.1); }
}
