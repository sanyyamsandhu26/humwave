// Voices the grand piano, the way a technician evens out the hammers: measures every recording and writes
//   amp    - a level, so that neighbouring keys and touch levels match
//   offset - where to start a recording that has silence before the hammer lands, so soft notes are not late
//   cut    - the softest layer's low-pass filter, following the keyboard
//   rel    - the damper time, without the two holes at B1 and C6
// Tuning is left alone on purpose: the recorded piano is in tune, including the natural stretch of its octaves.
// A maintenance tool: the app never loads this file.
//
// From the app page's console: const { levelPiano } = await import('/samples/level-piano.js');
//                              copy(JSON.stringify(await levelPiano()))
// and save the result as samples/piano-grand/zones.json. Running it twice gives the same answer.

const HEARD = 0.4; // seconds of the note that are measured: about as long as most chord notes last
const db = (v) => 10 * Math.log10(v + 1e-12);

// K-weighting (ITU-R BS.1770: how loud it sounds), after the zone's own low-pass filter if it has one.
async function asHeard(buf, cut) {
  const ctx = new OfflineAudioContext(buf.numberOfChannels, Math.min(buf.length, buf.sampleRate), buf.sampleRate);
  const src = ctx.createBufferSource();
  src.buffer = buf;
  let node = src;
  const filter = (type, frequency, Q, gain = 0) => {
    const f = ctx.createBiquadFilter();
    f.type = type; f.frequency.value = frequency; f.Q.value = Q; f.gain.value = gain;
    node.connect(f); node = f;
  };
  if (cut) filter('lowpass', cut, 0.5); // the same filter as in js/audio/sampler.js
  filter('highshelf', 1500, 0, 4);
  filter('highpass', 38, -6);
  node.connect(ctx.destination);
  src.start();
  const out = await ctx.startRendering();
  return [...Array(out.numberOfChannels)].map((_, c) => out.getChannelData(c));
}

const reaches = (ch, level) => { let i = 0; while (i < ch[0].length && !ch.some((y) => Math.abs(y[i]) > level)) i++; return i; };
const peakOf = (ch) => ch.reduce((p, y) => y.reduce((a, v) => Math.max(a, Math.abs(v)), p), 0);

// Least-squares curve a + b x + c x^2 through the points.
function curve(pts) {
  const A = [[0, 0, 0, 0], [0, 0, 0, 0], [0, 0, 0, 0]];
  pts.forEach(([x, y]) => { const p = [1, x, x * x]; for (let i = 0; i < 3; i++) { for (let j = 0; j < 3; j++) A[i][j] += p[i] * p[j]; A[i][3] += p[i] * y; } });
  for (let i = 0; i < 3; i++) for (let k = 0; k < 3; k++) if (k !== i) { const f = A[k][i] / A[i][i]; for (let j = i; j < 4; j++) A[k][j] -= f * A[i][j]; }
  const [a, b, c] = A.map((r, i) => r[3] / r[i]);
  return (x) => a + b * x + c * x * x;
}

export async function levelPiano() {
  const base = new URL('./piano-grand/', import.meta.url).href;
  const get = async (f) => (await (await fetch(base + f, { cache: 'no-store' })).json());
  const [map, meta] = [await get('zones.json'), await get('instrument.json')];
  const ctx = new OfflineAudioContext(2, 1, 44100);
  const buffers = new Map();
  const heard = new Map(); // file and filter -> { lvl, on }
  for (const z of map.zones) {
    // The filter keeps three harmonics of every note. At a fixed 1 kHz it removed the note itself from C6 up.
    if (z.cut) z.cut = Math.max(1000, Math.round(3 * 440 * 2 ** ((z.root - 69) / 12)));
    // Dampers: a real one never works faster on one key than on its neighbours.
    if (z.rel && z.rel < meta.release) delete z.rel;
    const key = `${z.f} ${z.cut || ''}`;
    if (!heard.has(key)) {
      if (!buffers.has(z.f)) buffers.set(z.f, await ctx.decodeAudioData(await (await fetch(base + z.f)).arrayBuffer()));
      const buf = buffers.get(z.f);
      const ch = await asHeard(buf, z.cut);
      const peak = peakOf(ch);
      const on = reaches(ch, peak * 0.1), n = Math.round(HEARD * buf.sampleRate);
      let e = 0;
      for (const y of ch) for (let i = on; i < Math.min(y.length, on + n); i++) e += y[i] * y[i];
      heard.set(key, { lvl: db(e / n), start: reaches(ch, peak * 0.05) / buf.sampleRate });
    }
    const { start } = heard.get(key);
    if (start > 0.004) z.offset = +(start - 0.001).toFixed(4); else delete z.offset;
  }
  const level = (z) => heard.get(`${z.f} ${z.cut || ''}`).lvl;
  // The natural shape of the keyboard stays, as one smooth curve around middle C. Only single keys and
  // touch levels that stick out of it are moved. The filtered layer does not help to draw the curve.
  const shape = curve(map.zones.filter((z) => !z.cut).map((z) => [(z.root - 60) / 12, level(z)]));
  map.zones.forEach((z) => {
    // Every touch level gets the same loudness here: the sampler's touch curve alone makes soft notes softer.
    const target = shape((z.root - 60) / 12);
    z.amp = +(10 ** ((target - level(z)) / 20)).toFixed(3);
  });
  return map;
}
