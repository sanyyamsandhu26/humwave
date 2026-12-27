// Per-stem effects chain driven by simple 0..1 settings:
// grit (drive), wah, chorus, phaser, lofi (tape wobble + dull top), bright (tone), energy (compression),
// delay (echo) and space (reverb). Every effect is always present and fades in with its setting,
// so moving a slider never needs a rebuild.

export const DEFAULT_SOUND = { grit: 0, wah: 0, chorus: 0, phaser: 0, lofi: 0, bright: 0.6, energy: 0.5, delay: 0, space: 0.3, humanize: 0.3, volume: 0.8 };

// Real guitar speaker cabinets (CC0 impulse responses from Freesound, see CREDITS.md), loaded once and shared.
// Clean guitars get the warm "godmode" mix, driven ones the balanced "even" V30, high gain the tight "brutal" V30.
const CABS = {};
// A convolver needs its impulse at the context's own sample rate, and exports render at a different rate than
// live playback, so each cabinet is decoded once per rate (decodeAudioData resamples to the context).
const CAB_FILES = {};
export function loadCab(name) {
  const ctx = window.Tone.getContext().rawContext;
  const key = `${name}@${ctx.sampleRate}`;
  if (!CABS[key]) {
    if (!CAB_FILES[name]) {
      CAB_FILES[name] = fetch(`samples/cabs/${name}.flac`)
        .then((r) => { if (!r.ok) throw new Error(`cab ${name}: ${r.status}`); return r.arrayBuffer(); });
    }
    CABS[key] = CAB_FILES[name]
      .then((b) => ctx.decodeAudioData(b.slice(0)))
      .catch((e) => { console.warn(e); delete CABS[key]; delete CAB_FILES[name]; return null; });
  }
  return CABS[key];
}
// Level of the recorded cabinet against the stand-in filters (measured so switching does not jump in volume).
const CAB_LEVEL = { godmode: 2.45, even: 2.75, brutal: 3.4 };
const cabFor = (grit) => (grit < 0.15 ? "godmode" : grit < 0.55 ? "even" : "brutal");

// Shared reverbs live on the master bus (one per audio context: live playback and each export). Stems feed
// them through sends, like a mixing desk, instead of each running its own reverb.
const BUSES = new WeakMap();
const busFor = () => BUSES.get(window.Tone.getContext().rawContext);

// Grit's drive curve: the clean sound (a straight line) blended with a distorted copy, more of it as Grit rises.
const DRIVE_ROOM = 8; // how far above full level a sound can go before the clean part clips
const DRIVEN = 2; // roughly how much louder the distorted copy is than the clean one at playing level
function driveBlend(grit) {
  const wet = Math.min(1, grit * 1.3) * Math.PI / 2;
  return { clean: Math.cos(wet), driven: Math.sin(wet) };
}
function driveCurve(grit) {
  const { clean, driven } = driveBlend(grit);
  const k = 25 + grit * 75;
  const curve = new Float32Array(16385); // odd length, so silence sits exactly on a point and stays silent
  for (let i = 0; i < curve.length; i++) {
    const x = (i / 8192 - 1) * DRIVE_ROOM;
    const c = Math.max(-1, Math.min(1, x));
    curve[i] = clean * x + driven * (3 + k) * c * (Math.PI / 9) / (Math.PI + k * Math.abs(c));
  }
  return curve;
}
// The two parts add up fully, which is louder than when they were out of step. Sound levels were set
// before that was fixed, so this extra is taken off again.
function blendGain(grit) {
  const { clean, driven } = driveBlend(grit);
  return (clean + driven * DRIVEN) / Math.hypot(clean, driven * DRIVEN);
}

// Effects are only built when first switched on and only wired in while they are on. An effect at zero
// in the Web Audio graph still costs the full CPU, and measured, a chain with everything idle cost about
// 22% of a core per stem: four stems were already more than the audio thread could render in time, which
// is what crackled. Switching an effect off waits a moment before unwiring it, so echoes and reverb tails
// fade out instead of being cut.
const ORDER = ['wah', 'preTight', 'preMid', 'drive', 'cabUnit', 'driveTone', 'body', 'driveTrim', 'chorus', 'phaser', 'wobble', 'lowCut', 'tone', 'comp', 'echo', 'localVerb'];

