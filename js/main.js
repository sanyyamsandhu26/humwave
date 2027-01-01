// Humwave: app wiring and interface.
import './audio/context.js'; // must come first: sets up the audio context before any sound is created
import { CATEGORIES, instrumentById, instrumentsInCategory, parseSoundWords } from './data/instruments.js';
import { GENRES, GENRE_GROUPS, genreById } from './data/genres.js';
import { NOTE_NAMES, SCALES, SCALE_LABELS, detectKey, isMinorish, midiToName, snapToScale, mod } from './theory.js';
import { celebrate } from './fx.js';
import { History, saveVersion, maybeAutoVersion, initVersions, listVersions, getVersion, deleteVersion, saveTake, listTakes, takeSamples, timeAgo } from './history.js';
import { DEFAULT_SOUND } from './audio/fxchain.js';
import { player } from './audio/player.js';
import { midiOut } from './audio/midiout.js';
import { isTake, takeInstrumentId, missing as missingTakes, packRecordings, unpackRecordings } from './audio/voicetake.js';
import { takeOf, protectTakes } from './history.js';
import { isSoundfontLoaded, loadSoundfont } from './audio/soundfont.js';
import { isSampleSetLoaded, loadSampleSet } from './audio/sampler.js';
import { scheduleTrim } from './audio/memory.js';
import { MicRecorder, decodeFile } from './capture/recorder.js';
import { makeTick, findDelay, trustworthy, remember } from './capture/latency.js';
import { detectMelody } from './capture/pitch.js';
import { detectBeats } from './capture/beats.js';
import { wandOptions, fingerprint } from './wand.js';
import { SECTION_NAMES, songBeats, stemEvents } from './song.js';
import { composeFromPrompt, describeSpec, PROMPT_EXAMPLES } from './compose.js';
import { buildMidi, downloadBytes } from './export/midi.js';
import { renderStems as renderAudio, encodeWav } from './export/render.js';

const $ = (id) => document.getElementById(id);
if (!window.Tone) { $('noTone').hidden = false; throw new Error('Tone.js missing'); }

function el(tag, attrs = {}, ...kids) {
  const n = document.createElement(tag);
  Object.entries(attrs).forEach(([k, v]) => {
    if (v == null || v === false) return;
    if (k === 'class') n.className = v;
    else if (k === 'style') n.style.cssText = v;
    else if (k.startsWith('on')) n.addEventListener(k.slice(2), v);
    else if (k === 'text') n.textContent = v;
    else n.setAttribute(k, v === true ? '' : v);
  });
  kids.flat().forEach((k) => { if (k != null && k !== false) n.append(k.nodeType ? k : document.createTextNode(String(k))); });
  return n;
}

const STEM_COLORS = ['#5ef2ff', '#b98cff', '#ffb35c', '#ff4f8b', '#4cf0a0', '#7aa2ff', '#ffd95c', '#ff8a5c', '#5cffd5', '#e07aff'];
const MAIN_SLIDERS = [['grit', 'Grit'], ['space', 'Space'], ['energy', 'Energy'], ['bright', 'Tone']];
const MORE_SLIDERS = [['wah', 'Wah'], ['chorus', 'Chorus'], ['phaser', 'Phaser'], ['delay', 'Echo'], ['lofi', 'Lo-fi'], ['humanize', 'Human feel']];
const STORE = 'humwave.v1';

// ---------------- State ----------------
function defaultState() {
  const g = genreById('bluesrock60s');
  return {
    category: 'guitar', instrumentId: 'guitar_fuzz', genreId: g.id, describe: '', overrides: {}, showMore: false,
    project: { name: 'Untitled beat', bpm: 100, key: 4, scale: g.scale, genreId: g.id, sections: [...SECTION_NAMES], sectionBars: 4, progression: null },
    recBars: 2, metronome: true, playAlong: true, withSong: true, stems: [], viz: 'bars', bigViz: false,
  };
}
function loadState() {
  try {
    const s = JSON.parse(localStorage.getItem(STORE));
    if (s && s.project && Array.isArray(s.stems)) return { ...defaultState(), ...s };
  } catch (e) { /* fresh start */ }
  return null;
}
const state = loadState() || defaultState();
const rt = { source: null, sourceKind: null, sourceSamples: null, sourceSr: 44100, options: [], seed: 1, playingOpt: -1, rec: 'idle', openStem: null, playingStem: null, sourceId: 0, wandKey: null, wandHistory: [], wandRound: 0 };
let saveTimer;
function save() {
  clearTimeout(saveTimer);
  saveTimer = setTimeout(flushSave, 300);
  scheduleTrim(neededInstruments);
  checkVoiceStems();
}
// Instruments whose samples must stay in memory: the one picked and every one in the song.
function neededInstruments() {
  return [state.instrumentId, ...state.stems.map((s) => s.instrumentId)].map(instrumentById).filter(Boolean);
}
// Writes the working copy, records an undo step if the song changed, and makes timed autosave versions.
function flushSave() {
  clearTimeout(saveTimer);
  try { localStorage.setItem(STORE, JSON.stringify(state)); } catch (e) { /* storage full: versions in IndexedDB still work */ }
  if (undoHist.commit()) maybeAutoVersion(songNow(), undoHist.lastLabel);
  renderHistoryUi();
}

// ---------------- Undo, redo, versions ----------------
function songNow() { return JSON.parse(JSON.stringify({ project: state.project, stems: state.stems })); }
function applySong(song) {
  state.project = { ...defaultState().project, ...song.project };
  state.stems = song.stems;
  rt.openStem = null;
  try { localStorage.setItem(STORE, JSON.stringify(state)); } catch (e) { /* ignore */ }
  renderAll();
  if (!state.stems.length) player.stop(); else restartIfPlaying();
}
const undoHist = new History(() => ({ project: state.project, stems: state.stems }), applySong);
undoHist.onchange = () => renderHistoryUi(false);
protectTakes(() => [JSON.stringify(state.stems), localStorage.getItem(STORE), ...[...undoHist.undoStack, ...undoHist.redoStack].map((s) => s.json)]);
function doUndo() {
  const label = undoHist.undo();
  toast(label ? `Undid: ${label}` : 'Nothing to undo.');
}
function doRedo() {
  const label = undoHist.redo();
  toast(label ? `Redid: ${label}` : 'Nothing to redo.');
}
function renderHistoryUi(flash = true) {
  const u = $('undoBtn'), r = $('redoBtn');
  if (!u) return;
  u.disabled = !undoHist.canUndo;
  r.disabled = !undoHist.canRedo;
  u.dataset.tip = undoHist.canUndo ? `Undo: ${undoHist.lastLabel} (Ctrl+Z)` : 'Nothing to undo';
  r.dataset.tip = undoHist.canRedo ? `Redo: ${undoHist.redoStack[undoHist.redoStack.length - 1].label} (Ctrl+Shift+Z)` : 'Nothing to redo';
  const s = $("savedState");
  if (!flash || !s) return;
  s.classList.remove('flash'); void s.offsetWidth; s.classList.add('flash');
}
// Keep a version before anything replaces the whole song.
function versionBefore(label) {
  flushSave();
  if (state.stems.length) return saveVersion(songNow(), label).catch(() => null);
  return Promise.resolve(null);
}

async function renderVersions() {
  const list = $('versionList');
  const takesList = $('takeList');
  let versions = [], takes = [];
  try { versions = await listVersions(); takes = await listTakes(); } catch (e) {
    list.replaceChildren(el('p', { class: 'muted', text: 'This browser can\'t store versions (private window?). Use File → Save project file instead.' }));
    return;
  }
  list.replaceChildren(...(versions.length ? versions.map((v) => el('div', { class: 'ver' + (v.starred ? ' named' : '') },
    el('div', { class: 'ver-main' },
      el('span', { class: 'ver-label', text: v.starred ? `★ ${v.label}` : v.label }),
      el('span', { class: 'ver-meta', text: `${timeAgo(v.time)} · ${v.name} · ${v.stems} stem${v.stems === 1 ? '' : 's'}` })),
    el('button', { class: 'btn small', title: 'Go back to this version (you can undo it)', onclick: () => restoreVersion(v.id) }, 'Restore'),
    el('button', { class: 'tog', title: 'Delete this version', onclick: async () => { await deleteVersion(v.id); renderVersions(); } }, '✕'),
  )) : [el('p', { class: 'muted', text: 'No versions yet. They appear here as you work: every few minutes, before big changes, and when you press Save a version now.' })]));
  takesList.replaceChildren(...(takes.length ? takes.map((t) => el('div', { class: 'ver' },
    el('div', { class: 'ver-main' },
      el('span', { class: 'ver-label', text: `${t.kind === 'beats' ? '🥁 Beatbox' : '🎤 Hum'} · ${(t.length / t.sr).toFixed(1)} s` }),
      el('span', { class: 'ver-meta', text: `${timeAgo(t.time)}${t.note ? ' · ' + t.note : ''}` })),
    el('button', { class: 'tog', title: 'Listen', onclick: () => playTake(t) }, '▶'),
    el('button', { class: 'tog', title: 'Use this take again (detects the notes and runs the wand)', onclick: () => { $('versionsDialog').hidden = true; analyse(takeSamples(t), t.sr, { aligned: false, fromTake: true }); } }, '↺'),
    el('button', { class: 'tog', title: 'Download as WAV', onclick: () => downloadBytes(encodeWav(monoBuf(takeSamples(t), t.sr)), `humwave-take-${new Date(t.time).toISOString().slice(0, 16).replace(/[:T]/g, '-')}.wav`, 'audio/wav') }, '⬇'),
  )) : [el('p', { class: 'muted', text: 'Every hum and beatbox you record is kept here automatically.' })]));
}
async function restoreVersion(id) {
  const v = await getVersion(id);
  if (!v) return;
  await versionBefore('Before restoring a version');
  applySong(JSON.parse(JSON.stringify(v.song)));
  flushSave();
  $('versionsDialog').hidden = true;
  toast(`Restored "${v.label}" from ${timeAgo(v.time)}. Ctrl+Z takes you back.`);
}
let takeAudio = null;
function playTake(t) {
  if (takeAudio) { takeAudio.pause(); URL.revokeObjectURL(takeAudio.src); }
  const blob = new Blob([encodeWav(monoBuf(takeSamples(t), t.sr))], { type: 'audio/wav' });
  takeAudio = new Audio(URL.createObjectURL(blob));
  takeAudio.play();
}
const monoBuf = (samples, sr) => ({ numberOfChannels: 1, length: samples.length, sampleRate: sr, getChannelData: () => samples });

