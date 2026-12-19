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

  // Kick: pitched sine drop, a touch of drive.
  const kickDrive = mk(new T.Distortion({ distortion: 0.3 + cfg.kick.drive * 0.6, wet: cfg.kick.drive }));
  const kick = mk(new T.MembraneSynth({ pitchDecay: 0.045, octaves: cfg.kick.oct, oscillator: { type: 'sine' }, envelope: { attack: 0.001, decay: cfg.kick.decay, sustain: 0, release: 0.1 }, volume: 2 }));
  kick.chain(kickDrive, bus);
  // Snare: tone + noise.
  const snTone = mk(new T.MembraneSynth({ pitchDecay: 0.02, octaves: 1.5, envelope: { attack: 0.001, decay: 0.12, sustain: 0, release: 0.05 }, volume: -8 }));
  const snHp = mk(new T.Filter({ type: 'highpass', frequency: cfg.snare.hp }));
  const snNoise = mk(new T.NoiseSynth({ noise: { type: 'white' }, envelope: { attack: 0.001, decay: cfg.snare.noise, sustain: 0, release: 0.03 }, volume: -4 }));
  snTone.connect(bus); snNoise.chain(snHp, bus);
  // Clap: band-passed noise with quick re-hits.
  const clBp = mk(new T.Filter({ type: 'bandpass', frequency: cfg.clap.snap ? 2600 : 1500, Q: 1.2 }));
  const clHp = mk(new T.Filter({ type: 'highpass', frequency: cfg.clap.hp }));
  const clap = mk(new T.NoiseSynth({ noise: { type: 'white' }, envelope: { attack: 0.001, decay: cfg.clap.decay, sustain: 0, release: 0.05 }, volume: -1 }));
  clap.chain(clBp, clHp, bus);
  // Hats: high-passed noise.
  const hatHp = mk(new T.Filter({ type: 'highpass', frequency: cfg.hat.hp, Q: 0.7 }));
  const hat = mk(new T.NoiseSynth({ noise: { type: 'white' }, envelope: { attack: 0.001, decay: cfg.hat.decay, sustain: 0, release: 0.02 }, volume: -10 }));
  hat.chain(hatHp, bus);
  const ohHp = mk(new T.Filter({ type: 'highpass', frequency: cfg.hat.hp - 1000, Q: 0.7 }));
  const openHat = mk(new T.NoiseSynth({ noise: { type: 'white' }, envelope: { attack: 0.002, decay: cfg.openHat.decay, sustain: 0, release: 0.1 }, volume: -13 }));
  openHat.chain(ohHp, bus);
  // Cymbals.
  const crash = mk(new T.MetalSynth({ envelope: { attack: 0.001, decay: 1.4, release: 0.5 }, harmonicity: 5.1, modulationIndex: 40, resonance: 5000, octaves: 1.5, volume: -24 }));
  const ride = mk(new T.MetalSynth({ envelope: { attack: 0.001, decay: 0.5, release: 0.2 }, harmonicity: 3.1, modulationIndex: 16, resonance: 7000, octaves: 1, volume: -28 }));
  crash.connect(bus); ride.connect(bus);
  // Toms, rim, congas.
  const tom = mk(new T.MembraneSynth({ pitchDecay: 0.05, octaves: 2, envelope: { attack: 0.001, decay: 0.35, sustain: 0, release: 0.1 }, volume: -4 }));
  const rim = mk(new T.MembraneSynth({ pitchDecay: 0.005, octaves: 1, envelope: { attack: 0.001, decay: 0.04, sustain: 0, release: 0.02 }, volume: -10 }));
  const conga = mk(new T.MembraneSynth({ pitchDecay: 0.015, octaves: 1.2, envelope: { attack: 0.001, decay: 0.2, sustain: 0, release: 0.05 }, volume: -8 }));
  tom.connect(bus); rim.connect(bus); conga.connect(bus);
  // Cowbell, shaker, tambourine.
  const bellBp = mk(new T.Filter({ type: 'bandpass', frequency: 900, Q: 3 }));
  const bell = mk(new T.PolySynth(T.Synth, { oscillator: { type: 'square' }, envelope: { attack: 0.001, decay: 0.25, sustain: 0, release: 0.05 }, volume: -14 }));
  bell.chain(bellBp, bus);
  const shHp = mk(new T.Filter({ type: 'highpass', frequency: 6000 }));
  const shaker = mk(new T.NoiseSynth({ noise: { type: 'white' }, envelope: { attack: 0.004, decay: 0.05, sustain: 0, release: 0.02 }, volume: -18 }));
  shaker.chain(shHp, bus);
  const tambHp = mk(new T.Filter({ type: 'highpass', frequency: 7000 }));
  const tamb = mk(new T.NoiseSynth({ noise: { type: 'white' }, envelope: { attack: 0.001, decay: 0.12, sustain: 0, release: 0.05 }, volume: -14 }));
  tamb.chain(tambHp, bus);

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
      case 35: case 36: kick.triggerAttackRelease(cfg.kick.f, 0.5, safe('k', time), v); break;
      case 38: case 40: {
        const t = safe('s', time);
        snTone.triggerAttackRelease(cfg.snare.tone, 0.1, t, v);
        snNoise.triggerAttackRelease(cfg.snare.gated ? 0.18 : 0.1, t, v);
        break;
      }
      case 39: {
        const t = safe('c', time);
        clap.triggerAttackRelease(0.02, t, v * 0.7);
        clap.triggerAttackRelease(0.02, t + 0.012, v * 0.75);
        clap.triggerAttackRelease(0.1, t + 0.024, v);
        guard.c = t + 0.024;
        break;
      }
      case 42: case 44: hat.triggerAttackRelease(0.03, safe('h', time), v); break;
      case 46: openHat.triggerAttackRelease(0.2, safe('o', time), v); break;
      case 49: case 57: crash.triggerAttackRelease(300, 1, safe('y', time), v); break;
      case 51: case 59: ride.triggerAttackRelease(500, 0.3, safe('i', time), v); break;
      case 41: case 43: case 45: tom.triggerAttackRelease(90, 0.3, safe('t', time), v); break;
      case 47: case 48: case 50: tom.triggerAttackRelease(150, 0.3, safe('t', time), v); break;
      case 37: rim.triggerAttackRelease(1700, 0.04, safe('r', time), v); break;
      case 63: case 62: conga.triggerAttackRelease(330, 0.15, safe('g', time), v); break;
      case 64: conga.triggerAttackRelease(220, 0.2, safe('g', time), v); break;
      case 56: { const t = safe('b', time); bell.triggerAttackRelease([540, 800], 0.2, t, v); break; }
      case 70: case 69: shaker.triggerAttackRelease(0.04, safe('m', time), v); break;
      case 54: tamb.triggerAttackRelease(0.1, safe('n', time), v); break;
      default: rim.triggerAttackRelease(1200, 0.04, safe('r', time), v * 0.6);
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
