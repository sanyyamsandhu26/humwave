// Frees decoded instrument samples that nothing needs any more.
//
// Decoded audio is 32-bit float, about 4x the size of the FLAC/MP3 it came from: the grand piano alone
// is about 200 MB in memory. Without this, every instrument you ever tried stayed in memory until the
// tab closed, which crashes phones after a few instrument changes.
//
// What stays: the instrument you have picked, every instrument in the song, and anything a sound is
// still playing on (previews, exports). Everything else is let go a little while after the last change,
// so flicking between instruments doesn't re-decode them. Files stay in the offline cache, so bringing
// an instrument back only costs the decode, not a download.
import { sampleSetsLoaded, releaseSampleSet } from './sampler.js';
import { soundfontsLoaded, releaseSoundfont, soundfontKey } from './soundfont.js';
import { kitSampleDir } from './drums.js';

const live = new Map(); // memory key -> number of Voices using it right now

// The cache key an instrument's samples live under, or null if it has no samples (synths, electronic kits).
export function memoryKey(inst) {
  const src = inst && inst.src;
  if (!src) return null;
  if (src.type === 'deep') return `deep:${src.dir}`;
  if (src.type === 'sf') return `sf:${soundfontKey(src)}`;
  if (src.type === 'kit') { const dir = kitSampleDir(src.kit); return dir ? `deep:${dir}` : null; } // live kits play recorded drums
  return null;
}

export function retain(inst) {
  const k = memoryKey(inst);
  if (k) live.set(k, (live.get(k) || 0) + 1);
}

export function release(inst) {
  const k = memoryKey(inst);
  if (!k || !live.has(k)) return;
  const n = live.get(k) - 1;
  if (n > 0) live.set(k, n); else live.delete(k);
}

// Releases every loaded sample set not used by `keep` (instruments) or a live Voice.
// Returns the keys it freed.
export function trimMemory(keep) {
  const wanted = new Set(keep.map(memoryKey).filter(Boolean));
  live.forEach((_, k) => wanted.add(k));
  const freed = [];
  sampleSetsLoaded().forEach((dir) => {
    const k = `deep:${dir}`;
    if (!wanted.has(k) && releaseSampleSet(dir)) freed.push(k);
  });
  soundfontsLoaded().forEach((key) => {
    const k = `sf:${key}`;
    if (!wanted.has(k) && releaseSoundfont(key)) freed.push(k);
  });
  return freed;
}

let timer;
// Trims after `delay` ms of quiet; getKeep() is asked at that moment, so it sees the latest song.
export function scheduleTrim(getKeep, delay = 20000) {
  clearTimeout(timer);
  timer = setTimeout(() => {
    try { trimMemory(getKeep()); } catch (e) { console.warn('memory trim failed', e); }
  }, delay);
}