function toast(msg, err = false, ms = 3800) {
  const t = $('toast');
  t.textContent = msg;
  t.className = 'toast' + (err ? ' err' : '');
  t.hidden = false;
  clearTimeout(toast.timer);
  toast.timer = setTimeout(() => { t.hidden = true; }, ms);
}

const inst = () => instrumentById(state.instrumentId);
const genre = () => genreById(state.genreId);

function currentSound() {
  const g = genre();
  const i = inst();
  const gfx = { space: g.fx.space, energy: g.fx.energy, bright: g.fx.bright, lofi: g.fx.lofi || 0 };
  if (['guitar', 'synths'].includes(i.cat)) gfx.grit = (g.fx.grit || 0) * (i.cat === 'guitar' ? 1 : 0.5);
  if (i.cat === 'guitar') gfx.wah = g.fx.wah || 0;
  if (i.role === 'drums') gfx.lofi = Math.max(gfx.lofi, 0);
  return { ...DEFAULT_SOUND, ...gfx, ...i.fx, ...parseSoundWords(state.describe), ...state.overrides };
}

// ---------------- Step 1: sound ----------------
function renderCategories() {
  const box = $('categories');
  box.replaceChildren(...CATEGORIES.map((c) => el('button', {
    class: 'cat' + (c.id === state.category ? ' active' : ''), title: c.hint, 'data-cat': c.id,
    onclick: () => {
      state.category = c.id;
      const list = instrumentsInCategory(c.id);
      const def = Object.values(genre().defaults).find((id) => list.some((i) => i.id === id));
      selectInstrument(def || list[0].id);
      renderCategories();
    },
  }, el('span', { class: 'glyph', text: c.glyph }), el('span', { class: 'name', text: c.name }))));
}

function badgeFor(i) {
  const t = i.src.type;
  if (t === 'deep') return el('span', { class: 'badge real studio', text: 'studio recorded', title: 'Deep multisampled recording: several touch levels and takes per note, string and key noises (loaded when you pick it)' });
  if (t === 'sf') return el('span', { class: 'badge real', text: 'real samples', title: 'Recorded instrument samples (loaded when you pick it)' });
  return el('span', { class: 'badge', text: t === 'kit' ? 'kit' : t === 'sfx' ? 'fx' : 'synth' });
}

function renderInstruments() {
  const cat = CATEGORIES.find((c) => c.id === state.category);
  $('catTitle').textContent = `${cat.name}: ${cat.hint}`;
  const list = instrumentsInCategory(state.category);
  $('instruments').replaceChildren(...list.map((i) => el('div', {
    class: 'inst' + (i.id === state.instrumentId ? ' active' : ''), role: 'button', tabindex: '0',
    onclick: () => selectInstrument(i.id),
    onkeydown: (e) => { if (e.key === 'Enter') selectInstrument(i.id); },
  },
  el('button', { class: 'audition', title: 'Hear it', 'aria-label': `Hear ${i.name}`, onclick: (e) => { e.stopPropagation(); audition(i); } }, '▶'),
  el('span', { class: 'meta' }, el('span', { class: 't', text: i.name }), el('span', { class: 's', text: i.desc || i.kw.slice(0, 3).join(' · ') })),
  badgeFor(i))));
}

function selectInstrument(id) {
  state.instrumentId = id;
  state.category = instrumentById(id).cat;
  renderInstruments();
  renderSliders();
  renderHumTitle();
  rt.options = [];
  renderOptions();
  preload(instrumentById(id));
  markSteps();
  save();
}

async function preload(i) {
  const note = $('loadNote');
  const deep = i.src.type === 'deep';
  if (deep ? isSampleSetLoaded(i.src.dir) : (i.src.type !== 'sf' || isSoundfontLoaded(i.src))) { note.textContent = ''; return; }
  note.replaceChildren(el('span', { class: 'spinner' }), ` Loading ${i.name} samples…`);
  try {
    await window.Tone.start().catch(() => {});
    if (deep) {
      const label = note.lastChild;
      const data = await loadSampleSet(i.src.dir, (p) => { if (state.instrumentId === i.id) label.textContent = ` Loading ${i.name}: ${Math.round(p * 100)}%`; });
      if (state.instrumentId === i.id) note.textContent = `${i.name} ready (adding extra detail in the background)`;
      await data.complete;
    } else await loadSoundfont(i.src, i.range);
    if (state.instrumentId === i.id) note.textContent = `${i.name} ready`;
    setTimeout(() => { if (note.textContent.endsWith('ready')) note.textContent = ''; }, 2500);
  } catch (e) {
    note.textContent = '';
    toast(`${e.message}. Check your internet connection.`, true);
  }
}

function demoNotes(i) {
  const p = state.project;
  const root = i.range[0] + mod(p.key - i.range[0], 12) + (i.role === 'bass' ? 0 : 12);
  const sc = SCALES[p.scale] || SCALES.minor;
  const deg = (n) => root + sc[n % sc.length] + 12 * Math.floor(n / sc.length);
  if (i.role === 'drums') {
    const g = genre();
    return wandOptions({ inst: i, genre: g, project: p, seed: 1, bars: 1 })[0].phrase.notes;
  }
  if (i.role === 'sfx') return [{ t: 0, d: 2, m: 60, v: 0.9 }];
  if (i.role === 'bass') return [0, 0, 4, 7].map((n, k) => ({ t: k, d: 0.9, m: deg(n) - (k === 3 ? 0 : 0), v: 0.85 }));
  if (i.role === 'chords') return [0, 2, 4].map((n) => ({ t: 0, d: 2.5, m: deg(n), v: 0.75 })).concat([3, 5, 7].map((n) => ({ t: 2.5, d: 1.5, m: deg(n), v: 0.7 })));
  return [0, 2, 4, 5, 4, 2, 0].map((n, k) => ({ t: k * 0.5, d: k === 6 ? 1.5 : 0.45, m: deg(n), v: 0.8 }));
}

async function audition(i) {
  try {
    await window.Tone.start();
    const sound = i.id === state.instrumentId ? currentSound() : { ...DEFAULT_SOUND, ...i.fx };
    await player.audition(i, sound, demoNotes(i), state.project.bpm);
  } catch (e) { toast(e.message || 'Could not play that sound', true); }
}

// ---------------- Step 2: style ----------------
function renderGenres() {
  const q = $('genreSearch').value.trim().toLowerCase();
  const groups = GENRE_GROUPS.map((gr) => {
    const items = GENRES.filter((g) => g.group === gr && (!q || g.name.toLowerCase().includes(q) || g.desc.toLowerCase().includes(q) || gr.toLowerCase().includes(q)));
    if (!items.length) return null;
    return el('div', { class: 'genre-group' }, el('div', { class: 'g', text: gr }), el('div', { class: 'genre-chips' }, items.map((g) => el('button', {
      class: 'genre-chip' + (g.id === state.genreId ? ' active' : ''), title: g.desc, onclick: () => selectGenre(g.id),
    }, g.name))));
  }).filter(Boolean);
  $('genres').replaceChildren(...(groups.length ? groups : [el('p', { class: 'muted small', text: 'No styles match that search.' })]));
  const g = genre();
  $('genreDesc').textContent = `${g.desc} Usually ${g.bpm[0]}–${g.bpm[1]} BPM.`;
}

function selectGenre(id) {
  state.genreId = id;
  const g = genre();
  if (!state.stems.length) {
    state.project.genreId = id;
    state.project.scale = g.scale;
    state.project.bpm = Math.round((g.bpm[0] + g.bpm[1]) / 2);
    state.project.progression = null;
    renderTopbar();
  }
  // Suggest this style's usual instrument for the current category.
  const list = instrumentsInCategory(state.category);
  const def = Object.values(g.defaults).find((x) => list.some((i) => i.id === x));
  if (def && def !== state.instrumentId) selectInstrument(def);
  renderGenres();
  renderSliders();
  rt.options = [];
  renderOptions();
  markSteps();
  save();
}

