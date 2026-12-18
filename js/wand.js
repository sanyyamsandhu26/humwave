// The magic wand: turns a hum/beatbox (or nothing) into several ideas in the chosen style.
// Everything is generated from music-theory rules and the genre profiles; nothing is copied from songs.
import { DRUM_LANES } from './data/genres.js';
import {
  rng, snapToScale, stepInScale, diatonicChord, HARMONY_FOR_SCALE, voiceChord, mod, quantize, romanFor, chordName, isMinorish,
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

export function fitRange(notes, range) {
  if (!notes.length) return notes;
  const [lo, hi] = range;
  const centre = (lo + hi) / 2;
  const avg = notes.reduce((s, n) => s + n.m, 0) / notes.length;
  const shift = Math.round((centre - avg) / 12) * 12;
  return notes.map((n) => {
    let m = n.m + shift;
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
export function polish(source, project, grid = 0.25) {
  const notes = source.notes.map((n) => {
    const t = quantize(n.t, grid);
    const end = Math.max(t + grid, quantize(n.t + n.d, grid));
    return { t, d: end - t, m: snapToScale(n.m, project.key, project.scale), v: n.v ?? 0.8 };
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
    default: return Math.sin(x * Math.PI) * 6; // arch
  }
}

function generateMelody(project, genre, inst, r, bars, prog, contour) {
  const total = bars * 4;
  const legato = ['ambient', 'cinematic', 'orchestral', 'rnb', 'trance'].includes(genre.id) ? 0.95 : 0.8;
  const onsets = rhythmFor(genre, r, bars, Math.max(0.3, genre.density));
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

function addFlair(notes, project, inst, sound, r) {
  const out = [];
  const guitarish = inst.cat === 'guitar';
  const bluesy = ['blues', 'minorPent'].includes(project.scale);
  notes.forEach((n, i) => {
    const next = notes[i + 1];
    if (n.d >= 0.5 && r.chance(0.55)) {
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

function harmonize(notes, project, inst, genre, sound) {
  const rocky = inst.cat === 'guitar' && ((sound.grit || 0) > 0.35 || ['rock', 'metal', 'punk', 'bluesrock60s'].includes(genre.id));
  const octave = inst.cat === 'synths' || ['Electronic'].includes(genre.group);
  const out = [];
  notes.forEach((n) => {
    out.push(n);
    if (rocky) { out.push({ ...n, m: n.m + 7, v: n.v * 0.85 }); out.push({ ...n, m: n.m + 12, v: n.v * 0.7 }); } else if (octave) out.push({ ...n, m: n.m + 12, v: n.v * 0.7 });
    else out.push({ ...n, m: stepInScale(n.m, 2, project.key, project.scale), v: n.v * 0.8 });
  });
  return { notes: out, kind: rocky ? 'power-chord riff' : octave ? 'octave-doubled' : 'harmonised in 3rds' };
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
  for (let bar = 0; bar < bars; bar++) {
    const pcs = chordAt(project, prog, bar, sev);
    const v = voiceChord(pcs, centre, style === 'sustain' && r.chance(0.5));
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
      case 'strum': STRUM.forEach(([t, dir], i) => {
        const gv = [rootLow, ...v];
        const ordered = dir === 'd' ? gv : gv.slice().reverse();
        const next = STRUM[i + 1] ? STRUM[i + 1][0] : 4;
        ordered.forEach((m, k) => out.push({ t: at + t + k * 0.02, d: Math.max(0.1, next - t - k * 0.02), m, v: dir === 'd' ? 0.8 : 0.6 }));
      }); break;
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

// ---------- Main entry ----------
// ctx: { inst, genre, project, sound, source (phrase in beats or null), sourceKind ('melody'|'beats'),
//        stems (existing), seed, bars }
export function wandOptions(ctx) {
  const { inst, genre, project, sound = {}, source, stems = [], seed = 1 } = ctx;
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
  const opts = [];
  const add = (title, desc, notes, extra = {}) => opts.push({ title, desc, phrase: mkPhrase(notes, extra.bars || bars), ...extra });

  if (role === 'drums') {
    if (source && ctx.sourceKind === 'beats' && source.notes.length) {
      const mine = beatsFromSource(source);
      const genreBeat = drumsFromGenre(genre, r, bars, 'main');
      const kicksMine = mine.filter((n) => n.m === 36);
      const extras = genreBeat.filter((n) => ![36, 38, 39].includes(n.m));
      const clapSnare = genre.drums[0].c ? 39 : 38;
      add('Your beat, tightened', 'Exactly what you beatboxed, snapped to the grid.', mine);
      add(`Your beat + ${genre.name} hats`, `Your kicks and snares with ${genre.name.toLowerCase()} hi-hats and percussion.`, mine.filter((n) => [36, 38, 39].includes(n.m)).map((n) => (n.m === 38 ? { ...n, m: clapSnare } : n)).concat(extras));
      add(`${genre.name} groove, your kick`, `A full ${genre.name.toLowerCase()} pattern built around your kick drum.`, genreBeat.filter((n) => n.m !== 36).concat(kicksMine.length ? kicksMine : genreBeat.filter((n) => n.m === 36)));
      const hype = mine.concat(fill((bars - 1) * 4, genre, r), [{ t: 0, d: 0.5, m: 49, v: 0.8 }]);
      for (let t = 0; t < bars * 4; t += 0.5) if (!hype.some((n) => Math.abs(n.t - t) < 0.01 && [42, 46].includes(n.m))) hype.push({ t, d: 0.2, m: 42, v: t % 1 ? 0.45 : 0.6 });
      add('Hype version', 'Your beat with constant hats, a crash and a fill at the end.', hype);
    } else {
      add(`${genre.name} groove`, genre.desc, drumsFromGenre(genre, r, bars, 'main'));
      add('Busier', 'More ghost notes, extra kicks and rolls.', drumsFromGenre(genre, r, bars, 'busy'));
      add('Stripped back', 'Just the essentials: kick, snare and a few hats.', drumsFromGenre(genre, r, bars, 'minimal'));
      add('Wild card', 'A mutated take with surprise accents.', drumsFromGenre(genre, r, bars, 'wild'));
    }
    return opts;
  }

  if (role === 'sfx') {
    return sfxOptions(inst, bars).map((o) => ({ title: o.title, desc: o.desc, phrase: mkPhrase(o.notes, bars) }));
  }

  if (role === 'bass') {
    const drumStem = stems.find((s) => s.role === 'drums');
    let kicks = null;
    if (drumStem) kicks = [...new Set(drumStem.phrase.notes.filter((n) => n.m === 36 && n.t < 4).map((n) => n.t))].sort((a, b) => a - b);
    if ((!kicks || !kicks.length) && genre.drums[0].k) kicks = [...genre.drums[0].k].map((c, i) => (c === 'x' ? i / 4 : null)).filter((x) => x != null);
    if (source && ctx.sourceKind === 'melody' && source.notes.length) {
      const p = fitRange(polish(source, project).filter((n) => n.d >= 0.25), inst.range);
      add('Your bassline, cleaned up', 'What you hummed, in key and on the grid, moved down to bass range.', p);
    }
    const styles = [genre.bass];
    const pool = r.shuffle(Object.keys(BASS_STYLES).filter((s) => s !== genre.bass));
    while (styles.length < 4 - opts.length) styles.push(pool.shift());
    styles.forEach((st, i) => {
      const prog = i === 0 ? songProg : rankedProgs[i % rankedProgs.length];
      add(i === 0 ? `${genre.name} bass` : cap(BASS_STYLES[st]), `${cap(BASS_STYLES[st])} over ${progNames(project, prog)}.`, bassNotes(project, genre, inst, r, bars, prog, st, kicks), { progression: prog });
    });
    return opts;
  }

  if (role === 'chords') {
    const styles = [genre.chordStyle];
    const fits = inst.cat === 'guitar' ? ['strum', 'power', 'skank', 'arp', 'broken'] : ['sustain', 'stab', 'pulse8', 'arp', 'jazzcomp', 'broken', 'skank'];
    r.shuffle(fits).forEach((s) => { if (styles.length < 4 && !styles.includes(s)) styles.push(s); });
    styles.forEach((st, i) => {
      const prog = i === 0 ? songProg : rankedProgs[(i + (seed % 3)) % rankedProgs.length];
      add(`${progLabel(project, prog)}`, `${cap(CHORD_STYLES[st] || st)}: ${progNames(project, prog)}${melodyRef && i < 2 ? ' (fits your melody)' : ''}.`, fitRange(chordNotes(project, genre, inst, r, bars, prog, st), [inst.range[0], inst.range[1]]), { progression: prog });
    });
    return opts;
  }

  // Melody (leads, solos, hooks)
  if (source && ctx.sourceKind === 'melody' && source.notes.length) {
    const pol = fitRange(polish(source, project), inst.range);
    add('Your melody, polished', 'Your exact tune, in key and tightened to the beat.', pol);
    const choices = r.shuffle(['groove', 'flair', 'harmony', 'answer', 'wild']);
    const pickThree = choices.slice(0, 3);
    if (inst.cat === 'guitar' && !pickThree.includes('flair')) pickThree[0] = 'flair';
    pickThree.forEach((c) => {
      if (c === 'groove') add(`${genre.name} phrasing`, `Your notes re-timed with a ${genre.name.toLowerCase()} rhythm.`, regroove(pol, genre, r, bars));
      if (c === 'flair') add(inst.cat === 'guitar' ? 'Lead-guitar flair' : 'With flair', 'Slides into notes, quick runs and double-stops added.', addFlair(pol, project, inst, sound, r));
      if (c === 'harmony') { const h = harmonize(pol, project, inst, genre, sound); add('Harmonised', `Your melody ${h.kind}.`, h.notes); }
      if (c === 'answer') add('Call and answer', 'Your first half, then a matching reply that resolves home.', answerPhrase(pol, project, r, bars));
      if (c === 'wild') { const w = wildCard(pol, project, r); add('Wild card', `Your melody ${w.kind}.`, w.notes); }
    });
    return opts;
  }
  const contours = r.shuffle(['arch', 'rise', 'fall', 'wave']);
  const names = { arch: 'Arching hook', rise: 'Rising lift', fall: 'Falling hook', wave: 'Rolling melody' };
  contours.forEach((c, i) => {
    const prog = i === 0 ? songProg : rankedProgs[i % rankedProgs.length];
    add(names[c], `A ${genre.name.toLowerCase()} ${isMinorish(project.scale) ? 'moody' : 'bright'} line over ${progNames(project, prog)}.`, generateMelody(project, genre, inst, r, bars, prog, c), { progression: prog });
  });
  return opts;
}

const cap = (s) => (s ? s.charAt(0).toUpperCase() + s.slice(1) : s);
