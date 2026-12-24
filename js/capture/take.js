// A count-in take: four clicks, then a fixed number of bars, on the audio clock.
// It can be stopped at any moment, and it ends on time even when the tab is hidden (a timer drives it,
// not the screen refresh).

export class CountInTake {
  // now():        the audio clock in seconds
  // start, spb:   time of the first count-in click, seconds per beat
  // click(t, accent) plays one click and returns { data, src }
  // onbeat(phase, beatsLeft) once per beat, with phase 'countin' or 'recording'
  // onend({ from, to, bars }) with the part that was sung, or null when there is nothing to keep
  constructor({ now, start, spb, bars, click, onbeat, onend }) {
    Object.assign(this, { now, spb, bars, onbeat, onend });
    this.from = start + 4 * spb;
    this.to = this.from + bars * 4 * spb;
    this.over = false;
    this.shown = '';
    this.clicks = [];
    for (let b = 0; b < 4 + bars * 4; b++) {
      const t = start + b * spb;
      this.clicks.push({ t, ...click(t, b % 4 === 0) });
    }
    this.timer = setInterval(() => this._tick(), 25);
    this._tick();
  }

  // The count-in clicks as { t, ref }, for measuring the latency.
  get countIn() { return this.clicks.slice(0, 4).map((c) => ({ t: c.t, ref: c.data })); }

  _tick() {
    const t = this.now();
    if (t >= this.to) { this._end({ from: this.from, to: this.to, bars: this.bars }); return; }
    const counting = t < this.from;
    const left = Math.max(1, Math.ceil(((counting ? this.from : this.to) - t) / this.spb));
    const phase = counting ? 'countin' : 'recording';
    if (this.shown === phase + left) return;
    this.shown = phase + left;
    this.onbeat(phase, left);
  }

  // Stop now and keep what was sung so far. Less than one beat of it counts as nothing.
  stop() {
    const to = Math.min(this.now(), this.to);
    const beats = (to - this.from) / this.spb;
    this._end(beats < 1 ? null : { from: this.from, to, bars: Math.min(this.bars, Math.ceil(beats / 4)) });
  }

  // Stop now and keep nothing.
  cancel() { this._end(null); }

  _end(result) {
    if (this.over) return;
    this.over = true;
    clearInterval(this.timer);
    this.clicks.forEach(({ src }) => { try { src.stop(); src.disconnect(); } catch (e) { /* already done */ } });
    this.onend(result);
  }
}
