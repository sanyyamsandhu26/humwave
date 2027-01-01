// A recording you made, played as a stem ("Keep my voice").
//
// The audio stays in the browser's database with the other takes (js/history.js). The stem only holds a
// pointer to it, as its instrument id: take:<database id>:<when it was recorded>:<ms to skip at the start>.
// The recording time is checked on loading, so a song from another computer can't pick up a different
// recording that happens to have the same number there. Its phrase is one long note, so sections, repeats,
// mute, solo, sound settings and exports work as for any other stem. Bench: tools/voicetest.js.
import { getTake, takeSamples, addTake } from '../history.js';

const ID = /^take:(\d+):(\d+):(\d+)$/;
export const takeInstrumentId = (take, skipSec = 0) => `take:${take.id}:${take.time}:${Math.round(skipSec * 1000)}`;
export const isTake = (instrumentId) => ID.test(instrumentId);

// The instrument catalog entry for a recording. Role 'sfx': a sound without notes, so key and scale changes
// and the wand leave it alone.
export function takeInstrument(instrumentId) {
  const m = ID.exec(instrumentId);
  if (!m) return null;
  return {
    id: instrumentId, name: 'Your voice', cat: 'vocals', role: 'sfx', range: [36, 84], fx: {}, kw: [], desc: 'Recorded by you',
    src: { type: 'take', id: Number(m[1]), time: Number(m[2]), skip: Number(m[3]) / 1000 },
  };
}

// ---------- Loading ----------
const loaded = new Map(); // `${id}:${time}` -> Promise<{ buffer, gain }>, most recently used last
const KEEP = 12;
export const missing = new Set(); // instrument ids whose recording isn't on this device

// Turns a quiet take up (or a hot one down) to a steady level: microphones differ by 30 dB or more.
// Only the parts with sound count, so pauses don't make a take louder.
const TARGET = 0.14;
const MAX_GAIN = 30;
export function levelGain(x, sr) {
  const win = Math.max(1, Math.round(sr * 0.05));
  const power = [];
  let peak = 0;
  for (let i = 0; i < x.length; i += win) {
    const end = Math.min(x.length, i + win);
    let sum = 0;
    for (let j = i; j < end; j++) { sum += x[j] * x[j]; peak = Math.max(peak, Math.abs(x[j])); }
    power.push(sum / (end - i));
  }
  if (!peak) return 1;
  const gate = Math.max(...power) * 0.01; // 20 dB under the loudest moment
  const on = power.filter((p) => p >= gate);
  const rms = Math.sqrt(on.reduce((a, b) => a + b, 0) / on.length);
  return Math.min(MAX_GAIN, TARGET / rms, 0.9 / peak);
}

export function loadTake(src) {
  const key = `${src.id}:${src.time}`;
  let p = loaded.get(key);
  if (p) loaded.delete(key);
  else {
    p = getTake(src.id).then((t) => {
      if (!t || t.time !== src.time) throw new Error('A voice recording in this song isn\'t on this device. Mute or delete that stem to go on');
      const x = takeSamples(t);
      const buffer = new AudioBuffer({ length: Math.max(1, x.length), numberOfChannels: 1, sampleRate: t.sr });
      buffer.copyToChannel(x, 0);
      return { buffer, gain: levelGain(x, t.sr) };
    });
    p.catch(() => loaded.delete(key));
  }
  loaded.set(key, p);
  if (loaded.size > KEEP) loaded.delete(loaded.keys().next().value);
  return p;
}

export const loadTakes = (stems) => Promise.all(stems.map(takeSrc).filter(Boolean).map(loadTake));

