// Test bench for Grit (the drive stage in js/audio/fxchain.js).
// run():    the drive blends a clean and a driven copy of the sound. If one arrives later than the other,
//           some notes cancel and others jump out, so a tone gliding upwards changes in loudness.
// levels(): plays the same short phrase on real instruments at several Grit settings and returns the
//           loudness of each (K-weighted, dB), to check that Grit changes the tone and not the volume.
// Run in the browser console on the app page:  (await import('/tools/drivetest.js')).run().then(console.table)
import { FxChain } from '../js/audio/fxchain.js';
import { Voice } from '../js/audio/voice.js';
import { instrumentById } from '../js/data/instruments.js';

const SR = 44100;
const SECS = 3;

// The drive stage alone, playing a steady tone that glides from 200 to 3200 Hz in 3 seconds.
async function glide(grit, amp) {
  const T = window.Tone;
  let fx;
  const buf = await T.Offline(async (ctx) => {
    fx = new FxChain({ grit, space: 0 }, { amp });
    const drive = fx.nodes.drive;
    drive.output.disconnect();
    drive.output.connect(T.getDestination());
    const raw = ctx.rawContext;
    const tone = raw.createBuffer(1, SECS * SR, SR);
    const d = tone.getChannelData(0);
    for (let i = 0; i < d.length; i++) { const t = i / SR; d[i] = 0.05 * Math.sin(2 * Math.PI * (200 * t + 500 * t * t)); }
    const src = raw.createBufferSource();
    src.buffer = tone;
    T.connect(src, drive.input);
    src.start(0);
  }, SECS, 1, SR);
  try { fx.dispose(); } catch (e) { /* offline context already closed */ }
  return buf.getChannelData(0);
}

// Loudest minus quietest 20 ms of the glide, in dB (0 = every pitch comes out equally loud).
function ripple(x) {
  const w = Math.round(0.02 * SR);
  let lo = Infinity; let hi = -Infinity;
  for (let o = w * 2; o + w * 2 < x.length; o += w) {
    let e = 0;
    for (let i = o; i < o + w; i++) e += x[i] * x[i];
    const a = 10 * Math.log10(e / w + 1e-12);
    lo = Math.min(lo, a); hi = Math.max(hi, a);
  }
  if (hi < -60) throw new Error('drive test: no sound came through');
  return hi - lo;
}

export async function run() {
  const rows = [];
  for (const amp of [true, false]) {
    for (const grit of [0.05, 0.08, 0.15, 0.25, 0.4, 0.6, 0.8, 1]) {
      const r = ripple(await glide(grit, amp));
      rows.push({ sound: amp ? 'guitar amp' : 'other sounds', grit, rippleDb: +r.toFixed(2), ok: r < 1 });
    }
  }
  return rows;
}

// K-weighted loudness of a mono buffer (the filters of ITU-R BS.1770, rendered by the browser), ungated.
async function loudness(buf) {
  const c = new OfflineAudioContext(1, buf.length, SR);
  const s = c.createBufferSource(); s.buffer = buf;
  const shelf = new BiquadFilterNode(c, { type: 'highshelf', frequency: 1500, gain: 4 });
  const hp = new BiquadFilterNode(c, { type: 'highpass', frequency: 38, Q: -6 });
  s.connect(shelf).connect(hp).connect(c.destination); s.start();
  const d = (await c.startRendering()).getChannelData(0);
  let e = 0; for (const v of d) e += v * v;
  return 10 * Math.log10(e / d.length + 1e-12);
}

const PHRASES = {
  low: [36, 38, 41, 43, 40, 46],
  mid: [57, 60, 63, 66, 69, 73],
};

export async function levels(ids, grits = [0, 0.05, 0.1, 0.2, 0.35, 0.6, 1]) {
  const T = window.Tone;
  const rows = [];
  for (const id of ids) {
    const inst = instrumentById(id);
    const row = { id };
    for (const grit of grits) {
      let v;
      const buf = await T.Offline(async () => {
        v = new Voice(inst, { grit, space: 0, volume: 0.8 }, T.getDestination());
        await v.ready; await v.complete;
        const notes = inst.cat === 'bass' ? PHRASES.low : PHRASES.mid;
        notes.forEach((m, i) => v.play(m, 0.05 + i * 0.4, 0.38, 0.75, {}));
        // Last: a chord, where the notes' own overtones hide the cancelling best.
        if (inst.cat !== 'bass') [57, 60, 64].forEach((m) => v.play(m, 2.45, 0.9, 0.7, {}));
      }, 3.6, 1, SR);
      row[`g${grit}`] = +(await loudness(buf.get())).toFixed(2);
      try { v.dispose(); } catch (e) { /* offline context already closed */ }
    }
    rows.push(row);
  }
  return rows;
}
