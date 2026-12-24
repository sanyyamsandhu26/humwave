// Interface effects: cursor glow, bubble tooltips, click splashes, magnetic big buttons.
// Everything uses event delegation, so it works for elements the app creates later.
// Respects the system "reduce motion" setting.

const reduce = window.matchMedia('(prefers-reduced-motion: reduce)');
const CLICKABLE = 'button, .inst, .cat, [role=button], .chip, .genre-chip, .step-pill, label.check, .sec-cell';
const GLOW = '.btn, .cat, .inst, .opt, .stem, .genre-chip, .chip, .step-pill, .wand-btn, .rec-btn, .tog, .panel';
const MAGNET = '.rec-btn, .wand-btn, .btn.primary, .btn-play';
const PALETTE = ['#5ef2ff', '#b98cff', '#ff4f8b', '#ffb35c', '#4cf0a0'];

// The colour of an element: its accent (--c / --hue), else its border if bright, else a palette pick.
function colourOf(node) {
  const cs = getComputedStyle(node);
  const v = cs.getPropertyValue('--c').trim() || cs.getPropertyValue('--accent').trim();
  if (v) return v;
  const b = cs.borderTopColor;
  const m = b && b.match(/\d+/g);
  if (m && (+m[0] + +m[1] + +m[2]) > 300) return b;
  return PALETTE[Math.floor(Math.random() * PALETTE.length)];
}

// ---------- Cursor glow: each hovered element gets --mx/--my for a radial highlight ----------
let glowTarget = null;
document.addEventListener('pointermove', (e) => {
  const t = e.target.closest && e.target.closest(GLOW);
  if (t) {
    const r = t.getBoundingClientRect();
    t.style.setProperty('--mx', `${e.clientX - r.left}px`);
    t.style.setProperty('--my', `${e.clientY - r.top}px`);
  }
  glowTarget = t;
  magnet(e);
}, { passive: true });

// ---------- Magnetic big buttons: they lean a little toward the cursor ----------
let magnetEl = null;
function magnet(e) {
  if (reduce.matches) return;
  const t = e.target.closest && e.target.closest(MAGNET);
  if (magnetEl && magnetEl !== t) { magnetEl.style.translate = ''; magnetEl = null; }
  if (!t || t.disabled) return;
  const r = t.getBoundingClientRect();
  const dx = (e.clientX - (r.left + r.width / 2)) / r.width;
  const dy = (e.clientY - (r.top + r.height / 2)) / r.height;
  t.style.translate = `${dx * 6}px ${dy * 6}px`;
  magnetEl = t;
}

