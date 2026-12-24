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

// ---------- Song sky: the visualiser strip draws the song itself ----------
// Reads the app's own stems (window.humwave) and the master analysers; changes nothing in the app.
//   Bars: spectrum with falling caps.   Wave: the sound as mountain ridges rolling toward you.
//   Comets: the real upcoming notes fly in and burst when you hear them.
//   Orbit: one ring per stem, each bead a note that sounds as it passes the front.
// At rest it is a still star map of the whole song, and the loop sleeps. One canvas, no blur or shadows;
// 30 fps while recording or when drawing gets slow, so the audio always comes first.
(function songSky() {
  const strip = document.getElementById('vizStrip');
  const cv = document.getElementById('sky');
  if (!strip || !cv) return;
  const c = cv.getContext('2d');
  const hudT = document.getElementById('skyTitle'), hudS = document.getElementById('skySub'), tip = document.getElementById('skyTip');
  const recBtn = document.getElementById('recBtn'), meter = document.getElementById('meterFill'), playBtn = document.getElementById('playSong');
  strip.classList.add('sky-on');
  const NAMES = ['C', 'C♯', 'D', 'E♭', 'E', 'F', 'F♯', 'G', 'A♭', 'A', 'B♭', 'B'];
  const DRUMS = { 35: 'Kick', 36: 'Kick', 37: 'Rim', 38: 'Snare', 39: 'Clap', 40: 'Snare', 42: 'Closed hat', 44: 'Pedal hat', 46: 'Open hat', 49: 'Crash', 51: 'Ride' };
  const app = () => window.humwave;
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
  let W = 0, H = 0, raf = 0, lastT = 0, onScreen = true, slow = false, cost = 0;
  let song = { notes: [], sig: null, lo: 48, hi: 72, beats: 16, stems: [] };
  let checkedAt = 0, prevPos = null, energy = 0, kick = 0, lastBass = 0;
  let hits = [];            // what the pointer can name: { x, y, n }
  let ptr = null, tipW = 0;
  const sparks = [], caps = [], ridges = [], voice = [];

  const playing = () => { const p = app() && app().player; return !!(p && p.mode && p.mode !== 'stopped'); };
  const recording = () => !!recBtn && recBtn.classList.contains('recording');

  // Soft round glows, drawn once per colour and then stamped.
  const glows = new Map();
  function glow(col) {
    let g = glows.get(col);
    if (g) return g;
    g = document.createElement('canvas'); g.width = g.height = 48;
    const x = g.getContext('2d'), r = x.createRadialGradient(24, 24, 0, 24, 24, 24);
    r.addColorStop(0, '#fff'); r.addColorStop(.16, col); r.addColorStop(1, 'transparent');
    x.fillStyle = r; x.fillRect(0, 0, 48, 48);
    glows.set(col, g);
    return g;
  }
  function stamp(col, x, y, r, a) { c.globalAlpha = clamp(a, 0, 1); c.drawImage(glow(col), x - r, y - r, r * 2, r * 2); }

  // The audible notes of the whole song, in beats. Rebuilt only when the song changed.
  function readSong() {
    const h = app();
    if (!h || !h.state) return;
    const { project: p, stems } = h.state;
    const solo = stems.some((s) => s.solo);
    const on = stems.filter((s) => (solo ? s.solo : !s.muted));
    const sig = JSON.stringify([p.sections, p.sectionBars, on.map((s) => [s.id, s.sections, s.phrase.bars, s.phrase.notes.length, s.phrase.notes.reduce((a, n) => a + n.m * 7 + n.t, 0), s.color])]);
    if (sig === song.sig) return;
    const notes = [];
    on.forEach((s, k) => {
      try { h.stemEvents(s, p, { song: true }).forEach((e) => notes.push({ t: e.t, d: e.d, m: e.m, v: e.v, drum: e.drum, k, col: s.color, name: s.name })); } catch (e) { /* unknown stem: leave it out */ }
    });
    notes.sort((a, b) => a.t - b.t);
    const ms = notes.filter((n) => !n.drum).map((n) => n.m);
    const lo = ms.length ? ms.reduce((a, b) => Math.min(a, b)) : 48, hi = ms.length ? ms.reduce((a, b) => Math.max(a, b)) : 72;
    song = { notes, sig, drums: notes.some((n) => n.drum), lo: lo - 1, hi: Math.max(hi + 1, lo + 11), beats: p.sections.length * p.sectionBars * 4, stems: on };
  }

  // Where the song is *heard* now: the transport runs ahead of the speakers by the look-ahead and output delay.
  function heardPos() {
    const pl = app().player, raw = pl.positionBeats();
    if (raw == null) return null;
    const T = window.Tone.getContext();
    const rc = T.rawContext || {}, nat = rc._nativeAudioContext || {}; // the wrapper hides outputLatency
    const lead = (T.lookAhead || 0) + (rc.outputLatency || nat.outputLatency || rc.baseLatency || 0);
    let pos = raw - lead * pl.transport().bpm.value / 60;
    if (pos < 0 && prevPos != null && prevPos > pl.loopBeats / 2) pos += pl.loopBeats; // just looped
    return pos;
  }

  // Room for the notes: clear of the controls at the top on phones, and of the text.
  const top = () => (W < 640 ? 54 : H < 200 ? 50 : 60);
  const bottom = () => H - (W < 640 ? 34 : 14);
  function noteY(n) {
    const a = top(), b = bottom(), split = a + (b - a) * (song.drums ? .76 : 1);
    if (n.drum) { const lane = n.m <= 36 ? 1 : n.m <= 40 ? .5 : 0; return split + 6 + (b - split - 6) * lane; }
    return split - (n.m - song.lo) / (song.hi - song.lo) * (split - a);
  }

  function spark(x, y, col, n, force) {
    for (let i = 0; i < n && sparks.length < 150; i++) {
      const a = Math.random() * 6.28, s = (20 + Math.random() * 70) * force;
      sparks.push({ x, y, vx: Math.cos(a) * s - 30 * force, vy: Math.sin(a) * s, life: 1, col, r: 2 + Math.random() * 3 });
    }
  }
  function drawSparks(dt) {
    for (let i = sparks.length - 1; i >= 0; i--) {
      const s = sparks[i];
      s.life -= dt * 1.9; s.x += s.vx * dt; s.y += s.vy * dt; s.vy += 40 * dt;
      if (s.life <= 0) { sparks.splice(i, 1); continue; }
      stamp(s.col, s.x, s.y, s.r * (1 + s.life), s.life);
    }
  }

  // Thin line along the bottom: the sections, and how far the song has got.
  function songLine(pos) {
    const secs = app().state.project.sections, n = secs.length, y = H - 3;
    c.globalAlpha = 1;
    for (let i = 0; i < n; i++) {
      const x = i * W / n + 2, w = W / n - 4, done = clamp(pos / song.beats * n - i, 0, 1);
      c.fillStyle = '#2a3150'; c.fillRect(x, y, w, 3);
      if (done > 0) { c.fillStyle = '#5ef2ff'; c.fillRect(x, y, w * done, 3); }
    }
  }

  // ----- Rest: a star map of the whole song -----
  function drawMap(pos) {
    if (!song.notes.length) {
      c.lineWidth = 2;
      ['#5ef2ff', '#b98cff', '#ff4f8b'].forEach((col, k) => {
        c.strokeStyle = col; c.globalAlpha = .5 - k * .12; c.beginPath();
        for (let x = 0; x <= W; x += 6) {
          const env = Math.sin(x / W * Math.PI), y = H * .62 + Math.sin(x * .014 + k * 1.3) * env * H * (.17 - k * .035);
          x ? c.lineTo(x, y) : c.moveTo(x, y);
        }
        c.stroke();
      });
      return;
    }
    const n = app().state.project.sections.length;
    c.globalAlpha = 1; c.fillStyle = '#1c2238';
    for (let i = 1; i < n; i++) c.fillRect(Math.round(i * W / n), top(), 1, bottom() - top());
    song.notes.forEach((e) => {
      const x = e.t / song.beats * W, y = noteY(e), w = Math.max(1.5, e.d / song.beats * W - 1);
      c.fillStyle = e.col; c.globalAlpha = .3; if (!e.drum) c.fillRect(x, y - 1, w, 2);
      stamp(e.col, x, y, 2.5 + e.v * (e.drum ? 2 : 4), .9);
      hits.push({ x, y, n: e });
    });
    songLine(pos || 0);
  }

  // ----- Bars -----
  function drawBars(fft, dt) {
    const step = W < 640 ? 11 : 15, n = Math.floor(W / step), base = bottom(), tall = base - top() + 4;
    const g = c.createLinearGradient(0, 0, W, 0);
    g.addColorStop(0, '#5ef2ff'); g.addColorStop(.5, '#b98cff'); g.addColorStop(1, '#ff4f8b');
    c.fillStyle = g;
    for (let i = 0; i < n; i++) {
      // Equal steps in pitch, not in hertz, so the bass doesn't squeeze into two bars.
      const f = Math.pow(150, i / n), a = Math.floor(f), db = fft ? fft[a] + (fft[Math.min(a + 1, fft.length - 1)] - fft[a]) * (f - a) : -120;
      const v = clamp((db + 82 + i / n * 16) / 64, 0, 1) * tall;
      caps[i] = Math.max(v, (caps[i] || 0) - dt * tall * .55);
      c.globalAlpha = .92; c.fillRect(i * step + 1, base - v, step - 4, v);
      c.globalAlpha = .16; c.fillRect(i * step + 1, base + 2, step - 4, Math.min(v * .3, H - base));
      c.globalAlpha = 1; c.fillRect(i * step + 1, base - caps[i] - 4, step - 4, 2);
    }
    // Cut the bars into segments by wiping thin lines through them.
    c.globalCompositeOperation = 'destination-out'; c.globalAlpha = 1;
    for (let y = base - 5; y > 0; y -= 6) c.fillRect(0, y, W, 1.5);
    c.globalCompositeOperation = 'source-over';
  }

  // ----- Wave: ridges, the newest in front -----
  function drawWave(wave, now) {
    const big = H > 220, max = big ? 16 : 7, P = 72;
    if (wave && (!ridges.length || now - ridges[0].t > 85)) {
      let z = 0; // start on a rising crossing so a held note stands still
      for (let i = 1; i < 200; i++) if (wave[i - 1] <= 0 && wave[i] > 0) { z = i; break; }
      ridges.unshift({ t: now, y: Array.from({ length: P }, (_, i) => wave[z + Math.floor(i * 300 / P)] || 0) });
      ridges.length = Math.min(ridges.length, max);
    }
    const slide = ridges.length ? clamp((now - ridges[0].t) / 85, 0, 1) : 0;
    const a = top(), b = bottom() - 4;
    for (let r = ridges.length - 1; r >= 0; r--) {
      const depth = (r + slide) / max, y0 = b - (b - a) * Math.pow(depth, .8), half = W * (.5 - depth * .2);
      c.beginPath();
      for (let i = 0; i < P; i++) {
        const u = i / (P - 1), env = Math.sin(u * Math.PI);
        const y = y0 - Math.abs(ridges[r].y[i]) * env * H * .52 * (1 - depth * .4);
        const x = W / 2 - half + u * half * 2;
        i ? c.lineTo(x, y) : c.moveTo(x, y);
      }
      c.globalAlpha = .85; c.fillStyle = '#070914'; c.fill(); // hides the ridges behind
      c.globalAlpha = 1 - depth * .85; c.lineWidth = 2.2 - depth * 1.2;
      c.strokeStyle = `hsl(${186 + depth * 140},100%,${70 - depth * 8}%)`; c.stroke();
    }
  }

  // ----- Comets -----
  function drawComets(pos, dt) {
    const ahead = W < 640 ? 4 : H > 220 ? 8 : 6, nx = Math.round(W * (W < 640 ? .16 : .2)), px = (W - nx) / ahead;
    const L = app().player.loopBeats, prev = prevPos == null ? pos - .01 : prevPos > pos ? -1 : prevPos, a = top(), b = bottom();
    const { sections, sectionBars } = app().state.project;
    // Beat posts, brighter on the bar; a gate with its name where a section starts.
    for (let q = Math.ceil(pos); q < pos + ahead; q++) {
      const x = nx + (q - pos) * px, w = ((q % L) + L) % L, gate = w % (sectionBars * 4) === 0;
      c.globalAlpha = gate ? .9 : w % 4 === 0 ? .45 : .18; c.fillStyle = gate ? '#5ef2ff' : '#6b769f';
      c.fillRect(x, a - 4, gate ? 2 : 1, b - a + 8);
      if (gate) { c.font = '600 14px "Segoe UI", system-ui, sans-serif'; c.fillText(sections[w / (sectionBars * 4)] || '', x + 7, a + 6); }
    }
    c.globalAlpha = .55 + kick * .45; c.fillStyle = '#fff'; c.fillRect(nx - 1, a - 6, 2, b - a + 12);
    c.globalCompositeOperation = 'lighter';
    for (const e of song.notes) {
      // The song loops, so the first notes are also on their way in near the end.
      const dtB = e.t < pos - 2 && pos > L - ahead ? e.t + L - pos : e.t - pos;
      if (dtB > ahead) { if (e.t > pos) { if (pos <= L - ahead) break; } continue; }
      const end = dtB + e.d;
      if (end < -.6) continue;
      const y = noteY(e), x = nx + dtB * px;
      if (dtB > 0) {
        const len = Math.min(e.drum ? 16 : Math.max(20, e.d * px), W - x), far = 1 - dtB / ahead;
        c.fillStyle = e.col; c.globalAlpha = .2 + far * .4;
        c.beginPath(); c.moveTo(x, y - 3); c.lineTo(x + len, y); c.lineTo(x, y + 3); c.fill();
        stamp(e.col, x, y, (e.drum ? 6 : 8) + e.v * 6, .45 + far * .55);
        hits.push({ x, y, n: e });
      } else if (end > 0) { // sounding: it burns at the line
        c.fillStyle = e.col; c.globalAlpha = .6; if (!e.drum) c.fillRect(nx, y - 1.5, end * px, 3);
        stamp(e.col, nx, y, 15 + e.v * 9 + kick * 5, 1);
        hits.push({ x: nx, y, n: e });
      }
      if (e.t > prev && e.t <= pos) spark(nx, y, e.col, slow ? 2 : e.drum ? 4 : 7, H > 220 ? 1.6 : 1);
    }
    drawSparks(dt);
    c.globalCompositeOperation = 'source-over';
  }

  // ----- Orbit -----
  function drawOrbit(pos, fft, now) {
    const a = top() - (W < 640 ? 4 : 14), cy = (a + H - 8) / 2, ry = (H - 8 - a) / 2, rx = Math.min(W * .46, ry * (H > 220 ? 2.3 : 7)), cx = W / 2;
    const n = Math.max(1, song.stems.length), turn = 8; // one lap is two bars
    const core = ry * .2 + kick * ry * .1;
    c.lineWidth = 1.2;
    for (let i = 0; i < 48; i++) { // the sun's rays are the spectrum
      const ang = i / 48 * 6.283 + now / 6000, v = fft ? clamp((fft[1 + (i < 24 ? i : 47 - i) * 2] + 90) / 65, 0, 1) : 0;
      c.globalAlpha = .75; c.strokeStyle = i % 2 ? '#ffb35c' : '#ff4f8b'; c.beginPath();
      c.moveTo(cx + Math.cos(ang) * core, cy + Math.sin(ang) * core);
      c.lineTo(cx + Math.cos(ang) * (core + v * ry * .42), cy + Math.sin(ang) * (core + v * ry * .42)); c.stroke();
    }
    c.globalCompositeOperation = 'lighter';
    stamp('#ffb35c', cx, cy, core * 2.1, .9);
    const ring = (k) => .4 + .6 * (k + 1) / n;
    for (let k = 0; k < n; k++) {
      const s = song.stems[k];
      c.globalAlpha = .4; c.strokeStyle = s ? s.color : '#5a6590';
      c.beginPath(); c.ellipse(cx, cy, rx * ring(k), ry * ring(k), 0, 0, 6.283); c.stroke();
    }
    if (pos != null) {
      const L = app().player.loopBeats;
      for (const e of song.notes) {
        let d = e.t - pos; if (d < -1 && pos > L - turn) d += L;
        if (d > turn - 1) { if (pos <= L - turn) break; continue; }
        if (d + Math.max(e.d, .35) < 0 || d < -turn) continue;
        const hot = d <= 0, ang = Math.PI / 2 - Math.max(0, d) / turn * 6.283; // the front (bottom) is "now"
        const x = cx + Math.cos(ang) * rx * ring(e.k), y = cy + Math.sin(ang) * ry * ring(e.k), near = .55 + .45 * Math.sin(ang);
        stamp(e.col, x, y, (hot ? 13 : 4 + near * 5) * (.7 + e.v * .5), hot ? 1 : .3 + near * .6);
        hits.push({ x, y, n: e });
      }
    }
    c.globalCompositeOperation = 'source-over';
  }

  // ----- Your voice while you record: cyan means live input -----
  function drawVoice() {
    voice.push(meter ? clamp((parseFloat(meter.style.width) || 0) / 100, 0, 1) : 0);
    const step = 5, mid = (top() + bottom()) / 2, half = (bottom() - top()) / 2;
    while (voice.length > W / step) voice.shift();
    c.fillStyle = '#5ef2ff';
    voice.forEach((v, i) => { const h = 2 + v * half * 2; c.globalAlpha = .25 + .75 * i / voice.length; c.fillRect(W - (voice.length - i) * step, mid - h / 2, 3, h); });
  }

  // ----- Words -----
  function say(t, s) { if (hudT.textContent !== t) hudT.textContent = t; if (hudS.textContent !== s) hudS.textContent = s; }
  function words(pos) {
    const h = app();
    if (!h) return;
    const p = h.state.project, mode = h.player.mode, bars = p.sections.length * p.sectionBars;
    if (recording()) return say('Listening', 'your voice, live');
    if (mode === 'song' && pos != null) {
      const bar = Math.floor(Math.max(0, pos) / 4), sec = Math.floor(bar / p.sectionBars);
      return say(p.sections[sec] || '', `bar ${bar % p.sectionBars + 1} of ${p.sectionBars}`);
    }
    if (mode && mode !== 'stopped') return say('Preview', '');
    if (song.notes.length) return say('Your song', `${bars} bars · ${song.stems.length} ${song.stems.length === 1 ? 'stem' : 'stems'}`);
    say('Your song appears here', 'describe it or hum it');
  }

  function pointAt() {
    let best = null, bd = 20;
    if (ptr) for (const h of hits) { const d = Math.hypot(h.x - ptr.x, h.y - ptr.y); if (d < bd) { bd = d; best = h; } }
    tip.classList.toggle('on', !!best);
    if (!best) return;
    const { n, x, y } = best;
    const text = `${n.name} · ${n.drum ? DRUMS[n.m] || 'Percussion' : NAMES[((n.m % 12) + 12) % 12] + (Math.floor(n.m / 12) - 1)}`;
    if (text !== tip.textContent) { tip.textContent = text; tipW = tip.offsetWidth; }
    tip.style.setProperty('--c', n.col);
    tip.style.transform = `translate(${clamp(x + 12, 4, Math.max(4, W - tipW - 4))}px, ${clamp(y - 32, 4, H - 30)}px)`;
  }

  // W and H come from the ResizeObserver below: reading them here would force a page layout on every frame.
  function size() {
    const k = Math.min(window.devicePixelRatio || 1, H > 220 ? 1.25 : 1.75), w = Math.round(W * k), h = Math.round(H * k);
    if (cv.width !== w || cv.height !== h) { cv.width = w; cv.height = h; }
    c.setTransform(k, 0, 0, k, 0, 0);
  }

  function draw(now, dt) {
    size();
    c.globalAlpha = 1; c.globalCompositeOperation = 'source-over'; c.clearRect(0, 0, W, H);
    hits = [];
    const h = app();
    if (!h || !W) return;
    if (now - checkedAt > 400 || !song.sig) { readSong(); checkedAt = now; }
    const live = playing(), isSong = live && h.player.mode === 'song', pos = live ? heardPos() : null;
    if (reduce.matches || (!live && !recording())) drawMap(isSong ? pos : 0);
    else if (!live) drawVoice();
    else {
      const m = h.player._master;
      let fft = null, wave = null;
      try { fft = m.fft.getValue(); wave = m.wave.getValue(); } catch (e) { /* analysers not ready */ }
      const low = fft ? clamp((fft[1] + 70) / 50, 0, 1) : 0;
      kick = Math.max(kick - dt * 4, clamp((low - lastBass) * 5, 0, 1)); lastBass = low;
      let sum = 0; if (wave) for (let i = 0; i < wave.length; i += 4) sum += wave[i] * wave[i];
      energy = wave ? Math.sqrt(sum * 4 / wave.length) : 0;
      const scene = h.state.viz;
      if (scene === 'wave') drawWave(wave, now);
      else if (scene === 'orbit') drawOrbit(isSong ? pos : null, fft, now);
      else if (scene === 'particles' && isSong && pos != null) drawComets(pos, dt);
      else if (scene === 'particles') { // a preview: its notes aren't in the song, so the sound throws the sparks
        const y = (top() + bottom()) / 2;
        c.globalCompositeOperation = 'lighter';
        stamp('#ffb35c', W / 2, y, 12 + energy * H * .5, .9);
        if (energy > .02) spark(W / 2, y, PALETTE[Math.floor(Math.random() * 5)], 1 + Math.round(energy * 5), 2.5);
        drawSparks(dt); c.globalCompositeOperation = 'source-over';
      } else drawBars(fft, dt);
      if (isSong && pos != null) songLine(pos);
    }
    prevPos = pos;
    words(isSong ? pos : null);
    pointAt();
    c.globalAlpha = 1;
  }

  function frame(now) {
    raf = 0;
    const live = playing() || recording();
    const gap = reduce.matches ? 240 : recording() || slow ? 31 : 0;
    if (now - lastT >= gap) {
      const dt = Math.min(.1, (now - lastT) / 1000), t0 = performance.now();
      lastT = now;
      draw(now, dt);
      cost += (performance.now() - t0 - cost) * .05;
      if (cost > 7) slow = true; else if (cost < 3) slow = false;
    }
    if (live && onScreen) raf = requestAnimationFrame(frame);
    else { sparks.length = 0; ridges.length = 0; voice.length = 0; caps.length = 0; prevPos = null; checkedAt = 0; draw(now, 0); } // settle on the map, then sleep
  }
  const wake = () => { if (!raf && onScreen) raf = requestAnimationFrame(frame); };

  // Reasons to wake: playback or recording starts, the song or scene changes, the size changes, a pointer asks for a name.
  const watch = (node, opt) => node && new MutationObserver(wake).observe(node, opt);
  watch(document.documentElement, { attributes: true, attributeFilter: ['class'] }); // is-playing, set by liveFrame below
  watch(playBtn, { attributes: true, attributeFilter: ['class'] });
  watch(recBtn, { attributes: true, attributeFilter: ['class'] });
  watch(document.getElementById('stems'), { childList: true });
  watch(strip, { attributes: true, attributeFilter: ['class'] });
  const measure = () => { W = strip.clientWidth; H = strip.clientHeight; wake(); };
  measure();
  if (window.ResizeObserver) new ResizeObserver(measure).observe(strip);
  else window.addEventListener('resize', measure);
  if (window.IntersectionObserver) new IntersectionObserver((e) => { onScreen = e[e.length - 1].isIntersecting; wake(); }).observe(strip);
  strip.addEventListener('pointermove', (e) => { const r = strip.getBoundingClientRect(); ptr = e.target === cv ? { x: e.clientX - r.left, y: e.clientY - r.top } : null; wake(); }, { passive: true });
  strip.addEventListener('pointerleave', () => { ptr = null; wake(); });
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && strip.classList.contains('big') && !document.querySelector('.dialog-back:not([hidden])')) document.getElementById('vizBig').click();
  });
  wake();
})();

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
