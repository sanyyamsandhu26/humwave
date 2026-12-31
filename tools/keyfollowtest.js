// Test bench: do the wand's ideas and your hum follow the song's key and scale, and come back on Undo?
// Uses the app's real menus and buttons. Start with an empty song and no recording:
//   (await import('/tools/keyfollowtest.js')).run().then(console.table)
import { inScale, mod } from '../js/theory.js';
import { progNames } from '../js/wand.js';

const $ = (id) => document.getElementById(id);
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
async function until(ok, ms = 15000) {
  const end = performance.now() + ms;
  while (!ok()) { if (performance.now() > end) return false; await wait(20); }
  return true;
}
const set = (id, v) => { $(id).value = String(v); $(id).dispatchEvent(new Event('change')); };

export async function run() {
  const app = window.humwave, { state, rt, player } = app;
  if (state.stems.length || rt.source) throw new Error('Use File → New project first, so no song of yours is changed.');
  const rows = [];
  const check = (what, ok, note = '') => rows.push({ what, ok: !!ok, note });
  const pitches = () => JSON.stringify(rt.options.map((o) => o.phrase.notes.map((n) => n.m)));
  const words = () => JSON.stringify(rt.options.map((o) => [o.title, o.desc, o.progression]));
  const outside = () => {
    const all = rt.options.flatMap((o) => o.phrase.notes);
    return all.filter((n) => !inScale(n.m, state.project.key, state.project.scale)).length / all.length;
  };
  const pick = async (cat) => {
    document.querySelector(`#categories [data-cat="${cat}"]`).click();
    await wait(50);
    rt.options = [];
    $('wandBtn').click();
    await until(() => rt.options.length);
  };
  const start = { key: state.project.key, scale: state.project.scale };
  set('scale', 'minor');
  set('key', 4);

  for (const cat of ['bass', 'keys', 'guitar']) {
    await pick(cat);
    const p0 = pitches(), w0 = words(), out0 = outside(), first = rt.options.map((o) => o.phrase.notes.map((n) => n.m));
    set('key', 7);
    check(`${cat}: ideas move from E to G`, rt.options.every((o, k) => o.phrase.notes.every((n, j) => n.m === first[k][j] + 3)));
    check(`${cat}: chord names on the cards move too`, w0 === '[]' || !rt.options.some((o) => o.progression) || words() !== w0);
    set('key', 10); set('key', 4);
    check(`${cat}: E → G → A# → E gives the first notes and words`, pitches() === p0 && words() === w0);
    set('scale', 'major');
    check(`${cat}: every note fits E major`, outside() === 0, `${Math.round(out0 * 100)}% were outside in E minor`);
    check(`${cat}: chord names on the cards are the new scale's`, rt.options.every((o) => !o.progression || `${o.title} ${o.desc}`.includes(progNames(state.project, o.progression))));
    set('scale', 'minor');
    check(`${cat}: back to minor gives the first notes and words`, pitches() === p0 && words() === w0);
  }

  // Keep an idea, change key, keep it from the cards again: both must agree.
  document.querySelector('.opt .btn-keep').click();
  await wait(400);
  const p0 = pitches();
  const stem0 = JSON.stringify(state.stems[0].phrase.notes.map((n) => n.m));
  set('key', 9);
  await wait(400);
  check('kept stem and its card have the same notes after a key change', JSON.stringify(state.stems[0].phrase.notes.map((n) => n.m)) === JSON.stringify(rt.options[0].phrase.notes.map((n) => n.m)));
  $('undoBtn').click();
  await wait(100);
  check('Undo: stem and ideas back in E', pitches() === p0 && JSON.stringify(state.stems[0].phrase.notes.map((n) => n.m)) === stem0 && state.project.key === 4);
  $('redoBtn').click();
  await wait(100);
  check('Redo: ideas in A again', state.project.key === 9 && pitches() !== p0);
  $('undoBtn').click();
  await wait(100);
  set('key', 10); set('key', 4);
  check('stem: E → A# → E ends in the same octave', JSON.stringify(state.stems[0].phrase.notes.map((n) => n.m)) === stem0);
  await wait(400);

  // A made-up hum: E G A B.
  const sr = 44100, x = new Float32Array(4 * sr);
  let ph = 0;
  for (let i = 0; i < x.length; i++) {
    const t = i / sr, n = Math.min(3, Math.floor(t)), u = t - n;
    ph += (2 * Math.PI * 164.81 * 2 ** ([0, 3, 5, 7][n] / 12)) / sr;
    x[i] = 0.3 * Math.min(1, u / 0.03, Math.max(0, (0.9 - u) / 0.05)) * (Math.sin(ph) + 0.4 * Math.sin(2 * ph));
  }
  rt.options = [];
  app.analyse(x, sr, { aligned: false, fromTake: true });
  await until(() => rt.source && rt.rec === 'idle' && rt.options.length);
  const hum = () => rt.source.notes.map((n) => Math.round(n.m)).join(' ');
  const h0 = hum(), k0 = state.project.key;
  set('key', mod(k0 + 2, 12));
  await wait(400);
  const up = hum();
  $('undoBtn').click();
  await wait(100);
  check('the hum moves with the key', up !== h0, `${h0} → ${up}`);
  check('Undo puts the hum back', hum() === h0, hum());

  // A playing idea starts again in the new key.
  document.querySelector('.opt .row .btn').click();
  await until(() => player.mode === 'preview');
  const part = player.parts[player.parts.length - 1];
  set('key', mod(k0 + 5, 12));
  check('a playing idea restarts in the new key', await until(() => player.mode === 'preview' && player.parts.length && player.parts[player.parts.length - 1] !== part, 6000) && rt.playingOpt === 0);
  await player.stop();
  set('key', start.key); set('scale', start.scale);
  return rows;
}
