// Per-stem effects chain driven by simple 0..1 settings:
// grit (drive), wah, chorus, phaser, lofi (tape wobble + dull top), bright (tone), energy (compression),
// delay (echo) and space (reverb). Every effect is always present and fades in with its setting,
// so moving a slider never needs a rebuild.

export const DEFAULT_SOUND = { grit: 0, wah: 0, chorus: 0, phaser: 0, lofi: 0, bright: 0.6, energy: 0.5, delay: 0, space: 0.3, humanize: 0.3, volume: 0.8 };

export class FxChain {
  // opts.amp: this is a real guitar recorded straight in, so it goes through a guitar amp and speaker cabinet
  // (always, even clean, like a real rig); everything else skips the cabinet.
  constructor(settings = {}, opts = {}) {
    const T = window.Tone;
    this.amp = !!opts.amp;
    this.s = { ...DEFAULT_SOUND, ...settings };
    this.input = new T.Gain(1);
    this.wah = new T.AutoWah({ baseFrequency: 250, octaves: 3.5, sensitivity: -30, Q: 2.5, wet: 0 });
    // Amp pre-stage: tighten the lows and push the mids before the drive, like an overdrive pedal into an amp.
    this.preTight = new T.Filter({ type: "highpass", frequency: 20, Q: 0.6 });
    this.preMid = new T.Filter({ type: "peaking", frequency: 720, Q: 0.9, gain: 0 });
    this.drive = new T.Distortion({ distortion: 0.4, oversample: '2x', wet: 0 });
    // Speaker-cabinet roll-off after the drive: steep (24 dB/octave), like a real guitar speaker, so
    // distortion sounds warm instead of fizzy.
    this.driveTone = new T.Filter({ type: "lowpass", frequency: 20000, Q: 0.6, rolloff: -24 });
    // Amp-cabinet "body": a warm mid bump that grows with grit, so driven guitars sound full, not fizzy.
    this.body = new T.Filter({ type: "peaking", frequency: 480, Q: 0.8, gain: 0 });
    // Speaker cabinet (amp instruments only): low cut, cabinet thump, boxy dip, speaker presence peak.
    this.cabLow = new T.Filter({ type: "highpass", frequency: 20, Q: 0.7 });
    this.cabThump = new T.Filter({ type: "peaking", frequency: 115, Q: 1.2, gain: 0 });
    this.cabBox = new T.Filter({ type: "peaking", frequency: 420, Q: 1, gain: 0 });
    this.cabPresence = new T.Filter({ type: "peaking", frequency: 2300, Q: 1, gain: 0 });
    // Level match: distortion makes things much louder; turn it back down so Grit changes tone, not volume.
    this.driveTrim = new T.Gain(1);
    this.chorus = new T.Chorus({ frequency: 1.5, delayTime: 3.5, depth: 0.7, wet: 0 }).start();
    this.phaser = new T.Phaser({ frequency: 0.4, octaves: 3, baseFrequency: 400, wet: 0 });
    this.wobble = new T.Vibrato({ frequency: 0.6, depth: 0, wet: 1 });
    this.lowCut = new T.Filter({ type: 'highpass', frequency: 20, Q: 0.5 });
    this.tone = new T.Filter({ type: 'lowpass', frequency: 12000, Q: 0.4 });
    this.comp = new T.Compressor({ threshold: -18, ratio: 3, attack: 0.01, release: 0.15 });
    this.echo = new T.FeedbackDelay({ delayTime: '8n.', feedback: 0.3, wet: 0 });
    this.verb = new T.Reverb({ decay: 2.5, preDelay: 0.02, wet: 0.15 });
    this.out = new T.Volume(0);
    this.output = this.out;
    this.input.chain(this.wah, this.preTight, this.preMid, this.drive, this.driveTone, this.cabLow, this.cabThump, this.cabBox, this.cabPresence, this.body, this.driveTrim, this.chorus, this.phaser, this.wobble, this.lowCut, this.tone, this.comp, this.echo, this.verb, this.out);
    this.ready = this.verb.ready || Promise.resolve();
    this._decay = 2.5;
    this.apply(this.s, true);
  }

