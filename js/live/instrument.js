// Humwave live mode: a real recorded instrument that follows the voice.
//
//   const live = new LiveEngine(); await live.open();
//   const inst = await LiveInstrument.load(live.ctx, 'strings-violin', { root: 0, scale: 'minor' });
//   inst.attach(live); await live.start();
//
// One voice at a time (a singer sings one note). Everything starts at the live context's currentTime;
// Tone's scheduler and its lookAhead are never involved. It reads the same recordings as the song's
// sampler (js/audio/sampler.js), so an instrument the song already uses costs no extra memory.
//
//  - Attack: 'instant' starts at the onset on the last pitch heard and moves to the right note as soon as
//    the detector knows it. 'sure' stays silent until the pitch is known: later, but never a wrong note.
//  - Scale snap: the note is the scale tone nearest to the centre of the sung pitch (a slow average).
//  - Bend: what the voice does around that centre (vibrato, small scoops) bends the recording. A singer who
//    is steadily flat still sounds in tune. Keyed and hammered instruments don't bend.
//  - Loudness: blown and bowed instruments follow the voice all the way through the note. Plucked and
//    struck ones take the loudest moment of the first 60 ms, then ring on their own.
import { loadSampleSet } from '../audio/sampler.js';
import { snapToScale } from '../theory.js';
import { velocityFromDb } from './detector.js';

const SUSTAINED = /^(strings-(?!pizz)|brass|wind)/;
const NO_PITCH_S = 0.09;      // a provisional note with no pitch after this was a breath or a consonant
const TOUCH_S = 0.06;         // how long a struck note may still correct its loudness
const STALE_S = 2;            // the last pitch heard is no guess at all after this long

const BODY_DB = -20;          // blown and bowed recordings are all brought to this level (RMS) before the voice shapes them
const SKIP_S = 0.25;          // at most this much of a slow bow or breath attack is skipped

const ratio = (semis) => Math.pow(2, semis / 12);

export class LiveInstrument {
  static async load(ctx, dir, opts = {}, onProgress) {
    const data = await loadSampleSet(dir, onProgress);
    return new LiveInstrument(ctx, data, { sustained: SUSTAINED.test(dir), ...opts });
  }

  constructor(ctx, data, opts = {}) {
    this.ctx = ctx; this.data = data; this.meta = data.meta;
    this.root = opts.root ?? 0;                 // key, 0 = C
    this.scale = opts.scale ?? null;            // a name from theory.js SCALES; null = every semitone
    this.attack = opts.attack ?? 'instant';
    this.sustained = !!opts.sustained;
    this.bend = opts.bend ?? (this.sustained || this.meta.expressive ? 1 : 0);
    this.out = ctx.createGain();
    this.out.gain.value = (this.meta.gain ?? 1) * (opts.volume ?? 0.8);
    this.out.connect(opts.output || ctx.destination);
    this.heads = new WeakMap();                 // recording -> { at, gain }: where it speaks (s), level correction
    this.takes = new Map();
    this.note = null; this.voice = null;
    this.lastPitchAt = -1e9;
    // Find the start of every recording now, so no note pays for it while performing.
    for (const z of data.zones) this.head(z);
  }

  attach(engine) {
    this.detach();
    this.engine = engine; engine.pitchMs = 0;
    this.fns = {
      noteOn: (e) => this.noteOn(e), noteFix: (e) => this.noteFix(e), noteOff: () => this.noteOff(),
      pitch: (e) => this.pitch(e), level: (e) => this.level(e),
    };
    for (const k in this.fns) engine.on(k, this.fns[k]);
    return this;
  }

  detach() {
    if (!this.engine) return;
    for (const k in this.fns) this.engine.off(k, this.fns[k]);
    this.engine.pitchMs = 0; this.engine = null;
    this.noteOff();
  }

  dispose() {
    this.detach();
    setTimeout(() => { try { this.out.disconnect(); } catch { /* gone */ } }, 600);
  }

  snap(m) { return this.scale ? snapToScale(m, this.root, this.scale) : Math.round(m); }

  // ---------- Detector events ----------
  noteOn(e) {
    const now = this.ctx.currentTime;
    const legato = !!e.legato;
    const old = this.voice;
    this.note = { at: now, on: e.time, fixed: !e.provisional, target: null, center: e.midi, peak: e.envDb ?? e.db ?? -30, awayAt: 0 };
    if (!e.provisional) this.play(this.snap(e.midi), legato ? old : null);
    else if (this.attack === 'instant' && e.midi != null && now - this.lastPitchAt < STALE_S) {
      if (this.engine) this.engine.pitchMs = 0;
      this.play(this.snap(e.midi), null);
    }
  }

  noteFix(e) {
    const n = this.note; if (!n) return;
    n.fixed = true; n.center = e.midi;
    const target = this.snap(e.midi);
    if (n.target == null) {
      // This note waited for its pitch: tell the latency meter.
      if (this.engine) this.engine.pitchMs = (e.time - n.on) * 1000;
      this.play(target, null);
    } else if (target !== n.target) this.correct(target);
  }

