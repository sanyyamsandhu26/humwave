// Test bench for song links (js/songlink.js): does a song survive the trip, how long is the link, and are cut,
// changed or hostile links refused? Changes nothing in the app. Run in the browser console on the app page:
//   (await import('/tools/linktest.js')).run().then(console.table)
// A few seconds; every row should say ok: true.
import { packSong, unpackSong } from '../js/songlink.js';
import { cleanSong } from '../js/project.js';
import { composeFromPrompt, PROMPT_EXAMPLES } from '../js/compose.js';
import { stemEvents } from '../js/song.js';
import { rng } from '../js/theory.js';

const HOME = 45; // characters before the packed song in a real link
const DEFAULTS = { name: 'Untitled beat', bpm: 100, key: 4, scale: 'minor', genreId: 'bluesrock60s', sections: ['Intro', 'Verse', 'Hook', 'Outro'], sectionBars: 4, progression: null };
const STYLES = ['trap', 'lo-fi', 'funk', 'house', 'jazz', 'blues rock', 'reggae', 'metal', 'drill', 'bossa nova'];

function compose(prompt, seed) {
  const res = composeFromPrompt(prompt, { project: { ...DEFAULTS }, stems: [], source: null, sourceKind: null, fallbackGenreId: 'trap', seed });
  return {
    project: { ...DEFAULTS, ...res.project, name: `Ünïcode 🎵 ${seed}` },
    stems: res.stems.map((s, i) => ({ ...s, id: `s${seed}x${i}`, muted: i === 1, solo: false, fromOption: null, color: '#5ef2ff' })),
  };
}
const open = async (packed) => cleanSong(await unpackSong(`#s=${packed}`), DEFAULTS);
const refused = async (hash) => { try { return (await unpackSong(hash)) && 'opened'; } catch (e) { return e.why || String(e); } };

