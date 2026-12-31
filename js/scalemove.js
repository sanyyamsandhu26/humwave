// Moves notes from one scale to another. Each note keeps its place in the scale (the 3rd stays the 3rd), so
// E minor becomes E major and chords stay chords. Going back gives exactly the notes you started with.
// Bench: tools/scaletest.js.
import { SCALES, HARMONY_FOR_SCALE, mod, parentScale, snapToScale } from './theory.js';

const isPitched = (role) => !['drums', 'sfx'].includes(role);
// The wand writes chords and bass in a 7-note scale even when the song's scale has 5 or 6 notes, so they stay in one.
const isHarmony = (role) => ['chords', 'bass'].includes(role);

// One pitch, in the same key, from scale `from` to scale `to`. Notes outside `from` go to the nearest one that fits.
export function placeNote(m, key, from, to, role) {
  if (from === to) return m;
  const seven = isHarmony(role) ? (s) => HARMONY_FOR_SCALE[s] || 'minor' : parentScale;
  const pitch = Math.round(m), above = mod(pitch - key, 12);
  const step = SCALES[seven(from)].indexOf(above);
  const moved = step < 0 ? pitch : pitch + SCALES[seven(to)][step] - above;
  return snapToScale(moved, key, isHarmony(role) ? seven(to) : to);
}

// A stem outside the scale it was written in carries `home`: that scale and the first pitches, in the song's key.
// It is ignored when it no longer explains the stem's notes (say, after an edit elsewhere or in a damaged file).
function homeOf(stem, key, scale) {
  const h = stem.home, notes = stem.phrase.notes;
  const fits = h && Object.hasOwn(SCALES, h.scale) && Array.isArray(h.m) && h.m.length === notes.length
    && notes.every((n, i) => n.m === placeNote(h.m[i], key, h.scale, scale, stem.role));
  return fits ? h : { scale, m: notes.map((n) => n.m) };
}

export function rescaleStem(stem, key, from, to) {
  if (!isPitched(stem.role) || from === to) return;
  const home = homeOf(stem, key, from);
  stem.phrase.notes.forEach((n, i) => { n.m = placeNote(home.m[i], key, home.scale, to, stem.role); });
  if (home.scale === to) delete stem.home; else stem.home = home;
}

// Up or down by semitones: a key change or an octave button.
export function shiftStem(stem, by) {
  if (!isPitched(stem.role)) return;
  stem.phrase.notes.forEach((n) => { n.m += by; });
  if (stem.home && Array.isArray(stem.home.m)) stem.home.m = stem.home.m.map((m) => m + by);
}
