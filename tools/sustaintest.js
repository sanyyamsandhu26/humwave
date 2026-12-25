// Test bench for long notes on soundfont instruments (sax, organ, choir...). For every instrument that
// can hold a note it renders 8 s notes at three pitches and checks that:
//   lasts   the note is still sounding, at its own level, right up to its end
//   smooth  no click: the biggest jump between samples while repeating is no worse than in the recording
//   steady  no hole: the quietest moment while repeating is not far below the recording's own
//   ends    it is silent soon after the end
//   blank   none of its recordings is silent
// Then two checks on one plucked and one held instrument: a short note sounds the same as Tone.Sampler
// plays it, and releaseAll() (the Stop button) silences a held note.
// Needs the internet the first time (the recordings are fetched). From the app page's console:
//   (await import('/tools/sustaintest.js')).run().then(console.table)
import { CATEGORIES, instrumentsInCategory, instrumentById } from '../js/data/instruments.js';
import { loadSoundfont } from '../js/audio/soundfont.js';
import { Voice } from '../js/audio/voice.js';
import { DEFAULT_SOUND } from '../js/audio/fxchain.js';

const HOLDERS = /organ|accordion|harmonica|bagpipe|shanai|fiddle|sax|pan_flute|shakuhachi|ocarina|synth_brass|pad_|choir|voice_oohs|seashore|helicopter|applause/;
const SR = 44100;
const db = (x) => 20 * Math.log10(x + 1e-9);

function level(x, t0, t1) {
  let a = 0;
  const i0 = Math.round(t0 * SR), i1 = Math.min(x.length, Math.round(t1 * SR));
  for (let i = i0; i < i1; i++) a += x[i] * x[i];
  return db(Math.sqrt(a / Math.max(1, i1 - i0)));
}
function jump(x, t0, t1) { // biggest second difference: a click stands out, a steady tone does not
  let m = 0;
  for (let i = Math.round(t0 * SR) + 2; i < Math.round(t1 * SR); i++) m = Math.max(m, Math.abs(x[i] - 2 * x[i - 1] + x[i - 2]));
  return m;
}
function lows(x, t0, t1) {
  const v = [];
  for (let t = t0; t + 0.1 <= t1; t += 0.05) v.push(level(x, t, t + 0.1));
  return Math.min(...v);
}

// Renders what `play` starts, in mono.
async function render(play, seconds) {
  const b = await window.Tone.Offline(async () => { await play(window.Tone.getDestination()); }, seconds, 1, SR);
  return b.get().getChannelData(0);
}
// The voice's own source, without the effects chain (its compressor and reverb would blur the numbers).
async function source(inst, out) {
  const v = new Voice(inst, { ...DEFAULT_SOUND }, out);
  await v.ready;
  v.fx.input.disconnect();
  v.fx.input.connect(out);
  return v;
}

async function checkHeld(inst) {
  const recordings = await loadSoundfont(inst.src, inst.range);
  const [lo, hi] = inst.range;
  const pitches = [lo + 3, Math.round((lo + hi) / 2), hi - 3];
  const bad = [];
  Object.entries(recordings).forEach(([k, b]) => { if (!b.getChannelData(0).some((v) => Math.abs(v) > 1e-4)) bad.push(`${k}: blank recording`); });
  let worst = 0;
  for (const m of pitches) {
    const x = await render(async (out) => { (await source(inst, out)).play(m, 0.1, 8, 0.8); }, 11);
    const own = [1, 2.2]; // still the plain recording at every pitch
    const drop = level(x, 7, 8) - level(x, ...own);
    if (Math.abs(drop) > Math.abs(worst)) worst = drop;
    if (drop < -9 || drop > 9) bad.push(`${m}: ${drop.toFixed(0)} dB at the end`);
    const j = jump(x, 2.3, 8) / jump(x, 0.3, 2.3);
    if (j > 1.5) bad.push(`${m}: click x${j.toFixed(1)}`);
    const hole = lows(x, 2.3, 8) - lows(x, 0.6, 2.3);
    if (hole < -6) bad.push(`${m}: hole ${hole.toFixed(0)} dB`);
    if (level(x, 10.6, 11) > -60) bad.push(`${m}: rings on`);
  }
  return { check: inst.name, ok: !bad.length, detail: bad.join('; ') || `level after 7 s: ${worst.toFixed(1)} dB` };
}

async function checkSame(id) {
  const inst = instrumentById(id);
  const urls = await loadSoundfont(inst.src, inst.range);
  const notes = [[60, 0.05, 0.4, 0.9], [64, 0.5, 1.2, 0.5], [67, 0.5, 2, 0.7]];
  const a = await render(async (out) => { const v = await source(inst, out); notes.forEach((n) => v.play(...n)); }, 4);
  const b = await render(async (out) => {
    const s = new window.Tone.Sampler({ urls, release: inst.release ?? 0.6, attack: 0.002 }).connect(out);
    await window.Tone.loaded();
    notes.forEach(([m, t, d, v]) => s.triggerAttackRelease(window.Tone.Frequency(m, 'midi').toFrequency(), d, t, v));
  }, 4);
  const diff = level(a.map((v, i) => v - b[i]), 0, 4) - level(b, 0, 4);
  return { check: `short notes unchanged: ${inst.name}`, ok: diff < -60, detail: `difference ${diff.toFixed(0)} dB` };
}

// Live, because Stop is a live action. The meter reads the voice before the speakers, which stay silent.
async function checkStop(id) {
  const T = window.Tone;
  const inst = instrumentById(id);
  const meter = new T.Analyser('waveform', 2048);
  const v = await source(inst, meter);
  const now = () => { const w = meter.getValue(); return db(Math.sqrt(w.reduce((s, x) => s + x * x, 0) / w.length)); };
  const wait = (s) => new Promise((r) => { const end = T.getContext().currentTime + s; const t = setInterval(() => { if (T.getContext().currentTime >= end) { clearInterval(t); r(); } }, 20); });
  v.play(60, T.getContext().currentTime + 0.05, 2.9, 0.8);
  await wait(0.8);
  const before = now();
  v.releaseAll();
  await wait(0.7);
  const after = now();
  v.dispose(); meter.dispose();
  return { check: `Stop silences a held note: ${inst.name}`, ok: before > -50 && after < before - 40, detail: `${before.toFixed(0)} dB, then ${after.toFixed(0)} dB` };
}

export async function run() {
  const held = CATEGORIES.flatMap((c) => instrumentsInCategory(c.id)).filter((i) => i.src.type === 'sf' && HOLDERS.test(i.src.name));
  const rows = [];
  for (const i of held) rows.push(await checkHeld(i));
  for (const id of ['marimba', 'sax_alto']) rows.push(await checkSame(id));
  if (window.Tone.getContext().state === 'running') rows.push(await checkStop('sax_alto'));
  else rows.push({ check: 'Stop silences a held note', ok: false, detail: 'click the page once first, so sound can start' });
  return rows;
}
