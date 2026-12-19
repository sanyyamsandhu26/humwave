// Turns beatboxing (or tapping) into drum hits: finds each sound's start, then decides whether it
// sounds like a kick (low "b"/"boom"), a snare (mid "psh"/"k") or a hi-hat (high "ts"/"t").

// Onsets: a log-compressed spectral-flux curve on ~11 ms frames (5 ms hop) with an adaptive threshold
// (local median), then each hit is moved back to where its attack really starts. The AVP study found
// spectral onset functions score F1 0.94-0.95 on amateur beatboxing, well above plain energy rules.
const HOP_S = 0.005;     // detection-curve resolution
const MIN_GAP_S = 0.055; // fast hat rolls (16ths at 140 BPM are 107 ms apart) must survive

export function detectBeats(samples, sr, opts = {}) {
  if (!samples || samples.length < sr * 0.05) return [];
  const sq = prefixSquares(samples);
  const rms = (a, b) => {
    a = Math.max(0, Math.min(samples.length - 1, Math.round(a)));
    b = Math.max(a + 1, Math.min(samples.length, Math.round(b)));
    return Math.sqrt(Math.max(0, sq[b] - sq[a]) / (b - a));
  };
  // Loudness reference in the units the classifier has always used: 5 ms RMS blocks.
  const blk = Math.round(sr * 0.005);
  let globalPeak = 0;
  for (let s = 0; s + blk < samples.length; s += blk) globalPeak = Math.max(globalPeak, rms(s, s + blk));
  if (globalPeak < 1e-4) return [];
  const gate = Math.max(opts.floor ?? 0.004, globalPeak * (opts.gate ?? 0.06)); // -24 dB: keeps ghost notes

  return findOnsets(samples, sr, rms, gate, opts).map((idx) => {
    // Velocity: loudest 5 ms window in the first 40 ms of the hit.
    let hitPeak = 0;
    const step = Math.max(1, Math.round(sr * 0.001));
    for (let s = idx; s < idx + sr * 0.04; s += step) hitPeak = Math.max(hitPeak, rms(s, s + blk));
    return classify(samples, sr, idx, hitPeak, globalPeak);
  });
}

function findOnsets(x, sr, rms, gate, opts) {
  const N = 1 << Math.round(Math.log2(sr * 0.011)); // 512 at 44.1 and 48 kHz
  const hop = Math.max(1, Math.round(sr * HOP_S));
  const frames = Math.floor((x.length - N) / hop) + 1;
  if (frames < 4) return [];
  const df = fluxCurve(x, N, hop, frames, opts);
  let mean = 0;
  for (let i = 0; i < frames; i++) mean += df[i];
  mean /= frames;
  const W = Math.round(0.06 / HOP_S);
  const minGap = Math.round(MIN_GAP_S / HOP_S);
  const win = [];
  const peaks = [];
  for (let t = 1; t < frames - 1; t++) {
    const v = df[t];
    let isMax = true;
    for (let k = Math.max(0, t - 3); k <= Math.min(frames - 1, t + 3) && isMax; k++) {
      if (df[k] > v || (k < t && df[k] === v)) isMax = false;
    }
    if (!isMax) continue;
    // Adaptive threshold: local median (+-60 ms) plus a share of the take's mean flux.
    win.length = 0;
    for (let k = Math.max(0, t - W); k <= Math.min(frames - 1, t + W); k++) win.push(df[k]);
    win.sort((a, b) => a - b);
    if (v < win[win.length >> 1] + (opts.delta ?? 0.6) * mean) continue;
    // The frame (plus 20 ms) must be loud enough to be a hit, not breath or room noise.
    const s0 = t * hop;
    if (rms(s0, s0 + N + sr * 0.02) < gate) continue;
    const last = peaks[peaks.length - 1];
    if (last && t - last.t < minGap) { if (v > last.v) peaks[peaks.length - 1] = { t, v }; continue; }
    peaks.push({ t, v });
  }
  // Move each hit back to where its attack starts: find the loudest 2 ms in its frame, walk back to
  // the quiet point before it, then forward to the first 10% rise above that floor.
  const w = Math.max(2, Math.round(sr * 0.002)), st = Math.max(1, Math.round(sr * 0.0005));
  const e = (i) => rms(i - (w >> 1), i + (w >> 1));
  const out = [];
  let prevPk = 0;
  for (const p of peaks) {
    const s0 = p.t * hop;
    let pk = s0, pv = 0;
    for (let i = s0; i < Math.min(x.length, s0 + N + sr * 0.01); i += st) { const v = e(i); if (v > pv) { pv = v; pk = i; } }
    let lo = pk, lv = pv;
    const stop = Math.max(prevPk, pk - Math.round(sr * 0.04));
    for (let i = pk - st; i >= stop; i -= st) {
      const v = e(i);
      if (v <= lv) { lo = i; lv = v; } else if (v > lv * 1.5 + 1e-5) break;
    }
    const rise = lv + 0.1 * (pv - lv);
    let on = lo;
    while (on < pk && e(on) < rise) on += st;
    out.push(Math.max(0, on - (w >> 1)));
    prevPk = pk;
  }
  return out;
}

