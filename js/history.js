// Never lose an idea:
//  - Undo / redo of every change to the song (stems, sections, sounds, tempo, key…).
//  - Saved versions in the browser's database (IndexedDB): made automatically every few minutes of
//    work, before anything that replaces the song, and when you ask. Restoring one is itself undoable.
//  - Every hum or beatbox take is kept too (the raw audio), so the original idea is always there.
// Only the song (project + stems) is tracked, not what's selected on screen.

const DB_NAME = 'humwave';
const DB_VERSION = 1;
const MAX_UNDO = 200;
const MAX_AUTO_VERSIONS = 60;
const MAX_TAKES = 40;
const AUTO_EVERY_MS = 3 * 60 * 1000;

// ---------- Describing what changed (for undo messages and version labels) ----------
export function describeChange(a, b) {
  if (!a) return 'Start';
  const ids = (s) => new Map(s.stems.map((x) => [x.id, x]));
  const A = ids(a), B = ids(b);
  const added = b.stems.filter((x) => !A.has(x.id));
  const removed = a.stems.filter((x) => !B.has(x.id));
  if (added.length === 1 && !removed.length) return `Added ${added[0].name}${added[0].title ? ` (${added[0].title})` : ''}`;
  if (added.length > 1 && !removed.length) return `Added ${added.length} stems`;
  if (removed.length === 1 && !added.length) return `Deleted ${removed[0].name}`;
  if (removed.length && !added.length) return `Deleted ${removed.length} stems`;
  if (added.length || removed.length) return `Replaced ${removed.length} stem${removed.length === 1 ? '' : 's'} with ${added.length}`;
  const p = a.project, q = b.project;
  if (p.bpm !== q.bpm) return `Tempo ${p.bpm} → ${q.bpm} BPM`;
  if (p.key !== q.key || p.scale !== q.scale) return 'Changed key';
  if (p.name !== q.name) return `Renamed to "${q.name}"`;
  if (JSON.stringify(p.sections) !== JSON.stringify(q.sections) || p.sectionBars !== q.sectionBars) return 'Changed song sections';
  if (p.progression !== q.progression) return 'Changed chords';
  for (const s of b.stems) {
    const o = A.get(s.id);
    const what = [];
    if (JSON.stringify(o.sections) !== JSON.stringify(s.sections)) what.push('sections');
    if (o.muted !== s.muted || o.solo !== s.solo) what.push(s.muted ? 'mute' : 'solo');
    if (JSON.stringify(o.sound) !== JSON.stringify(s.sound)) what.push('sound');
    if (JSON.stringify(o.phrase) !== JSON.stringify(s.phrase)) what.push('notes');
    if (what.length) return `${s.name}: ${what.join(', ')}`;
  }
  if (b.stems.map((s) => s.id).join() !== a.stems.map((s) => s.id).join()) return 'Reordered stems';
  return 'Edit';
}

// ---------- Undo / redo ----------
export class History {
  constructor(getSong, applySong) {
    this.getSong = getSong;     // () => { project, stems }
    this.applySong = applySong; // (song) => void
    this.undoStack = [];        // [{ json, label }]
    this.redoStack = [];
    this.current = JSON.stringify(getSong());
    this.onchange = null;
  }
  // Call after a change has been made (the app's save() does this, debounced).
  commit() {
    const json = JSON.stringify(this.getSong());
    if (json === this.current) return false;
    const label = describeChange(JSON.parse(this.current), JSON.parse(json));
    this.undoStack.push({ json: this.current, label });
    if (this.undoStack.length > MAX_UNDO) this.undoStack.shift();
    this.redoStack = [];
    this.current = json;
    if (this.onchange) this.onchange();
    return true;
  }
  // Start over from the current song without an undo step (e.g. after loading).
  reset() { this.undoStack = []; this.redoStack = []; this.current = JSON.stringify(this.getSong()); if (this.onchange) this.onchange(); }
  get canUndo() { return this.undoStack.length > 0; }
  get canRedo() { return this.redoStack.length > 0; }
  undo() {
    this.commit(); // capture any change still waiting
    const step = this.undoStack.pop();
    if (!step) return null;
    this.redoStack.push({ json: this.current, label: step.label });
    this.current = step.json;
    this.applySong(JSON.parse(step.json));
    if (this.onchange) this.onchange();
    return step.label;
  }
  redo() {
    const step = this.redoStack.pop();
    if (!step) return null;
    this.undoStack.push({ json: this.current, label: step.label });
    this.current = step.json;
    this.applySong(JSON.parse(step.json));
    if (this.onchange) this.onchange();
    return step.label;
  }
  get lastLabel() { const s = this.undoStack[this.undoStack.length - 1]; return s ? s.label : ''; }
}

// ---------- IndexedDB ----------
let dbPromise = null;
function db() {
  if (!dbPromise) {
    dbPromise = new Promise((resolve, reject) => {
      if (!('indexedDB' in window)) { reject(new Error('This browser has no IndexedDB')); return; }
      const req = indexedDB.open(DB_NAME, DB_VERSION);
      req.onupgradeneeded = () => {
        const d = req.result;
        if (!d.objectStoreNames.contains('versions')) d.createObjectStore('versions', { keyPath: 'id', autoIncrement: true });
        if (!d.objectStoreNames.contains('takes')) d.createObjectStore('takes', { keyPath: 'id', autoIncrement: true });
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error);
    });
  }
  return dbPromise;
}
function tx(store, mode, fn) {
  return db().then((d) => new Promise((resolve, reject) => {
    const t = d.transaction(store, mode);
    const s = t.objectStore(store);
    let out;
    Promise.resolve(fn(s)).then((v) => { out = v; });
    t.oncomplete = () => resolve(out);
    t.onerror = () => reject(t.error);
    t.onabort = () => reject(t.error);
  }));
}
const reqP = (r) => new Promise((res, rej) => { r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error); });

