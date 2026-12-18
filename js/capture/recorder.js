// Microphone capture with timing that lines up with the app's clock (for count-in recording).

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
    this.source = ctx.createMediaStreamSource(this.stream);
    this.proc = ctx.createScriptProcessor(2048, 1, 1);
    this.silent = ctx.createGain();
    this.silent.gain.value = 0;
    this.proc.onaudioprocess = (e) => {
      const data = e.inputBuffer.getChannelData(0);
      let sum = 0;
      for (let i = 0; i < data.length; i += 4) sum += data[i] * data[i];
      this.level = Math.sqrt(sum / (data.length / 4));
      this.onlevel && this.onlevel(this.level);
      if (this.recording) {
        // Estimate when these samples entered the mic, on the audio clock.
        const t = e.playbackTime - data.length / this.sr - (ctx.baseLatency || 0);
        this.chunks.push({ t, data: new Float32Array(data) });
      }
    };
    this.source.connect(this.proc);
    this.proc.connect(this.silent);
    this.silent.connect(ctx.destination);
  }

  start() {
    this.chunks = [];
    this.recording = true;
  }

  // Returns samples from `from` to `to` (audio clock seconds). Without times, returns everything.
  stop(from = null, to = null) {
    this.recording = false;
    if (!this.chunks.length) return new Float32Array(0);
    const sr = this.sr;
    const first = this.chunks[0].t;
    const start = from ?? first;
    const end = to ?? (this.chunks[this.chunks.length - 1].t + this.chunks[this.chunks.length - 1].data.length / sr);
    const out = new Float32Array(Math.max(0, Math.round((end - start) * sr)));
    this.chunks.forEach((c) => {
      const off = Math.round((c.t - start) * sr);
      for (let i = 0; i < c.data.length; i++) {
        const j = off + i;
        if (j >= 0 && j < out.length) out[j] = c.data[i];
      }
    });
    this.chunks = [];
    return out;
  }

  close() {
    if (!this.stream) return;
    this.stream.getTracks().forEach((t) => t.stop());
    try { this.source.disconnect(); this.proc.disconnect(); this.silent.disconnect(); } catch (e) { /* gone */ }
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
