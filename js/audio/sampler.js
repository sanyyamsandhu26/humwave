// Deep multisample player for Humwave's real recorded instruments (guitars, pianos, Rhodes).
//
// Each instrument is a folder in /samples with an instrument.json made by tools/build-samples.ps1:
//   zones:    every recorded note, with the key range and loudness range it covers and its take number
//   releases: the sound a real string or key makes when it is let go (optional)
//
// What makes it sound real:
//   - loudness layers: a soft note plays a softly recorded sample (darker, rounder), not a loud one turned down
//   - round robins: repeated notes cycle through different takes, so nothing sounds machine-gunned
//   - release noises: fingers leaving the strings, dampers landing on piano strings
//   - expression per note: bends, slides and vibrato are pitch moves on the real recording
//   - a string can only ring once: replaying the same note cuts the last one like a real guitar
//   - natural damping: low notes ring longer after release than high ones

const ROOT = new URL('../../samples/', import.meta.url).href;
const cache = new Map(); // instrument folder -> { promise, done, data }

export function isSampleSetLoaded(dir) {
  const c = cache.get(dir);
  return !!(c && c.done);
}

// Instrument folders currently held in memory (loaded or still loading).
export function sampleSetsLoaded() {
  return [...cache.keys()];
}

// Lets go of an instrument's decoded audio (js/audio/memory.js decides when). Voices already playing it
// keep their own reference, so nothing cuts out; the memory is freed once they are gone too. Layers
// still loading in the background stop loading. Returns true if something was released.
export function releaseSampleSet(dir) {
  const c = cache.get(dir);
  if (!c) return false;
  c.cancelled = true;
  cache.delete(dir);
  return true;
}

async function decode(url) {
  const res = await fetch(url);
  if (!res.ok) throw new Error(`Missing sound file ${url.split('/').pop()} (${res.status})`);
  const bytes = await res.arrayBuffer();
  return window.Tone.getContext().rawContext.decodeAudioData(bytes);
}

// Fetch with a limit on how many files download at once (keeps phones responsive).
async function pool(items, limit, fn) {
  let i = 0;
  const run = async () => { while (i < items.length) { const k = i++; await fn(items[k], k); } };
  await Promise.all([...Array(Math.min(limit, items.length))].map(run));
}

// Loads an instrument. Resolves as soon as a playable core is ready (one loudness layer, one take per
// note, so you hear it within seconds); the remaining layers and takes keep loading behind it.
// data.complete resolves when everything is in (exports wait for it).
export function loadSampleSet(dir, onProgress) {
  if (cache.has(dir)) return cache.get(dir).promise;
  const entry = { done: false };
  entry.promise = (async () => {
    const base = `${ROOT}${dir}/`;
    const res = await fetch(`${base}instrument.json`);
    if (!res.ok) throw new Error(`Couldn't load the ${dir} instrument (${res.status})`);
    const meta = await res.json();
    if (!meta.zones) {
      const zr = await fetch(`${base}zones.json`);
      if (!zr.ok) throw new Error(`Couldn't load the ${dir} note map (${zr.status})`);
      Object.assign(meta, await zr.json());
    }
    const buffers = new Map();
    const data = { meta, zones: [], releases: [] };
    const all = [...meta.zones, ...(meta.releases || [])];
    const files = [...new Set(all.map((z) => z.f))];
    // Core: for every key range, the take-1 sample of the layer closest to a medium-loud touch.
    const core = new Set();
    const groups = new Map();
    meta.zones.forEach((z) => { const k = `${z.lo}-${z.hi}-${z.art || ""}`; if (!groups.has(k)) groups.set(k, []); groups.get(k).push(z); });
    groups.forEach((list) => {
      const best = list.slice().sort((a, b) => Math.abs((a.vl + a.vh) / 2 - 90) - Math.abs((b.vl + b.vh) / 2 - 90) || (a.rr || 0) - (b.rr || 0))[0];
      core.add(best.f);
    });
    let loaded = 0;
    const refresh = () => {
      const attach = (list) => (list || []).filter((z) => buffers.has(z.f)).map((z) => ({ ...z, buf: buffers.get(z.f) }));
      data.zones = attach(meta.zones);
      data.releases = attach(meta.releases);
    };
    const grab = async (f) => {
      if (entry.cancelled) return; // released while still loading: don't fill memory nobody wants
      try { buffers.set(f, await decode(base + f)); } catch (e) { console.warn(e.message); }
      loaded++;
      onProgress && onProgress(loaded / files.length);
    };
    await pool([...core], 6, grab);
    refresh();
    if (!data.zones.length) throw new Error(`The ${dir} instrument has no playable notes`);
    // The rest loads gently (two at a time, with a breather) because it decodes while music is playing:
    // decoding six at once took enough CPU to starve the audio thread on a laptop.
    data.complete = pool(files.filter((f) => !core.has(f)), 2, async (f) => { await grab(f); if (loaded % 12 === 0) refresh(); await new Promise((r) => setTimeout(r, 8)); })
      .then(() => { refresh(); entry.done = true; return data; });
    entry.data = data;
    return data;
  })();
  entry.promise.catch(() => cache.delete(dir));
  cache.set(dir, entry);
  return entry.promise;
}