function renderSliders() {
  const s = currentSound();
  const make = ([k, label]) => {
    const out = el('output', { text: Math.round(s[k] * 100) });
    const input = el('input', {
      type: 'range', min: '0', max: '100', step: '1', value: String(Math.round(s[k] * 100)), 'aria-label': label,
      oninput: (e) => {
        state.overrides[k] = Number(e.target.value) / 100;
        out.textContent = e.target.value;
        e.target.parentElement.classList.add('touched');
        if (player.previewVoice) player.previewVoice.setSettings(currentSound());
        save();
      },
    });
    return el('label', { class: 'slider' + (k in state.overrides ? ' touched' : '') }, el('span', { text: label }), input, out);
  };
  const list = state.showMore ? [...MAIN_SLIDERS, ...MORE_SLIDERS] : MAIN_SLIDERS;
  $('sliders').replaceChildren(...list.map(make));
  $('moreSound').textContent = state.showMore ? 'Fewer sound controls ▴' : 'More sound controls ▾';
}

// ---------------- Step 3: hum + wand ----------------
const mic = new MicRecorder();
const ticks = {};
// Plays a metronome tick at `time` and returns the samples played (the count-in measures latency with them).
function click(time, accent) {
  const T = window.Tone;
  const ctx = T.getContext().rawContext;
  const k = `${ctx.sampleRate}${accent ? 'a' : ''}`;
  if (!ticks[k]) {
    const data = makeTick(ctx.sampleRate, accent);
    const buf = ctx.createBuffer(1, data.length, ctx.sampleRate);
    buf.copyToChannel(data, 0);
    ticks[k] = { data, buf };
  }
  const src = ctx.createBufferSource();
  src.buffer = ticks[k].buf;
  T.connect(src, T.getDestination());
  src.onended = () => src.disconnect();
  src.start(time);
  return ticks[k].data;
}

// The count-in clicks come back through the mic when the speakers are on: their delay is this device's
// real round-trip latency. Saved per mic and output, used for this take and every later one.
function measureCountIn(clicks, spb) {
  if (spb < 0.4) return; // above 150 BPM a beat is shorter than a slow Bluetooth delay: can't tell beats apart
  const maxLag = Math.min(0.5, spb - 0.05);
  const from = clicks[0].t - 0.01;
  const rec = mic.slice(from, clicks[clicks.length - 1].t + maxLag + 0.03);
  const found = findDelay(rec, mic.sr, from, clicks, maxLag);
  rt.lastSync = found && { ms: Math.round(found.delay * 1000), score: Math.round(found.score * 100) / 100, ok: trustworthy(found) };
  if (rt.lastSync && rt.lastSync.ok) remember(mic.ctx, mic.stream, found.delay);
}

function renderHumTitle() {
  const role = inst().role;
  $('humTitle').textContent = role === 'drums' ? 'Beatbox or tap your beat' : role === 'sfx' ? 'Pick where the effect goes (humming optional)' : role === 'bass' ? 'Hum a bassline (or let the wand write one)' : 'Hum, whistle or sing your idea';
}

function setRecUi(stateName, label) {
  rt.rec = stateName;
  const b = $('recBtn');
  b.classList.toggle('armed', stateName === 'countin');
  b.classList.toggle('recording', stateName === 'recording');
  $('recLabel').textContent = label || (stateName === 'idle' ? 'Record' : stateName === 'analyzing' ? 'Listening…' : 'Stop');
}

async function onRecord() {
  const T = window.Tone;
  if (rt.rec === 'recording' && !state.metronome) { finishFree(); return; }
  if (rt.rec !== 'idle') return;
  try {
    await T.start();
    await mic.open();
  } catch (e) {
    toast(e.name === 'NotAllowedError' ? 'Microphone access was blocked. Allow it in the browser bar and try again.' : (e.message || 'Could not open the microphone'), true, 6000);
    return;
  }
  await player.stop();
  rt.playingOpt = -1;
  renderOptions();
  const bpm = state.project.bpm;
  const spb = 60 / bpm;
  if (!state.metronome) {
    mic.start();
    setRecUi('recording', 'Stop');
    toast('Recording. Click Stop when you finish.');
    return;
  }
  const bars = Number(state.recBars);
  const now = T.now() + 0.15;
  const winStart = now + 4 * spb;
  const winEnd = winStart + bars * 4 * spb;
  const countIn = [];
  for (let b = 0; b < 4; b++) countIn.push({ t: now + b * spb, ref: click(now + b * spb, b === 0) });
  for (let b = 0; b < bars * 4; b++) click(winStart + b * spb, b % 4 === 0);
  mic.start();
  setRecUi('countin', '4');
  if (state.playAlong && state.stems.length) player.playSong(state.project, state.stems, { startAt: winStart });
  const ctx = T.getContext();
  const tick = () => {
    const t = ctx.currentTime;
    if (t < winStart) { setRecUi('countin', String(Math.max(1, Math.ceil((winStart - t) / spb)))); requestAnimationFrame(tick); return; }
    if (t < winEnd) { setRecUi('recording', `${Math.ceil((winEnd - t) / spb)}`); requestAnimationFrame(tick); return; }
    setTimeout(() => {
      try { measureCountIn(countIn, spb); } catch (e) { /* keep the previous latency */ }
      // The take ends `latency` after the window, so wait until the mic has delivered that much.
      const wait = Math.max(0, winEnd + mic.latency().sec + 0.1 - ctx.currentTime);
      setTimeout(async () => {
        const samples = mic.stop(winStart, winEnd);
        if (state.playAlong) await player.stop();
        analyse(samples, mic.sr, { bars, aligned: true });
      }, wait * 1000);
    }, 180);
  };
  requestAnimationFrame(tick);
}

function finishFree() {
  const samples = mic.stop();
  analyse(samples, mic.sr, { aligned: false });
}

function analyse(samples, sr, { bars = null, aligned, fromTake = false }) {
  setRecUi('analyzing');
  setTimeout(() => {
    try {
      drawWave($('recWave'), samples);
      rt.sourceSamples = samples;
      rt.sourceSr = sr;
      if (!fromTake) saveTake(samples, sr, { kind: inst().role === "drums" ? "beats" : "melody", note: `${inst().name}, ${state.project.bpm} BPM` }).catch(() => {});
      const bps = state.project.bpm / 60;
      const role = inst().role;
      let notes;
      let kind;
      if (role === 'drums') {
        kind = 'beats';
        const hits = detectBeats(samples, sr);
        rt.debug = { kind: 'beats', sr, len: samples.length, hits };
        notes = hits.map((h) => ({ t: h.t * bps, d: 0.25, m: h.m, v: h.v }));
      } else {
        kind = 'melody';
        const mel = detectMelody(samples, sr);
        rt.debug = { kind: 'melody', sr, len: samples.length, notes: mel };
        notes = mel.map((n) => ({ t: n.start * bps, d: (n.end - n.start) * bps, m: n.midi, v: n.vel, bend: n.scoop || undefined, vib: n.vib || undefined }));
      }
      if (!aligned && notes.length) {
        const off = Math.floor(notes[0].t * 4) / 4;
        notes = notes.map((n) => ({ ...n, t: n.t - off }));
      }
      if (!notes.length) {
        rt.source = null;
        $('detectedText').textContent = role === 'drums' ? 'I couldn\'t hear any hits. Try sharper sounds like "b", "ts" and "k", closer to the mic.' : 'I couldn\'t hear a clear melody. Try humming louder and steadier, closer to the mic.';
        $('srcRoll').hidden = true;
        setRecUi('idle');
        return;
      }
      const end = Math.max(...notes.map((n) => n.t + n.d));
      const b = bars || Math.max(1, Math.min(8, Math.ceil(end / 4 - 0.05)));
      rt.source = { notes: notes.filter((n) => n.t < b * 4), bars: b };
      rt.sourceId++;
      rt.sourceKind = kind;
      let keyMsg = '';
      if (kind === 'melody' && !state.stems.length) {
        const k = detectKey(rt.source.notes);
        if (k && k.confident) {
          const g = genre();
          // Use the style's scale only when it is a full 7-note scale of the right mood; never a pentatonic box.
          const seven = !['minorPent', 'majorPent', 'blues'].includes(g.scale);
          state.project.key = k.root;
          state.project.scale = k.mode === 'major' ? (seven && !isMinorish(g.scale) ? g.scale : 'major') : (seven && isMinorish(g.scale) ? g.scale : 'minor');
          state.project.progression = null;
          renderTopbar();
          keyMsg = ` · key: ${NOTE_NAMES[k.root]} ${SCALE_LABELS[state.project.scale].toLowerCase()}`;
        } else if (k) keyMsg = ' · key unclear, kept the song key';
      }
      const tuning = rt.debug && rt.debug.notes && rt.debug.notes.tuning;
      const tuneMsg = tuning && Math.abs(tuning) >= 0.1 ? ` · you were ${Math.round(Math.abs(tuning) * 100)} cents ${tuning > 0 ? 'sharp' : 'flat'}, corrected` : '';
      if (kind === 'beats') {
        const c = (m) => notes.filter((n) => n.m === m).length;
        $('detectedText').textContent = `Heard ${notes.length} hits: ${c(36)} kicks, ${c(38)} snares, ${c(42) + c(46)} hats.`;
      } else {
        // Show what was actually sung (nearest notes), not a version squeezed into a scale.
        const names = rt.source.notes.slice(0, 12).map((n) => midiToName(Math.round(n.m))).join(' ');
        $('detectedText').textContent = `Heard ${rt.source.notes.length} notes: ${names}${rt.source.notes.length > 12 ? ' …' : ''}${keyMsg}${tuneMsg}`;
      }
      $('srcRoll').hidden = false;
      drawRoll($('srcRoll'), rt.source, '#ff4f8b', { drum: kind === 'beats' });
      $('hearRec').hidden = false;
      $('saveRec').hidden = false;
      $('clearRec').hidden = false;
      setRecUi('idle');
      markSteps();
      noteVoice(samples, aligned, kind);
      runWand(false);
    } catch (e) {
      console.error(e);
      setRecUi('idle');
      toast('Something went wrong while listening. Try again.', true);
    }
  }, 30);
}

