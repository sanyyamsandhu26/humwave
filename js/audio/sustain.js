// Lets soundfont recordings hold a note for as long as it is written.
//
// Every recording in the soundfont library is 3.13 s long. That is fine for a plucked or struck
// instrument, but a sax, organ or choir is still at full level when the recording runs out, so a longer
// note used to stop dead. For those instruments, prepareLoop() finds a steady stretch near the end and
// blends the last 0.3 s of the recording into the sound just before that stretch, so jumping back is
// not heard. SoundfontPlayer then repeats the stretch until the note ends.

// The sounds a player or machine can hold. Everything else rings and dies away by itself.
const HELD = new Set([
  'drawbar_organ', 'rock_organ', 'church_organ', 'accordion', 'harmonica', 'bagpipe', 'shanai', 'fiddle',
  'alto_sax', 'tenor_sax', 'soprano_sax', 'baritone_sax', 'pan_flute', 'shakuhachi', 'ocarina',
  'synth_brass_1', 'pad_7_halo', 'pad_3_polysynth', 'choir_aahs', 'voice_oohs', 'synth_choir',
  'seashore', 'helicopter', 'applause',
]);
export const isHeld = (name) => HELD.has(name);

export function isSilent(buffer) {
  for (let c = 0; c < buffer.numberOfChannels; c++) if (buffer.getChannelData(c).some((v) => Math.abs(v) > 1e-4)) return false;
  return true;
}

const FADE = 0.3;            // seconds blended at the join
const LOOP = [0.9, 1.9];     // shortest and longest stretch to repeat, in seconds
const FIRST = 0.35;          // the note's attack is never part of the repeat

const loops = new WeakMap(); // AudioBuffer -> { start, end } in seconds
export const loopOf = (buffer) => loops.get(buffer) || null;

// How alike two stretches of x are (-1..1), and their loudness ratio in dB.
function likeness(chans, a, b, n, step = 1) {
  let ab = 0, aa = 0, bb = 0;
  for (const x of chans) {
    for (let i = 0; i < n; i += step) { const p = x[a + i], q = x[b + i]; ab += p * q; aa += p * p; bb += q * q; }
  }
  if (aa < 1e-9 || bb < 1e-9) return { r: 0, db: 60 };
  return { r: ab / Math.sqrt(aa * bb), db: Math.abs(10 * Math.log10(aa / bb)) };
}
const score = (l) => l.r - 0.04 * l.db; // a good join matches in shape first, then in loudness

// Finds the best stretch to repeat and rewrites the end of the buffer so that it joins up. Notes that
// end before the blend (about 2.8 s into the recording) are untouched. Returns the loop, or null.
export function prepareLoop(buffer) {
  const sr = buffer.sampleRate;
  const chans = [...Array(buffer.numberOfChannels)].map((_, c) => buffer.getChannelData(c));
  let end = buffer.length;
  while (end > 0 && chans.every((x) => Math.abs(x[end - 1]) < 1e-4)) end--; // silence after the sound
  const fade = Math.round(FADE * sr);
  const minLag = Math.round(LOOP[0] * sr);
  const maxLag = Math.min(Math.round(LOOP[1] * sr), end - fade - Math.round(FIRST * sr));
  if (maxLag <= minLag) return null;

  // Rough search on a mono copy at about 8 kHz, then the best few at full detail.
  const k = Math.max(1, Math.round(sr / 8000));
  const from = end - fade - maxLag - k;
  const mono = new Float32Array(Math.floor((end - from) / k));
  for (let i = 0; i < mono.length; i++) {
    let s = 0;
    for (const x of chans) for (let j = 0; j < k; j++) s += x[from + i * k + j];
    mono[i] = s;
  }
  const n = Math.floor(fade / k);
  const tail = mono.length - n;
  const found = [];
  for (let lag = Math.ceil(minLag / k); lag <= Math.floor(maxLag / k); lag++) {
    found.push({ lag, s: score(likeness([mono], tail, tail - lag, n, 4)) });
  }
  found.sort((a, b) => b.s - a.s);
  const rough = [];
  for (const f of found) {
    if (rough.every((r) => Math.abs(r.lag - f.lag) > 4)) rough.push(f);
    if (rough.length === 4) break;
  }
  let best = null;
  for (const f of rough) {
    for (let lag = Math.max(minLag, (f.lag - 1) * k); lag <= Math.min(maxLag, (f.lag + 1) * k); lag++) {
      const l = likeness(chans, end - fade, end - fade - lag, fade, 3);
      if (!best || score(l) > score(best)) best = { ...l, lag };
    }
  }
  if (!best) return null;

  // Blend. Alike sounds add up in level and unlike ones do not, so the gain follows how alike they are.
  const r = Math.max(0, best.r);
  for (const x of chans) {
    for (let i = 0; i < fade; i++) {
      const a = end - fade + i;
      const u = 0.5 - 0.5 * Math.cos((Math.PI * (i + 1)) / fade);
      x[a] = (x[a] * (1 - u) + x[a - best.lag] * u) / Math.sqrt((1 - u) ** 2 + u * u + 2 * r * u * (1 - u));
    }
  }
  const loop = { start: (end - best.lag) / sr, end: end / sr, match: best.r };
  loops.set(buffer, loop);
  return loop;
}

// Plays a set of soundfont recordings ({ midi: AudioBuffer }), re-pitching the nearest one. Sounds the
// same as Tone.Sampler, plus: held sounds last as long as the note, and releaseAll() also stops notes
// whose end is already scheduled (Tone.Sampler forgets those, so Stop left them ringing).
export class SoundfontPlayer {
  constructor(buffers, { attack = 0.002, release = 0.6 } = {}) {
    const T = window.Tone;
    this.output = new T.Gain(1);
    this.attack = attack;
    this.release = release;
    this.keys = Object.keys(buffers).map(Number).sort((a, b) => a - b);
    this.buffers = buffers;
    this.sounding = new Set();
  }

  connect(node) { this.output.connect(node); return this; }

  play(m, time, dur, vel) {
    const root = this.keys.reduce((a, b) => (Math.abs(b - m) < Math.abs(a - m) ? b : a));
    const buffer = this.buffers[root];
    const loop = loopOf(buffer);
    const rate = Math.pow(2, (m - root) / 12);
    const src = new window.Tone.ToneBufferSource({
      url: buffer, context: this.output.context, curve: 'exponential', fadeIn: this.attack, fadeOut: this.release, playbackRate: rate,
      ...(loop ? { loop: true, loopStart: loop.start, loopEnd: loop.end } : {}),
    }).connect(this.output);
    const note = { src, time };
    this.sounding.add(note);
    src.onended = () => this.sounding.delete(note);
    src.start(time, 0, undefined, vel);
    const length = Math.max(0.05, dur);
    src.stop(time + (loop ? length : Math.min(length, buffer.duration / rate)));
  }

  releaseAll() {
    const now = this.output.context.currentTime;
    this.sounding.forEach(({ src, time }) => { src.fadeOut = Math.min(this.release, 0.1); src.stop(Math.max(now, time)); });
  }

  dispose() {
    this.sounding.forEach(({ src }) => src.dispose());
    this.sounding.clear();
    this.output.dispose();
  }
}