// Where a recording's attack is over (the bow is moving, the air column is speaking): the first 5 ms
// window that reaches 80 % of the note's early peak. A slurred note starts here, so it has no new attack.
const attackEnds = new WeakMap();
function attackEnd(buf) {
  if (attackEnds.has(buf)) return attackEnds.get(buf);
  const x = buf.getChannelData(0);
  const sr = buf.sampleRate;
  const win = Math.round(sr * 0.005);
  const span = Math.min(x.length, Math.round(sr * 0.8));
  const env = [];
  for (let i = 0; i + win <= span; i += win) {
    let s = 0;
    for (let k = i; k < i + win; k++) s += x[k] * x[k];
    env.push(Math.sqrt(s / win));
  }
  const peak = Math.max(...env, 1e-9);
  const k = env.findIndex((e) => e >= peak * 0.8);
  const t = Math.min(0.3, Math.max(0.03, (k < 0 ? 0 : k) * 0.005));
  attackEnds.set(buf, t);
  return t;
}

export class DeepSampler {
  // data from loadSampleSet; output is a Tone node (or native AudioNode) to connect into.
  constructor(data, output, opts = {}) {
    const T = window.Tone;
    this.data = data;
    this.opts = opts;
    this.meta = data.meta;
    this.ctx = T.getContext().rawContext;
    this.out = this.ctx.createGain();
    this.out.gain.value = this.meta.gain ?? 1;
    T.connect(this.out, output);
    this.rr = new Map(); // which take was used last for each zone group
    this.ringing = new Map(); // midi -> voice (one string per pitch)
    this.voices = new Set();
    this.maxVoices = this.meta.polyphony || 32;
  }

  _pick(list, m, vel127, art) {
    // Articulation: short notes use the short recordings (staccato, spiccato, pizz), long notes the sustains.
    if (art && list.some((z) => z.art)) {
      const same = list.filter((z) => (z.art || "long") === art);
      if (same.some((z) => m >= z.lo && m <= z.hi)) list = same;
      else { const longs = list.filter((z) => (z.art || "long") === "long"); if (longs.length) list = longs; }
    }
    // Drum kits only play what they really have (no stretching a snare into a tom).
    if (this.meta.exact && !list.some((z) => m >= z.lo && m <= z.hi)) return null;
    // Nearest recorded pitch that covers this loudness; prefer exact key-range matches.
    let cands = list.filter((z) => m >= z.lo && m <= z.hi && vel127 >= z.vl && vel127 <= z.vh);
    if (!cands.length) cands = list.filter((z) => m >= z.lo && m <= z.hi);
    if (!cands.length) {
      let best = Infinity;
      list.forEach((z) => { const d = Math.abs(z.root - m); if (d < best) best = d; });
      cands = list.filter((z) => Math.abs(z.root - m) === best);
      const byVel = cands.filter((z) => vel127 >= z.vl && vel127 <= z.vh);
      if (byVel.length) cands = byVel;
    }
    if (cands.length <= 1) return cands[0];
    // Round robin: cycle through the takes of this note and layer.
    const key = `${cands[0].root}:${cands[0].vl}`;
    const n = ((this.rr.get(key) ?? Math.floor(Math.random() * cands.length)) + 1) % cands.length;
    this.rr.set(key, n);
    return cands.sort((a, b) => (a.rr || 0) - (b.rr || 0))[n];
  }

