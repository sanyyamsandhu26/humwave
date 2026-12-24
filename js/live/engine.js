// Humwave live mode engine (phase 1).
// Owns a separate low-latency AudioContext, separate from Tone's song context (which keeps its
// 30 ms buffer for crackle-free playback). Nothing heavy lives here: no reverb bus, no sample decoding.
//
//   const live = new LiveEngine();
//   live.on('noteOn', e => ...); live.on('onset', ...); live.on('pitch', ...); live.on('level', ...)
//   await live.start();            // asks for the mic
//   live.stop();
//
// Events (all carry `time`, the live context time in seconds of the detection):
//   onset   { strength, db }                     a new attack (sung note or beatbox hit)
//   noteOn  { midi|null, provisional, velocity } fired at the onset; midi is the last pitch heard
//   noteFix { midi, ms }                         the first stable pitch for that note, ms after onset
//   noteOff { midi }
//   pitch   { hz, midi, conf, stable }           every 5 ms while voiced
//   level   { db, hz, conf, flux, thresh, cost } every ~20 ms, for meters
//   latency { inputMs, detectMs, pitchMs, threadMs, outputMs, totalMs }  an honest estimate, see latencyMs()
//
// Sounds must be fired at this.ctx.currentTime (never Tone.now(), which adds its lookAhead).

// Measured in bench.html on synthetic attacks: the onset detector's delay from the true attack
// sample to the end of the block that reports it. 2026-12-20: median 1.3-2.3 ms, p90 4.0 ms,
// worst 5.7 ms. We report the p90. Re-measure when the detector changes.
export const DETECT_MS = 4.0;

export class LiveEngine {
  constructor(opts = {}) {
    this.opts = opts;
    this.ctx = null; this.node = null; this.src = null; this.stream = null;
    this.handlers = {};
    this.threadMs = 0; this.inputMs = null;
    this.pitchMs = 0;       // set by an instrument that waits for the pitch before it sounds
    this.voice = null;
  }

  on(type, fn) { (this.handlers[type] || (this.handlers[type] = [])).push(fn); return this; }
  off(type, fn) { const h = this.handlers[type]; if (h) this.handlers[type] = h.filter(f => f !== fn); return this; }
  emit(type, e) { const h = this.handlers[type]; if (h) for (const fn of h) fn(e); }

  async open() {
    if (this.ctx) return this.ctx;
    const ctx = this.ctx = new AudioContext({ latencyHint: 'interactive' });
    await ctx.audioWorklet.addModule(new URL('./live-processor.js', import.meta.url));
    this.node = new AudioWorkletNode(ctx, 'humwave-live', {
      numberOfInputs: 1, numberOfOutputs: 1, outputChannelCount: [1],
      processorOptions: this.opts.detector || {},
    });
    // Keep the worklet pulled by the graph without making any sound.
    const mute = ctx.createGain(); mute.gain.value = 0;
    this.node.connect(mute).connect(ctx.destination);
    this.node.port.onmessage = (m) => this.onMessage(m.data);
    if (ctx.state !== 'running') await ctx.resume();
    return ctx;
  }

  // Start with the microphone (or any MediaStream / AudioNode passed in).
  async start(input) {
    const ctx = await this.open();
    if (input instanceof AudioNode) { this.src = input; }
    else {
      this.stream = input || await navigator.mediaDevices.getUserMedia({
        audio: { echoCancellation: false, noiseSuppression: false, autoGainControl: false, channelCount: 1, latency: 0 },
      });
      const tr = this.stream.getAudioTracks()[0];
      const s = tr && tr.getSettings ? tr.getSettings() : {};
      this.inputMs = typeof s.latency === 'number' ? s.latency * 1000 : null;
      this.src = ctx.createMediaStreamSource(this.stream);
    }
    this.src.connect(this.node);
    return this;
  }

  stop() {
    if (this.src) { try { this.src.disconnect(); } catch {} this.src = null; }
    if (this.stream) { this.stream.getTracks().forEach(t => t.stop()); this.stream = null; }
  }

  async close() { this.stop(); if (this.ctx) { await this.ctx.close(); this.ctx = null; this.node = null; } }

  onMessage(d) {
    const sr = this.ctx.sampleRate;
    if (d.type === 'events') {
      // How long the event took to reach us: context frames now vs the frame that reported it.
      const nowFrame = this.ctx.currentTime * sr;
      for (const e of d.events) {
        const frame = e.frame = d.base + e.frame;   // detector frame -> live context frame
        e.time = frame / sr;
        this.threadMs = Math.max(0, (nowFrame - frame) * 1000 / sr);
        this.emit(e.type, e);
      }
      if (d.events.some(e => e.type === 'onset')) this.emit('latency', this.latencyMs());
    } else if (d.type === 'frame') {
      this.emit('level', { time: d.frame / sr, db: d.db, envDb: d.envDb, hz: d.hz, conf: d.conf, flux: d.flux, thresh: d.thresh, cost: d.cost });
    }
  }

  // Honest mic-to-speaker estimate for an attack. Parts we can't measure from inside the
  // browser are reported as the OS/driver says, or null when it says nothing.
  latencyMs() {
    const c = this.ctx;
    const outputMs = ((c.baseLatency || 0) + (c.outputLatency || 0)) * 1000;
    const parts = { inputMs: this.inputMs, detectMs: DETECT_MS, pitchMs: this.pitchMs, threadMs: this.threadMs, outputMs };
    parts.totalMs = (this.inputMs || 0) + DETECT_MS + this.pitchMs + this.threadMs + outputMs;
    parts.inputKnown = this.inputMs != null;
    return parts;
  }

  // A tiny test voice in the live context so the path can be heard before the sampler lands:
  // starts on noteOn at currentTime with the provisional pitch and glides to the corrected one.
  attachTestVoice() {
    const ctx = this.ctx; if (!ctx || this.voice) return;
    const out = ctx.createGain(); out.gain.value = 0.25; out.connect(ctx.destination);
    let osc = null, amp = null;
    const hz = (m) => 440 * Math.pow(2, (m - 69) / 12);
    this.on('noteOn', (e) => {
      const t = ctx.currentTime;
      if (osc) { amp.gain.cancelScheduledValues(t); amp.gain.setTargetAtTime(0, t, 0.01); osc.stop(t + 0.08); }
      osc = ctx.createOscillator(); osc.type = 'triangle';
      amp = ctx.createGain(); amp.gain.value = 0;
      osc.frequency.value = hz(e.midi != null ? Math.round(e.midi) : 60);
      osc.connect(amp).connect(out); osc.start(t);
      amp.gain.setTargetAtTime(e.velocity, t, 0.003);
      if (e.midi == null) amp.gain.setTargetAtTime(0, t + 0.04, 0.02);    // unpitched hit: a short blip
    });
    this.on('noteFix', (e) => { if (osc) osc.frequency.setTargetAtTime(hz(Math.round(e.midi)), ctx.currentTime, 0.005); });
    this.on('noteOff', () => { if (osc) { const t = ctx.currentTime; amp.gain.setTargetAtTime(0, t, 0.03); osc.stop(t + 0.3); osc = null; } });
    this.voice = out;
  }
}
