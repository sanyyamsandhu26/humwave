// The magic wand: turns a hum/beatbox (or nothing) into several ideas in the chosen style.
// Everything is generated from music-theory rules and the genre profiles; nothing is copied from songs.
import { DRUM_LANES } from './data/genres.js';
import {
  rng, snapToScale, softSnap, stepInScale, diatonicChord, HARMONY_FOR_SCALE, voiceChord, mod, quantize, romanFor, chordName, isMinorish,
} from './theory.js';

const harmonyMode = (project) => HARMONY_FOR_SCALE[project.scale] || 'minor';

export function chordAt(project, prog, bar, sevenths = false) {
  return diatonicChord(project.key, harmonyMode(project), prog[mod(bar, prog.length)], sevenths ? 4 : 3);
}
export function progLabel(project, prog) {
  return prog.map((d) => romanFor(project.key, harmonyMode(project), d)).join(' – ');
}
export function progNames(project, prog) {
  return prog.map((d) => chordName(project.key, harmonyMode(project), d)).join(' ');
}

function mkPhrase(notes, bars) {
  const end = bars * 4;
  return {
    bars,
    notes: notes
      .filter((n) => n.t >= 0 && n.t < end - 1e-6)
      .map((n) => ({ ...n, d: Math.max(0.06, Math.min(n.d, end - n.t)), v: Math.max(0.05, Math.min(1, n.v)) }))
      .sort((a, b) => a.t - b.t || a.m - b.m),
  };
}

// Moves the whole line by whole octaves so it fits the instrument, keeping its shape.
// Only a note that still falls outside after the best shift is folded (rare, very wide melodies).
export function fitRange(notes, range) {
  if (!notes.length) return notes;
  const [lo, hi] = range;
  const centre = (lo + hi) / 2;
  let best = 0;
  let bestScore = -Infinity;
  for (let o = -48; o <= 48; o += 12) {
    const inside = notes.filter((n) => n.m + o >= lo && n.m + o <= hi).length;
    const avg = notes.reduce((s, n) => s + n.m + o, 0) / notes.length;
    const score = inside * 100 - Math.abs(avg - centre);
    if (score > bestScore) { bestScore = score; best = o; }
  }
  return notes.map((n) => {
    let m = n.m + best;
    while (m < lo) m += 12;
    while (m > hi && m - 12 >= lo) m -= 12;
    return { ...n, m };
  });
}

function monophonic(notes) {
  const out = [];
  notes.slice().sort((a, b) => a.t - b.t).forEach((n) => {
    const prev = out[out.length - 1];
    if (prev && Math.abs(prev.t - n.t) < 1e-6) { if (n.v > prev.v) out[out.length - 1] = n; return; }
    if (prev && prev.t + prev.d > n.t) prev.d = Math.max(0.0625, n.t - prev.t);
    out.push({ ...n });
  });
  return out;
}

// ---------- Melody ----------
// Your melody, cleaned up: on the 16th-note grid, in key only where you were between two notes.
// Two notes that land on the same grid slot are kept (the later one moves to the next free slot).
export function polish(source, project, grid = 0.25) {
  const used = new Set();
  const notes = source.notes.slice().sort((a, b) => a.t - b.t).map((n) => {
    let t = quantize(n.t, grid);
    while (used.has(Math.round(t / grid))) t += grid;
    used.add(Math.round(t / grid));
    const end = Math.max(t + grid, quantize(n.t + n.d, grid));
    return { t, d: end - t, m: softSnap(n.m, project.key, project.scale), v: n.v ?? 0.8 };
  });
  return monophonic(notes);
}

const STEP_WEIGHTS = [1, 0.12, 0.45, 0.2, 0.8, 0.12, 0.5, 0.25, 0.9, 0.12, 0.45, 0.2, 0.75, 0.15, 0.5, 0.3];
const SYNCOPATED_GROUPS = ['Pop', 'R&B and soul'];

function rhythmBar(genre, r, density) {
  const sync = SYNCOPATED_GROUPS.includes(genre.group) || ['funk', 'afrobeats', 'reggaeton', 'dancehall', 'latin', 'trap', 'drill'].includes(genre.id);
  const w = STEP_WEIGHTS.map((x, i) => (sync && [3, 6, 10, 14].includes(i) ? x + 0.35 : x));
  let steps = [];
  for (let i = 0; i < 16; i++) if (r.next() < w[i] * density * 1.25) steps.push(i);
  if (steps.length < 2) steps = [0, 8];
  if (!steps.includes(0) && r.chance(0.6)) steps.unshift(0);
  return steps.map((s) => s / 4);
}

function rhythmFor(genre, r, bars, density) {
  // A one-bar motif rhythm, repeated with small changes so it sounds like a real phrase.
  const a = rhythmBar(genre, r, density);
  const b = rhythmBar(genre, r, density);
  const out = [];
  for (let bar = 0; bar < bars; bar++) {
    let base = bar % 4 === 2 ? b : a;
    if (bar === bars - 1) base = base.filter((t) => t < 3).concat(base.includes(0) ? [] : [0]);
    base.forEach((t) => out.push(bar * 4 + t));
  }
  return [...new Set(out)].sort((x, y) => x - y);
}

function durationsFor(onsets, totalBeats, legato) {
  return onsets.map((t, i) => {
    const next = i + 1 < onsets.length ? onsets[i + 1] : totalBeats;
    return Math.max(0.125, Math.min(2, (next - t) * legato));
  });
}

function contourTarget(kind, x) {
  // x: 0..1 through the phrase -> scale steps above the start note
  switch (kind) {
    case 'rise': return x * 6;
    case 'fall': return 5 - x * 6;
    case 'wave': return 3 + Math.sin(x * Math.PI * 3) * 3;
    case 'valley': return 6 - Math.sin(x * Math.PI) * 6;
    case 'zigzag': return 2 + (Math.floor(x * 8) % 2 ? 4 : 0) + x * 2;
    case 'plateau': return Math.min(5, x * 15) - Math.max(0, x - 0.8) * 15;
    case 'leap': return x < 0.15 ? 0 : 7 - x * 5;
    default: return Math.sin(x * Math.PI) * 6; // arch
  }
}

export const CONTOUR_NAMES = {
  arch: 'Arching hook', rise: 'Rising lift', fall: 'Falling hook', wave: 'Rolling melody',
  valley: 'Dip and climb', zigzag: 'Bouncing riff', plateau: 'Climb and hold', leap: 'Leap then settle',
};

export function generateMelody(project, genre, inst, r, bars, prog, contour, densityScale = 1) {
  const total = bars * 4;
  const legato = ['ambient', 'cinematic', 'orchestral', 'rnb', 'trance'].includes(genre.id) ? 0.95 : 0.8;
  const onsets = rhythmFor(genre, r, bars, Math.max(0.25, Math.min(1.2, genre.density * densityScale)));
  const durs = durationsFor(onsets, total, legato);
  const centre = Math.round((inst.range[0] + inst.range[1]) / 2) - 3;
  const start = snapToScale(centre, project.key, project.scale);
  let prev = start;
  const notes = onsets.map((t, i) => {
    const bar = Math.floor(t / 4);
    const x = t / total;
    const target = stepInScale(start, Math.round(contourTarget(contour, x)), project.key, project.scale);
    const strong = Math.abs(t % 1) < 1e-6;
    let m;
    if (strong) {
      const pcs = chordAt(project, prog, bar, genre.sevenths);
      let best = null;
      for (let o = -12; o <= 12; o++) {
        const cand = target + o;
        if (pcs.includes(mod(cand, 12)) && (best === null || Math.abs(cand - target) + Math.abs(cand - prev) * 0.5 < Math.abs(best - target) + Math.abs(best - prev) * 0.5)) best = cand;
      }
      m = best ?? target;
    } else {
      const dir = Math.sign(target - prev) || (r.chance(0.5) ? 1 : -1);
      m = stepInScale(prev, dir * (r.chance(0.7) ? 1 : 2), project.key, project.scale);
    }
    prev = m;
    return { t, d: durs[i], m, v: strong ? 0.85 : 0.7 };
  });
  // End on the home note of the last chord.
  if (notes.length) {
    const last = notes[notes.length - 1];
    const root = chordAt(project, prog, bars - 1)[0];
    let best = last.m;
    for (let o = -6; o <= 6; o++) if (mod(last.m + o, 12) === root) { best = last.m + o; break; }
    last.m = best;
    last.d = Math.max(last.d, Math.min(2, total - last.t));
  }
  return fitRange(notes, inst.range);
}

