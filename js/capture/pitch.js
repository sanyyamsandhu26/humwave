// Turns a hum, whistle or sung line into notes.
// 1. Clean 16 kHz copy (proper low-pass first, so breath noise doesn't fold into the pitch range).
// 2. YIN pitch per 10 ms frame, smoothed, with octave-jump repair.
// 3. Tuning correction: people hum consistently a bit sharp or flat; we measure that and remove it.
// 4. Notes are cut only where the pitch really moves and stays (vibrato and scoops don't split notes).
// 5. Each note's pitch comes from its steady middle, not the slide into it.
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
    const p = rms > 0.003 ? yin(y, s, W, sr, minF, maxF, thresh) : null;
    frames.push({ t: (s + W / 2) / sr, rms, midi: p ? freqToMidi(p.f) : null, conf: p ? p.conf : 0 });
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
export function framesToNotes(frames) {
  if (!frames.length) return [];
  const { sm } = cleanFrames(frames);
  const tuned = sm; // tuning is measured per note below (vibrato makes single frames unreliable)
  const peak = Math.max(...frames.map((f) => f.rms), 1e-6);
  const segs = [];
  let cur = null;
  const STABLE = 7; // frames (70 ms) a new pitch must hold to start a new note
  for (let i = 0; i < tuned.length; i++) {
    const v = tuned[i];
    const f = frames[i];
    if (v == null) {
      if (cur) { cur.end = i; segs.push(cur); cur = null; }
      continue;
    }
    if (!cur) { cur = { start: i, end: i + 1, minRms: f.rms, peak: f.rms }; continue; }
    // Compare with the note so far (its recent steady part), not just the last few frames.
    const ref = median(tuned.slice(Math.max(cur.start, i - 25), i).filter((x) => x != null));
    let split = false;
    if (Math.abs(v - ref) > 0.6) {
      // The next 70 ms must sit somewhere new on average (vibrato wobbles around its centre, so use a median).
      const ahead = tuned.slice(i, i + STABLE).filter((x) => x != null);
      split = ahead.length >= STABLE - 1 && Math.abs(median(ahead) - ref) > 0.6;
    }
    // Re-attack on the same pitch: the level dips clearly, then comes back.
    const dipped = cur.minRms < cur.peak * 0.45 && f.rms > cur.minRms * 2 && i - cur.start > 8;
    if (split || dipped) {
      cur.end = i;
      segs.push(cur);
      cur = { start: i, end: i + 1, minRms: f.rms, peak: f.rms };
      continue;
    }
    cur.end = i + 1;
    cur.peak = Math.max(cur.peak, f.rms);
    cur.minRms = f.rms > cur.peak * 0.9 ? f.rms : Math.min(cur.minRms, f.rms);
  }
  if (cur) segs.push(cur);

  // Pitch of each note: the steady middle (skip the scoop in and the fall-off at the end).
  let notes = segs.map((s) => {
    const len = s.end - s.start;
    // Skip the scoop in (at least 60 ms or 25%) and the fall-off at the end; vibrato averages out in the median.
    const a = s.start + Math.min(Math.floor(len * 0.45), Math.max(6, Math.floor(len * 0.25)));
    const b = s.end - Math.floor(len * 0.15);
    let mid = [];
    for (let i = a; i < b; i++) if (tuned[i] != null) mid.push(tuned[i]);
    if (mid.length < 3) mid = tuned.slice(s.start, s.end).filter((v) => v != null);
    let pk = 0;
    for (let i = s.start; i < s.end; i++) pk = Math.max(pk, frames[i].rms);
    const midi = median(mid);
    // Expression in the hum: a scoop up into the note (sung or hummed from below) and vibrato on held notes.
    let scoop = 0, vib = false;
    if (midi != null) {
      const head = tuned.slice(s.start, Math.min(a, s.start + 6)).filter((v) => v != null);
      if (head.length >= 2) { const d = median(head) - midi; if (d <= -0.7 && d >= -3.2) scoop = Math.round(d); }
      if (mid.length >= 20) {
        // Vibrato: the pitch keeps crossing its centre by more than a quarter of a semitone.
        let cross = 0, dev = 0;
        for (let k = 1; k < mid.length; k++) { if ((mid[k] - midi) * (mid[k - 1] - midi) < 0) cross++; dev += Math.abs(mid[k] - midi); }
        dev /= mid.length;
        vib = dev > 0.12 && cross >= 4;
      }
    }
    return { start: frames[s.start].t, end: frames[Math.min(frames.length - 1, s.end - 1)].t + 0.01, midi, vel: Math.min(1, 0.35 + (pk / peak) * 0.65), scoop, vib };
  }).filter((n) => n.midi != null);

  // Very short pieces (under 110 ms) are usually a scoop into the next note or a fall-off from the
  // previous one, not notes of their own: join them to that neighbour (a scoop gives the next note its start).
  const merged = [];
  for (let i = 0; i < notes.length; i++) {
    const n = { ...notes[i] };
    const dur = n.end - n.start;
    const prev = merged[merged.length - 1];
    const next = notes[i + 1];
    if (dur < 0.11) {
      if (next && next.start - n.end < 0.03 && next.end - next.start > dur) {
        const d = Math.round(n.midi - next.midi);
        notes[i + 1] = { ...next, start: n.start, vel: Math.max(next.vel, n.vel), scoop: next.scoop || (d <= -1 && d >= -3 ? d : 0) };
        continue;
      }
      if (prev && n.start - prev.end < 0.03) { prev.end = n.end; continue; }
      if (dur < 0.06) continue;
    }
    merged.push(n);
  }
  notes = merged;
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