// ---------- Voice deck: your voice drawn live, then the notes Humwave heard in it ----------
// Reads what main.js already keeps (rt.rec, the take, its notes, the level meter's width) and shows it on one
// canvas in step 3. The recording logic stays untouched: the length blocks drive the old <select>, and a
// dropped file goes through the old file input. The canvas only redraws while something moves.
(function voiceDeck() {
  const $ = (id) => document.getElementById(id);
  const panel = $('panel3'), scope = $('vdScope'), canvas = $('vdCanvas');
  if (!scope || !canvas) return;
  const msg = $('vdMsg'), head = $('vdHead'), tip = $('vdTip'), read = $('vdRead'), verdict = $('vdVerdict');
  const rec = $('recBtn'), label = $('recLabel'), meter = $('meterFill'), hear = $('hearRec');
  const lamps = [...scope.querySelectorAll('.vd-lamps i')];
  const bars = [...panel.querySelectorAll('.vd-bar')];
  const c = canvas.getContext('2d');
  const app = () => window.humwave;
  const NAMES = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B'];
  const HITS = { 36: 'Kick', 38: 'Snare', 42: 'Hat', 46: 'Open hat' };
  const HIT_COL = { 36: '#ff4f8b', 38: '#ffb35c', 42: '#4cf0a0', 46: '#b98cff' };
  const PAD = 14, BINS = 240;
  let W = 600, H = 196;
  let phase = 'empty';
  let take = null, takeFrom = null; // what the scope shows, and the samples it was made from
  let gone = null;                  // a cleared take, while its notes fall away
  let revealAt = -1e9, clearAt = -1e9, hearAt = -1, sel = -1;
  let trail = [], pushed = 0, level = 0, peak = 0, total = 8, mark = { beat: 0, at: 0 }, spb = 0.6;
  let slice = null;                 // the piece of the take now sounding

  const text = (node, s) => { if (node.textContent !== s) node.textContent = s; };
  const noteName = (m) => `${NAMES[((Math.round(m) % 12) + 12) % 12]}${Math.floor(Math.round(m) / 12) - 1}`;
  const nameOf = (n) => (take.drums ? HITS[n.m] || 'Hit' : noteName(n.m));

  // ---- The take: peaks for the waveform, and where its notes sit in seconds ----
  function readTake() {
    const { rt, state } = app();
    const s = rt.sourceSamples;
    if (!s || !s.length) return null;
    const dur = s.length / rt.sourceSr;
    const peaks = new Float32Array(BINS);
    const step = s.length / BINS;
    let top = 0.0001;
    for (let i = 0; i < BINS; i++) {
      let m = 0;
      const end = Math.min(s.length, (i + 1) * step);
      for (let j = Math.floor(i * step); j < end; j += 6) m = Math.max(m, Math.abs(s[j]));
      peaks[i] = m;
      top = Math.max(top, m);
    }
    for (let i = 0; i < BINS; i++) peaks[i] /= top;
    const beat = 60 / state.project.bpm;
    const notes = rt.source ? rt.source.notes : [];
    // Free takes start on their first note, so find how far into the recording beat 1 is.
    const raw = rt.debug && (rt.debug.notes || rt.debug.hits);
    const first = raw && raw[0] ? (raw[0].start ?? raw[0].t) : 0;
    const offset = notes.length ? first - notes[0].t * beat : 0;
    const last = notes.reduce((m, n) => Math.max(m, offset + (n.t + n.d) * beat), 0);
    return { dur, peaks, beat, notes, offset, span: Math.max(dur, last), drums: rt.sourceKind === 'beats' };
  }

  // ---- State: one place decides what the scope says ----
  function coach() {
    const role = document.querySelector('#humTitle').textContent;
    if (/Beatbox/.test(role)) return ['Beatbox your groove', '\u201cb\u201d is a kick, \u201ck\u201d a snare, \u201cts\u201d a hat. Keep them short and sharp.'];
    if (/effect/.test(role)) return ['No humming needed here', 'Press the Magic wand for effect ideas, or record a sound if you like.'];
    if (/bass/.test(role)) return ['Hum your bassline', 'Sing \u201cda\u201d or \u201cdoo\u201d on every note, so each one starts clearly.'];
    return ['Press Record and hum', 'Sing \u201cda\u201d or \u201cdoo\u201d on every note. One voice, in a quiet room.'];
  }
  function sync() {
    const hw = app();
    if (!hw) return;
    const { rt, state } = hw;
    // Length blocks and switches follow the app's own values.
    const beat = 60 / (state.project.bpm || 100);
    panel.style.setProperty('--beat', `${beat.toFixed(3)}s`);
    bars.forEach((b) => {
      const n = +b.dataset.bars;
      b.setAttribute('aria-pressed', String(n === Number(state.recBars)));
      text(b.querySelector('small'), `${(n * 4 * beat).toFixed(1)} s`);
    });
    panel.querySelector('.vd-len').classList.toggle('free', !state.metronome);
    $('metronome').closest('.vd-tile').classList.toggle('on', state.metronome);
    $('playAlong').closest('.vd-tile').classList.toggle('on', state.playAlong);
    text($('vdClickNote'), state.metronome ? '4 beats, then sing' : 'off: stop when you like');
    text($('vdAlongNote'), !state.stems.length ? 'once you have some' : state.playAlong ? 'wear headphones' : 'off');

    // A new, changed or cleared take.
    if (rt.sourceSamples !== takeFrom) {
      const old = take;
      takeFrom = rt.sourceSamples;
      take = readTake();
      sel = -1; hearAt = -1; stopSlice();
      if (take) revealAt = performance.now();
      else if (old) { gone = { ...old, notes: old.notes.map((n) => ({ ...n })) }; clearAt = performance.now(); }
    } else if (take && take.notes !== (rt.source ? rt.source.notes : take.notes)) take = readTake();

    const was = phase;
    phase = rt.rec === 'countin' ? 'count' : rt.rec === 'recording' ? 'rec' : rt.rec === 'analyzing' ? 'think'
      : take ? (take.notes.length ? 'notes' : 'miss') : 'empty';
    if (phase !== was) {
      if (phase === 'count' || (phase === 'rec' && was !== 'count')) { total = Number(state.recBars) * 4; spb = beat; hearAt = -1; stopSlice(); }
      if (phase === 'rec') { trail = []; pushed = 0; peak = 0; level = 0; mark = { beat: 0, at: performance.now() }; }
      scope.dataset.phase = phase;
      panel.classList.toggle('vd-live', phase === 'count' || phase === 'rec');
    }
    // How to stop is written on the button itself once main.js supports it; repeat it here where people look.
    const how = rec.title || rec.dataset.tip || '';
    const [h, t] = phase === 'count' ? ['Get ready', /cancel/i.test(how) ? 'Sing right after the last lamp. Press the orb to cancel.' : 'Sing right after the last lamp']
      : phase === 'rec' ? ['', !state.metronome ? 'Press Stop when you finish' : /Esc/.test(how) ? 'Esc throws this take away' : '']
        : phase === 'think' ? ['Finding your notes\u2026', '']
          : phase === 'miss' ? ['No clear notes in that one', 'Your recording is still here. Try again a little closer to the mic.']
            : coach();
    text(head, h); text(tip, t);
    msg.hidden = !h && !t;
    // With notes, the scope is a slider that steps from note to note.
    if (phase === 'notes') {
      scope.tabIndex = 0;
      scope.setAttribute('role', 'slider');
      scope.setAttribute('aria-label', 'Notes in your recording. Arrow keys move, Enter plays one.');
      scope.setAttribute('aria-valuemin', '1');
      scope.setAttribute('aria-valuemax', String(take.notes.length));
    } else {
      scope.removeAttribute('tabindex');
      ['role', 'aria-label', 'aria-valuemin', 'aria-valuemax', 'aria-valuenow', 'aria-valuetext'].forEach((a) => scope.removeAttribute(a));
      scope.classList.remove('pick');
    }
    describe();
    wake();
  }
  function describe() {
    if (phase !== 'notes') return;
    const n = take.notes[sel];
    if (!n) { read.textContent = `Tap a ${take.drums ? 'hit' : 'note'} to hear that moment`; scope.setAttribute('aria-valuenow', '1'); scope.setAttribute('aria-valuetext', `${take.notes.length} notes`); return; }
    const beat = Math.floor(n.t + 0.01);
    const b = document.createElement('b');
    b.textContent = nameOf(n);
    const where = `bar ${Math.floor(beat / 4) + 1}, beat ${(beat % 4) + 1}${take.drums ? '' : ` \u00b7 ${(n.d * take.beat).toFixed(2)} s long`}`;
    read.replaceChildren(b, where);
    scope.setAttribute('aria-valuenow', String(sel + 1));
    scope.setAttribute('aria-valuetext', `${nameOf(n)}, ${where}`);
  }

  // ---- Drawing ----
  const X = (sec, tk) => PAD + (sec / tk.span) * (W - PAD * 2);
  // Rows: pitch for a melody, one lane per sound for a beat.
  function rows(tk) {
    const top = 40, bot = H - 16;
    if (tk.drums) {
      const lanes = [46, 42, 38, 36].filter((m) => tk.notes.some((n) => n.m === m));
      const gap = (bot - top) / Math.max(1, lanes.length);
      return { lanes, h: Math.min(24, gap - 6), y: (m) => top + gap * (Math.max(0, lanes.indexOf(m)) + 0.5) };
    }
    const ms = tk.notes.map((n) => n.m);
    const lo = Math.min(...ms), hi = Math.max(...ms);
    const range = Math.max(5, hi - lo), mid = (lo + hi) / 2;
    return { h: Math.max(13, Math.min(20, (bot - top) / (range + 1))), y: (m) => (top + bot) / 2 - ((m - mid) / range) * (bot - top - 20) };
  }
  // Labels are drawn once on a canvas outside the page and then copied. Setting a font or writing text on a
  // canvas that is in the page makes the browser restyle the whole page first (about 38 ms a frame here).
  const labels = new Map();
  function stamp(s, col, x, y, right) {
    const dpr = window.devicePixelRatio || 1, key = `${s}|${col}|${dpr}`;
    let l = labels.get(key);
    if (!l) {
      l = document.createElement('canvas');
      const g = l.getContext('2d'), font = '700 12px "Segoe UI", system-ui, sans-serif';
      g.font = font;
      const w = Math.ceil(g.measureText(s).width) + 2;
      l.width = w * dpr; l.height = 16 * dpr;
      g.scale(dpr, dpr);
      g.font = font; g.fillStyle = col; g.textBaseline = 'middle';
      g.fillText(s, 1, 8.5);
      labels.set(key, l);
    }
    const w = l.width / dpr;
    c.drawImage(l, right ? x - w : x, y - 8, w, 16);
  }
  // Where a note is on the canvas; drawing and pointing both use this.
  function box(n, tk, r) {
    const x = X(tk.offset + n.t * tk.beat, tk);
    const w = tk.drums ? r.h : Math.max(6, X(tk.offset + (n.t + n.d) * tk.beat, tk) - x - 2);
    return { x: tk.drums ? x - r.h / 2 : x, y: r.y(n.m) - r.h / 2, w, h: r.h }; // a hit is centred on its moment
  }
  function grid(from, step, count, span, col) {
    for (let k = 0; k <= count; k++) {
      const x = PAD + ((from + k * step) / span) * (W - PAD * 2);
      if (x < PAD - 1 || x > W - PAD + 1) continue;
      c.fillStyle = col;
      c.globalAlpha = k % 4 === 0 ? 0.2 : 0.07;
      c.fillRect(Math.round(x), 34, 1, H - 44);
    }
    c.globalAlpha = 1;
  }
  const colOf = (n, tk, r) => {
    if (tk.drums) return HIT_COL[n.m] || '#b98cff';
    const k = Math.max(0, Math.min(1, (r.y(n.m) - 45) / (H - 75))); // high notes violet, low notes pink
    return `rgb(${Math.round(196 + 59 * k)}, ${Math.round(140 - 50 * k)}, ${Math.round(255 - 110 * k)})`;
  };
  function drawNotes(tk, now, scan, fall) {
    const r = rows(tk);
    const at = hearAt < 0 ? -1 : (now - hearAt) / 1000;
    tk.notes.forEach((n, i) => {
      const b = box(n, tk, r);
      let y = b.y, a = 0.6 + 0.4 * (n.v || 0.7), pop = 1;
      if (b.x > scan) return;
      if (scan < W) pop = Math.min(1, 0.4 + (scan - b.x) / 60);
      if (fall) { y += fall * fall * (90 + (i % 5) * 30); a *= 1 - fall; }
      const start = tk.offset + n.t * tk.beat;
      const sounding = at >= start && at < start + Math.max(0.12, n.d * tk.beat);
      const col = colOf(n, tk, r);
      const bh = b.h * pop, by = y + (b.h - bh) / 2;
      if (i === sel || sounding) { c.globalAlpha = 0.35; c.fillStyle = col; c.beginPath(); c.roundRect(b.x - 4, by - 4, b.w + 8, bh + 8, 9); c.fill(); }
      c.globalAlpha = a;
      c.fillStyle = sounding ? '#fff' : col;
      c.beginPath();
      if (tk.drums) c.arc(b.x + b.w / 2, y + b.h / 2, (bh / 2) * (0.55 + 0.45 * (n.v || 0.7)), 0, 7);
      else c.roundRect(b.x, by, b.w, bh, Math.min(7, b.w / 2));
      c.fill();
      if (!tk.drums && b.w > 30 && bh > 11 && !fall) {
        c.globalAlpha = 1;
        stamp(noteName(n.m), '#12060f', b.x + 5, y + b.h / 2);
      }
    });
    if (tk.drums && !fall) {
      c.globalAlpha = 1;
      r.lanes.forEach((m) => stamp(HITS[m], HIT_COL[m], W - 8, r.y(m) - r.h / 2 - 1, true));
    }
    c.globalAlpha = 1;
  }
  function drawWave(tk, col, alpha, upTo = W) {
    const bw = (X(tk.dur, tk) - PAD) / BINS, mid = H / 2 + 12;
    c.fillStyle = col;
    c.globalAlpha = alpha;
    const n = Math.min(BINS, Math.ceil((upTo - PAD) / bw));
    if (n < 2) { c.globalAlpha = 1; return; }
    const h = (i) => Math.max(0.6, tk.peaks[i] * (H / 2 - 28));
    c.beginPath();
    for (let i = 0; i < n; i++) c.lineTo(PAD + (i + 0.5) * bw, mid - h(i));
    for (let i = n - 1; i >= 0; i--) c.lineTo(PAD + (i + 0.5) * bw, mid + h(i));
    c.fill();
    c.globalAlpha = 1;
  }
  // The empty scope hints at what goes in it: a faint, still melody of dots.
  function drawGhost() {
    grid(0, 1, 16, 16, '#aeb6e0');
    c.fillStyle = '#ff4f8b';
    for (let i = 0; i < 56; i++) {
      const x = PAD + (i / 55) * (W - PAD * 2);
      const y = H / 2 + Math.sin(i * 0.33) * 46 + Math.sin(i * 0.9) * 16;
      c.globalAlpha = 0.04 + 0.45 * Math.abs(i / 27.5 - 1) ** 1.6; // fades out behind the words
      c.beginPath(); c.arc(x, y, 2.6, 0, 7); c.fill();
    }
    c.globalAlpha = 1;
  }
  function drawLive(now) {
    const timed = app().state.metronome;
    const done = timed ? Math.min(total, mark.beat + Math.min(1, (now - mark.at) / 1000 / spb)) : 0;
    const w = parseFloat(meter.style.width) / 100 || 0;
    level += (w - level) * (w > level ? 0.75 : 0.5);
    peak = Math.max(level, peak * 0.965);
    let frac;
    if (timed) {
      grid(0, 1, total, total, '#5ef2ff');
      frac = done / total;
      const bin = Math.min(BINS - 1, Math.floor(frac * BINS));
      for (let i = trail.length; i <= bin; i++) trail[i] = level; // fill the bins a slow frame skipped
      trail[bin] = Math.max(trail[bin], level);
    } else {
      // No set length: about 8 seconds fit, then the trail scrolls. Counted in time, not in frames.
      for (const k = Math.floor((now - mark.at) / 33); pushed <= k; pushed++) { trail.push(level); if (trail.length > BINS) trail.shift(); }
      frac = trail.length / BINS;
    }
    const bw = (W - PAD * 2) / BINS, mid = H / 2 + 4;
    c.fillStyle = '#5ef2ff';
    const h = (v) => Math.max(0.8, v ** 0.65 * (H / 2 - 36));
    c.globalAlpha = 0.6;
    c.beginPath();
    for (let i = 0; i < trail.length; i++) c.lineTo(PAD + i * bw, mid - h(trail[i]));
    c.lineTo(PAD + frac * (W - PAD * 2), mid);
    for (let i = trail.length - 1; i >= 0; i--) c.lineTo(PAD + i * bw, mid + h(trail[i]));
    c.fill();
    // The head: a bright line and a bead that swells with your voice.
    const x = PAD + frac * (W - PAD * 2);
    c.globalAlpha = 0.8;
    c.fillRect(x, 34, 1.5, H - 60);
    c.globalAlpha = 0.25;
    c.beginPath(); c.arc(x, mid, 7 + level * 22, 0, 7); c.fill();
    c.globalAlpha = 1;
    c.fillStyle = '#fff';
    c.beginPath(); c.arc(x, mid, 3.5 + level * 6, 0, 7); c.fill();
    // Say whether the mic hears you well (the meter is full at a level of 0.25).
    const v = peak < 0.05 ? ['none', 'Waiting for your voice'] : peak < 0.13 ? ['quiet', 'A bit quiet, move closer'] : peak < 0.97 ? ['good', 'Hearing you well'] : ['loud', 'Very loud, back off a little'];
    if (verdict.dataset.v !== v[0]) { verdict.dataset.v = v[0]; verdict.textContent = v[1]; }
    const lit = bars.find((b) => b.getAttribute('aria-pressed') === 'true');
    if (lit && timed) lit.querySelectorAll('.vd-tape i').forEach((s, i) => s.classList.toggle('lit', i < Math.ceil(done / 4)));
  }
  // Draws one frame. Returns true while something still moves.
  function draw(now) {
    const dpr = window.devicePixelRatio || 1;
    if (canvas.width !== Math.round(W * dpr) || canvas.height !== Math.round(H * dpr)) { canvas.width = Math.round(W * dpr); canvas.height = Math.round(H * dpr); }
    c.setTransform(dpr, 0, 0, dpr, 0, 0);
    c.clearRect(0, 0, W, H);
    if (phase === 'rec') { drawLive(now); return true; }
    if (phase === 'count') { grid(0, 1, total, total, '#ffb35c'); return false; }
    if (phase === 'think') return false;
    if (phase === 'empty') {
      const f = reduce.matches ? 1 : (now - clearAt) / 420;
      if (gone && f < 1) { drawNotes(gone, now, W, Math.max(0.001, f)); return true; }
      gone = null;
      drawGhost();
      return false;
    }
    if (phase === 'miss') { drawWave(take, '#8b90a8', 0.22); return false; }
    // The reveal: a line of light crosses the take, and your voice turns into notes behind it.
    const f = reduce.matches ? 1 : Math.min(1, (now - revealAt) / 1100);
    const scan = f < 1 ? PAD + (1 - (1 - f) ** 2) * (W - PAD * 2) : W;
    grid(take.offset, take.beat, Math.ceil((take.span - take.offset) / take.beat), take.span, '#ff9dbf');
    if (f < 1) drawWave(take, '#5ef2ff', 0.55);
    if (f < 1) { c.fillStyle = '#080a13'; c.fillRect(0, 34, scan, H - 34); grid(take.offset, take.beat, Math.ceil((take.span - take.offset) / take.beat), take.span, '#ff9dbf'); }
    drawWave(take, '#ff4f8b', 0.17, scan);
    drawNotes(take, now, scan, 0);
    if (f < 1) { c.fillStyle = '#fff'; c.fillRect(scan, 34, 2, H - 44); }
    if (hearAt >= 0) {
      const s = (now - hearAt) / 1000;
      if (s >= take.dur) { hearAt = -1; hear.classList.remove('on'); hear.style.removeProperty('--done'); wake(); } else {
        c.fillStyle = '#fff';
        c.fillRect(X(s, take), 34, 1.5, H - 44);
        hear.style.setProperty('--done', (s / take.dur).toFixed(3));
        return true;
      }
    }
    return f < 1;
  }

  // ---- One loop, asleep unless something moves: 30 fps, or 5 with reduced motion ----
  let running = false, drawn = 0;
  function loop(now) {
    if (now - drawn >= (reduce.matches ? 190 : 30)) {
      drawn = now;
      if (!draw(now)) { running = false; return; }
    }
    requestAnimationFrame(loop);
  }
  function wake() { if (!running) { running = true; drawn = 0; requestAnimationFrame(loop); } }

  // ---- Point at a note, tap it, or use the arrow keys ----
  function noteAt(e) {
    if (phase !== 'notes') return -1;
    const o = scope.getBoundingClientRect(), x = e.clientX - o.left - 1, y = e.clientY - o.top - 1;
    const r = rows(take);
    let best = -1, dist = 14; // a little slack, for fingers
    take.notes.forEach((n, i) => {
      const b = box(n, take, r);
      const d = Math.hypot(Math.max(b.x - x, 0, x - b.x - b.w), Math.max(b.y - y, 0, y - b.y - b.h));
      if (d < dist) { dist = d; best = i; }
    });
    return best;
  }
  function pick(i) { if (i === sel) return; sel = i; describe(); wake(); }
  function stopSlice() { if (slice) { try { slice.stop(); } catch (e) { /* already over */ } slice = null; } }
  // Plays that moment of the user's own recording, so they can check a note against what they sang.
  async function playNote(i) {
    const { rt } = app();
    const n = take && take.notes[i], from = takeFrom;
    if (!n || !from) return;
    await window.Tone.start();
    if (takeFrom !== from || phase !== 'notes') return;
    stopSlice();
    const ctx = window.Tone.getContext().rawContext;
    const a = Math.max(0, Math.floor((take.offset + n.t * take.beat - 0.02) * rt.sourceSr));
    const b = Math.min(from.length, a + Math.ceil((Math.max(0.18, n.d * take.beat) + 0.06) * rt.sourceSr));
    if (b - a < 32) return;
    const buf = ctx.createBuffer(1, b - a, rt.sourceSr);
    const d = buf.getChannelData(0), fade = Math.min(Math.floor(rt.sourceSr * 0.008), (b - a) >> 1);
    d.set(from.subarray(a, b));
    for (let k = 0; k < fade; k++) { d[k] *= k / fade; d[d.length - 1 - k] *= k / fade; }
    const src = ctx.createBufferSource();
    src.buffer = buf;
    src.connect(ctx.destination);
    src.onended = () => { src.disconnect(); if (slice === src) slice = null; };
    src.start();
    slice = src;
  }
  scope.addEventListener('pointermove', (e) => {
    if (e.pointerType === 'touch') return;
    const i = noteAt(e);
    scope.classList.toggle('pick', i >= 0);
    if (i >= 0) pick(i);
  }, { passive: true });
  scope.addEventListener('pointerleave', () => { if (document.activeElement !== scope) pick(-1); });
  scope.addEventListener('click', (e) => {
    const i = noteAt(e);
    if (i < 0) return;
    pick(i);
    splash(e.clientX, e.clientY, colOf(take.notes[i], take, rows(take)));
    playNote(i);
  });
  scope.addEventListener('keydown', (e) => {
    if (phase !== 'notes') return;
    const last = take.notes.length - 1;
    const to = { ArrowRight: sel + 1, ArrowUp: sel + 1, ArrowLeft: sel - 1, ArrowDown: sel - 1, Home: 0, End: last }[e.key];
    if (to !== undefined) { e.preventDefault(); pick(Math.max(0, Math.min(last, to))); } else if (e.key === 'Enter') { e.preventDefault(); if (sel < 0) pick(0); playNote(sel); }
  });
  hear.addEventListener('click', () => { if (phase !== 'notes') return; stopSlice(); hearAt = performance.now(); hear.classList.add('on'); wake(); });

  // ---- The length blocks drive the old select; a dropped file goes through the old file input ----
  const select = $('recBars');
  bars.forEach((b) => {
    const tape = b.querySelector('.vd-tape');
    for (let i = 0; i < +b.dataset.bars; i++) { const s = document.createElement('i'); s.style.setProperty('--i', i); tape.appendChild(s); }
    b.addEventListener('click', () => { select.value = b.dataset.bars; select.dispatchEvent(new Event('change', { bubbles: true })); });
  });
  const hasFile = (e) => e.dataTransfer && [...e.dataTransfer.types].includes('Files');
  panel.addEventListener('dragover', (e) => {
    if (!hasFile(e)) return;
    e.preventDefault(); // without this the browser would leave the page and open the file
    const free = !['count', 'rec', 'think'].includes(phase);
    e.dataTransfer.dropEffect = free ? 'copy' : 'none';
    if (free && !panel.classList.contains('vd-drop')) panel.classList.add('vd-drop');
  });
  panel.addEventListener('dragleave', (e) => { if (!panel.contains(e.relatedTarget)) panel.classList.remove('vd-drop'); });
  panel.addEventListener('drop', (e) => {
    panel.classList.remove('vd-drop');
    if (!hasFile(e)) return;
    e.preventDefault();
    if (['count', 'rec', 'think'].includes(phase) || !e.dataTransfer.files.length) return;
    const one = new DataTransfer();
    one.items.add(e.dataTransfer.files[0]);
    const input = $('uploadFile');
    input.files = one.files;
    input.dispatchEvent(new Event('change', { bubbles: true }));
  });

  // ---- Follow the app ----
  let queued = false, said = '';
  const later = () => { if (queued) return; queued = true; setTimeout(() => { queued = false; sync(); }, 0); };
  new MutationObserver(() => {
    if (label.textContent === said) return; // main.js writes the label every frame; only new numbers matter
    said = label.textContent;
    const beats = /^\d+$/.test(label.textContent.trim()) ? +label.textContent : 0;
    sync();
    if (phase === 'count' && beats) lamps.forEach((l, i) => l.classList.toggle('lit', i <= 4 - beats));
    if (phase === 'rec' && beats) { const at = total - beats; if (at !== mark.beat || !trail.length) mark = { beat: at, at: performance.now() }; }
  }).observe(label, { childList: true, characterData: true, subtree: true });
  const mo = new MutationObserver(later);
  mo.observe(rec, { attributes: true, attributeFilter: ['class'] });
  [$('detectedText'), $('humTitle'), $('stems')].forEach((n) => mo.observe(n, { childList: true, characterData: true, subtree: n.id !== 'stems' }));
  ['click', 'change', 'input', 'keyup'].forEach((t) => document.addEventListener(t, later)); // BPM, undo, open project…
  new ResizeObserver(([en]) => { W = en.contentRect.width; H = en.contentRect.height; wake(); }).observe(scope);
  window.addEventListener('load', later);
})();