function regroove(polished, genre, r, bars) {
  const pitches = polished.map((n) => n.m);
  if (!pitches.length) return [];
  const onsets = rhythmFor(genre, r, bars, Math.max(0.35, genre.density));
  const durs = durationsFor(onsets, bars * 4, 0.85);
  return onsets.map((t, i) => {
    const idx = Math.min(pitches.length - 1, Math.floor((i / onsets.length) * pitches.length));
    return { t, d: durs[i], m: pitches[idx], v: Math.abs(t % 1) < 1e-6 ? 0.85 : 0.7 };
  });
}

export function addFlair(notes, project, inst, sound, r) {
  const out = [];
  const guitarish = inst.cat === 'guitar';
  const bluesy = ['blues', 'minorPent'].includes(project.scale);
  notes.forEach((n, i) => {
    const next = notes[i + 1];
    if (inst.deep && guitarish && n.d >= 0.5 && r.chance(0.55)) {
      // Real guitar: bend or slide into the note on the recording itself, and add vibrato to long notes.
      const how = bluesy && r.chance(0.6) ? { bend: r.chance(0.5) ? -1 : -2 } : { slide: r.chance(0.5) ? -2 : -1 };
      out.push({ ...n, ...how, vib: n.d >= 1 ? true : undefined });
    } else if (n.d >= 0.5 && r.chance(0.55)) {
      // Slide or grace note into the note (like a bend or a hammer-on).
      const from = bluesy || guitarish ? n.m - (r.chance(0.5) ? 1 : 2) : stepInScale(n.m, -1, project.key, project.scale);
      out.push({ t: n.t, d: 0.125, m: from, v: n.v * 0.75 });
      out.push({ ...n, t: n.t + 0.125, d: n.d - 0.125 });
    } else out.push({ ...n });
    if (guitarish && (sound.grit || 0) > 0.5 && Math.abs(n.t % 1) < 1e-6 && n.d >= 0.5 && r.chance(0.4)) {
      out.push({ t: n.t, d: n.d, m: stepInScale(n.m, 2, project.key, project.scale), v: n.v * 0.8 }); // double-stop
    }
    if (next && next.t - (n.t + n.d) >= 0.75 && r.chance(0.45)) {
      // Quick run up to the next note.
      const runStart = next.t - 0.75;
      for (let k = 0; k < 3; k++) {
        out.push({ t: runStart + k * 0.25, d: 0.22, m: stepInScale(next.m, -(3 - k), project.key, project.scale), v: 0.65 });
      }
    }
  });
  return out;
}

function answerPhrase(polished, project, r, bars) {
  const half = Math.max(1, Math.floor(bars / 2)) * 4;
  const first = polished.filter((n) => n.t < half);
  if (!first.length) return polished;
  const shift = r.pick([2, -1, 3, -2]);
  const second = first.map((n) => ({ ...n, t: n.t + half, m: stepInScale(n.m, shift, project.key, project.scale) }));
  const last = second[second.length - 1];
  for (let o = 0; o <= 6; o++) {
    if (mod(last.m - o, 12) === project.key) { last.m -= o; break; }
    if (mod(last.m + o, 12) === project.key) { last.m += o; break; }
  }
  return [...first, ...second];
}

const HARMONY_KINDS = {
  third: { label: 'harmonised in 3rds above', make: (n, p) => [stepInScale(n.m, 2, p.key, p.scale)] },
  sixth: { label: 'with a 6th below (sweet, soul-style)', make: (n, p) => [stepInScale(n.m, 2, p.key, p.scale) - 12] },
  octave: { label: 'doubled an octave up', make: (n) => [n.m + 12] },
  power: { label: 'as a power-chord riff', make: (n) => [n.m + 7, n.m + 12] },
  fifth: { label: 'with an open 5th (big and hollow)', make: (n, p) => [stepInScale(n.m, 4, p.key, p.scale)] },
  triad: { label: 'as full three-part harmony', make: (n, p) => [stepInScale(n.m, 2, p.key, p.scale), stepInScale(n.m, 4, p.key, p.scale)] },
};

function harmonyKindsFor(inst, genre, sound) {
  const rocky = inst.cat === 'guitar' && ((sound.grit || 0) > 0.35 || ['rock', 'metal', 'punk', 'bluesrock60s'].includes(genre.id));
  const kinds = ['third', 'sixth', 'octave', 'fifth'];
  if (rocky) kinds.push('power', 'power');
  if (['keys', 'strings', 'brass', 'vocals'].includes(inst.cat)) kinds.push('triad');
  if (inst.cat === 'synths' || genre.group === 'Electronic') kinds.push('octave');
  return kinds;
}

function harmonize(notes, project, kind) {
  const h = HARMONY_KINDS[kind] || HARMONY_KINDS.third;
  const out = [];
  notes.forEach((n) => {
    out.push(n);
    h.make(n, project).forEach((m, i) => out.push({ ...n, m, v: n.v * (0.82 - i * 0.08) }));
  });
  return { notes: out, kind: h.label };
}

// ----- More ways to develop a hummed melody (each keeps your notes recognisable) -----
const homeNear = (m, key) => {
  for (let o = 0; o <= 6; o++) {
    if (mod(m - o, 12) === key) return m - o;
    if (mod(m + o, 12) === key) return m + o;
  }
  return m;
};

function sequenceMotif(pol, project, r, bars) {
  const motif = pol.filter((n) => n.t < 4);
  if (motif.length < 2 || bars < 2) return null;
  const step = r.pick([1, -1, 2, -2]);
  const out = [];
  for (let b = 0; b < bars; b++) {
    const shift = b === bars - 1 ? 0 : step * (b % 4);
    motif.forEach((n) => out.push({ ...n, t: n.t + b * 4, m: stepInScale(n.m, shift, project.key, project.scale) }));
  }
  const last = out[out.length - 1];
  last.m = homeNear(last.m, project.key);
  return { notes: out, desc: `Your first bar repeated, climbing ${step > 0 ? 'up' : 'down'} the scale each time, then home.` };
}

function hookify(pol, project, r, bars) {
  const byBar = [];
  for (let b = 0; b < bars; b++) byBar.push(pol.filter((n) => n.t >= b * 4 && n.t < b * 4 + 4));
  const rich = byBar.map((ns, b) => ({ ns, b })).filter((x) => x.ns.length >= 2);
  if (!rich.length) return null;
  const pick = r.pick(rich);
  const out = [];
  for (let b = 0; b < bars; b++) {
    const copy = pick.ns.map((n) => ({ ...n, t: n.t - pick.b * 4 + b * 4 }));
    if (b % 2 === 1) {
      const end = copy[copy.length - 1];
      end.m = stepInScale(end.m, r.pick([-2, -1, 1, 2]), project.key, project.scale);
    }
    out.push(...copy);
  }
  out[out.length - 1].m = homeNear(out[out.length - 1].m, project.key);
  return { notes: out, desc: `Bar ${pick.b + 1} of your hum turned into a repeating hook with a changing tail.` };
}

function embellish(pol, project, r) {
  const out = [];
  pol.forEach((n, i) => {
    const next = pol[i + 1];
    const leap = next ? Math.abs(next.m - n.m) : 0;
    if (next && leap >= 3 && n.d >= 0.5 && r.chance(0.8)) {
      const half = quantize(n.d / 2, 0.25) || 0.25;
      out.push({ ...n, d: half });
      out.push({ t: n.t + half, d: n.d - half, m: stepInScale(next.m, next.m > n.m ? -1 : 1, project.key, project.scale), v: n.v * 0.8 });
    } else if (n.d >= 1 && r.chance(0.6)) {
      const nb = stepInScale(n.m, r.chance(0.5) ? 1 : -1, project.key, project.scale);
      out.push({ ...n, d: n.d - 0.5 });
      out.push({ t: n.t + n.d - 0.5, d: 0.25, m: nb, v: n.v * 0.75 });
      out.push({ t: n.t + n.d - 0.25, d: 0.25, m: n.m, v: n.v * 0.8 });
    } else out.push({ ...n });
  });
  return { notes: out, desc: 'Passing notes and little turns that connect your notes smoothly.' };
}

