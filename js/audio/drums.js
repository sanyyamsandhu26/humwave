// Code-made drum kits. Notes follow General MIDI drum numbers so exports open in FL Studio's FPC
// and any other drum plugin: 36 kick, 37 rim, 38 snare, 39 clap, 42 closed hat, 46 open hat,
// 45 low tom, 48 high tom, 49 crash, 51 ride, 54 tambourine, 56 cowbell, 63/64 congas, 70 shaker.
// Live kits (real: ...) play a recorded acoustic drum kit (Virtuosity Drums, CC0) for every drum it has and
// fall back to the code-made sounds for the rest (claps, shakers, cowbells...). realMap swaps hits, e.g. rock
// snares are rimshots.
import { loadSampleSet, DeepSampler } from "./sampler.js";

const KITS = {
  '808trap': { kick: { f: 42, decay: 1.1, oct: 6, drive: 0.4 }, snare: { tone: 190, noise: 0.16, hp: 1800 }, clap: { hp: 1200, decay: 0.2 }, hat: { decay: 0.045, hp: 8000 }, openHat: { decay: 0.32 } },
  boombap: { kick: { f: 50, decay: 0.45, oct: 4, drive: 0.25 }, snare: { tone: 180, noise: 0.22, hp: 1200 }, clap: { hp: 1000, decay: 0.18 }, hat: { decay: 0.06, hp: 6500 }, openHat: { decay: 0.25 }, lofi: 0.3, real: "drums-acoustic" },
  909: { kick: { f: 48, decay: 0.5, oct: 5, drive: 0.3 }, snare: { tone: 200, noise: 0.18, hp: 1500 }, clap: { hp: 1100, decay: 0.22 }, hat: { decay: 0.05, hp: 9000 }, openHat: { decay: 0.35 } },
  rock: { kick: { f: 55, decay: 0.4, oct: 3.5, drive: 0.15 }, snare: { tone: 210, noise: 0.25, hp: 900 }, clap: { hp: 1000, decay: 0.2 }, hat: { decay: 0.07, hp: 6000 }, openHat: { decay: 0.4 }, roomy: true, real: "drums-acoustic", realMap: { 38: 40 } },
  acoustic: { kick: { f: 58, decay: 0.35, oct: 3, drive: 0 }, snare: { tone: 220, noise: 0.2, hp: 1000 }, clap: { hp: 1000, decay: 0.18 }, hat: { decay: 0.06, hp: 7000 }, openHat: { decay: 0.35 }, soft: true, real: "drums-acoustic" },
  lofi: { kick: { f: 52, decay: 0.4, oct: 3.5, drive: 0.1 }, snare: { tone: 190, noise: 0.18, hp: 900 }, clap: { hp: 900, decay: 0.16 }, hat: { decay: 0.05, hp: 5000 }, openHat: { decay: 0.22 }, lofi: 0.6, soft: true, real: "drums-acoustic" },
  rnb: { kick: { f: 46, decay: 0.6, oct: 5, drive: 0.15 }, snare: { tone: 240, noise: 0.1, hp: 2500 }, clap: { hp: 2000, decay: 0.12, snap: true }, hat: { decay: 0.04, hp: 9000 }, openHat: { decay: 0.25 } },
  dnb: { kick: { f: 55, decay: 0.3, oct: 4, drive: 0.25 }, snare: { tone: 230, noise: 0.15, hp: 1800 }, clap: { hp: 1300, decay: 0.15 }, hat: { decay: 0.035, hp: 9000 }, openHat: { decay: 0.2 } },
  pop: { kick: { f: 50, decay: 0.45, oct: 5, drive: 0.2 }, snare: { tone: 210, noise: 0.17, hp: 1600 }, clap: { hp: 1300, decay: 0.2 }, hat: { decay: 0.045, hp: 9000 }, openHat: { decay: 0.3 } },
  afro: { kick: { f: 50, decay: 0.45, oct: 4, drive: 0.1 }, snare: { tone: 260, noise: 0.12, hp: 2000 }, clap: { hp: 1300, decay: 0.15 }, hat: { decay: 0.04, hp: 8000 }, openHat: { decay: 0.25 }, soft: true },
  phonk: { kick: { f: 44, decay: 0.9, oct: 6, drive: 0.7 }, snare: { tone: 190, noise: 0.18, hp: 1500 }, clap: { hp: 1200, decay: 0.2 }, hat: { decay: 0.04, hp: 7500 }, openHat: { decay: 0.3 }, lofi: 0.3 },
  '808retro': { kick: { f: 47, decay: 0.6, oct: 5, drive: 0.1 }, snare: { tone: 180, noise: 0.3, hp: 1000, gated: true }, clap: { hp: 1000, decay: 0.25 }, hat: { decay: 0.05, hp: 8000 }, openHat: { decay: 0.3 }, roomy: true },
  cinematic: { kick: { f: 38, decay: 1.4, oct: 3, drive: 0.2 }, snare: { tone: 150, noise: 0.4, hp: 600 }, clap: { hp: 800, decay: 0.3 }, hat: { decay: 0.08, hp: 6000 }, openHat: { decay: 0.6 }, roomy: true },
  none: null,
};

