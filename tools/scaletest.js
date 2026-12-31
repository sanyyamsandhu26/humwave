// Test bench: do stems survive trying out scales, and do chords stay chords?
//   (await import('/tools/scaletest.js')).songs()  → composed songs moved through every scale, old way against new
//   (await import('/tools/scaletest.js')).run()    → the app's own menus. Start with an empty song.
import { composeFromPrompt } from '../js/compose.js';
import { GENRES } from '../js/data/genres.js';
import { SCALES, HARMONY_FOR_SCALE, chordQuality, inScale, mod, snapToScale } from '../js/theory.js';
import { rescaleStem } from '../js/scalemove.js';

const $ = (id) => document.getElementById(id);
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const copy = (x) => JSON.parse(JSON.stringify(x));
const pitches = (stems) => JSON.stringify(stems.map((s) => s.phrase.notes.map((n) => n.m)));
const pitched = (s) => !['drums', 'sfx'].includes(s.role);
const oldWay = (s, key, from, to) => { if (pitched(s)) s.phrase.notes.forEach((n) => { n.m = snapToScale(n.m, key, to); }); };

// How many of a chord stem's three-note chords there are, and how many are major or minor.
function triads(stem) {
  const at = new Map();
  stem.phrase.notes.forEach((n) => at.set(n.t, (at.get(n.t) || new Set()).add(mod(n.m, 12))));
  let all = 0, good = 0;
  at.forEach((set) => {
    const pcs = [...set];
    if (pcs.length < 2) return;
    all++;
    if (pcs.length === 3 && pcs.some((root) => {
      const up = pcs.map((p) => mod(p - root, 12)).sort((a, b) => a - b);
      return up[2] === 7 && ['', 'm'].includes(chordQuality(up)) && [3, 4].includes(up[1]);
    })) good++;
  });
  return [all, good];
}

export function songs() {
  const count = () => ({ moves: 0, 'stems changed after there and back': 0, stems: 0, triads: 0, 'still major or minor': 0, notes: 0, 'outside the scale': 0 });
  const table = { old: count(), new: count() };
  GENRES.forEach((g, i) => {
    const project = { ...copy(window.humwave.state.project), genreId: g.id, scale: g.scale, progression: null };
    const made = composeFromPrompt('full song', { project, stems: [], source: null, fallbackGenreId: g.id, seed: 100 + i });
    const { key, scale } = made.project;
    const stems = made.stems.filter(pitched);
    Object.keys(SCALES).filter((to) => to !== scale).forEach((to) => {
      [['old', oldWay], ['new', rescaleStem]].forEach(([name, move]) => {
        const t = table[name];
        t.moves++;
        stems.forEach((s) => {
          const c = copy(s), before = triads(c);
          move(c, key, scale, to);
          const sc = ['chords', 'bass'].includes(c.role) ? HARMONY_FOR_SCALE[to] : to;
          t.notes += c.phrase.notes.length;
          t['outside the scale'] += c.phrase.notes.filter((n) => !inScale(n.m, key, sc)).length;
          if (c.role === 'chords' && before[0] && before[0] === before[1]) {
            t.triads += before[0];
            t['still major or minor'] += triads(c)[1];
          }
          move(c, key, to, scale);
          t.stems++;
          if (pitches([c]) !== pitches([s])) t['stems changed after there and back']++;
        });
      });
    });
  });
  return table;
}

export async function run() {
  const { state, buildFromPrompt, player } = window.humwave;
  if (state.stems.length) throw new Error('Use File → New project first, so no song of yours is changed.');
  const rows = [];
  const check = (what, ok, note = '') => rows.push({ what, ok: !!ok, note });
  const set = async (id, v) => { $(id).value = String(v); $(id).dispatchEvent(new Event('change')); await wait(400); };
  await buildFromPrompt('a full trap song in E minor at 140 bpm');
  await player.stop();
  await wait(500);
  const first = pitches(state.stems), song0 = JSON.stringify(state.stems), prog0 = JSON.stringify(state.project.progression);
  check('a song was built', state.stems.some((s) => s.role === 'chords') && state.project.scale === 'minor', state.stems.map((s) => s.role).join(' '));

  for (const s of Object.keys(SCALES)) await set('scale', s);
  check('the last of ten scales changed the notes', pitches(state.stems) !== first);
  await set('scale', 'minor');
  check('back in minor: the whole song is as it was', JSON.stringify(state.stems) === song0);
  check('the song keeps its chords', JSON.stringify(state.project.progression) === prog0, prog0);

  await set('scale', 'minorPent');
  await set('key', 9);
  await set('scale', 'majorPent');
  await set('key', 4);
  await set('scale', 'minor');
  check('key and scale changes mixed: as it was', JSON.stringify(state.stems) === song0);

  await set('scale', 'minorPent');
  const pent = pitches(state.stems);
  $('undoBtn').click(); await wait(100);
  check('Undo', JSON.stringify(state.stems) === song0 && state.project.scale === 'minor');
  $('redoBtn').click(); await wait(100);
  check('Redo', pitches(state.stems) === pent);
  const saved = JSON.parse(localStorage.getItem('humwave.v1')).stems;
  saved.forEach((s) => rescaleStem(s, 4, 'minorPent', 'minor'));
  check('the saved copy can still go back', pitches(saved) === first);

  // A stem changed by something that knows nothing about scales keeps its new notes.
  const k = state.stems.findIndex(pitched);
  state.stems[k].phrase.notes[0].m += 12;
  const edited = state.stems[k].phrase.notes[0].m;
  await set('scale', 'dorian');
  await set('scale', 'minorPent');
  check('an edited stem is not put back to its old notes', state.stems[k].phrase.notes[0].m === edited);
  // Damaged "home" values must not stop a change.
  state.stems.filter(pitched).forEach((s, i) => { s.home = [{ scale: 'constructor', m: s.phrase.notes.map(() => 60) }, { scale: 'minor' }, 5, { scale: 'minor', m: [null] }][i % 4]; });
  await set('scale', 'major');
  check('damaged values are ignored', state.project.scale === 'major' && state.stems.filter(pitched).every((s) => s.phrase.notes.every((n) => Number.isFinite(n.m))));
  return rows;
}