// ---------- Step path: the rail fills to the next step, and the step on screen is underlined ----------
// Only reads the classes main.js already sets on .step-pill (done / active) and which panel is visible.
(function stepPath() {
  const nav = document.getElementById('steps');
  const rail = nav && nav.querySelector('.step-rail');
  if (!rail) return;
  const pills = [...nav.querySelectorAll('.step-pill')];
  let lastTo = -1;
  const centre = (p) => {
    const n = p.querySelector('.sp-node') || p;
    const r = n.getBoundingClientRect(), nr = nav.getBoundingClientRect();
    return { x: r.left + r.width / 2 - nr.left, y: r.top + r.height / 2 - nr.top };
  };
  function layout() {
    if (!nav.offsetWidth) return;
    const a = centre(pills[0]), b = centre(pills[pills.length - 1]);
    rail.style.left = `${a.x}px`; rail.style.width = `${b.x - a.x}px`; rail.style.top = `${a.y}px`; rail.style.right = 'auto';
    let i = pills.findIndex((p) => p.classList.contains('active'));
    if (i < 0) i = pills.map((p) => p.classList.contains('done')).lastIndexOf(true);
    const to = i < 0 ? 0 : centre(pills[i]).x - a.x;
    nav.style.setProperty('--rail-to', `${Math.max(0, to)}px`);
    if (lastTo >= 0 && to > lastTo + 1 && !reduce.matches) {
      nav.classList.remove('surge'); void nav.offsetWidth; nav.classList.add('surge');
      setTimeout(() => nav.classList.remove('surge'), 950);
    }
    lastTo = to;
  }
  const mo = new MutationObserver(layout);
  pills.forEach((p) => mo.observe(p, { attributes: true, attributeFilter: ['class'] }));
  window.addEventListener('resize', layout, { passive: true });
  if (window.ResizeObserver) new ResizeObserver(layout).observe(nav);
  requestAnimationFrame(layout);

  // Scroll spy: the pill whose panel fills most of the screen gets an underline of light.
  if (!window.IntersectionObserver) return;
  const ratios = new Map();
  const io = new IntersectionObserver((entries) => {
    entries.forEach((en) => ratios.set(en.target.dataset.step, en.intersectionRect.height));
    let best = null, bestV = 0;
    ratios.forEach((v, k) => { if (v > bestV) { bestV = v; best = k; } });
    pills.forEach((p) => p.classList.toggle('in-view', p.dataset.step === best));
  }, { threshold: [0, .15, .3, .5, .75, 1] });
  document.querySelectorAll('.panel[data-step]').forEach((p) => io.observe(p));
})();