// The recorded sample set a kit plays (js/audio/memory.js keeps it loaded while the kit is in use), or null.
export function kitSampleDir(kitId) {
  return (KITS[kitId] || KITS["808trap"])?.real || null;
}

export function createKit(kitId) {
  const T = window.Tone;
  const cfg = KITS[kitId] || KITS['808trap'];
  const out = new T.Gain(cfg.soft ? 0.8 : 1);
  const nodes = [out];
  const bus = new T.Gain(1);
  nodes.push(bus);
  if (cfg.roomy) {
    const room = new T.Freeverb({ roomSize: 0.6, dampening: 3000, wet: 0.12 });
    bus.connect(room); room.connect(out); nodes.push(room);
  } else bus.connect(out);

  const mk = (n) => { nodes.push(n); return n; };
  const guard = {};
  const safe = (key, time) => { const t = Math.max(time, (guard[key] || 0) + 0.003); guard[key] = t; return t; };
  // Each drum voice is built the first time its note plays: a song that never hits the cowbell or the
  // crash no longer keeps those synths (and their never-ending Tone signals) running.
  // In an offline render (export) everything is built up front: Tone.Offline hands the global context back
  // to the live one while it renders, so a voice built mid-render would land in the wrong context.
  const ctx = T.getContext();
  const lazies = [];
  const lazy = (build) => { let v = null; const get = () => v || (v = build()); lazies.push(get); return get; };
  // Small, repeatable per-hit variation (no drummer hits the same way twice): no machine-gun hats.
  let seed = 0x2f6e2b1;
  const rnd = () => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 4294967296; };
  const jit = (amt) => 1 + (rnd() * 2 - 1) * amt;

  // Kick: pitched sine drop, a touch of drive. Soft kicks have less beater click (a smaller pitch sweep).
  const kick = lazy(() => {
    const drive = mk(new T.Distortion({ context: ctx, distortion: 0.3 + cfg.kick.drive * 0.6, wet: cfg.kick.drive }));
    const s = mk(new T.MembraneSynth({ context: ctx, pitchDecay: 0.045, octaves: cfg.kick.oct, oscillator: { type: 'sine' }, envelope: { attack: 0.001, decay: cfg.kick.decay, sustain: 0, release: 0.1 }, volume: 2 }));
    s.chain(drive, bus);
    return s;
  });
  // Snare: tone + wires (noise). A ghost note is a light stick: mostly the drum's tone, with a little short,
  // dark wire buzz. A backbeat or an accent drives the wires: louder, brighter and ringing longer.
  const snare = lazy(() => {
    const tone = mk(new T.MembraneSynth({ context: ctx, pitchDecay: 0.02, octaves: 1.5, envelope: { attack: 0.001, decay: 0.12, sustain: 0, release: 0.05 }, volume: -8 }));
    const hp = mk(new T.Filter({ context: ctx, type: 'highpass', frequency: cfg.snare.hp }));
    const lp = mk(new T.Filter({ context: ctx, type: 'lowpass', frequency: 20000, Q: 0.7 }));
    const noise = mk(new T.NoiseSynth({ context: ctx, noise: { type: 'white' }, envelope: { attack: 0.001, decay: cfg.snare.noise, sustain: 0, release: 0.03 }, volume: -4 }));
    tone.connect(bus); noise.chain(hp, lp, bus);
    return { tone, noise, lp };
  });
  // Clap: band-passed noise with quick re-hits.
  const clap = lazy(() => {
    const bp = mk(new T.Filter({ context: ctx, type: 'bandpass', frequency: cfg.clap.snap ? 2600 : 1500, Q: 1.2 }));
    const hp = mk(new T.Filter({ context: ctx, type: 'highpass', frequency: cfg.clap.hp }));
    const s = mk(new T.NoiseSynth({ context: ctx, noise: { type: 'white' }, envelope: { attack: 0.001, decay: cfg.clap.decay, sustain: 0, release: 0.05 }, volume: -1 }));
    s.chain(bp, hp, bus);
    return s;
  });
  // Hats: high-passed noise. Soft tip strokes are short and thin; hard strokes open up with more body.
  const hat = lazy(() => {
    const hp = mk(new T.Filter({ context: ctx, type: 'highpass', frequency: cfg.hat.hp, Q: 0.7 }));
    const s = mk(new T.NoiseSynth({ context: ctx, noise: { type: 'white' }, envelope: { attack: 0.001, decay: cfg.hat.decay, sustain: 0, release: 0.02 }, volume: -10 }));
    s.chain(hp, bus);
    return { s, hp };
  });
  const openHat = lazy(() => {
    const hp = mk(new T.Filter({ context: ctx, type: 'highpass', frequency: cfg.hat.hp - 1000, Q: 0.7 }));
    const s = mk(new T.NoiseSynth({ context: ctx, noise: { type: 'white' }, envelope: { attack: 0.002, decay: cfg.openHat.decay, sustain: 0, release: 0.1 }, volume: -13 }));
    s.chain(hp, bus);
    return s;
  });
  // Cymbals.
  const crash = lazy(() => { const s = mk(new T.MetalSynth({ context: ctx, envelope: { attack: 0.001, decay: 1.4, release: 0.5 }, harmonicity: 5.1, modulationIndex: 40, resonance: 5000, octaves: 1.5, volume: -24 })); s.connect(bus); return s; });
  const ride = lazy(() => { const s = mk(new T.MetalSynth({ context: ctx, envelope: { attack: 0.001, decay: 0.5, release: 0.2 }, harmonicity: 3.1, modulationIndex: 16, resonance: 7000, octaves: 1, volume: -28 })); s.connect(bus); return s; });
  // Toms, rim, congas.
  const tom = lazy(() => { const s = mk(new T.MembraneSynth({ context: ctx, pitchDecay: 0.05, octaves: 2, envelope: { attack: 0.001, decay: 0.35, sustain: 0, release: 0.1 }, volume: -4 })); s.connect(bus); return s; });
  const rim = lazy(() => { const s = mk(new T.MembraneSynth({ context: ctx, pitchDecay: 0.005, octaves: 1, envelope: { attack: 0.001, decay: 0.04, sustain: 0, release: 0.02 }, volume: -10 })); s.connect(bus); return s; });
  const conga = lazy(() => { const s = mk(new T.MembraneSynth({ context: ctx, pitchDecay: 0.015, octaves: 1.2, envelope: { attack: 0.001, decay: 0.2, sustain: 0, release: 0.05 }, volume: -8 })); s.connect(bus); return s; });
  // Cowbell, shaker, tambourine.
  const bell = lazy(() => {
    const bp = mk(new T.Filter({ context: ctx, type: 'bandpass', frequency: 900, Q: 3 }));
    const s = mk(new T.PolySynth(T.Synth, { context: ctx, oscillator: { type: 'square' }, envelope: { attack: 0.001, decay: 0.25, sustain: 0, release: 0.05 }, volume: -14 }));
    s.chain(bp, bus);
    return s;
  });
  const shaker = lazy(() => {
    const hp = mk(new T.Filter({ context: ctx, type: 'highpass', frequency: 6000 }));
    const s = mk(new T.NoiseSynth({ context: ctx, noise: { type: 'white' }, envelope: { attack: 0.004, decay: 0.05, sustain: 0, release: 0.02 }, volume: -18 }));
    s.chain(hp, bus);
    return s;
  });
  const tamb = lazy(() => {
    const hp = mk(new T.Filter({ context: ctx, type: 'highpass', frequency: 7000 }));
    const s = mk(new T.NoiseSynth({ context: ctx, noise: { type: 'white' }, envelope: { attack: 0.001, decay: 0.12, sustain: 0, release: 0.05 }, volume: -14 }));
    s.chain(hp, bus);
    return s;
  });

  if (ctx.isOffline) lazies.forEach((get) => get());

  function hitSnare(time, v) {
    const { tone, noise, lp } = snare();
    const t = safe('s', time);
    // Wires: level follows v^1.6 (a 0.3 ghost note's buzz sits about 6 dB further under its tone than a
    // backbeat's does), decay from 0.73x (ghost) to 1.15x (accent), and the buzz darkens from 16 kHz to about
    // 4 kHz on a ghost.
    noise.envelope.decay = cfg.snare.noise * (0.55 + 0.6 * v) * jit(0.06);
    lp.frequency.setValueAtTime(Math.min(20000, 3000 + 17000 * Math.pow(v, 2.5)), t);
    tone.envelope.decay = 0.12 * (0.7 + 0.3 * v);
    tone.triggerAttackRelease(cfg.snare.tone * jit(0.012), 0.1, t, v);
    noise.triggerAttackRelease(cfg.snare.gated ? 0.18 : 0.1, t, Math.pow(v, 1.6));
  }

  // Recorded kit (loads in the background; the code-made kit plays until it is ready).
  let real = null;
  let complete = Promise.resolve();
  if (cfg.real) {
    complete = loadSampleSet(cfg.real)
      .then((data) => { real = new DeepSampler(data, bus); return data.complete; })
      .catch((e) => console.warn(e));
  }

  function play(m, time, dur, vel) {
    const v = Math.max(0.05, Math.min(1, vel));
    if (real && real.play(cfg.realMap?.[m] ?? m, time, dur, v) !== false) return;
    switch (m) {
      case 35: case 36: {
        const k = kick();
        k.octaves = cfg.kick.oct * (0.7 + 0.3 * v);
        k.triggerAttackRelease(cfg.kick.f * jit(0.004), 0.5, safe('k', time), v);
        break;
      }
      case 38: case 40: hitSnare(time, v); break;
      case 39: {
        // A clap is several hands that never land at exactly the same gaps.
        const c = clap();
        const t = safe('c', time);
        const t3 = t + 0.024 * jit(0.1);
        c.triggerAttackRelease(0.02, t, v * 0.7);
        c.triggerAttackRelease(0.02, t + 0.012 * jit(0.15), v * 0.75);
        c.triggerAttackRelease(0.1, t3, v);
        guard.c = t3;
        break;
      }
      case 42: case 44: {
        const h = hat();
        const t = safe('h', time);
        h.s.envelope.decay = cfg.hat.decay * (0.55 + 0.6 * v) * jit(0.08);
        h.hp.frequency.setValueAtTime(cfg.hat.hp * (1.2 - 0.3 * v) * jit(0.05), t);
        h.s.triggerAttackRelease(0.03, t, v);
        break;
      }
      case 46: {
        const o = openHat();
        o.envelope.decay = cfg.openHat.decay * (0.7 + 0.4 * v) * jit(0.06);
        o.triggerAttackRelease(0.2, safe('o', time), v);
        break;
      }
      case 49: case 57: crash().triggerAttackRelease(300 * jit(0.01), 1, safe('y', time), v); break;
      case 51: case 59: ride().triggerAttackRelease(500 * jit(0.01), 0.3, safe('i', time), v); break;
      // Toms and congas sound a little sharper when hit hard (the head stretches), as real ones do.
      case 41: case 43: case 45: tom().triggerAttackRelease(90 * (0.98 + 0.04 * v) * jit(0.01), 0.3, safe('t', time), v); break;
      case 47: case 48: case 50: tom().triggerAttackRelease(150 * (0.98 + 0.04 * v) * jit(0.01), 0.3, safe('t', time), v); break;
      case 37: rim().triggerAttackRelease(1700 * jit(0.01), 0.04, safe('r', time), v); break;
      case 63: case 62: conga().triggerAttackRelease(330 * (0.98 + 0.04 * v) * jit(0.01), 0.15, safe('g', time), v); break;
      case 64: conga().triggerAttackRelease(220 * (0.98 + 0.04 * v) * jit(0.01), 0.2, safe('g', time), v); break;
      case 56: { const t = safe('b', time); bell().triggerAttackRelease([540, 800], 0.2, t, v); break; }
      case 70: case 69: { const s = shaker(); s.envelope.decay = 0.05 * jit(0.12); s.triggerAttackRelease(0.04, safe('m', time), v * jit(0.08)); break; }
      case 54: tamb().triggerAttackRelease(0.1, safe('n', time), v); break;
      default: rim().triggerAttackRelease(1200, 0.04, safe('r', time), v * 0.6);
    }
  }

  return {
    node: out,
    lofi: cfg.lofi || 0,
    play,
    complete,
    releaseAll() {},
    dispose() { if (real) real.dispose(); nodes.forEach((n) => { try { n.dispose(); } catch (e) { /* gone */ } }); },
  };
}
