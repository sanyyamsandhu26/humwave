// Turns a hum, whistle or sung line into notes.
// 1. Clean 16 kHz copy (proper low-pass first, so breath noise doesn't fold into the pitch range).
// 2. YIN pitch per 10 ms frame, smoothed, with octave-jump repair.
// 3. Tuning correction: people hum consistently a bit sharp or flat; we measure that and remove it.
// 4. Notes: one global search for the cheapest set of notes over the whole take (vibrato and scoops
//    don't split notes, a clear dip splits repeats of the same pitch).
// 5. Each note's pitch is a Hann-weighted median, so the slide into it counts least.
import { freqToMidi } from '../theory.js';

// Windowed-sinc low-pass, then resample to `target` by linear interpolation.
function downsample(x, sr, target = 16000) {
  const ratio = sr / target;
  if (ratio <= 1.01) return { y: x, sr };
  const cutoff = (0.45 * target) / sr; // ~7.2 kHz, as a fraction of the input rate
  const taps = 31;
  const half = (taps - 1) / 2;
  const h = new Float32Array(taps);
  let sum = 0;
  for (let i = 0; i < taps; i++) {
    const k = i - half;
    const sinc = k === 0 ? 2 * cutoff : Math.sin(2 * Math.PI * cutoff * k) / (Math.PI * k);
    const win = 0.54 - 0.46 * Math.cos((2 * Math.PI * i) / (taps - 1));
    h[i] = sinc * win;
    sum += h[i];
  }
  for (let i = 0; i < taps; i++) h[i] /= sum;
  const n = Math.floor(x.length / ratio);
  const y = new Float32Array(n);
  const filtAt = (idx) => {
    let acc = 0;
    for (let k = 0; k < taps; k++) acc += (x[idx + k - half] || 0) * h[k];
    return acc;
  };
  for (let i = 0; i < n; i++) {
    const pos = i * ratio;
    const i0 = Math.floor(pos);
    const f = pos - i0;
    y[i] = filtAt(i0) * (1 - f) + filtAt(i0 + 1) * f;
  }
  return { y, sr: target };
}

// YIN on one frame. Returns {f, conf} or null.
function yin(buf, start, W, sr, minF, maxF, thresh) {
  const tauMin = Math.max(2, Math.floor(sr / maxF));
  const tauMax = Math.min(Math.floor(sr / minF), W - 1);
  const d = new Float32Array(tauMax + 2);
  for (let tau = 1; tau <= tauMax + 1; tau++) {
    let s = 0;
    for (let j = 0; j < W; j++) {
      const diff = buf[start + j] - buf[start + j + tau];
      s += diff * diff;
    }
    d[tau] = s;
  }
  // Cumulative mean normalised difference.
  let run = 0;
  d[0] = 1;
  for (let tau = 1; tau <= tauMax + 1; tau++) {
    run += d[tau];
    d[tau] = run > 0 ? (d[tau] * tau) / run : 1;
  }
  let tau = -1;
  for (let t = tauMin; t <= tauMax; t++) {
    if (d[t] < thresh) {
      while (t + 1 <= tauMax && d[t + 1] < d[t]) t++;
      tau = t;
      break;
    }
  }
  if (tau < 0) {
    // Breathy hums rarely dip far: accept the deepest dip if it is reasonably clear.
    let best = tauMin;
    for (let t = tauMin; t <= tauMax; t++) if (d[t] < d[best]) best = t;
    if (d[best] > 0.3) return null;
    tau = best;
  }
  // Parabolic interpolation for a finer period.
  const a = d[tau - 1], b = d[tau], c = d[tau + 1];
  const den = a - 2 * b + c;
  const shift = den ? (a - c) / (2 * den) : 0;
  const period = tau + (Math.abs(shift) < 1 ? shift : 0);
  return { f: sr / period, conf: 1 - b };
}

