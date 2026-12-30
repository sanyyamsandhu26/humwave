// Test bench for the beatbox detector: makes synthetic beatbox takes (lip-click kicks, "k/psh" snares,
// "ts" hats and open hats, soft ghost hits, fast hat rolls, mic noise, rumble and room echo) with known
// hit times, then scores onsets (F1 at 50 ms, timing error) and drum choice.
// Run in the browser console on the app page:  (await import('/tools/beattest.js')).run()
import { detectBeats, classify } from '../js/capture/beats.js';

function rngf(s){return()=>{s=(s+0x6d2b79f5)>>>0;let t=s;t=Math.imul(t^(t>>>15),t|1);t^=t+Math.imul(t^(t>>>7),t|61);return((t^(t>>>14))>>>0)/4294967296}}

// One drum sound added into x at sample i0.
function addHit(x, sr, i0, m, amp, R) {
  const att = Math.round(sr * (0.001 + R() * 0.003));
  const dur = { 36: 0.16, 38: 0.18, 42: 0.06, 46: 0.3 }[m];
  const tau = { 36: 0.06, 38: 0.06, 42: 0.018, 46: 0.11 }[m];
  const N = Math.min(x.length - i0, Math.round(sr * dur));
  let ph = 0, lp = 0, hp = 0, xp = 0, lp2 = 0;
  const aHP = m === 38 ? Math.exp(-2 * Math.PI * 900 / sr) : Math.exp(-2 * Math.PI * 5500 / sr);
  const aLP = Math.exp(-2 * Math.PI * 6500 / sr), aK = Math.exp(-2 * Math.PI * 400 / sr);
  for (let k = 0; k < N; k++) {
    const t = k / sr;
    const env = Math.min(1, k / att) * Math.exp(-t / tau);
    const n = R() * 2 - 1;
    let v;
    if (m === 36) {
      const f = 55 + 110 * Math.exp(-t / 0.025); ph += 2 * Math.PI * f / sr;
      lp2 = (1 - aK) * n + aK * lp2;
      v = Math.sin(ph) * 0.9 + lp2 * 0.5 + (k < sr * 0.002 ? n * 0.35 : 0);
    } else {
      hp = aHP * (hp + n - xp); xp = n;
      lp = (1 - aLP) * hp + aLP * lp;
      if (m === 38) { ph += 2 * Math.PI * 210 / sr; v = (m === 38 ? lp * 1.6 : hp) + Math.sin(ph) * 0.25 * Math.exp(-t / 0.03); }
      else v = hp * 1.4;
    }
    x[i0 + k] += amp * env * v;
  }
}

// drop: share of the on-beat hits left out, so that a click there is alone (tools/clicktest.js).
export function makeBeat(seed, { drop = 0 } = {}) {
  const R = rngf(seed), sr = 48000;
  const bpm = 85 + Math.floor(R() * 60), step = 60 / bpm / 4;
  const steps = 32, lead = 0.2 + R() * 0.2;
  const x = new Float32Array(Math.ceil((lead + steps * step + 1.0) * sr));
  // A breath after the beat: slow 80 ms swell of airy noise. It must not count as a hit.
  { const i0 = Math.round((lead + steps * step + 0.35) * sr), N = Math.round(sr * 0.4), amp = 0.03 + R() * 0.07;
    let lp = 0; const a = Math.exp(-2 * Math.PI * 2500 / sr);
    for (let k = 0; k < N && i0 + k < x.length; k++) { const t = k / sr; lp = (1 - a) * (R() * 2 - 1) + a * lp; x[i0 + k] += amp * 3 * lp * Math.min(1, t / 0.08) * Math.min(1, (0.4 - t) / 0.15); } }
  const dropR = rngf(seed + 5); // its own random numbers: the takes stay the same without drop
  const plan = [];
  const roll = R() < 0.5 ? 8 + Math.floor(R() * 20) : -99; // a run of 4 straight 16th hats
  for (let i = 0; i < steps; i++) {
    let m = null;
    const beat = i % 16;
    if (i >= roll && i < roll + 4) m = 42;
    else if (beat === 0 || beat === 10 || (beat === 7 && R() < 0.4)) m = 36;
    else if (beat === 4 || beat === 12) m = 38;
    else if (beat % 2 === 0 && R() < 0.75) m = R() < 0.15 ? 46 : 42;
    else if (R() < 0.12) m = 38; // ghost snare
    if (i % 4 === 0 && dropR() < drop) m = null;
    if (m == null) continue;
    const ghost = m === 38 && beat !== 4 && beat !== 12;
    const amp = ghost ? 0.06 + R() * 0.08 : (m === 42 ? 0.15 : 0.3) + R() * 0.5;
    const t = lead + i * step + (R() - 0.5) * 0.03; // human timing
    addHit(x, sr, Math.round(t * sr), m, amp, R);
    plan.push({ t, m });
  }
  const noise = 0.001 + R() * 0.006, hum = R() * 0.01;
  for (let i = 0; i < x.length; i++) x[i] += (R() * 2 - 1) * noise + hum * Math.sin(2 * Math.PI * 50 * i / sr);
  if (R() < 0.5) { const d = Math.round(sr * (0.015 + R() * 0.02)), g = 0.2 + R() * 0.2; for (let i = x.length - 1; i >= d; i--) x[i] += g * x[i - d]; }
  return { x, sr, plan, bpm, lead };
}