// ---------- Click splash: a ring plus a burst of droplets from the click point ----------
let layer = null;
function fxLayer() {
  if (!layer) {
    layer = document.createElement('div');
    layer.className = 'fx-layer';
    layer.setAttribute('aria-hidden', 'true');
    document.body.appendChild(layer);
  }
  return layer;
}

export function splash(x, y, colour = PALETTE[0], big = false) {
  if (reduce.matches) return;
  const L = fxLayer();
  const ring = document.createElement('span');
  ring.className = 'fx-ring' + (big ? ' big' : '');
  ring.style.cssText = `left:${x}px;top:${y}px;--col:${colour}`;
  L.appendChild(ring);
  const n = big ? 16 : 9;
  for (let i = 0; i < n; i++) {
    const d = document.createElement('span');
    d.className = 'fx-drop';
    const ang = (i / n) * Math.PI * 2 + Math.random() * 0.6;
    const dist = (big ? 60 : 32) + Math.random() * (big ? 50 : 26);
    const size = 3 + Math.random() * (big ? 7 : 5);
    const col = Math.random() < 0.7 ? colour : PALETTE[Math.floor(Math.random() * PALETTE.length)];
    d.style.cssText = `left:${x}px;top:${y}px;width:${size}px;height:${size}px;--col:${col};--dx:${Math.cos(ang) * dist}px;--dy:${Math.sin(ang) * dist}px;animation-duration:${420 + Math.random() * 280}ms`;
    L.appendChild(d);
  }
  // Pieces remove themselves when their animation ends (see the listener below).
}

