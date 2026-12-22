// Test bench for the code-made sound effects (js/audio/sfx.js), about 25 seconds.
// For each effect: is it in the WAV export and does it play to its end, does Stop silence it, and does it
// free its audio nodes when it is over?
// Run in the browser console on the app page (click the page once first so audio may start):
//   (await import('/tools/sfxtest.js')).run().then(console.table)
import { Voice } from '../js/audio/voice.js';
import { instrumentById } from '../js/data/instruments.js';
import { renderStems as appRender } from '../js/export/render.js';

const NOTE = 1.3; // seconds
const AT = 0.5; // where in the export it starts, in seconds
// When each effect should last be heard, in seconds after it starts (null: it fades out, so only "is it there").
const LAST = { riser: 1.3, downlifter: null, impact: null, subdrop: null, sweep: null, laser: null, glitch: 1.2, vinyl: 1, scratch: 1.2, airhorn: 0.8 };
const SHORT = { laser: 0.25, airhorn: 0.25 }; // over quickly by design, so Stop is pressed early
const sound = { volume: 0.8, humanize: 0 };
const sleep = (ms) => new Promise((r) => { setTimeout(r, ms); });

async function exported(type, render) {
  const stem = { instrumentId: `sfx_${type}`, genreId: 'trap', seed: 1, sound, sections: [true], phrase: { bars: 1, notes: [{ t: AT * 2, d: NOTE * 2, m: 60, v: 0.9 }] } };
  const buf = await render({ bpm: 120, sectionBars: 1, sections: [0], genreId: 'trap' }, [stem], { song: false, tail: 1 });
  let peak = 0;
  let last = 0;
  for (let c = 0; c < buf.numberOfChannels; c++) {
    buf.getChannelData(c).forEach((x) => { const a = Math.abs(x); if (a > peak) peak = a; });
  }
  // The last moment above a tenth of the peak: further down it is only reverb.
  for (let c = 0; c < buf.numberOfChannels; c++) {
    const d = buf.getChannelData(c);
    for (let i = d.length - 1; i > last; i--) if (Math.abs(d[i]) > peak * 0.1) last = i;
  }
  return { peak, last: last / buf.sampleRate - AT };
}

// Counts the Tone nodes each effect makes and frees. Returns { during(counter, fn), restore() }.
function nodeCounter() {
  const N = window.Tone.ToneAudioNode.prototype;
  const { connect, dispose } = N;
  const owner = new Map();
  let current = null;
  N.connect = function c(...args) {
    // Tone frees its own noise players (already stopped) when the browser is next idle, so they don't count.
    if (current && !owner.has(this) && this.name !== 'ToneBufferSource') { owner.set(this, current); current.made++; }
    return connect.apply(this, args);
  };
  N.dispose = function d() {
    const o = owner.get(this);
    if (o) { o.freed++; owner.delete(this); }
    return dispose.call(this);
  };
  return {
    during(counter, fn) { current = counter; try { fn(); } finally { current = null; } },
    restore() { N.connect = connect; N.dispose = dispose; },
  };
}

// Plays one effect live but unheard, presses Stop after `stopAfter` seconds and listens on.
async function live(type, stopAfter, nodes) {
  const T = window.Tone;
  const ctx = T.getContext();
  const meter = ctx.createAnalyser();
  meter.fftSize = 2048;
  const d = new Float32Array(2048);
  const listen = async (sec) => {
    let peak = 0;
    const until = ctx.currentTime + sec; // the audio clock, which can fall behind on a busy computer
    do { await sleep(20); meter.getFloatTimeDomainData(d); d.forEach((x) => { peak = Math.max(peak, Math.abs(x)); }); } while (ctx.currentTime < until);
    return peak;
  };
  const gain = new T.Gain(1); // goes nowhere
  const voice = new Voice(instrumentById(`sfx_${type}`), sound, gain);
  await voice.ready;
  voice.src.node.connect(meter); // before the effects chain, so a reverb tail doesn't count as "still playing"
  const count = { made: 0, freed: 0 };
  nodes.during(count, () => voice.play(60, T.now() + 0.02, NOTE, 0.9));
  const before = await listen(stopAfter);
  const freedAlone = count.freed;
  voice.releaseAll();
  await listen(0.1);
  const after = await listen(0.1);
  voice.dispose(); gain.dispose(); meter.disconnect();
  return { before, after, made: count.made, freed: freedAlone };
}

export async function run({ render = appRender } = {}) {
  await window.Tone.start();
  const types = Object.keys(LAST);
  const nodes = nodeCounter();
  let stopped;
  let finished;
  try {
    // One at a time: starting ten at once can hold up the page for longer than a laser lasts.
    stopped = [];
    for (const t of types) stopped.push(await live(t, SHORT[t] || 0.7, nodes));
    finished = await Promise.all(types.map((t) => live(t, 3, nodes))); // left to end on their own
  } finally { nodes.restore(); }
  const rows = [];
  for (let i = 0; i < types.length; i++) {
    const type = types[i];
    const e = await exported(type, render);
    const s = stopped[i];
    const f = finished[i];
    const inExport = e.peak > 0.02 && (LAST[type] == null || e.last >= LAST[type] - 0.03);
    const stops = s.before > 0.0005 && s.after < 0.0005;
    const frees = f.made > 0 && f.freed === f.made;
    rows.push({ type, exportPeak: +e.peak.toFixed(3), exportEnd: +e.last.toFixed(2), playing: +s.before.toFixed(3), afterStop: +s.after.toFixed(4), nodes: f.made, freed: f.freed, inExport, stops, frees, ok: inExport && stops && frees });
  }
  return rows;
}
