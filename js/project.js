// Checks a song that comes from outside the running app (a project file, the browser's saved copy, an old
// version) before anything uses it. Small gaps are filled in; a stem without usable notes is left out.
// A good song comes back unchanged. Bench: tools/filetest.js.
import { DEFAULT_SOUND } from './audio/fxchain.js';
import { SCALES } from './theory.js';

const isObj = (x) => !!x && typeof x === 'object' && !Array.isArray(x);
const num = (x, lo, hi, fallback) => (Number.isFinite(x) ? Math.max(lo, Math.min(hi, x)) : fallback);
const text = (x, fallback) => (typeof x === 'string' ? x : fallback);

function cleanProject(raw, defaults) {
  const p = { ...defaults, ...raw };
  p.name = text(p.name, defaults.name);
  p.bpm = num(p.bpm, 50, 220, defaults.bpm);
  if (!Number.isInteger(p.key) || p.key < 0 || p.key > 11) p.key = defaults.key;
  if (!Object.hasOwn(SCALES, p.scale)) p.scale = defaults.scale;
  const named = Array.isArray(p.sections) && p.sections.length > 0 && p.sections.length <= 64 && p.sections.every((s) => typeof s === 'string');
  if (!named) p.sections = [...defaults.sections];
  if (![2, 4, 8].includes(p.sectionBars)) p.sectionBars = defaults.sectionBars; // the choices in the app
  const chords = Array.isArray(p.progression) && p.progression.length > 0 && p.progression.every(Number.isFinite);
  if (!chords) p.progression = null;
  return p;
}

function cleanNote(n) {
  if (!isObj(n) || !Number.isFinite(n.t) || !Number.isFinite(n.m)) return null;
  return { ...n, d: num(n.d, 0, 1024, 0.25), v: num(n.v, 0, 1, 0.8) };
}

// Returns null when there is nothing to play in it.
function cleanStem(raw, project, usedIds) {
  if (!isObj(raw) || !isObj(raw.phrase) || !Array.isArray(raw.phrase.notes)) return null;
  const notes = raw.phrase.notes.map(cleanNote).filter(Boolean);
  if (!notes.length) return null;
  const s = { ...raw };
  const end = Math.max(...notes.map((n) => n.t + n.d));
  s.phrase = { ...raw.phrase, bars: num(raw.phrase.bars, 1, 256, Math.max(1, Math.min(256, Math.ceil(end / 4 - 0.05)))), notes };
  // Two stems with one id would share a voice, so each needs its own.
  if (typeof s.id !== 'string' || !s.id || usedIds.has(s.id)) s.id = 's' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
  usedIds.add(s.id);
  s.name = text(s.name, 'Stem');
  s.title = text(s.title, 'Idea');
  s.color = /^#[0-9a-f]{6}$/i.test(s.color) ? s.color : '#5ef2ff'; // it goes into the page's styles
  s.sound = { ...(isObj(s.sound) ? s.sound : {}) };
  Object.entries(DEFAULT_SOUND).forEach(([k, v]) => { s.sound[k] = num(s.sound[k], 0, 1, v); });
  const on = Array.isArray(s.sections) ? s.sections : [];
  s.sections = project.sections.map((_, i) => (i in on ? !!on[i] : true));
  if ('swing' in s && !Number.isFinite(s.swing)) delete s.swing; // the style's own swing is used
  return s;
}

// Returns { project, stems, dropped } or null when it is not a song, or nothing in it can be played.
export function cleanSong(raw, defaults) {
  if (!isObj(raw) || !isObj(raw.project) || !Array.isArray(raw.stems)) return null;
  const project = cleanProject(raw.project, defaults);
  const ids = new Set();
  const stems = raw.stems.map((s) => cleanStem(s, project, ids)).filter(Boolean);
  if (raw.stems.length && !stems.length) return null;
  return { project, stems, dropped: raw.stems.length - stems.length };
}
