// A whole song as a link: packs the song small enough to paste into a chat, and reads it back.
// The song travels after the "#", which browsers never send to the web server. Bench: tools/linktest.js.
//
// To keep it short, notes are stored as one list per kind of value (starts, lengths, pitches, touch), with each
// start as the step from the note before. Not included: your recordings, stem colours, and which idea a stem came from.
import { instrumentById } from './data/instruments.js';

const FORMAT = 1;             // the first character of a link; raise it when the layout below changes
const TICKS = 960;            // steps per beat (a 1/960 beat is about 0.6 ms at 100 BPM)
const TOUCH = 127;
const MAX_TEXT = 5e6;         // a tiny link can unpack to something huge, so stop there
const MAX_STEMS = 64;
const MAX_NOTES = 20000;
const MAX_SECTIONS = 16;
// The order is part of the format: only ever add to the end.
const SOUND = ['grit', 'wah', 'chorus', 'phaser', 'lofi', 'bright', 'energy', 'delay', 'space', 'humanize', 'volume'];
const PLAYING = ['glide', 'bend', 'slide', 'vib', 'mute']; // how a note is played, only stored for notes that have it

// why: 'browser' (too old for this), 'big' (won't fit in a link), 'newer' (made by a newer Humwave) or 'broken'.
export class LinkError extends Error {
  constructor(why) { super(`song link: ${why}`); this.why = why; }
}

// ---------- Bytes and text ----------
function toText(bytes) {
  let s = '';
  for (let i = 0; i < bytes.length; i += 8192) s += String.fromCharCode(...bytes.subarray(i, i + 8192));
  return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}
function toBytes(text) {
  return Uint8Array.from(atob(text.replace(/-/g, '+').replace(/_/g, '/')), (c) => c.charCodeAt(0));
}
// 'deflate' has a checksum, so a changed link is refused. 'deflate-raw' has none and would open a wrong song.
async function through(bytes, stream, max) {
  const reader = new Blob([bytes]).stream().pipeThrough(stream).getReader();
  const parts = [];
  let size = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    size += value.length;
    if (size > max) { reader.cancel().catch(() => {}); throw new LinkError('broken'); }
    parts.push(value);
  }
  return new Uint8Array(await new Blob(parts).arrayBuffer());
}

// ---------- Song to list and back ----------
const round = (x, k) => Math.round(x * k);

function packStem(s, project) {
  const inst = instrumentById(s.instrumentId);
  const notes = s.phrase.notes;
  let last = 0;
  const starts = notes.map((n) => { const t = round(n.t, TICKS); const step = t - last; last = t; return step; });
  const playing = PLAYING.map((k) => {
    const at = notes.flatMap((n, i) => (n[k] ? [i] : []));
    return at.length ? [at, at.map((i) => Number(notes[i][k]))] : 0;
  });
  return [
    s.id, s.name === inst.name ? 0 : s.name, s.title, s.instrumentId,
    s.genreId === project.genreId ? 0 : s.genreId, s.role === inst.role ? 0 : s.role,
    s.phrase.bars, s.sections.map((on) => (on ? 1 : 0)), (s.muted ? 1 : 0) + (s.solo ? 2 : 0),
    Number.isFinite(s.swing) ? s.swing : null, s.seed ?? null,
    SOUND.map((k) => round(s.sound[k] ?? 0, 1000)),
    starts, notes.map((n) => round(n.d, TICKS)), notes.map((n) => n.m), notes.map((n) => round(n.v, TOUCH)), playing,
  ];
}
function unpackStem(a, project) {
  const [id, name, title, instrumentId, genreId, role, bars, sections, flags, swing, seed, sound, starts, lengths, pitches, touch, playing] = a;
  // instrumentById gives a stand-in for a name it doesn't know, so a stem could arrive as a drum kit. Leave it out instead.
  const inst = instrumentById(instrumentId);
  if (inst.id !== instrumentId) return null;
  let t = 0;
  const notes = starts.map((step, i) => { t += step; return { t: t / TICKS, d: lengths[i] / TICKS, m: pitches[i], v: touch[i] / TOUCH }; });
  PLAYING.forEach((k, j) => {
    if (!playing[j]) return;
    const [at, values] = playing[j];
    at.forEach((i, x) => {
      const v = values[x];
      if (notes[i] && Number.isFinite(v) && Math.abs(v) <= 24) notes[i][k] = k === 'bend' || k === 'slide' ? v : true;
    });
  });
  return {
    id, name: name || inst.name, title, instrumentId, genreId: genreId || project.genreId,
    role: ['melody', 'chords'].includes(role) ? role : inst.role,
    phrase: { bars, notes }, sound: Object.fromEntries(SOUND.map((k, i) => [k, sound[i] / 1000])),
    sections: sections.map((on) => !!on), muted: !!(flags & 1), solo: !!(flags & 2),
    ...(Number.isFinite(swing) ? { swing } : {}), seed: Number.isFinite(seed) ? seed : 7, fromOption: null,
  };
}

const countNotes = (stems) => stems.reduce((sum, s) => sum + s.phrase.notes.length, 0);

// ---------- The two things the app uses ----------
// Song to the text that goes after "#s=".
export async function packSong({ project: p, stems }) {
  if (!('CompressionStream' in window)) throw new LinkError('browser');
  if (stems.length > MAX_STEMS || p.sections.length > MAX_SECTIONS || countNotes(stems) > MAX_NOTES) throw new LinkError('big');
  const list = [[p.name, p.bpm, p.key, p.scale, p.genreId, p.sections, p.sectionBars, p.progression || 0], stems.map((s) => packStem(s, p))];
  const bytes = await through(new TextEncoder().encode(JSON.stringify(list)), new CompressionStream('deflate'), Infinity);
  // Ends in a letter: some chat apps leave a "-" or "_" at the end out of the part you can tap.
  return `${FORMAT}${toText(bytes)}z`;
}

// Is there a song in this address?
export const hasSong = (hash) => hash.startsWith('#s=');

// Address part to { project, stems, unknown }, not yet checked: pass it through cleanSong before using it.
// unknown: stems left out because this Humwave doesn't have their instrument.
export async function unpackSong(hash) {
  const found = /^#s=(\d)([\w-]*)z/.exec(hash); // anything a chat app added after the link is ignored
  if (!found) throw new LinkError('broken');
  if (Number(found[1]) > FORMAT) throw new LinkError('newer');
  if (!('DecompressionStream' in window)) throw new LinkError('browser');
  try {
    const text = new TextDecoder().decode(await through(toBytes(found[2]), new DecompressionStream('deflate'), MAX_TEXT));
    const [[name, bpm, key, scale, genreId, sections, sectionBars, progression], packed] = JSON.parse(text);
    if (packed.length > MAX_STEMS || sections.length > MAX_SECTIONS) throw new LinkError('broken');
    const project = { name, bpm, key, scale, genreId, sections, sectionBars, progression: progression || null };
    const all = packed.map((a) => unpackStem(a, project));
    const stems = all.filter(Boolean);
    if (countNotes(stems) > MAX_NOTES) throw new LinkError('broken');
    return { project, stems, unknown: all.length - stems.length };
  } catch (e) {
    throw e instanceof LinkError ? e : new LinkError('broken'); // cut short, changed, or not a song
  }
}
