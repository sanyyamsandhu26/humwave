// Code-made sound effects. A note's length sets how long the effect lasts; its pitch shifts it.

export function createSfx(type) {
  const T = window.Tone;
  const out = new T.Gain(0.8);
  const live = new Set();
  const track = (n) => { live.add(n); return n; };
  const later = (nodes, at) => {
    // Free one-off nodes once they're done (works in live and offline rendering).
    const src = nodes[0];
    src.onstop = () => setTimeout(() => nodes.forEach((n) => { try { n.dispose(); } catch (e) { /* gone */ } live.delete(n); }), 50);
    return at;
  };
  const semis = (m) => Math.pow(2, (m - 60) / 12);

  function play(m, time, dur, vel) {
    const v = Math.max(0.05, Math.min(1, vel));
    const k = semis(m);
    switch (type) {
      case 'riser': case 'downlifter': {
        const up = type === 'riser';
        const noise = track(new T.Noise('white'));
        const bp = track(new T.Filter({ type: 'bandpass', Q: 2 }));
        const g = track(new T.Gain(0));
        const osc = track(new T.Oscillator({ type: 'sawtooth', frequency: 200 * k }));
        const og = track(new T.Gain(0));
        noise.chain(bp, g, out); osc.chain(og, out);
        const [f0, f1] = up ? [300, 9000] : [9000, 200];
        bp.frequency.setValueAtTime(f0, time); bp.frequency.exponentialRampToValueAtTime(f1, time + dur);
        osc.frequency.setValueAtTime(up ? 150 * k : 900 * k, time); osc.frequency.exponentialRampToValueAtTime(up ? 1200 * k : 80 * k, time + dur);
        g.gain.setValueAtTime(up ? 0.001 : v * 0.6, time); g.gain.exponentialRampToValueAtTime(up ? v * 0.6 : 0.001, time + dur);
        og.gain.setValueAtTime(up ? 0.001 : v * 0.08, time); og.gain.exponentialRampToValueAtTime(up ? v * 0.08 : 0.001, time + dur);
        noise.start(time).stop(time + dur + 0.05); osc.start(time).stop(time + dur + 0.05);
        later([noise, bp, g], time); later([osc, og], time);
        break;
      }
      case 'impact': {
        const boom = track(new T.MembraneSynth({ pitchDecay: 0.2, octaves: 4, envelope: { attack: 0.001, decay: 1.8, sustain: 0, release: 0.5 }, volume: 2 }));
        const noise = track(new T.NoiseSynth({ envelope: { attack: 0.001, decay: 0.6, sustain: 0, release: 0.3 }, volume: -10 }));
        const lp = track(new T.Filter({ type: 'lowpass', frequency: 2500 }));
        boom.connect(out); noise.chain(lp, out);
        boom.triggerAttackRelease(38 * k, 1.5, time, v); noise.triggerAttackRelease(0.5, time, v);
        break;
      }
      case 'subdrop': {
        const osc = track(new T.Oscillator({ type: 'sine', frequency: 90 * k }));
        const g = track(new T.Gain(0));
        osc.chain(g, out);
        const d = Math.max(0.4, dur);
        osc.frequency.setValueAtTime(90 * k, time); osc.frequency.exponentialRampToValueAtTime(28, time + d);
        g.gain.setValueAtTime(v, time); g.gain.exponentialRampToValueAtTime(0.001, time + d);
        osc.start(time).stop(time + d + 0.05); later([osc, g], time);
        break;
      }
      case 'sweep': {
        const noise = track(new T.Noise('pink'));
        const f = track(new T.Filter({ type: 'lowpass', Q: 6 }));
        const g = track(new T.Gain(0));
        noise.chain(f, g, out);
        const half = dur / 2;
        f.frequency.setValueAtTime(200, time); f.frequency.exponentialRampToValueAtTime(8000 * k, time + half); f.frequency.exponentialRampToValueAtTime(200, time + dur);
        g.gain.setValueAtTime(0.001, time); g.gain.exponentialRampToValueAtTime(v * 0.5, time + half); g.gain.exponentialRampToValueAtTime(0.001, time + dur);
        noise.start(time).stop(time + dur + 0.05); later([noise, f, g], time);
        break;
      }
      case 'laser': {
        const osc = track(new T.Oscillator({ type: 'square', frequency: 2400 * k }));
        const g = track(new T.Gain(0));
        osc.chain(g, out);
        const d = Math.min(0.3, Math.max(0.1, dur));
        osc.frequency.setValueAtTime(2400 * k, time); osc.frequency.exponentialRampToValueAtTime(90, time + d);
        g.gain.setValueAtTime(v * 0.2, time); g.gain.exponentialRampToValueAtTime(0.001, time + d);
        osc.start(time).stop(time + d + 0.02); later([osc, g], time);
        break;
      }
      case 'glitch': {
        const osc = track(new T.Oscillator({ type: 'square', frequency: 440 * k }));
        const g = track(new T.Gain(0));
        osc.chain(g, out);
        const step = 0.045;
        const n = Math.max(2, Math.floor(dur / step));
        for (let i = 0; i < n; i++) {
          const t = time + i * step;
          osc.frequency.setValueAtTime((200 + ((i * 7919) % 1800)) * k, t);
          g.gain.setValueAtTime(i % 2 ? 0 : v * 0.15, t);
        }
        g.gain.setValueAtTime(0, time + n * step);
        osc.start(time).stop(time + n * step + 0.02); later([osc, g], time);
        break;
      }
      case 'vinyl': {
        const noise = track(new T.Noise('pink'));
        const bp = track(new T.Filter({ type: 'bandpass', frequency: 3000, Q: 0.5 }));
        const g = track(new T.Gain(v * 0.06));
        const pops = track(new T.Noise('white'));
        const pg = track(new T.Gain(0));
        noise.chain(bp, g, out); pops.chain(pg, out);
        for (let t = time; t < time + dur; t += 0.05 + ((t * 1000) % 7) * 0.03) {
          pg.gain.setValueAtTime(v * 0.25, t); pg.gain.setValueAtTime(0, t + 0.002);
        }
        noise.start(time).stop(time + dur); pops.start(time).stop(time + dur);
        later([noise, bp, g], time); later([pops, pg], time);
        break;
      }
      case 'scratch': {
        const noise = track(new T.Noise('white'));
        const bp = track(new T.Filter({ type: 'bandpass', Q: 5 }));
        const g = track(new T.Gain(0));
        noise.chain(bp, g, out);
        const step = 0.09;
        const n = Math.max(2, Math.floor(Math.min(dur, 1.5) / step));
        for (let i = 0; i < n; i++) {
          const t = time + i * step;
          bp.frequency.setValueAtTime(i % 2 ? 2500 * k : 600 * k, t);
          bp.frequency.exponentialRampToValueAtTime(i % 2 ? 600 * k : 2500 * k, t + step * 0.9);
          g.gain.setValueAtTime(v * 0.6, t); g.gain.linearRampToValueAtTime(0.02, t + step * 0.95);
        }
        noise.start(time).stop(time + n * step); later([noise, bp, g], time);
        break;
      }
      case 'airhorn': {
        const g = track(new T.Gain(0));
        const oscs = [0, 7, 12].map((iv, i) => track(new T.Oscillator({ type: 'sawtooth', frequency: 233 * k * Math.pow(2, iv / 12), detune: (i - 1) * 8 })));
        oscs.forEach((o) => o.connect(g));
        g.connect(out);
        const blasts = [[0, 0.1], [0.14, 0.1], [0.28, 0.55]];
        blasts.forEach(([s, l]) => { g.gain.setValueAtTime(v * 0.12, time + s); g.gain.setValueAtTime(0, time + s + l); });
        oscs.forEach((o) => o.start(time).stop(time + 0.9));
        later([oscs[0], g], time); oscs.slice(1).forEach((o) => later([o], time));
        break;
      }
      default: break;
    }
  }

  return {
    node: out,
    play,
    releaseAll() {},
    dispose() { live.forEach((n) => { try { n.dispose(); } catch (e) { /* gone */ } }); out.dispose(); },
  };
}