function simplify(pol) {
  const keep = pol.filter((n, i) => Math.abs(n.t % 1) < 1e-6 || n.d >= 1 || i === 0);
  if (keep.length < 2) return null;
  const notes = keep.map((n, i) => ({ ...n, d: Math.max(n.d, (keep[i + 1] ? keep[i + 1].t : n.t + 2) - n.t - 0.05), v: 0.85 }));
  return { notes, desc: 'Only your strongest notes, held long. Big, simple and singable.' };
}

function anticipate(pol, r) {
  let moved = 0;
  const notes = pol.map((n) => {
    if (n.t > 0 && Math.abs(n.t % 2) < 1e-6 && r.chance(0.7)) { moved++; return { ...n, t: n.t - 0.5, d: n.d + 0.5 }; }
    return { ...n };
  });
  if (!moved) return null;
  return { notes: monophonic(notes), desc: 'Your notes landing an 8th early, for a pushed, syncopated bounce.' };
}

function halfTime(pol, bars) {
  const half = pol.filter((n) => n.t < bars * 2);
  if (half.length < 2) return null;
  return { notes: half.map((n) => ({ ...n, t: n.t * 2, d: n.d * 2 })), desc: 'Your melody stretched to half speed: wide and dramatic.' };
}

function doubleTime(pol, project, r, bars) {
  if (pol.length < 2) return null;
  const fast = pol.map((n) => ({ ...n, t: n.t / 2, d: Math.max(0.125, n.d / 2) }));
  const second = fast.map((n) => ({ ...n, t: n.t + bars * 2 }));
  const end = second[second.length - 1];
  end.m = homeNear(stepInScale(end.m, r.pick([-1, 1]), project.key, project.scale), project.key);
  return { notes: [...fast, ...second], desc: 'Your melody played twice as fast, twice, with a new ending.' };
}

function newEnding(pol, project, r, bars) {
  const half = Math.max(1, Math.floor(bars / 2)) * 4;
  const first = pol.filter((n) => n.t < half);
  if (first.length < 2) return null;
  let m = first[first.length - 1].m;
  const second = first.map((n, i) => {
    const toward = i > first.length * 0.6 ? Math.sign(homeNear(m, project.key) - m) : (r.chance(0.5) ? 1 : -1);
    m = stepInScale(m, (toward || 1) * (r.chance(0.7) ? 1 : 2), project.key, project.scale);
    return { ...n, t: n.t + half, m };
  });
  second[second.length - 1].m = homeNear(second[second.length - 1].m, project.key);
  return { notes: [...first, ...second], desc: 'Your opening, then a brand-new second half that walks back home.' };
}

// Put your hummed pitches onto another rhythm (used for bass grooves).
function pitchAt(pol, t) {
  let best = pol[0];
  pol.forEach((n) => { if (n.t <= t + 1e-6) best = n; });
  return best.m;
}

function wildCard(polished, project, r) {
  let notes = polished.map((n) => ({ ...n }));
  const used = [];
  if (r.chance(0.5)) {
    const pivot = notes[0]?.m ?? 60;
    notes = notes.map((n) => {
      const steps = Math.round((n.m - pivot) / 1.7);
      return { ...n, m: stepInScale(pivot, -steps, project.key, project.scale) };
    });
    used.push('flipped upside down');
  }
  if (r.chance(0.5)) {
    const ps = notes.map((n) => n.m).reverse();
    notes = notes.map((n, i) => ({ ...n, m: ps[i] }));
    used.push('played backwards');
  }
  if (r.chance(0.5)) {
    notes = notes.map((n) => ({ ...n, t: n.t + 0.5 }));
    used.push('pushed off the beat');
  }
  notes = notes.map((n) => (r.chance(0.2) ? { ...n, m: n.m + 12 } : n));
  if (!used.length) used.push('octave leaps');
  return { notes, kind: used.join(', ') };
}

// ---------- Chords ----------
const STAB_RHYTHMS = [[0.5, 1.5, 2.5, 3.5], [0, 0.75, 1.5, 2.5, 3.25], [0, 1.5, 3], [1.5, 3.5], [0, 2.5, 3.5]];
const COMP_RHYTHMS = [[0, 1.5, 3], [0.5, 2, 3.5], [0, 2.5], [1, 2.75]];
const STRUM = [[0, 'd'], [1, 'd'], [1.5, 'u'], [2.5, 'u'], [3, 'd'], [3.5, 'u']];

// ---------- Guitar strumming ----------
// Strum patterns a rhythm player actually uses: [beat, direction, touch]. The hand keeps moving down on
// the beat and up on the "and"; misses are simply skipped strokes.
const STRUM_PATTERNS = [
  [[0, 'd', 0.86], [1, 'd', 0.72], [1.5, 'u', 0.56], [2.5, 'u', 0.58], [3, 'd', 0.74], [3.5, 'u', 0.56]], // D  DU UDU (campfire)
  [[0, 'd', 0.86], [1, 'd', 0.7], [2, 'd', 0.78], [2.5, 'u', 0.55], [3, 'd', 0.72], [3.5, 'u', 0.56]], // D D DU DU
  [[0, 'd', 0.86], [0.5, 'u', 0.5], [1, 'd', 0.72], [1.5, 'u', 0.52], [2, 'd', 0.8], [2.5, 'u', 0.5], [3, 'd', 0.72], [3.5, 'u', 0.54]], // driving 8ths
  [[0, 'd', 0.88], [1.5, 'u', 0.56], [2, 'd', 0.74], [2.5, 'u', 0.52], [3.5, 'u', 0.58]], // syncopated pop
];
const GTR_TUNING = [40, 45, 50, 55, 59, 64]; // E A D G B E

// A real 6-string chord shape: root on the lowest string played, every string above it sounding, all
// chord tones present (a 7th chord may drop its 5th), inside a 4-fret hand span with at most 4 fingers
// (a barre counts as one). Open chords win when they exist; later chords stay close to the last shape.
// Returns { strings: [MIDI or null per string, low E first] } or null when no shape fits.
export function guitarVoicing(pcs, prev = null) {
  const root = pcs[0];
  const need = pcs.length >= 4 ? [pcs[0], pcs[1], pcs[3]] : pcs.slice(0, 3);
  const prevAvg = prev ? avgOf(prev.strings) : 52;
  let best = null;
  let bestScore = Infinity;
  for (let pos = 0; pos <= 9; pos++) {
    const frets = (s) => {
      const fs = [];
      if (pcs.includes(mod(GTR_TUNING[s], 12))) fs.push(0);
      for (let f = Math.max(1, pos); f <= pos + 3; f++) if (pcs.includes(mod(GTR_TUNING[s] + f, 12))) fs.push(f);
      return fs;
    };
    for (let low = 0; low <= 2; low++) {
      const rootFrets = frets(low).filter((f) => mod(GTR_TUNING[low] + f, 12) === root);
      rootFrets.forEach((rf) => {
        const walk = (s, chosen) => {
          if (s === 6) {
            const fretted = chosen.filter((f) => f > 0);
            const minF = fretted.length ? Math.min(...fretted) : 0;
            const maxF = fretted.length ? Math.max(...fretted) : 0;
            if (maxF - minF > 3) return;
            const atMin = fretted.filter((f) => f === minF).length;
            // More than 4 fretted strings needs a barre: the index finger lies flat across minF from the
            // lowest string, so nothing above it can ring open.
            const barre = fretted.length > 4;
            if (barre && (atMin < 2 || chosen[0] !== minF || chosen.includes(0))) return;
            const fingers = barre ? fretted.length - (atMin - 1) : fretted.length;
            if (fingers > 4) return;
            const notes = chosen.map((f, k) => GTR_TUNING[low + k] + f);
            if (new Set(notes).size < notes.length) return; // two strings on one pitch would cut each other
            const have = notes.map((m) => mod(m, 12));
            if (!need.every((pc) => have.includes(pc))) return;
            const strings = [...Array(low).fill(null), ...notes];
            let score = maxF + (barre ? 1.5 : 0); // low on the neck; a barre is more work
            score -= chosen.filter((f) => f === 0).length * 0.6; // open strings ring and sound like a real open chord
            score -= (6 - low) * 0.8; // fuller chords
            if (pcs.length >= 4 && !have.includes(pcs[2])) score += 0.6;
            score += Math.max(0, have.filter((pc) => pc === pcs[1]).length - 1) * 0.3; // doubled 3rds sound thick
            if (maxF - minF === 3 && fretted.length > 3) score += 1.2; // a full 4-fret stretch is hard to strum cleanly
            score += Math.abs(avgOf(strings) - prevAvg) * 0.12; // voice leading
            if (score < bestScore) { bestScore = score; best = { strings }; }
            return;
          }
          frets(s).forEach((f) => walk(s + 1, [...chosen, f]));
        };
        walk(low + 1, [rf]);
      });
    }
  }
  return best;
}