export function pitchTrack(samples, sampleRate, opts = {}) {
  const { minF = 65, maxF = 1100, thresh = 0.12 } = opts;
  const { y, sr } = downsample(samples, sampleRate);
  const W = 512;
  const hop = Math.round(sr * 0.01);
  const tauMax = Math.floor(sr / minF);
  const frames = [];
  for (let s = 0; s + W + tauMax + 2 < y.length; s += hop) {
    let e = 0;
    for (let j = 0; j < W; j++) e += y[s + j] * y[s + j];
    const rms = Math.sqrt(e / W);
    // A 10 ms level at the frame's centre too: the 32 ms window hides a short break between two notes.
    let es = 0;
    for (let j = (W - hop) >> 1; j < (W + hop) >> 1; j++) es += y[s + j] * y[s + j];
    const p = rms > 0.003 ? yin(y, s, W, sr, minF, maxF, thresh) : null;
    frames.push({ t: (s + W / 2) / sr, rms, rmsS: Math.sqrt(es / hop), midi: p ? freqToMidi(p.f) : null, conf: p ? p.conf : 0 });
  }
  return frames;
}

const median = (arr) => { const s = arr.slice().sort((a, b) => a - b); return s.length ? s[Math.floor(s.length / 2)] : null; };

// Clean the per-frame pitch: level gate, confidence gate, octave repair, median smoothing.
function cleanFrames(frames) {
  const rmsSorted = frames.map((f) => f.rms).sort((a, b) => a - b);
  const loud = rmsSorted[Math.floor(rmsSorted.length * 0.9)] || 0;
  const gate = Math.max(0.004, loud * 0.08);
  let m = frames.map((f) => (f.midi != null && f.rms >= gate && f.conf >= 0.7 ? f.midi : null));
  // Octave repair: a frame ~12 semitones away from its neighbourhood is folded back.
  m = m.map((v, i) => {
    if (v == null) return v;
    const near = [];
    for (let k = -6; k <= 6; k++) if (k && m[i + k] != null) near.push(m[i + k]);
    if (near.length < 4) return v;
    const ref = median(near);
    for (const o of [12, -12, 24, -24]) if (Math.abs(v + o - ref) < 1.2 && Math.abs(v - ref) > 6) return v + o;
    return v;
  });
  // 5-frame median smoothing over voiced frames.
  const sm = m.map((v, i) => {
    if (v == null) return null;
    const win = [];
    for (let k = -2; k <= 2; k++) if (m[i + k] != null) win.push(m[i + k]);
    return win.length >= 2 ? median(win) : v;
  });
  // Fill dropouts of up to 4 frames (40 ms) inside a sound.
  for (let i = 1; i < sm.length; i++) {
    if (sm[i] != null || sm[i - 1] == null) continue;
    let j = i;
    while (j < sm.length && sm[j] == null && j - i < 5) j++;
    if (j < sm.length && j - i <= 4 && sm[j] != null && Math.abs(sm[j] - sm[i - 1]) < 1) for (let k = i; k < j; k++) sm[k] = sm[i - 1];
  }
  return { sm, gate };
}

// Measure how sharp or flat the singer is overall (in semitones, -0.5..0.5), from steady frames.
export function tuningOffset(sm, frames) {
  let sx = 0, sy = 0, wsum = 0;
  for (let i = 2; i < sm.length - 2; i++) {
    const v = sm[i];
    if (v == null || sm[i - 2] == null || sm[i + 2] == null) continue;
    if (Math.abs(sm[i + 2] - sm[i - 2]) > 0.3) continue; // only steady parts
    const w = frames[i].rms;
    const a = 2 * Math.PI * (v - Math.round(v));
    sx += w * Math.cos(a);
    sy += w * Math.sin(a);
    wsum += w;
  }
  if (wsum === 0) return 0;
  return Math.atan2(sy, sx) / (2 * Math.PI);
}

// Group frames into notes: [{start, end, midi, vel}] in seconds; midi is tuning-corrected but unrounded.
// Where notes start and stop: one global search over the whole take for the cheapest set of notes
// (optimal partitioning by dynamic programming), with the cost function of SwiftF0 v0.3's note
// segmenter (github.com/lars76/swift-f0, MIT, swift_f0/music.py segment_notes). A note costs
//   beta (the price of starting it) + per frame: offpitch + unvoiced + quiet.
// Frames between notes cost nothing. Because the whole take is weighed at once, a vibrato wobble or a
// scoop is only split off when a new note really pays for itself, which a frame-by-frame rule can't know.
// The note's pitch is chosen from a 0.1-semitone grid, so the search is a Viterbi pass over
// (frame, pitch) and takes O(frames x grid) time: about 10 ms for a 30 s take.
const HOP = 0.01; // pitchTrack's frame period in seconds
// beta: a new pitch 1 semitone away becomes its own note once it lasts `holdMs`; a 2-semitone jump
// needs half that, a return to the previous pitch twice that. 80 ms is SwiftF0's default. Lower it to
// separate notes more readily (detached singing), raise it to join them (legato).
export const NOTE_HOLD_MS = 80;

