// Code-made synth instruments (no downloads). Each returns { node, play, releaseAll, dispose }.
import { createOrgan } from './organ.js';

const hz = (m) => window.Tone.Frequency(m, 'midi').toFrequency();

function mono(synth, extra = []) {
  // Monophonic synth with optional per-note glide (used for 808 slides).
  let last = -1;
  return {
    node: extra.length ? extra[extra.length - 1] : synth,
    play(m, time, dur, vel, opts = {}) {
      if (time <= last) time = last + 0.002;
      last = time;
      synth.portamento = opts.glide ? Math.min(0.12, dur * 0.4) : 0;
      synth.triggerAttackRelease(hz(m), Math.max(0.03, dur), time, vel);
    },
    releaseAll() { try { synth.triggerRelease(); } catch (e) { /* idle */ } },
    dispose() { synth.dispose(); extra.forEach((n) => n.dispose()); },
  };
}

function poly(synth, extra = []) {
  return {
    node: extra.length ? extra[extra.length - 1] : synth,
    play(m, time, dur, vel) { synth.triggerAttackRelease(hz(m), Math.max(0.03, dur), time, vel); },
    releaseAll() { try { synth.releaseAll(); } catch (e) { /* idle */ } },
    dispose() { synth.dispose(); extra.forEach((n) => n.dispose()); },
  };
}

export function createSynth(preset) {
  const T = window.Tone;
  switch (preset) {
    case '808': {
      const s = new T.MonoSynth({
        oscillator: { type: 'sine' }, volume: -5, // was -2: too hot next to other parts; exports are limited anyway
        envelope: { attack: 0.004, decay: 0.4, sustain: 0.8, release: 0.3 },
        filter: { type: 'lowpass', frequency: 3000, Q: 0.5 },
        filterEnvelope: { attack: 0.001, decay: 0.08, sustain: 0.3, release: 0.2, baseFrequency: 300, octaves: 3 },
      });
      const sat = new T.Distortion({ distortion: 0.35, wet: 0.35 });
      s.connect(sat);
      return mono(s, [sat]);
    }
    case 'sub': {
      const s = new T.MonoSynth({
        oscillator: { type: 'sine' }, volume: -5,
        envelope: { attack: 0.01, decay: 0.2, sustain: 0.9, release: 0.25 },
        filter: { type: 'lowpass', frequency: 1200 }, filterEnvelope: { baseFrequency: 1200, octaves: 0 },
      });
      return mono(s);
    }
    case 'reese': {
      const s = new T.MonoSynth({
        oscillator: { type: 'fatsawtooth', count: 3, spread: 35 }, volume: -10,
        envelope: { attack: 0.01, decay: 0.3, sustain: 0.85, release: 0.3 },
        filter: { type: 'lowpass', frequency: 900, Q: 2 },
        filterEnvelope: { attack: 0.02, decay: 0.6, sustain: 0.5, release: 0.4, baseFrequency: 180, octaves: 2.5 },
      });
      return mono(s);
    }
    case 'acid': {
      const s = new T.MonoSynth({
        oscillator: { type: 'sawtooth' }, volume: -10,
        envelope: { attack: 0.003, decay: 0.2, sustain: 0.4, release: 0.1 },
        filter: { type: 'lowpass', Q: 9 },
        filterEnvelope: { attack: 0.002, decay: 0.18, sustain: 0.1, release: 0.1, baseFrequency: 160, octaves: 4.5 },
      });
      return mono(s);
    }
    case 'synthbass': {
      const s = new T.MonoSynth({
        oscillator: { type: 'fatsawtooth', count: 2, spread: 10 }, volume: -8,
        envelope: { attack: 0.004, decay: 0.25, sustain: 0.6, release: 0.15 },
        filter: { type: 'lowpass', Q: 1.5 },
        filterEnvelope: { attack: 0.002, decay: 0.2, sustain: 0.3, release: 0.2, baseFrequency: 220, octaves: 3 },
      });
      return mono(s);
    }
    case 'supersaw': {
      const s = new T.PolySynth(T.Synth, { oscillator: { type: 'fatsawtooth', count: 5, spread: 40 }, envelope: { attack: 0.01, decay: 0.3, sustain: 0.65, release: 0.6 }, volume: -16 });
      s.maxPolyphony = 24;
      return poly(s);
    }
    case 'sawlead': {
      const s = new T.PolySynth(T.Synth, { oscillator: { type: 'fatsawtooth', count: 2, spread: 14 }, envelope: { attack: 0.01, decay: 0.2, sustain: 0.7, release: 0.25 }, volume: -12 });
      return poly(s);
    }
    case 'squarelead': {
      const s = new T.PolySynth(T.Synth, { oscillator: { type: 'square' }, envelope: { attack: 0.005, decay: 0.15, sustain: 0.6, release: 0.2 }, volume: -16 });
      return poly(s);
    }
    case 'pluck': {
      const s = new T.PolySynth(T.Synth, { oscillator: { type: 'fattriangle', count: 3, spread: 18 }, envelope: { attack: 0.002, decay: 0.28, sustain: 0.05, release: 0.3 }, volume: -8 });
      return poly(s);
    }
    case 'chip': {
      const s = new T.PolySynth(T.Synth, { oscillator: { type: 'pulse', width: 0.25 }, envelope: { attack: 0.001, decay: 0.1, sustain: 0.5, release: 0.05 }, volume: -18 });
      return poly(s);
    }
    case 'organ-drawbar': return createOrgan('drawbar');
    case 'organ-rock': return createOrgan('rock');
    case 'fmbell': {
      const s = new T.PolySynth(T.FMSynth, {
        harmonicity: 3.01, modulationIndex: 12, volume: -10,
        envelope: { attack: 0.001, decay: 1.4, sustain: 0, release: 1.2 },
        modulationEnvelope: { attack: 0.002, decay: 0.4, sustain: 0, release: 0.3 },
      });
      return poly(s);
    }
    case 'softbell': {
      const s = new T.PolySynth(T.AMSynth, { harmonicity: 2, volume: -10, envelope: { attack: 0.02, decay: 2, sustain: 0.1, release: 2 } });
      return poly(s);
    }
    case 'warmpad': {
      const s = new T.PolySynth(T.Synth, { oscillator: { type: 'fatsawtooth', count: 3, spread: 22 }, envelope: { attack: 0.6, decay: 0.5, sustain: 0.8, release: 1.8 }, volume: -18 });
      const f = new T.Filter({ type: 'lowpass', frequency: 1600, Q: 0.6 });
      s.connect(f);
      return poly(s, [f]);
    }
    case 'darkpad': {
      const s = new T.PolySynth(T.Synth, { oscillator: { type: 'fattriangle', count: 3, spread: 30 }, envelope: { attack: 0.8, decay: 0.6, sustain: 0.8, release: 2.2 }, volume: -12 });
      const f = new T.Filter({ type: 'lowpass', frequency: 750, Q: 1 });
      s.connect(f);
      return poly(s, [f]);
    }
    default: {
      const s = new T.PolySynth(T.Synth, { volume: -10 });
      return poly(s);
    }
  }
}
