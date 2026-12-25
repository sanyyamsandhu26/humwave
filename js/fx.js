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

// Only the FL Studio window (below) uses these three.
import * as flSong from './song.js';
import * as flTheory from './theory.js';
import { midiOut as flOut } from './audio/midiout.js';

// ---------- FL Studio window: a patch bay between Humwave and FL ----------
// main.js still exports, connects and sends. This draws the real stems travelling across, picks between the
// three ways in, ticks off steps, and shows rendering progress by reading the toast main.js writes.
(function patchBay() {
  const byId = (id) => document.getElementById(id);
  const back = byId('flDialog'), view = byId('flScene'), stateLine = byId('flState');
  if (!back || !view || !stateLine) return;
  const box = back.querySelector('.fl');
  const tabs = [...box.querySelectorAll('[role=tab]')];
  const wavs = byId('flWavs'), toastEl = byId('toast');
  const MAX = 8;                       // rows drawn; the rest become "+n more"
  const COLS = { midi: '#ffb35c', wav: '#b98cff', live: '#5ef2ff' };
  let mode = 'midi', timer = 0, raf = 0, lastDraw = 0;
  let pic = null, geo = null, rows = [], sig = '', total = 4;
  let bits = [], beat = 0, wasPlaying = false, joined = 0;
  let job = null;                      // stems being rendered: { row, done: Set }

  const app = () => window.humwave || {};
  const song = () => (app().state ? app().state : { project: { sections: [], sectionBars: 4, bpm: 100, key: 0, scale: 'minor' }, stems: [] });
  const linked = () => !!flOut.output;
  const sending = () => linked() && flOut.enabled;
  const playing = () => !!app().player && app().player.mode === 'song';
  const isFx = (s) => s.role === 'sfx';

  function readSong() {
    const { project, stems } = song();
    total = Math.max(4, flSong.songBeats(project));
    const heard = new Set(flSong.audibleStems(project, stems).map((s) => s.id));
    rows = stems.slice(0, MAX).map((s) => {
      const ev = flSong.stemEvents({ ...s, sound: { ...s.sound, humanize: 0 } }, project, { song: true });
      const ms = ev.map((e) => e.m), lo = Math.min(...ms), span = Math.max(1, Math.max(...ms) - lo);
      return { s, ev, lo, span, heard: heard.has(s.id), next: 0, flash: 0 };
    });
    seek(beat);
  }
  function seek(b) { beat = b; rows.forEach((r) => { const i = r.ev.findIndex((e) => e.t > b); r.next = i < 0 ? r.ev.length : i; }); }

  // Everything that stands still is drawn once, on a canvas that is not in the page (text on one that is
  // restyles the whole page). Sizes are read here only, never in the frame loop.
  function build() {
    const w = view.clientWidth, h = view.clientHeight;
    if (!w || !h) return;
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    pic = document.createElement('canvas');
    pic.width = view.width = Math.round(w * dpr); pic.height = view.height = Math.round(h * dpr);
    const c = pic.getContext('2d');
    c.scale(dpr, dpr);
    const small = w < 520, pad = small ? 10 : 16, top = 34;
    const side = Math.round(w * (small ? 0.35 : 0.36));
    const more = song().stems.length - rows.length;
    const rowH = Math.min(30, (h - top - 10 - (more > 0 ? 16 : 0)) / Math.max(1, rows.length));
    const y0 = top + (h - top - 10 - (more > 0 ? 16 : 0) - rowH * rows.length) / 2;
    geo = { w, h, dpr, pad, side, rowH, rx: w - pad - side, cx: w / 2, cy: top + (h - top - 10) / 2, y: (i) => y0 + rowH * (i + 0.5) };
    const font = (px, bold) => { c.font = `${bold ? '600 ' : ''}${px}px "Segoe UI", system-ui, sans-serif`; };
    const fit = (t, max) => { if (c.measureText(t).width <= max) return t; let s = t; while (s && c.measureText(`${s}…`).width > max) s = s.slice(0, -1); return `${s}…`; };
    c.textBaseline = 'middle';
    font(12, true); c.fillStyle = '#aeb4cf';
    c.fillText('Your song', pad, 17);
    c.fillText('FL Studio', geo.rx, 17);
    if (!rows.length) {
      c.textAlign = 'center'; font(14); c.fillStyle = '#c7cbe0';
      c.fillText(fit('Your stems will show up here', w - 30), w / 2, h / 2 + 8);
      return;
    }
    rows.forEach((r, i) => {
      const y = geo.y(i), ih = Math.max(5, rowH - 5), col = r.s.color;
      // Left: the stem's real notes over the whole song
      c.globalAlpha = 0.13; c.fillStyle = col; c.fillRect(pad, y - ih / 2, side, ih);
      c.globalAlpha = 0.95;
      const nh = Math.max(1.5, Math.min(3, ih / 6));
      for (const e of r.ev) c.fillRect(pad + (e.t / total) * side, y - ih / 2 + 2 + (1 - (e.m - r.lo) / r.span) * (ih - nh - 4), Math.max(1, (e.d / total) * side - 0.6), nh);
      // Right: a channel, named after the stem
      c.globalAlpha = 1; c.fillStyle = '#171b2a'; c.fillRect(geo.rx, y - ih / 2, side, ih);
      c.globalAlpha = 0.45; c.fillStyle = col; c.fillRect(geo.rx, y - ih / 2, 3, ih);
      const px = Math.min(13, Math.floor(ih * 0.72)), nameW = small ? side - 24 : side * 0.5;
      c.globalAlpha = 1; font(px); c.fillStyle = '#e8eaf4';
      if (px >= 8) c.fillText(fit(r.s.name, nameW - 6), geo.rx + 20, y);
      if (!small) strip(c, r, geo.rx + 20 + nameW, y, side - nameW - 28, ih);
      cable(c, i, 0.32, 1.5);
    });
    if (more > 0) { font(12); c.fillStyle = '#aeb4cf'; c.fillText(`+${more} more`, geo.rx, h - 10); }
    c.globalAlpha = 1;
  }
  // What lands in FL: first-bars notes to edit, a sound to place, or a meter waiting for signal.
  function strip(c, r, x, y, w, ih) {
    c.fillStyle = r.s.color; c.globalAlpha = 0.8;
    if (mode === 'wav') {
      const n = Math.floor(w / 3), amp = new Array(n).fill(0.08);
      r.ev.forEach((e) => { const k = Math.min(n - 1, Math.floor((e.t / total) * n)); amp[k] = Math.max(amp[k], e.v); if (k + 1 < n) amp[k + 1] = Math.max(amp[k + 1], e.v * 0.6); });
      amp.forEach((a, k) => { const ah = Math.max(1, a * (ih - 6)); c.fillRect(x + k * 3, y - ah / 2, 2, ah); });
    } else if (mode === 'midi') {
      const from = r.ev.length ? Math.floor(r.ev[0].t / 4) * 4 : 0;
      r.ev.filter((e) => e.t < from + 8).forEach((e) => c.fillRect(x + ((e.t - from) / 8) * w, y - ih / 2 + 3 + (1 - (e.m - r.lo) / r.span) * (ih - 9), Math.max(2, (Math.min(e.d, from + 8 - e.t) / 8) * w - 1), 3));
    } else { c.globalAlpha = 0.16; c.fillRect(x, y - 2, w, 4); }
  }
  // Two curves that squeeze through the connector in the middle. half: 0 = our side, 1 = FL's side.
  function curve(i, half) {
    const y = geo.y(i), x1 = geo.pad + geo.side, gap = 15, d = (geo.cx - gap - x1) * 0.55;
    const yc = geo.cy + (i - (rows.length - 1) / 2) * 2.2;
    return half ? [geo.cx + gap, yc, geo.cx + gap + d, yc, geo.rx - d, y, geo.rx, y] : [x1, y, x1 + d, y, geo.cx - gap - d, yc, geo.cx - gap, yc];
  }
  function cable(c, i, alpha, width) {
    c.globalAlpha = alpha; c.strokeStyle = rows[i].s.color; c.lineWidth = width;
    for (const half of [0, 1]) { const p = curve(i, half); c.beginPath(); c.moveTo(p[0], p[1]); c.bezierCurveTo(...p.slice(2)); c.stroke(); }
  }
  function at(i, u) {
    if (u > 0.46 && u < 0.54) return [geo.cx + ((u - 0.5) / 0.04) * 15, geo.cy + (i - (rows.length - 1) / 2) * 2.2];
    const half = u < 0.5 ? 0 : 1, t = half ? (u - 0.54) / 0.46 : u / 0.46, v = 1 - t, p = curve(i, half);
    const f = (k) => v * v * v * p[k] + 3 * v * v * t * p[k + 2] + 3 * v * t * t * p[k + 4] + t * t * t * p[k + 6];
    return [f(0), f(1)];
  }

  function connector(c) {
    const { cx, cy } = geo, col = COLS[mode];
    c.globalAlpha = 1; c.lineWidth = 2; c.strokeStyle = col; c.fillStyle = '#0d101a';
    if (mode === 'live') {
      const off = 7 * (1 - joined);
      c.beginPath(); c.roundRect(cx - 17 - off, cy - 13, 16, 26, 5); c.fill(); c.stroke();
      c.beginPath(); c.roundRect(cx + 1 + off, cy - 13, 16, 26, 5); c.fill(); c.stroke();
      c.fillStyle = col;
      c.fillRect(cx - 1 - off, cy - 7, 7, 3); c.fillRect(cx - 1 - off, cy + 4, 7, 3);
      return;
    }
    // A file with its corner folded, holding notes or a wave
    c.beginPath(); c.moveTo(cx - 14, cy - 18); c.lineTo(cx + 6, cy - 18); c.lineTo(cx + 14, cy - 10); c.lineTo(cx + 14, cy + 18); c.lineTo(cx - 14, cy + 18); c.closePath(); c.fill(); c.stroke();
    c.fillStyle = col;
    if (mode === 'midi') { c.fillRect(cx - 8, cy + 6, 7, 3); c.fillRect(cx - 2, cy, 7, 3); c.fillRect(cx + 2, cy - 6, 6, 3); }
    else [5, 11, 16, 8, 12].forEach((a, k) => c.fillRect(cx - 9 + k * 4, cy + 1 - a / 2, 2, a));
  }

  function draw(dt) {
    if (!pic || !geo) return;
    const c = view.getContext('2d'), still = reduce.matches;
    c.setTransform(1, 0, 0, 1, 0, 0); c.globalAlpha = 1;
    c.clearRect(0, 0, view.width, view.height); c.drawImage(pic, 0, 0);
    if (!rows.length) return;
    c.scale(geo.dpr, geo.dpr);
    const want = linked() ? 1 : 0;
    joined = still ? want : joined + (want - joined) * Math.min(1, dt * 9);
    const live = playing(), open = mode !== 'live' || sending();
    if (!still) {
      // The song's own notes set off as the playhead reaches them; without playback, a quiet run-through.
      const pos = live ? app().player.positionBeats() : null;
      const now = pos != null ? pos : (beat + dt * (song().project.bpm / 60)) % total;
      if (live !== wasPlaying || now < beat - 0.01 || now - beat > 4) { wasPlaying = live; seek(now < 0.5 ? 0 : now); }
      beat = now;
      rows.forEach((r, i) => {
        while (r.next < r.ev.length && r.ev[r.next].t <= beat) {
          const e = r.ev[r.next++];
          if (r.heard && bits.length < 140) bits.push({ i, u: 0, len: Math.min(16, 4 + e.d * 5), v: e.v });
        }
      });
      c.globalAlpha = live ? 0.9 : 0.35; c.fillStyle = '#fff';
      c.fillRect(geo.pad + (beat / total) * geo.side, 28, 1.5, geo.h - 36);
    }
    rows.forEach((r, i) => {
      r.flash = Math.max(0, r.flash - dt * 3.5);
      const y = geo.y(i), ih = Math.max(5, geo.rowH - 5);
      const done = job && job.done.has(i), busy = job && job.row === i;
      const lit = Math.max(r.flash, done ? 0.7 : 0, busy ? 0.35 : 0);
      if (lit > 0.02) { c.globalAlpha = lit * 0.4; c.fillStyle = r.s.color; c.fillRect(geo.rx, y - ih / 2, geo.side, ih); }
      c.globalAlpha = 0.3 + 0.7 * lit; c.fillStyle = r.s.color;
      c.beginPath(); c.arc(geo.rx + 11, y, Math.min(4, ih / 3), 0, 7); c.fill();
      if (mode === 'live' && geo.w >= 520 && r.flash > 0.02) { const x = geo.rx + 20 + geo.side * 0.5, w = geo.side * 0.5 - 28; c.globalAlpha = 0.95; c.fillRect(x, y - 2, w * r.flash, 4); }
      if (busy) cable(c, i, 0.9, 2.5);
    });
    connector(c);
    bits = bits.filter((b) => {
      b.u += dt / 1.1;
      if (!open && b.u > 0.45) return false;          // nothing is plugged in: the note stops here
      if (b.u < 0) return true;                        // still waiting its turn in a burst
      if (b.u >= 1) { rows[b.i].flash = 0.45 + b.v * 0.55; return false; }
      const [x, y] = at(b.i, b.u);
      c.globalAlpha = open ? 1 : Math.max(0, 1 - b.u * 2);
      c.fillStyle = rows[b.i].s.color;
      if (mode === 'midi') c.fillRect(x - b.len / 2, y - 2, b.len, 4);
      else if (mode === 'wav') for (let k = -2; k <= 2; k++) c.fillRect(x + k * 3, y - (5 - Math.abs(k) * 1.8) * b.v - 1, 1.6, (10 - Math.abs(k) * 3.6) * b.v + 2);
      else { c.beginPath(); c.arc(x, y, 2 + b.v * 2.4, 0, 7); c.fill(); }
      return true;
    });
  }
  // 30 frames a second, and only while the window is open.
  function frame(t) {
    raf = requestAnimationFrame(frame);
    if (t - lastDraw < 30) return;
    draw(Math.min(0.1, (t - lastDraw) / 1000)); lastDraw = t;
  }

  // ----- Words and steps -----
  const plural = (n, w) => `${n} ${w}${n === 1 ? '' : 's'}`;
  function say(text) { if (stateLine.textContent !== text) stateLine.textContent = text; }
  function status() {
    const { stems } = song();
    if (!stems.length) return 'Nothing to send yet. Make a song or keep an idea as a stem first.';
    if (job) return job.row >= 0 ? `Rendering ${rows[job.row] ? rows[job.row].s.name : 'your stems'}…` : 'Rendering your stems…';
    if (mode === 'midi') return `${plural(stems.length, 'stem')} as notes you can edit.${stems.some(isFx) ? ' Risers and effects have no melody, so there is little to edit in those.' : ''}`;
    if (mode === 'wav') return `${plural(stems.length, 'stem')} as finished sound${stems.length > 1 ? ', all the same length so they line up' : ''}.`;
    if (!linked()) return 'Not connected yet, so notes stop at the plug.';
    if (!flOut.enabled) return `Connected to ${flOut.output.name}. Turn on "Send notes live".`;
    return playing() ? `Sending to ${flOut.output.name}.` : `Ready to send to ${flOut.output.name}. Press Play song.`;
  }
  function marks() {
    box.querySelectorAll('.fl-steps').forEach((ol) => {
      const all = [...ol.querySelectorAll('.fl-step')], first = all.find((b) => !b.classList.contains('done'));
      all.forEach((b) => { b.classList.toggle('next', b === first); b.setAttribute('aria-pressed', String(b.classList.contains('done'))); });
    });
  }
  function tick(id, on) { const b = byId(id); if (b && b.classList.contains('done') !== on) { b.classList.toggle('done', on); marks(); } }
  function sync() {
    const { project, stems } = song();
    const now = JSON.stringify([project.bpm, project.key, project.scale, project.sectionBars, stems.map((s) => [s.id, s.name, s.sections, s.muted, s.solo, s.phrase.notes.length])]);
    if (now !== sig) {
      sig = now;
      box.querySelectorAll('[data-fl=bpm]').forEach((n) => { n.textContent = project.bpm; });
      byId('flKey').textContent = `${flTheory.NOTE_NAMES[project.key]} ${(flTheory.SCALE_LABELS[project.scale] || project.scale || '').toLowerCase()}`;
      box.style.setProperty('--beat', `${60 / (project.bpm || 100)}s`);
      bits = []; readSong(); build();
    }
    byId('flMidi').disabled = !stems.length;
    wavs.disabled = !stems.length || !!job;
    byId('flPlay').disabled = !stems.length;
    byId('flPlay').classList.toggle('on', playing());
    byId('flPlayTxt').textContent = playing() ? 'Stop' : 'Play song';
    box.classList.toggle('linked', linked());
    byId('flPort').hidden = !flOut.access;
    tick('flStepLink', linked()); tick('flStepSend', sending());
    say(status());
    if (reduce.matches) draw(0);
  }
  function choose(m, focus) {
    mode = m; box.dataset.mode = m; bits = [];
    tabs.forEach((t) => {
      const on = t.dataset.mode === m;
      t.setAttribute('aria-selected', String(on)); t.tabIndex = on ? 0 : -1;
      byId(t.getAttribute('aria-controls')).hidden = !on;
      if (on && focus) t.focus();
    });
    build(); sync();
  }
  tabs.forEach((t, i) => {
    t.addEventListener('click', () => choose(t.dataset.mode));
    t.addEventListener('keydown', (e) => {
      const go = { ArrowRight: 1, ArrowLeft: -1 }[e.key];
      if (!go) return;
      e.preventDefault(); choose(tabs[(i + go + tabs.length) % tabs.length].dataset.mode, true);
    });
  });
  box.addEventListener('click', (e) => {
    const b = e.target.closest('.fl-step');
    if (!b || b.id) return;            // steps with an id tick themselves
    b.classList.toggle('done'); marks();
  });

  // ----- Buttons -----
  // A download sends a burst of notes down every cable.
  function burst() {
    if (reduce.matches) return;
    rows.forEach((r, i) => { for (let k = 0; k < 7; k++) bits.push({ i, u: -k * 0.07 - i * 0.03, len: 8, v: 0.9 }); });
  }
  byId('flMidi').addEventListener('click', () => { burst(); tick('flStepMidi', true); });
  wavs.addEventListener('click', () => {
    if (job) return;
    burst();
    job = { row: -1, done: new Set() }; wavs.classList.add('busy'); sync();
    document.querySelector('#fileMenu [data-act=stemwavs]').click();
  });
  byId('flPlay').addEventListener('click', () => byId('playSong').click());
  function finish(ok) { job = null; wavs.classList.remove('busy'); if (ok) tick('flStepWav', true); if (!back.hidden) sync(); }
  // "Rendering <stem>…" lights that channel; the last stem's "downloaded" (or one zip's) ends the job.
  if (toastEl) new MutationObserver(() => {
    if (!job) return;
    const text = toastEl.textContent;
    if (/failed|nothing to export/i.test(text)) { finish(false); return; }
    const m = text.match(/^Rendering (?:stem \d+ of \d+: )?(.+)…$/);
    if (m) {
      const { stems } = song();
      const i = stems.findIndex((s, k) => k > job.row && s.name === m[1]);
      if (i >= 0) { for (let k = 0; k < i; k++) job.done.add(k); job.row = i; }
      job.last = i === stems.length - 1;
    } else if (/downloaded/i.test(text) && (job.last || /zip/i.test(text))) finish(true);
    if (!back.hidden) sync();
  }).observe(toastEl, { childList: true, characterData: true, subtree: true });

  // ----- Opening and closing -----
  const onSize = () => { build(); if (reduce.matches) draw(0); };
  new MutationObserver(() => {
    clearInterval(timer); cancelAnimationFrame(raf);
    if (back.hidden) { window.removeEventListener('resize', onSize); bits = []; if (back.contains(document.activeElement) || document.activeElement === document.body) byId('flBtn').focus({ preventScroll: true }); return; }
    window.addEventListener('resize', onSize);
    sig = ''; marks(); choose(mode, true);
    timer = setInterval(sync, 250);
    lastDraw = performance.now();
    if (!reduce.matches) raf = requestAnimationFrame(frame);
  }).observe(back, { attributes: true, attributeFilter: ['hidden'] });
  document.addEventListener('keydown', (e) => {
    if (back.hidden) return;
    if (e.key === 'Escape') { byId('flClose').click(); return; }
    if (e.key !== 'Tab') return;
    const can = [...box.querySelectorAll('button, input, select')].filter((n) => !n.disabled && n.tabIndex >= 0 && n.offsetParent);
    const first = can[0], last = can[can.length - 1];
    if (e.shiftKey ? document.activeElement === first : document.activeElement === last) { e.preventDefault(); (e.shiftKey ? last : first).focus(); }
  });
})();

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
