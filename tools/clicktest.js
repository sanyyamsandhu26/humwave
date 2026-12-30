// Test bench for beatboxing without headphones (js/capture/clicks.js): synthetic beatbox takes with the
// app's metronome leaking into the mic through a small speaker and a room, at known levels.
// Compares the plain detector with the click-aware one, against the same take without any clicks.
// Run in the browser console on the app page:  (await import('/tools/clicktest.js')).run()
import { makeBeat, score } from './beattest.js';
import { makeTick, findDelay, trustworthy } from '../js/capture/latency.js';
import { detectBeats } from '../js/capture/beats.js';
import { learnClicks, detectBeatsOverClicks } from '../js/capture/clicks.js';

function rngf(s) { return () => { s = (s + 0x6d2b79f5) >>> 0; let t = s; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }

// Speaker (250 Hz to ~6 kHz) and room (3 reflections and a tail) as one impulse response.
function makeRoom(R, sr) {
  const ir = new Float32Array(Math.round(0.3 * sr));
  ir[0] = 1;
  for (let e = 0; e < 3; e++) ir[Math.round((0.002 + R() * 0.02) * sr)] += (R() - 0.5) * 1.2;
  const rt60 = 0.15 + R() * 0.45;
  for (let i = Math.round(0.01 * sr); i < ir.length; i++) ir[i] += (R() - 0.5) * 0.2 * Math.exp(-6.9 * i / (rt60 * sr));
  const a = Math.exp(-2 * Math.PI * 6000 / sr), h = Math.exp(-2 * Math.PI * 250 / sr);
  let lp = 0, hp = 0, prev = 0;
  return ir.map((v) => { lp = (1 - a) * v + a * lp; hp = h * (hp + lp - prev); prev = lp; return hp; });
}
function convolve(ref, ir) {
  const y = new Float32Array(ref.length + ir.length);
  for (let i = 0; i < ref.length; i++) for (let k = 0; k < ir.length; k++) y[i + k] += ref[i] * ir[k];
  return y;
}
const peakOf = (x) => x.reduce((m, v) => Math.max(m, Math.abs(v)), 0);

// One recording: a count-in, then the take. db: click peak against the loudest hit.
export function makeTake(seed, { db = 0, silent = false, headphones = false, moved = false, busy = false }) {
  const R = rngf(seed + 99);
  const b = makeBeat(seed, { drop: 0.4 });
  const { sr } = b;
  const spb = 60 / b.bpm;
  const delay = 0.02 + R() * 0.12;
  const pre = Math.round((4 * spb - b.lead + 0.05) * sr); // the take's bar 1 is at b.lead
  const rec = new Float32Array(pre + b.x.length + sr);
  const hit = peakOf(b.x);
  // The performer plays to the click as heard, so the mic gets the take `delay` late as well.
  const off = pre + Math.round(delay * sr);
  for (let i = 0; i < rec.length; i++) rec[i] = (R() - 0.5) * 0.002;
  if (!silent) for (let i = 0; i < b.x.length; i++) rec[off + i] += b.x[i];
  if (busy) for (let i = 0; i < 4 * spb * sr; i++) rec[i] += b.x[i + Math.round(b.lead * sr)]; // warming up over the count-in
  const quiet = Float32Array.from(rec);
  const beats = 4 + 8;
  const ticks = [makeTick(sr, true), makeTick(sr, false)];
  if (!headphones) {
    const ir = makeRoom(R, sr);
    const heard = ticks.map((t) => convolve(t, ir));
    const g = hit * 10 ** (db / 20) / peakOf(heard[1]);
    for (let k = 0; k < beats; k++) {
      // Moved: after the count-in the laptop is 5 cm further away and a little quieter.
      const late = moved && k >= 4 ? 7 : 0, gain = g * (moved && k >= 4 ? 0.85 : 1);
      const at = Math.round((0.05 + k * spb + delay) * sr) + late;
      const h = heard[k % 4 ? 1 : 0];
      for (let i = 0; i < h.length && at + i < rec.length; i++) rec[at + i] += gain * h[i];
    }
  }
  const countIn = [0, 1, 2, 3].map((k) => ({ t: 0.05 + k * spb, ref: ticks[k ? 1 : 0] }));
  const usual = delay + (R() - 0.5) * 0.004; // the saved latency is a median: today's may differ by 2 ms
  const from = Math.round((0.05 + 4 * spb + usual) * sr);
  const len = Math.round(8 * spb * sr);
  const cut = (x) => x.slice(from, from + len);
  const plan = silent ? [] : b.plan.map((p) => ({ ...p, t: p.t - b.lead + delay - usual })).filter((p) => p.t > 0.005 && p.t < len / sr - 0.06);
  return { rec, sr, spb, countIn, usual, take: cut(rec), alone: cut(quiet), plan };
}

export function clicksOf(k) {
  const f = findDelay(k.rec, k.sr, 0, k.countIn, Math.min(0.5, k.spb - 0.05));
  if (!trustworthy(f)) return null;
  const heard = learnClicks(k.rec, k.sr, 0, k.countIn, f.delay, k.spb);
  return heard && { ...heard, first: f.delay - k.usual, spb: k.spb };
}

export const CASES = {
  'headphones': { headphones: true }, 'click -20 dB': { db: -20 }, 'click -10 dB': { db: -10 }, 'click 0 dB': { db: 0 }, 'click +6 dB': { db: 6 },
  'click 0 dB, moved': { db: 0, moved: true }, 'click 0 dB, noisy count-in': { db: 0, busy: true },
  'silent take, click': { db: 0, silent: true }, 'silent, moved': { db: 0, silent: true, moved: true },
};

// About 4 s per take number. first: number of the first take (the thresholds were tuned on takes 1 to 6).
export function run(count = 12, cases = CASES, first = 1) {
  const out = {};
  for (const [name, opt] of Object.entries(cases)) {
    const sum = {};
    let learned = 0, ms = 0;
    for (let s = first; s < first + count; s++) {
      const k = makeTake(s * 977 + 13, opt);
      const clicks = clicksOf(k);
      if (clicks) learned++;
      const t0 = performance.now();
      const now = detectBeatsOverClicks(k.take, k.sr, clicks);
      ms += performance.now() - t0;
      for (const [who, det] of Object.entries({ noClick: detectBeats(k.alone, k.sr), before: detectBeats(k.take, k.sr), now })) {
        const r = score(det, k);
        const a = (sum[who] ||= { tp: 0, fp: 0, fn: 0, cls: 0 });
        for (const f in a) a[f] += r[f];
      }
    }
    const row = { learned: `${learned}/${count}`, hits: sum.now.tp + sum.now.fn };
    for (const [who, a] of Object.entries(sum)) row[who] = `${a.fp} false, ${a.fn} missed, ${a.cls} right drum`;
    row.msPerTake = +(ms / count).toFixed(1);
    out[name] = row;
  }
  console.table(out);
  return out;
}