// ---------- Versions ----------
// A version: { id, time, label, auto, name, stems: count, song: {project, stems} }
export async function listVersions() {
  const all = await tx('versions', 'readonly', (s) => reqP(s.getAll()));
  return all.sort((a, b) => b.time - a.time);
}
export async function getVersion(id) { return tx('versions', 'readonly', (s) => reqP(s.get(id))); }
export async function deleteVersion(id) { return tx('versions', 'readwrite', (s) => reqP(s.delete(id))); }

let lastVersionJson = null;
let lastVersionTime = 0;
export async function saveVersion(song, label, { auto = false, starred = false } = {}) {
  const json = JSON.stringify(song);
  if (auto && json === lastVersionJson) return null; // nothing new
  if (!song.stems.length && auto) return null;       // don't fill the list with empty songs
  const v = { time: Date.now(), label, auto, starred, name: song.project.name, stems: song.stems.length, song: JSON.parse(json) };
  const id = await tx('versions', 'readwrite', (s) => reqP(s.add(v)));
  lastVersionJson = json;
  lastVersionTime = v.time;
  if (auto) pruneAuto().catch(() => {});
  return id;
}
async function pruneAuto() {
  const all = await listVersions();
  const autos = all.filter((v) => v.auto);
  const extra = autos.slice(MAX_AUTO_VERSIONS);
  if (extra.length) await tx('versions', 'readwrite', (s) => extra.forEach((v) => s.delete(v.id)));
}
// Called on every change: makes an automatic version when enough time has passed since the last one.
export function maybeAutoVersion(song, label) {
  if (Date.now() - lastVersionTime < AUTO_EVERY_MS) return;
  lastVersionTime = Date.now(); // avoid double-saves while the write is in flight
  saveVersion(song, label || 'Autosave', { auto: true }).catch(() => {});
}
export async function initVersions() {
  try {
    const all = await listVersions();
    if (all[0]) { lastVersionJson = JSON.stringify(all[0].song); lastVersionTime = all[0].time; }
  } catch (e) { /* no database: versions are simply unavailable */ }
}

// ---------- Takes (raw recordings) ----------
export async function saveTake(samples, sr, info = {}) {
  // Store as 16-bit to halve the size; plenty for a hum.
  const pcm = new Int16Array(samples.length);
  for (let i = 0; i < samples.length; i++) pcm[i] = Math.max(-1, Math.min(1, samples[i])) * 32767;
  const saving = addTake({ time: Date.now(), sr, length: samples.length, pcm: pcm.buffer, ...info });
  origins.set(samples, saving);
  const take = await saving;
  await pruneTakes();
  return take.id;
}
// Stores a take as it is. Returns { id, time }, which together name it for good.
export async function addTake(take) {
  return { id: await tx('takes', 'readwrite', (s) => reqP(s.add(take))), time: take.time };
}
export async function getTake(id) { return tx('takes', 'readonly', (s) => reqP(s.get(id))); }
// Which saved take these samples are: a promise of { id, time }, or undefined.
const origins = new WeakMap();
export const takeOf = (samples) => origins.get(samples);

// Old takes go once there are more than MAX_TAKES, but never one that a song still plays: the open song,
// its undo steps, and every saved version. If that can't be checked, nothing is deleted.
let songsInUse = () => [];
export function protectTakes(getSongsJson) { songsInUse = getSongsJson; }
async function pruneTakes() {
  const ids = await tx('takes', 'readonly', (s) => reqP(s.getAllKeys()));
  if (ids.length <= MAX_TAKES) return;
  const used = new Set();
  const scan = (json) => { for (const m of (json || '').matchAll(/"take:(\d+):/g)) used.add(Number(m[1])); };
  songsInUse().forEach(scan);
  (await listVersions()).forEach((v) => scan(JSON.stringify(v.song)));
  const old = ids.slice(0, ids.length - MAX_TAKES).filter((id) => !used.has(id));
  if (old.length) await tx('takes', 'readwrite', (s) => old.forEach((id) => s.delete(id)));
}
export async function listTakes() {
  const all = await tx('takes', 'readonly', (s) => reqP(s.getAll()));
  return all.sort((a, b) => b.time - a.time);
}
export function takeSamples(take) {
  const pcm = new Int16Array(take.pcm);
  const out = new Float32Array(pcm.length);
  for (let i = 0; i < pcm.length; i++) out[i] = pcm[i] / 32767;
  if (take.id != null) origins.set(out, Promise.resolve({ id: take.id, time: take.time }));
  return out;
}
export async function deleteTake(id) { return tx('takes', 'readwrite', (s) => reqP(s.delete(id))); }

export function timeAgo(t) {
  const s = Math.round((Date.now() - t) / 1000);
  if (s < 50) return 'just now';
  const m = Math.round(s / 60);
  if (m < 60) return `${m} min ago`;
  const h = Math.round(m / 60);
  if (h < 24) return `${h} h ago`;
  return new Date(t).toLocaleString([], { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });
}