export class FxChain {
  // opts.amp: this is a real guitar recorded straight in, so it goes through a guitar amp and speaker cabinet
  // (always, even clean, like a real rig); everything else skips the cabinet.
  constructor(settings = {}, opts = {}) {
    const T = window.Tone;
    this.amp = !!opts.amp;
    this.s = { ...DEFAULT_SOUND, ...settings };
    this.nodes = {};
    this.input = new T.Gain(1);
    this.out = new T.Volume(0);
    this.output = this.out;
    this.cabReady = Promise.resolve();
    // Always-on, cheap: tone (Brightness) and the stem compressor (Energy).
    this.tone = this._n('tone', () => new T.Filter({ type: 'lowpass', frequency: 12000, Q: 0.4 }));
    this.comp = this._n('comp', () => new T.Compressor({ threshold: -18, ratio: 3, attack: 0.01, release: 0.15 }));
    // Reverb sends to the master's room and hall.
    this.bus = busFor();
    if (this.bus) {
      this.sendRoom = new T.Gain(0);
      this.sendHall = new T.Gain(0);
      this.out.connect(this.sendRoom); this.sendRoom.connect(this.bus.roomIn);
      this.out.connect(this.sendHall); this.sendHall.connect(this.bus.hallIn);
      this.ready = this.bus.ready;
    } else {
      this.ready = Promise.resolve();
    }
    this._wired = [];
    this.apply(this.s, true);
  }

  // Builds an effect the first time it is needed.
  _n(name, make) {
    if (!this.nodes[name]) this.nodes[name] = make();
    return this.nodes[name];
  }

  _build(name) {
    const T = window.Tone;
    switch (name) {
      case 'wah': return this._n(name, () => new T.AutoWah({ baseFrequency: 250, octaves: 3.5, sensitivity: -30, Q: 2.5, wet: 0 }));
      // Amp pre-stage: tighten the lows and push the mids before the drive, like an overdrive pedal into an amp.
      case 'preTight': return this._n(name, () => new T.Filter({ type: 'highpass', frequency: 20, Q: 0.6 }));
      case 'preMid': return this._n(name, () => new T.Filter({ type: 'peaking', frequency: 720, Q: 0.9, gain: 0 }));
      case 'drive': return this._n(name, () => this._buildDrive());
      // Non-amp drive roll-off: steep (24 dB/octave), so distortion sounds warm instead of fizzy.
      case 'driveTone': return this._n(name, () => new T.Filter({ type: 'lowpass', frequency: 20000, Q: 0.6, rolloff: -24 }));
      // A warm mid bump that grows with grit, so driven sounds are full, not thin.
      case 'body': return this._n(name, () => new T.Filter({ type: 'peaking', frequency: 480, Q: 0.8, gain: 0 }));
      // Level match: distortion makes things much louder; turn it back down so Grit changes tone, not volume.
      case 'driveTrim': return this._n(name, () => new T.Gain(1));
      case 'chorus': return this._n(name, () => new T.Chorus({ frequency: 1.5, delayTime: 3.5, depth: 0.7, wet: 0 }).start());
      case 'phaser': return this._n(name, () => new T.Phaser({ frequency: 0.4, octaves: 3, baseFrequency: 400, wet: 0 }));
      case 'wobble': return this._n(name, () => new T.Vibrato({ frequency: 0.6, depth: 0, wet: 1 }));
      case 'lowCut': return this._n(name, () => new T.Filter({ type: 'highpass', frequency: 20, Q: 0.5 }));
      case 'echo': return this._n(name, () => new T.FeedbackDelay({ delayTime: '8n.', feedback: 0.3, wet: 0 }));
      case 'localVerb': return this._n(name, () => new T.Reverb({ decay: 2.5, preDelay: 0.02, wet: 0 }));
      case 'cabUnit': return this._n(name, () => this._buildCab());
      default: return this.nodes[name];
    }
  }

  // Drive: a blend of the clean sound and a distorted copy, drawn as one curve. They used to be two separate
  // paths, but oversampling (which keeps the distortion from sounding harsh) made the distorted one a little
  // late, and some notes cancelled, by over 20 dB at low Grit. In one curve there is nothing to line up.
  _buildDrive() {
    const T = window.Tone;
    // A curve only covers -1..1, so louder sounds are turned down to fit; the curve turns them back up.
    const u = { input: new T.Gain(1 / DRIVE_ROOM), output: new T.WaveShaper() };
    u.output.oversample = '2x';
    u.dispose = () => { u.input.dispose(); u.output.dispose(); };
    u.input.connect(u.output);
    return u;
  }

