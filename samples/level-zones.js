// Voices the orchestra, the basses and the guitars: works out how loud every recording really is and writes a level (amp) and a start
// point (offset, fade) for each one, so neighbouring notes, takes and touch levels match, the way a
// technician evens out a piano. Basses and guitars are also tuned: every note and touch level gets a correction in cents (tune).
// A maintenance tool: the app never loads this file.
//
// Run it after building an instrument again with the build scripts in tools/ (they write zones.json without levels).
// From the app page's console: const { levelZones } = await import('/samples/level-zones.js');
//                              copy(JSON.stringify(await levelZones('strings-violin')))
// and save the result as samples/strings-violin/zones.json.

const WIN = 0.02; // seconds per loudness step

// Overall level per instrument in dB, measured so that songs keep the balance they had before the voicing
// (the string ensemble, violin and flute in prompt-built songs, the rest on a scale through their range).
const TRIM = {
  'strings-violin': 1.5, 'strings-viola': 1.1, 'strings-cello': 0.2, 'strings-contrabass': 1.8, 'strings-ensemble': -2.5,
  'strings-tremolo': -2.1, 'strings-pizz': -0.4, harp: -2.3, 'brass-trumpet': -0.7, 'brass-trumpet-muted': -2.1,
  'brass-trombone': 2.3, 'brass-tuba': -2, 'brass-horn': 0, 'brass-section': 2, 'wind-flute': 2.5, 'wind-piccolo': 1.9,
  'wind-clarinet': 0.3, 'wind-oboe': -0.7, 'wind-bassoon': -1.8,
  'bass-upright': 2.4, 'bass-finger': 0, 'bass-pick': 0,
  'guitar-acoustic': 0, 'guitar-electric': 0,
};
const db = (v) => 10 * Math.log10(v + 1e-12);
const mean = (a, i, j) => { let s = 0, n = 0; for (let k = Math.max(0, i); k < Math.min(j, a.length); k++) { s += a[k]; n++; } return n ? s / n : 0; };
const median = (a) => { const s = a.slice().sort((x, y) => x - y); const h = s.length >> 1; return s.length % 2 ? s[h] : (s[h - 1] + s[h]) / 2; };

// K-weighting (ITU-R BS.1770): how loud it sounds, not just how much signal there is.
function biquad(x, [b0, b1, b2, a1, a2]) {
  const y = new Float32Array(x.length);
  let x1 = 0, x2 = 0, y1 = 0, y2 = 0;
  for (let i = 0; i < x.length; i++) {
    const v = x[i], o = b0 * v + b1 * x1 + b2 * x2 - a1 * y1 - a2 * y2;
    x2 = x1; x1 = v; y2 = y1; y1 = o; y[i] = o;
  }
  return y;
}
export function kWeight(x, sr) {
  const Q1 = 0.7071752369554196, K1 = Math.tan(Math.PI * 1681.974450955533 / sr), Vh = 10 ** (3.999843853973347 / 20), Vb = Vh ** 0.4996667741545416;
  const n1 = 1 + K1 / Q1 + K1 * K1;
  const Q2 = 0.5003270373238773, K2 = Math.tan(Math.PI * 38.13547087602444 / sr), n2 = 1 + K2 / Q2 + K2 * K2;
  const shelf = [(Vh + Vb * K1 / Q1 + K1 * K1) / n1, 2 * (K1 * K1 - Vh) / n1, (Vh - Vb * K1 / Q1 + K1 * K1) / n1, 2 * (K1 * K1 - 1) / n1, (1 - K1 / Q1 + K1 * K1) / n1];
  const high = [1, -2, 1, 2 * (K2 * K2 - 1) / n2, (1 - K2 / Q2 + K2 * K2) / n2];
  return biquad(biquad(x, shelf), high);
}

function envelope(buf) {
  const sr = buf.sampleRate, w = Math.round(sr * WIN), len = Math.min(buf.length, 3 * sr);
  const out = new Float64Array(Math.floor(len / w));
  for (let c = 0; c < buf.numberOfChannels; c++) {
    const y = kWeight(buf.getChannelData(c).subarray(0, len), sr);
    for (let i = 0; i < out.length; i++) { let s = 0; for (let k = i * w; k < (i + 1) * w; k++) s += y[k] * y[k]; out[i] += s / w; }
  }
  return out;
}

// Long notes: average from 0.1 to 1 s after the start (most notes in songs are shorter than that). Short and
// plucked notes: the loudest 0.1 s of the first 0.3 s, which is what a short note lets you hear.
function loudness(env, hit, offset) {
  const o = Math.round(offset / WIN);
  if (!hit) return db(mean(env, o + 5, o + 50));
  let m = 0;
  for (let i = o; i + 5 <= Math.min(env.length, o + 15); i++) m = Math.max(m, mean(env, i, i + 5));
  return db(m);
}