// Strummed guitar parts are real fretboard shapes, so they skip the octave fitting other parts get.
const guitarFits = (inst, style) => style === 'strum' && inst.cat === 'guitar' && inst.range[0] <= 40 && inst.range[1] >= 76;

function avgOf(strings) {
  const ns = strings.filter((m) => m !== null);
  return ns.reduce((a, b) => a + b, 0) / ns.length;
}

// One bar of strumming on a shape. A downstroke sweeps low to high across every string in about
// 25-40 ms (harder is faster), an upstroke catches only the top 3-4 strings, quicker and lighter.
// Each string keeps ringing until the pick hits it again, so the bass notes sustain under upstrokes.
function strumBar(out, shape, at, pattern, bpm, r) {
  const msToBeats = bpm / 60000;
  const played = shape.strings.map((m, s) => ({ m, s })).filter((x) => x.m !== null);
  const strikes = played.map(() => []);
  pattern.forEach(([t, dir, touch]) => {
    const vel = Math.max(0.2, Math.min(1, touch + (r.next() - 0.5) * 0.06));
    let hit = dir === 'd' ? played.map((_, i) => i) : played.map((_, i) => i).slice(-r.int(3, 4)).reverse();
    // A light downstroke on an offbeat often skips the lowest string.
    if (dir === 'd' && t % 1 !== 0 && hit.length > 4) hit = hit.slice(1);
    const sweep = (dir === 'd' ? 40 - vel * 16 : 22 - vel * 8) * (0.85 + r.next() * 0.3);
    const gap = (sweep / Math.max(1, hit.length - 1)) * msToBeats;
    hit.forEach((idx, k) => {
      // The pick loses a little energy as it crosses the strings.
      const v = vel * (1 - 0.14 * (k / Math.max(1, hit.length - 1)));
      strikes[idx].push({ t: at + t + k * gap, v });
    });
  });
  strikes.forEach((list, idx) => {
    list.sort((a, b) => a.t - b.t);
    list.forEach((h, j) => {
      const end = j + 1 < list.length ? list[j + 1].t : at + 4 + 0.03;
      out.push({ t: h.t, d: Math.max(0.08, end - h.t), m: played[idx].m, v: h.v });
    });
  });
}

export const CHORD_STYLES = {
  sustain: 'long held chords', stab: 'short rhythmic stabs', pulse8: 'pulsing 8th notes', arp: 'rolling arpeggio',
  jazzcomp: 'jazzy comping', skank: 'offbeat skank', strum: 'strummed', power: 'power-chord riff', shuffle: 'blues shuffle',
  montuno: 'piano montuno', bossa: 'bossa groove', broken: 'broken chords',
};

function chordNotes(project, genre, inst, r, bars, prog, style) {
  const out = [];
  const centre = Math.max(inst.range[0] + 7, Math.min(inst.range[1] - 7, inst.cat === 'guitar' ? 57 : 62));
  const sev = !!genre.sevenths && !['power', 'shuffle'].includes(style);
  const stabs = r.pick(STAB_RHYTHMS);
  const comp = r.pick(COMP_RHYTHMS);
  const strumPat = r.pick(STRUM_PATTERNS);
  let prevShape = null;
  for (let bar = 0; bar < bars; bar++) {
    const pcs = chordAt(project, prog, bar, sev);
    const v = voiceChord(pcs, centre, style === 'sustain' && r.chance(0.5));
    if (style === 'strum' && inst.cat === 'guitar' && bar > 0 && bar === bars - 1 && bars > 1 && r.chance(0.5)) {
      // Phrase ending: a big downstroke on 1 and another on 3, left to ring, like a player closing the verse.
      const shape = guitarVoicing(pcs, prevShape);
      if (shape) { prevShape = shape; strumBar(out, shape, bar * 4, [[0, 'd', 0.92], [2, 'd', 0.8], [3.5, 'u', 0.5]], project.bpm || 100, r); continue; }
    }
    const at = bar * 4;
    const root = v.reduce((a, b) => Math.min(a, b));
    const rootLow = root - 12 >= inst.range[0] ? root - 12 : root;
    const push = (t, d, notes, vel = 0.75) => notes.forEach((m) => out.push({ t: at + t, d, m, v: vel }));
    switch (style) {
      case 'sustain': push(0, 3.9, v, 0.7); break;
      case 'stab': stabs.forEach((t) => push(t, 0.3, v, 0.8)); break;
      case 'pulse8': for (let t = 0; t < 4; t += 0.5) push(t, 0.42, v, t % 1 === 0 ? 0.85 : 0.65); break;
      case 'arp': {
        const tones = [...v, ...v.map((m) => m + 12)];
        for (let i = 0; i < 16; i++) {
          const idx = i % (tones.length * 2 - 2);
          const k = idx < tones.length ? idx : tones.length * 2 - 2 - idx;
          out.push({ t: at + i * 0.25, d: 0.24, m: tones[k], v: i % 4 === 0 ? 0.8 : 0.6 });
        }
        break;
      }
      case 'jazzcomp': comp.forEach((t, i) => push(t, i === comp.length - 1 ? 0.9 : 0.6, v, 0.65)); break;
      case 'skank': [0.5, 1.5, 2.5, 3.5].forEach((t) => push(t, 0.2, v, 0.7)); break;
      case 'strum': {
        if (inst.cat === 'guitar') {
          const shape = guitarVoicing(pcs, prevShape);
          if (shape) { prevShape = shape; strumBar(out, shape, at, strumPat, project.bpm || 100, r); break; }
        }
        STRUM.forEach(([t, dir], i) => {
          const gv = [rootLow, ...v];
          const ordered = dir === 'd' ? gv : gv.slice().reverse();
          const next = STRUM[i + 1] ? STRUM[i + 1][0] : 4;
          ordered.forEach((m, k) => out.push({ t: at + t + k * 0.02, d: Math.max(0.1, next - t - k * 0.02), m, v: dir === 'd' ? 0.8 : 0.6 }));
        });
        break;
      }
      case 'power': {
        const pr = rootLow < 40 ? rootLow + 12 : rootLow;
        for (let t = 0; t < 4; t += 0.5) {
          const accent = t === 0 || t === 1.5 || t === 3;
          push(t, accent ? 0.45 : 0.22, [pr, pr + 7, pr + 12], accent ? 0.9 : 0.55);
        }
        break;
      }
      case 'shuffle': {
        const lo = rootLow < 40 ? rootLow + 12 : rootLow;
        [0, 0.5, 1, 1.5, 2, 2.5, 3, 3.5].forEach((t, i) => push(t, 0.45, [lo, lo + (i % 4 < 2 ? 7 : 9)], i % 2 ? 0.6 : 0.85));
        break;
      }
      case 'montuno': [0.5, 1, 1.75, 2.5, 3, 3.75].forEach((t, i) => push(t, 0.25, [i % 2 ? v[v.length - 1] : v[0], (i % 2 ? v[v.length - 1] : v[0]) + 12], 0.75)); break;
      case 'bossa': [0, 0.75, 1.5, 2.5, 3.25].forEach((t) => push(t, 0.5, v, 0.6)); break;
      case 'broken': [0, 0.5, 1, 1.5, 2, 2.5, 3, 3.5].forEach((t, i) => out.push({ t: at + t, d: 0.9, m: [rootLow, v[1] ?? v[0], v[2] ?? v[0], v[1] ?? v[0]][i % 4], v: 0.65 })); break;
      default: push(0, 3.9, v, 0.7);
    }
  }
  return out;
}