  _setDrive(grit) {
    const u = this.nodes.drive;
    if (u.grit === grit) return;
    u.grit = grit;
    u.output.curve = driveCurve(grit);
  }

  // Speaker cabinet for the guitar amp: stand-in filters until the recorded cabinet loads, then only the
  // recording (the filters are unwired so they cost nothing).
  _buildCab() {
    const T = window.Tone;
    const u = {
      input: new T.Gain(1), output: new T.Gain(1), sim: new T.Gain(1), real: new T.Gain(0),
      driveTone: new T.Filter({ type: 'lowpass', frequency: 7200, Q: 0.6, rolloff: -24 }),
      low: new T.Filter({ type: 'highpass', frequency: 80, Q: 0.7 }),
      thump: new T.Filter({ type: 'peaking', frequency: 115, Q: 1.2, gain: 3 }),
      box: new T.Filter({ type: 'peaking', frequency: 420, Q: 1, gain: -2.5 }),
      presence: new T.Filter({ type: 'peaking', frequency: 2300, Q: 1, gain: 2.5 }),
      conv: new T.Convolver({ normalize: true }),
      // A gentle top-end trim after the cabinet that closes a little as Grit rises (high gain fizz lives up there).
      top: new T.Filter({ type: 'lowpass', frequency: 9000, Q: 0.5 }),
    };
    u.input.connect(u.sim);
    u.sim.chain(u.driveTone, u.low, u.thump, u.box, u.presence, u.output);
    u.input.connect(u.conv);
    u.conv.chain(u.top, u.real, u.output);
    u.dispose = () => Object.values(u).forEach((n) => { if (n && n.dispose && n !== u) try { n.dispose(); } catch (e) { /* gone */ } });
    return u;
  }

  // Which effects this sound needs right now, in signal order.
  _wanted() {
    const s = this.s;
    const on = new Set(['tone', 'comp']);
    if (s.wah > 0) on.add('wah');
    if (this.amp) ['preTight', 'preMid', 'drive', 'cabUnit', 'body', 'driveTrim'].forEach((k) => on.add(k));
    else if (s.grit > 0) ['drive', 'driveTone', 'body', 'driveTrim'].forEach((k) => on.add(k));
    if (s.chorus > 0) on.add('chorus');
    if (s.phaser > 0) on.add('phaser');
    if (s.lofi > 0) { on.add('wobble'); on.add('lowCut'); }
    if (s.delay > 0) on.add('echo');
    if (!this.bus && s.space > 0) on.add('localVerb');
    return on;
  }

  _wire(force = false) {
    const want = this._wanted();
    const had = new Set(this._wired);
    // Keep effects that just switched off for a moment so their tails fade, then unwire them.
    const dropping = [...had].some((k) => !want.has(k));
    if (dropping && !force) {
      had.forEach((k) => want.add(k));
      clearTimeout(this._dropTimer);
      this._dropTimer = setTimeout(() => { if (!this._gone) this._wire(true); }, 400);
    }
    const list = ORDER.filter((k) => want.has(k));
    if (list.join() === this._wired.join()) return;
    const UNITS = ['cabUnit', 'drive']; // built from several nodes, with their own way in and out
    const ins = (k) => (UNITS.includes(k) ? this.nodes[k].input : this.nodes[k]);
    const outs = (k) => (UNITS.includes(k) ? this.nodes[k].output : this.nodes[k]);
    list.forEach((k) => this._build(k));
    this.input.disconnect();
    this._wired.forEach((k) => { try { outs(k).disconnect(); } catch (e) { /* gone */ } });
    let prev = this.input;
    list.forEach((k) => { prev.connect(ins(k)); prev = outs(k); });
    prev.connect(this.out);
    this._wired = list;
  }

