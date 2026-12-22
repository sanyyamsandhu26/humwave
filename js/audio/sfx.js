// Code-made sound effects. A note's length sets how long the effect lasts; its pitch shifts it.

export function createSfx(type) {
  const T = window.Tone;
  // Nodes are made when a note plays. During an export the app's live context is the current one again by
  // then, so every node is told which context it belongs to (otherwise it can't connect, and stays silent).
  const context = T.getContext();
  const out = new T.Gain(0.8);
  const hits = new Set(); // effects that are sounding or about to

  // One playing effect. Everything it makes goes through its own `bus`, so it can be stopped by itself.
  function newHit() {
    const hit = { nodes: [], timer: 0 };
    hit.make = (Type, options) => { const n = new Type({ context, ...options }); hit.nodes.push(n); return n; };
    hit.bus = hit.make(T.Gain, { gain: 1 }).connect(out);
    hits.add(hit);
    return hit;
  }
  function free(hit) {
    clearTimeout(hit.timer);
    hit.nodes.forEach((n) => { try { n.dispose(); } catch (e) { /* gone */ } });
    hits.delete(hit);
  }
  // Frees an effect once it has been heard to its end (context time). Exports skip this: their clock runs
  // ahead of the audio, so it would cut the sound short, and the whole voice is disposed right after anyway.
  function freeAfter(hit, end) {
    if (context.isOffline) return;
    clearTimeout(hit.timer);
    hit.timer = setTimeout(() => free(hit), Math.max(0, end - context.currentTime) * 1000 + 200);
  }
  const semis = (m) => Math.pow(2, (m - 60) / 12);

  function play(m, time, dur, vel) {
    const v = Math.max(0.05, Math.min(1, vel));
    const k = semis(m);
    const hit = newHit();
    const { make, bus } = hit;
    let end = time + dur + 0.05; // when this effect goes quiet
    switch (type) {
      case 'riser': case 'downlifter': {
        const up = type === 'riser';
        const noise = make(T.Noise, { type: 'white' });
        const bp = make(T.Filter, { type: 'bandpass', Q: 2 });
        const g = make(T.Gain, { gain: 0 });
        const osc = make(T.Oscillator, { type: 'sawtooth', frequency: 200 * k });
        const og = make(T.Gain, { gain: 0 });
        noise.chain(bp, g, bus); osc.chain(og, bus);
        const [f0, f1] = up ? [300, 9000] : [9000, 200];
        bp.frequency.setValueAtTime(f0, time); bp.frequency.exponentialRampToValueAtTime(f1, time + dur);
        osc.frequency.setValueAtTime(up ? 150 * k : 900 * k, time); osc.frequency.exponentialRampToValueAtTime(up ? 1200 * k : 80 * k, time + dur);
        g.gain.setValueAtTime(up ? 0.001 : v * 0.6, time); g.gain.exponentialRampToValueAtTime(up ? v * 0.6 : 0.001, time + dur);
        og.gain.setValueAtTime(up ? 0.001 : v * 0.08, time); og.gain.exponentialRampToValueAtTime(up ? v * 0.08 : 0.001, time + dur);
        noise.start(time).stop(time + dur + 0.05); osc.start(time).stop(time + dur + 0.05);
        break;
      }
      case 'impact': {
        const boom = make(T.MembraneSynth, { pitchDecay: 0.2, octaves: 4, envelope: { attack: 0.001, decay: 1.8, sustain: 0, release: 0.5 }, volume: 2 });
        const noise = make(T.NoiseSynth, { envelope: { attack: 0.001, decay: 0.6, sustain: 0, release: 0.3 }, volume: -10 });
        const lp = make(T.Filter, { type: 'lowpass', frequency: 2500 });
        boom.connect(bus); noise.chain(lp, bus);
        end = time + 2.1; // the boom rings on past the note
        boom.triggerAttackRelease(38 * k, 1.5, time, v); noise.triggerAttackRelease(0.5, time, v);
        break;
      }
      case 'subdrop': {
        const osc = make(T.Oscillator, { type: 'sine', frequency: 90 * k });
        const g = make(T.Gain, { gain: 0 });
        osc.chain(g, bus);
        const d = Math.max(0.4, dur);
        osc.frequency.setValueAtTime(90 * k, time); osc.frequency.exponentialRampToValueAtTime(28, time + d);
        g.gain.setValueAtTime(v, time); g.gain.exponentialRampToValueAtTime(0.001, time + d);
        end = time + d + 0.05;
        osc.start(time).stop(end);
        break;
      }
      case 'sweep': {
        const noise = make(T.Noise, { type: 'pink' });
        const f = make(T.Filter, { type: 'lowpass', Q: 6 });
        const g = make(T.Gain, { gain: 0 });
        noise.chain(f, g, bus);
        const half = dur / 2;
        f.frequency.setValueAtTime(200, time); f.frequency.exponentialRampToValueAtTime(8000 * k, time + half); f.frequency.exponentialRampToValueAtTime(200, time + dur);
        g.gain.setValueAtTime(0.001, time); g.gain.exponentialRampToValueAtTime(v * 0.5, time + half); g.gain.exponentialRampToValueAtTime(0.001, time + dur);
        noise.start(time).stop(time + dur + 0.05);
        break;
      }
      case 'laser': {
        const osc = make(T.Oscillator, { type: 'square', frequency: 2400 * k });
        const g = make(T.Gain, { gain: 0 });
        osc.chain(g, bus);
        const d = Math.min(0.3, Math.max(0.1, dur));
        osc.frequency.setValueAtTime(2400 * k, time); osc.frequency.exponentialRampToValueAtTime(90, time + d);
        g.gain.setValueAtTime(v * 0.2, time); g.gain.exponentialRampToValueAtTime(0.001, time + d);
        end = time + d + 0.02;
        osc.start(time).stop(end);
        break;
      }
      case 'glitch': {
        const osc = make(T.Oscillator, { type: 'square', frequency: 440 * k });
        const g = make(T.Gain, { gain: 0 });
        osc.chain(g, bus);
        const step = 0.045;
        const n = Math.max(2, Math.floor(dur / step));
        for (let i = 0; i < n; i++) {
          const t = time + i * step;
          osc.frequency.setValueAtTime((200 + ((i * 7919) % 1800)) * k, t);
          g.gain.setValueAtTime(i % 2 ? 0 : v * 0.15, t);
        }
        g.gain.setValueAtTime(0, time + n * step);
        end = time + n * step + 0.02;
        osc.start(time).stop(end);
        break;
      }
      case 'vinyl': {
        const noise = make(T.Noise, { type: 'pink' });
        const bp = make(T.Filter, { type: 'bandpass', frequency: 3000, Q: 0.5 });
        const g = make(T.Gain, { gain: v * 0.06 });
        const pops = make(T.Noise, { type: 'white' });
        const pg = make(T.Gain, { gain: 0 });
        noise.chain(bp, g, bus); pops.chain(pg, bus);
        for (let t = time; t < time + dur; t += 0.05 + ((t * 1000) % 7) * 0.03) {
          pg.gain.setValueAtTime(v * 0.25, t); pg.gain.setValueAtTime(0, t + 0.002);
        }
        noise.start(time).stop(time + dur); pops.start(time).stop(time + dur);
        break;
      }
      case 'scratch': {
        const noise = make(T.Noise, { type: 'white' });
        const bp = make(T.Filter, { type: 'bandpass', Q: 5 });
        const g = make(T.Gain, { gain: 0 });
        noise.chain(bp, g, bus);
        const step = 0.09;
        const n = Math.max(2, Math.floor(Math.min(dur, 1.5) / step));
        for (let i = 0; i < n; i++) {
          const t = time + i * step;
          bp.frequency.setValueAtTime(i % 2 ? 2500 * k : 600 * k, t);
          bp.frequency.exponentialRampToValueAtTime(i % 2 ? 600 * k : 2500 * k, t + step * 0.9);
          g.gain.setValueAtTime(v * 0.6, t); g.gain.linearRampToValueAtTime(0.02, t + step * 0.95);
        }
        end = time + n * step;
        noise.start(time).stop(end);
        break;
      }
      case 'airhorn': {
        const g = make(T.Gain, { gain: 0 });
        const oscs = [0, 7, 12].map((iv, i) => make(T.Oscillator, { type: 'sawtooth', frequency: 233 * k * Math.pow(2, iv / 12), detune: (i - 1) * 8 }));
        oscs.forEach((o) => o.connect(g));
        g.connect(bus);
        const blasts = [[0, 0.1], [0.14, 0.1], [0.28, 0.55]];
        blasts.forEach(([s, l]) => { g.gain.setValueAtTime(v * 0.12, time + s); g.gain.setValueAtTime(0, time + s + l); });
        end = time + 0.9;
        oscs.forEach((o) => o.start(time).stop(end));
        break;
      }
      default: break;
    }
    freeAfter(hit, end);
  }

  return {
    node: out,
    play,
    // Stop: fade every effect out quickly (including ones scheduled but not heard yet), then free it.
    releaseAll() {
      if (context.isOffline) return;
      const now = context.currentTime;
      hits.forEach((hit) => {
        if (hit.stopped) return; // already fading
        hit.stopped = true;
        hit.bus.gain.setValueAtTime(1, now);
        hit.bus.gain.linearRampToValueAtTime(0, now + 0.04);
        freeAfter(hit, now + 0.04);
      });
    },
    dispose() { hits.forEach(free); out.dispose(); },
  };
}