  noteOff() {
    this.note = null;
    if (this.voice) this.fade(this.voice, this.releaseTime(this.voice.m) / 3);
  }

  pitch(e) {
    this.lastPitchAt = this.ctx.currentTime;
    const n = this.note;
    if (!n || !n.fixed || !e.stable || n.target == null) return;
    this.touch(e.envDb);
    const off = e.midi - n.center;
    if (Math.abs(off) > 1.5) return;            // an octave slip, or a new note the detector will announce
    const dt = Math.min(0.03, Math.max(0, e.time - (n.pitchAt ?? e.time))); n.pitchAt = e.time;
    n.center += off * (1 - Math.exp(-dt / 0.12));
    // The centre has settled on another scale tone (a scoop arriving, a slow slide): go there.
    const near = this.snap(n.center);
    if (near !== n.target && Math.abs(n.center - n.target) - Math.abs(n.center - near) > 0.3) {
      if (!n.awayAt) n.awayAt = e.time;
      else if (e.time - n.awayAt > 0.04) { n.awayAt = 0; this.play(near, this.voice); }
    } else n.awayAt = 0;
    if (this.bend && this.voice) {
      const semis = Math.max(-0.9, Math.min(0.9, e.midi - n.center)) * this.bend;
      this.tune(this.voice, semis, 0.006);
    }
  }

  level(e) {
    const n = this.note;
    if (n && !n.fixed && n.target != null && this.ctx.currentTime - n.at > NO_PITCH_S) { this.noteOff(); return; }
    if (n) this.touch(e.envDb);
    this.sustain();
  }

  // ---------- Sound ----------
  // Start a note. `from` is the voice it grows out of when the singer moves without a new attack.
  play(m, from) {
    const n = this.note; if (!n) return;
    n.target = m;
    if (from && !from.ended && this.bend && Math.abs(m - from.m) <= 2) {
      // A step on an instrument that can slide: slide the string instead of changing recordings.
      if (from.dying) {        // the detector closes the old note first; bring it back
        const t = this.ctx.currentTime;
        from.g.gain.cancelScheduledValues(t);
        from.g.gain.setTargetAtTime(1, t, 0.01);
        from.src.stop(t + 600); // a later stop replaces the one fade() asked for
        from.dying = false;
      }
      from.m = m; this.tune(from, 0, 0.02);
      this.voice = from;
      return;
    }
    const old = this.voice;
    if (from && this.sustained) this.start(m, 0.12, 0.02);       // slur: skip the bow or tongue attack
    else this.start(m, 0, this.sustained ? 0.006 : 0.001);
    // Blown and bowed notes hand over quickly; a string or key damps in its own time.
    if (old) this.fade(old, this.sustained ? 0.012 : Math.min(0.04, this.releaseTime(old.m) / 3));
  }

  // The provisional pitch was wrong: carry on from the same moment of the right recording, so the
  // attack is not heard twice.
  correct(m) {
    const n = this.note, old = this.voice;
    n.target = m;
    this.start(m, old ? this.ctx.currentTime - old.at : 0, 0.002);
    if (old) this.fade(old, 0.002);
  }

  start(m, into, fadeIn) {
    const ctx = this.ctx, now = ctx.currentTime;
    const vel = velocityFromDb(this.note.peak);
    const z = this.pick(m, vel);
    if (!z) { this.voice = null; return; }
    const src = ctx.createBufferSource(); src.buffer = z.buf;
    const v = { src, z, m, at: now - into, pos: 0, posAt: now, rate: 1, ended: false, dying: false };
    v.rate = ratio(m - z.root + (z.tune || 0) / 100);
    src.playbackRate.value = v.rate;
    const g = v.g = ctx.createGain(); g.gain.value = 0;
    g.gain.setValueAtTime(0, now); g.gain.linearRampToValueAtTime(1, now + fadeIn);
    const e = v.e = ctx.createGain(); e.gain.value = this.loud(z, this.note.peak);
    let tail = src;
    if (z.cut) { const lp = ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = z.cut; lp.Q.value = 0.5; src.connect(lp); tail = lp; }
    tail.connect(g).connect(e).connect(this.out);
    v.pos = Math.min(this.head(z).at + into * v.rate, z.buf.duration * 0.5);
    src.start(now, v.pos);
    src.onended = () => { v.ended = true; if (this.voice === v) this.voice = null; try { e.disconnect(); } catch { /* gone */ } };
    this.voice = v;
    return v;
  }

  fade(v, tau) {
    if (v.ended) return;
    const t = this.ctx.currentTime;
    if (v.dying && v.dying <= tau) return;
    v.dying = tau;
    const p = v.g.gain;
    if (p.cancelAndHoldAtTime) p.cancelAndHoldAtTime(t); else p.cancelScheduledValues(t);
    p.setTargetAtTime(0, t, tau);
    try { v.src.stop(t + tau * 8); } catch { /* already over */ }
  }

