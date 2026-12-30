// Takes the app's own metronome out of a beatbox take. Without headphones the mic hears every click, and
// the detector would call each one a snare. The count-in already recorded what a click sounds like through
// this speaker, room and mic, before anyone performed, so that recording is subtracted from the take
// wherever a click was played. What is left goes to the detector: a hit on top of a click survives.
import { detectBeats } from './beats.js';

const TAIL_S = 0.3;      // how much of a click's echo in the room is learned
const DIRECT_S = 0.03;   // the click itself: used to compare and to fit the level
const SAME = 0.6;        // the count-in clicks must sound this alike, or somebody was performing over them
// A "hit" weaker than this share of the click (or of its echo) is just remains. The share depends on how
// cleanly the clicks came out of this take: [cleanest, worst].
const ON_CLICK = [0.08, 0.35];
const IN_ECHO = [0.5, 1.5];

const dot = (a, i, b, j, n) => { let s = 0; for (let k = 0; k < n; k++) s += (a[i + k] || 0) * (b[j + k] || 0); return s; };
const alike = (a, i, b, j, n) => dot(a, i, b, j, n) / Math.sqrt(dot(a, i, a, i, n) * dot(b, j, b, j, n) + 1e-20);

// Loudest 5 ms (RMS) between two sample positions.
function peak(x, from, to, sr) {
  const n = Math.round(sr * 0.005);
  let best = 0;
  for (let i = Math.max(0, from); i < to && i + n <= x.length; i += n >> 2) best = Math.max(best, dot(x, i, x, i, n) / n);
  return Math.sqrt(best);
}

// Learns how the clicks sound in the mic.
// rec: mic samples from the audio-clock time `recStart`; countIn: [{ t, ref }], the first one accented;
// delay: the measured round trip (s). Returns { accent, normal }, or null when the clicks can't be heard
// (headphones) or were performed over.
export function learnClicks(rec, sr, recStart, countIn, delay, spb) {
  const n = Math.round(sr * Math.min(TAIL_S, spb * 0.6));
  const d = Math.round(sr * DIRECT_S);
  const at = countIn.map((c) => Math.round((c.t + delay - recStart) * sr));
  if (at.length < 4 || at.some((i) => i < 0 || i + n > rec.length)) return null;
  // The three plain clicks must match each other, and so must their echoes when they are loud enough to
  // compare. The accented click has no twin: it must not be much louder than the others.
  const [, a, b, c] = at;
  const same = (o, len) => Math.min(alike(rec, a + o, rec, b + o, len), alike(rec, b + o, rec, c + o, len), alike(rec, a + o, rec, c + o, len)) >= SAME;
  const direct = at.map((i) => dot(rec, i, rec, i, d));
  const echo = at.map((i) => dot(rec, i + d, rec, i + d, n - d));
  const plain = (e) => (e[1] + e[2] + e[3]) / 3;
  if (!same(0, d) || (plain(echo) > 0.05 * plain(direct) && !same(d, n - d))) return null;
  if (direct[0] > 2 * plain(direct) || echo[0] > 2 * plain(echo) + 0.02 * plain(direct)) return null;
  const fade = Math.round(n * 0.2);
  const end = (k) => Math.min(1, (n - k) / fade);
  const normal = new Float32Array(n);
  const accent = new Float32Array(n);
  for (let k = 0; k < n; k++) {
    normal[k] = end(k) * (rec[a + k] + rec[b + k] + rec[c + k]) / 3;
    accent[k] = end(k) * rec[at[0] + k];
  }
  return { accent, normal };
}

// Returns the take without its clicks. clicks: { accent, normal, first, spb }, where `first` is when the
// first click is heard in the take (s; it is an accented one, and every fourth after it is too).
export function removeClicks(samples, sr, clicks) {
  const out = Float32Array.from(samples);
  const d = Math.round(sr * DIRECT_S);
  const reach = Math.round(sr * 0.00025); // the performer or the laptop may move a few centimetres
  const spots = [];
  for (let b = 0; ; b++) {
    const s0 = Math.round((clicks.first + b * clicks.spb) * sr);
    if (s0 >= out.length) break;
    const ref = b % 4 === 0 ? clicks.accent : clicks.normal;
    let lag = 0;
    let best = 0.8; // move only when the click is clearly alone there
    for (let l = -reach; l <= reach; l++) {
      const v = alike(out, s0 + l, ref, 0, d);
      if (v > best) { best = v; lag = l; }
    }
    // Least-squares level: near 1 when the click is there, near 0 when it isn't, so nothing is ever added.
    const g = Math.max(0, Math.min(1.3, dot(out, s0 + lag, ref, 0, d) / (dot(ref, 0, ref, 0, d) + 1e-20)));
    for (let k = 0; k < ref.length; k++) { const i = s0 + lag + k; if (i >= 0 && i < out.length) out[i] -= g * ref[k]; }
    spots.push({ t: s0 / sr, ref });
  }
  return { samples: out, spots };
}

// detectBeats for a take that may contain the app's clicks (clicks: see removeClicks, or null).
export function detectBeatsOverClicks(samples, sr, clicks) {
  if (!clicks) return detectBeats(samples, sr);
  const { samples: clean, spots } = removeClicks(samples, sr, clicks);
  const d = Math.round(sr * DIRECT_S);
  // What is left of the clicks at the quietest quarter of the beats, where most likely nobody hit anything.
  const share = (a, b, [lo, hi]) => {
    const left = spots.filter((s) => s.t * sr + b < clean.length).map((s) => {
      const i = Math.round(s.t * sr);
      return peak(clean, i + a, i + b, sr) / (peak(s.ref, a, b, sr) + 1e-9);
    }).sort((x, y) => x - y);
    return left.length ? Math.max(lo, Math.min(hi, 2.5 * left[left.length >> 2])) : hi;
  };
  const onClick = share(0, d, ON_CLICK);
  const inEcho = share(d, 3 * d, IN_ECHO);
  return detectBeats(clean, sr).filter((h) => {
    const s = spots.findLast((p) => h.t > p.t - 0.012);
    if (!s) return true;
    const i = Math.round(h.t * sr);
    const after = Math.round((h.t - s.t) * sr);
    const w = Math.round(sr * 0.04);
    const at = Math.max(0, Math.min(after, Math.round(s.ref.length * 0.7) - w)); // past the learned echo: its end
    return peak(clean, i, i + w, sr) >= (after < d ? onClick : inEcho) * peak(s.ref, at, at + w, sr);
  });
}
