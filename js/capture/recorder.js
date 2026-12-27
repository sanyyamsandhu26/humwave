// Microphone capture with timing that lines up with the app's clock (for count-in recording).
import { latencyFor } from './latency.js';

// Runs on the audio thread: collects mic samples into 2048-sample chunks stamped with the audio clock.
const WORKLET_CODE = `
class HumwaveMic extends AudioWorkletProcessor {
  constructor() {
    super(); this.buf = new Float32Array(2048); this.n = 0; this.t0 = 0;
    this.port.onmessage = () => { this.over = true; };
  }
  process(inputs) {
    if (this.over) return false; // the mic was closed: lets the browser free this node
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

// The mic is let go this long after a take. While it is open, Bluetooth headsets drop to phone-call quality,
// iPhones can play quieter, and the browser shows the mic as in use. The pause keeps quick retakes instant.
const RELEASE_MS = 2000;

// Tells browsers that have this setting (Safari) whether the app is recording or just playing.
// On iPhones, 'playback' also lets the app sound with the ringer switch on silent.
function audioSession(type) {
  try { if (navigator.audioSession) navigator.audioSession.type = type; } catch (e) { /* not supported */ }
}
audioSession('playback');

export class MicRecorder {
  constructor() {
    this.stream = null;
    this.chunks = [];
    this.recording = false;
    this.level = 0;
    this.onlevel = null;
    this.onlost = null; // called when the mic goes away during a take
  }

  get ctx() { return window.Tone.getContext().rawContext; }

  get recording() { return this._recording; }

  // However a take ends, the mic is let go soon after.
  set recording(on) {
    this._recording = on;
    clearTimeout(this._release);
    if (!on && this.stream) this._release = setTimeout(() => this.close(), RELEASE_MS);
  }

  // False when the mic was unplugged or taken away (a phone call, permission withdrawn).
  _alive() {
    const track = this.stream && this.stream.getAudioTracks()[0];
    return !!track && track.readyState === 'live' && !track.muted;
  }

  // Ready to record when this resolves. Calls made while the mic is still opening share one mic.
  open() {
    if (!this._opening) this._opening = this._open().finally(() => { this._opening = null; });
    return this._opening;
  }

  async _open() {
    if (!this._alive()) {
      this.close();
      if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
        throw new Error('This browser can\'t use the microphone here. Open the app from http://localhost (start.bat).');
      }
      audioSession('play-and-record');
      try {
        this.stream = await navigator.mediaDevices.getUserMedia({
          audio: { echoCancellation: false, noiseSuppression: false, autoGainControl: false },
        });
        await this._connect();
      } catch (e) {
        this.close();
        audioSession('playback');
        throw e;
      }
    }
    this.recording = false; // starts the release timer again, in case no take follows
  }

  async _connect() {
    const ctx = this.ctx;
    this.sr = ctx.sampleRate;
    if (!MicRecorder.workletReady) {
      const url = URL.createObjectURL(new Blob([WORKLET_CODE], { type: 'text/javascript' }));
      MicRecorder.workletReady = ctx.audioWorklet.addModule(url);
      MicRecorder.workletReady.catch(() => { MicRecorder.workletReady = null; }); // try again next time
    }
    await MicRecorder.workletReady;
    const track = this.stream.getAudioTracks()[0];
    track.addEventListener('ended', () => this._lost(track), { once: true });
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

  close() {
    clearTimeout(this._release);
    if (!this.stream) return;
    this.stream.getTracks().forEach((t) => t.stop());
    try {
      this.proc.port.onmessage = null;
      this.proc.port.postMessage('stop');
      this.source.disconnect(); this.proc.disconnect(); this.silent.disconnect();
    } catch (e) { /* never connected, or gone */ }
    this.source = this.proc = this.silent = null;
    this.stream = null;
    this.level = 0;
    this.onlevel && this.onlevel(0);
    audioSession('playback');
  }

  // The browser ended the mic (our own close() does not come through here).
  _lost(track) {
    if (!this.stream || this.stream.getAudioTracks()[0] !== track) return;
    if (!this.recording) { this.close(); return; }
    // During a take, keep what was heard until stop() collects it.
    this.level = 0;
    this.onlevel && this.onlevel(0);
    this.onlost && this.onlost();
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