async function hearRecording() {
  if (!rt.sourceSamples) return;
  const T = window.Tone;
  await T.start();
  await player.stop();
  const ctx = T.getContext().rawContext;
  const buf = ctx.createBuffer(1, rt.sourceSamples.length, rt.sourceSr);
  buf.copyToChannel(rt.sourceSamples, 0);
  const src = ctx.createBufferSource();
  src.buffer = buf;
  src.connect(ctx.destination);
  src.start();
}

// ---------------- Your voice as a stem ----------------
// Remembers how the recording lines up with the song, for "Keep my voice". Without a count-in the detected
// notes are moved to the start, so the recording skips the same stretch.
function noteVoice(samples, aligned, kind) {
  const p = state.project;
  const first = kind === 'beats' ? rt.debug.hits[0].t : rt.debug.notes[0].start;
  const bps = p.bpm / 60;
  rt.voice = {
    samples, kind, bpm: p.bpm, key: p.key, bars: rt.source.bars,
    skip: aligned ? 0 : Math.max(0, Math.floor(first * bps * 4) / 4 / bps),
    shape: rt.source.notes.map(({ t, d, m, v }) => ({ t, d, m, v })), // only drawn, never played
  };
  $('keepVoice').hidden = false;
}

async function keepVoice() {
  const v = rt.voice;
  if (!v) return;
  if (v.samples !== rt.sourceSamples) { toast('I couldn\'t hear anything in your last recording, so there is nothing to keep. Record it again.', true); return; }
  const take = await Promise.resolve(takeOf(v.samples)).catch(() => null);
  if (!take) { toast('This browser can\'t store recordings (private window?), so your voice can\'t be a stem here. You can still download it with "Save my recording".', true, 7000); return; }
  if (rt.voice !== v) return;
  const instrumentId = takeInstrumentId(take, v.skip);
  if (state.stems.some((s) => s.instrumentId === instrumentId)) { toast('This recording is already in your stems.'); return; }
  const beat = v.kind === 'beats';
  state.stems.push({
    id: newStemId(), name: beat ? 'Your beatbox' : 'Your voice', title: 'Recording', instrumentId, genreId: state.genreId, role: 'sfx',
    phrase: { bars: v.bars, notes: [{ t: 0, d: v.bars * 4, m: 60, v: 1 }] },
    sound: { ...DEFAULT_SOUND, bright: 0.9, space: 0.15, humanize: 0 }, sections: state.project.sections.map(() => true),
    muted: false, solo: false, seed: 1, color: STEM_COLORS[state.stems.length % STEM_COLORS.length], fromOption: null,
    voice: { kind: v.kind, bpm: v.bpm, key: v.key, shape: v.shape },
  });
  save(); renderStems(); markSteps(); restartIfPlaying();
  toast(`Added ${beat ? 'your beatbox' : 'your voice'} to your stems.`);
  requestAnimationFrame(() => celebrate(document.querySelector('#stems .stem:last-child')));
}

// A recording can't follow a new tempo or key yet, so its stem says when it no longer fits.
function voiceMismatch(s) {
  if (!s.voice || !isTake(s.instrumentId)) return '';
  if (missingTakes.has(s.instrumentId)) return 'recording not on this device';
  const p = state.project;
  if (s.voice.bpm !== p.bpm) return `recorded at ${s.voice.bpm} BPM, the song is at ${p.bpm}`;
  if (s.voice.kind !== 'beats' && s.voice.key !== p.key) return `sung in ${NOTE_NAMES[s.voice.key]}, the song is in ${NOTE_NAMES[p.key]}`;
  return '';
}
let voiceFit = null;
function checkVoiceStems() {
  const off = state.stems.map((s) => [s, voiceMismatch(s)]).filter(([, why]) => why);
  const now = off.map(([s, why]) => s.id + why).join();
  if (now === voiceFit) return;
  const started = voiceFit != null;
  voiceFit = now;
  if (!started) return;
  renderStems();
  if (off.length) toast(`${off[0][0].name}: ${off[0][1]}.${missingTakes.size ? '' : ' Recordings can\'t change tempo or key yet.'}`, true, 6000);
}

function clearRecording() {
  rt.voice = null; $('keepVoice').hidden = true;
  rt.source = null; rt.sourceKind = null; rt.sourceSamples = null;
  $('detectedText').textContent = 'Nothing recorded yet. You can also skip this and let the wand write something.';
  $('srcRoll').hidden = true; $('hearRec').hidden = true; $('saveRec').hidden = true; $('clearRec').hidden = true;
  drawWave($('recWave'), null);
  markSteps();
}

// Every press gives new ideas: the wand remembers what it showed for this sound, style and recording.
function wandContextKey(useSource) {
  return [state.instrumentId, state.genreId, state.project.key, state.project.scale, useSource ? rt.sourceId : 'none'].join('|');
}

function runWand() {
  rt.seed = Math.floor(Math.random() * 1e9);
  const i = inst();
  const btn = $('wandBtn');
  btn.classList.add('busy');
  setTimeout(() => {
    try {
      const useSource = rt.source && ((i.role === 'drums' && rt.sourceKind === 'beats') || (i.role !== 'drums' && rt.sourceKind === 'melody'));
      const key = wandContextKey(useSource);
      if (rt.wandKey !== key) { rt.wandKey = key; rt.wandHistory = []; rt.wandRound = 0; }
      rt.options = wandOptions({
        inst: i, genre: genre(), project: state.project, sound: currentSound(),
        source: useSource ? rt.source : null, sourceKind: rt.sourceKind,
        stems: state.stems, seed: rt.seed,
        bars: useSource ? rt.source.bars : state.project.sectionBars,
        history: rt.wandHistory, round: rt.wandRound,
      });
      rt.options.forEach((o) => rt.wandHistory.push({ title: o.title, fp: fingerprint(o.phrase.notes) }));
      if (rt.wandHistory.length > 60) rt.wandHistory.splice(0, rt.wandHistory.length - 60);
      rt.wandRound++;
      rt.playingOpt = -1;
      player.stop();
      renderOptions();
      $('rerollBtn').hidden = false;
      markSteps();
    } catch (e) {
      console.error(e);
      toast('The wand slipped. Try again.', true);
    } finally {
      btn.classList.remove('busy');
    }
  }, 120);
}

function renderOptions() {
  const box = $('options');
  if (!rt.options.length) { box.replaceChildren(); $('rerollBtn').hidden = true; return; }
  const i = inst();
  box.replaceChildren(...rt.options.map((o, idx) => {
    const canvas = el('canvas', { class: 'roll' });
    const kept = state.stems.some((s) => s.fromOption === `${rt.seed}:${idx}:${i.id}`);
    const card = el('div', { class: 'opt' + (rt.playingOpt === idx ? ' playing' : '') },
      el('div', { class: 't', text: o.title }),
      el('div', { class: 'd', text: o.desc }),
      canvas,
      el('div', { class: 'row' },
        el('button', { class: 'btn', onclick: () => previewOption(idx) }, rt.playingOpt === idx ? '■ Stop' : '▶ Preview'),
        el('button', { class: 'btn btn-keep' + (kept ? ' kept' : ''), onclick: () => keepOption(idx) }, kept ? '✓ Kept' : '+ Keep as stem')));
    requestAnimationFrame(() => drawRoll(canvas, o.phrase, i.role === 'drums' ? '#ffb35c' : '#b98cff', { drum: i.role === 'drums' }));
    return card;
  }));
}

async function previewOption(idx) {
  if (rt.playingOpt === idx) { await player.stop(); rt.playingOpt = -1; renderOptions(); return; }
  const o = rt.options[idx];
  rt.playingOpt = idx;
  renderOptions();
  try { window.Tone.start(); } catch (e) { /* below */ }
  const slow = setTimeout(() => toast("Loading the instrument sounds (first time only)…"), 900);
  try {
    await player.preview({ phrase: o.phrase, inst: inst(), sound: currentSound(), project: state.project, stems: state.withSong ? state.stems : [], withSong: state.withSong, genreId: state.genreId, seed: rt.seed });
    clearTimeout(slow);
    rt.playingOpt = idx;
    renderOptions();
  } catch (e) {
    clearTimeout(slow);
    rt.playingOpt = -1;
    renderOptions();
    toast(e.message || 'Could not play the preview', true);
  }
}