// ---------- Playing ----------
// Same shape as the other sound sources in voice.js. Notes may carry `into`: seconds already gone when
// playback starts in the middle of the recording.
export async function createTake(inst, destination) {
  let take;
  try {
    take = await loadTake(inst.src);
    missing.delete(inst.id);
  } catch (e) {
    if (!missing.has(inst.id)) { missing.add(inst.id); window.dispatchEvent(new CustomEvent('humwave:take-missing')); }
    throw e;
  }
  const T = window.Tone;
  const ctx = T.getContext().rawContext;
  const live = new Set();
  return {
    play(m, time, dur, vel, ev = {}) {
      const from = inst.src.skip + (ev.into || 0);
      const len = Math.min(dur, take.buffer.duration - from);
      if (len <= 0.01) return;
      const src = ctx.createBufferSource();
      const g = ctx.createGain();
      src.buffer = take.buffer;
      src.connect(g);
      T.connect(g, destination);
      // Short fades, so a cut in the middle of a sung note doesn't click.
      const level = take.gain * vel;
      const fade = Math.min(0.008, len / 3);
      g.gain.setValueAtTime(0, time);
      g.gain.linearRampToValueAtTime(level, time + fade);
      g.gain.setValueAtTime(level, time + len - fade);
      g.gain.linearRampToValueAtTime(0, time + len);
      const one = { src, g };
      live.add(one);
      src.onended = () => { live.delete(one); g.disconnect(); };
      src.start(time, from, len);
    },
    releaseAll() {
      const now = ctx.currentTime;
      live.forEach(({ src, g }) => {
        g.gain.cancelScheduledValues(now);
        g.gain.setTargetAtTime(0, now, 0.01);
        src.stop(now + 0.06);
      });
    },
    dispose() { live.forEach(({ src, g }) => { src.stop(); g.disconnect(); }); live.clear(); },
  };
}

// ---------- Project files ----------
// A project file has to work on a friend's computer, so the recordings its stems use go in with it.
const toBase64 = (buf) => new Promise((resolve, reject) => {
  const r = new FileReader();
  r.onload = () => resolve(r.result.slice(r.result.indexOf(',') + 1));
  r.onerror = () => reject(r.error);
  r.readAsDataURL(new Blob([buf]));
});
const keyOf = (src) => `${src.id}:${src.time}`;
const takeSrc = (s) => { const i = s && typeof s.instrumentId === 'string' && takeInstrument(s.instrumentId); return i ? i.src : null; };

// { "<id>:<time>": { sr, kind, note, pcm: base64 of 16-bit samples } }, or undefined when there are none.
export async function packRecordings(stems) {
  const out = {};
  for (const src of stems.map(takeSrc).filter(Boolean)) {
    const key = keyOf(src);
    const t = out[key] ? null : await getTake(src.id).catch(() => null);
    if (t && t.time === src.time) out[key] = { sr: t.sr, kind: t.kind, note: t.note, pcm: await toBase64(t.pcm) };
  }
  return Object.keys(out).length ? out : undefined;
}

// Takes an opened project file; stores the recordings in it as takes here and points its stems at them.
// Returns something with text(), like the file. Anything unusable is left for the song check to report.
export async function unpackRecordings(file) {
  const text = await file.text();
  let data;
  try { data = JSON.parse(text); } catch (e) { /* not a project file */ }
  const same = { text: async () => text };
  if (!data || !data.recordings || !Array.isArray(data.stems)) return same;
  const here = new Map();
  for (const s of data.stems) {
    const src = takeSrc(s);
    const key = src && keyOf(src);
    const r = key && Object.hasOwn(data.recordings, key) ? data.recordings[key] : null;
    if (!r) continue;
    try {
      if (!here.has(key)) {
        // Opened on the computer that made it: the recording is already here.
        const mine = await getTake(src.id).catch(() => null);
        if (mine && mine.time === src.time) here.set(key, mine);
        else {
          if (!(r.sr >= 8000 && r.sr <= 192000) || typeof r.pcm !== 'string') continue;
          const bytes = Uint8Array.from(atob(r.pcm), (c) => c.charCodeAt(0));
          if (bytes.length < 2 || bytes.length % 2) continue;
          here.set(key, await addTake({ time: Date.now(), sr: r.sr, length: bytes.length / 2, pcm: bytes.buffer, kind: r.kind === 'beats' ? 'beats' : 'melody', note: String(r.note || 'from a project file').slice(0, 80) }));
        }
      }
      s.instrumentId = takeInstrumentId(here.get(key), src.skip);
    } catch (e) { console.warn('recording in project file', e); }
  }
  delete data.recordings;
  return { text: async () => JSON.stringify(data) };
}
