// Recording latency: how late the microphone hears what the app plays (speaker delay + mic delay).
// A take recorded against the click is late by exactly this round trip, so it has to be shifted back.
// The browser's own numbers (baseLatency, outputLatency, the mic track's latency) are often missing or
// too small, so Humwave measures it for free: during each count-in, the mic hears the four clicks
// through the speakers, and their echo in the recording gives the real delay. With headphones the
// clicks can't be heard, and the browser's estimate is used instead.

const KEY = 'humwave.latency.v1';
const KEEP = 5; // measurements kept per device; the median is used

// A metronome tick that is easy to find again in a recording: a short falling chirp (sounds like a
// wood block). A plain square-wave beep repeats every cycle, so it can't be pinned down to the sample.
export function makeTick(sr, accent) {
  const n = Math.round(0.016 * sr);
  const d = new Float32Array(n);
  const f0 = accent ? 5200 : 3800;
  const f1 = accent ? 1500 : 1100;
  let ph = 0;
  for (let i = 0; i < n; i++) {
    const x = i / n;
    ph += (2 * Math.PI * f0 * Math.pow(f1 / f0, x)) / sr;
    const env = Math.min(1, i / (0.0006 * sr)) * Math.exp(-4.5 * x) * Math.min(1, (n - i) / (0.002 * sr));
    d[i] = 0.5 * env * Math.sin(ph);
  }
  return d;
}

// Finds how late the clicks arrive in a recording.
// rec: mic samples starting at the audio-clock time `recStart`; clicks: [{ t, ref }] scheduled times and
// the sample data that was played. Returns { delay (s), score, each: per-click scores } or null.
export function findDelay(rec, sr, recStart, clicks, maxLag = 0.5) {
  if (!clicks.length) return null;
  const L = Math.round(maxLag * sr);
  const sum = new Float64Array(L + 1);
  const per = [];
  for (const c of clicks) {
    const ref = c.ref;
    const n = ref.length;
    let rr = 0;
    for (let k = 0; k < n; k++) rr += ref[k] * ref[k];
    const s0 = Math.round((c.t - recStart) * sr);
    if (s0 < 0 || s0 + L + n > rec.length) return null;
    // Normalised cross-correlation for every lag, with a running window energy.
    const ncc = new Float32Array(L + 1);
    let xx = 0;
    for (let k = 0; k < n; k++) xx += rec[s0 + k] * rec[s0 + k];
    for (let lag = 0; lag <= L; lag++) {
      const b = s0 + lag;
      if (lag > 0) xx += rec[b + n - 1] * rec[b + n - 1] - rec[b - 1] * rec[b - 1];
      let dot = 0;
      for (let k = 0; k < n; k++) dot += ref[k] * rec[b + k];
      ncc[lag] = xx > 1e-12 ? dot / Math.sqrt(rr * xx) : 0;
      sum[lag] += ncc[lag];
    }
    per.push(ncc);
  }
  // Polarity is the same for every click (the speaker may flip it), so add first, then take the size.
  let best = 0;
  let bestLag = -1;
  for (let lag = 0; lag <= L; lag++) {
    const v = Math.abs(sum[lag]) / clicks.length;
    if (v > best) { best = v; bestLag = lag; }
  }
  if (bestLag < 0) return null;
  // Room echoes arrive after the direct sound: prefer an earlier peak that is nearly as strong.
  const lookBack = Math.round(0.03 * sr);
  for (let lag = Math.max(0, bestLag - lookBack); lag < bestLag; lag++) {
    const v = Math.abs(sum[lag]) / clicks.length;
    if (v >= 0.8 * best && v >= Math.abs(sum[lag - 1] || 0) / clicks.length && v >= Math.abs(sum[lag + 1]) / clicks.length) { bestLag = lag; best = v; break; }
  }
  return { delay: bestLag / sr, score: best, each: per.map((p) => Math.abs(p[bestLag])) };
}

// A measurement only counts when every click is clearly there at the same delay.
export function trustworthy(found) {
  return !!found && found.score >= 0.3 && found.each.every((s) => s >= 0.15);
}

function load() {
  try { return JSON.parse(localStorage.getItem(KEY)) || {}; } catch (e) { return {}; }
}

function deviceKey(ctx, stream) {
  const track = stream && stream.getAudioTracks()[0];
  const s = (track && track.getSettings && track.getSettings()) || {};
  const sink = typeof ctx.sinkId === 'string' ? ctx.sinkId : '';
  return `${s.deviceId || track?.label || 'mic'}|${sink || 'out'}`;
}

const median = (a) => { const s = [...a].sort((x, y) => x - y); return s[Math.floor(s.length / 2)]; };

export function remember(ctx, stream, delay) {
  const all = load();
  const k = deviceKey(ctx, stream);
  all[k] = [...(all[k] || []), Math.round(delay * 1e4) / 10].slice(-KEEP); // milliseconds, 0.1 ms steps
  try { localStorage.setItem(KEY, JSON.stringify(all)); } catch (e) { /* storage full: the estimate still works */ }
}

// The shift (seconds) to take off a recording made on this mic and output.
export function latencyFor(ctx, stream) {
  const m = load()[deviceKey(ctx, stream)];
  if (m && m.length) return { sec: median(m) / 1000, measured: true, n: m.length };
  const track = stream && stream.getAudioTracks()[0];
  const s = (track && track.getSettings && track.getSettings()) || {};
  const input = typeof s.latency === 'number' && s.latency < 1 ? s.latency : 0;
  const est = (ctx.baseLatency || 0) + (ctx.outputLatency || 0) + input;
  return { sec: Math.min(0.3, est), measured: false, n: 0 };
}