function keepOption(idx) {
  const o = rt.options[idx];
  const i = inst();
  const tag = `${rt.seed}:${idx}:${i.id}`;
  if (state.stems.some((s) => s.fromOption === tag)) { toast('Already in your stems.'); return; }
  const stem = {
    id: 's' + Date.now().toString(36) + Math.random().toString(36).slice(2, 5),
    name: i.name, title: o.title, instrumentId: i.id, genreId: state.genreId, role: i.role,
    phrase: JSON.parse(JSON.stringify(o.phrase)), sound: currentSound(), sections: state.project.sections.map(() => true),
    muted: false, solo: false, seed: Math.floor(Math.random() * 1e6), color: STEM_COLORS[state.stems.length % STEM_COLORS.length], fromOption: tag,
  };
  if (o.progression && !state.project.progression) state.project.progression = o.progression;
  if (!state.stems.length) state.project.genreId = state.genreId;
  state.stems.push(stem);
  save();
  renderOptions();
  renderStems();
  markSteps();
  toast(`Added "${o.title}" (${i.name}) to your stems.`);
  requestAnimationFrame(() => celebrate(document.querySelector("#stems .stem:last-child")));
}

// ---------------- Step 4: stems ----------------
function renderTimelineHead() {
  const secs = state.project.sections;
  document.documentElement.style.setProperty('--secs', secs.length);
  $('timelineHead').replaceChildren(
    el('div', {}, ''),
    ...secs.map((s) => el('div', { class: 'sec', text: `${s} · ${state.project.sectionBars} bars` })),
    el('div', {}, ''),
    el('div', { class: 'playhead-track' }, el('div', { class: 'playhead', id: 'playhead', style: 'left:0%' })),
  );
}

function renderStems() {
  renderTimelineHead();
  const box = $('stems');
  if (!state.stems.length) {
    box.replaceChildren(el('div', { class: 'empty' }, 'No stems yet. Use the magic wand, then press "Keep as stem" on the ideas you like.'));
    return;
  }
  box.replaceChildren(...state.stems.map((s, idx) => {
    const i = instrumentById(s.instrumentId);
    const g = genreById(s.genreId);
    const cells = state.project.sections.map((name, k) => {
      const cv = el('canvas');
      const b = el('button', {
        class: 'sec-cell' + (s.sections[k] ? ' on' : ''), title: `${s.sections[k] ? 'Turn off' : 'Turn on'} in ${name}`,
        onclick: () => { s.sections[k] = !s.sections[k]; save(); renderStems(); restartIfPlaying(); },
      }, cv);
      if (s.sections[k]) requestAnimationFrame(() => drawRoll(cv, s.voice ? { bars: s.phrase.bars, notes: s.voice.shape } : s.phrase, s.color, { drum: i.role === 'drums' || s.voice?.kind === 'beats', beats: state.project.sectionBars * 4, faint: true }));
      return b;
    });
    const row = el('div', { class: 'stem', style: `--c:${s.color}` },
      el('div', { class: 'info' }, el('div', { class: 't', text: s.name }), el('div', { class: 's', text: `${s.title} · ${voiceMismatch(s) || (s.voice ? `${s.voice.bpm} BPM` : g.name)}` })),
      ...cells,
      el('div', { class: 'ctl' },
        el('button', { class: 'tog', title: 'Play this stem on its own', onclick: () => playStem(s) }, rt.playingStem === s.id ? '■' : '▶'),
        el('button', { class: 'tog' + (s.muted ? ' on-m' : ''), title: 'Mute', onclick: () => { s.muted = !s.muted; save(); renderStems(); restartIfPlaying(); } }, 'M'),
        el('button', { class: 'tog' + (s.solo ? ' on-s' : ''), title: 'Solo', onclick: () => { s.solo = !s.solo; save(); renderStems(); restartIfPlaying(); } }, 'S'),
        el('input', { class: 'vol', type: 'range', min: '0', max: '100', value: String(Math.round((s.sound.volume ?? 0.8) * 100)), title: 'Volume', oninput: (e) => { s.sound.volume = e.target.value / 100; player.setStemSound(s.id, s.sound); save(); } }),
        el('button', { class: 'tog', title: 'Sound settings and more', onclick: () => { rt.openStem = rt.openStem === s.id ? null : s.id; renderStems(); } }, '⚙'),
        el('button', { class: 'tog', title: 'Delete stem', onclick: () => deleteStem(idx) }, '✕')),
      rt.openStem === s.id ? stemExtra(s, i) : null);
    return row;
  }));
}

function stemExtra(s, i) {
  const sl = [...MAIN_SLIDERS, ...MORE_SLIDERS].map(([k, label]) => {
    const out = el('output', { text: Math.round((s.sound[k] ?? 0) * 100) });
    return el('label', { class: 'slider' }, el('span', { text: label }), el('input', {
      type: 'range', min: '0', max: '100', value: String(Math.round((s.sound[k] ?? 0) * 100)),
      oninput: (e) => { s.sound[k] = e.target.value / 100; out.textContent = e.target.value; player.setStemSound(s.id, s.sound); save(); },
    }), out);
  });
  const transpose = (n) => {
    if (i.role === 'drums' || i.role === 'sfx') return;
    s.phrase.notes.forEach((x) => { x.m += n; });
    save(); renderStems(); restartIfPlaying();
  };
  return el('div', { class: 'stem-extra' }, ...sl,
    el('div', { class: 'ctl', style: 'justify-content:flex-start' },
      i.role !== 'drums' && i.role !== 'sfx' ? el('button', { class: 'btn small', onclick: () => transpose(-12) }, 'Octave −') : null,
      i.role !== 'drums' && i.role !== 'sfx' ? el('button', { class: 'btn small', onclick: () => transpose(12) }, 'Octave +') : null,
      el('button', { class: 'btn small', onclick: () => duplicateStem(s) }, 'Duplicate'),
      el('button', { class: 'btn small', onclick: () => exportMidi([s]) }, '⬇ MIDI'),
      el('button', { class: 'btn small', onclick: () => exportStemWav(s) }, '⬇ WAV')));
}

function duplicateStem(s) {
  const c = JSON.parse(JSON.stringify(s));
  c.id = 's' + Date.now().toString(36) + Math.random().toString(36).slice(2, 5);
  c.color = STEM_COLORS[state.stems.length % STEM_COLORS.length];
  c.fromOption = null;
  state.stems.push(c);
  save(); renderStems();
}

function deleteStem(idx) {
  const s = state.stems[idx];
  state.stems.splice(idx, 1);
  if (!state.stems.length) state.project.progression = null;
  save(); renderStems(); renderOptions(); markSteps(); restartIfPlaying();
  toast(`Deleted ${s.name}.`);
}

async function playStem(s) {
  if (rt.playingStem === s.id) { await player.stop(); return; }
  try { window.Tone.start(); } catch (e) { /* below */ }
  const slow = setTimeout(() => toast("Loading the instrument sounds (first time only)…"), 900);
  await player.preview({ phrase: s.phrase, inst: instrumentById(s.instrumentId), sound: s.sound, project: state.project, stems: [], withSong: false, genreId: s.genreId, seed: s.seed });
  clearTimeout(slow);
  rt.playingStem = s.id;
  renderStems();
}

// The first play downloads every instrument's samples, which can take a while on a slow connection.
// Show that it's loading, ignore extra presses meanwhile, and wake the audio inside the click itself
// (iPhone and some browsers only allow sound to start from a direct tap).
let songLoading = false;
async function toggleSong() {
  if (songLoading) { toast('Still loading the sounds, one moment…'); return; }
  if (player.mode === 'song') { await player.stop(); return; }
  if (!state.stems.length) { toast('Keep at least one idea as a stem first.'); return; }
  try { window.Tone.start(); } catch (e) { /* started below */ }
  const b = $('playSong');
  songLoading = true;
  b.classList.add('loading');
  b.textContent = '⏳ Loading…';
  const slow = setTimeout(() => toast('Loading the instrument sounds. The first time can take a few seconds; after that it\'s instant.', false, 6000), 900);
  try {
    await player.playSong(state.project, state.stems);
    if (window.Tone.getContext().state !== 'running') toast('The browser blocked the sound. Click anywhere on the page, then press Play again.', true, 7000);
  } catch (e) {
    toast(e.message || 'Could not play the song', true);
  } finally {
    clearTimeout(slow);
    songLoading = false;
    b.classList.remove('loading');
    if (player.mode !== 'song') b.textContent = '▶ Play song';
  }
}

let restartTimer;
function restartIfPlaying() {
  if (player.mode !== 'song') return;
  clearTimeout(restartTimer);
  restartTimer = setTimeout(() => {
    const pos = player.positionBeats() || 0;
    player.playSong(state.project, state.stems, { fromBeat: pos % songBeats(state.project) });
  }, 120);
}

// ---------------- Prompt studio ----------------
function newStemId() { return 's' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6); }