// Positive change of log magnitude, summed over bins, one value per hop.
function fluxCurve(x, N, hop, frames, opts) {
  const half = N >> 1;
  const hann = new Float64Array(N);
  for (let j = 0; j < N; j++) hann[j] = 0.5 - 0.5 * Math.cos(2 * Math.PI * j / N);
  const re = new Float64Array(N), im = new Float64Array(N);
  const C = opts.C ?? 100, lag = opts.lag ?? 2, mf = opts.maxf ?? 2;
  const hist = Array.from({ length: lag + 1 }, () => new Float64Array(half));
  const tw = twiddles(N);
  const df = new Float32Array(frames);
  for (let f = 0; f < frames; f++) {
    const s = f * hop;
    for (let j = 0; j < N; j++) { re[j] = x[s + j] * hann[j]; im[j] = 0; }
    fft(re, im, tw);
    const cur = hist[f % (lag + 1)], old = hist[(f + 1) % (lag + 1)];
    for (let k = 1; k < half; k++) cur[k] = Math.log1p(C * Math.sqrt(re[k] * re[k] + im[k] * im[k]));
    let flux = 0;
    if (f >= lag) {
      for (let k = 1; k < half; k++) {
        let ref = old[k];
        for (let d = 1; d <= mf; d++) ref = Math.max(ref, old[Math.max(1, k - d)], old[Math.min(half - 1, k + d)]);
        if (cur[k] > ref) flux += cur[k] - ref;
      }
    }
    df[f] = flux;
  }
  return df;
}

function prefixSquares(x) {
  const sq = new Float64Array(x.length + 1);
  for (let i = 0; i < x.length; i++) sq[i + 1] = sq[i] + x[i] * x[i];
  return sq;
}

function twiddles(N) {
  const c = new Float64Array(N >> 1), s = new Float64Array(N >> 1);
  for (let k = 0; k < N >> 1; k++) { c[k] = Math.cos(-2 * Math.PI * k / N); s[k] = Math.sin(-2 * Math.PI * k / N); }
  return { c, s };
}

// In-place iterative radix-2 FFT.
function fft(re, im, { c, s }) {
  const n = re.length;
  for (let i = 1, j = 0; i < n; i++) {
    let bit = n >> 1;
    for (; j & bit; bit >>= 1) j ^= bit;
    j ^= bit;
    if (i < j) { let t = re[i]; re[i] = re[j]; re[j] = t; t = im[i]; im[i] = im[j]; im[j] = t; }
  }
  for (let len = 2; len <= n; len <<= 1) {
    const h = len >> 1, step = n / len;
    for (let i = 0; i < n; i += len) {
      for (let k = 0; k < h; k++) {
        const wr = c[k * step], wi = s[k * step];
        const a = i + k, b = a + h;
        const xr = re[b] * wr - im[b] * wi, xi = re[b] * wi + im[b] * wr;
        re[b] = re[a] - xr; im[b] = im[a] - xi; re[a] += xr; im[a] += xi;
      }
    }
  }
}

export function classify(x, sr, idx, hitPeak, globalPeak) {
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
