// Humwave live mode, phase 1: the real-time detector.
// Pure DSP with no DOM and no Web Audio, so the same class runs inside the AudioWorklet
// (live-processor.js) and on the main thread (bench.html times it block by block).
//
// Every buffer is allocated once in the constructor; process() allocates nothing except
// the small event objects it hands back when something happens.
//
//  - 2 s+ ring buffer of the input.
//  - Onsets: spectral flux (SuperFlux style, log magnitude, ±1-bin max filter on the previous
//    frame so vibrato doesn't fire) on 256-sample frames with a 128-sample hop, a running-median
//    threshold, a level gate and a 50 ms refractory gap. Causal: fires on the hop that crosses.
//  - Pitch: the input is low-passed and resampled to 16 kHz, then YIN runs every 5 ms (80 samples)
//    on the newest 256 + tauMax samples. Causal, no look-ahead.
//  - Notes: an onset opens a note at once with a provisional pitch (the last pitch heard), and the
//    first stable YIN estimate corrects it. A held note that moves more than ~0.7 semitone for
//    3 estimates becomes a legato note change. Silence or a long unvoiced stretch closes it.

const FFT_N = 256;
const HOP = 128;
const YIN_SR = 16000;
const YIN_HOP = 80;        // 5 ms at 16 kHz
const YIN_W = 256;         // 16 ms integration window
const MIN_F = 70, MAX_F = 1400;

export class LiveDetector {
  constructor(sampleRate, opts = {}) {
    const sr = this.sr = sampleRate;
    this.gateDb = opts.gateDb ?? -50;
    // Tuned on bench.html (2 seeds × 48/44.1 kHz): fewest false onsets inside held, vibrato and
    // gliding notes while keeping every beatbox hit.
    this.fluxDelta = opts.fluxDelta ?? 3;       // absolute flux floor (per bin, log units ×100)
    this.fluxRatio = opts.fluxRatio ?? 2.2;   // multiple of the running median
    this.gamma = opts.gamma ?? 100;             // log compression of the magnitudes
    this.refractory =Math.round((opts.refractoryMs ?? 50) * sr / 1000);
    this.yinThresh = opts.yinThresh ?? 0.15;

    // Ring buffer (power of two, at least 2 s).
    let n = 1; while (n < sr * 2) n <<= 1;
    this.ring = new Float32Array(n); this.mask = n - 1;
    this.pos = 0;                 // total samples written (frame index of the next sample)

    // FFT tables.
    this.win = new Float32Array(FFT_N);
    for (let i = 0; i < FFT_N; i++) this.win[i] = 0.5 - 0.5 * Math.cos(2 * Math.PI * i / FFT_N);
    this.re = new Float32Array(FFT_N); this.im = new Float32Array(FFT_N);
    this.rev = new Uint16Array(FFT_N);
    const bits = Math.log2(FFT_N);
    for (let i = 0; i < FFT_N; i++) { let r = 0; for (let b = 0; b < bits; b++) r |= ((i >> b) & 1) << (bits - 1 - b); this.rev[i] = r; }
    this.cos = new Float32Array(FFT_N / 2); this.sin = new Float32Array(FFT_N / 2);
    for (let i = 0; i < FFT_N / 2; i++) { this.cos[i] = Math.cos(-2 * Math.PI * i / FFT_N); this.sin[i] = Math.sin(-2 * Math.PI * i / FFT_N); }
    this.bins = FFT_N / 2 + 1;
    this.mag = new Float32Array(this.bins); this.prevMag = new Float32Array(this.bins);
    this.hopCount = 0;
    this.fluxHist = new Float32Array(24); this.fluxSort = new Float32Array(24); this.fluxIdx = 0;
    this.lastOnset = -1e9;
    this.flux = 0; this.thresh = 0;

    // Level (RMS of the newest hop, smoothed envelope).
    this.hopSq = 0; this.hopN = 0;
    this.rmsDb = -120; this.env = 0; this.envDb = -120;   // envDb: peak-following, steadier than rmsDb on low notes
    this.envHist = new Float32Array(6).fill(-120); this.envIdx = 0;

    // Resampler to 16 kHz: two cascaded biquad low-passes at 6 kHz (Butterworth), then linear pick.
    this.step = sr / YIN_SR;
    this.phase = 0; this.prevF = 0;
    const lp = biquadLP(sr, 6000, Math.SQRT1_2);
    this.lp = lp; this.z = new Float32Array(4);
    this.ring16 = new Float32Array(4096); this.pos16 = 0;
    this.tauMin = Math.floor(YIN_SR / MAX_F);
    this.tauMax = Math.ceil(YIN_SR / MIN_F);
    this.d = new Float32Array(this.tauMax + 2);
    this.yinBuf = new Float32Array(YIN_W + this.tauMax + 2);
    this.since16 = 0; this.onset16 = -1e9;

    // Pitch / note state.
    this.f0 = 0; this.conf = 0; this.voiced = false;
    this.lastMidi = null;           // last stable pitch (provisional pitch for the next onset)
    this.cand = 0; this.candN = 0;  // stability tracking
    this.note = null;               // { midi, provisional, start }
    this.unvoicedFrames = 0; this.quietSamples = 0;
    this.driftN = 0;
  }