  apply(settings = {}, immediate = false) {
    this.s = { ...this.s, ...settings };
    const s = this.s;
    this._wire();
    const n = this.nodes;
    const ramp = (param, v) => { if (immediate) param.value = v; else param.rampTo(v, 0.08); };
    if (n.wah) ramp(n.wah.wet, s.wah * 0.9);
    if (n.drive) this._setDrive(s.grit);
    if (this.amp) {
      this._setCab(cabFor(s.grit));
      ramp(n.preTight.frequency, 60 + s.grit * 100);
      ramp(n.preMid.gain, s.grit * 7);
      const u = n.cabUnit;
      ramp(u.driveTone.frequency, 7200 - s.grit * 2600); // a guitar speaker hardly reproduces anything above ~5-7 kHz
      ramp(u.box.gain, -2.5 - s.grit * 2);
      ramp(u.top.frequency, 9500 - s.grit * 3500);
      ramp(n.body.gain, s.grit * 3);
    } else if (n.driveTone) {
      ramp(n.driveTone.frequency, s.grit > 0 ? 7000 - s.grit * 3200 : 20000);
      ramp(n.body.gain, s.grit * 6);
    }
    if (n.driveTrim) ramp(n.driveTrim.gain, Math.pow(10, (-s.grit * 13) / 20) / blendGain(s.grit));
    if (n.chorus) ramp(n.chorus.wet, s.chorus * 0.8);
    if (n.phaser) ramp(n.phaser.wet, s.phaser * 0.8);
    if (n.wobble) ramp(n.wobble.depth, s.lofi * 0.12);
    if (n.lowCut) ramp(n.lowCut.frequency, 20 + s.lofi * 180);
    const toneHz = 700 * Math.pow(18000 / 700, s.bright) * (1 - s.lofi * 0.6);
    ramp(this.tone.frequency, Math.max(500, toneHz));
    ramp(this.comp.threshold, -8 - s.energy * 22);
    ramp(this.comp.ratio, 1.5 + s.energy * 5);
    if (n.echo) ramp(n.echo.wet, s.delay * 0.45);
    // Space: how much goes to the reverbs, and from room to hall as it grows (like the old 0.8 + 6 x space
    // seconds of decay). Equal-power amount, matching the old dry/wet blend.
    const amount = Math.sin(Math.min(0.75, s.space * 0.6) * Math.PI / 2);
    if (this.bus) {
      const hall = Math.min(1, Math.max(0, (s.space - 0.3) / 0.4));
      ramp(this.sendRoom.gain, amount * Math.cos(hall * Math.PI / 2));
      ramp(this.sendHall.gain, amount * Math.sin(hall * Math.PI / 2));
    } else if (n.localVerb) ramp(n.localVerb.wet, Math.min(0.75, s.space * 0.6));
    const db = s.volume <= 0.001 ? -Infinity : 20 * Math.log10(s.volume);
    ramp(this.out.volume, db);
  }

  // Swap in the recorded cabinet once it has loaded (and when Grit moves into another cabinet's range).
  _setCab(name) {
    if (this._cabName === name) return;
    this._cabName = name;
    const u = this.nodes.cabUnit;
    this.cabReady = loadCab(name).then((buf) => {
      if (!buf || this._cabName !== name || this._gone) return;
      try { u.conv.buffer = buf; } catch (e) { console.warn('cabinet', e.message); return; } // keep the stand-in filters
      u.real.gain.value = CAB_LEVEL[name] ?? 2.8;
      if (!u.simCut) { u.simCut = true; u.sim.gain.value = 0; u.input.disconnect(u.sim); }
    });
  }

  dispose() {
    this._gone = true;
    clearTimeout(this._dropTimer);
    [this.input, this.out, this.sendRoom, this.sendHall, ...Object.values(this.nodes)]
      .forEach((n) => { try { n && n.dispose(); } catch (e) { /* already gone */ } });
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
    // Shared reverbs fed by every stem's sends: a room (around the old default Space) and a long hall.
    this.room = new T.Reverb({ decay: 2.2, preDelay: 0.015, wet: 1 });
    this.hall = new T.Reverb({ decay: 4.8, preDelay: 0.03, wet: 1 });
    this.roomIn = new T.Gain(1);
    this.hallIn = new T.Gain(1);
    this.roomIn.chain(this.room, this.input);
    this.hallIn.chain(this.hall, this.input);
    this.ready = Promise.all([this.room.ready, this.hall.ready]);
    BUSES.set(T.getContext().rawContext, this);
    this.fft = new T.Analyser("fft", 256);
    this.wave = new T.Analyser("waveform", 512);
    this.input.chain(this.rumble, this.comp, this.limiter, this.clip);
    this.clip.connect(this.fft);
    this.clip.connect(this.wave);
    if (toDestination) this.clip.toDestination();
    this.output = this.clip;
  }
  dispose() {
    if (BUSES.get(window.Tone.getContext().rawContext) === this) BUSES.delete(window.Tone.getContext().rawContext);
    [this.roomIn, this.hallIn, this.room, this.hall, this.input, this.rumble, this.comp, this.limiter, this.clip, this.fft, this.wave].forEach((n) => n.dispose());
  }
}