  apply(settings = {}, immediate = false) {
    this.s = { ...this.s, ...settings };
    const s = this.s;
    const ramp = (param, v) => { if (immediate) param.value = v; else param.rampTo(v, 0.08); };
    ramp(this.wah.wet, s.wah * 0.9);
    this.drive.distortion = 0.25 + s.grit * 0.75;
    ramp(this.drive.wet, Math.min(1, s.grit * 1.3));
    if (this.amp) {
      ramp(this.preTight.frequency, 60 + s.grit * 100);
      ramp(this.preMid.gain, s.grit * 7);
      ramp(this.driveTone.frequency, 7200 - s.grit * 2600); // a guitar speaker hardly reproduces anything above ~5-7 kHz
      ramp(this.cabLow.frequency, 80);
      ramp(this.cabThump.gain, 3);
      ramp(this.cabBox.gain, -2.5 - s.grit * 2);
      ramp(this.cabPresence.gain, 2.5);
      ramp(this.body.gain, s.grit * 3);
    } else {
      ramp(this.driveTone.frequency, s.grit > 0 ? 7000 - s.grit * 3200 : 20000);
      ramp(this.body.gain, s.grit * 6);
    }
    ramp(this.driveTrim.gain, Math.pow(10, (-s.grit * 13) / 20));
    ramp(this.chorus.wet, s.chorus * 0.8);
    ramp(this.phaser.wet, s.phaser * 0.8);
    ramp(this.wobble.depth, s.lofi * 0.12);
    ramp(this.lowCut.frequency, 20 + s.lofi * 180);
    const toneHz = 700 * Math.pow(18000 / 700, s.bright) * (1 - s.lofi * 0.6);
    ramp(this.tone.frequency, Math.max(500, toneHz));
    ramp(this.comp.threshold, -8 - s.energy * 22);
    ramp(this.comp.ratio, 1.5 + s.energy * 5);
    ramp(this.echo.wet, s.delay * 0.45);
    ramp(this.verb.wet, Math.min(0.75, s.space * 0.6));
    const db = s.volume <= 0.001 ? -Infinity : 20 * Math.log10(s.volume);
    ramp(this.out.volume, db);
    const decay = 0.8 + s.space * 6;
    if (Math.abs(decay - this._decay) > 0.4) {
      this._decay = decay;
      clearTimeout(this._decayTimer);
      const setDecay = () => { try { this.verb.decay = decay; this.ready = this.verb.ready || this.ready; } catch (e) { /* ignore */ } };
      if (immediate) setDecay(); else this._decayTimer = setTimeout(setDecay, 250);
    }
  }

  dispose() {
    clearTimeout(this._decayTimer);
    [this.input, this.wah, this.preTight, this.preMid, this.drive, this.driveTone, this.cabLow, this.cabThump, this.cabBox, this.cabPresence, this.body, this.driveTrim, this.chorus, this.phaser, this.wobble, this.lowCut, this.tone, this.comp, this.echo, this.verb, this.out]
      .forEach((n) => { try { n.dispose(); } catch (e) { /* already gone */ } });
  }
}

// Master bus: rumble filter, gentle glue compression, a limiter and a soft safety clip, plus analysers
// for the visuals. (Exports also go through a true brick-wall limiter afterwards, see export/render.js.)
export class MasterBus {
  constructor(toDestination = true) {
    const T = window.Tone;
    this.input = new T.Gain(0.75);
    // Below ~28 Hz is felt more than heard, and on most speakers not at all; it only eats headroom.
    this.rumble = new T.Filter({ type: "highpass", frequency: 28, Q: 0.7 });
    this.comp = new T.Compressor({ threshold: -14, ratio: 2.5, attack: 0.02, release: 0.2 });
    this.limiter = new T.Limiter(-2);
    // Soft clip: straight up to 0.8, then rounds off smoothly below 1.0 instead of crackling.
    this.clip = new T.WaveShaper((x) => { const a = Math.abs(x); return a <= 0.8 ? x : Math.sign(x) * (0.8 + 0.18 * Math.tanh((a - 0.8) / 0.18)); }, 2048);
    this.fft = new T.Analyser("fft", 256);
    this.wave = new T.Analyser("waveform", 512);
    this.input.chain(this.rumble, this.comp, this.limiter, this.clip);
    this.clip.connect(this.fft);
    this.clip.connect(this.wave);
    if (toDestination) this.clip.toDestination();
    this.output = this.clip;
  }
  dispose() { [this.input, this.rumble, this.comp, this.limiter, this.clip, this.fft, this.wave].forEach((n) => n.dispose()); }
}
