// A Voice is one playable instrument with its own effects chain.
import { FxChain } from './fxchain.js';
import { createSynth } from './synths.js';
import { createKit } from './drums.js';
import { createSfx } from './sfx.js';
import { loadSoundfont } from './soundfont.js';
import { loadSampleSet, DeepSampler } from './sampler.js';
import { createTake } from './voicetake.js';
import { retain, release } from './memory.js';

const hz = (m) => window.Tone.Frequency(m, 'midi').toFrequency();

export class Voice {
  constructor(inst, settings, destination) {
    this.inst = inst;
    this.fx = new FxChain(settings, { amp: inst.cat === 'guitar' && inst.src.type === 'deep' && inst.src.dir === 'guitar-electric' });
    this.fx.output.connect(destination);
    this.src = null;
    retain(inst); // its samples stay in memory while this voice exists
    this.ready = this._init();
  }

  async _init() {
    const src = this.inst.src;
    this.complete = Promise.resolve();
    if (src.type === 'deep') {
      // Real multisampled instrument (loudness layers, round robins, release noises).
      const data = await loadSampleSet(src.dir);
      if (this.disposed) return;
      const s = new DeepSampler(data, this.fx.input, { mute: this.inst.mute });
      this.complete = Promise.all([data.complete, this.fx.cabReady]);
      this.src = s;
    } else if (src.type === 'sf') {
      const buffers = await loadSoundfont(src, this.inst.range);
      if (this.disposed) return;
      const T = window.Tone;
      const sampler = new T.Sampler({ urls: buffers, release: this.inst.release ?? 0.6, attack: 0.002 });
      sampler.connect(this.fx.input);
      this.src = {
        play: (m, time, dur, vel) => sampler.triggerAttackRelease(hz(m), Math.max(0.05, dur), time, vel),
        releaseAll: () => sampler.releaseAll(),
        dispose: () => sampler.dispose(),
      };
    } else if (src.type === 'synth') {
      const s = createSynth(src.preset);
      s.node.connect(this.fx.input);
      this.src = s;
    } else if (src.type === 'kit') {
      const k = createKit(src.kit);
      this.complete = k.complete || Promise.resolve();
      k.node.connect(this.fx.input);
      this.src = k;
    } else if (src.type === 'sfx') {
      const s = createSfx(src.sfx);
      s.node.connect(this.fx.input);
      this.src = s;
    } else if (src.type === 'take') {
      const s = await createTake(this.inst, this.fx.input);
      if (this.disposed) return;
      this.src = s;
    }
    await this.fx.ready;
    return this;
  }

  play(m, time, dur, vel, opts) {
    if (!this.src || this.disposed) return;
    try { this.src.play(m, time, dur, vel, opts); } catch (e) { console.warn('play failed', e); }
  }

  setSettings(s) { this.fx.apply(s); }
  releaseAll() { try { this.src && this.src.releaseAll(); } catch (e) { /* idle */ } }
  dispose() {
    if (this.disposed) return;
    this.disposed = true;
    release(this.inst);
    try { this.src && this.src.dispose(); } catch (e) { /* gone */ }
    this.fx.dispose();
  }
}
