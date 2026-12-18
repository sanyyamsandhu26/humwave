// Turns a hum, whistle or sung line into notes.
// Uses the YIN pitch detector on a 16 kHz copy of the audio, then groups stable pitches into notes.
import { freqToMidi } from '../theory.js';

function downsample(x, sr, target = 16000) {
  const ratio = sr / target;
  if (ratio <= 1.01) return { y: x, sr };
  const n = Math.floor(x.length / ratio);
  const y = new Float32Array(n);
  const w = Math.max(1, Math.floor(ratio));
  for (let i = 0; i < n; i++) {
    const s = Math.floor(i * ratio);
    let acc = 0;
    for (let k = 0; k < w; k++) acc += x[s + k] || 0;
    y[i] = acc / w;
  }
  return { y, sr: sr / ratio };
}

// YIN on one frame. Returns {f, conf} or null.
function yin(buf, start, W, sr, minF, maxF, thresh) {
  const tauMin = Math.floor(sr / maxF);
  const tauMax = Math.min(Math.floor(sr / minF), W - 1);
  const d = new Float32Array(tauMax + 1);
  for (let tau = 1; tau <= tauMax; tau++) {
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
  for (let tau = 1; tau <= tauMax; tau++) {
    run += d[tau];
    d[tau] = run > 0 ? (d[tau] * tau) / run : 1;
  }
  let tau = -1;
  for (let t = Math.max(2, tauMin); t <= tauMax; t++) {
    if (d[t] < thresh) {
      while (t + 1 <= tauMax && d[t + 1] < d[t]) t++;
      tau = t;
      break;
    }
  }
  if (tau < 0) return null;
  // Parabolic interpolation for a finer period.
  const a = d[tau - 1], b = d[tau], c = d[tau + 1] ?? b;
  const shift = (a - c) / (2 * (a - 2 * b + c) || 1);
  const period = tau + (Math.abs(shift) < 1 ? shift : 0);
  return { f: sr / period, conf: 1 - b };
}

export function pitchTrack(samples, sampleRate, opts = {}) {
  const { minF = 65, maxF = 1100, thresh = 0.18 } = opts;
  const { y, sr } = downsample(samples, sampleRate);
  const W = 512;
  const hop = Math.round(sr * 0.01);
  const tauMax = Math.floor(sr / minF);
  const frames = [];
  for (let s = 0; s + W + tauMax < y.length; s += hop) {
    let e = 0;
    for (let j = 0; j < W; j++) e += y[s + j] * y[s + j];
    const rms = Math.sqrt(e / W);
    const p = rms > 0.004 ? yin(y, s, W, sr, minF, maxF, thresh) : null;
    frames.push({ t: (s + W / 2) / sr, rms, midi: p ? freqToMidi(p.f) : null, conf: p ? p.conf : 0 });
  }
  return frames;
}

const median = (arr) => { const s = arr.slice().sort((a, b) => a - b); return s[Math.floor(s.length / 2)]; };

// Group frames into notes: [{start, end, midi, vel}] in seconds.
export function framesToNotes(frames) {
  if (!frames.length) return [];
  const peak = Math.max(...frames.map((f) => f.rms));
  const gate = Math.max(0.006, peak * 0.12);
  // Smooth pitch with a 5-frame median over voiced frames.
  const sm = frames.map((f, i) => {
    if (f.midi == null || f.rms < gate) return null;
    const win = [];
    for (let k = -2; k <= 2; k++) { const g = frames[i + k]; if (g && g.midi != null && g.rms >= gate) win.push(g.midi); }
    return win.length >= 2 ? median(win) : f.midi;
  });
  const notes = [];
  let cur = null;
  const close = (endT) => {
    if (!cur) return;
    const dur = endT - cur.start;
    if (dur >= 0.07 && cur.pitches.length >= 4) {
      notes.push({ start: cur.start, end: endT, midi: median(cur.pitches), vel: Math.min(1, 0.35 + (cur.peak / peak) * 0.65) });
    }
    cur = null;
  };
  for (let i = 0; i < frames.length; i++) {
    const f = frames[i];
    const m = sm[i];
    if (m == null) {
      // Allow a short dropout (40 ms) inside a note.
      if (cur) {
        let gap = 0;
        while (i + gap < frames.length && sm[i + gap] == null && gap < 5) gap++;
        if (gap >= 5 || i + gap >= frames.length) close(f.t);
      }
      continue;
    }
    if (!cur) { cur = { start: f.t, pitches: [m], peak: f.rms, minRms: f.rms }; continue; }
    const ref = median(cur.pitches.slice(-8));
    // Re-attack: level dips then jumps back up on the same pitch.
    const reattack = cur.minRms < cur.peak * 0.45 && f.rms > cur.minRms * 2.2 && cur.pitches.length > 6;
    if (Math.abs(m - ref) > 0.75 || reattack) {
      // Confirm the change lasts at least 3 frames (ignores scoops and wobbles).
      let stable = 0;
      for (let k = 0; k < 3; k++) { const g = sm[i + k]; if (g != null && Math.abs(g - m) < 0.75) stable++; }
      if (stable >= 3 || reattack) {
        close(f.t);
        cur = { start: f.t, pitches: [m], peak: f.rms, minRms: f.rms };
        continue;
      }
    }
    cur.pitches.push(m);
    cur.peak = Math.max(cur.peak, f.rms);
    cur.minRms = Math.min(cur.minRms, f.rms);
    if (f.rms > cur.peak * 0.9) cur.minRms = f.rms;
  }
  if (cur) close(frames[frames.length - 1].t);
  return notes;
}

export function detectMelody(samples, sampleRate) {
  return framesToNotes(pitchTrack(samples, sampleRate));
}