async function buildFromPrompt(text, { again = false } = {}) {
  text = (text || '').trim();
  if (!text) { toast('Type an idea first, or tap one of the examples.'); return; }
  try { window.Tone.start(); } catch (e) { /* started again when it plays */ } // inside the click: browsers only allow sound from a tap
  if (again && rt.lastBuild) undoBuild(true);
  // A new idea makes a new song (the old one is saved as a version and Undo brings it back), unless the
  // prompt asks to add to what is there.
  const adding = state.stems.length > 0 && /\b(add|also|plus|layer|on top|with my|to my)\b/i.test(text);
  const btns = [$('promptBuild'), $('songBuild')];
  btns.forEach((b) => b.classList.add('busy'));
  try {
    await player.stop();
    const before = { project: JSON.parse(JSON.stringify(state.project)), stemCount: state.stems.length, stems: JSON.parse(JSON.stringify(state.stems)), replaced: !adding && state.stems.length > 0 };
    if (before.replaced) await saveVersion(songNow(), `Before building: ${text.slice(0, 50)}`, { auto: true }).catch(() => {});
    const res = composeFromPrompt(text, {
      project: state.project, stems: adding ? state.stems : [], source: rt.source, sourceKind: rt.sourceKind,
      fallbackGenreId: state.genreId, seed: Math.floor(Math.random() * 1e9),
    });
    if (!res.stems.length) { toast('I couldn\'t build anything from that. Try naming an instrument or a style.', true); return; }
    Object.assign(state.project, res.project);
    if (genreById(res.style.id)) state.genreId = res.style.id;
    if (before.replaced) state.stems = [];
    const ids = [];
    res.stems.forEach((s) => {
      const stem = {
        ...s, id: newStemId(), muted: false, solo: false, fromOption: null,
        sections: state.project.sections.map((name) => { const k = SECTION_NAMES.indexOf(name); return k >= 0 ? !!s.sections[k] : true; }),
        color: STEM_COLORS[state.stems.length % STEM_COLORS.length],
      };
      state.stems.push(stem);
      ids.push(stem.id);
      const i = instrumentById(stem.instrumentId);
      if (i.src.type === 'sf') loadSoundfont(i.src, i.range).catch(() => {});
      if (i.src.type === 'deep') loadSampleSet(i.src.dir).catch(() => {});
    });
    rt.lastBuild = { text, ids, before };
    $('promptUnderstood').textContent = `Built ${ids.length} stem${ids.length > 1 ? 's' : ''}: ${describeSpec(res.spec, res.style, state.project)}`;
    $('promptResult').hidden = false;
    save(); renderAll();
    toast(before.replaced ? 'Built a new song from your idea. Playing it now (your previous song is in Versions, or press Undo).' : before.stemCount ? 'Added to your song. Playing it now.' : 'Built your song. Playing it now.');
    flushSave();
    saveVersion(songNow(), `Built from prompt: ${text.slice(0, 60)}`, { auto: true }).catch(() => {});
    setTimeout(() => celebrate($('songBuild')), 50);
    $('panel4').scrollIntoView({ behavior: 'smooth', block: 'start' });
    // Let it be heard straight away.
    if (player.mode !== 'song') setTimeout(() => toggleSong(), 0);
  } catch (e) {
    console.error(e);
    toast('Something went wrong building that. Try rewording it.', true);
  } finally {
    btns.forEach((b) => b.classList.remove('busy'));
  }
}

function undoBuild(quiet = false) {
  const b = rt.lastBuild;
  if (!b) return;
  if (b.before.replaced) { state.stems = b.before.stems; state.project = b.before.project; }
  else {
    state.stems = state.stems.filter((s) => !b.ids.includes(s.id));
    if (!state.stems.length || b.before.stemCount === 0) state.project = b.before.project;
  }
  rt.lastBuild = null;
  if (!quiet) { $('promptResult').hidden = true; save(); renderAll(); toast('Removed what the prompt built.'); }
}

function renderPromptExamples() {
  $('promptExamples').replaceChildren(...PROMPT_EXAMPLES.map((ex) => el('button', { onclick: () => { $('promptText').value = ex; $('promptText').focus(); } }, ex)));
}

// ---------------- Top bar ----------------
function renderTopbar() {
  const p = state.project;
  $('projectName').value = p.name;
  $('bpm').value = p.bpm;
  $('key').replaceChildren(...NOTE_NAMES.map((n, i) => el('option', { value: String(i), selected: i === p.key }, n)));
  $('scale').replaceChildren(...Object.keys(SCALES).map((s) => el('option', { value: s, selected: s === p.scale }, SCALE_LABELS[s])));
  $('sectionBars').value = String(p.sectionBars);
}

function changeKey(newKey) {
  const p = state.project;
  let diff = mod(newKey - p.key, 12);
  if (diff > 6) diff -= 12;
  state.stems.forEach((s) => { if (!['drums', 'sfx'].includes(s.role)) s.phrase.notes.forEach((n) => { n.m += diff; }); });
  if (rt.source && rt.sourceKind === 'melody') rt.source.notes.forEach((n) => { n.m += diff; });
  p.key = newKey;
  save(); renderStems(); restartIfPlaying();
}

function changeScale(scale) {
  const p = state.project;
  p.scale = scale;
  p.progression = null;
  state.stems.forEach((s) => { if (!['drums', 'sfx'].includes(s.role)) s.phrase.notes.forEach((n) => { n.m = snapToScale(n.m, p.key, scale); }); });
  save(); renderStems(); restartIfPlaying();
}

function markSteps() {
  const done = { 1: true, 2: true, 3: !!(rt.source || rt.options.length), 4: state.stems.length > 0 };
  let active = !rt.options.length ? 3 : 4;
  if (!state.stems.length && !rt.options.length && !rt.source) active = 3;
  document.querySelectorAll('.step-pill').forEach((b) => {
    const n = Number(b.dataset.step);
    b.classList.toggle('done', !!done[n]);
    b.classList.toggle('active', n === active);
  });
}

// ---------------- Files and export ----------------
function exportMidi(stems = state.stems) {
  if (stems.length && stems.every((s) => isTake(s.instrumentId))) { toast('A voice recording has no notes to put in a MIDI file. Export it as WAV instead.'); return; }
  stems = stems.filter((s) => !isTake(s.instrumentId));
  if (!stems.length) { toast('Nothing to export yet.'); return; }
  let ch = 0;
  const tracks = stems.map((s) => {
    const i = instrumentById(s.instrumentId);
    const isDrum = i.role === 'drums';
    const channel = isDrum ? 9 : ch;
    if (!isDrum) ch = ch === 8 ? 10 : (ch + 1) % 16;
    const clean = { ...s, sound: { ...s.sound, humanize: 0 }, muted: false, solo: false };
    const single = stems.length === 1;
    const notes = single ? stemEvents(clean, state.project, { song: false }) : stemEvents(clean, state.project, { song: true });
    return { name: `${s.name} - ${s.title}`, channel, program: i.program ?? 0, notes };
  });
  const bytes = buildMidi(tracks, state.project.bpm);
  downloadBytes(bytes, `${safeName(state.project.name)}${stems.length === 1 ? '-' + safeName(stems[0].name) : ''}.mid`, 'audio/midi');
  toast('MIDI downloaded. Drag it into FL Studio.');
}

const safeName = (s) => (s || 'humwave').replace(/[^\w\- ]+/g, '').trim().replace(/\s+/g, '-').toLowerCase() || 'humwave';

async function exportSongWav() {
  if (!state.stems.length) { toast('Nothing to export yet.'); return; }
  const secs = Math.round((songBeats(state.project) * 60) / state.project.bpm);
  toast(`Rendering your song… this takes about ${secs} seconds.`, false, 120000);
  try {
    await player.stop();
    const buf = await renderAudio(state.project, state.stems, { song: true, trim: true });
    downloadBytes(encodeWav(buf), `${safeName(state.project.name)}.wav`, 'audio/wav');
    toast('Song WAV downloaded.');
  } catch (e) { console.error(e); toast('Rendering failed: ' + (e.message || e), true); }
}

async function exportStemWav(s) {
  toast(`Rendering ${s.name}…`, false, 60000);
  try {
    await player.stop();
    const buf = await renderAudio(state.project, [{ ...s, muted: false, solo: false }], { song: true });
    downloadBytes(encodeWav(buf), `${safeName(state.project.name)}-${safeName(s.name)}.wav`, 'audio/wav');
    toast(`${s.name} WAV downloaded.`);
  } catch (e) { console.error(e); toast('Rendering failed: ' + (e.message || e), true); }
}

async function exportAllStemWavs() {
  for (const s of state.stems) await exportStemWav(s);
}

async function saveProjectFile() {
  const recordings = await packRecordings(state.stems); // left out of the file when there are none
  const data = JSON.stringify({ app: 'humwave', version: 1, project: state.project, stems: state.stems, recordings }, null, 1);
  downloadBytes(new TextEncoder().encode(data), `${safeName(state.project.name)}.humwave.json`, 'application/json');
  toast('Project file saved. Send it to your friend, or open it here later.');
}

async function openProjectFile(file) {
  try {
    const data = JSON.parse(await file.text());
    if (!data.project || !Array.isArray(data.stems)) throw new Error('not a Humwave project');
    await versionBefore("Before opening a project file");
    await player.stop();
    state.project = { ...defaultState().project, ...data.project };
    state.stems = data.stems;
    state.genreId = state.project.genreId || state.genreId;
    save(); renderAll();
    toast(`Opened "${state.project.name}".`);
  } catch (e) { toast('That file isn\'t a Humwave project.', true); }
}

async function newProject() {
  await versionBefore("Before starting a new project");
  await player.stop();
  const keep = { category: state.category, instrumentId: state.instrumentId, genreId: state.genreId, viz: state.viz };
  Object.assign(state, defaultState(), keep);
  const g = genre();
  state.project.genreId = g.id; state.project.scale = g.scale; state.project.bpm = Math.round((g.bpm[0] + g.bpm[1]) / 2);
  clearRecording();
  rt.options = [];
  save(); renderAll();
  toast("New project. Your previous song is in Versions, and Ctrl+Z brings it back.");
}

