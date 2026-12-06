// Background music made on the fly with Web Audio: no audio files, nothing to license.
// Each theme picks a style in theme.json ("ambience": { "style": "lofi" }); group dancing switches to "party".

import { AMBIENCE_STYLES } from './core/theme-check.js';

const mtof = (m) => 440 * 2 ** ((m - 69) / 12);
const pick = (arr, r = Math.random()) => arr[Math.floor(r * arr.length) % arr.length];

/** Built-in themes that predate the "ambience" field. */
const BY_THEME = { office: 'lofi', kantor: 'lofi', station: 'space', kurir: 'warehouse', markas: 'military' };

export function styleFor(theme) {
  const s = theme?.ambience?.style;
  if (AMBIENCE_STYLES.includes(s)) return s;
  const key = String(theme?.id || theme?.name || '').toLowerCase();
  return Object.entries(BY_THEME).find(([k]) => key.includes(k))?.[1] || 'lofi';
}

// ---------- styles: tempo, a continuous bed, and what happens on each 16th note ----------

const STYLES = {
  lofi: {
    tempo: 74, swing: 0.14,
    chords: [[53, 57, 60, 64], [52, 55, 59, 62], [50, 53, 57, 60], [48, 52, 55, 59]],
    scale: [72, 74, 76, 79, 81, 84],
    bed(a) { a.hiss(0.012, 900); },
    step(a, s, t, bar) {
      const ch = this.chords[bar % 4];
      if (s === 0) { a.keys(ch, t, a.spb * 3.2, 0.07); a.bass(ch[0] - 24, t, a.spb * 1.6, 0.16); }
      if (s === 10) { a.keys(ch, t, a.spb * 1.4, 0.04); a.bass(ch[0] - 12, t, a.spb * 0.5, 0.1); }
      if (s === 0 || s === 7 || s === 10) a.kick(t, 0.32, 0.18);
      if (s === 4 || s === 12) a.snare(t, 0.11, 1400);
      if (s % 2 === 0) a.hat(t, (s % 4 ? 0.025 : 0.04) * (0.5 + a.energy));
      if (s % 2 === 1 && Math.random() < 0.12 + a.energy * 0.2) a.pluck(pick(this.scale), t, 0.5, 0.05, 'triangle', true);
      if (Math.random() < 0.06) a.crackle(t);
    },
  },
  space: {
    tempo: 60, swing: 0,
    chords: [[45, 52, 57, 60], [41, 48, 53, 57], [43, 50, 55, 59], [40, 47, 52, 55]],
    scale: [81, 84, 86, 88, 91, 93, 96],
    bed(a) { a.hum(55, 0.05); a.hiss(0.006, 400); },
    step(a, s, t, bar) {
      if (s === 0 && bar % 2 === 0) a.pad(this.chords[(bar / 2) % 4], t, a.spb * 8.5, 0.05);
      if (Math.random() < 0.05 + a.energy * 0.08) a.pluck(pick(this.scale), t, 0.9, 0.035, 'sine', true);
      if (s === 0 && bar % 4 === 3) a.pluck(93, t, 2.2, 0.03, 'sine', true);
      if (s === 8 && a.energy > 0.3) a.kick(t, 0.12, 0.4);
    },
  },
  warehouse: {
    tempo: 104, swing: 0.06,
    chords: [[60, 64, 67], [55, 59, 62], [57, 60, 64], [53, 57, 60]],
    bed(a) { a.rumble(110, 0.035); },
    step(a, s, t, bar) {
      const ch = this.chords[bar % 4];
      if (s % 2 === 0) a.pluck(ch[(s / 2) % 3] + (s >= 8 ? 12 : 0), t, 0.28, 0.07, 'sine');
      if (s === 0 || s === 8) { a.kick(t, 0.32, 0.15); a.bass(ch[0] - 24, t, a.spb * 0.9, 0.14); }
      if (s === 6 || s === 14) a.bass(ch[0] - 24, t, a.spb * 0.4, 0.1);
      if (s === 4 || s === 12) a.clap(t, 0.09);
      a.shaker(t, (s % 4 === 2 ? 0.035 : 0.018) * (0.6 + a.energy));
      if (s === 15 && bar % 4 === 1 && Math.random() < 0.7) a.beep(t, 1760, 0.07, 0.03);
    },
  },
  military: {
    tempo: 96, swing: 0,
    chords: [[38, 45, 50], [34, 41, 46], [36, 43, 48], [33, 40, 45]],
    bed(a) { a.radio(0.01); },
    step(a, s, t, bar) {
      if (s === 0 && bar % 2 === 0) { a.brass(this.chords[(bar / 2) % 4], t, a.spb * 7.8, 0.05); a.timpani(t, 0.35); }
      if (s === 0 || s === 8) a.kick(t, 0.22, 0.3);
      if ([0, 3, 4, 6, 8, 11, 12, 14].includes(s)) a.snare(t, s % 4 === 0 ? 0.07 : 0.04, 2600);
      if (bar % 4 === 3 && s >= 12) { a.snare(t + a.spb / 8, 0.035, 2600); }
      if (s === 2 && bar % 8 === 5) a.morse(t, 0.025);
    },
  },
  calm: {
    tempo: 66, swing: 0,
    chords: [[48, 55, 64], [45, 52, 60], [41, 48, 57], [43, 50, 59]],
    scale: [72, 74, 76, 79, 81],
    bed(a) { a.rain(0.011); },
    step(a, s, t, bar) {
      const ch = this.chords[bar % 4];
      if (s === 0) { a.pad(ch, t, a.spb * 4.5, 0.045); a.bass(ch[0] - 12, t, a.spb * 3, 0.09); }
      if ((s === 6 || s === 12 || s === 14) && Math.random() < 0.65) a.pluck(pick(this.scale), t, 1.6, 0.09, 'sine', true);
    },
  },
  party: {
    tempo: 122, swing: 0,
    roots: [45, 41, 48, 43],
    stabs: [[69, 72, 76], [65, 69, 72], [67, 72, 76], [67, 71, 74]],
    step(a, s, t, bar) {
      const r = this.roots[bar % 4];
      if (s % 4 === 0) a.kick(t, 0.5, 0.2);
      if (s % 4 === 2) { a.hat(t, 0.07, 0.12); a.bass(r - 12 + (s === 10 ? 12 : 0), t, a.spb * 0.45, 0.17, 'sawtooth'); }
      if (s % 2 === 1) a.hat(t, 0.025);
      if (s === 4 || s === 12) a.clap(t, 0.13);
      if (s === 0 || s === 6 || (s === 11 && bar % 2)) a.keys(this.stabs[bar % 4], t, a.spb * 0.6, 0.05, 'square', 2200);
    },
  },
};