  // vel 0..1. opts: { bend: semitones to bend up from (e.g. -2), slide: semitones to slide from,
  //                   vib: true for vibrato on held notes, glide: legacy flag (treated as a short slide) }
  play(m, time, dur, vel = 0.8, opts = {}) {
    const ctx = this.ctx;
    const meta = this.meta;
    // Drums: a drummer never hits twice exactly alike, so the touch varies a little on every hit.
    const jit = meta.velJitter ? (Math.random() * 2 - 1) * meta.velJitter : 0;
    const v127 = Math.max(1, Math.min(127, Math.round(vel * 127 + jit)));
    time = Math.max(time, ctx.currentTime);
    dur = Math.max(0.03, dur);
    const art = dur < (meta.shortBelow ?? 0.3) ? "short" : "long";
    const z = this._pick(this.data.zones, m, v127, art);
    if (!z) return false;
    // One-shot instruments (drums): every hit rings out naturally, whatever the written length.
    if (meta.oneShot) dur = Math.max(dur, z.buf.duration);
    // Chokes: a closed hi-hat silences a ringing open one, like a real foot on the pedal.
    (meta.chokes?.[m] || []).forEach((c) => { const v = this.ringing.get(c); if (v) this._stop(v, time, 0.03); });
    const mute = this.opts.mute || opts.mute;
    if (mute) dur = Math.min(dur, 0.4); // a palm-muted string dies quickly

    // Legato (solo strings, winds, brass): one bow or one breath plays one note at a time. When a long note
    // starts as the last one ends, a player slurs: the old pitch stops at once and the new one arrives
    // already sounding, with no new bow or tongue attack. Without this, every note of a hummed melody
    // re-attacked while the previous one rang on under it (two violins instead of one).
    // Held notes under a moving line (the old note ends well after this one starts) and chords stay as they are.
    const prev = this.last;
    const slur = !!(meta.legato && art === "long" && prev && !prev.ended && prev.m !== m
      && time > prev.start + 0.05 && time >= prev.off - 0.12 && time <= prev.off + 0.06
      && Math.abs(m - prev.m) <= 12);
    if (slur) this._stop(prev, time, 0.12, true);

    // A string can only ring once: cut the same pitch if it is still sounding.
    const old = this.ringing.get(m);
    if (old && !meta.overlap) this._stop(old, time, 0.025);
    if (this.voices.size >= this.maxVoices) {
      const oldest = [...this.voices].sort((a, b) => a.start - b.start)[0];
      this._stop(oldest, time, 0.03);
    }

    const src = ctx.createBufferSource();
    src.buffer = z.buf;
    // Pitch through playbackRate (supported everywhere, including offline export rendering).
    const cents = (m - z.root) * 100 + (z.tune || 0);
    const rate = (c) => Math.pow(2, c / 1200);
    const pr = src.playbackRate;
    pr.setValueAtTime(rate(cents), time);

    // Expression on the real recording (strings only: a piano key cannot be bent).
    const expressive = !!meta.expressive;
    const bend = expressive ? opts.bend || 0 : 0;
    const slide = expressive ? opts.slide || (opts.glide ? -1 : 0) : 0;
    if (bend) {
      // A guitarist's bend: starts flat, pushes up with a slight overshoot-free curve.
      const rise = Math.min(0.25, Math.max(0.09, dur * 0.35));
      pr.setValueAtTime(rate(cents + bend * 100), time);
      pr.setValueAtTime(rate(cents + bend * 100), time + 0.04);
      pr.setTargetAtTime(rate(cents), time + 0.04, rise / 2.5);
    } else if (slide) {
      const glideT = Math.min(0.09, dur * 0.3);
      pr.setValueAtTime(rate(cents + slide * 100), time);
      pr.linearRampToValueAtTime(rate(cents), time + glideT);
    } else if (slur && expressive && Math.abs(m - prev.m) >= 3) {
      // A string player's shift on a wider slur: a quick, light slide in from a third of the way back.
      pr.setValueAtTime(rate(cents + (prev.m - m) * 33), time);
      pr.linearRampToValueAtTime(rate(cents), time + 0.045);
    }
    let lfo = null, lfoGain = null;
    const vib = expressive && (opts.vib || (meta.autoVibrato && dur >= 0.6));
    if (vib) {
      lfo = ctx.createOscillator();
      lfo.frequency.value = 5.2 + Math.random() * 0.8;
      lfoGain = ctx.createGain();
      const start = time + Math.min(0.35, dur * 0.35);
      lfoGain.gain.setValueAtTime(0, time);
      lfoGain.gain.setValueAtTime(0, start);
      lfoGain.gain.linearRampToValueAtTime(rate(cents) * (rate(meta.vibratoCents || 28) - 1), start + 0.3);
      lfo.connect(lfoGain).connect(pr);
      lfo.start(time);
    }

    // Touch: the layer picks the tone (soft = darker), this curve sets how much quieter a soft note is.
    // (Many libraries normalise each layer, so without it a soft note would be as loud as a hard one.)
    const level = (z.amp ?? 1) * Math.pow(Math.max(0.02, vel), meta.velCurve ?? 1);

    const g = ctx.createGain();
    g.gain.setValueAtTime(0, time);
    // A slurred note fades in under the old one (a 40 ms crossfade) instead of a fresh attack.
    g.gain.linearRampToValueAtTime(level, time + (slur ? 0.04 : meta.attack ?? 0.002));
    if (mute) g.gain.setTargetAtTime(level * 0.15, time + 0.02, 0.07); // the palm damps the string right away
    const cut = mute ? 1500 + vel * 1200 : z.cut;
    if (cut) {
      // The softest piano layer is the soft recording played through a darker filter, as the library intends.
      const lp = ctx.createBiquadFilter();
      lp.type = "lowpass"; lp.frequency.value = cut; lp.Q.value = 0.5;
      src.connect(lp).connect(g);
    } else src.connect(g);
    g.connect(this.out);
    // Slurred notes start past the recording's attack, where the note is already speaking.
    src.start(time, (z.offset || 0) + (slur ? attackEnd(z.buf) : 0));

    const voice = { src, g, lfo, start: time, off: time + dur, m, level, hold: mute ? level * 0.2 : level, ended: false };
    this.voices.add(voice);
    this.ringing.set(m, voice);
    this.last = voice;
    src.onended = () => {
      voice.ended = true;
      this.voices.delete(voice);
      if (this.ringing.get(m) === voice) this.ringing.delete(m);
      try { g.disconnect(); lfo && lfo.disconnect(); lfoGain && lfoGain.disconnect(); } catch (e) { /* gone */ }
    };

    // Release: natural damping, slower for low notes (like real piano dampers and thick strings).
    const off = time + dur;
    const relBase = z.rel ?? meta.release ?? 0.25;
    const rel = relBase * (1 + Math.max(0, (60 - m)) / 30);
    this._stop(voice, off, rel);
    if (lfo) lfo.stop(off + rel * 5 + 0.05);

    // Release noise (fingers leaving the strings, dampers landing).
    if (this.data.releases.length && dur > 0.08) {
      const r = this._pick(this.data.releases, m, v127);
      if (r) {
        const rs = ctx.createBufferSource();
        rs.buffer = r.buf;
        rs.playbackRate.value = Math.pow(2, (m - r.root) / 12);
        const rg = ctx.createGain();
        rg.gain.value = (meta.releaseGain ?? 0.5) * (0.5 + vel * 0.5) * (r.amp ?? 1);
        rs.connect(rg).connect(this.out);
        rs.start(off);
        rs.onended = () => { try { rg.disconnect(); } catch (e) { /* gone */ } };
      }
    }
  }

  // force: also cut a note that is already in its release (a slur ends the old note's ring-out at once).
  _stop(voice, when, tau, force = false) {
    if (!voice || voice.ended) return;
    if (voice.stopAt != null && voice.stopAt <= when && !force) return;
    voice.stopAt = when;
    const g = voice.g.gain;
    try {
      if (g.cancelAndHoldAtTime) g.cancelAndHoldAtTime(when); // keep whatever level the note has decayed to
      else { g.cancelScheduledValues(when); g.setValueAtTime(voice.hold ?? voice.level, when); }
      g.setTargetAtTime(0, when, Math.max(0.005, tau / 3));
      voice.src.stop(when + Math.max(0.05, tau * 2.5));
    } catch (e) { /* already stopped */ }
  }

  releaseAll() {
    const now = this.ctx.currentTime;
    this.voices.forEach((v) => this._stop(v, now, 0.06));
  }

  dispose() {
    this.releaseAll();
    setTimeout(() => { try { this.out.disconnect(); } catch (e) { /* gone */ } }, 400);
  }
}