// YIN's confidence (1 - dip depth) to a 0.01-0.99 "this frame is a sung pitch" value. The old fixed
// gate, conf 0.7, sits at 0.5 (costs nothing either way); clean hums (conf 0.95+) reach about 0.88.
function voicing(f, m, gate) {
  if (m == null) return 0.01;
  if (f.midi == null || f.rms < gate) return 0.5; // a short dropout filled in by cleanFrames
  return Math.min(0.99, Math.max(0.5, 0.5 + 0.45 * Math.min(1, (f.conf - 0.7) / 0.3)));
}

// Weighted median: the value where half the weight lies on each side.
function wMedian(vals, ws) {
  const idx = vals.map((_, i) => i).sort((a, b) => vals[a] - vals[b]);
  const total = ws.reduce((s, w) => s + w, 0);
  let acc = 0;
  for (const i of idx) { acc += ws[i]; if (acc >= total / 2) return vals[i]; }
  return vals[idx[idx.length - 1]];
}

// The best notes as [{s, e}] frame ranges (e exclusive).
function bestSegments(sm, c, quiet, beta) {
  const n = sm.length;
  let lo = Infinity, hi = -Infinity;
  for (const v of sm) if (v != null) { lo = Math.min(lo, v); hi = Math.max(hi, v); }
  if (lo === Infinity) return [];
  const STEP = 0.1;
  const K = Math.min(1000, Math.ceil((hi - lo) / STEP) + 1);
  const grid = Float64Array.from({ length: K }, (_, k) => lo + k * STEP);
  // States: 0..K-1 = inside a note at grid pitch k; K = between notes.
  let prev = new Float64Array(K + 1).fill(Infinity);
  prev[K] = 0;
  let cur = new Float64Array(K + 1);
  const same = new Uint8Array(n * K); // 1 = note k continues from frame t-1 (0 = it starts at t)
  const bestAt = new Int32Array(n); // the cheapest state at frame t-1
  for (let t = 0; t < n; t++) {
    let best = K;
    for (let k = 0; k < K; k++) if (prev[k] < prev[best]) best = k;
    bestAt[t] = best;
    const startCost = prev[best] + beta;
    const ct = c[t];
    const base = -Math.log(ct / (1 - ct)) + quiet[t]; // unvoiced + quiet
    const v = sm[t];
    for (let k = 0; k < K; k++) {
      const stay = prev[k];
      const off = v == null ? 0 : ct * Math.min(Math.abs(v - grid[k]), 2);
      if (stay <= startCost) { cur[k] = stay + off + base; same[t * K + k] = 1; }
      else { cur[k] = startCost + off + base; same[t * K + k] = 0; }
    }
    cur[K] = prev[best]; // a gap frame costs nothing; any state may end into it
    [prev, cur] = [cur, prev];
  }
  // Walk back from the cheapest final state.
  let state = K;
  for (let k = 0; k < K; k++) if (prev[k] < prev[state]) state = k;
  const segs = [];
  let end = -1;
  for (let t = n - 1; t >= 0; t--) {
    if (state === K) { state = bestAt[t]; continue; }
    if (end < 0) end = t + 1;
    if (!same[t * K + state]) { segs.push({ s: t, e: end }); end = -1; state = bestAt[t]; }
  }
  return segs.reverse();
}