// ---------- Bass ----------
export const BASS_STYLES = {
  '808': 'long 808s on the kick', '808slide': 'sliding 808s', boombap: 'punchy roots on the kick', walking: 'walking bass',
  offbeat: 'offbeat pumping', rolling: 'rolling 16ths', reese: 'long growling notes', funk: 'funky octave pops', disco: 'disco octaves',
  root8: 'driving 8th notes', rockroot: 'rock root-and-fifth', gallop: 'gallop rhythm', afro: 'syncopated afro bounce', logdrum: 'log-drum bounce',
  dembow: 'dembow bounce', reggae: 'one-drop melodic bass', tumbao: 'Latin tumbao', bossa: 'bossa root-fifth', country: 'boom-chick',
  sub: 'deep held sub', smooth: 'smooth R&B bass', wobble: 'wobble rhythm', pulse8: '80s pulse',
};

function bassNotes(project, genre, inst, r, bars, prog, style, kickTimes) {
  const out = [];
  const lo = inst.range[0];
  const rootOf = (bar) => {
    const pc = chordAt(project, prog, bar)[0];
    let m = lo + mod(pc - lo, 12);
    if (m < lo + 3 && m + 12 <= inst.range[1]) m += 0; // keep low
    return m;
  };
  const fifth = (m) => (m + 7 <= inst.range[1] ? m + 7 : m - 5);
  for (let bar = 0; bar < bars; bar++) {
    const at = bar * 4;
    const R = rootOf(bar);
    const nextR = rootOf(bar + 1);
    const add = (t, d, m, v = 0.85, glide = false) => out.push({ t: at + t, d, m, v, glide });
    const kicks = (kickTimes && kickTimes.length ? kickTimes : [0, 1.5, 2.5]).filter((t) => t >= 0 && t < 4);
    switch (style) {
      case '808': case '808slide': case 'boombap': {
        kicks.forEach((t, i) => {
          const end = i + 1 < kicks.length ? kicks[i + 1] : 4;
          const slide = style === '808slide' && i === kicks.length - 1 && r.chance(0.6);
          const m = style !== 'boombap' && i > 0 && r.chance(0.2) ? R + 12 : R;
          add(t, style === 'boombap' ? Math.min(0.75, end - t) : Math.max(0.25, end - t), m, 0.9, style !== 'boombap' && m !== R);
          if (slide) add(3.5, 0.5, r.pick([fifth(R), R + 12, nextR]), 0.85, true);
        });
        break;
      }
      case 'walking': {
        const pcs = chordAt(project, prog, bar);
        const third = R + mod(pcs[1] - pcs[0], 12);
        const approach = nextR + (r.chance(0.5) ? -1 : 1);
        [R, r.chance(0.5) ? third : fifth(R), stepInScale(fifth(R), r.pick([-1, 1]), project.key, project.scale), approach].forEach((m, i) => add(i, 0.95, m, i === 0 ? 0.9 : 0.75));
        break;
      }
      case 'offbeat': [0.5, 1.5, 2.5, 3.5].forEach((t) => add(t, 0.4, R)); break;
      case 'rolling': for (let s = 0; s < 16; s++) if (s % 4 !== 0) add(s / 4, 0.2, s % 8 === 6 && r.chance(0.5) ? R + 12 : R, s % 4 === 2 ? 0.85 : 0.6); break;
      case 'reese': add(0, 2.9, R, 0.85); add(3, 0.9, r.chance(0.5) ? fifth(R) : R, 0.75); break;
      case 'funk': [[0, 0.4, R], [0.75, 0.2, R], [1.5, 0.2, R + 12], [1.75, 0.2, R], [2.5, 0.4, fifth(R)], [3, 0.2, R + 12], [3.5, 0.3, approachTo(nextR, r)]]
        .forEach(([t, d, m], i) => add(t, d, m, i % 2 ? 0.65 : 0.9)); break;
      case 'disco': for (let t = 0; t < 4; t += 0.5) add(t, 0.4, (t * 2) % 2 ? R + 12 : R, 0.8); break;
      case 'root8': case 'pulse8': for (let t = 0; t < 4; t += 0.5) add(t, 0.45, R, t % 1 === 0 ? 0.85 : 0.7); break;
      case 'rockroot': for (let t = 0; t < 4; t += 0.5) add(t, 0.45, t >= 3 && r.chance(0.6) ? fifth(R) : R, t % 1 === 0 ? 0.9 : 0.7); break;
      case 'gallop': [0, 1, 2, 3].forEach((b) => { add(b, 0.45, R, 0.9); add(b + 0.5, 0.22, R, 0.7); add(b + 0.75, 0.22, R, 0.7); }); break;
      case 'afro': [0, 0.75, 1.5, 2.5, 3.25].forEach((t, i) => add(t, 0.5, i === 3 ? fifth(R) : R, 0.8)); break;
      case 'logdrum': [[0, R], [0.75, R + 12], [1.75, R], [2.5, fifth(R)], [3.5, R + 12]].forEach(([t, m], i) => add(t, 0.5, m, 0.85, i > 0 && r.chance(0.3))); break;
      case 'dembow': [0, 0.75, 1, 2, 2.75, 3].forEach((t) => add(t, 0.35, R, 0.8)); break;
      case 'reggae': [[1, R], [1.5, R + 3], [2.5, fifth(R)], [3, R + 12], [3.5, fifth(R)]].forEach(([t, m]) => add(t, 0.45, m, 0.8)); break;
      case 'tumbao': add(1.5, 1.4, R, 0.85); add(3, 1, fifth(R), 0.8); break;
      case 'bossa': add(0, 1.4, R); add(1.5, 0.45, fifth(R), 0.7); add(2, 1.4, fifth(R), 0.8); add(3.5, 0.45, R, 0.7); break;
      case 'country': add(0, 0.9, R); add(2, 0.9, fifth(R) - 12 >= lo ? fifth(R) - 12 : fifth(R), 0.8); break;
      case 'smooth': add(0, 1.4, R, 0.85); add(1.5, 0.45, fifth(R), 0.65); add(2.5, 0.9, R + 12 <= inst.range[1] ? R + 12 : R, 0.7); add(3.5, 0.45, approachTo(nextR, r), 0.65); break;
      case 'wobble': add(0, 1.4, R, 0.9); add(1.5, 0.45, R, 0.8); add(2, 1.9, r.chance(0.5) ? R + 1 : R, 0.9); break;
      case 'sub': default: add(0, 3.9, R, 0.85);
    }
  }
  return out;
}
const approachTo = (target, r) => target + (r.chance(0.5) ? -1 : 2);

// ---------- Drums ----------
function laneBar(pattern, barStart, velScale = 1) {
  const out = [];
  Object.entries(pattern).forEach(([lane, str]) => {
    const m = DRUM_LANES[lane];
    if (!m) return;
    [...str].forEach((ch, i) => {
      const t = barStart + i / 4;
      if (ch === 'x') out.push({ t, d: 0.25, m, v: 0.9 * velScale });
      else if (ch === '-') out.push({ t, d: 0.25, m, v: 0.4 * velScale });
      else if (ch === '2') { out.push({ t, d: 0.12, m, v: 0.7 }); out.push({ t: t + 0.125, d: 0.12, m, v: 0.6 }); }
      else if (ch === '3') { for (let k = 0; k < 3; k++) out.push({ t: t + k / 12, d: 0.08, m, v: 0.55 + k * 0.08 }); }
    });
  });
  return out;
}

