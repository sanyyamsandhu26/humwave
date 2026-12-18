// Music theory helpers: notes, scales, chords, key detection, randomness.

export const NOTE_NAMES = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B'];

export const SCALES = {
  major: [0, 2, 4, 5, 7, 9, 11],
  minor: [0, 2, 3, 5, 7, 8, 10],
  dorian: [0, 2, 3, 5, 7, 9, 10],
  phrygian: [0, 1, 3, 5, 7, 8, 10],
  lydian: [0, 2, 4, 6, 7, 9, 11],
  mixolydian: [0, 2, 4, 5, 7, 9, 10],
  harmonicMinor: [0, 2, 3, 5, 7, 8, 11],
  minorPent: [0, 3, 5, 7, 10],
  majorPent: [0, 2, 4, 7, 9],
  blues: [0, 3, 5, 6, 7, 10],
};

export const SCALE_LABELS = {
  major: 'Major', minor: 'Minor', dorian: 'Dorian', phrygian: 'Phrygian', lydian: 'Lydian',
  mixolydian: 'Mixolydian', harmonicMinor: 'Harmonic minor', minorPent: 'Minor pentatonic',
  majorPent: 'Major pentatonic', blues: 'Blues',
};

// The 7-note mode used to build chords for each melody scale.
export const HARMONY_FOR_SCALE = {
  major: 'major', minor: 'minor', dorian: 'dorian', phrygian: 'phrygian', lydian: 'lydian',
  mixolydian: 'mixolydian', harmonicMinor: 'harmonicMinor', minorPent: 'minor',
  majorPent: 'major', blues: 'mixolydian',
};

export const isMinorish = (scale) => ['minor', 'dorian', 'phrygian', 'harmonicMinor', 'minorPent', 'blues'].includes(scale);

export const mod = (n, m) => ((n % m) + m) % m;
export const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
export const midiToName = (m) => NOTE_NAMES[mod(Math.round(m), 12)] + (Math.floor(Math.round(m) / 12) - 1);
export const freqToMidi = (f) => 69 + 12 * Math.log2(f / 440);
export const midiToFreq = (m) => 440 * Math.pow(2, (m - 69) / 12);

export function scalePcs(root, scale) {
  return (SCALES[scale] || SCALES.minor).map((i) => mod(root + i, 12));
}

export function inScale(m, root, scale) {
  return scalePcs(root, scale).includes(mod(m, 12));
}

// Nearest MIDI note that is in the scale (ties go down, which sounds more natural for hums).
export function snapToScale(m, root, scale) {
  const r = Math.round(m);
  const pcs = scalePcs(root, scale);
  for (let d = 0; d <= 6; d++) {
    if (pcs.includes(mod(r - d, 12)) && (d === 0 || Math.abs(m - (r - d)) <= Math.abs(m - (r + d)) || !pcs.includes(mod(r + d, 12)))) return r - d;
    if (pcs.includes(mod(r + d, 12))) return r + d;
  }
  return r;
}

// Move a note by `steps` scale degrees (positive = up).
export function stepInScale(m, steps, root, scale) {
  const pcs = scalePcs(root, scale).slice().sort((a, b) => a - b);
  let n = snapToScale(m, root, scale);
  const dir = Math.sign(steps);
  for (let i = 0; i < Math.abs(steps); i++) {
    do { n += dir; } while (!pcs.includes(mod(n, 12)));
  }
  return n;
}

// Diatonic chord on a degree (1-7) of a 7-note mode. Returns pitch classes, root first.
export function diatonicChord(keyRoot, mode, degree, size = 3) {
  const sc = SCALES[mode] && SCALES[mode].length === 7 ? SCALES[mode] : SCALES.minor;
  const idx = mod(degree - 1, 7);
  const pcs = [];
  for (let i = 0; i < size; i++) pcs.push(mod(keyRoot + sc[(idx + i * 2) % 7], 12));
  return pcs;
}

export function chordQuality(pcs) {
  const third = mod(pcs[1] - pcs[0], 12);
  const fifth = mod(pcs[2] - pcs[0], 12);
  if (third === 4 && fifth === 7) return '';
  if (third === 3 && fifth === 7) return 'm';
  if (third === 3 && fifth === 6) return 'dim';
  if (third === 4 && fifth === 8) return 'aug';
  return '';
}

const ROMAN = ['I', 'II', 'III', 'IV', 'V', 'VI', 'VII'];
export function romanFor(keyRoot, mode, degree) {
  const q = chordQuality(diatonicChord(keyRoot, mode, degree, 3));
  const r = ROMAN[mod(degree - 1, 7)];
  if (q === 'm') return r.toLowerCase();
  if (q === 'dim') return r.toLowerCase() + '°';
  return r;
}
export function chordName(keyRoot, mode, degree) {
  const pcs = diatonicChord(keyRoot, mode, degree, 3);
  return NOTE_NAMES[pcs[0]] + chordQuality(pcs);
}

