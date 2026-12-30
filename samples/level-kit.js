// Voices the recorded drum kit: measures how loud every hit really is and writes a level (amp) for it, so a
// drum gets louder smoothly as you play harder. Without this the recordings' own loudness and the sampler's
// touch curve (velCurve) add up: ghost notes vanish, and one step in velocity can jump 15 dB.
// A maintenance tool: the app never loads this file.
//
// Run it after building the kit again with the scripts in tools/ (they write zones.json without levels).
// From the app page's console: const { levelKit } = await import('/samples/level-kit.js');
//                              copy(JSON.stringify(await levelKit('drums-acoustic')))
// and save the result as samples/drums-acoustic/zones.json. It starts from the raw recordings, so running it
// twice gives the same answer.

const REF = 0.9;        // the touch of a written backbeat: every drum keeps its recorded loudness here
const OLD_CURVE = 1.3;  // velCurve the kit was balanced with
const KEEP = 0.35;      // how much of the natural difference between takes stays (a drummer is not a machine)
// Snares fall away faster than the rest of the kit when played softly: a ghost note comes out about 12 dB
// under the backbeat. This is added to velCurve.
const EXTRA = { 38: 0.4, 40: 0.4 };
// The only keys each tom may use. The build scripts give a tom one unbroken key range, which also covers the
// hi-hats (42, 44) and the crash (49): without this, one hat in five comes out as a tom.
const TOM_KEYS = { 43: [41, 43, 45], 48: [47, 48, 50] };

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

// The loudest 0.1 s of the first second.
export function hitLoudness(buf) {
  const sr = buf.sampleRate, w = Math.round(sr * 0.1), n = Math.min(buf.length, sr);
  const ch = [...Array(buf.numberOfChannels)].map((_, c) => kWeight(buf.getChannelData(c).subarray(0, n), sr));
  let e = 0, top = 0;
  for (let i = 0; i < n; i++) {
    for (const y of ch) { e += y[i] * y[i]; if (i >= w) e -= y[i - w] * y[i - w]; }
    if (e > top) top = e;
  }
  return db(top / w / ch.length);
}

// Where the stick lands: a few recordings start with up to 10 ms of silence, which makes the hit late.
function lateStart(buf) {
  const x = buf.getChannelData(0), sr = buf.sampleRate;
  let pk = 0;
  for (let i = 0; i < x.length; i++) pk = Math.max(pk, Math.abs(x[i]));
  let on = 0;
  while (Math.abs(x[on]) < pk * 0.1) on++;
  return on / sr;
}

export async function levelKit(dir) {
  const get = async (f) => { const r = await fetch(new URL(`./${dir}/${f}`, import.meta.url), { cache: 'no-store' }); if (!r.ok) throw new Error(`${f}: ${r.status}`); return r; };
  const map = await (await get('zones.json')).json();
  // One copy of each tom while measuring (they are split again at the end).
  map.zones = map.zones.filter((z) => !TOM_KEYS[z.root] || z.lo === TOM_KEYS[z.root][0]);
  const { velCurve } = await (await get('instrument.json')).json();
  const ctx = new OfflineAudioContext(1, 1, 44100);
  const info = [];
  for (const z of map.zones) {
    const buf = await ctx.decodeAudioData(await (await get(z.f)).arrayBuffer());
    info.push({ z, lvl: hitLoudness(buf), late: lateStart(buf), at: (z.vl + z.vh) / 2 / 127 });
  }
  for (const root of new Set(map.zones.map((z) => z.root))) {
    const hits = info.filter((o) => o.z.root === root);
    // How loud this drum is at the backbeat touch: the takes a player gets there (each hit varies by 6 steps).
    const v = REF * 127;
    const ref = mean(hits.filter((o) => o.z.vl <= v + 6 && o.z.vh >= v - 6).map((o) => o.lvl));
    const target = ref + (velCurve - OLD_CURVE) * -20 * Math.log10(REF);
    for (const o of hits) {
      // The recordings next to this one in touch: what sticks out from them is this take's own character.
      const near = mean(hits.filter((p) => p.z.vl <= o.z.vh + 5 && p.z.vh >= o.z.vl - 5 && p.z.vh - p.z.vl < 16 || p.z.vl === o.z.vl).map((p) => p.lvl));
      const own = Math.max(-1.5, Math.min(1.5, KEEP * (o.lvl - near)));
      const gain = target + (EXTRA[root] || 0) * 20 * Math.log10(o.at / REF) + own - o.lvl;
      o.z.amp = +(10 ** (gain / 20)).toFixed(3);
      delete o.z.offset;
      if (root !== 44 && o.late > 0.005) o.z.offset = +(o.late - 0.002).toFixed(4); // a foot hat really does start slowly
    }
  }
  map.zones = map.zones.flatMap((z) => (TOM_KEYS[z.root] || [null]).map((k) => (k ? { ...z, lo: k, hi: k } : z)));
  return map;
}
