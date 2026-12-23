// Tonewheel organ with a rotary speaker, made in code (no downloads).
//
// A recorded organ note can't do what an organist does: the rotary speaker has to keep turning through
// the whole part and speed up on held chords. So this models the instrument instead:
//   tonewheels -> drawbars (+ percussion, key click) -> tube preamp -> rotating horn and drum, two mics.
//
// Same interface as the other synths: { node, play, releaseAll, dispose }.

// Drawbars, as harmonics of the 16' tone: 16', 5 1/3', 8', 4', 2 2/3', 2', 1 3/5', 1 1/3', 1'.
const BAR_HARMONIC = [1, 3, 2, 4, 6, 8, 10, 12, 16];
// The wheels are geared to the tempered scale, so the fifths and thirds are not pure harmonics:
// they beat slowly against the octaves. That beating is a good part of the organ's warmth.
const TEMPER = { octave: 0, fifth: -1.955, third: 13.686 }; // cents
const TOP_WHEEL = 5925; // Hz, the highest tonewheel; anything above folds back an octave
const LOW_KEY = 48; // below this the 16' drawbar folds up an octave, like a console's bottom octave

export const ORGANS = {
  // Warm and round with a soft percussion "ping" on detached notes: soul, gospel, reggae, jazz.
  drawbar: { bars: '888400000', perc: { harmonic: 4, level: 0.55, decay: 0.09 }, click: 0.05, drive: 1.1, level: 0.245 },
  // More top and a pushed tube preamp: rock and ska.
  rock: { bars: '888640004', perc: null, click: 0.09, drive: 3.2, level: 0.205 },
};

// Rotor speeds in turns per second and how fast each rotor gets there (time constants in seconds).
// The light horn follows in about a second, the heavy drum takes about five.
const ROTOR = {
  horn: { slow: 0.77, fast: 6.75, up: 0.33, down: 0.4 },
  drum: { slow: 0.63, fast: 6.2, up: 1.8, down: 1.6 },
};
const HOLD = 1.6; // s: a note held at least this long is worth speeding the rotor up for
const REST = 5; // s: leave the rotor slow this long between swells, so it marks phrases, not every chord

const hz = (m) => 440 * Math.pow(2, (m - 69) / 12);
const dbGain = (d) => (d === 0 ? 0 : Math.pow(10, (-3 * (8 - d)) / 20)); // each drawbar step is 3 dB

