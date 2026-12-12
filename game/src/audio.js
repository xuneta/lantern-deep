// Lantern Deep — all sound is synthesised with WebAudio; no audio files.
// A low cavern drone, soft stone footsteps, ember chimes, an echo ping
// that answers from the walls, and a small arpeggio when the gate opens.

export class SoundBank {
  constructor() {
    this.ctx = null;
    this.muted = false;
    this.master = null;
  }

  ensure() {
    if (this.ctx) {
      if (this.ctx.state === 'suspended') this.ctx.resume();
      return true;
    }
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return false;
    this.ctx = new AC();
    this.master = this.ctx.createGain();
    this.master.gain.value = this.muted ? 0 : 0.55;
    this.master.connect(this.ctx.destination);
    this.startDrone();
    this.startPad();
    this.scheduleDrips();
    return true;
  }

  setMuted(muted) {
    this.muted = muted;
    if (this.master) this.master.gain.value = muted ? 0 : 0.55;
  }

  startDrone() {
    const ctx = this.ctx;
    const gain = ctx.createGain();
    gain.gain.value = 0.035;
    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.value = 220;
    for (const freq of [55, 55.7, 110.4]) {
      const osc = ctx.createOscillator();
      osc.type = 'sine';
      osc.frequency.value = freq;
      osc.connect(filter);
      osc.start();
    }
    // Slow breathing on the drone so the cavern feels alive.
    const lfo = ctx.createOscillator();
    lfo.frequency.value = 0.07;
    const lfoGain = ctx.createGain();
    lfoGain.gain.value = 0.014;
    lfo.connect(lfoGain);
    lfoGain.connect(gain.gain);
    lfo.start();
    filter.connect(gain);
    gain.connect(this.master);
  }

  // A slow, drowned chord pad — Am, F, C, G washed in reverb-ish
  // feedback delay, quiet enough to sit under the drone.
  startPad() {
    const ctx = this.ctx;
    const delay = ctx.createDelay(1);
    delay.delayTime.value = 0.42;
    const fb = ctx.createGain(); fb.gain.value = 0.34;
    const wet = ctx.createGain(); wet.gain.value = 0.5;
    delay.connect(fb); fb.connect(delay);
    delay.connect(wet); wet.connect(this.master);
    this.padBus = ctx.createGain();
    this.padBus.gain.value = 0.05;
    const lp = ctx.createBiquadFilter();
    lp.type = 'lowpass'; lp.frequency.value = 900;
    this.padBus.connect(lp); lp.connect(this.master); lp.connect(delay);
    const chords = [
      [220, 261.63, 329.63], [174.61, 220, 261.63],
      [196, 246.94, 293.66], [164.81, 196, 246.94],
    ];
    let step = 0;
    const playChord = () => {
      if (!this.ctx) return;
      const t0 = ctx.currentTime;
      for (const f of chords[step % chords.length]) {
        for (const det of [-4, 3]) {
          const osc = ctx.createOscillator();
          osc.type = 'triangle';
          osc.frequency.value = f;
          osc.detune.value = det;
          const g = ctx.createGain();
          g.gain.setValueAtTime(0, t0);
          g.gain.linearRampToValueAtTime(0.16, t0 + 1.6);
          g.gain.linearRampToValueAtTime(0.0001, t0 + 5.4);
          osc.connect(g); g.connect(this.padBus);
          osc.start(t0); osc.stop(t0 + 5.6);
        }
      }
      step++;
      this.padTimer = setTimeout(playChord, 4600);
    };
    playChord();
  }

  // Water dripping somewhere in the dark, now and then.
  scheduleDrips() {
    const drip = () => {
      if (!this.ctx) return;
      const f = 900 + Math.random() * 700;
      this.tone(f, { type: 'sine', dur: 0.16, vol: 0.045, slide: -f * 0.45 });
      this.tone(f, { type: 'sine', dur: 0.12, vol: 0.016, delay: 0.31, slide: -f * 0.45 });
      this.dripTimer = setTimeout(drip, 2600 + Math.random() * 6500);
    };
    this.dripTimer = setTimeout(drip, 1800);
  }

