// Microphone capture with timing that lines up with the app's clock (for count-in recording).
import { latencyFor } from './latency.js';

// Runs on the audio thread: collects mic samples into 2048-sample chunks stamped with the audio clock.
const WORKLET_CODE = `
class HumwaveMic extends AudioWorkletProcessor {
  constructor() { super(); this.buf = new Float32Array(2048); this.n = 0; this.t0 = 0; }
  process(inputs) {
    const ch = inputs[0] && inputs[0][0];
    if (!ch) return true;
    if (this.n === 0) this.t0 = currentTime;
    const take = Math.min(ch.length, this.buf.length - this.n);
    this.buf.set(ch.subarray(0, take), this.n);
    this.n += take;
    if (this.n === this.buf.length) {
      this.port.postMessage({ t: this.t0, d: this.buf });
      this.buf = new Float32Array(2048);
      this.n = 0;
      if (take < ch.length) { this.t0 = currentTime + take / sampleRate; this.buf.set(ch.subarray(take)); this.n = ch.length - take; }
    }
    return true;
  }
}
registerProcessor('humwave-mic', HumwaveMic);
`;

export class MicRecorder {
  constructor() {
    this.stream = null;
    this.chunks = [];
    this.recording = false;
    this.level = 0;
    this.onlevel = null;
  }

  get ctx() { return window.Tone.getContext().rawContext; }

  async open() {
    if (this.stream) return;
    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
      throw new Error('This browser can\'t use the microphone here. Open the app from http://localhost (start.bat).');
    }
    this.stream = await navigator.mediaDevices.getUserMedia({
      audio: { echoCancellation: false, noiseSuppression: false, autoGainControl: false },
    });
    const ctx = this.ctx;
    this.sr = ctx.sampleRate;
    if (!MicRecorder.workletReady) {
      const url = URL.createObjectURL(new Blob([WORKLET_CODE], { type: 'text/javascript' }));
      MicRecorder.workletReady = ctx.audioWorklet.addModule(url);
    }
    await MicRecorder.workletReady;
    this.source = ctx.createMediaStreamSource(this.stream);
    this.proc = window.Tone.getContext().createAudioWorkletNode('humwave-mic', { numberOfInputs: 1, numberOfOutputs: 1, outputChannelCount: [1] });
    this.silent = ctx.createGain();
    this.silent.gain.value = 0;
    this.proc.port.onmessage = ({ data }) => {
      const d = data.d;
      let sum = 0;
      for (let i = 0; i < d.length; i += 4) sum += d[i] * d[i];
      this.level = Math.sqrt(sum / (d.length / 4));
      this.onlevel && this.onlevel(this.level);
      // data.t is when the first sample of this chunk reached the audio clock (latency is taken off in stop()).
      if (this.recording) this.chunks.push({ t: data.t, data: d });
    };
    this.source.connect(this.proc);
    this.proc.connect(this.silent);
    this.silent.connect(ctx.destination);
  }

  start() {
    this.chunks = [];
    this.recording = true;
  }

  // How late this mic hears what the app plays (seconds): measured on this device, or the browser's estimate.
  latency() { return latencyFor(this.ctx, this.stream); }

  // Raw mic samples heard from `from` to `to` (audio clock seconds, no latency shift). Keeps recording.
  slice(from, to) {
    const sr = this.sr;
    const out = new Float32Array(Math.max(0, Math.round((to - from) * sr)));
    this.chunks.forEach((c) => {
      const off = Math.round((c.t - from) * sr);
      for (let i = 0; i < c.data.length; i++) {
        const j = off + i;
        if (j >= 0 && j < out.length) out[j] = c.data[i];
      }
    });
    return out;
  }

  // Stops and returns what was sung between `from` and `to` (audio clock seconds). The window moves later
  // by the round-trip latency: the singer hears the click late, and the mic hears the singer late.
  // Without times, returns everything.
  stop(from = null, to = null) {
    this.recording = false;
    if (!this.chunks.length) return new Float32Array(0);
    let out;
    if (from == null) {
      const last = this.chunks[this.chunks.length - 1];
      out = this.slice(this.chunks[0].t, to ?? last.t + last.data.length / this.sr);
    } else {
      const lat = this.latency().sec;
      out = this.slice(from + lat, to + lat);
    }
    this.chunks = [];
    return out;
  }

  // Stops and throws away what was heard.
  discard() {
    this.recording = false;
    this.chunks = [];
  }

  close() {
    if (!this.stream) return;
    this.stream.getTracks().forEach((t) => t.stop());
    try { this.proc.port.onmessage = null; this.source.disconnect(); this.proc.disconnect(); this.silent.disconnect(); } catch (e) { /* gone */ }
    this.stream = null;
  }
}

// Decode an audio file the user uploads into mono samples.
export async function decodeFile(file) {
  const ctx = window.Tone.getContext().rawContext;
  const buf = await ctx.decodeAudioData(await file.arrayBuffer());
  const mono = new Float32Array(buf.length);
  for (let c = 0; c < buf.numberOfChannels; c++) {
    const d = buf.getChannelData(c);
    for (let i = 0; i < d.length; i++) mono[i] += d[i] / buf.numberOfChannels;
  }
  return { samples: mono, sr: buf.sampleRate };
}