export function createOrgan(kind) {
  const T = window.Tone;
  const spec = ORGANS[kind] || ORGANS.drawbar;
  const ctx = T.getContext().rawContext; // kept: an export's context is not the current one later on
  const bars = [...spec.bars].map(Number);
  const nodes = [];
  const keep = (n) => { nodes.push(n); return n; };
  const gain = (v) => { const g = keep(ctx.createGain()); g.gain.value = v; return g; };
  const filter = (type, f, q = 0.707, g = 0) => {
    const b = keep(ctx.createBiquadFilter());
    b.type = type; b.frequency.value = f; b.Q.value = q; b.gain.value = g;
    return b;
  };

  // ---- Tube preamp: rounds off gently and a little unevenly, so chords growl and single notes stay clean.
  const keys = gain(spec.drive);
  const tube = keep(ctx.createWaveShaper());
  const curve = new Float32Array(2049);
  const bias = 0.12;
  for (let i = 0; i < curve.length; i++) {
    const x = (i / 1024 - 1) * 4;
    curve[i] = Math.tanh(x + bias) - Math.tanh(bias);
  }
  tube.curve = curve;
  tube.oversample = '2x';
  const toTube = gain(0.25); // the curve covers -4..4
  const dcCut = filter('highpass', 30);
  const cab = filter('lowpass', 6500, 0.6); // the horn driver has little above this
  keys.connect(toTube); toTube.connect(tube); tube.connect(dcCut); dcCut.connect(cab);

  // ---- Rotary speaker. Each rotor is heard by a left and a right microphone a quarter turn apart.
  const merge = keep(ctx.createChannelMerger(2));
  const out = new T.Gain(spec.level / Math.pow(spec.drive, 0.6));
  T.connect(merge, out);
  const sources = [];
  const rotor = (speed, { doppler, swell, tilt }) => {
    // Two waves a quarter turn apart, started together and always steered together, so they stay locked.
    const quarter = [[0, 1], [1, 0]].map(([re, im]) => {
      const o = keep(ctx.createOscillator());
      o.setPeriodicWave(ctx.createPeriodicWave(new Float32Array([0, re]), new Float32Array([0, im]), { disableNormalization: true }));
      o.frequency.value = speed.slow;
      o.start(0);
      sources.push(o);
      return o;
    });
    const input = gain(1);
    quarter.forEach((lfo, side) => {
      const delay = keep(ctx.createDelay(0.02));
      delay.delayTime.value = 0.002;
      const dop = gain(-doppler); // coming closer = shorter path and louder
      lfo.connect(dop); dop.connect(delay.delayTime);
      const mic = gain(1 - swell);
      const am = gain(swell);
      lfo.connect(am); am.connect(mic.gain);
      input.connect(delay);
      let last = delay;
      if (tilt) { // the horn is duller when it points away
        const shelf = filter('highshelf', 2200, 0.707, -tilt);
        const t = gain(tilt);
        lfo.connect(t); t.connect(shelf.gain);
        delay.connect(shelf); last = shelf;
      }
      last.connect(mic);
      mic.connect(merge, 0, side);
    });
    return { input, params: quarter.map((o) => o.frequency), speed };
  };
  const horn = rotor(ROTOR.horn, { doppler: 0.00028, swell: 0.22, tilt: 3 });
  const drum = rotor(ROTOR.drum, { doppler: 0.00006, swell: 0.16, tilt: 0 });
  const hi = filter('highpass', 800), lo = filter('lowpass', 800);
  cab.connect(hi); hi.connect(horn.input);
  const flip = gain(-1); // a 12 dB/octave crossover needs one side inverted, or there is a hole at 800 Hz
  cab.connect(lo); lo.connect(flip); flip.connect(drum.input);

  const spin = (time, fast) => [horn, drum].forEach(({ params, speed }) => params.forEach((p) => {
    p.setTargetAtTime(fast ? speed.fast : speed.slow, time, fast ? speed.up : speed.down);
  }));
  let slowSince = null; // when the rotor last went back to slow
  let fastUntil = -1;
  // The player's left hand: speed up on a held chord, back to slow when it ends.
  function lever(time, dur) {
    if (slowSince === null) slowSince = time;
    if (dur < HOLD || time < fastUntil || time - slowSince < REST) return;
    spin(time + 0.25, true);
    fastUntil = time + dur;
    slowSince = fastUntil;
    spin(fastUntil, false);
  }

  // ---- Notes
  const waves = new Map();
  // The drawbars of one tuning group as a single wave, folded where the real wheels run out.
  function waveFor(m) {
    const root = hz(m - 12); // the 16' tone
    const groups = { octave: {}, fifth: {}, third: {} };
    bars.forEach((d, i) => {
      if (!d) return;
      let h = BAR_HARMONIC[i];
      const g = h % 5 === 0 ? 'third' : h % 3 === 0 ? 'fifth' : 'octave';
      if (i === 0 && m < LOW_KEY) h = 2;
      while (root * h > TOP_WHEEL && h % 2 === 0) h /= 2;
      groups[g][h] = (groups[g][h] || 0) + dbGain(d);
    });
    return Object.entries(groups).filter(([, hs]) => Object.keys(hs).length).map(([g, hs]) => {
      const key = g + JSON.stringify(hs);
      if (!waves.has(key)) {
        const im = new Float32Array(17);
        Object.entries(hs).forEach(([h, a]) => { im[h] = a; });
        waves.set(key, ctx.createPeriodicWave(new Float32Array(17), im, { disableNormalization: true }));
      }
      return { wave: waves.get(key), cents: TEMPER[g] };
    });
  }

  // Key click: the contacts bounce for a few milliseconds as they close.
  const clickBuf = ctx.createBuffer(1, Math.round(ctx.sampleRate * 0.012), ctx.sampleRate);
  {
    const d = clickBuf.getChannelData(0);
    let seed = 7;
    for (let i = 0; i < d.length; i++) {
      seed = (seed * 16807) % 2147483647;
      d[i] = (seed / 1073741823.5 - 1) * Math.exp(-i / (ctx.sampleRate * 0.0025));
    }
  }
  const clickTone = filter('bandpass', 2400, 0.8);
  clickTone.connect(keys);

  const playing = new Set();
  let heldUntil = -1; // when the last key now down comes up
  let chordAt = -1;

  function click(time, level, list) {
    const s = ctx.createBufferSource();
    s.buffer = clickBuf;
    const g = ctx.createGain();
    g.gain.value = level;
    s.connect(g); g.connect(clickTone);
    s.start(time);
    list.push(s);
    return g;
  }

  function play(m, time, dur, vel) {
    const end = time + Math.max(0.04, dur);
    // An organ key has no touch: loudness comes from the foot pedal, over a small range.
    const level = 0.16 * (0.3 + 0.85 * vel);
    const amp = ctx.createGain();
    amp.gain.setValueAtTime(0, time);
    amp.gain.linearRampToValueAtTime(level, time + 0.003);
    amp.gain.setValueAtTime(level, end);
    amp.gain.linearRampToValueAtTime(0, end + 0.012);
    amp.connect(keys);
    const srcs = [];
    const extra = [amp];
    waveFor(m).forEach(({ wave, cents }, i) => {
      const o = ctx.createOscillator();
      o.setPeriodicWave(wave);
      o.frequency.value = hz(m - 12);
      o.detune.value = cents;
      o.connect(amp);
      o.start(time + i * 0.0012); // the nine contacts never close at quite the same moment
      o.stop(end + 0.02);
      srcs.push(o);
    });
    extra.push(click(time, spec.click * (0.6 + 0.8 * vel), srcs), click(end, spec.click * 0.35, srcs));
    // Percussion only sounds when no other key is down (notes of one chord count as one).
    const sameChord = time - chordAt < 0.03;
    if (!sameChord && time >= heldUntil - 0.01) chordAt = time;
    if (spec.perc && time - chordAt < 0.03) {
      const o = ctx.createOscillator();
      const g = ctx.createGain();
      let f = hz(m - 12) * spec.perc.harmonic;
      while (f > TOP_WHEEL) f /= 2;
      o.frequency.value = f;
      g.gain.setValueAtTime(0, time);
      g.gain.linearRampToValueAtTime(level * spec.perc.level * 2, time + 0.002);
      g.gain.setTargetAtTime(0, time + 0.002, spec.perc.decay);
      o.connect(g); g.connect(keys);
      o.start(time);
      o.stop(time + spec.perc.decay * 8);
      srcs.push(o); extra.push(g);
    }
    heldUntil = Math.max(heldUntil, end);
    lever(time, dur);

    const note = { amp, srcs, extra };
    playing.add(note);
    let left = srcs.length;
    srcs.forEach((s) => {
      s.onended = () => {
        s.disconnect();
        if (--left > 0) return;
        extra.forEach((n) => n.disconnect());
        playing.delete(note);
      };
    });
  }

  function releaseAll() {
    const now = ctx.currentTime;
    playing.forEach(({ amp, srcs, extra }) => {
      extra.forEach((g) => {
        g.gain.cancelScheduledValues(now);
        g.gain.setTargetAtTime(0, now, 0.006);
      });
      srcs.forEach((s) => { try { s.stop(now + 0.05); } catch (e) { /* already over */ } });
    });
    [horn, drum].forEach(({ params, speed }) => params.forEach((p) => {
      p.cancelScheduledValues(now);
      p.setTargetAtTime(speed.slow, now, speed.down);
    }));
    heldUntil = chordAt = fastUntil = -1;
    slowSince = null;
  }

  return {
    node: out,
    play,
    releaseAll,
    dispose() {
      try { releaseAll(); } catch (e) { /* the export's context has closed */ }
      sources.forEach((o) => { try { o.stop(); } catch (e) { /* gone */ } });
      nodes.forEach((n) => { try { n.disconnect(); } catch (e) { /* gone */ } });
      out.dispose();
    },
  };
}
