// Checks that a beatboxed beat keeps its own swing (js/capture/swing.js).
// Run in the console on the app page:  (await import('/tools/swingtest.js')).run().then(console.table)
//   estimate: synthetic beatbox audio with known swing, through the real hit detector
//   inApp:    the same through the app itself (empty project needed): detect, idea, keep, build, undo
import { detectBeats } from '../js/capture/beats.js';
import { readSwing } from '../js/capture/swing.js';
import { addHit } from './beattest.js';

function rngf(s) { return () => { s = (s + 0x6d2b79f5) >>> 0; let t = s; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
const gauss = (R) => Math.sqrt(-2 * Math.log(1 - R())) * Math.cos(2 * Math.PI * R());

// Two bars with hats on a share of the 16ths between the 8ths. jitter and lag in seconds.
export function makeTake({ seed, bpm = 92, swing = 0.5, between = 0.8, jitter = 0.012, lag = 0, bars = 2 }) {
  const R = rngf(seed), sr = 48000, spb = 60 / bpm;
  const x = new Float32Array(Math.ceil(bars * 4 * spb * sr));
  const plan = [];
  for (let i = 0; i < bars * 16; i++) {
    const odd = i % 2 === 1, b = i % 16;
    const m = b === 0 || b === 10 ? 36 : b === 4 || b === 12 ? 38 : 42;
    if (odd && R() > between) continue;
    const t = (i * 0.25 + (odd ? (swing - 0.5) * 0.5 : 0)) * spb + lag + gauss(R) * jitter;
    if (t < 0) { plan.push({ i, m }); addHit(x, sr, 0, m, 0.5, R); continue; }
    addHit(x, sr, Math.round(t * sr), m, (m === 42 ? 0.25 : 0.5) + R() * 0.2, R);
    plan.push({ i, m });
  }
  for (let i = 0; i < x.length; i++) x[i] += (R() * 2 - 1) * 0.002;
  return { x, sr, bpm, plan, bars };
}

const toBeats = (k) => detectBeats(k.x, k.sr).map((h) => ({ t: h.t * k.bpm / 60, d: 0.25, m: h.m, v: h.v }));
// Share of the played 16th positions that the wand's snap (nearest 16th) would find again.
const placed = (notes, k) => { const got = new Set(notes.map((n) => Math.round(n.t * 4))); return k.plan.filter((p) => got.has(p.i)).length / k.plan.length; };

export function estimate(count = 20) {
  const rows = [];
  for (const bpm of [80, 92, 120, 140]) for (const swing of [0.5, 0.54, 0.58, 0.62, 0.66]) for (const lag of [0, 0.02]) {
    let err = 0, worst = 0, none = 0, before = 0, after = 0;
    for (let s = 1; s <= count; s++) {
      const k = makeTake({ seed: s * 131 + bpm, bpm, swing, lag });
      const hits = toBeats(k), f = readSwing(hits);
      before += placed(hits, k); after += placed(f ? f.notes : hits, k);
      if (!f) { none++; continue; }
      const ms = Math.abs(f.swing - swing) * 0.5 * 60000 / bpm;
      err += ms; worst = Math.max(worst, ms);
    }
    rows.push({ bpm, swing, lagMs: lag * 1000, meanErrMs: +(err / Math.max(1, count - none)).toFixed(1), worstMs: +worst.toFixed(1), noAnswer: none, placedBefore: +(before / count).toFixed(3), placedAfter: +(after / count).toFixed(3) });
  }
  return rows;
}

// How often loose but straight playing is wrongly called swung, and swung playing wrongly called straight.
export function mistakes(count = 60) {
  const swung = (swing, bpm) => { let n = 0; for (let s = 1; s <= count; s++) { const f = readSwing(toBeats(makeTake({ seed: s * 311 + bpm, bpm, swing }))); if (f && f.swing > 0.5) n++; } return `${n}/${count}`; };
  return [92, 140].map((bpm) => ({ bpm, straightCalledSwung: swung(0.5, bpm), swing58Found: swung(0.58, bpm), swing62Found: swung(0.62, bpm), swing66Found: swung(0.66, bpm) }));
}

// Takes that should get no answer: few hits between the 8ths, or not played to this tempo.
export function refusals(count = 100) {
  const tell = (opts, bpm) => { let n = 0; for (let s = 1; s <= count; s++) { const k = makeTake({ seed: s * 17, swing: 0.5, ...opts }); if (readSwing(toBeats(bpm ? { ...k, bpm } : k))) n++; } return `${n}/${count}`; };
  return { onlyEighths: tell({ between: 0 }), fewBetween: tell({ between: 0.1 }), wrongTempo100: tell({}, 100), wrongTempo83: tell({}, 83), veryLoose40ms: tell({ jitter: 0.04 }) };
}

const wait = (ms) => new Promise((r) => setTimeout(r, ms));
async function until(fn, ms = 8000) { const t = Date.now(); while (!fn()) { if (Date.now() - t > ms) throw new Error('timed out'); await wait(50); } }

export async function run() {
  const { state, rt, analyse, keepOption, buildFromPrompt, stemEvents, player } = window.humwave;
  const rows = [];
  const check = (name, ok, got) => rows.push({ name, ok: !!ok, got: typeof got === 'string' ? got : JSON.stringify(got) });
  if (state.stems.length) return [{ name: 'Start from File, New project', ok: false, got: `${state.stems.length} stems in the song` }];
  const old = { inst: state.instrumentId, genre: state.genreId };
  const record = async (opts, how = { bars: 2, aligned: true }) => {
    const id = rt.sourceId, round = rt.seed;
    // Tightly played, because these rows test the wiring; estimate() measures loose playing.
    const k = makeTake({ seed: 5, bpm: state.project.bpm, jitter: 0.004, ...opts });
    analyse(k.x, k.sr, { fromTake: true, ...how });
    await until(() => rt.sourceId > id && rt.seed !== round && rt.options.length);
    await wait(250);
  };
  // How late the 16ths between the 8ths really come out, as a swing value, with human feel off.
  const heard = (stem) => {
    const late = stemEvents({ ...stem, sound: { ...stem.sound, humanize: 0 } }, state.project, { song: false }).map((e) => ((e.t % 0.5) + 0.5) % 0.5 - 0.25).filter((d) => d > -0.05 && d < 0.12);
    return late.length ? +(0.5 + 2 * late.sort((a, b) => a - b)[late.length >> 1]).toFixed(3) : null;
  };
  const near = (a, b) => a != null && Math.abs(a - b) <= 0.025;
  const pick = (cat, pred) => { document.querySelector(`#categories [data-cat="${cat}"]`).click(); if (pred) pred(); };
  try {
    pick('drums'); state.genreId = 'trap';
    await record({ swing: 0.6 });
    check('Swung take is read', near(rt.source.swing, 0.6), rt.source.swing);
    check('The message says so', /swing \(\d+%\) is kept/.test(document.getElementById('detectedText').textContent), document.getElementById('detectedText').textContent);
    keepOption(0);
    check('Kept beat plays your swing in a straight style', near(heard(state.stems[0]), 0.6), heard(state.stems[0]));
    await record({ swing: 0.5 });
    check('Straight take is read as straight', rt.source.swing === 0.5, rt.source.swing);
    keepOption(0);
    check('A newer beat leads the whole song', state.stems.every((s) => s.swing === 0.5), state.stems.map((s) => s.swing));
    await record({ swing: 0.6 }, { aligned: false });
    check('A saved take used again keeps its swing', near(rt.source.swing, 0.6), rt.source.swing);
    await record({ swing: 0.6, between: 0 });
    check('Only 8ths: no swing claimed', rt.source.swing === undefined, String(rt.source.swing));
    await record({ swing: 0.6 }, { aligned: false, fromTake: false });
    check('Recording without the click: no swing claimed', rt.source.swing === undefined, String(rt.source.swing));
    await record({ swing: 0.6 });
    const swing = rt.source.swing;
    await buildFromPrompt('add a trap bass', {});
    check('Adding a part without drums follows the song', state.stems.every((s) => s.swing === 0.5), state.stems.map((s) => s.swing));
    await buildFromPrompt('full instrumental trap', {});
    check('A song built from your beat swings like it', state.stems.length > 3 && state.stems.every((s) => s.swing === swing), state.stems.map((s) => `${s.role} ${s.swing}`).join(', '));
    check('Every part comes out with that swing', state.stems.map(heard).filter((x) => x != null).every((x) => near(x, swing)), state.stems.map(heard));
  } catch (e) { check('Finished', false, e.message); }
  await wait(300); await player.stop();
  state.instrumentId = old.inst; state.genreId = old.genre;
  return rows;
}
