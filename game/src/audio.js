// INKBOUND FLOOD — all sound is synthesised with WebAudio: soft footsteps on
// wet stone, the brass key, the sluice gate, warden alarms, the tide itself.
// No audio files, no network. Starts on the first user gesture, as browsers ask.

export class FloodAudio {
  constructor() {
    this.ctx = null;
    this.muted = false;
    this.ambient = null;
  }

  ensure() {
    if (this.ctx) { if (this.ctx.state === 'suspended') this.ctx.resume(); return; }
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    this.ctx = new AC();
    this.master = this.ctx.createGain();
    this.master.gain.value = 0.5;
    this.master.connect(this.ctx.destination);
    this.startTide();
  }

  // A slow filtered-noise wash: the flood breathing somewhere below the floor.
  startTide() {
    const ctx = this.ctx;
    const len = ctx.sampleRate * 2;
    const buffer = ctx.createBuffer(1, len, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    let last = 0;
    for (let i = 0; i < len; i++) {
      const white = Math.random() * 2 - 1;
      last = (last + 0.02 * white) / 1.02;
      data[i] = last * 3.2;
    }
    const src = ctx.createBufferSource();
    src.buffer = buffer; src.loop = true;
    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass'; filter.frequency.value = 420;
    const gain = ctx.createGain(); gain.gain.value = 0.05;
    const lfo = ctx.createOscillator(); lfo.frequency.value = 0.09;
    const lfoGain = ctx.createGain(); lfoGain.gain.value = 0.025;
    lfo.connect(lfoGain); lfoGain.connect(gain.gain);
    src.connect(filter); filter.connect(gain); gain.connect(this.master);
    src.start(); lfo.start();
    this.ambient = gain;
  }

  setTideLevel(level) {
    if (this.ambient && this.ctx) {
      this.ambient.gain.setTargetAtTime(0.04 + level * 0.09, this.ctx.currentTime, 0.4);
    }
  }

  tone(freq, dur, type = 'sine', vol = 0.16, slideTo = null, delay = 0) {
    if (!this.ctx || this.muted) return;
    const ctx = this.ctx, t0 = ctx.currentTime + delay;
    const osc = ctx.createOscillator(), gain = ctx.createGain();
    osc.type = type; osc.frequency.setValueAtTime(freq, t0);
    if (slideTo) osc.frequency.exponentialRampToValueAtTime(slideTo, t0 + dur);
    gain.gain.setValueAtTime(0.0001, t0);
    gain.gain.exponentialRampToValueAtTime(vol, t0 + 0.015);
    gain.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    osc.connect(gain); gain.connect(this.master);
    osc.start(t0); osc.stop(t0 + dur + 0.05);
  }

  noise(dur, vol, freq, delay = 0) {
    if (!this.ctx || this.muted) return;
    const ctx = this.ctx, t0 = ctx.currentTime + delay;
    const len = Math.max(1, (ctx.sampleRate * dur) | 0);
    const buffer = ctx.createBuffer(1, len, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < len; i++) data[i] = (Math.random() * 2 - 1) * (1 - i / len);
    const src = ctx.createBufferSource(); src.buffer = buffer;
    const filter = ctx.createBiquadFilter();
    filter.type = 'bandpass'; filter.frequency.value = freq; filter.Q.value = 0.8;
    const gain = ctx.createGain(); gain.gain.value = vol;
    src.connect(filter); filter.connect(gain); gain.connect(this.master);
    src.start(t0);
  }

  step(wet) { this.noise(0.07, wet ? 0.10 : 0.045, wet ? 900 : 480); }
  bump() { this.tone(92, 0.09, 'triangle', 0.10, 64); }
  page() { this.tone(880, 0.12, 'sine', 0.10); this.tone(1318, 0.16, 'sine', 0.09, null, 0.07); }
  key() { [659, 880, 1174].forEach((f, i) => this.tone(f, 0.18, 'triangle', 0.13, null, i * 0.08)); }
  gate() { this.noise(0.5, 0.12, 240); this.tone(196, 0.5, 'triangle', 0.12, 294); }
  locked() { this.tone(220, 0.12, 'square', 0.05); this.tone(185, 0.16, 'square', 0.05, null, 0.1); }
  alarm() { this.tone(740, 0.16, 'sawtooth', 0.07, 520); this.tone(740, 0.16, 'sawtooth', 0.07, 520, 0.18); }
  caught() { this.tone(392, 0.35, 'sawtooth', 0.10, 130); this.noise(0.3, 0.12, 600); }
  splash() { this.noise(0.22, 0.14, 1100); }
  win() { [523, 659, 784, 1046].forEach((f, i) => this.tone(f, 0.34, 'triangle', 0.14, null, i * 0.13)); }
  lose() { [392, 330, 262, 196].forEach((f, i) => this.tone(f, 0.4, 'triangle', 0.12, null, i * 0.17)); }
  click() { this.tone(660, 0.06, 'sine', 0.07); }
  bell() { this.tone(1174, 0.9, 'sine', 0.14); this.tone(1760, 0.7, 'sine', 0.07, null, 0.02); this.tone(587, 1.1, 'triangle', 0.08, null, 0.02); }
  sluice() { this.noise(0.7, 0.13, 700); this.tone(164, 0.6, 'triangle', 0.10, 98); this.tone(880, 0.2, 'sine', 0.08, null, 0.25); }

  toggleMute() {
    this.muted = !this.muted;
    if (this.master) this.master.gain.value = this.muted ? 0 : 0.5;
    return this.muted;
  }
}