// ---------------- FL Studio dialog ----------------
function renderMidiOutputs() {
  const outs = midiOut.outputs();
  const sel = $('midiOutSel');
  sel.replaceChildren(...(outs.length ? outs.map((o) => el('option', { value: o.id, selected: midiOut.output && midiOut.output.id === o.id }, o.name)) : [el('option', { value: '' }, 'No MIDI outputs found. Is loopMIDI running?')]));
  if (outs.length && !midiOut.output) midiOut.select(outs[0].id);
  $('midiMsg').textContent = midiOut.error || (outs.length ? `${outs.length} MIDI output${outs.length > 1 ? 's' : ''} found.` : '');
  $('flDot').classList.toggle('on', midiOut.enabled && !!midiOut.output);
}

// ---------------- Drawing ----------------
const DRUM_ROWS = [49, 51, 46, 42, 44, 70, 54, 56, 39, 37, 38, 40, 48, 50, 47, 45, 43, 41, 63, 62, 64, 36, 35];

function setupCanvas(cv) {
  const dpr = window.devicePixelRatio || 1;
  const w = cv.clientWidth || 300;
  const h = cv.clientHeight || 60;
  cv.width = Math.round(w * dpr);
  cv.height = Math.round(h * dpr);
  const c = cv.getContext('2d');
  c.setTransform(dpr, 0, 0, dpr, 0, 0);
  c.clearRect(0, 0, w, h);
  return { c, w, h };
}

function drawRoll(cv, phrase, color, opts = {}) {
  if (!cv.isConnected) return;
  const { c, w, h } = setupCanvas(cv);
  const loopLen = Math.max(1, phrase.bars) * 4;
  const beats = opts.beats || loopLen;
  for (let b = 0; b <= beats; b++) {
    c.fillStyle = b % 4 === 0 ? 'rgba(255,255,255,0.09)' : 'rgba(255,255,255,0.035)';
    c.fillRect((b / beats) * w, 0, 1, h);
  }
  const notes = [];
  for (let off = 0; off < beats; off += loopLen) phrase.notes.forEach((n) => { if (n.t + off < beats) notes.push({ ...n, t: n.t + off }); });
  if (!notes.length) return;
  let rowOf;
  let rows;
  if (opts.drum) {
    const used = DRUM_ROWS.filter((m) => notes.some((n) => n.m === m));
    const extra = [...new Set(notes.map((n) => n.m))].filter((m) => !used.includes(m));
    const order = [...used, ...extra];
    rows = order.length;
    rowOf = (m) => order.indexOf(m);
  } else {
    const ms = notes.map((n) => Math.round(n.m));
    const lo = Math.min(...ms) - 1;
    const hi = Math.max(...ms) + 1;
    rows = hi - lo + 1;
    rowOf = (m) => hi - Math.round(m);
  }
  const rh = Math.max(2, Math.min(8, (h - 6) / rows));
  const top = (h - rh * rows) / 2;
  c.fillStyle = color;
  c.shadowColor = color;
  c.shadowBlur = opts.faint ? 0 : 6;
  notes.forEach((n) => {
    const x = (n.t / beats) * w;
    const nw = Math.max(2, (n.d / beats) * w - 1);
    c.globalAlpha = opts.faint ? 0.75 : 0.45 + n.v * 0.55;
    c.fillRect(x, top + rowOf(n.m) * rh, opts.drum ? Math.max(2, Math.min(nw, 4)) : nw, Math.max(1.5, rh - 1));
  });
  c.globalAlpha = 1;
  c.shadowBlur = 0;
}

function drawWave(cv, samples) {
  const { c, w, h } = setupCanvas(cv);
  if (!samples || !samples.length) return;
  const step = Math.max(1, Math.floor(samples.length / w));
  let peak = 0.0001;
  for (let i = 0; i < samples.length; i += 16) peak = Math.max(peak, Math.abs(samples[i]));
  c.fillStyle = '#ff4f8b';
  for (let x = 0; x < w; x++) {
    let m = 0;
    for (let j = 0; j < step; j += 4) m = Math.max(m, Math.abs(samples[x * step + j] || 0));
    const bh = (m / peak) * (h / 2 - 2);
    c.fillRect(x, h / 2 - bh, 1, bh * 2 || 1);
  }
}

// Live visuals (the VFX strip).
const particles = [];
function vizLoop() {
  const cv = $('viz');
  const dpr = window.devicePixelRatio || 1;
  const w = cv.clientWidth;
  const h = cv.clientHeight;
  if (cv.width !== Math.round(w * dpr) || cv.height !== Math.round(h * dpr)) { cv.width = Math.round(w * dpr); cv.height = Math.round(h * dpr); }
  const c = cv.getContext('2d');
  c.setTransform(dpr, 0, 0, dpr, 0, 0);
  c.fillStyle = 'rgba(5,6,10,0.32)';
  c.fillRect(0, 0, w, h);
  const m = player._master;
  const t = performance.now() / 1000;
  let fft = null;
  let wave = null;
  if (m) { fft = m.fft.getValue(); wave = m.wave.getValue(); }
  const bins = 64;
  const level = (i) => {
    if (!fft) return 0.04 + 0.03 * Math.sin(t * 1.5 + i * 0.4);
    const v = fft[Math.floor(i * (fft.length / 2) / bins)];
    return Math.max(0, Math.min(1, (v + 100) / 70));
  };
  let energy = 0;
  for (let i = 0; i < bins; i++) energy += level(i);
  energy /= bins;
  const grad = c.createLinearGradient(0, 0, w, 0);
  grad.addColorStop(0, '#5ef2ff');
  grad.addColorStop(0.55, '#b98cff');
  grad.addColorStop(1, '#ff4f8b');
  if (state.viz === 'bars') {
    const bw = w / bins;
    c.fillStyle = grad;
    for (let i = 0; i < bins; i++) {
      const v = level(i) * h * 0.9;
      c.fillRect(i * bw + 1, h / 2 - v / 2, bw - 2, v);
    }
  } else if (state.viz === 'wave') {
    c.strokeStyle = grad;
    c.lineWidth = 2;
    c.shadowColor = '#5ef2ff';
    c.shadowBlur = 12;
    c.beginPath();
    for (let x = 0; x < w; x++) {
      const v = wave ? wave[Math.floor((x / w) * wave.length)] : Math.sin(x * 0.03 + t * 2) * 0.05;
      const y = h / 2 + v * h * 0.45;
      if (x === 0) c.moveTo(x, y); else c.lineTo(x, y);
    }
    c.stroke();
    c.shadowBlur = 0;
  } else if (state.viz === 'particles') {
    const n = Math.floor(energy * 18) + (Math.random() < 0.3 ? 1 : 0);
    for (let i = 0; i < n && particles.length < 500; i++) {
      const hue = 180 + Math.random() * 160;
      particles.push({ x: w / 2 + (Math.random() - 0.5) * w * 0.3, y: h / 2, vx: (Math.random() - 0.5) * (2 + energy * 10), vy: (Math.random() - 0.5) * (2 + energy * 8), life: 1, hue });
    }
    for (let i = particles.length - 1; i >= 0; i--) {
      const p = particles[i];
      p.x += p.vx; p.y += p.vy; p.life -= 0.012;
      if (p.life <= 0 || p.x < 0 || p.x > w || p.y < 0 || p.y > h) { particles.splice(i, 1); continue; }
      c.fillStyle = `hsla(${p.hue},100%,70%,${p.life})`;
      c.fillRect(p.x, p.y, 2 + energy * 3, 2 + energy * 3);
    }
  } else {
    const cx = w / 2;
    const cy = h / 2;
    const base = Math.min(w, h) * 0.22;
    c.lineWidth = 2;
    for (let i = 0; i < bins; i++) {
      const a = (i / bins) * Math.PI * 2 + t * 0.3;
      const r1 = base;
      const r2 = base + level(i) * Math.min(w, h) * 0.3;
      c.strokeStyle = `hsl(${180 + (i / bins) * 160},100%,65%)`;
      c.beginPath();
      c.moveTo(cx + Math.cos(a) * r1, cy + Math.sin(a) * r1);
      c.lineTo(cx + Math.cos(a) * r2, cy + Math.sin(a) * r2);
      c.stroke();
    }
  }
  // Playhead and live level meter.
  const ph = $('playhead');
  const pos = player.positionBeats();
  if (ph) ph.style.left = pos != null && player.mode === 'song' ? `${((pos % songBeats(state.project)) / songBeats(state.project)) * 100}%` : '0%';
  requestAnimationFrame(vizLoop);
}

// ---------------- Wiring ----------------
function renderAll() {
  renderTopbar();
  renderCategories();
  renderInstruments();
  renderGenres();
  renderSliders();
  renderHumTitle();
  renderOptions();
  renderStems();
  markSteps();
  $('describe').value = state.describe;
  $('recBars').value = String(state.recBars);
  $('metronome').checked = state.metronome;
  $('playAlong').checked = state.playAlong;
  $('withSong').checked = state.withSong;
  document.querySelectorAll('[data-viz]').forEach((b) => b.classList.toggle('active', b.dataset.viz === state.viz));
  $('vizStrip').classList.toggle('big', !!state.bigViz);
  $('vizBig').classList.toggle('active', !!state.bigViz);
}