  // Feed one block (any length, usually 128). Returns an array of events or null.
  process(x) {
    let events = null;
    const push = (e) => { (events || (events = [])).push(e); };
    const ring = this.ring, mask = this.mask;
    for (let i = 0; i < x.length; i++) {
      const s = x[i];
      ring[this.pos & mask] = s;
      this.pos++;
      this.hopSq += s * s; this.hopN++;
      // Low-pass + resample to 16 kHz.
      const f = this.filt(s);
      this.phase += 1;
      while (this.phase >= this.step) {
        this.phase -= this.step;
        const frac = 1 - this.phase;   // where 16k sample lands between prev and current input sample
        this.ring16[this.pos16 & 4095] = this.prevF + (f - this.prevF) * frac;
        this.pos16++; this.since16++;
        // Every 5 ms; every 2.5 ms while a fresh note is still waiting for its pitch.
        const hop16 = this.note && this.note.provisional ? YIN_HOP >> 1 : YIN_HOP;
        if (this.since16 >= hop16 && this.pos16 >= YIN_W + this.tauMax + 2) { this.since16 = 0; this.runYin(push); }
      }
      this.prevF = f;
      if (++this.hopCount >= HOP) { this.hopCount = 0; this.runOnset(push); }
    }
    return events;
  }

  filt(s) {
    const c = this.lp, z = this.z;
    // Direct form II transposed, two sections in series.
    let y = c.b0 * s + z[0]; z[0] = c.b1 * s - c.a1 * y + z[1]; z[1] = c.b2 * s - c.a2 * y;
    const y2 = c.b0 * y + z[2]; z[2] = c.b1 * y - c.a1 * y2 + z[3]; z[3] = c.b2 * y - c.a2 * y2;
    return y2;
  }