// Bass and guitar notes: the first 0.4 s, pluck included. That is about as long as most of them last.
function pluckLoudness(env) {
  const on = env.findIndex((e) => e > Math.max(...env) / 30);
  return db(mean(env, on, on + 20));
}

// How far a recording is from its written note, in cents: the strongest pitch near each of the first three
// harmonics while the note rings (0.12-0.6 s, after the pluck has settled). Louder harmonics count more.
function centsOff(buf, root) {
  const sr = buf.sampleRate, x = buf.getChannelData(0), s = Math.round(0.12 * sr), f0 = 440 * 2 ** ((root - 69) / 12);
  const n = Math.min(Math.round(0.48 * sr), x.length - s);
  const mag = (f) => {
    let re = 0, im = 0;
    for (let j = 0; j < n; j += 4) {
      const v = x[s + j] * (0.5 - 0.5 * Math.cos(2 * Math.PI * j / n)), p = 2 * Math.PI * f * j / sr;
      re += v * Math.cos(p); im -= v * Math.sin(p);
    }
    return Math.hypot(re, im);
  };
  let sum = 0, weight = 0;
  for (const h of [1, 2, 3]) {
    let best = 0, at = 0;
    for (let c = -60; c <= 60; c += 2) { const m = mag(f0 * h * 2 ** (c / 1200)); if (m > best) { best = m; at = c; } }
    sum += at * best; weight += best;
  }
  return weight ? sum / weight : 0;
}

// Some soft bowed notes creep in over half a second or more, so chords arrive late. Skip to where the note
// has come up to 12 dB under its body; a short fade (the bow catching the string) replaces the creep.
function startPoint(env) {
  const body = db(mean(env, 15, 100));
  const k = env.findIndex((e) => db(e) >= body - 12);
  const t = Math.min(0.6, k * WIN - 0.03);
  return t >= 0.06 ? +t.toFixed(3) : 0;
}

// One correction per note and touch level (the middle of its takes), so the small differences between takes stay.
const tuneFor = (zones, info, z) => -Math.round(median(info.filter((_, n) => zones[n].root === z.root && zones[n].vl === z.vl).map((o) => o.cents)));

// Guitars: each touch level keeps its own natural loudness and its own tilt from the low to the high strings (a
// hard strum is heavier in the bass). Only the accidents go: notes and takes that stick out of that line.
function voiceGuitar(zones, info, trim) {
  for (const vl of new Set(zones.map((z) => z.vl))) {
    const at = zones.map((z, i) => i).filter((i) => zones[i].vl === vl);
    const mx = mean(at.map((i) => zones[i].root), 0, 1e9), mid = mean(at.map((i) => info[i].lvl), 0, 1e9);
    let sxy = 0, sxx = 0;
    at.forEach((i) => { sxy += (zones[i].root - mx) * (info[i].lvl - mid); sxx += (zones[i].root - mx) ** 2; });
    const slope = Math.max(-0.1, Math.min(0.1, sxx ? sxy / sxx : 0));
    at.forEach((i) => {
      const z = zones[i], target = mid + slope * (z.root - mx) + trim;
      z.amp = +((z.amp ?? 1) * 10 ** ((target - info[i].lvl) / 20)).toFixed(3);
      z.tune = tuneFor(zones, info, z);
    });
  }
}

