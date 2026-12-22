// Renders stems to audio faster than real time (offline) and encodes WAV files.
import { Voice } from '../audio/voice.js';
import { MasterBus } from '../audio/fxchain.js';
import { instrumentById } from '../data/instruments.js';
import { stemEvents, songBeats, audibleStems } from '../song.js';

// Browser compressors start fully closed and take about 0.2 s to open, which took 5-10 dB off the first
// hit of every export. So the song starts after a short silence that lets them open, cut off afterwards.
const RUN_IN = 0.25; // seconds, rounded up to whole transport ticks
// Every sound passes three compressors (its stem's, the master's and the limiter), and each one delays it
// by the 6 ms the Web Audio spec sets for looking ahead. Cut that too, so bar 1 starts at 0:00 in a DAW.
const LOOK_AHEAD = 3 * 0.006;

export async function renderStems(project, stems, { song = true, tail = 3, trim = false } = {}) {
  const T = window.Tone;
  const beats = song ? songBeats(project) : Math.max(...stems.map((s) => s.phrase.bars * 4));
  const spb = 60 / project.bpm;
  const PPQ = T.getContext().transport.PPQ;
  const runIn = Math.ceil((RUN_IN / spb) * PPQ); // ticks
  const skip = (runIn / PPQ) * spb + LOOK_AHEAD; // seconds
  const duration = skip + beats * spb + tail;
  const voices = [];
  const buffer = await T.Offline(async (ctx) => {
    const tr = ctx.transport || T.getContext().transport;
    tr.bpm.value = project.bpm;
    const master = new MasterBus(false);
    master.output.toDestination();
    const list = song ? audibleStems(project, stems) : stems;
    for (const s of list) {
      const voice = new Voice(instrumentById(s.instrumentId), s.sound, master.input);
      voices.push(voice);
      await voice.ready;
      await voice.complete; // every loudness layer and take, not just the quick-start core
      const evs = stemEvents(s, project, { song, loopBeats: beats });
      evs.forEach((e) => {
        tr.schedule((time) => voice.play(e.m, time, e.d * spb, e.v, e), `${runIn + Math.round(e.t * tr.PPQ)}i`);
      });
    }
    tr.start(0);
  }, duration, 2, 44100).finally(() => {
    // Export voices are done: let their samples go (otherwise they stay pinned in memory forever).
    voices.forEach((v) => { try { v.dispose(); } catch (e) { /* offline context already closed */ } });
  });
  let out = buffer.get ? buffer.get() : buffer;
  limitBuffer(out);
  out = cutStart(out, skip);
  if (trim) out = trimSilence(out);
  return out;
}

// Brick-wall limiter with look-ahead, run on the finished audio: nothing ever goes above the ceiling
// (-1 dBFS), so exports never crackle. Quiet parts are untouched; only the loudest peaks are turned down,
// smoothly (5 ms look-ahead, 120 ms release).
export function limitBuffer(buf, ceilingDb = -1) {
  const ceil = Math.pow(10, ceilingDb / 20);
  const sr = buf.sampleRate;
  const n = buf.length;
  const chans = [...Array(buf.numberOfChannels)].map((_, c) => buf.getChannelData(c));
  const look = Math.max(1, Math.round(sr * 0.005));
  const rel = Math.exp(-1 / (sr * 0.12));
  // Gain each sample needs on its own.
  const need = new Float32Array(n);
  let any = false;
  for (let i = 0; i < n; i++) {
    let a = 0;
    for (const ch of chans) { const v = Math.abs(ch[i]); if (v > a) a = v; }
    need[i] = a > ceil ? ceil / a : 1;
    if (need[i] < 1) any = true;
  }
  if (!any) return buf;
  // Look ahead: the gain must already be down when a peak arrives (running minimum over the next `look` samples).
  const ahead = new Float32Array(n);
  const dq = [];
  for (let i = n - 1; i >= 0; i--) {
    while (dq.length && need[dq[dq.length - 1]] >= need[i]) dq.pop();
    dq.push(i);
    while (dq[0] > i + look) dq.shift();
    ahead[i] = need[dq[0]];
  }
  // Smooth the drop with a moving average over the look-ahead window. At a peak, every value in its
  // window already includes that peak, so the average is never above the gain the peak needs.
  let acc = 0;
  let g = 1;
  for (let i = 0; i < n; i++) {
    acc += ahead[i];
    if (i >= look) acc -= ahead[i - look];
    const smooth = acc / Math.min(i + 1, look);
    g = Math.min(smooth, 1 - (1 - g) * rel); // instant enough down, slow release up
    for (const ch of chans) { let v = ch[i] * g; if (v > ceil) v = ceil; else if (v < -ceil) v = -ceil; ch[i] = v; }
  }
  return buf;
}

// Drops the first `sec` seconds.
function cutStart(buf, sec) {
  const from = Math.floor(sec * buf.sampleRate);
  const out = new AudioBuffer({ length: buf.length - from, numberOfChannels: buf.numberOfChannels, sampleRate: buf.sampleRate });
  for (let c = 0; c < buf.numberOfChannels; c++) out.copyToChannel(buf.getChannelData(c).subarray(from), c);
  return out;
}

// Cuts the silence after the last sound (keeps a short ring-out and fades the very end).
export function trimSilence(buf, thresholdDb = -60, keep = 0.4) {
  const thr = Math.pow(10, thresholdDb / 20);
  const chans = [...Array(buf.numberOfChannels)].map((_, c) => buf.getChannelData(c));
  let last = 0;
  for (let i = buf.length - 1; i >= 0; i--) { if (chans.some((ch) => Math.abs(ch[i]) > thr)) { last = i; break; } }
  const len = Math.min(buf.length, last + Math.round(buf.sampleRate * keep));
  if (len >= buf.length - buf.sampleRate * 0.05) return buf;
  const out = new AudioBuffer({ length: Math.max(1, len), numberOfChannels: buf.numberOfChannels, sampleRate: buf.sampleRate });
  const fade = Math.min(len, Math.round(buf.sampleRate * 0.05));
  chans.forEach((ch, c) => {
    const d = ch.slice(0, len);
    for (let i = 0; i < fade; i++) d[len - 1 - i] *= i / fade;
    out.copyToChannel(d, c);
  });
  return out;
}

export function encodeWav(audioBuffer) {
  const ch = Math.min(2, audioBuffer.numberOfChannels);
  const len = audioBuffer.length;
  const sr = audioBuffer.sampleRate;
  const data = new DataView(new ArrayBuffer(44 + len * ch * 2));
  const w = (o, s) => [...s].forEach((c, i) => data.setUint8(o + i, c.charCodeAt(0)));
  w(0, 'RIFF'); data.setUint32(4, 36 + len * ch * 2, true); w(8, 'WAVE');
  w(12, 'fmt '); data.setUint32(16, 16, true); data.setUint16(20, 1, true); data.setUint16(22, ch, true);
  data.setUint32(24, sr, true); data.setUint32(28, sr * ch * 2, true); data.setUint16(32, ch * 2, true); data.setUint16(34, 16, true);
  w(36, 'data'); data.setUint32(40, len * ch * 2, true);
  const chans = [...Array(ch)].map((_, i) => audioBuffer.getChannelData(i));
  let o = 44;
  for (let i = 0; i < len; i++) {
    for (let c = 0; c < ch; c++) {
      const s = Math.max(-1, Math.min(1, chans[c][i]));
      data.setInt16(o, s < 0 ? s * 0x8000 : s * 0x7fff, true);
      o += 2;
    }
  }
  return new Uint8Array(data.buffer);
}