function mutatePattern(p, r, amount) {
  const out = {};
  Object.entries(p).forEach(([lane, s]) => {
    out[lane] = [...s].map((ch, i) => {
      if (ch === '.' && (lane === 's' || lane === 'h') && i % 2 === 1 && r.chance(amount * 0.35)) return '-';
      if (ch === '.' && lane === 'k' && i % 4 === 3 && r.chance(amount * 0.3)) return 'x';
      if (ch === 'x' && lane === 'h' && r.chance(amount * 0.2) && /trap|drill|phonk|hyperpop|futurebass/.test(p.__genre || '')) return '3';
      return ch;
    }).join('');
  });
  return out;
}

function fill(barStart, genre, r) {
  const out = [];
  const tomsy = ['Rock and band', 'Jazz and cinematic'].includes(genre.group);
  for (let k = 0; k < 4; k++) {
    const t = barStart + 3 + k * 0.25;
    out.push({ t, d: 0.2, m: tomsy ? [48, 48, 45, 45][k] : 38, v: 0.55 + k * 0.12 });
  }
  if (r.chance(0.5)) out.push({ t: barStart + 2.5, d: 0.2, m: tomsy ? 48 : 38, v: 0.6 });
  return out;
}

function drumsFromGenre(genre, r, bars, variant) {
  const pats = genre.drums;
  const main = { ...pats[0], __genre: genre.id };
  const alt = pats[1] ? { ...pats[1], __genre: genre.id } : mutatePattern(main, r, 0.6);
  const crash = ['Rock and band', 'Electronic', 'Jazz and cinematic'].includes(genre.group);
  let out = [];
  for (let bar = 0; bar < bars; bar++) {
    let p;
    if (variant === 'main') p = bar % 2 === 1 ? alt : main;
    else if (variant === 'busy') p = mutatePattern(bar % 2 ? alt : main, r, 1);
    else if (variant === 'minimal') p = Object.fromEntries(Object.entries(main).filter(([k]) => ['k', 's', 'c', 'h', 'r'].includes(k)).map(([k, s]) => [k, k === 'h' ? s.replace(/[x23]/g, (c, i) => (i % 4 === 0 ? 'x' : '.')) : s]));
    else p = mutatePattern(alt, r, 1.6);
    let notes = laneBar(p, bar * 4);
    if (bar === bars - 1 && bars > 1 && variant !== 'minimal') {
      notes = notes.filter((n) => n.t < bar * 4 + 3 || [42, 46, 36].includes(n.m) === false || n.m === 36);
      notes = notes.concat(fill(bar * 4, genre, r));
    }
    if (bar === 0 && crash && variant !== 'minimal') notes.push({ t: 0, d: 0.5, m: 49, v: 0.75 });
    out = out.concat(notes);
  }
  return out;
}

function beatsFromSource(source) {
  const seen = new Set();
  return source.notes
    .map((n) => ({ t: quantize(n.t, 0.25), d: 0.25, m: n.m, v: n.v ?? 0.85 }))
    .filter((n) => { const k = `${n.t}:${n.m}`; if (seen.has(k)) return false; seen.add(k); return true; });
}

// ---------- SFX ----------
const SUSTAINED_SFX = ['riser', 'downlifter', 'sweep', 'reverse_cymbal'];
const TEXTURE_SFX = ['vinyl', 'seashore', 'bird_tweet', 'helicopter', 'applause'];

function sfxOptions(inst, bars) {
  const id = inst.src.sfx || inst.src.name;
  const L = bars * 4;
  if (SUSTAINED_SFX.includes(id)) {
    return [
      { title: 'Build into the drop', desc: 'Rises over the last bar, right before the next section.', notes: [{ t: L - 4, d: 4, m: 60, v: 0.9 }] },
      { title: 'Long tension', desc: `Builds slowly across all ${bars} bars.`, notes: [{ t: 0, d: L, m: 60, v: 0.85 }] },
      { title: 'Two quick lifts', desc: 'Short lifts in the middle and at the end.', notes: [{ t: L / 2 - 2, d: 2, m: 62, v: 0.8 }, { t: L - 2, d: 2, m: 64, v: 0.9 }] },
      { title: 'Higher and tenser', desc: 'Pitched up for more urgency.', notes: [{ t: L - 4, d: 4, m: 67, v: 0.95 }] },
    ];
  }
  if (TEXTURE_SFX.includes(id)) {
    return [
      { title: 'Bed under everything', desc: 'Runs quietly through the whole loop.', notes: [{ t: 0, d: L, m: 60, v: 0.6 }] },
      { title: 'Intro only', desc: 'Just the first bar, to set the scene.', notes: [{ t: 0, d: 4, m: 60, v: 0.7 }] },
      { title: 'Ending tail', desc: 'Comes in for the last bar.', notes: [{ t: L - 4, d: 4, m: 60, v: 0.7 }] },
      { title: 'Lower and darker', desc: 'Pitched down under the whole loop.', notes: [{ t: 0, d: L, m: 53, v: 0.6 }] },
    ];
  }
  const every = [];
  for (let b = 0; b < bars; b++) every.push({ t: b * 4, d: 1, m: 60, v: 0.8 });
  return [
    { title: 'On the drop', desc: 'One big hit on the first beat.', notes: [{ t: 0, d: 2, m: 60, v: 1 }] },
    { title: 'Every bar', desc: 'Hits at the start of each bar.', notes: every },
    { title: 'Call-outs', desc: 'Answers the beat on the off-beats.', notes: [1.5, 3.5, 9.5, 11.5].filter((t) => t < L).map((t) => ({ t, d: 0.5, m: 62, v: 0.8 })) },
    { title: 'Stutter ending', desc: 'Rapid repeats into the next section.', notes: [3, 3.25, 3.5, 3.75].map((t, i) => ({ t: L - 4 + t, d: 0.2, m: 60 + i * 2, v: 0.7 + i * 0.08 })) },
  ];
}

// ---------- Freshness: never show the same idea twice ----------
export function fingerprint(notes) {
  return notes.map((n) => `${Math.round(n.t * 4)}:${Math.round(n.m)}`);
}
function similarity(a, b) {
  if (!a.length || !b.length) return a.length === b.length ? 1 : 0;
  const B = new Set(b);
  let hit = 0;
  new Set(a).forEach((x) => { if (B.has(x)) hit++; });
  return hit / Math.max(new Set(a).size, B.size);
}

// Picks `count` candidates: unseen titles first, never a near-copy of anything shown before or alongside.
function choose(cands, history, r, count, pinned = []) {
  const seenTitles = new Map();
  history.forEach((h) => seenTitles.set(h.title, (seenTitles.get(h.title) || 0) + 1));
  const chosen = [...pinned];
  const isDup = (c) => chosen.some((x) => similarity(x.fp, c.fp) >= 0.8) || history.some((h) => similarity(h.fp, c.fp) >= 0.8);
  const order = r.shuffle(cands.slice()).sort((a, b) => (seenTitles.get(a.title) || 0) - (seenTitles.get(b.title) || 0));
  const titles = new Set(chosen.map((c) => c.title));
  for (const pass of [0, 1]) {
    for (const c of order) {
      if (chosen.length >= count) break;
      if (chosen.includes(c) || !c.notes.length || isDup(c)) continue;
      if (pass === 0 && titles.has(c.title)) continue;
      chosen.push(c);
      titles.add(c.title);
    }
  }
  // Out of fresh ideas: fill with the least-similar remaining ones rather than show fewer.
  for (const c of order) { if (chosen.length >= count) break; if (!chosen.includes(c) && c.notes.length) chosen.push(c); }
  return chosen;
}

