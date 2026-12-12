// audio.js — every sound in Lantern Labyrinth is synthesized live.
//
// No audio files ship with the game: a handful of oscillators and one
// filtered noise buffer cover footsteps, pickups, the gate unlocking,
// sentinel hits and a slow ambient pad that sits under the whole run.
// The context is created lazily on the first user gesture, which is what
// browser autoplay policies require anyway.

export class SoundBank {
  constructor() {
    this.ctx = null;
    this.master = null;
    this.muted = false;
    this.padNodes = null;
    this.stepFlip = false;
  }

  /** Create (once) and resume the context; safe to call on every gesture. */
  unlock() {
    if (!this.ctx) {
      const Ctor = window.AudioContext || window.webkitAudioContext;
      if (!Ctor) return false;
      this.ctx = new Ctor();
      this.master = this.ctx.createGain();
      this.master.gain.value = this.muted ? 0 : 0.55;
      // A gentle low-pass keeps the synth tones soft and lantern-warm.
      const warmth = this.ctx.createBiquadFilter();
      warmth.type = 'lowpass';
      warmth.frequency.value = 5200;
      this.master.connect(warmth).connect(this.ctx.destination);
    }
    if (this.ctx.state === 'suspended') this.ctx.resume();
    return true;
  }

  setMuted(muted) {
    this.muted = muted;
    if (this.master) {
      const t = this.ctx.currentTime;
      this.master.gain.cancelScheduledValues(t);
      this.master.gain.linearRampToValueAtTime(muted ? 0 : 0.55, t + 0.08);
    }
    return this.muted;
  }

  /** One enveloped oscillator note. freq may glide to `glideTo`. */
  tone({ freq, glideTo = null, type = 'sine', dur = 0.18, gain = 0.2, delay = 0 }) {
    if (!this.ctx || this.muted) return;
    const t0 = this.ctx.currentTime + delay;
    const osc = this.ctx.createOscillator();
    const env = this.ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, t0);
    if (glideTo) osc.frequency.exponentialRampToValueAtTime(glideTo, t0 + dur);
    env.gain.setValueAtTime(0, t0);
    env.gain.linearRampToValueAtTime(gain, t0 + 0.012);
    env.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    osc.connect(env).connect(this.master);
    osc.start(t0);
    osc.stop(t0 + dur + 0.05);
  }

  /** Short filtered-noise burst, for stone footsteps and impacts. */
  noise({ dur = 0.09, gain = 0.12, freq = 900, q = 0.8, delay = 0 }) {
    if (!this.ctx || this.muted) return;
    const t0 = this.ctx.currentTime + delay;
    const length = Math.max(1, Math.floor(this.ctx.sampleRate * dur));
    const buffer = this.ctx.createBuffer(1, length, this.ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < length; i++) data[i] = (Math.random() * 2 - 1) * (1 - i / length);
    const src = this.ctx.createBufferSource();
    src.buffer = buffer;
    const band = this.ctx.createBiquadFilter();
    band.type = 'bandpass';
    band.frequency.value = freq;
    band.Q.value = q;
    const env = this.ctx.createGain();
    env.gain.setValueAtTime(gain, t0);
    env.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    src.connect(band).connect(env).connect(this.master);
    src.start(t0);
  }

  // ---- the game's vocabulary -------------------------------------------

  /** Soft wooden tick for menu confirmations (Enter, clicks). */
  confirm() {
    this.tone({ freq: 660, type: 'triangle', dur: 0.1, gain: 0.1 });
    this.tone({ freq: 990, type: 'sine', dur: 0.14, gain: 0.08, delay: 0.045 });
  }

  step() {
    this.stepFlip = !this.stepFlip;
    this.noise({ dur: 0.055, gain: 0.05, freq: this.stepFlip ? 640 : 540, q: 1.4 });
  }

  bump() {
    this.noise({ dur: 0.07, gain: 0.09, freq: 220, q: 2 });
    this.tone({ freq: 110, glideTo: 82, type: 'triangle', dur: 0.09, gain: 0.08 });
  }

  gem() {
    this.tone({ freq: 1318, type: 'sine', dur: 0.16, gain: 0.16 });
    this.tone({ freq: 1975, type: 'sine', dur: 0.22, gain: 0.12, delay: 0.05 });
  }

  key() {
    // A little metal arpeggio: ring, then the tooth catching.
    [880, 1174, 1568].forEach((freq, i) =>
      this.tone({ freq, type: 'triangle', dur: 0.24, gain: 0.15, delay: i * 0.07 }));
    this.noise({ dur: 0.04, gain: 0.06, freq: 3400, q: 3, delay: 0.2 });
  }

  unlockGate() {
    this.noise({ dur: 0.3, gain: 0.1, freq: 480, q: 1 });
    this.tone({ freq: 196, glideTo: 392, type: 'sawtooth', dur: 0.5, gain: 0.06 });
    [523, 659, 784].forEach((freq, i) =>
      this.tone({ freq, type: 'sine', dur: 0.5, gain: 0.14, delay: 0.18 + i * 0.11 }));
  }

  hurt() {
    this.tone({ freq: 330, glideTo: 98, type: 'sawtooth', dur: 0.34, gain: 0.18 });
    this.noise({ dur: 0.2, gain: 0.16, freq: 300, q: 0.7 });
  }

  alarm() { // a sentinel has your scent
    this.tone({ freq: 740, glideTo: 988, type: 'square', dur: 0.12, gain: 0.045 });
  }

  floorClear() {
    [392, 523, 659, 784, 1046].forEach((freq, i) =>
      this.tone({ freq, type: 'triangle', dur: 0.42, gain: 0.15, delay: i * 0.1 }));
  }

  defeat() {
    [392, 330, 262, 196].forEach((freq, i) =>
      this.tone({ freq, type: 'triangle', dur: 0.5, gain: 0.15, delay: i * 0.16 }));
  }

  victory() {
    [523, 659, 784, 1046, 784, 1046, 1318].forEach((freq, i) =>
      this.tone({ freq, type: 'triangle', dur: 0.5, gain: 0.16, delay: i * 0.13 }));
    this.noise({ dur: 0.8, gain: 0.04, freq: 6000, q: 0.5, delay: 0.4 });
  }

  // ---- ambient pad -------------------------------------------------------

  /** Two detuned triangles through a slow filter LFO: night air. */
  startPad() {
    if (!this.ctx || this.padNodes) return;
    const gain = this.ctx.createGain();
    gain.gain.value = 0;
    gain.gain.linearRampToValueAtTime(0.035, this.ctx.currentTime + 2.5);
    const filter = this.ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.value = 420;
    const lfo = this.ctx.createOscillator();
    lfo.frequency.value = 0.07;
    const lfoGain = this.ctx.createGain();
    lfoGain.gain.value = 160;
    lfo.connect(lfoGain).connect(filter.frequency);
    const oscs = [110, 164.8, 220.5].map((freq) => {
      const osc = this.ctx.createOscillator();
      osc.type = 'triangle';
      osc.frequency.value = freq;
      osc.connect(filter);
      osc.start();
      return osc;
    });
    filter.connect(gain).connect(this.master);
    lfo.start();
    this.padNodes = { gain, oscs, lfo };
  }

  stopPad() {
    if (!this.padNodes) return;
    const { gain, oscs, lfo } = this.padNodes;
    const t = this.ctx.currentTime;
    gain.gain.linearRampToValueAtTime(0, t + 0.6);
    oscs.forEach((osc) => osc.stop(t + 0.7));
    lfo.stop(t + 0.7);
    this.padNodes = null;
  }
}