// The electric guitar is always heard through a speaker cabinet, and the recorded cabinets have holes (E5 comes
// out about 12 dB down on its fundamental). So every key gets its own zone, levelled by what leaves the cabinet:
// each recording is pitched to the key and played through the clean and the driven cabinet. Keys move at most
// 6 dB away from the level the recording alone asks for, so a hole is not filled with noise.
async function levelThroughCab(zones, info, bufs, trim) {
  const cabs = await Promise.all(['godmode', 'even'].map(async (n) => (await fetch(new URL(`./cabs/${n}.flac`, import.meta.url))).arrayBuffer()));
  const out = [];
  zones.forEach((z, i) => { for (let m = z.lo; m <= z.hi; m++) out.push({ z: { ...z, lo: m, hi: m }, i, m, lvl: 0 }); });
  for (const bytes of cabs) {
    let next = 0;
    await Promise.all([...Array(6)].map(async () => {
      while (next < out.length) {
        const o = out[next++], ctx = new OfflineAudioContext(1, 26460, 44100);
        const src = ctx.createBufferSource(), conv = ctx.createConvolver();
        src.buffer = bufs[o.i];
        src.playbackRate.value = 2 ** ((o.m - o.z.root) / 12);
        conv.buffer = await ctx.decodeAudioData(bytes.slice(0));
        src.connect(conv).connect(ctx.destination);
        src.start(0);
        o.lvl += pluckLoudness(envelope(await ctx.startRendering())) / cabs.length;
      }
    }));
  }
  for (const vl of new Set(zones.map((z) => z.vl))) {
    const at = out.filter((o) => o.z.vl === vl), raw = info.filter((_, i) => zones[i].vl === vl).map((o) => o.lvl);
    const mx = mean(at.map((o) => o.m), 0, 1e9), mid = mean(at.map((o) => o.lvl), 0, 1e9), rawMid = mean(raw, 0, 1e9);
    let sxy = 0, sxx = 0;
    at.forEach((o) => { sxy += (o.m - mx) * (o.lvl - mid); sxx += (o.m - mx) ** 2; });
    const slope = Math.max(-0.1, Math.min(0.1, sxx ? sxy / sxx : 0));
    at.forEach((o) => {
      const alone = rawMid - info[o.i].lvl, heard = mid + slope * (o.m - mx) - o.lvl;
      o.z.amp = +((o.z.amp ?? 1) * 10 ** ((alone + Math.max(-6, Math.min(6, heard - alone)) + trim) / 20)).toFixed(3);
    });
  }
  return out.map((o) => o.z);
}

// Start from the zones.json the build script wrote (no levels yet): running it on its own result adds the trim twice.
export async function levelZones(dir, { trim = TRIM[dir] ?? 0 } = {}) {
  const base = new URL(`./${dir}/`, import.meta.url).href;
  const map = await (await fetch(`${base}zones.json`, { cache: 'no-store' })).json();
  const ctx = window.Tone.getContext().rawContext;
  const zones = map.zones, plucked = /pizz|harp/.test(dir), bass = dir.startsWith('bass-'), guitar = dir.startsWith('guitar-');
  const info = new Array(zones.length), bufs = [];
  let next = 0;
  await Promise.all([...Array(6)].map(async () => {
    while (next < zones.length) {
      const i = next++, z = zones[i];
      const buf = await ctx.decodeAudioData(await (await fetch(base + z.f)).arrayBuffer());
      const env = envelope(buf), short = z.art === 'short', offset = short || plucked || bass || guitar ? 0 : startPoint(env);
      const lvl = bass || guitar ? pluckLoudness(env) : loudness(env, short || plucked, offset);
      if (guitar) bufs[i] = buf;
      info[i] = { short, offset, lvl: lvl + 20 * Math.log10(z.amp ?? 1), cents: bass || guitar ? centsOff(buf, z.root) : 0 };
    }
  }));
  if (guitar) {
    voiceGuitar(zones, info, trim);
    if (dir === 'guitar-electric') map.zones = await levelThroughCab(zones.map((z) => ({ ...z, amp: 1 })), info, bufs, trim);
    return map;
  }
  // Anchor: today's level of a confident touch (velocity 100), so songs keep their balance.
  const main = zones.map((z, i) => ({ z, i: info[i] })).filter(({ z, i }) => !i.short && z.vl <= 100 && z.vh >= 100);
  const anchor = median(main.map(({ i }) => i.lvl)) + trim;
  const mid = median(main.map(({ z }) => z.root));
  // Higher notes may project a little more, as on the real instrument (at most 0.15 dB per semitone).
  const mx = mean(main.map(({ z }) => z.root), 0, 1e9), my = mean(main.map(({ i }) => i.lvl), 0, 1e9);
  let sxy = 0, sxx = 0;
  main.forEach(({ z, i }) => { sxy += (z.root - mx) * (i.lvl - my); sxx += (z.root - mx) ** 2; });
  const slope = bass ? 0 : Math.max(0, Math.min(0.15, sxx ? sxy / sxx : 0));
  zones.forEach((z, k) => {
    const i = info[k];
    // The sampler's velocity curve makes soft notes quieter; softer layers sit just a little lower again
    // (less so on the basses: bass lines keep crossing between layers, so the curve alone carries the touch).
    const layer = -(bass ? 3 : 6) * ((100 - (z.vl + z.vh) / 2) / 127);
    const target = anchor + slope * (z.root - mid) + (z.vh - z.vl > 120 ? 0 : layer) + (i.short ? 1 : 0);
    z.amp = +((z.amp ?? 1) * 10 ** ((target - i.lvl) / 20)).toFixed(3);
    if (bass) z.tune = tuneFor(zones, info, z);
    if (i.offset) { z.offset = i.offset; z.fade = 0.06; }
  });
  return map;
}