// The detector before 2026-12-19 (energy-ratio rule on 5 ms RMS blocks), kept here for comparison.
export function legacyDetect(samples, sr) {
  const hop = Math.round(sr * 0.005), env = [];
  for (let s = 0; s + hop < samples.length; s += hop) { let e = 0; for (let j = 0; j < hop; j++) e += samples[s + j] ** 2; env.push(Math.sqrt(e / hop)); }
  if (!env.length) return [];
  const peak = Math.max(...env), gate = Math.max(0.01, peak * 0.15), hits = [];
  let lastHit = -1e9;
  for (let i = 3; i < env.length; i++) {
    const prev = Math.max(env[i - 1], env[i - 2], env[i - 3]) + 1e-6;
    const before = (env[i - 1] + env[i - 2] + env[i - 3]) / 3 + 1e-6;
    if (env[i] > gate && env[i] > before * 2.2 && env[i] > prev * 1.15 && i - lastHit > 14) {
      let p = i; while (p + 1 < env.length && env[p + 1] > env[p] && p - i < 8) p++;
      hits.push({ idx: i * hop, peak: env[p] }); lastHit = i;
    }
  }
  return hits.map((h) => classify(samples, sr, h.idx, h.peak, peak));
}

export function score(det, b, tol = 0.05) {
  const used = new Set(); let tp = 0, err = 0, abs = 0, cls = 0, kick = 0, kickN = 0;
  for (const p of b.plan) {
    let j = -1, best = tol;
    det.forEach((d, idx) => { const e = Math.abs(d.t - p.t); if (!used.has(idx) && e <= best) { best = e; j = idx; } });
    if (p.m === 36) kickN++;
    if (j < 0) continue;
    used.add(j); tp++; err += det[j].t - p.t; abs += Math.abs(det[j].t - p.t);
    const hat = (m) => (m === 42 || m === 46 ? 42 : m);
    if (hat(det[j].m) === hat(p.m)) cls++;
    if (p.m === 36 && det[j].m === 36) kick++;
  }
  return { tp, fp: det.length - tp, fn: b.plan.length - tp, err, abs, cls, kick, kickN };
}

export function run(count = 60, detectors = { before: legacyDetect, after: detectBeats }) {
  const out = {};
  for (const [name, fn] of Object.entries(detectors)) {
    const a = { tp: 0, fp: 0, fn: 0, err: 0, abs: 0, cls: 0, kick: 0, kickN: 0 }; let ms = 0;
    for (let s = 1; s <= count; s++) {
      const b = makeBeat(s * 977 + 13);
      const t0 = performance.now(); const det = fn(b.x, b.sr); ms += performance.now() - t0;
      const r = score(det, b); for (const k in a) a[k] += r[k];
    }
    const P = a.tp / (a.tp + a.fp), Rc = a.tp / (a.tp + a.fn);
    out[name] = {
      F1: +(2 * P * Rc / (P + Rc)).toFixed(3), precision: +P.toFixed(3), recall: +Rc.toFixed(3),
      missed: a.fn, extra: a.fp, meanErrMs: +(1000 * a.err / a.tp).toFixed(1), meanAbsErrMs: +(1000 * a.abs / a.tp).toFixed(1),
      drumRight: +(a.cls / a.tp).toFixed(3), kicksRight: +(a.kick / a.kickN).toFixed(3), msPerTake: +(ms / count).toFixed(1),
    };
  }
  console.table(out);
  return out;
}