document.addEventListener('pointerdown', (e) => {
  const t = e.target.closest && e.target.closest(CLICKABLE);
  if (!t || t.disabled) return;
  const big = t.matches('.rec-btn, .wand-btn, .btn.primary, .cat');
  splash(e.clientX, e.clientY, colourOf(t), big);
  // Re-trigger the squish animation.
  t.classList.remove('fx-pop');
  void t.offsetWidth;
  t.classList.add('fx-pop');
});
document.addEventListener('animationend', (e) => { if (e.animationName === 'fx-pop') e.target.classList.remove('fx-pop'); });

// ---------- Bubble tooltips: replace the plain browser tooltip with a springy bubble ----------
let bubble = null;
let bubbleFor = null;
let showTimer = 0;
function bubbleEl() {
  if (!bubble) {
    bubble = document.createElement('div');
    bubble.className = 'fx-bubble';
    bubble.setAttribute('role', 'tooltip');
    document.body.appendChild(bubble);
  }
  return bubble;
}
function tipText(t) {
  // Keep the text for screen readers in aria-label; move it out of title so the browser doesn't show its own box.
  if (t.hasAttribute('title')) {
    const s = t.getAttribute('title');
    t.dataset.tip = s;
    if (!t.hasAttribute('aria-label') && !t.textContent.trim()) t.setAttribute('aria-label', s);
    t.removeAttribute('title');
  }
  return t.dataset.tip;
}
function showBubble(t) {
  const text = tipText(t);
  if (!text) return;
  const b = bubbleEl();
  b.textContent = text;
  b.style.setProperty('--col', colourOf(t));
  const r = t.getBoundingClientRect();
  b.classList.remove('show', 'below');
  b.style.left = '0px';
  b.style.top = '0px';
  const bw = Math.min(260, b.offsetWidth);
  let x = r.left + r.width / 2 - bw / 2;
  x = Math.max(8, Math.min(window.innerWidth - bw - 8, x));
  let y = r.top - b.offsetHeight - 10;
  if (y < 8) { y = r.bottom + 10; b.classList.add('below'); }
  b.style.left = `${x}px`;
  b.style.top = `${y}px`;
  b.style.setProperty('--arrow', `${r.left + r.width / 2 - x}px`);
  void b.offsetWidth;
  b.classList.add('show');
  bubbleFor = t;
}
function hideBubble() {
  clearTimeout(showTimer);
  if (bubble) bubble.classList.remove('show');
  bubbleFor = null;
}
document.addEventListener('pointerover', (e) => {
  const t = e.target.closest && e.target.closest('[title], [data-tip]');
  if (t === bubbleFor) return;
  hideBubble();
  if (!t) return;
  tipText(t);
  showTimer = setTimeout(() => { if (t.isConnected) showBubble(t); }, 350);
});
document.addEventListener('pointerdown', hideBubble);
document.addEventListener('scroll', hideBubble, true);
document.addEventListener('focusin', (e) => { const t = e.target.closest && e.target.closest('[title], [data-tip]'); if (t && e.target.matches(':focus-visible')) showBubble(t); });
document.addEventListener('focusout', hideBubble);