  wispHit() {
    this.tone(1180, { type: 'sine', dur: 0.5, vol: 0.16, slide: -820 });
    this.noise({ dur: 0.35, vol: 0.09, freq: 2600 });
    this.tone(196, { type: 'triangle', dur: 0.45, vol: 0.13, delay: 0.05 });
  }

  wispNear() {
    this.tone(1568, { type: 'sine', dur: 0.8, vol: 0.028, slide: -260 });
  }

  tone(freq, { type = 'sine', dur = 0.25, vol = 0.18, delay = 0, slide = 0 } = {}) {
    if (!this.ctx) return;
    const ctx = this.ctx;
    const t0 = ctx.currentTime + delay;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, t0);
    if (slide) osc.frequency.exponentialRampToValueAtTime(Math.max(20, freq + slide), t0 + dur);
    gain.gain.setValueAtTime(0, t0);
    gain.gain.linearRampToValueAtTime(vol, t0 + 0.012);
    gain.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    osc.connect(gain);
    gain.connect(this.master);
    osc.start(t0);
    osc.stop(t0 + dur + 0.05);
  }

  noise({ dur = 0.08, vol = 0.1, freq = 900, delay = 0 } = {}) {
    if (!this.ctx) return;
    const ctx = this.ctx;
    const t0 = ctx.currentTime + delay;
    const len = Math.max(1, (ctx.sampleRate * dur) | 0);
    const buffer = ctx.createBuffer(1, len, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < len; i++) data[i] = (Math.random() * 2 - 1) * (1 - i / len);
    const src = ctx.createBufferSource();
    src.buffer = buffer;
    const filter = ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.value = freq;
    filter.Q.value = 0.9;
    const gain = ctx.createGain();
    gain.gain.value = vol;
    src.connect(filter);
    filter.connect(gain);
    gain.connect(this.master);
    src.start(t0);
  }

  footstep(sprinting) {
    this.noise({ dur: 0.06, vol: sprinting ? 0.075 : 0.05, freq: 320 + Math.random() * 160 });
  }

  bump() {
    this.noise({ dur: 0.09, vol: 0.09, freq: 140 });
    this.tone(72, { type: 'sine', dur: 0.12, vol: 0.08 });
  }

  shard(index) {
    const scale = [659.25, 783.99, 987.77, 1174.66, 1318.51];
    const base = scale[Math.min(index, scale.length - 1)];
    this.tone(base, { type: 'triangle', dur: 0.5, vol: 0.2 });
    this.tone(base * 2, { type: 'sine', dur: 0.35, vol: 0.07, delay: 0.03 });
  }

  echoPing() {
    this.tone(1567.98, { type: 'sine', dur: 0.7, vol: 0.13 });
    this.tone(1567.98, { type: 'sine', dur: 0.6, vol: 0.05, delay: 0.22 });
    this.tone(1567.98, { type: 'sine', dur: 0.5, vol: 0.02, delay: 0.44 });
  }

  gateLocked() {
    this.tone(196, { type: 'triangle', dur: 0.3, vol: 0.14 });
    this.tone(185, { type: 'triangle', dur: 0.4, vol: 0.12, delay: 0.14 });
  }

  gateOpens() {
    for (const [i, f] of [392, 523.25, 659.25, 783.99].entries()) {
      this.tone(f, { type: 'triangle', dur: 0.8, vol: 0.16, delay: i * 0.11 });
    }
    this.noise({ dur: 0.7, vol: 0.05, freq: 2400, delay: 0.1 });
  }

  win() {
    for (const [i, f] of [523.25, 659.25, 783.99, 1046.5, 1318.51].entries()) {
      this.tone(f, { type: 'triangle', dur: 1.1, vol: 0.17, delay: i * 0.13 });
    }
  }

  click() {
    this.tone(880, { type: 'triangle', dur: 0.07, vol: 0.08 });
  }
}