// ---------- Main entry ----------
// ctx: { inst, genre, project, sound, source (phrase in beats or null), sourceKind ('melody'|'beats'),
//        stems (existing), seed, bars, history ([{fp, title}] of ideas already shown), round (0 = first press) }
export function wandOptions(ctx) {
  const { inst, genre, project, sound = {}, source, stems = [], seed = 1, history = [], round = 0 } = ctx;
  const r = rng(seed * 7919 + 13);
  const bars = Math.max(1, Math.min(8, ctx.bars || (source && source.bars) || 4));
  const role = inst.role;
  const progs = genre.progs.length ? genre.progs : [[1, 4, 5, 1]];
  const melodyRef = source && ctx.sourceKind === 'melody' ? source.notes
    : (stems.find((s) => s.role === 'melody') || {}).phrase?.notes || null;
  const scoreProg = (prog) => {
    if (!melodyRef || !melodyRef.length) return 0;
    let s = 0;
    melodyRef.forEach((n) => {
      const pcs = chordAt(project, prog, Math.floor(n.t / 4), true);
      s += pcs.includes(mod(Math.round(n.m), 12)) ? n.d * (Math.abs(n.t % 1) < 0.01 ? 1.5 : 1) : -n.d * 0.3;
    });
    return s;
  };
  const rankedProgs = progs.slice().sort((a, b) => scoreProg(b) - scoreProg(a));
  const songProg = project.progression && project.progression.length ? project.progression : rankedProgs[0];
  // Later presses wander further from the obvious choices.
  const progPick = (i) => (round === 0 && i === 0 ? songProg : (melodyRef ? rankedProgs[r.int(0, Math.min(rankedProgs.length, 2 + round))] : r.pick(rankedProgs)) || songProg);
  const cands = [];
  const pinned = [];
  const cand = (title, desc, notes, extra = {}) => {
    const phrase = mkPhrase(notes, extra.bars || bars);
    const c = { title, desc, phrase, notes: phrase.notes, fp: fingerprint(phrase.notes), ...extra };
    cands.push(c);
    return c;
  };
  const finish = (count = 4) => {
    // ctx.prefer: put the first idea whose title starts with this text first (used by the prompt composer).
    if (ctx.prefer) {
      const p = cands.find((c) => c.title.startsWith(ctx.prefer));
      if (p && !pinned.includes(p)) pinned.unshift(p);
    }
    return choose(cands, history, r, count, pinned.slice(0, count))
      .map(({ title, desc, phrase, progression }) => ({ title, desc, phrase, ...(progression ? { progression } : {}) }));
  };

  if (role === 'drums') {
    const extrasOf = (beat) => beat.filter((n) => ![36, 38, 39].includes(n.m));
    if (source && ctx.sourceKind === 'beats' && source.notes.length) {
      const mine = beatsFromSource(source);
      const kicksMine = mine.filter((n) => n.m === 36);
      const clapSnare = genre.drums[0].c ? 39 : 38;
      const core = mine.filter((n) => [36, 38, 39].includes(n.m));
      const tight = cand('Your beat, tightened', 'Exactly what you beatboxed, snapped to the grid.', mine);
      if (round === 0) pinned.push(tight);
      for (let k = 0; k < 3; k++) {
        const g = drumsFromGenre(genre, r, bars, r.pick(['main', 'busy', 'wild']));
        cand(`Your beat + ${genre.name} hats`, `Your kicks and snares with ${genre.name.toLowerCase()} hi-hats and percussion.`, core.map((n) => (n.m === 38 ? { ...n, m: clapSnare } : n)).concat(extrasOf(g)));
        cand(`${genre.name} groove, your kick`, `A full ${genre.name.toLowerCase()} pattern built around your kick drum.`, g.filter((n) => n.m !== 36).concat(kicksMine.length ? kicksMine : g.filter((n) => n.m === 36)));
        const hype = mine.concat(fill((bars - 1) * 4, genre, r), [{ t: 0, d: 0.5, m: 49, v: 0.8 }]);
        const hatStep = r.pick([0.5, 0.25]);
        for (let t = 0; t < bars * 4; t += hatStep) if (!hype.some((n) => Math.abs(n.t - t) < 0.01 && [42, 46].includes(n.m))) hype.push({ t, d: 0.2, m: 42, v: t % 1 ? 0.45 : 0.6 });
        cand('Hype version', `Your beat with ${hatStep === 0.25 ? '16th' : '8th'}-note hats, a crash and a fill at the end.`, hype);
        const ghosts = mine.slice();
        for (let t = 0.75; t < bars * 4; t += 1) if (r.chance(0.5) && !ghosts.some((n) => Math.abs(n.t - t) < 0.01)) ghosts.push({ t, d: 0.2, m: 38, v: 0.3 });
        cand('Ghost-note groove', 'Your beat with soft in-between snares for a funkier, human feel.', ghosts);
        cand('Half-time feel', 'Your kicks, with the snare only on beat 3 of each bar. Heavy and slow.', kicksMine.concat(Array.from({ length: bars }, (_, b) => ({ t: b * 4 + 2, d: 0.25, m: clapSnare, v: 0.95 })), mine.filter((n) => [42, 46].includes(n.m))));
        const doubled = mine.slice();
        kicksMine.forEach((n) => { if (r.chance(0.6)) doubled.push({ ...n, t: n.t + 0.25, v: 0.7 }); });
        cand('Double kicks', 'Your kick drum doubled with quick 16th pickups for more bounce.', doubled);
        cand('With percussion', `Your beat plus ${genre.name.toLowerCase()} shakers, rims and toms.`, mine.concat(laneMix(genre, r, bars)));
        drumTwists(mine, genre, r, bars).forEach(([t, d, n]) => cand(`${t} (your beat)`, d, n));
      }
    } else {
      const variants = [
        ['main', `${genre.name} groove`, genre.desc], ['busy', 'Busier', 'More ghost notes, extra kicks and rolls.'],
        ['minimal', 'Stripped back', 'Just the essentials: kick, snare and a few hats.'], ['wild', 'Wild card', 'A mutated take with surprise accents.'],
      ];
      for (let k = 0; k < 4; k++) {
        variants.forEach(([v, t, d]) => cand(t, d, drumsFromGenre(genre, r, bars, v)));
        const base = drumsFromGenre(genre, r, bars, 'main');
        cand('Half-time', 'The same kit with the snare on beat 3: slow and heavy.', base.filter((n) => ![38, 39].includes(n.m)).concat(Array.from({ length: bars }, (_, b) => ({ t: b * 4 + 2, d: 0.25, m: genre.drums[0].c ? 39 : 38, v: 0.95 }))));
        cand('Percussion-heavy', 'The groove plus extra shakers, rims and toms.', base.concat(laneMix(genre, r, bars)));
        cand('Kick and snare only', 'No hats: a bare backbone to build on.', base.filter((n) => [36, 38, 39].includes(n.m)));
        drumTwists(base, genre, r, bars).forEach(([t, d, n]) => cand(t, d, n));
      }
    }
    return finish();
  }

  if (role === 'sfx') {
    for (let k = 0; k < 4; k++) {
      const pitch = k === 0 && round === 0 ? 0 : r.pick([-5, -3, 0, 2, 4, 7]);
      sfxOptions(inst, bars, r).forEach((o) => cand(o.title + (pitch ? (pitch > 0 ? ' (higher)' : ' (lower)') : ''), o.desc, o.notes.map((n) => ({ ...n, m: n.m + pitch }))));
    }
    return finish();
  }

  const pol = source && ctx.sourceKind === 'melody' && source.notes.length ? polish(source, project) : null;

  if (role === 'bass') {
    const drumStem = stems.find((s) => s.role === 'drums');
    let kicks = null;
    if (drumStem) kicks = [...new Set(drumStem.phrase.notes.filter((n) => n.m === 36 && n.t < 4).map((n) => n.t))].sort((a, b) => a - b);
    if ((!kicks || !kicks.length) && genre.drums[0].k) kicks = [...genre.drums[0].k].map((c, i) => (c === 'x' ? i / 4 : null)).filter((x) => x != null);
    const styles = [genre.bass, ...r.shuffle(Object.keys(BASS_STYLES).filter((s) => s !== genre.bass))];
    if (pol) {
      const mine = fitRange(pol.filter((n) => n.d >= 0.25), inst.range);
      const c = cand('Your bassline, cleaned up', 'What you hummed, in key and on the grid, moved down to bass range.', mine);
      if (round === 0) pinned.push(c);
      // Your hummed notes played with each bass style's rhythm.
      styles.slice(0, 8).forEach((st) => {
        const groove = bassNotes(project, genre, inst, r, bars, songProg, st, kicks);
        const lo = inst.range[0];
        cand(`Your notes, ${BASS_STYLES[st]}`, `Your hummed pitches played as ${BASS_STYLES[st]}.`, groove.map((n) => {
          const pc = mod(pitchAt(mine, n.t), 12);
          return { ...n, m: lo + mod(pc - lo, 12) + (n.m - (lo + mod(n.m - lo, 12))) };
        }));
      });
    }
    styles.forEach((st, i) => {
      const prog = progPick(i);
      cand(st === genre.bass ? `${genre.name} bass` : cap(BASS_STYLES[st]), `${cap(BASS_STYLES[st])} over ${progNames(project, prog)}.`, bassNotes(project, genre, inst, r, bars, prog, st, kicks), { progression: prog });
    });
    return finish();
  }

  if (role === 'chords') {
    const fits = inst.cat === 'guitar' ? ['strum', 'power', 'skank', 'arp', 'broken', 'shuffle'] : ['sustain', 'stab', 'pulse8', 'arp', 'jazzcomp', 'broken', 'skank', 'montuno', 'bossa'];
    const styles = [genre.chordStyle, ...r.shuffle(fits.filter((s) => s !== genre.chordStyle))];
    styles.forEach((st, i) => {
      for (let k = 0; k < 2; k++) {
        const prog = progPick(i + k);
        cand(`${cap(CHORD_STYLES[st] || st)}: ${progLabel(project, prog)}`, `${progNames(project, prog)}${melodyRef && prog === rankedProgs[0] ? ' (fits your melody best)' : ''}.`,
          guitarFits(inst, st) ? chordNotes(project, genre, inst, r, bars, prog, st) // already real guitar shapes
            : fitRange(chordNotes(project, genre, inst, r, bars, prog, st), [inst.range[0], inst.range[1]]), { progression: prog });
      }
    });
    return finish();
  }

  // Melody (leads, solos, hooks)
  if (pol) {
    const p = fitRange(pol, inst.range);
    const c = cand('Your melody, polished', 'Your exact tune, in key and tightened to the beat.', p);
    if (round === 0) pinned.push(c);
    const hk = harmonyKindsFor(inst, genre, sound);
    for (let k = 0; k < 3; k++) {
      cand(`${genre.name} phrasing`, `Your notes re-timed with a ${genre.name.toLowerCase()} rhythm.`, regroove(p, genre, r, bars));
      cand(inst.cat === 'guitar' ? 'Lead-guitar flair' : 'With flair', 'Slides into notes, quick runs and double-stops added.', addFlair(p, project, inst, sound, r));
      const h = harmonize(p, project, r.pick(hk));
      cand(`Harmony: ${h.kind.replace(/^(harmonised in|with an?|with|as|doubled)\s*/, '')}`, `Your melody ${h.kind}.`, h.notes);
      cand('Call and answer', 'Your first half, then a matching reply that resolves home.', answerPhrase(p, project, r, bars));
      const w = wildCard(p, project, r);
      cand('Wild card', `Your melody ${w.kind}.`, w.notes);
      [
        ['Climbing sequence', sequenceMotif(p, project, r, bars)], ['Hook loop', hookify(p, project, r, bars)],
        ['Smooth and ornamented', embellish(p, project, r)], ['Big and simple', simplify(p)],
        ['Pushed and syncopated', anticipate(p, r)], ['Half-speed', halfTime(p, bars)],
        ['Double-time', doubleTime(p, project, r, bars)], ['New ending', newEnding(p, project, r, bars)],
      ].forEach(([title, res]) => { if (res) cand(title, res.desc, fitRange(res.notes, inst.range)); });
    }
    return finish();
  }
  const contours = Object.keys(CONTOUR_NAMES);
  const feels = [[1, ''], [0.6, ', sparse'], [1.35, ', busy']];
  for (let k = 0; k < 2; k++) {
    r.shuffle(contours.slice()).forEach((c, i) => {
      const [dens, word] = r.pick(feels);
      const prog = progPick(i);
      cand(CONTOUR_NAMES[c] + word, `A ${genre.name.toLowerCase()} ${isMinorish(project.scale) ? 'moody' : 'bright'} line over ${progNames(project, prog)}.`, generateMelody(project, genre, inst, r, bars, prog, c, dens), { progression: prog });
    });
  }
  return finish();
}