// ---------- Entrances: stagger new cards, stems and tiles as they appear ----------
const ENTER = '.stem, .cat, .inst, .genre-chip, .prompt-examples button';
// The app re-draws lists on every click; only things that are actually new get an entrance.
// (Idea cards from the wand get their own "conjured" entrance: see the Magic wand section.)
const seen = new Set();
const keyOf = (it) => `${it.className.split(" ")[0]}|${it.textContent.slice(0, 60)}`;
const mo = new MutationObserver((list) => {
  if (reduce.matches) return;
  let i = 0;
  list.forEach((m) => m.addedNodes.forEach((n) => {
    if (n.nodeType !== 1) return;
    const items = n.matches(ENTER) ? [n] : [...n.querySelectorAll(ENTER)];
    items.forEach((it) => {
      const k = keyOf(it);
      if (seen.has(k)) return;
      seen.add(k);
      it.style.setProperty('--enter-delay', `${Math.min(i++, 14) * 28}ms`);
      it.classList.add('fx-enter');
    });
  }));
});
mo.observe(document.body, { childList: true, subtree: true });
document.addEventListener('animationend', (e) => { if (e.animationName === 'fx-enter') e.target.classList.remove('fx-enter'); });

// Celebrate bigger moments (a stem kept, a song built) from app code.
export function celebrate(node) {
  if (!node) return;
  const r = node.getBoundingClientRect();
  splash(r.left + r.width / 2, r.top + r.height / 2, colourOf(node), true);
}

