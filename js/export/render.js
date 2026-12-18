// Renders stems to audio faster than real time (offline) and encodes WAV files.
import { Voice } from '../audio/voice.js';
import { MasterBus } from '../audio/fxchain.js';
import { instrumentById } from '../data/instruments.js';
import { stemEvents, songBeats, audibleStems } from '../song.js';

export async function renderStems(project, stems, { song = true, tail = 3 } = {}) {
  const T = window.Tone;
  const beats = song ? songBeats(project) : Math.max(...stems.map((s) => s.phrase.bars * 4));
  const spb = 60 / project.bpm;
  const duration = beats * spb + tail;
  const buffer = await T.Offline(async (ctx) => {
    const tr = ctx.transport || T.getContext().transport;
    tr.bpm.value = project.bpm;
    const master = new MasterBus(false);
    master.output.toDestination();
    const list = song ? audibleStems(project, stems) : stems;
    for (const s of list) {
      const voice = new Voice(instrumentById(s.instrumentId), s.sound, master.input);
      await voice.ready;
      const evs = stemEvents(s, project, { song, loopBeats: beats });
      evs.forEach((e) => {
        tr.schedule((time) => voice.play(e.m, time, e.d * spb, e.v, { glide: e.glide }), `${Math.round(e.t * tr.PPQ)}i`);
      });
    }
    tr.start(0);
  }, duration, 2, 44100);
  return buffer.get ? buffer.get() : buffer;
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