  runOnset(push) {
    // Level of the newest hop.
    const rms = Math.sqrt(this.hopSq / Math.max(1, this.hopN));
    this.hopSq = 0; this.hopN = 0;
    this.rmsDb = rms > 1e-6 ? 20 * Math.log10(rms) : -120;
    this.env = Math.max(rms, this.env * 0.9);

    // Windowed newest 256 samples -> FFT.
    const re = this.re, im = this.im, ring = this.ring, mask = this.mask, rev = this.rev;
    const start = this.pos - FFT_N;
    for (let i = 0; i < FFT_N; i++) { re[rev[i]] = ring[(start + i) & mask] * this.win[i]; im[rev[i]] = 0; }
    fft(re, im, this.cos, this.sin);
    const mag = this.mag, prev = this.prevMag, B = this.bins;
    let flux = 0;
    for (let k = 0; k < B; k++) {
      const m = Math.log1p(this.gamma * Math.hypot(re[k], im[k]));
      // SuperFlux: compare with the max of the previous frame over ±1 bin.
      const pm = Math.max(prev[k], k > 0 ? prev[k - 1] : 0, k < B - 1 ? prev[k + 1] : 0);
      const dlt = m - pm;
      if (dlt > 0) flux += dlt;
      mag[k] = m;
    }
    this.prevMag = mag; this.mag = prev;     // swap, no allocation
    flux = flux * 100 / B;
    // Running median of recent flux.
    const h = this.fluxHist, srt = this.fluxSort;
    const med = median(h, srt);
    h[this.fluxIdx] = flux; this.fluxIdx = (this.fluxIdx + 1) % h.length;
    const thresh = Math.max(this.fluxDelta, med * this.fluxRatio + this.fluxDelta * 0.5);
    const rising = flux > thresh && this.flux <= flux;
    this.flux = flux; this.thresh = thresh;
    // Second trigger: the envelope jumps out of quiet. Low notes put their energy in a few FFT bins,
    // so their flux can stay near the noise floor's; a 15 dB rise within ~16 ms catches them.
    const envDb = this.env > 1e-6 ? 20 * Math.log10(this.env) : -120;
    const eh = this.envHist; let lo = eh[0];
    for (let i = 1; i < eh.length; i++) if (eh[i] < lo) lo = eh[i];
    this.envDb = envDb; eh[this.envIdx] = envDb; this.envIdx = (this.envIdx + 1) % eh.length;
    const jump = envDb - lo > 15;

    if ((rising || jump) &&this.rmsDb > this.gateDb && this.pos - this.lastOnset >= this.refractory) {
      this.lastOnset = this.pos;
      this.onset16 = this.pos16 - 64;    // the attack began up to ~4 ms before this hop
      push({ type: 'onset', frame: this.pos, strength: flux / thresh, db: this.rmsDb });
      // Open a note right now with a provisional pitch; YIN corrects it.
      if (this.note) push({ type: 'noteOff', frame: this.pos, midi: this.note.midi });
      const midi = this.voiced ? hzToMidi(this.f0) : this.lastMidi;
      this.note = { midi, provisional: true, start: this.pos };
      this.candN = 0;
      push({ type: 'noteOn', frame: this.pos, midi, provisional: true, velocity: velocityFromDb(this.rmsDb), envDb: this.envDb });
    }

    // Close the note on silence (40 ms under the gate).
    if (this.note) {
      if (this.rmsDb < this.gateDb - 6) this.quietSamples += HOP; else this.quietSamples = 0;
      if (this.quietSamples >= 0.04 * this.sr || (!this.note.provisional && this.unvoicedFrames >= 16)) {
        push({ type: 'noteOff', frame: this.pos, midi: this.note.midi });
        this.note = null; this.quietSamples = 0;
      }
    }
  }