document.addEventListener('animationend', (e) => {
  if (e.target.classList && (e.target.classList.contains('fx-drop') || e.target.classList.contains('fx-ring'))) e.target.remove();
});

// ---------- Living interface: the whole page breathes with the music ----------
// Reads the master bus analysers while something plays and sets CSS variables the styles react to:
//   --lvl   overall loudness (0..1)        --bass  low end (kick/808) punch (0..1)
//   --b0..--b6  seven equaliser bands for the header meter
// and --px/--py: where the pointer is (for the parallax background). Idle costs nothing.
const root = document.documentElement;
const reduced = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
let lvl = 0, bass = 0;
const bands = new Array(7).fill(0);
function liveFrame() {
  const p = window.humwave && window.humwave.player;
  const playing = p && p.mode && p.mode !== 'stopped' && p._master;
  let L = 0, B = 0;
  if (playing) {
    try {
      const wave = p._master.wave.getValue();
      let s = 0;
      for (let i = 0; i < wave.length; i++) s += wave[i] * wave[i];
      L = Math.min(1, Math.sqrt(s / wave.length) * 1.8);
      const fft = p._master.fft.getValue(); // dB values, 128 bins
      const norm = (db) => Math.max(0, Math.min(1, (db + 90) / 70));
      B = norm((fft[1] + fft[2] + fft[3]) / 3);
      const edges = [1, 3, 6, 11, 20, 36, 64, 127];
      for (let k = 0; k < 7; k++) {
        let m = -140;
        for (let i = edges[k]; i < edges[k + 1]; i++) m = Math.max(m, fft[i]);
        bands[k] += (norm(m) - bands[k]) * 0.45;
      }
    } catch (e) { /* analysers not ready */ }
  } else bands.forEach((v, k) => { bands[k] = v * 0.85; });
  lvl += (L - lvl) * (L > lvl ? 0.5 : 0.12);
  bass += (B - bass) * (B > bass ? 0.6 : 0.15);
  root.style.setProperty('--lvl', lvl.toFixed(3));
  root.style.setProperty('--bass', bass.toFixed(3));
  bands.forEach((v, k) => root.style.setProperty(`--b${k}`, v.toFixed(3)));
  root.classList.toggle('is-playing', !!playing);
  requestAnimationFrame(liveFrame);
}
if (!reduced) requestAnimationFrame(liveFrame);
let ptrQueued = false;
window.addEventListener('pointermove', (e) => {
  if (ptrQueued || reduced) return;
  ptrQueued = true;
  requestAnimationFrame(() => {
    root.style.setProperty('--px', (e.clientX / innerWidth - 0.5).toFixed(3));
    root.style.setProperty('--py', (e.clientY / innerHeight - 0.5).toFixed(3));
    ptrQueued = false;
  });
}, { passive: true });

// ---------- Record orb: rays that dance with your voice, a thump on every count-in beat ----------
// Reads only what the page already shows (the level meter width, the button's state classes and label),
// so the recording logic stays untouched.
(function recordOrb() {
  const btn = document.getElementById('recBtn');
  const rays = btn && btn.querySelector('.rec-rays');
  const label = document.getElementById('recLabel');
  const meter = document.getElementById('meterFill');
  if (!btn || !rays || !label) return;
  const N = 24;
  const ray = [];
  for (let i = 0; i < N; i++) {
    const r = document.createElement('i');
    r.style.setProperty('--a', `${(i / N) * 360}deg`);
    r.style.setProperty('--ray', PALETTE[i % 4 === 0 ? 3 : i % 3 === 0 ? 1 : 2]);
    rays.appendChild(r);
    ray.push({ el: r, s: 0.12, ph: Math.random() * 6.28, sp: 4 + Math.random() * 6 });
  }
  let running = false, mic = 0;
  function frame(t) {
    if (!btn.classList.contains('recording')) { running = false; btn.style.setProperty('--mic', '0'); return; }
    const w = meter ? parseFloat(meter.style.width) || 0 : 0;
    const target = Math.min(1, w / 100);
    mic += (target - mic) * (target > mic ? 0.55 : 0.12);
    btn.style.setProperty('--mic', mic.toFixed(3));
    const sec = t / 1000;
    for (const r of ray) {
      const wob = 0.55 + 0.45 * Math.sin(sec * r.sp + r.ph);
      const goal = 0.12 + mic * (0.4 + 0.9 * wob);
      r.s += (goal - r.s) * 0.35;
      r.el.style.setProperty('--s', r.s.toFixed(3));
    }
    requestAnimationFrame(frame);
  }
  function sync() {
    const idle = label.textContent.trim() === 'Record';
    btn.classList.toggle('analyzing', !idle && !btn.classList.contains('armed') && !btn.classList.contains('recording'));
    if (btn.classList.contains('recording') && !running && !reduce.matches) { running = true; requestAnimationFrame(frame); }
  }
  new MutationObserver(sync).observe(btn, { attributes: true, attributeFilter: ['class'] });
  // Each new number on the label is a beat: thump the orb (count-in and the beats left while recording).
  let last = label.textContent;
  new MutationObserver(() => {
    const now = label.textContent;
    if (now === last) return;
    last = now;
    sync();
    if (reduce.matches || !/^\d+$/.test(now.trim())) return;
    btn.classList.remove('beat');
    void btn.offsetWidth;
    btn.classList.add('beat');
  }).observe(label, { childList: true, characterData: true, subtree: true });
  btn.addEventListener('animationend', (e) => { if (e.animationName === 'rec-thump') btn.classList.remove('beat'); });
})();