function wire() {
  player.onstate = (mode) => {
    const b = $('playSong');
    b.classList.toggle('playing', mode === 'song');
    b.textContent = mode === 'song' ? '■ Stop' : (songLoading ? '⏳ Loading…' : '▶ Play song');
    if (mode !== 'preview') {
      if (rt.playingOpt !== -1) { rt.playingOpt = -1; renderOptions(); }
      if (rt.playingStem) { rt.playingStem = null; renderStems(); }
    }
  };
  $('playSong').onclick = toggleSong;
  $('projectName').oninput = (e) => { state.project.name = e.target.value; save(); };
  $('bpm').onchange = (e) => { state.project.bpm = Math.max(50, Math.min(220, Number(e.target.value) || 100)); e.target.value = state.project.bpm; save(); restartIfPlaying(); };
  $('key').onchange = (e) => changeKey(Number(e.target.value));
  $('scale').onchange = (e) => changeScale(e.target.value);
  $('sectionBars').onchange = (e) => { state.project.sectionBars = Number(e.target.value); save(); renderStems(); restartIfPlaying(); };
  $('genreSearch').oninput = renderGenres;
  let descTimer;
  $('describe').oninput = (e) => { state.describe = e.target.value; clearTimeout(descTimer); descTimer = setTimeout(() => { renderSliders(); save(); }, 250); };
  $('moreSound').onclick = () => { state.showMore = !state.showMore; renderSliders(); save(); };
  $('recBtn').onclick = onRecord;
  $('recBars').onchange = (e) => { state.recBars = Number(e.target.value); save(); };
  $('metronome').onchange = (e) => { state.metronome = e.target.checked; save(); };
  $('playAlong').onchange = (e) => { state.playAlong = e.target.checked; save(); };
  $('withSong').onchange = (e) => { state.withSong = e.target.checked; save(); };
  $('uploadBtn').onclick = () => $('uploadFile').click();
  $('uploadFile').onchange = async (e) => {
    const f = e.target.files[0];
    e.target.value = '';
    if (!f) return;
    try {
      await window.Tone.start();
      const { samples, sr } = await decodeFile(f);
      analyse(samples.length > sr * 30 ? samples.slice(0, sr * 30) : samples, sr, { aligned: false });
    } catch (err) { toast('Couldn\'t read that audio file.', true); }
  };
  $('hearRec').onclick = hearRecording;
  $('saveRec').onclick = () => {
    if (!rt.sourceSamples) return;
    const ctx = window.Tone.getContext().rawContext;
    const buf = ctx.createBuffer(1, rt.sourceSamples.length, rt.sourceSr);
    buf.copyToChannel(rt.sourceSamples, 0);
    const kind = rt.sourceKind === 'beats' ? 'beatbox' : 'hum';
    downloadBytes(encodeWav(buf), `humwave-${kind}-${state.project.bpm}bpm-${Date.now().toString(36)}.wav`, 'audio/wav');
  };
  $('clearRec').onclick = clearRecording;
  $('hearRec').after(el('button', { id: 'keepVoice', class: 'btn small', hidden: true, title: 'Put the recording itself in your song, next to the instruments', onclick: keepVoice }, '＋ Keep my voice'));
  window.addEventListener('humwave:take-missing', checkVoiceStems);
  $('promptBuild').onclick = () => buildFromPrompt($('promptText').value);
  $('songBuild').onclick = () => {
    const typed = $('promptText').value.trim();
    buildFromPrompt(typed ? `full instrumental, ${typed}` : `full instrumental, ${genre().name}`);
  };
  $('promptText').addEventListener('keydown', (e) => { if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) buildFromPrompt($('promptText').value); });
  $('promptAgain').onclick = () => rt.lastBuild && buildFromPrompt(rt.lastBuild.text, { again: true });
  $('promptUndo').onclick = () => undoBuild();
  renderPromptExamples();
  $('wandBtn').onclick = () => runWand(false);
  $('rerollBtn').onclick = () => runWand(true);
  $('exportMidiBtn').onclick = () => exportMidi();
  $('exportWavBtn').onclick = exportSongWav;
  document.querySelectorAll('.step-pill').forEach((b) => {
    b.onclick = () => {
      const p = document.querySelector(`.panel[data-step="${b.dataset.step}"]`);
      p.scrollIntoView({ behavior: 'smooth', block: 'center' });
      p.classList.add('focus');
      setTimeout(() => p.classList.remove('focus'), 1200);
    };
  });
  document.querySelectorAll('[data-viz]').forEach((b) => { b.onclick = () => { state.viz = b.dataset.viz; save(); renderAll(); }; });
  $('vizBig').onclick = () => { state.bigViz = !state.bigViz; save(); renderAll(); };
  // File menu
  $('fileMenuBtn').onclick = (e) => { e.stopPropagation(); $('fileMenu').hidden = !$('fileMenu').hidden; };
  document.addEventListener('click', () => { $('fileMenu').hidden = true; });
  $('fileMenu').onclick = (e) => {
    const act = e.target.dataset.act;
    if (!act) return;
    $('fileMenu').hidden = true;
    if (act === 'new') newProject();
    if (act === 'save') saveProjectFile();
    if (act === 'open') $('openFile').click();
    if (act === 'wav') exportSongWav();
    if (act === 'stemwavs') exportAllStemWavs();
    if (act === 'midi') exportMidi();
  };
  $('openFile').onchange = (e) => { const f = e.target.files[0]; e.target.value = ''; if (f) unpackRecordings(f).then(openProjectFile); };
  // FL Studio
  $('flBtn').onclick = () => { $('flDialog').hidden = false; renderMidiOutputs(); };
  $('flClose').onclick = () => { $('flDialog').hidden = true; };
  $('flDialog').onclick = (e) => { if (e.target.id === 'flDialog') $('flDialog').hidden = true; };
  $('flMidi').onclick = () => exportMidi();
  $('midiConnect').onclick = async () => { await midiOut.init(); midiOut.onchange = renderMidiOutputs; renderMidiOutputs(); };
  $('midiOutSel').onchange = (e) => { midiOut.select(e.target.value); renderMidiOutputs(); };
  $('midiLive').onchange = (e) => {
    midiOut.enabled = e.target.checked;
    if (midiOut.enabled && !midiOut.output) { $('midiMsg').textContent = 'Click Connect and pick an output first.'; }
    renderMidiOutputs();
  };
  $('midiMute').onchange = (e) => { midiOut.muteApp = e.target.checked; };
  // Undo, redo, versions
  $("undoBtn").onclick = doUndo;
  $("redoBtn").onclick = doRedo;
  $("versionsBtn").onclick = () => { $("versionsDialog").hidden = false; renderVersions(); };
  $("versionsClose").onclick = () => { $("versionsDialog").hidden = true; if (takeAudio) takeAudio.pause(); };
  $("versionsDialog").onclick = (e) => { if (e.target.id === "versionsDialog") $("versionsClose").click(); };
  $("versionSave").onclick = async () => {
    const name = $("versionName").value.trim() || state.project.name;
    flushSave();
    try { await saveVersion(songNow(), name, { starred: true }); $("versionName").value = ""; renderVersions(); toast(`Saved version "${name}".`); } catch (e) { toast("Could not save a version in this browser.", true); }
  };
  document.addEventListener("keydown", (e) => {
    if (!(e.ctrlKey || e.metaKey) || ["INPUT", "TEXTAREA", "SELECT"].includes(document.activeElement.tagName)) return;
    const k = e.key.toLowerCase();
    if (k === "z" && !e.shiftKey) { e.preventDefault(); doUndo(); }
    else if ((k === "z" && e.shiftKey) || k === "y") { e.preventDefault(); doRedo(); }
  });
  // When the tab is hidden or closed, write everything and keep a version.
  const saveOnLeave = () => { flushSave(); if (state.stems.length) saveVersion(songNow(), "Autosave when leaving", { auto: true }).catch(() => {}); };
  document.addEventListener("visibilitychange", () => { if (document.visibilityState === "hidden") saveOnLeave(); });
  window.addEventListener("pagehide", saveOnLeave);
  // Space bar plays/stops the song.
  document.addEventListener('keydown', (e) => {
    if (e.code !== 'Space' || ['INPUT', 'TEXTAREA', 'SELECT', 'BUTTON'].includes(document.activeElement.tagName)) return;
    e.preventDefault();
    toggleSong();
  });
  mic.onlevel = (lv) => { $('meterFill').style.width = `${Math.min(100, lv * 400)}%`; };
  window.addEventListener('resize', () => { renderOptions(); renderStems(); });
}

wire();
checkVoiceStems();
renderAll();
initVersions();
renderHistoryUi();
preload(inst());
requestAnimationFrame(vizLoop);

// Small hook for automated checks.
window.humwave = { state, rt, player, buildFromPrompt, composeFromPrompt, wandOptions, analyse, keepVoice, saveProjectFile, openProjectFile, detectMelody, detectBeats, keepOption, runWand, buildMidi, renderAudio, encodeWav, stemEvents };

// Installable app + offline support (see sw.js). Needs https or localhost.
if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js').catch(() => {});
