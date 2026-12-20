// Test bench for the count-in latency measurement (js/capture/latency.js).
// Makes synthetic count-in recordings: the four ticks played through a small speaker (band-limited,
// sometimes polarity-flipped), a room (echoes and a reverb tail), a known delay, mic noise, and the hard
// cases: a singer humming over the count-in, someone on headphones (no ticks at all), Bluetooth delays.
// Run in the browser console on the app page:  (await import('/tools/latencytest.js')).run()
import { makeTick, findDelay, trustworthy } from '../js/capture/latency.js';

function rngf(s) { return () => { s = (s + 0x6d2b79f5) >>> 0; let t = s; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }

export function makeTake(seed, kind = 'speakers') {
  const R = rngf(seed);
  const sr = 48000;
  const bpm = 60 + Math.floor(R() * 90); // 60-149 BPM: the range where the count-in is measured
  const spb = 60 / bpm;
  const delay = kind === 'bluetooth' ? 0.15 + R() * 0.2 : 0.008 + R() * 0.12;
  const maxLag = Math.min(0.5, spb - 0.05);
  const clicks = [0, 1, 2, 3].map((b) => ({ t: 0.05 + b * spb, ref: makeTick(sr, b === 0) }));
  const len = Math.ceil((clicks[3].t + maxLag + 0.2) * sr);
  const x = new Float32Array(len);
  if (kind !== 'headphones') {
    const gain = (R() < 0.5 ? -1 : 1) * (0.02 + R() * 0.3); // quiet laptop speaker to loud monitors
    // Room: direct sound, 3 early reflections, then a decaying noise tail.
    const ir = new Float32Array(Math.round(0.25 * sr));
    ir[0] = 1;
    for (let e = 0; e < 3; e++) ir[Math.round((0.002 + R() * 0.02) * sr)] += (R() - 0.5) * 1.2;
    const rt60 = 0.15 + R() * 0.5;
    for (let i = Math.round(0.01 * sr); i < ir.length; i++) ir[i] += (R() - 0.5) * 0.25 * Math.exp(-6.9 * i / (rt60 * sr));
    const taps = [];
    for (let i = 0; i < ir.length; i++) if (ir[i]) taps.push([i, ir[i]]);
    for (const c of clicks) {
      // Speaker: one-pole high-pass (~250 Hz) and low-pass (~5-9 kHz).
      const a = Math.exp(-2 * Math.PI * (5000 + R() * 4000) / sr);
      const h = Math.exp(-2 * Math.PI * 250 / sr);
      const sp = new Float32Array(c.ref.length + 200);
      let lp = 0; let hp = 0; let prev = 0;
      for (let i = 0; i < sp.length; i++) { const v = i < c.ref.length ? c.ref[i] : 0; lp = (1 - a) * v + a * lp; hp = h * (hp + lp - prev); prev = lp; sp[i] = hp; }
      const at = Math.round((c.t + delay) * sr);
      for (const [d, g] of taps) for (let i = 0; i < sp.length; i++) { const j = at + d + i; if (j < len) x[j] += gain * g * sp[i]; }
    }
  }
  const noise = Math.pow(10, (-62 + R() * 22) / 20); // -62 to -40 dBFS mic hiss
  for (let i = 0; i < len; i++) x[i] += (R() - 0.5) * 2 * noise;
  if (kind === 'humming') { // a singer humming loudly right through the count-in
    let ph = 0; const f = 110 + R() * 200; const amp = 0.1 + R() * 0.2;
    for (let i = 0; i < len; i++) { ph += 2 * Math.PI * f * (1 + 0.01 * Math.sin(i / sr * 30)) / sr; x[i] += amp * (Math.sin(ph) + 0.4 * Math.sin(2 * ph) + 0.2 * Math.sin(3 * ph)); }
  }
  return { x, sr, clicks, delay, maxLag, bpm };
}

export function run(n = 60) {
  const out = {};
  for (const kind of ['speakers', 'bluetooth', 'humming', 'headphones']) {
    let accepted = 0; let wrong = 0; let errSum = 0; let worst = 0; let ms = 0;
    for (let s = 1; s <= n; s++) {
      const tk = makeTake(s * 7919 + kind.length, kind);
      const t0 = performance.now();
      const f = findDelay(tk.x, tk.sr, 0, tk.clicks, tk.maxLag);
      ms += performance.now() - t0;
      if (!trustworthy(f)) continue;
      accepted++;
      const err = Math.abs(f.delay - tk.delay) * 1000;
      if (err > 1) wrong++;
      errSum += err; worst = Math.max(worst, err);
    }
    out[kind] = { takes: n, accepted, wrongOver1ms: wrong, meanErrMs: +(errSum / Math.max(1, accepted)).toFixed(3), worstErrMs: +worst.toFixed(2), msPerTake: +(ms / n).toFixed(1) };
  }
  console.table(out);
  return out;
}