export class Ambience {
  constructor() {
    this.ctx = null;
    this.on = false;
    this.volume = 0.5;
    this.style = 'lofi';
    this.override = null;
    this.energy = 0;
    this.beds = [];
  }

  get current() { return STYLES[this.override || this.style] || STYLES.lofi; }
  get spb() { return 60 / this.current.tempo; } // one beat; a 16th is spb / 4

  /** ctx: optional, e.g. an OfflineAudioContext to render a preview. */
  setup(given = null) {
    if (this.ctx) return;
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!given && !AC) throw new Error('Web Audio not supported');
    const ctx = this.ctx = given || new AC();
    this.master = ctx.createGain();
    this.master.gain.value = 0;
    const comp = ctx.createDynamicsCompressor();
    comp.threshold.value = -18; comp.ratio.value = 3;
    this.master.connect(comp).connect(ctx.destination);
    this.bus = ctx.createGain();
    this.bus.connect(this.master);
    // a little room
    this.verb = ctx.createConvolver();
    this.verb.buffer = this.impulse(2.6);
    const verbGain = ctx.createGain(); verbGain.gain.value = 0.28;
    this.verbIn = ctx.createGain();
    this.verbIn.connect(this.verb).connect(verbGain).connect(this.master);
    // echo for the sparkly bits
    this.echo = ctx.createDelay(2);
    const fb = ctx.createGain(); fb.gain.value = 0.35;
    const lp = ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 2400;
    this.echoIn = ctx.createGain();
    this.echoIn.connect(this.echo).connect(lp).connect(fb).connect(this.echo);
    lp.connect(this.bus);
    this.noiseBuf = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate);
    const d = this.noiseBuf.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
  }

  impulse(sec) {
    const ctx = this.ctx;
    const len = Math.floor(ctx.sampleRate * sec);
    const buf = ctx.createBuffer(2, len, ctx.sampleRate);
    for (let c = 0; c < 2; c++) {
      const d = buf.getChannelData(c);
      for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / len) ** 2.5;
    }
    return buf;
  }

  async start() {
    this.setup();
    await this.ctx.resume();
    if (this.on) return;
    this.on = true;
    const now = this.ctx.currentTime;
    this.master.gain.cancelScheduledValues(now);
    this.master.gain.setValueAtTime(this.master.gain.value, now);
    this.master.gain.linearRampToValueAtTime(this.volume * 0.9, now + 1.5);
    this.restart();
    this.timer = setInterval(() => this.tick(), 25);
  }

  stop() {
    if (!this.on) return;
    this.on = false;
    clearInterval(this.timer);
    const now = this.ctx.currentTime;
    this.master.gain.cancelScheduledValues(now);
    this.master.gain.setValueAtTime(this.master.gain.value, now);
    this.master.gain.linearRampToValueAtTime(0, now + 0.6);
    setTimeout(() => { if (!this.on) this.stopBeds(); }, 700);
  }

  setVolume(v) {
    this.volume = Math.max(0, Math.min(1, v));
    if (this.on) this.master.gain.setTargetAtTime(this.volume * 0.9, this.ctx.currentTime, 0.1);
  }

  setStyle(style) {
    if (!STYLES[style] || style === this.style) return;
    this.style = style;
    if (this.on && !this.override) this.restart();
  }

  /** e.g. 'party' while everyone dances; null to go back to the theme's music. */
  setOverride(style) {
    const s = STYLES[style] ? style : null;
    if (s === this.override) return;
    this.override = s;
    if (this.on) this.restart();
  }

  /** 0..1, how busy the office is: more agents working, a bit more going on in the music. */
  setEnergy(e) { this.energy = Math.max(0, Math.min(1, e)); }

  restart() {
    this.stopBeds();
    this.step = 0;
    this.bar = 0;
    this.next = this.ctx.currentTime + 0.08;
    this.current.bed?.(this);
  }

  tick() { this.scheduleUntil(this.ctx.currentTime + 0.12); }

  scheduleUntil(until) {
    const st = this.current;
    while (this.next < until) {
      const sixteenth = this.spb / 4;
      const swing = this.step % 2 ? (st.swing || 0) * sixteenth : 0;
      try { st.step(this, this.step, this.next + swing, this.bar); } catch (err) { console.warn('ambience', err); }
      this.next += sixteenth;
      this.step = (this.step + 1) % 16;
      if (!this.step) this.bar++;
    }
  }

  // ---------- building blocks ----------

  env(g, t, peak, attack, dur, release = dur) {
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(peak, t + attack);
    g.gain.setTargetAtTime(0.0001, t + Math.max(attack, dur - release * 0.3), release / 4);
  }

  osc(type, freq, t, end, dest, detune = 0) {
    const o = this.ctx.createOscillator();
    o.type = type; o.frequency.value = freq; o.detune.value = detune;
    o.connect(dest); o.start(t); o.stop(end);
    return o;
  }

  voice(dest, { cutoff = 20000, q = 0.7, verb = 0, echo = 0 } = {}) {
    const g = this.ctx.createGain();
    const f = this.ctx.createBiquadFilter();
    f.type = 'lowpass'; f.frequency.value = cutoff; f.Q.value = q;
    g.connect(f).connect(dest || this.bus);
    if (verb) { const s = this.ctx.createGain(); s.gain.value = verb; f.connect(s).connect(this.verbIn); }
    if (echo) { const s = this.ctx.createGain(); s.gain.value = echo; f.connect(s).connect(this.echoIn); this.echo.delayTime.value = this.spb * 0.75; }
    return { g, f };
  }

  keys(notes, t, dur, gain, type = 'sine', cutoff = 1800) {
    const { g } = this.voice(null, { cutoff, verb: 0.5 });
    this.env(g, t, gain, 0.015, dur, dur);
    for (const n of notes) {
      this.osc(type, mtof(n), t, t + dur + 1, g, (Math.random() - 0.5) * 8);
      if (type === 'sine') this.osc('triangle', mtof(n) * 2, t, t + dur + 1, g, 3);
    }
  }

  pad(notes, t, dur, gain) {
    const { g, f } = this.voice(null, { cutoff: 700, verb: 0.9 });
    this.env(g, t, gain, dur * 0.3, dur, dur * 0.6);
    f.frequency.setValueAtTime(400, t);
    f.frequency.linearRampToValueAtTime(1100, t + dur * 0.5);
    f.frequency.linearRampToValueAtTime(500, t + dur);
    for (const n of notes) { this.osc('sawtooth', mtof(n), t, t + dur + 2, g, -7); this.osc('sawtooth', mtof(n), t, t + dur + 2, g, 7); }
  }

  brass(notes, t, dur, gain) {
    const { g } = this.voice(null, { cutoff: 520, q: 2, verb: 0.6 });
    this.env(g, t, gain, 0.25, dur, dur * 0.5);
    for (const n of notes) this.osc('sawtooth', mtof(n), t, t + dur + 2, g, (Math.random() - 0.5) * 10);
  }

  bass(n, t, dur, gain, type = 'triangle') {
    const { g } = this.voice(null, { cutoff: type === 'sawtooth' ? 500 : 900, q: type === 'sawtooth' ? 6 : 0.7 });
    this.env(g, t, gain, 0.01, dur, dur * 0.8);
    this.osc(type, mtof(n), t, t + dur + 0.5, g);
  }

  pluck(n, t, dur, gain, type = 'sine', echo = false) {
    const { g } = this.voice(null, { cutoff: 4000, verb: 0.3, echo: echo ? 0.5 : 0 });
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(gain, t + 0.005);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    this.osc(type, mtof(n), t, t + dur + 0.1, g);
    if (type === 'sine') this.osc('sine', mtof(n) * 4, t, t + dur * 0.3, g);
  }

  noise(t, dur, gain, type, freq, q = 1, dest = null) {
    const src = this.ctx.createBufferSource();
    src.buffer = this.noiseBuf;
    src.loop = true;
    const f = this.ctx.createBiquadFilter();
    f.type = type; f.frequency.value = freq; f.Q.value = q;
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(gain, t);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    src.connect(f).connect(g).connect(dest || this.bus);
    src.start(t, Math.random() * 1.5);
    src.stop(t + dur + 0.05);
  }

  kick(t, gain, decay = 0.25) {
    const g = this.ctx.createGain();
    g.connect(this.bus);
    g.gain.setValueAtTime(gain, t);
    g.gain.exponentialRampToValueAtTime(0.0001, t + decay + 0.1);
    const o = this.osc('sine', 120, t, t + decay + 0.15, g);
    o.frequency.setValueAtTime(130, t);
    o.frequency.exponentialRampToValueAtTime(42, t + 0.12);
  }

  snare(t, gain, freq = 1800) { this.noise(t, 0.16, gain, 'bandpass', freq, 0.8); this.tone(185, t, 0.08, gain * 0.6); }
  clap(t, gain) { for (const d of [0, 0.012, 0.024]) this.noise(t + d, 0.11, gain, 'bandpass', 1200, 1.2); }
  hat(t, gain, dur = 0.04) { this.noise(t, dur, gain, 'highpass', 7500); }
  shaker(t, gain) { this.noise(t, 0.06, gain, 'highpass', 5200); }
  crackle(t) { this.noise(t, 0.012, 0.05 + Math.random() * 0.05, 'highpass', 2500); }

  tone(freq, t, dur, gain, type = 'sine') {
    const g = this.ctx.createGain();
    g.connect(this.bus);
    g.gain.setValueAtTime(gain, t);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    this.osc(type, freq, t, t + dur + 0.05, g);
  }

  beep(t, freq, dur, gain) { this.tone(freq, t, dur, gain, 'square'); }

  timpani(t, gain) {
    const { g } = this.voice(null, { cutoff: 600, verb: 0.8 });
    g.gain.setValueAtTime(gain, t);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 1.4);
    const o = this.osc('sine', 82, t, t + 1.5, g);
    o.frequency.exponentialRampToValueAtTime(70, t + 0.4);
    this.noise(t, 0.08, gain * 0.2, 'lowpass', 400);
  }

  morse(t, gain) {
    const code = pick(['.-.', '--.', '...', '-.-', '.--.']);
    let at = t;
    for (const c of code) { const d = c === '.' ? 0.06 : 0.18; this.tone(760, at, d, gain); at += d + 0.06; }
  }

  // ---------- beds: continuous layers that run until the style changes ----------

  keep(node) { this.beds.push(node); return node; }

  stopBeds() {
    const now = this.ctx?.currentTime || 0;
    for (const n of this.beds) {
      try {
        if (n.gain) { n.gain.cancelScheduledValues(now); n.gain.setTargetAtTime(0, now, 0.3); }
        if (n.stop) n.stop(now + 1.5);
      } catch { /* already stopped */ }
    }
    this.beds = [];
  }

  loopNoise(gain, type, freq, q = 0.7) {
    const src = this.keep(this.ctx.createBufferSource());
    src.buffer = this.noiseBuf; src.loop = true;
    const f = this.ctx.createBiquadFilter(); f.type = type; f.frequency.value = freq; f.Q.value = q;
    const g = this.keep(this.ctx.createGain());
    g.gain.value = 0;
    g.gain.setTargetAtTime(gain, this.ctx.currentTime, 1);
    src.connect(f).connect(g).connect(this.bus);
    src.start();
    return { src, f, g };
  }

  hiss(gain, freq) { this.loopNoise(gain, 'lowpass', freq); }
  rain(gain) { this.loopNoise(gain, 'bandpass', 2200, 0.4); this.loopNoise(gain * 0.6, 'lowpass', 500); }
  radio(gain) {
    const { g } = this.loopNoise(gain, 'bandpass', 1800, 2);
    const lfo = this.keep(this.ctx.createOscillator());
    const depth = this.ctx.createGain(); depth.gain.value = gain * 0.8;
    lfo.frequency.value = 0.13; lfo.connect(depth).connect(g.gain); lfo.start();
  }

  rumble(freq, gain) {
    const { f } = this.loopNoise(gain, 'bandpass', freq, 3);
    const lfo = this.keep(this.ctx.createOscillator());
    const depth = this.ctx.createGain(); depth.gain.value = 25;
    lfo.frequency.value = 0.4; lfo.connect(depth).connect(f.frequency); lfo.start();
  }

  hum(freq, gain) {
    const g = this.keep(this.ctx.createGain());
    g.gain.value = 0;
    g.gain.setTargetAtTime(gain, this.ctx.currentTime, 2);
    g.connect(this.bus);
    for (const [m, dt] of [[1, 0], [1.5, 3], [2, -4]]) {
      const o = this.keep(this.ctx.createOscillator());
      o.type = 'sine'; o.frequency.value = freq * m; o.detune.value = dt;
      o.connect(g); o.start();
    }
  }
}