  runYin(push) {
    const tMin = this.tauMin, buf = this.yinBuf, r16 = this.ring16, d = this.d;
    let W = YIN_W, tMax = this.tauMax;
    // Right after an onset, look only at audio since the attack (the window would otherwise mix in the
    // previous note). Half of it is the window, half the longest period: high voices get a pitch within
    // ~10 ms, low voices need more audio (two periods of 80 Hz is 25 ms, no detector can beat that).
    const avail = this.pos16 - this.onset16;
    if (this.note && this.note.provisional && avail < W + tMax + 1) {
      const h = avail >> 1;
      if (h < 40) return;
      W = h; tMax = Math.min(this.tauMax, h - 1);
    }
    const n = W + tMax + 1;
    const start = this.pos16 - n;
    for (let i = 0; i < n; i++) buf[i] = r16[(start + i) & 4095];
    for (let tau = 1; tau <= tMax; tau++) {
      let s = 0;
      for (let j = 0; j < W; j++) { const df = buf[j] - buf[j + tau]; s += df * df; }
      d[tau] = s;
    }
    let run = 0; d[0] = 1;
    for (let tau = 1; tau <= tMax; tau++) { run += d[tau]; d[tau] = run > 0 ? d[tau] * tau / run : 1; }
    let tau = -1;
    for (let t = tMin; t < tMax; t++) {
      if (d[t] < this.yinThresh) { while (t + 1 < tMax && d[t + 1] < d[t]) t++; tau = t; break; }
    }
    const loud = this.rmsDb > this.gateDb;
    if (tau < 0 || !loud) {
      this.voiced = false; this.conf = tau < 0 ? 0 : 1 - d[tau]; this.unvoicedFrames++;
      this.candN = 0;
      return;
    }
    const a = d[tau - 1], b = d[tau], c = d[tau + 1];
    const den = a - 2 * b + c;
    const sh = den ? (a - c) / (2 * den) : 0;
    const f0 = YIN_SR / (tau + (Math.abs(sh) < 1 ? sh : 0));
    this.f0 = f0; this.conf = 1 - b; this.voiced = true; this.unvoicedFrames = 0;
    const m = hzToMidi(f0);
    // Stable = 2 consecutive estimates within 0.5 semitone.
    if (this.candN > 0 && Math.abs(m - this.cand) < 0.5) this.candN++; else { this.cand = m; this.candN = 1; }
    this.cand = this.cand * 0.5 + m * 0.5;
    const stable = this.candN >= 2;
    push({ type: 'pitch', frame: this.pos, hz: f0, midi: m, conf: this.conf, stable, db: this.rmsDb, envDb: this.envDb });
    if (!stable) return;
    this.lastMidi = m;
    const note = this.note;
    if (note && note.provisional) {
      note.provisional = false; note.midi = m;
      push({ type: 'noteFix', frame: this.pos, midi: m, ms: (this.pos - note.start) * 1000 / this.sr });
    } else if (note) {
      // Legato move without a new attack.
      if (Math.abs(m - note.midi) > 0.7) { if (++this.driftN >= 3) {
        push({ type: 'noteOff', frame: this.pos, midi: note.midi });
        this.note = { midi: m, provisional: false, start: this.pos }; this.driftN = 0;
        push({ type: 'noteOn', frame: this.pos, midi: m, provisional: false, legato: true, velocity: velocityFromDb(this.rmsDb), envDb: this.envDb });
      } } else this.driftN = 0;
    } else if (this.rmsDb > this.gateDb + 6) {
      // A soft hum that never made a sharp attack still starts a note once it's stable.
      this.note = { midi: m, provisional: false, start: this.pos };
      push({ type: 'noteOn', frame: this.pos, midi: m, provisional: false, soft: true, velocity: velocityFromDb(this.rmsDb), envDb: this.envDb });
    }
  }
}

export function hzToMidi(f) { return 69 + 12 * Math.log2(f / 440); }
export function velocityFromDb(db) { return Math.max(0.15, Math.min(1, (db + 50) / 40)); }

function median(h, srt) {
  const n = h.length;
  for (let i = 0; i < n; i++) {
    const v = h[i]; let j = i - 1;
    while (j >= 0 && srt[j] > v) { srt[j + 1] = srt[j]; j--; }
    srt[j + 1] = v;
  }
  return (srt[(n >> 1) - 1] + srt[n >> 1]) * 0.5;
}

function biquadLP(sr, fc, q) {
  const w = 2 * Math.PI * fc / sr, cw = Math.cos(w), al = Math.sin(w) / (2 * q), a0 = 1 + al;
  return { b0: (1 - cw) / 2 / a0, b1: (1 - cw) / a0, b2: (1 - cw) / 2 / a0, a1: -2 * cw / a0, a2: (1 - al) / a0 };
}

// In-place iterative radix-2 FFT; input already bit-reversed.
function fft(re, im, cos, sin) {
  const n = re.length;
  for (let size = 2; size <= n; size <<= 1) {
    const half = size >> 1, stp = n / size;
    for (let i = 0; i < n; i += size) {
      for (let j = 0, k = 0; j < half; j++, k += stp) {
        const a = i + j, b = a + half;
        const tr = re[b] * cos[k] - im[b] * sin[k];
        const ti = re[b] * sin[k] + im[b] * cos[k];
        re[b] = re[a] - tr; im[b] = im[a] - ti;
        re[a] += tr; im[a] += ti;
      }
    }
  }
}
