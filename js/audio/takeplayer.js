// Plays raw recordings (hums and beatboxes) back, one at a time. Starting one stops the one before it.
// Each recording has a key, so its button can tell whether it is the one being heard.
const FADE = 0.015; // seconds: stopping mid-note without a click

export class TakePlayer {
  constructor() {
    this.key = null; // the recording being heard, or null
    this.onchange = null;
    this._now = null;
  }

  play(key, samples, sr) {
    this._silence();
    const ctx = window.Tone.getContext().rawContext;
    const buf = ctx.createBuffer(1, samples.length, sr);
    buf.copyToChannel(samples, 0);
    const src = ctx.createBufferSource();
    const gain = ctx.createGain();
    src.buffer = buf;
    src.connect(gain);
    gain.connect(ctx.destination);
    const now = { src, gain, ctx };
    src.onended = () => {
      gain.disconnect();
      if (this._now === now) { this._now = null; this._set(null); }
    };
    src.start();
    this._now = now;
    this._set(key);
  }

  stop() {
    if (!this._now) return;
    this._silence();
    this._set(null);
  }

  _silence() {
    if (!this._now) return;
    const { src, gain, ctx } = this._now;
    this._now = null;
    gain.gain.setValueAtTime(1, ctx.currentTime);
    gain.gain.linearRampToValueAtTime(0, ctx.currentTime + FADE);
    src.stop(ctx.currentTime + FADE);
  }

  _set(key) {
    this.key = key;
    this.onchange && this.onchange(key);
  }
}