// Voice pitch classes as MIDI notes close to a target centre.
export function voiceChord(pcs, centre = 60, spread = false) {
  const notes = pcs.map((pc) => {
    let n = centre - 6 + mod(pc - (centre - 6), 12);
    return n;
  }).sort((a, b) => a - b);
  if (spread && notes.length >= 3) notes[1] += 12;
  return notes.sort((a, b) => a - b);
}

// Krumhansl-Schmuckler key finding from notes weighted by duration.
const KS_MAJOR = [6.35, 2.23, 3.48, 2.33, 4.38, 4.09, 2.52, 5.19, 2.39, 3.66, 2.29, 2.88];
const KS_MINOR = [6.33, 2.68, 3.52, 5.38, 2.6, 3.53, 2.54, 4.75, 3.98, 2.69, 3.34, 3.17];
export function detectKey(notes) {
  const hist = new Array(12).fill(0);
  notes.forEach((n) => { hist[mod(Math.round(n.m), 12)] += Math.max(0.05, n.d); });
  if (hist.every((h) => h === 0)) return null;
  const corr = (a, b) => {
    const ma = a.reduce((s, x) => s + x, 0) / 12, mb = b.reduce((s, x) => s + x, 0) / 12;
    let num = 0, da = 0, db = 0;
    for (let i = 0; i < 12; i++) { num += (a[i] - ma) * (b[i] - mb); da += (a[i] - ma) ** 2; db += (b[i] - mb) ** 2; }
    return num / Math.sqrt(da * db || 1);
  };
  // Short hums have few notes, so the main test is "which scale holds what was sung" (weighted by length),
  // then the classic Krumhansl profile, then where the line starts and ends (melodies tend to land on home).
  const total = hist.reduce((s, h) => s + h, 0);
  const firstPc = mod(Math.round(notes[0].m), 12);
  const lastPc = mod(Math.round(notes[notes.length - 1].m), 12);
  const longest = notes.reduce((a, b) => (b.d > a.d ? b : a), notes[0]);
  const longPc = mod(Math.round(longest.m), 12);
  const all = [];
  for (let r = 0; r < 12; r++) {
    const rot = (p) => p.map((_, i) => p[mod(i - r, 12)]);
    for (const mode of ['major', 'minor']) {
      const pcs = scalePcs(r, mode);
      const fit = pcs.reduce((s, pc) => s + hist[pc], 0) / total;
      const ks = corr(hist, rot(mode === 'major' ? KS_MAJOR : KS_MINOR));
      const home = (lastPc === r ? 0.12 : 0) + (firstPc === r ? 0.05 : 0) + (longPc === r ? 0.05 : 0);
      all.push({ score: fit * 2 + ks * 0.5 + home, fit, ks, root: r, mode });
    }
  }
  all.sort((a, b) => b.score - a.score);
  // Relative major/minor share their notes, so the margin is measured against the best *different* scale.
  const best = all[0];
  const relRoot = best.mode === 'major' ? mod(best.root + 9, 12) : mod(best.root + 3, 12);
  const rival = all.find((k) => k !== best && !(k.root === relRoot && k.mode !== best.mode)) || all[1];
  const distinct = hist.filter((h) => h > 0).length;
  // "Confident" = the scale holds nearly everything sung and there were enough different notes to tell.
  return { ...best, margin: best.score - rival.score, confident: best.fit >= 0.9 && distinct >= 4 && notes.length >= 5 };
}

// The 7-note scale a 5- or 6-note scale lives in (so snapping never squeezes a hum into a pentatonic box).
export function parentScale(scale) {
  if (scale === 'minorPent' || scale === 'blues') return 'minor';
  if (scale === 'majorPent') return 'major';
  return SCALES[scale] ? scale : 'minor';
}

// Gentle snap: keep the nearest semitone unless it is out of the key AND the sung pitch sat close to
// the boundary with an in-key neighbour. Deliberate out-of-key notes survive.
// `tolerance` = how close (in semitones) to the half-way point between two notes counts as "in between".
export function softSnap(m, root, scale, tolerance = 0.3) {
  const sc = parentScale(scale);
  const k = Math.round(m);
  if (inScale(k, root, sc)) return k;
  const frac = m - k; // -0.5..0.5
  const edge = 0.5 - tolerance;
  if (frac >= edge && inScale(k + 1, root, sc)) return k + 1;
  if (frac <= -edge && inScale(k - 1, root, sc)) return k - 1;
  return k;
}

// Small seeded random generator so the wand can be re-rolled deterministically.
export function rng(seed) {
  let a = seed >>> 0;
  const next = () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  return {
    next,
    int: (lo, hi) => lo + Math.floor(next() * (hi - lo + 1)),
    pick: (arr) => arr[Math.floor(next() * arr.length)],
    chance: (p) => next() < p,
    shuffle: (arr) => { const c = arr.slice(); for (let i = c.length - 1; i > 0; i--) { const j = Math.floor(next() * (i + 1)); [c[i], c[j]] = [c[j], c[i]]; } return c; },
  };
}

export const quantize = (t, grid = 0.25) => Math.round(t / grid) * grid;
