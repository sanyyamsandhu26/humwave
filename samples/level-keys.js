// Voices the Rhodes: measures how loud every recording really is and writes a level (amp) and a tuning
// correction (tune, in cents) for it, the way a technician evens out the tines and pickups.
// Why: the library stores every recording at a similar peak. A hard, barking note then comes out quieter than
// a mellow one, so playing harder made the Rhodes softer, and neighbouring keys did not match.
// A maintenance tool: the app never loads this file.
//
// From the app page's console: const { levelKeys } = await import('/samples/level-keys.js');
//                              copy(JSON.stringify(await levelKeys('rhodes')))
// and save the result as samples/rhodes/zones.json. It starts from the raw recordings and ignores levels already
// in the file, so running it twice gives the same answer.

// Loudness every touch level is set to, in dB (K-weighted, first 0.4 s, before the sampler's touch curve).
// Chosen so that the Rhodes keeps, on average, its level in six prompt-built songs.
const LEVEL = { rhodes: 1.2 };
const HEARD = 0.4; // seconds of the note that are measured: about as long as most chord notes last
const KEEP = 0.5; // how much of the natural slope of the keyboard stays (the top notes of a Rhodes are quieter)

const db = (v) => 10 * Math.log10(v + 1e-12);
const mean = (a) => a.reduce((s, v) => s + v, 0) / a.length;

function biquad(x, [b0, b1, b2, a1, a2]) {
  const y = new Float32Array(x.length);
  let x1 = 0, x2 = 0, y1 = 0, y2 = 0;
  for (let i = 0; i < x.length; i++) {
    const v = x[i], o = b0 * v + b1 * x1 + b2 * x2 - a1 * y1 - a2 * y2;
    x2 = x1; x1 = v; y2 = y1; y1 = o; y[i] = o;
  }
  return y;
}
// K-weighting (ITU-R BS.1770): how loud it sounds, not just how much signal there is.
function kWeight(x, sr) {
  const Q1 = 0.7071752369554196, K1 = Math.tan(Math.PI * 1681.974450955533 / sr), Vh = 10 ** (3.999843853973347 / 20), Vb = Vh ** 0.4996667741545416;
  const n1 = 1 + K1 / Q1 + K1 * K1;
  const Q2 = 0.5003270373238773, K2 = Math.tan(Math.PI * 38.13547087602444 / sr), n2 = 1 + K2 / Q2 + K2 * K2;
  const shelf = [(Vh + Vb * K1 / Q1 + K1 * K1) / n1, 2 * (K1 * K1 - Vh) / n1, (Vh - Vb * K1 / Q1 + K1 * K1) / n1, 2 * (K1 * K1 - 1) / n1, (1 - K1 / Q1 + K1 * K1) / n1];
  return biquad(biquad(x, shelf), [1, -2, 1, 2 * (K2 * K2 - 1) / n2, (1 - K2 / Q2 + K2 * K2) / n2]);
}

// Loudness from the moment the hammer lands. Both channels add up, as they do in the app's output.
function loudness(buf) {
  const sr = buf.sampleRate, n = Math.min(buf.length, sr);
  const ch = [...Array(buf.numberOfChannels)].map((_, c) => kWeight(buf.getChannelData(c).subarray(0, n), sr));
  let peak = 0;
  for (const y of ch) for (const v of y) peak = Math.max(peak, Math.abs(v));
  let on = 0;
  while (on < n && !ch.some((y) => Math.abs(y[on]) > peak * 0.1)) on++;
  const w = Math.round(HEARD * sr);
  let e = 0;
  for (const y of ch) for (let i = on; i < Math.min(n, on + w); i++) e += y[i] * y[i];
  return db(e / w * (ch.length === 1 ? 2 : 1)); // a mono recording plays on both sides
}

// How far a recording is from its written note, in cents: the strongest pitch near the fundamental and the
// second harmonic while the note rings (0.15-0.75 s). The louder of the two counts more.
function centsOff(buf, root) {
  const sr = buf.sampleRate, x = buf.getChannelData(0), s = Math.round(0.15 * sr), f0 = 440 * 2 ** ((root - 69) / 12);
  const n = Math.min(Math.round(0.6 * sr), x.length - s), step = f0 < 1200 ? 4 : 1;
  const mag = (f) => {
    let re = 0, im = 0;
    for (let j = 0; j < n; j += step) {
      const v = x[s + j] * (0.5 - 0.5 * Math.cos(2 * Math.PI * j / n)), p = 2 * Math.PI * f * j / sr;
      re += v * Math.cos(p); im -= v * Math.sin(p);
    }
    return Math.hypot(re, im);
  };
  let sum = 0, weight = 0;
  for (const h of [1, 2]) {
    let best = 0, at = 0;
    for (let c = -50; c <= 50; c++) { const m = mag(f0 * h * 2 ** (c / 1200)); if (m > best) { best = m; at = c; } }
    sum += at * best; weight += best;
  }
  return weight ? sum / weight : 0;
}

// Least-squares curve a + b x + c x^2 through the points.
function curve(pts) {
  const A = [[0, 0, 0, 0], [0, 0, 0, 0], [0, 0, 0, 0]];
  pts.forEach(([x, y]) => { const p = [1, x, x * x]; for (let i = 0; i < 3; i++) { for (let j = 0; j < 3; j++) A[i][j] += p[i] * p[j]; A[i][3] += p[i] * y; } });
  for (let i = 0; i < 3; i++) for (let k = 0; k < 3; k++) if (k !== i) { const f = A[k][i] / A[i][i]; for (let j = i; j < 4; j++) A[k][j] -= f * A[i][j]; }
  const [a, b, c] = A.map((r, i) => r[3] / r[i]);
  return (x) => a + b * x + c * x * x;
}

export async function levelKeys(dir) {
  const base = new URL(`./${dir}/`, import.meta.url).href;
  const map = await (await fetch(`${base}zones.json`, { cache: 'no-store' })).json();
  const ctx = window.Tone.getContext().rawContext;
  const info = new Map();
  for (const z of map.zones) {
    if (info.has(z.f)) continue;
    const buf = await ctx.decodeAudioData(await (await fetch(base + z.f)).arrayBuffer());
    info.set(z.f, { lvl: loudness(buf), cents: centsOff(buf, z.root) });
  }
  // Part of the natural shape of the keyboard stays, as one smooth curve around middle C.
  // Only the accidents go: single keys and touch levels that stick out of it.
  const roots = [...new Set(map.zones.map((z) => z.root))];
  const shape = curve(roots.map((r) => [(r - 60) / 12, mean(map.zones.filter((z) => z.root === r).map((z) => info.get(z.f).lvl))]));
  map.zones.forEach((z) => {
    const { lvl, cents } = info.get(z.f);
    const target = LEVEL[dir] + KEEP * (shape((z.root - 60) / 12) - shape(0));
    // Every touch level gets the same loudness here: the sampler's touch curve alone makes soft notes softer.
    z.amp = +(10 ** ((target - lvl) / 20)).toFixed(3);
    const tune = -Math.round(cents);
    if (tune) z.tune = tune; else delete z.tune;
  });
  return map;
}
