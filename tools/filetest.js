// Test bench for damaged songs (js/project.js): project files and saved songs with missing or wrong parts.
// Each case opens the real app in a hidden frame, hands it the song, then starts the app again, because a bad
// song used to be saved first and then stop Humwave from opening at all.
// Run in the browser console on the app page (localhost only, it swaps the saved song while it runs):
//   (await import('/tools/filetest.js')).run().then(console.table)
// About half a minute. The saved song is put back at the end; versions made by the test are deleted.
import { listVersions, deleteVersion, describeChange } from '../js/history.js';
import { composeFromPrompt, PROMPT_EXAMPLES } from '../js/compose.js';

const STORE = 'humwave.v1';
const wait = (ms) => new Promise((r) => setTimeout(r, ms));

const note = (t, m) => ({ t, d: 0.5, m, v: 0.8 });
const stem = (id, over = {}) => ({
  id, name: 'Sub bass', title: `Part ${id}`, instrumentId: 'bass_sub', genreId: 'trap', role: 'bass',
  phrase: { bars: 1, notes: [note(0, 40), note(1, 43), note(2, 45)] },
  sound: { grit: 0, wah: 0, chorus: 0, phaser: 0, lofi: 0, bright: 0.6, energy: 0.5, delay: 0, space: 0.3, humanize: 0.3, volume: 0.8 },
  sections: [true, true, true, true], muted: false, solo: false, seed: 5, color: '#5ef2ff', fromOption: null, ...over,
});
const project = (over = {}) => ({ name: 'Test song', bpm: 120, key: 4, scale: 'minor', genreId: 'trap', sections: ['Intro', 'Verse', 'Hook', 'Outro'], sectionBars: 4, progression: [1, 6], ...over });
const song = (stems, p) => ({ app: 'humwave', version: 1, project: project(p), stems });
const without = (o, k) => { const c = { ...o }; delete c[k]; return c; };
const OLD = song([stem('old')], { name: 'My old song' });

// file: what is opened. stems: how many must be there afterwards ('old' = the song that was open must survive).
const FILES = [
  ['good file', song([stem('a'), stem('b')]), 2],
  ['not JSON', '{"project": {"name": "cut off he', 'old'],
  ['JSON, but not a song', { hello: 1 }, 'old'],
  ['stems is not a list', { project: project(), stems: { a: 1 } }, 'old'],
  ['only stem has no notes', song([without(stem('a'), 'phrase')]), 'old'],
  ['one of two stems has no notes', song([without(stem('a'), 'phrase'), stem('b')]), 1],
  ['an empty stem in the list', song([null, stem('b')]), 1],
  ['stem without sound', song([without(stem('a'), 'sound')]), 1],
  ['stem without sections', song([without(stem('a'), 'sections')]), 1],
  ['notes with missing numbers', song([stem('a', { phrase: { bars: 1, notes: [note(0, 40), { t: null, m: 'x' }, null] } })]), 1],
  ['two stems with the same id', song([stem('a'), stem('a')]), 2],
  ['project without sections', song([stem('a')], { sections: null }), 1],
  ['tempo 0, unknown scale and key', song([stem('a')], { bpm: 0, scale: 'nope', key: 99 }), 1],
];
// Saved songs found at start. stems: how many must be there; the app must open in every case.
const SAVED = [
  ['saved: stem has no notes', { ...song([without(stem('a'), 'phrase'), stem('b')]) }, 1],
  ['saved: unknown instrument group', { ...song([stem('a')]), category: 'gone' }, 1],
  ['saved: sound settings are null', { ...song([stem('a')]), overrides: null, describe: null }, 1],
  ['saved: cut-off text', '{"project": {"name": "cut off he', 0],
];

async function openApp() {
  const f = document.createElement('iframe');
  f.dataset.filetest = '';
  f.style.cssText = 'position:fixed;left:-2000px;width:1200px;height:800px';
  const loaded = new Promise((r) => { f.onload = r; });
  f.src = '/index.html';
  document.body.append(f);
  await loaded;
  await wait(150);
  return f;
}
// What a person would find: is the app running, what is in the song, and are all values usable?
function look(f) {
  const h = f.contentWindow.humwave;
  if (!h) return { running: false, stems: -1, problems: 'app did not start' };
  const { project: p, stems } = h.state;
  const problems = [];
  const rows = f.contentDocument.querySelectorAll('#stems .stem').length;
  if (rows !== stems.length) problems.push(`${rows} rows for ${stems.length} stems`);
  if (!(p.bpm >= 50 && p.bpm <= 220)) problems.push(`bpm ${p.bpm}`);
  if (!f.contentDocument.getElementById('key').value || !f.contentDocument.getElementById('scale').value) problems.push('no key or scale');
  if (new Set(stems.map((s) => s && s.id)).size !== stems.length) problems.push('repeated stem id');
  try {
    stems.forEach((s) => {
      const ev = h.stemEvents(s, p, { song: true });
      if (!ev.length) problems.push('silent stem');
      if (ev.some((e) => ![e.t, e.d, e.m, e.v].every(Number.isFinite))) problems.push('notes that are not numbers');
    });
  } catch (e) { problems.push(e.message); }
  return { running: true, name: p.name, stems: stems.length, problems: problems.join('; ') };
}
function judge(r, want, wantName) {
  return r.running && !r.problems && r.stems === want && (!wantName || r.name === wantName);
}