// ---------- Magic wand: a cast you can see, and holographic idea cards ----------
// Reads only the wand button's "busy" class and the cards main.js renders into #options, so the wand logic
// stays untouched. Adds: .casting on the button for about a second, one comet per idea flying from the star
// into its card, a beam that reveals each new card (.conjured), a 3D tilt toward the pointer, and a stamp
// on the Keep button the moment an idea is kept (.just-kept).
(function magicWand() {
  const btn = document.getElementById('wandBtn');
  const box = document.getElementById('options');
  if (!btn || !box) return;
  let castAt = -1e9, castTimer = 0, lastSet = '', pendingKeep = -1;

  new MutationObserver(() => {
    if (!btn.classList.contains('busy') || btn.classList.contains('casting')) return;
    castAt = performance.now();
    btn.classList.add('casting');
    clearTimeout(castTimer);
    castTimer = setTimeout(() => btn.classList.remove('casting'), 950);
  }).observe(btn, { attributes: true, attributeFilter: ['class'] });

  // A comet is a bright head and five fading sparks that follow it along a curve.
  function comets(cards) {
    const star = btn.querySelector('.wand-star') || btn;
    const s = star.getBoundingClientRect();
    const x0 = s.left + s.width / 2, y0 = s.top + s.height / 2;
    const L = fxLayer();
    cards.forEach((card, i) => {
      const r = card.getBoundingClientRect();
      const x1 = r.left + 34, y1 = r.top + 20; // lands on the "IDEA 0n" label
      const cx = (x0 + x1) / 2 + (i % 2 ? 70 : -70), cy = Math.min(y0, y1) - 90 - i * 18;
      const pts = [];
      for (let k = 0; k <= 12; k++) {
        const t = k / 12, u = 1 - t;
        pts.push({ transform: `translate(${u * u * x0 + 2 * u * t * cx + t * t * x1}px, ${u * u * y0 + 2 * u * t * cy + t * t * y1}px)` });
      }
      const col = colourOf(card);
      for (let k = 0; k < 6; k++) {
        const d = document.createElement('span');
        const size = 10 - k * 1.4;
        d.className = 'fx-comet';
        d.style.cssText = `width:${size}px;height:${size}px;--col:${col};opacity:${1 - k * 0.15}`;
        L.appendChild(d);
        const a = d.animate(pts, { duration: 560, delay: 140 + i * 110 + k * 24, easing: 'cubic-bezier(.45,0,.55,1)', fill: 'both' });
        a.onfinish = () => { d.remove(); if (k === 0) splash(x1, y1, col, false); };
        setTimeout(() => d.remove(), 2500); // in a background tab the animation may never finish
      }
    });
  }

  new MutationObserver(() => {
    const cards = [...box.querySelectorAll('.opt')];
    const set = cards.map((c) => (c.querySelector('.t') || c).textContent).join('|');
    if (set === lastSet) {
      // Same ideas re-drawn (preview, keep): no entrance again; stamp the one just kept.
      if (pendingKeep >= 0 && cards[pendingKeep] && !reduce.matches) {
        const k = cards[pendingKeep].querySelector('.btn-keep.kept');
        if (k) { k.classList.add('just-kept'); setTimeout(() => k.classList.remove('just-kept'), 900); }
      }
      pendingKeep = -1;
      return;
    }
    lastSet = set;
    pendingKeep = -1;
    if (!cards.length || reduce.matches) return;
    const fromWand = performance.now() - castAt < 1500;
    cards.forEach((c, i) => {
      c.style.setProperty('--cd', `${fromWand ? 640 + i * 110 : i * 90}ms`);
      c.classList.add('conjured');
      setTimeout(() => c.classList.remove('conjured'), (fromWand ? 640 + i * 110 : i * 90) + 1200);
    });
    if (fromWand) comets(cards);
  }).observe(box, { childList: true });

  box.addEventListener('click', (e) => {
    const k = e.target.closest('.btn-keep');
    if (!k || k.classList.contains('kept')) return;
    pendingKeep = [...box.querySelectorAll('.opt')].indexOf(k.closest('.opt'));
  }, true);
  box.addEventListener('animationend', (e) => {
    if (e.animationName === 'opt-conjure') e.target.classList.remove('conjured');
    if (e.animationName === 'opt-stamp') e.target.classList.remove('just-kept');
  });

  // Cards lean toward the pointer (read by .opt:hover in the CSS).
  box.addEventListener('pointermove', (e) => {
    const c = e.target.closest && e.target.closest('.opt');
    if (!c || reduce.matches) return;
    const r = c.getBoundingClientRect();
    c.style.setProperty('--ry', `${((e.clientX - r.left) / r.width - 0.5) * 9}deg`);
    c.style.setProperty('--rx', `${-((e.clientY - r.top) / r.height - 0.5) * 7}deg`);
  }, { passive: true });
})();