  // Pitch of a sounding voice: `semis` away from its note.
  tune(v, semis, tau) {
    if (v.ended) return;
    const t = this.ctx.currentTime, rate = ratio(v.m - v.z.root + (v.z.tune || 0) / 100 + semis);
    v.pos += (t - v.posAt) * v.rate; v.posAt = t; v.rate = rate;
    v.src.playbackRate.setTargetAtTime(rate, t, tau);
  }

  loud(z, db) {
    const g = this.head(z).gain;
    // Blown and bowed: every 10 dB in the voice is 6 dB in the instrument, full at -12 dBFS.
    if (this.sustained) return g * Math.pow(10, Math.max(-30, Math.min(0, (db + 12) * 0.6)) / 20);
    return g * Math.pow(velocityFromDb(db), this.meta.velCurve ?? 1);
  }

  touch(db) {
    const n = this.note, v = this.voice;
    if (!n || !v || v.dying || db == null) return;
    const t = this.ctx.currentTime;
    if (!this.sustained) {
      if (t - n.at > TOUCH_S || db <= n.peak) return;
      n.peak = db;
      v.e.gain.setTargetAtTime(this.loud(v.z, db), t, 0.004);
    } else {
      n.peak = db;
      v.e.gain.setTargetAtTime(this.loud(v.z, db), t, 0.02);
    }
  }

  // The recordings of blown and bowed notes last a few seconds. Before one runs out, blend into its own
  // middle, so a long hum doesn't fall silent.
  sustain() {
    const v = this.voice;
    if (!this.sustained || !this.note || !v || v.dying || v.ended) return;
    const pos = v.pos + (this.ctx.currentTime - v.posAt) * v.rate;
    if (pos < v.z.buf.duration - 0.8 * v.rate) return;
    const w = this.start(v.m, 1, 0.25);
    if (w) this.fade(v, 0.2);
  }

  releaseTime(m) { return (this.meta.release ?? 0.25) * (1 + Math.max(0, 60 - m) / 30); }

  pick(m, vel) {
    // Blown and bowed: always the strong layer. The soft ones take up to a second to speak, and the voice
    // already shapes the loudness, so a note can also grow without changing recordings.
    const v127 = this.sustained ? 127 : Math.max(1, Math.min(127, Math.round(vel * 127)));
    let list = this.data.zones;
    if (this.sustained) { const long = list.filter((z) => (z.art || 'long') === 'long'); if (long.length) list = long; }
    let c = list.filter((z) => m >= z.lo && m <= z.hi);
    if (!c.length) {
      const d = Math.min(...list.map((z) => Math.abs(z.root - m)));
      c = list.filter((z) => Math.abs(z.root - m) === d);
    }
    const layer = c.filter((z) => v127 >= z.vl && v127 <= z.vh);
    if (layer.length) c = layer;
    if (c.length < 2) return c[0];
    const key = `${c[0].root}:${c[0].vl}`, k = ((this.takes.get(key) ?? -1) + 1) % c.length;
    this.takes.set(key, k);
    return c[k];
  }

  // Where a recording speaks, and how far it is from the common level. Silence or a slow swell before the
  // note is pure latency here.
  //  - plucked and struck: 30 dB below the peak of the first 300 ms, less 1 ms
  //  - blown and bowed: the first 5 ms window within 8 dB of the note's steady level
  head(z) {
    let h = this.heads.get(z.buf);
    if (h) return h;
    const x = z.buf.getChannelData(0), sr = z.buf.sampleRate, s0 = Math.round((z.offset || 0) * sr);
    h = { at: s0 / sr, gain: z.amp ?? 1 };
    if (this.sustained) {
      const rms = (a, b) => { let s = 0; b = Math.min(b, x.length); for (let i = a; i < b; i++) s += x[i] * x[i]; return Math.sqrt(s / Math.max(1, b - a)); };
      const body = rms(s0 + Math.round(0.3 * sr), s0 + Math.round(1.5 * sr)), w = Math.round(0.005 * sr);
      if (body > 1e-5) {
        let i = s0; const last = s0 + Math.round(SKIP_S * sr);
        while (i < last && rms(i, i + w) < body * 0.4) i += w;
        h.at = i / sr;
        h.gain = Math.min(30, Math.pow(10, BODY_DB / 20) / body) / (this.meta.gain ?? 1);
      }
    } else {
      const end = Math.min(x.length, s0 + Math.round(0.3 * sr));
      let peak = 0;
      for (let i = s0; i < end; i++) { const a = Math.abs(x[i]); if (a > peak) peak = a; }
      let i = s0; const th = peak * 0.0316;
      while (i < end && Math.abs(x[i]) < th) i++;
      if (i < end) h.at = Math.max(s0, i - Math.round(0.001 * sr)) / sr;
    }
    this.heads.set(z.buf, h);
    return h;
  }
}