// More drum ideas built on any beat (yours or the genre's), so repeated presses stay fresh.
function drumTwists(base, genre, r, bars) {
  const L = bars * 4;
  const snare = genre.drums[0].c ? 39 : 38;
  const keep = (ms) => base.filter((n) => ms.includes(n.m));
  const without = (ms) => base.filter((n) => !ms.includes(n.m));
  const range = (step, from = 0) => { const a = []; for (let t = from; t < L - 1e-6; t += step) a.push(t); return a; };
  const out = [];
  out.push(['Four on the floor', 'A kick on every beat under the groove: dance-floor drive.', without([36]).concat(range(1).map((t) => ({ t, d: 0.25, m: 36, v: 0.95 })))]);
  const rolls = without([42, 46]);
  range(0.5).forEach((t) => {
    if (r.chance(0.25)) for (let k = 0; k < 3; k++) rolls.push({ t: t + k / 6, d: 0.08, m: 42, v: 0.5 + k * 0.1 });
    else rolls.push({ t, d: 0.2, m: 42, v: t % 1 ? 0.45 : 0.65 });
  });
  out.push(['Rolling hats', 'Hi-hats with quick triplet rolls, trap-style.', rolls]);
  const sh = base.map((n) => (Math.abs((n.t % 1) - 0.5) < 1e-6 ? { ...n, t: n.t + 1 / 6 } : { ...n }));
  out.push(['Shuffle feel', 'Every off-beat pushed late for a swung, bouncy groove.', sh]);
  const toms = keep([36, 38, 39]);
  range(0.5).forEach((t) => { if (r.chance(0.45)) toms.push({ t, d: 0.25, m: r.pick([45, 48, 50, 43]), v: 0.6 + r.next() * 0.25 }); });
  out.push(['Tom groove', 'Kick and snare with rolling tom patterns instead of hats.', toms]);
  const lift = base.slice();
  range(2, 1.5).forEach((t) => lift.push({ t, d: 0.4, m: 46, v: 0.7 }));
  out.push(['Open-hat lift', 'Open hi-hats on the off-beats to lift the energy.', lift]);
  out.push(['Rim-click groove', 'Snare swapped for a tight rim click: laid-back and dry.', base.map((n) => ([38, 39].includes(n.m) ? { ...n, m: 37, v: n.v * 0.9 } : n))]);
  const build = without([38, 39, 42, 46]);
  let step = 1;
  for (let t = 0; t < L - 1e-6; t += step) {
    build.push({ t, d: 0.15, m: snare, v: 0.4 + (t / L) * 0.55 });
    if (t >= L / 2) step = 0.5;
    if (t >= L * 0.75) step = 0.25;
  }
  out.push(['Build-up', 'A snare roll that speeds up into the next section.', build]);
  const sync = without([36]);
  range(4).forEach((b) => [0, 0.75, 1.5, 2.5, 3.25].forEach((t, i) => { if (i === 0 || r.chance(0.7)) sync.push({ t: b + t, d: 0.25, m: 36, v: 0.9 }); }));
  out.push(['Syncopated kick', 'The kick dances around the beat for a funkier bounce.', sync]);
  return out;
}

// Extra percussion lanes in the genre's spirit, for "with percussion" ideas.
function laneMix(genre, r, bars) {
  const lanes = r.shuffle(['b', 'm', 'r', 't', 'n', 'g']).slice(0, 2);
  const out = [];
  for (let bar = 0; bar < bars; bar++) {
    lanes.forEach((lane) => {
      for (let s = 0; s < 16; s++) {
        const strong = s % 4 === 0 ? 0.25 : s % 2 === 0 ? 0.4 : 0.3;
        if (r.chance(strong * (genre.density || 0.6))) out.push({ t: bar * 4 + s / 4, d: 0.2, m: DRUM_LANES[lane], v: s % 4 === 0 ? 0.65 : 0.45 });
      }
    });
  }
  return out;
}

const cap = (s) => (s ? s.charAt(0).toUpperCase() + s.slice(1) : s);
