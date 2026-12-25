// Loads real recorded instrument samples from the free midi-js-soundfonts library
// (https://github.com/gleitz/midi-js-soundfonts). Files are fetched only when an instrument is used,
// then kept in memory while needed (see memory.js). Only every third note is decoded; the sampler re-pitches the rest.

import { isHeld, isSilent, prepareLoop } from './sustain.js';

const BASE = 'https://gleitz.github.io/midi-js-soundfonts/';
const PC = { C: 0, Db: 1, D: 2, Eb: 3, E: 4, F: 5, Gb: 6, G: 7, Ab: 8, A: 9, Bb: 10, B: 11 };
const cache = new Map();

function b64ToArrayBuffer(b64) {
  const bin = atob(b64);
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  return bytes.buffer;
}

export function soundfontKey(src) {
  return `${src.bank}/${src.name}`;
}

export function isSoundfontLoaded(src) {
  const c = cache.get(soundfontKey(src));
  return !!(c && c.done);
}

// Sounds currently held in memory, and a way to let one go (js/audio/memory.js decides when).
export function soundfontsLoaded() {
  return [...cache.keys()];
}

export function releaseSoundfont(key) {
  return cache.delete(key);
}

// Returns a promise of { [midiNumber]: AudioBuffer }.
export function loadSoundfont(src, range = [21, 108]) {
  const key = soundfontKey(src);
  if (cache.has(key)) return cache.get(key).promise;
  const entry = { done: false };
  entry.promise = (async () => {
    const res = await fetch(`${BASE}${src.bank}/${src.name}-mp3.js`);
    if (!res.ok) throw new Error(`Couldn't load the ${src.name} sound (${res.status})`);
    const text = await res.text();
    const re = /"([A-G]b?)(-?\d)"\s*:\s*"data:audio\/[a-z0-9]+;base64,([^"]+)"/g;
    const found = [];
    let m;
    while ((m = re.exec(text))) {
      const midi = (parseInt(m[2], 10) + 1) * 12 + PC[m[1]];
      found.push({ midi, b64: m[3] });
    }
    if (!found.length) throw new Error(`The ${src.name} sound file was empty`);
    const lo = range[0] - 6, hi = range[1] + 6;
    let pick = found.filter((f) => f.midi >= lo && f.midi <= hi && f.midi % 3 === 0);
    if (pick.length < 3) pick = found.filter((f) => f.midi % 3 === 0);
    if (!pick.length) pick = found;
    const ctx = window.Tone.getContext().rawContext;
    const out = {};
    await Promise.all(pick.map(async (f) => {
      try {
        const buf = await ctx.decodeAudioData(b64ToArrayBuffer(f.b64));
        if (isSilent(buf)) return; // a few top notes in the library are blank: the nearest real one plays instead
        out[f.midi] = buf;
        if (isHeld(src.name)) prepareLoop(buf); // so a long note doesn't stop when the recording does
      } catch (e) { /* skip a note that fails to decode */ }
    }));
    if (!Object.keys(out).length) throw new Error(`Couldn't decode the ${src.name} sound`);
    entry.done = true;
    return out;
  })();
  entry.promise.catch(() => cache.delete(key));
  cache.set(key, entry);
  return entry.promise;
}
