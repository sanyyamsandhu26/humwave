// Turns beatboxing (or tapping) into drum hits: finds each sound's start, then decides whether it
// sounds like a kick (low "b"/"boom"), a snare (mid "psh"/"k") or a hi-hat (high "ts"/"t").

export function detectBeats(samples, sr) {
  const hop = Math.round(sr * 0.005); // 5 ms
  const env = [];
  for (let s = 0; s + hop < samples.length; s += hop) {
    let e = 0;
    for (let j = 0; j < hop; j++) e += samples[s + j] * samples[s + j];
    env.push(Math.sqrt(e / hop));
  }
  if (!env.length) return [];
  const peak = Math.max(...env);
  const gate = Math.max(0.01, peak * 0.15);
  const hits = [];
  let lastHit = -1e9;
  for (let i = 3; i < env.length; i++) {
    const prev = Math.max(env[i - 1], env[i - 2], env[i - 3]) + 1e-6;
    const before = (env[i - 1] + env[i - 2] + env[i - 3]) / 3 + 1e-6;
    if (env[i] > gate && env[i] > before * 2.2 && env[i] > prev * 1.15 && i - lastHit > 14) {
      // Walk forward to the local peak.
      let p = i;
      while (p + 1 < env.length && env[p + 1] > env[p] && p - i < 8) p++;
      hits.push({ idx: i * hop, peak: env[p] });
      lastHit = i;
    }
  }
  return hits.map((h) => classify(samples, sr, h.idx, h.peak, peak));
}

function classify(x, sr, idx, hitPeak, globalPeak) {
  const len = Math.min(Math.round(sr * 0.06), x.length - idx);
  let zc = 0, total = 0, low = 0, high = 0;
  let lp = 0, hpPrev = 0, xPrev = 0;
  const aLow = Math.exp(-2 * Math.PI * 180 / sr);
  const aHigh = Math.exp(-2 * Math.PI * 4000 / sr);
  for (let i = 0; i < len; i++) {
    const v = x[idx + i];
    if (i > 0 && (v >= 0) !== (x[idx + i - 1] >= 0)) zc++;
    lp = (1 - aLow) * v + aLow * lp;
    const hp = aHigh * (hpPrev + v - xPrev);
    hpPrev = hp; xPrev = v;
    total += v * v; low += lp * lp; high += hp * hp;
  }
  const zcr = zc / Math.max(1, len);
  const lowR = low / (total + 1e-9);
  const highR = high / (total + 1e-9);
  // Decay: how long until the level falls to a third (open hat vs closed hat).
  let decay = 0;
  const win = Math.round(sr * 0.01);
  for (let i = 0; i < Math.round(sr * 0.4) && idx + i + win < x.length; i += win) {
    let e = 0;
    for (let j = 0; j < win; j++) e += x[idx + i + j] ** 2;
    if (Math.sqrt(e / win) < hitPeak / 3) break;
    decay = i / sr;
  }
  // Kicks are mostly low end; hats are bright noise with almost no low end; snares sit between.
  let m = 38;
  if (lowR > 0.45 && zcr < 0.08) m = 36;
  else if ((highR > 0.42 && lowR < 0.1) || zcr > 0.55) m = decay > 0.085 ? 46 : 42;
  return { t: idx / sr, m, v: Math.min(1, 0.4 + (hitPeak / globalPeak) * 0.6), features: { zcr, lowR, highR, decay } };
}
