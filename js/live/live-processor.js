// AudioWorklet for Humwave live mode. Runs LiveDetector on every 128-sample block and posts its
// events to the main thread. A light "frame" message (level, pitch, flux) goes out every ~20 ms for
// meters; onsets and notes go out the moment they happen.
import { LiveDetector } from './detector.js';

const now = (typeof performance !== 'undefined' && performance.now) ? () => performance.now() : null;

class HumwaveLive extends AudioWorkletProcessor {
  constructor(options) {
    super();
    this.det = new LiveDetector(sampleRate, (options && options.processorOptions) || {});
    this.blocks = 0; this.frameEvery = Math.max(1, Math.round(0.02 * sampleRate / 128));
    this.costSum = 0; this.costMax = 0; this.costN = 0;
    this.port.onmessage = (e) => {
      if (e.data && e.data.type === 'config') Object.assign(this.det, e.data.values);
    };
  }

  process(inputs) {
    const ch = inputs[0] && inputs[0][0];
    if (!ch) return true;
    const t0 = now ? now() : 0;
    const ev = this.det.process(ch);
    // currentFrame is the first frame of this block; the detector's frame index counts from 0
    // when the node started, so send the offset that maps it to context frames.
    const base = currentFrame + ch.length - this.det.pos;
    if (ev) this.port.postMessage({ type: 'events', base, events: ev });
    if (now) { const c = now() - t0; this.costSum += c; this.costN++; if (c > this.costMax) this.costMax = c; }
    if (++this.blocks % this.frameEvery === 0) {
      const d = this.det;
      this.port.postMessage({
        type: 'frame', frame: currentFrame + ch.length, db: d.rmsDb, envDb: d.envDb, hz: d.voiced ? d.f0 : 0, conf: d.conf,
        flux: d.flux, thresh: d.thresh,
        cost: now ? { mean: this.costSum / Math.max(1, this.costN), max: this.costMax, n: this.costN } : null,
      });
      this.costMax = 0; this.costSum = 0; this.costN = 0;
    }
    return true;
  }
}

registerProcessor('humwave-live', HumwaveLive);
