// Keeps the wand's ideas and your hum in the song's key when the key or scale changes, or a change is undone.
// Each idea remembers how it was first written and is always worked out again from that, so going back
// (or undoing) gives exactly the first notes, however many keys were tried in between.
import { NOTE_NAMES, SCALE_LABELS, mod, snapToScale } from './theory.js';
import { progLabel, progNames } from './wand.js';

const UNPITCHED = ['drums', 'sfx'];

// Semitones from one key to another by the shorter way. Exactly half an octave goes up to the higher-numbered
// key and down to the lower one, so there and back again ends where it started.
export function keyShift(from, to) {
  const d = mod(to - from, 12);
  return d > 6 || (d === 6 && to < from) ? d - 12 : d;
}

// Call when an idea is made: writes down its key, notes and words.
export function rememberIdea(idea, project, role) {
  const { key, scale } = project;
  idea.home = { key, scale, role, title: idea.title, desc: idea.desc, progression: idea.progression, m: idea.phrase.notes.map((n) => n.m) };
  idea.at = `${key}|${scale}`;
}

// Moves an idea to the song's key and scale, the way changeKey and changeScale move stems.
// Returns true if it had to move. Notes change in place.
export function fitIdea(idea, project) {
  const h = idea.home, at = `${project.key}|${project.scale}`;
  if (!h || UNPITCHED.includes(h.role) || idea.at === at) return false;
  idea.at = at;
  const by = keyShift(h.key, project.key), rescaled = h.scale !== project.scale;
  idea.phrase.notes.forEach((n, i) => { n.m = rescaled ? snapToScale(h.m[i] + by, project.key, project.scale) : h.m[i] + by; });
  idea.title = h.title;
  idea.desc = h.desc;
  delete idea.progression;
  if (!h.progression) return true;
  if (!rescaled) {
    idea.progression = h.progression;
    idea.desc = h.desc.replace(progNames(h, h.progression), progNames(project, h.progression));
  } else {
    // Snapping bends the chords, so their names no longer hold, and the song must not take over the progression.
    const moved = `chords moved to ${NOTE_NAMES[project.key]} ${SCALE_LABELS[project.scale].toLowerCase()}`;
    idea.title = h.title.replace(`: ${progLabel(h, h.progression)}`, '');
    idea.desc = h.desc.replace(progNames(h, h.progression), moved).replace(' (fits your melody best)', '').replace(/^c/, 'C');
  }
  return true;
}

// The hum moves with the key menu only: remember how far it was moved at each key…
export function moveHum(source, from, to) {
  const was = source.moved || 0, by = keyShift(from, to);
  source.moved = was + by;
  source.movedAt = { ...source.movedAt, [from]: was, [to]: was + by };
  source.notes.forEach((n) => { n.m += by; });
}
// …so that Undo and Redo can put it back.
export function returnHum(source, key) {
  const want = source.movedAt && source.movedAt[key];
  if (want == null || want === source.moved) return;
  const by = want - source.moved;
  source.moved = want;
  source.notes.forEach((n) => { n.m += by; });
}