// Songs Humwave makes itself must come through the check untouched, or opening one would count as a change.
async function goodSongs() {
  const { cleanSong } = await import('../js/project.js');
  let changed = 0;
  PROMPT_EXAMPLES.forEach((text, i) => {
    const res = composeFromPrompt(text, { project: project(), stems: [], source: null, sourceKind: null, fallbackGenreId: 'trap', seed: 100 + i });
    const s = { project: { ...project(), ...res.project }, stems: res.stems.map((x, k) => ({ ...x, id: `s${k}`, muted: false, solo: false, fromOption: null, color: '#5ef2ff' })) };
    const text0 = JSON.stringify(s);
    const c = cleanSong(JSON.parse(text0), project());
    if (!c || c.dropped || JSON.stringify({ project: c.project, stems: c.stems }) !== text0) changed++;
  });
  return { case: 'songs built by Humwave stay the same', ok: !changed, stems: PROMPT_EXAMPLES.length, problems: changed ? `${changed} changed` : '' };
}
// Undo messages: a muted stem in a song with chords must not be called a chord change.
function undoLabel() {
  const a = song([stem('a')]);
  const b = song([stem('a', { muted: true })]);
  const label = describeChange(a, b);
  return { case: 'undo message names the real change', ok: label === 'Sub bass: mute', problems: '', message: label };
}

export async function run() {
  if (!['localhost', '127.0.0.1'].includes(location.hostname)) throw new Error('Run this on localhost only.');
  const mine = Object.entries({ ...localStorage });
  const before = new Set((await listVersions()).map((v) => v.id));
  const rows = [undoLabel()];
  try { rows.push(await goodSongs()); } catch (e) { rows.push({ case: 'songs built by Humwave stay the same', ok: false, problems: e.message }); }
  try {
    for (const [name, file, want] of FILES) {
      localStorage.setItem(STORE, JSON.stringify(OLD));
      let f = await openApp();
      const text = typeof file === 'string' ? file : JSON.stringify(file);
      const dt = new DataTransfer();
      dt.items.add(new File([text], 'song.humwave.json', { type: 'application/json' }));
      const input = f.contentDocument.getElementById('openFile');
      input.files = dt.files;
      input.dispatchEvent(new Event('change'));
      await wait(700);
      const count = want === 'old' ? 1 : want;
      const title = want === 'old' ? OLD.project.name : 'Test song';
      const now = look(f);
      const message = f.contentDocument.getElementById('toast').textContent;
      f.remove(); // leaving the page saves the song, as closing the tab does
      f = await openApp();
      const again = look(f);
      f.remove();
      rows.push({ case: name, ok: judge(now, count, title) && judge(again, count, title), stems: now.stems, afterRestart: again.running ? again.stems : 'APP DEAD', problems: now.problems || again.problems, message });
    }
    for (const [name, saved, want] of SAVED) {
      localStorage.setItem(STORE, typeof saved === 'string' ? saved : JSON.stringify(saved));
      const f = await openApp();
      const r = look(f);
      const message = r.running ? f.contentDocument.getElementById('toast').textContent : '';
      // A damaged copy is kept aside before the next save writes over it.
      const kept = typeof saved !== 'string' || localStorage.getItem(`${STORE}.damaged`) === saved;
      if (!kept) r.problems = 'damaged copy was not kept';
      f.remove();
      rows.push({ case: name, ok: judge(r, want), stems: r.stems, afterRestart: r.running ? r.stems : 'APP DEAD', problems: r.problems, message });
    }
  } finally {
    // A frame left open would save its test song over yours when the page closes.
    document.querySelectorAll('iframe[data-filetest]').forEach((f) => f.remove());
    localStorage.clear();
    mine.forEach(([k, v]) => localStorage.setItem(k, v));
    for (const v of await listVersions()) if (!before.has(v.id)) await deleteVersion(v.id);
  }
  return rows;
}