// Largest differences between what the two songs play, using the events that playback and exports use.
function compare(a, b) {
  const worst = { time: 0, length: 0, touch: 0, wrong: 0 };
  const same = (x, y) => JSON.stringify(x ?? null) === JSON.stringify(y ?? null);
  ['name', 'bpm', 'key', 'scale', 'genreId', 'sections', 'sectionBars', 'progression'].forEach((k) => { if (!same(a.project[k], b.project[k])) worst.wrong++; });
  if (a.stems.length !== b.stems.length) return { ...worst, wrong: 999 };
  a.stems.forEach((s, i) => {
    const o = b.stems[i];
    ['id', 'name', 'title', 'instrumentId', 'genreId', 'role', 'sections', 'muted', 'solo', 'swing', 'seed'].forEach((k) => { if (!same(s[k], o[k])) worst.wrong++; });
    Object.keys(o.sound).forEach((k) => { if (Math.abs((s.sound[k] ?? 0) - o.sound[k]) > 0.0006) worst.wrong++; });
    const x = stemEvents(s, a.project), y = stemEvents(o, b.project);
    if (x.length !== y.length) { worst.wrong++; return; }
    // Two notes on almost the same moment may swap places, so compare in an order that ignores that.
    const order = (list) => list.map((e) => ({ ...e })).sort((p, q) => p.m - q.m || p.t - q.t);
    const X = order(x), Y = order(y);
    X.forEach((e, k) => {
      const f = Y[k];
      worst.time = Math.max(worst.time, Math.abs(e.t - f.t));
      worst.length = Math.max(worst.length, Math.abs(e.d - f.d));
      worst.touch = Math.max(worst.touch, Math.abs(e.v - f.v));
      if (e.m !== f.m || ['bend', 'slide'].some((p) => (e[p] || 0) !== (f[p] || 0)) || ['glide', 'vib', 'mute'].some((p) => !!e[p] !== !!f[p])) worst.wrong++;
    });
  });
  return worst;
}
async function deflate(text) {
  const stream = new Blob([text]).stream().pipeThrough(new CompressionStream('deflate'));
  let s = '';
  new Uint8Array(await new Response(stream).arrayBuffer()).forEach((b) => { s += String.fromCharCode(b); });
  return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

export async function run() {
  const rows = [];
  const add = (test, ok, detail) => rows.push({ test, ok, detail });

  // 1. The trip there and back.
  const prompts = [...PROMPT_EXAMPLES, ...STYLES.map((s) => `${s} full song: drums, bass, chords, melody and effects, arranged into Intro, Verse, Hook and Outro`)].map((p) => (typeof p === 'string' ? p : p.text));
  const songs = [];
  prompts.forEach((p, i) => [1, 2, 3].forEach((k) => { const s = compose(p, i * 10 + k); if (s.stems.length) songs.push(s); }));
  const lengths = [];
  const total = { time: 0, length: 0, touch: 0, wrong: 0 };
  for (const s of songs) {
    const packed = await packSong(s);
    lengths.push(packed.length + HOME);
    const w = compare(s, await open(packed));
    ['time', 'length', 'touch'].forEach((k) => { total[k] = Math.max(total[k], w[k]); });
    total.wrong += w.wrong;
  }
  lengths.sort((a, b) => a - b);
  add(`${songs.length} songs come back the same`, total.wrong === 0 && total.time < 0.002 && total.length < 0.003 && total.touch < 0.006,
    `wrong values ${total.wrong}; largest difference: start ${total.time.toFixed(5)} beat, length ${total.length.toFixed(5)}, touch ${total.touch.toFixed(4)}`);
  add('links fit in a 2,000 character message', lengths.at(-1) < 2000, `up to ${Math.max(...songs.map((s) => s.stems.length))} stems; median ${lengths[lengths.length >> 1]}, longest ${lengths.at(-1)}`);

  // 2. Loose timing, like a hum, and every way of playing a note.
  const r = rng(5);
  const fullest = songs.reduce((a, b) => (b.stems.length > a.stems.length ? b : a));
  const loose = structuredClone(fullest);
  loose.stems.forEach((s) => s.phrase.notes.forEach((n, i) => {
    n.t = Math.max(0, n.t + (r.next() - 0.5) * 0.1); n.d *= 0.8 + r.next() * 0.3; n.v = r.next();
    if (i % 5 === 0) n.bend = -1.5;
    if (i % 5 === 1) n.slide = 2;
    if (i % 5 === 2) n.vib = true;
    if (i % 5 === 3) n.glide = true;
    if (i % 5 === 4) n.mute = true;
  }));
  const loosePacked = await packSong(loose);
  const w = compare(loose, await open(loosePacked));
  add('loose timing, bends, slides, vibrato, glides, muted notes', w.wrong === 0 && w.time < 0.002 && w.touch < 0.006, `${loose.stems.length} stems, wrong values ${w.wrong}, link ${loosePacked.length + HOME}`);

  // 3. Links that arrive damaged.
  const good = await packSong(songs[0]);
  let cut = 0, changed = 0;
  for (let i = 0; i < 200; i++) {
    if (await refused(`#s=${good.slice(0, 1 + Math.floor(r.next() * (good.length - 1)))}`) === 'opened') cut++;
    const at = 1 + Math.floor(r.next() * (good.length - 3)); // the last letter only marks the end
    const other = good[at] === 'A' ? 'B' : 'A';
    if (await refused(`#s=${good.slice(0, at)}${other}${good.slice(at + 1)}`) === 'opened') changed++;
  }
  add('200 cut links refused', cut === 0, `${cut} opened`);
  add('200 changed links refused', changed === 0, `${changed} opened`);
  add('extra text after the link is ignored', await refused(`#s=${good}).`) === 'opened', '');
  add('a newer format says so', await refused(`#s=2${good.slice(1)}`) === 'newer', '');
  add('nonsense refused', (await Promise.all(['#s=', '#s=1z', '#s=hello', '#s=1hellohelloz'].map(refused))).every((x) => x === 'broken'), '');

  // 4. Links made to cause trouble.
  const hostile = async (value) => refused(`#s=1${await deflate(typeof value === 'string' ? value : JSON.stringify(value))}z`);
  const bomb = `1${await deflate('0'.repeat(5e7))}z`;
  const t0 = performance.now();
  const b = await refused(`#s=${bomb}`);
  add('a link that unpacks to 50 MB is refused', b === 'broken', `${bomb.length} characters, ${Math.round(performance.now() - t0)} ms`);
  add('not a song', (await Promise.all([hostile({}), hostile([]), hostile('null'), hostile([[], 5])])).every((x) => x === 'broken'), '');
  const P = ['x', 100, 4, 'minor', 'trap', ['Verse'], 4, 0];
  const S = (id, notes = 1) => ['a', 0, '<img src=x onerror=alert(1)>', id, 0, 0, 1, [1], 0, null, 1, Array(11).fill(500), Array(notes).fill(0), Array(notes).fill(960), Array(notes).fill(60), Array(notes).fill(100), [0, [[0, 99], [1e9, 1]], 0, 0, 0]];
  add('too many stems or notes', (await Promise.all([hostile([P, Array(65).fill(S('bass_sub'))]), hostile([P, [S('bass_sub', 20001)]])])).every((x) => x === 'broken'), '');
  const odd = cleanSong(await unpackSong(`#s=1${await deflate(JSON.stringify([P, [S('bass_sub'), S('from_the_future')]]))}z`), DEFAULTS);
  add('unknown instrument left out, wild bend dropped', odd.stems.length === 1 && !('bend' in odd.stems[0].phrase.notes[0]), '');
  let big = '';
  try { await packSong({ ...songs[0], stems: Array(65).fill(songs[0].stems[0]) }); } catch (e) { big = e.why; }
  add('a song too big for a link says so', big === 'big', '');
  return rows;
}
