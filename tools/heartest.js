// Test bench for hearing recordings back ("Hear my recording" and Listen in the Versions window).
// Presses the app's real buttons with a made-up hum and counts the copies of it that are sounding.
// Leaves your song as it was. Run in the browser console on the app page, after clicking the page once:
//   (await import('/tools/heartest.js')).run().then(console.table)
import { player } from '../js/audio/player.js';
import { saveTake, listTakes, deleteTake } from '../js/history.js';

const $ = (id) => document.getElementById(id);
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
async function until(ok, ms = 20000) {
  const end = performance.now() + ms;
  while (!ok()) { if (performance.now() > end) return false; await wait(20); }
  return true;
}

// Four hummed notes, 6 s. The odd length tells it apart from every other sound in the app.
function hum(sr, extra = 0) {
  const x = new Float32Array(6 * sr + 1237 + extra);
  let ph = 0;
  for (let i = 0; i < x.length; i++) {
    const t = i / sr, n = Math.min(3, Math.floor(t / 1.5)), u = t - n * 1.5;
    ph += (2 * Math.PI * 220 * 2 ** ([0, 3, 5, 7][n] / 12)) / sr;
    x[i] = 0.3 * Math.min(1, u / 0.03, Math.max(0, (1.4 - u) / 0.05)) * (Math.sin(ph) + 0.4 * Math.sin(2 * ph));
  }
  return x;
}

export async function run() {
  const app = window.humwave, { rt } = app;
  if (rt.rec !== 'idle' || rt.source) throw new Error('Clear the recording in step 3 first.');
  await window.Tone.start();
  const sr = 44100, x = hum(sr), y = hum(sr, 500);
  const ours = new Set([x.length, y.length]);
  // Count our recordings while they sound, played by Web Audio (this app) or an <audio> element (older versions).
  const live = new Set();
  const starts = AudioBufferSourceNode.prototype.start, stops = AudioBufferSourceNode.prototype.stop, plays = HTMLMediaElement.prototype.play;
  AudioBufferSourceNode.prototype.start = function (...a) {
    if (this.buffer && ours.has(this.buffer.length)) { live.add(this); this.addEventListener('ended', () => live.delete(this)); }
    return starts.apply(this, a);
  };
  HTMLMediaElement.prototype.play = function (...a) {
    live.add(this);
    ['ended', 'pause'].forEach((e) => this.addEventListener(e, () => live.delete(this)));
    return plays.apply(this, a);
  };
  const rows = [];
  const check = (what, ok) => rows.push({ what, ok: !!ok });
  const hear = $('hearRec');
  const quiet = async () => { await wait(150); return live.size === 0; };
  const known = new Set((await listTakes()).map((t) => t.id));
  const before = JSON.stringify(app.state);
  let ids = [];
  try {
    app.analyse(x, sr, { aligned: false, fromTake: true });
    await until(() => rt.source && rt.rec === 'idle' && rt.options.length);
    const idle = hear.textContent;
    const press = async () => { hear.click(); await wait(300); };

    await press();
    check('Hear my recording plays it', live.size === 1);
    check('its button says Stop', /Stop/.test(hear.textContent));
    await press();
    check('a second press stops it', live.size === 0);
    check('its button says Hear again', hear.textContent === idle);
    if (live.size) { live.forEach((n) => stops.call(n)); await wait(100); }

    await press();
    document.querySelector('#options .opt .btn').click();
    await until(() => player.mode === 'preview');
    check('starting an idea stops the recording', await quiet());
    live.forEach((n) => stops.call(n));
    await press();
    check('hearing the recording stops the idea', player.mode === 'stopped' && live.size === 1);
    live.forEach((n) => stops.call(n));
    await wait(150);
    check('the button resets when the recording ends', hear.textContent === idle);

    ids = [await saveTake(x, sr, { kind: 'melody', note: 'test' }), await saveTake(y, sr, { kind: 'melody', note: 'test' })];
    $('versionsBtn').click();
    await until(() => document.querySelectorAll('#takeList .ver').length >= 2);
    const listen = [...document.querySelectorAll('#takeList .ver')].slice(0, 2).map((r) => r.querySelector('.tog'));
    const go = async (b) => { b.click(); await wait(300); };
    await go(listen[0]);
    check('Listen plays a take', live.size === 1 && listen[0].textContent === '■');
    await go(listen[1]);
    check('another take replaces it', live.size === 1 && listen[0].textContent === '▶' && listen[1].textContent === '■');
    await go(listen[1]);
    check('a second press stops the take', live.size === 0);
    await go(listen[0]);
    $('versionsClose').click();
    check('closing the window stops the take', await quiet());

    await press();
    $('clearRec').click();
    check('clearing the recording stops it', await quiet());
  } finally {
    AudioBufferSourceNode.prototype.start = starts;
    HTMLMediaElement.prototype.play = plays;
    live.forEach((n) => { try { n instanceof HTMLMediaElement ? n.pause() : stops.call(n); } catch (e) { /* over */ } });
    await player.stop();
    $('versionsDialog').hidden = true;
    if (rt.source) $('clearRec').click();
    for (const id of ids) if (!known.has(id)) await deleteTake(id);
    // Without stems, a hum sets the song's key: put it back.
    Object.assign(app.state.project, JSON.parse(before).project);
  }
  return rows;
}