// Group frames into notes: [{start, end, midi, vel, scoop, vib}] in seconds; midi is tuning-corrected
// but unrounded. opts.holdMs sets beta (see NOTE_HOLD_MS).
export function framesToNotes(frames, opts = {}) {
  if (!frames.length) return [];
  const { sm, gate } = cleanFrames(frames);
  const tuned = sm; // tuning is measured per note below (vibrato makes single frames unreliable)
  const peak = Math.max(...frames.map((f) => f.rms), 1e-6);
  const c = frames.map((f, i) => voicing(f, sm[i], gate));
  // quiet: how far this frame dips below the loudest frames on both sides (within 50 ms), less 3 dB.
  // A clear dip makes it cheaper to end a note there: this is what splits repeats of the same pitch.
  // The 10 ms level also catches a quick re-articulation, but it ripples with a low voice's pitch
  // period, so its dip only counts past 9 dB.
  const dipBelow = (db, i, margin) => {
    let l = -Infinity, r = -Infinity;
    for (let k = 1; k <= 5; k++) { if (i - k >= 0) l = Math.max(l, db[i - k]); if (i + k < db.length) r = Math.max(r, db[i + k]); }
    return Math.max(0, Math.min(l, r) - db[i] - margin);
  };
  const toDb = (x) => 20 * Math.log10(Math.max(x, 1e-5));
  const db = frames.map((f) => toDb(f.rms));
  const dbS = frames.map((f) => toDb(f.rmsS ?? f.rms));
  const quiet = db.map((_, i) => Math.max(dipBelow(db, i, 3), dipBelow(dbS, i, 9)));
  const beta = (opts.holdMs ?? NOTE_HOLD_MS) / 1000 / HOP;
  const segs = bestSegments(sm, c, quiet, beta);

  let notes = segs.map(({ s, e }) => {
    const len = e - s;
    // Pitch: a Hann-weighted median over the note (the scoop in and the fall-off at the end count least).
    const vals = [], ws = [];
    for (let i = s; i < e; i++) {
      if (tuned[i] == null) continue;
      vals.push(tuned[i]);
      ws.push(c[i] * Math.sin((Math.PI * (i - s + 0.5)) / len) ** 2);
    }
    if (!vals.length) return null;
    const midi = wMedian(vals, ws);
    let pk = 0;
    for (let i = s; i < e; i++) pk = Math.max(pk, frames[i].rms);
    // Expression in the hum: a scoop up into the note (sung or hummed from below) and vibrato on held notes.
    let scoop = 0, vib = false;
    const a = s + Math.min(Math.floor(len * 0.45), Math.max(6, Math.floor(len * 0.25)));
    const head = tuned.slice(s, Math.min(a, s + 6)).filter((v) => v != null);
    if (head.length >= 2) { const d = median(head) - midi; if (d <= -0.7 && d >= -3.2) scoop = Math.round(d); }
    const mid = tuned.slice(a, e - Math.floor(len * 0.15)).filter((v) => v != null);
    if (mid.length >= 20) {
      // Vibrato: the pitch keeps crossing its centre by more than a quarter of a semitone.
      let cross = 0, dev = 0;
      for (let k = 1; k < mid.length; k++) { if ((mid[k] - midi) * (mid[k - 1] - midi) < 0) cross++; dev += Math.abs(mid[k] - midi); }
      dev /= mid.length;
      vib = dev > 0.12 && cross >= 4;
    }
    return { start: frames[s].t, end: frames[Math.min(frames.length - 1, e - 1)].t + HOP, midi, vel: Math.min(1, 0.35 + (pk / peak) * 0.65), scoop, vib };
  }).filter((n) => n && n.end - n.start >= 0.06);

  // Tuning: the duration-weighted circular mean of each note's distance from the nearest semitone.
  let sx = 0, sy = 0;
  notes.forEach((n) => {
    const w = Math.min(1, n.end - n.start);
    const a = 2 * Math.PI * (n.midi - Math.round(n.midi));
    sx += w * Math.cos(a);
    sy += w * Math.sin(a);
  });
  const strength = Math.hypot(sx, sy) / Math.max(1e-6, notes.reduce((s, n) => s + Math.min(1, n.end - n.start), 0));
  // Only correct when the notes agree on it (a singer who is consistently off, not just a few odd notes).
  const offset = notes.length >= 3 && strength > 0.6 ? Math.atan2(sy, sx) / (2 * Math.PI) : 0;
  notes.forEach((n) => { n.raw = n.midi; n.midi -= offset; });
  notes.tuning = offset;
  return notes;
}

export function detectMelody(samples, sampleRate) {
  const notes = framesToNotes(pitchTrack(samples, sampleRate));
  return notes;
}
