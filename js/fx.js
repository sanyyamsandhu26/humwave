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

// Celebrate bigger moments (a stem kept, a song built) from app code.
export function celebrate(node) {
  if (!node) return;
  const r = node.getBoundingClientRect();
  splash(r.left + r.width / 2, r.top + r.height / 2, colourOf(node), true);
}

// ---------- Finder: one search for every sound, style, tempo, key and action, over a star map of them all ----------
// Opens with "/", Ctrl+K or the button in the corner. It presses the page's own controls (category tiles,
// instrument rows, style chips, menu items), so the app logic stays untouched. The canvas only draws while
// something is changing. Imported names are prefixed so other blocks can import the same data.
import { INSTRUMENTS as FD_SOUNDS, CATEGORIES as FD_CATS } from './data/instruments.js';
import { GENRES as FD_STYLES, GENRE_GROUPS as FD_FAMILIES } from './data/genres.js';
import { DEFAULT_SOUND as FD_DEFAULT_SOUND } from './audio/fxchain.js';
(function finder() {
  const byId = (id) => document.getElementById(id);
  const wrap = byId('finder'), opener = byId('finderOpen');
  if (!wrap || !opener) return;
  const box = wrap.querySelector('.finder-box'), top = wrap.querySelector('.finder-top');
  const input = byId('finderInput'), list = byId('finderList'), say = byId('finderSay');
  const map = wrap.querySelector('.finder-map'), canvas = map.querySelector('canvas');
  const ret = map.querySelector('.finder-ret'), lab = map.querySelector('.finder-lab');
  const app = () => window.humwave;
  const CAT_COL = { drums: '#ff4f8b', bass: '#7c6cff', keys: '#5ef2ff', guitar: '#ffb35c', strings: '#e3a6ff', brass: '#ffd34d', woodwinds: '#4cf0a0', synths: '#00e1ff', vocals: '#ff7ad9', world: '#ff8a3d', percussion: '#b6ff5c', sfx: '#9d7bff' };
  const FAM_COL = ['#ff7a9e', '#ffa66b', '#6bd5ff', '#ff9df0', '#ff6b5e', '#c9b8ff'];
  const svg = (inner) => `<svg viewBox="0 0 24 24">${inner}</svg>`;

  // ----- Everything that can be found -----
  const press = (id) => () => byId(id).click();
  const menu = (act) => () => document.querySelector(`#fileMenu [data-act=${act}]`).click();
  const songOn = () => app().player.mode === 'song';
  const stems = () => app().state.stems.length;
  const ACTIONS = [
    { id: 'play', name: () => (songOn() ? 'Stop the song' : 'Play the song'), sub: 'Space does this too', kw: 'play stop listen start pause', col: '#5ef2ff', at: '#playSong', run: press('playSong'), if: stems, ico: '<path d="M7 5l12 7-12 7z"/>' },
    { id: 'rec', name: 'Record a hum', sub: 'Hum, whistle or sing your idea', kw: 'record hum sing mic microphone voice whistle beatbox', col: '#ff4f8b', at: '#recBtn', run: press('recBtn'), ico: '<circle class="o" cx="12" cy="12" r="10"/><circle cx="12" cy="12" r="4.5" fill="currentColor"/>' },
    { id: 'wand', name: 'Cast the magic wand', sub: 'New ideas for the sound you picked', kw: 'wand ideas magic suggest generate write', col: '#b98cff', at: '#wandBtn', run: press('wandBtn'), ico: '<path d="M4 20l9-9"/><path class="s" d="M16 2l1.6 4.4L22 8l-4.4 1.6L16 14l-1.6-4.4L10 8l4.4-1.6z"/>' },
    { id: 'song', name: 'Make the whole song', sub: 'Drums, bass, chords, melody and effects in your style', kw: 'full whole song instrumental beat arrange generate', col: '#ffb35c', at: '#songBuild', run: press('songBuild'), ico: '<path d="M4 6h16"/><path d="M4 12h12"/><path d="M4 18h8"/>' },
    { id: 'undo', name: 'Undo', sub: 'Ctrl+Z', kw: 'undo back', col: '#8fd3ff', at: '#undoBtn', run: press('undoBtn'), if: () => !byId('undoBtn').disabled, ico: '<path d="M5 9h9a5 5 0 1 1 0 10H9"/><path d="M9 5L5 9l4 4"/>' },
    { id: 'redo', name: 'Redo', sub: 'Ctrl+Shift+Z', kw: 'redo again forward', col: '#8fd3ff', at: '#redoBtn', run: press('redoBtn'), if: () => !byId('redoBtn').disabled, ico: '<path d="M19 9h-9a5 5 0 1 0 0 10h5"/><path d="M15 5l4 4-4 4"/>' },
    { id: 'wav', name: 'Export the song as WAV', sub: 'One finished audio file', kw: 'export download wav audio render bounce', col: '#4cf0a0', at: '#exportWavBtn', run: press('exportWavBtn'), if: stems, ico: '<path d="M4 9v6"/><path d="M8 5v14"/><path d="M12 8v8"/><path d="M16 3v18"/><path d="M20 9v6"/>' },
    { id: 'midi', name: 'Export MIDI', sub: 'Every stem as notes, for FL Studio or any music app', kw: 'export download midi notes', col: '#4cf0a0', at: '#exportMidiBtn', run: press('exportMidiBtn'), if: stems, ico: '<path d="M3 5h18v14H3z"/><path class="n" d="M8 5v8"/><path class="n" d="M12 5v8"/><path class="n" d="M16 5v8"/>' },
    { id: 'stems', name: 'Export every stem', sub: 'Separate audio for each part', kw: 'export stems wav separate tracks zip pack', col: '#4cf0a0', at: '#fileMenuBtn', run: menu('stemwavs'), if: stems, ico: '<path class="u" d="M12 3l8 4-8 4-8-4z"/><path d="M4 12l8 4 8-4"/><path class="d" d="M4 16l8 4 8-4"/>' },
    { id: 'fl', name: 'Send to FL Studio', sub: 'Drag in the notes, or play live', kw: 'fl studio fruity daw send loopmidi', col: '#ff9a3d', at: '#flBtn', run: press('flBtn'), ico: '<path class="p" d="M2 12h5M7 8h3v8H7z"/><path d="M22 12h-4M18 7h-2v10h2z"/>' },
    { id: 'ver', name: 'Open versions', sub: 'Go back to an earlier song or take', kw: 'versions history restore takes backup recordings', col: '#8fd3ff', at: '#versionsBtn', run: press('versionsBtn'), ico: '<circle cx="12" cy="12" r="9"/><path class="h" d="M12 12V6.5"/>' },
    { id: 'save', name: 'Save project file', sub: 'Keep a copy or send it to a friend', kw: 'save project file backup share', col: '#c9d2ff', at: '#fileMenuBtn', run: menu('save'), ico: '<path class="a" d="M12 4v10M8 10l4 4 4-4"/><path d="M4 15v5h16v-5"/>' },
    { id: 'open', name: 'Open project file', sub: 'A song saved on this device', kw: 'open load project file import', col: '#c9d2ff', at: '#fileMenuBtn', run: menu('open'), ico: '<path d="M3 9h18l-2 10H5z"/><path class="l" d="M4 7h6l2 2"/>' },
    { id: 'new', name: 'Start a new project', sub: 'Your current song stays in Versions', kw: 'new project clear empty start', col: '#c9d2ff', at: '#fileMenuBtn', run: menu('new'), ico: '<path d="M5 3h10l4 4v14H5z"/><path class="c" d="M12 10v7M8.5 13.5h7"/>' },
    { id: 'big', name: 'Big visualiser', sub: 'Fill the screen with your music, or shrink it again', kw: 'big view visualiser visualizer visuals fullscreen', col: '#b98cff', at: '#vizStrip', run: press('vizBig'), ico: '<path d="M4 9V4h5"/><path d="M15 4h5v5"/><path d="M20 15v5h-5"/><path d="M9 20H4v-5"/>' },
  ].map((a) => ({ ...a, kind: 'do', key: 'do:' + a.id }));

  const catOf = Object.fromEntries(FD_CATS.map((c) => [c.id, c]));
  const SOUNDS = FD_SOUNDS.map((i) => ({ kind: 'sound', key: 's:' + i.id, id: i.id, inst: i, name: i.name, sub: i.desc || i.kw.slice(0, 3).join(', ') || catOf[i.cat].name, tag: catOf[i.cat].name, kw: `${i.kw.join(' ')} ${catOf[i.cat].name}`, col: CAT_COL[i.cat] || '#5ef2ff', group: i.cat }));
  const ALIAS = { rnb: 'rnb', dnb: 'dnb', lofi: 'lofi hiphop', boombap: 'boombap hiphop', trap: 'hiphop' };
  const STYLES = FD_STYLES.map((g) => ({ kind: 'style', key: 'g:' + g.id, id: g.id, genre: g, name: g.name, sub: `${g.bpm[0]}–${g.bpm[1]} BPM. ${g.desc}`, tag: 'Style', kw: `${g.group} style ${ALIAS[g.id] || ''}`, col: FAM_COL[FD_FAMILIES.indexOf(g.group) % FAM_COL.length], group: g.group }));

  // ----- Matching: names beat keywords, keywords beat descriptions. Results with every word come first,
  // then, if there are few of those, results with some of the words ("warm piano" still finds pianos). -----
  const norm = (s) => s.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
  const words = (s) => norm(s).split(/[^a-z0-9#&]+/).filter(Boolean);
  const SMALL = new Set(['a', 'an', 'and', 'the', 'of', 'with', 'for', 'my', 'some']);
  function near(a, b) { // one wrong, missing, extra or swapped letter
    if (a === b) return true;
    if (Math.abs(a.length - b.length) > 1) return false;
    let i = 0;
    while (i < a.length && a[i] === b[i]) i++;
    return a.slice(i + 1) === b.slice(i + 1) || a.slice(i) === b.slice(i + 1) || a.slice(i + 1) === b.slice(i)
      || (a[i] === b[i + 1] && a[i + 1] === b[i] && a.slice(i + 2) === b.slice(i + 2));
  }
  const nameOf = (it) => (typeof it.name === 'function' ? it.name() : it.name);
  function score(it, toks, whole) { // [words missed, points]
    const name = nameOf(it), nw = words(name), kw = words(it.kw), sw = words(it.sub);
    let miss = 0, s = norm(name) === whole ? 60 : norm(name).startsWith(whole) && !nw.includes(whole) ? 10 : 0;
    for (const t of toks) {
      if (nw.includes(t)) s += 24;
      else if (nw.some((w) => w.startsWith(t))) s += 18;
      else if (kw.includes(t)) s += 12;
      else if (kw.some((w) => w.startsWith(t))) s += 9;
      else if (sw.some((w) => w.startsWith(t))) s += 4;
      else if (t.length > 3 && nw.some((w) => near(t, w))) s += 7;
      else if (t.length > 3 && kw.some((w) => near(t, w))) s += 3;
      else miss++;
    }
    return { it, miss, s };
  }
  const setSelect = (id, v) => { const n = byId(id); if (n.value === v) return; n.value = v; n.dispatchEvent(new Event('change', { bubbles: true })); };
  function tempo(q) {
    const m = q.match(/^(?:tempo |bpm )?(\d{2,3})(?: ?bpm)?$/);
    if (!m || +m[1] < 50 || +m[1] > 220) return null;
    return { kind: 'bpm', key: 'bpm', name: `Set the tempo to ${m[1]} BPM`, sub: `Now ${byId('bpm').value} BPM`, col: '#ffd34d', at: '#bpm', beat: 60 / m[1], run: () => setSelect('bpm', m[1]),
      ico: '<path d="M8 3h8l3 18H5z"/><path class="m" d="M12 19V7"/>' };
  }
  function songKey(q) {
    const m = q.match(/^(?:key )?(?:of )?([a-g])( ?sharp|#| ?flat|b)?(?: (.+))?$/);
    if (!m) return null;
    const acc = (m[2] || '').trim(), scales = [...byId('scale').options];
    const pc = ({ c: 0, d: 2, e: 4, f: 5, g: 7, a: 9, b: 11 }[m[1]] + (acc === '#' || acc === 'sharp' ? 1 : acc ? -1 : 0) + 12) % 12;
    const sc = m[3] ? scales.find((o) => norm(o.textContent).startsWith(m[3])) : byId('scale').selectedOptions[0];
    if (!sc) return null;
    const label = (k, s) => `${byId('key').options[k].textContent} ${s.textContent}`;
    return { kind: 'key', key: 'key', name: `Change the key to ${label(pc, sc)}`, sub: `Now ${label(byId('key').selectedIndex, byId('scale').selectedOptions[0])}. Your notes move with it.`, col: '#ffd34d', at: '#key',
      sure: !!(m[2] || m[3]), run: () => { setSelect('key', String(pc)); setSelect('scale', sc.value); }, ico: '<path d="M8 3v7a4 4 0 0 0 8 0V3"/><path d="M12 14v7"/>' };
  }
  const prompt = (q) => ({ kind: 'build', key: 'build', name: `Build “${q}”`, sub: 'Write new music from these words', col: '#ff7ad9', at: '#promptText',
    run: () => { const t = byId('promptText'); t.value = q; t.dispatchEvent(new Event('input', { bubbles: true })); byId('promptBuild').click(); }, ico: '<path class="t" d="M4 8h11"/><path d="M4 14h7"/><path d="M18 9l1.3 3.7L23 14l-3.7 1.3L18 19l-1.3-3.7L13 14l3.7-1.3z"/>' });

  function search(raw) {
    const q = norm(raw).trim().replace(/\s+/g, ' ');
    const can = ACTIONS.filter((a) => !a.if || a.if());
    if (!q) {
      const next = stems() ? ['play', 'wand', 'rec', 'wav', 'midi', 'undo', 'ver'] : ['song', 'rec', 'wand', 'ver', 'open'];
      return next.map((id) => can.find((a) => a.id === id)).filter(Boolean);
    }
    let toks = words(q);
    if (toks.some((t) => !SMALL.has(t))) toks = toks.filter((t) => !SMALL.has(t) || toks.length === 1);
    const found = toks.length ? [...SOUNDS, ...STYLES, ...can].map((it) => score(it, toks, q)).filter((h) => h.s).sort((a, b) => a.miss - b.miss || b.s - a.s) : [];
    const full = found.filter((h) => !h.miss);
    const hits = (full.length > 3 ? full : found.filter((h) => !h.miss || h.s > 11)).map((h) => h.it);
    const t = tempo(q), k = songKey(q);
    if (t) hits.unshift(t);
    if (k) { if (k.sure) hits.unshift(k); else hits.push(k); }
    const off = ACTIONS.find((a) => !can.includes(a) && words(nameOf(a)).includes(toks[0]));
    hits.note = off ? `“${nameOf(off)}” isn't ready yet: there is nothing to use it on.` : /^\d+( ?bpm)?$/.test(q) && !t ? 'The tempo goes from 50 to 220 BPM.' : '';
    if (q.length > 2 && !t && !(k && k.sure) && !hits.note) hits.push(prompt(raw.trim()));
    return hits;
  }

  // ----- Results list -----
  let hits = [], sel = 0, lastFocus = null, hearing = null, wanted = null, busy = false, hearTimer = 0;
  const open = () => !wrap.hidden;
  const node = (tag, cls, text) => { const n = document.createElement(tag); if (cls) n.className = cls; if (text != null) n.textContent = text; return n; };
  function icon(it) {
    const i = node('span', `finder-ico k-${it.kind === 'do' ? it.id : it.kind}`);
    i.setAttribute('aria-hidden', 'true');
    if (it.kind === 'sound') i.append(node('span', '', catOf[it.group].glyph));
    else if (it.kind === 'style') { // the style's own drum pattern, one dot per sixteenth
      const b = node('span', 'finder-beat'), d = it.genre.drums[0];
      for (let n = 0; n < 16; n++) {
        const e = node('i', [d.k, d.s, d.c].some((l) => l && !'.-'.includes(l[n])) ? 'x' : '');
        e.style.setProperty('--n', n); b.append(e);
      }
      i.append(b);
    } else i.innerHTML = svg(it.ico);
    return i;
  }
  function marked(name, q) {
    const out = node('span', 'finder-name'), at = q ? name.toLowerCase().indexOf(q.toLowerCase()) : -1;
    if (at < 0) out.textContent = name;
    else out.append(name.slice(0, at), node('mark', '', name.slice(at, at + q.length)), name.slice(at + q.length));
    return out;
  }
  function render() {
    const q = input.value.trim();
    hits = search(input.value);
    sel = 0;
    const note = hits.note;
    if (hits.length > 40) hits = [...hits.slice(0, 39), hits[hits.length - 1]];
    const cap = node('div', 'finder-cap', note ? note : q ? (hits.length ? '' : 'Nothing by that name. Try a feeling, like “warm” or “dark”.') : (stems() ? 'What next?' : 'Good places to start'));
    cap.hidden = !cap.textContent;
    list.replaceChildren(cap, ...hits.map((it, n) => {
      const row = node('div', 'finder-row');
      row.id = `finder-${n}`; row.dataset.n = n;
      row.setAttribute('role', 'option');
      row.style.setProperty('--rc', it.col);
      if (it.beat) row.style.setProperty('--beat', `${it.beat}s`);
      const mid = node('span'); mid.style.minWidth = '0';
      mid.append(marked(nameOf(it), it.kind === 'build' ? '' : q), node('span', 'finder-sub', it.sub));
      row.append(icon(it), mid);
      if (it.kind === 'sound') {
        const h = node('button', 'finder-hear'); h.type = 'button'; h.tabIndex = -1;
        const eq = node('span', 'eq'); eq.append(node('i'), node('i'), node('i'));
        h.append(eq, node('span', 'w', 'Hear'));
        h.setAttribute('aria-label', `Hear ${it.name}`);
        row.append(h);
      } else row.append(node('span', 'finder-tag', it.tag || ''));
      return row;
    }));
    list.scrollTop = 0;
    say.textContent = q ? `${hits.length} results` : '';
    mark(); showHearing(); aim();
  }
  function mark(scroll) {
    list.querySelectorAll('.finder-row').forEach((r, n) => { r.setAttribute('aria-selected', String(n === sel)); if (scroll && n === sel) r.scrollIntoView({ block: 'nearest' }); });
    const it = hits[sel];
    if (it) input.setAttribute('aria-activedescendant', `finder-${sel}`); else input.removeAttribute('aria-activedescendant');
    box.style.setProperty('--fc', it ? it.col : 'var(--violet)');
    reticle();
  }

  // ----- Hearing a sound without picking it. Only the newest request plays. -----
  function showHearing() {
    list.querySelectorAll('.finder-hear').forEach((b) => {
      const it = hits[b.parentElement.dataset.n], mine = it.key === wanted;
      b.classList.toggle('wait', mine && busy); b.classList.toggle('on', mine && hearing === it.key);
      b.querySelector('.w').textContent = !mine ? 'Hear' : busy ? 'Loading' : 'Stop';
    });
  }
  function stopHearing() {
    clearInterval(hearTimer);
    const was = hearing;
    hearing = wanted = null;
    if (was && app().player.mode === 'preview') app().player.stop();
    showHearing();
  }
  function demo(i) {
    const { state, wandOptions } = app(), one = i.role === 'sfx' ? null : wandOptions({ inst: i, genre: FD_STYLES.find((g) => g.id === state.genreId) || FD_STYLES[0], project: { ...state.project }, seed: 1, bars: 1 })[0];
    return one && one.phrase.notes.length ? one.phrase.notes : [{ t: 0, d: 2, m: 60, v: .9 }];
  }
  async function hear(it) {
    if (wanted === it.key) { stopHearing(); return; }
    stopHearing();
    wanted = it.key;
    if (busy) { showHearing(); return; }
    busy = true;
    const { player, state } = app();
    while (wanted) {
      const key = wanted, i = SOUNDS.find((s) => s.key === key).inst;
      showHearing();
      try { await player.audition(i, { ...FD_DEFAULT_SOUND, ...i.fx }, demo(i), state.project.bpm); } catch (e) {
        if (wanted === key) { wanted = null; say.textContent = lab.textContent = `Couldn't load ${i.name}. Check your internet connection.`; lab.classList.add('on'); }
        continue;
      }
      if (wanted !== key) { if (player.mode === 'preview') await player.stop(); continue; }
      hearing = key;
      const voice = player.previewVoice;
      hearTimer = setInterval(() => { if (player.mode !== 'preview' || player.previewVoice !== voice) { clearInterval(hearTimer); if (hearing === key) hearing = wanted = null; showHearing(); } }, 200);
      break;
    }
    busy = false;
    showHearing();
  }

  // ----- Choosing: press the real control, then fly there -----
  function apply(it) {
    if (it.kind === 'sound') {
      if (app().state.category !== it.group) document.querySelector(`#categories [data-cat="${it.group}"]`).click();
      const find = () => [...document.querySelectorAll('#instruments .inst')].find((r) => r.querySelector('.t').textContent.trim() === it.name);
      const row = find();
      if (row && !row.classList.contains('active')) row.click();
      return find(); // the list is drawn again after a click
    }
    if (it.kind === 'style') {
      const s = byId('genreSearch');
      if (s.value) { s.value = ''; s.dispatchEvent(new Event('input', { bubbles: true })); }
      const find = () => [...document.querySelectorAll('#genres .genre-chip')].find((c) => c.textContent.trim() === it.name);
      const chip = find();
      if (chip) chip.click();
      return find();
    }
    it.run();
    return document.querySelector(it.at);
  }
  function choose(n) {
    const it = hits[n];
    if (!it) return;
    const s = star.get(it.key), r = canvas.getBoundingClientRect();
    const rowBox = byId(`finder-${n}`).getBoundingClientRect();
    const from = s ? { x: r.left + s.x, y: r.top + s.y } : { x: rowBox.left + 28, y: rowBox.top + rowBox.height / 2 };
    close();
    const to = apply(it);
    if (!to) return;
    const seen = to.getBoundingClientRect(), bar = document.querySelector('.topbar');
    if (!bar.contains(to) && (seen.top < bar.offsetHeight || seen.bottom > innerHeight)) to.scrollIntoView({ block: 'center', behavior: 'instant' });
    streak(from, to, it.col);
  }
  function streak(from, to, col) {
    if (reduce.matches) return;
    const r = to.getBoundingClientRect(), L = fxLayer();
    const x = r.left + r.width / 2, y = r.top + r.height / 2, mx = (from.x + x) / 2, my = Math.min(from.y, y) - 80;
    const dot = node('span', 'finder-streak'), ring = node('span', 'finder-land');
    dot.style.setProperty('--col', col); ring.style.setProperty('--col', col);
    ring.style.cssText += `left:${r.left - 4}px;top:${r.top - 4}px;width:${r.width + 8}px;height:${r.height + 8}px;opacity:0`;
    L.append(dot, ring);
    const path = [];
    for (let k = 0; k <= 10; k++) { const t = k / 10, u = 1 - t; path.push({ transform: `translate(${u * u * from.x + 2 * u * t * mx + t * t * x}px, ${u * u * from.y + 2 * u * t * my + t * t * y}px) scale(${1.5 - t * .8})` }); }
    dot.animate(path, { duration: 460, easing: 'cubic-bezier(.5,0,.7,1)', fill: 'both' }).onfinish = () => dot.remove();
    ring.animate([{ opacity: 1, transform: 'scale(1.35)' }, { opacity: 1, transform: 'none', offset: .45 }, { opacity: 0, transform: 'none' }], { duration: 800, delay: 420, easing: 'ease-out' }).onfinish = () => ring.remove();
    setTimeout(() => { dot.remove(); ring.remove(); }, 2500); // in a background tab the animation may never finish
  }

  // ----- Star map: sounds in an outer ring of families, styles in an inner one -----
  const star = new Map();
  const groups = [];
  [[FD_CATS.map((c) => [c.id, c.name, CAT_COL[c.id]]), SOUNDS, 1], [FD_FAMILIES.map((f, i) => [f, f.split(' and ')[0], FAM_COL[i % 6]]), STYLES, .47]].forEach(([defs, items, ring]) => {
    defs.forEach(([id, name, col], g) => {
      const a = (g / defs.length) * Math.PI * 2 - Math.PI / 2 + (ring < 1 ? .3 : 0);
      const mine = items.filter((it) => it.group === id);
      groups.push({ name, col, a, ring, keys: mine.map((it) => it.key), size: mine.length });
      mine.forEach((it, i) => star.set(it.key, { it, a, ring, i, col, on: 1, want: 1, x: 0, y: 0 }));
    });
  });
  const g2 = canvas.getContext('2d');
  let W = 0, H = 0, raf = 0, born = 0, hover = null;
  function place() {
    W = map.clientWidth; H = map.clientHeight;
    const d = Math.min(2, devicePixelRatio || 1);
    canvas.width = W * d; canvas.height = H * d; g2.setTransform(d, 0, 0, d, 0, 0);
    const gap = Math.max(4.6, Math.min(7.4, Math.min(W, H) / 58)), rx = W / 2 - 46, ry = H / 2 - Math.min(50, H * .19);
    const spot = (o) => ({ x: W / 2 + Math.cos(o.a) * rx * o.ring, y: H / 2 + Math.sin(o.a) * ry * o.ring - Math.min(10, H * .03) });
    star.forEach((s) => { const c = spot(s), r = gap * Math.sqrt(s.i), t = s.i * 2.39996; s.x = c.x + Math.cos(t) * r; s.y = c.y + Math.sin(t) * r; });
    groups.forEach((g) => { const c = spot(g); g.x = c.x; g.y = c.y + gap * Math.sqrt(g.size) + 13; });
  }
  function draw(now) {
    raf = 0;
    if (!open()) return;
    const grow = reduce.matches ? 1 : Math.min(1, (now - born) / 650), out = 1 - (1 - grow) ** 3;
    let moving = grow < 1;
    g2.clearRect(0, 0, W, H);
    const at = (s) => [W / 2 + (s.x - W / 2) * out, H / 2 + (s.y - H / 2) * out];
    const { state } = app(), mine = new Set([`s:${state.instrumentId}`, `g:${state.genreId}`, ...state.stems.map((s) => `s:${s.instrumentId}`)]);
    // The best matches, joined up: your search as a constellation.
    const line = input.value.trim() ? hits.filter((h) => star.has(h.key)).slice(0, 7) : [];
    if (line.length > 1) {
      g2.globalAlpha = .55; g2.strokeStyle = line[0].col; g2.lineWidth = 1.2; g2.beginPath();
      line.forEach((h, n) => { const [x, y] = at(star.get(h.key)); if (n) g2.lineTo(x, y); else g2.moveTo(x, y); });
      g2.stroke();
    }
    star.forEach((s, key) => {
      if (reduce.matches) s.on = s.want; else s.on += (s.want - s.on) * .24;
      if (Math.abs(s.want - s.on) > .01) moving = true; else s.on = s.want;
      const [x, y] = at(s);
      g2.fillStyle = s.col;
      if (s.on > .8) { g2.globalAlpha = .16; g2.beginPath(); g2.arc(x, y, 6.5 * s.on, 0, 7); g2.fill(); }
      g2.globalAlpha = .18 + .82 * s.on; g2.beginPath(); g2.arc(x, y, 1.3 + 1.7 * s.on, 0, 7); g2.fill();
      if (mine.has(key)) { g2.globalAlpha = 1; g2.strokeStyle = '#fff'; g2.lineWidth = 1.6; g2.beginPath(); g2.arc(x, y, 5.5, 0, 7); g2.stroke(); }
    });
    g2.font = `600 ${H < 260 ? 10 : 12}px "Segoe UI", system-ui, sans-serif`; g2.textAlign = 'center';
    groups.forEach((g) => {
      if (H < 260 && g.ring < 1) return; // no room for both rings of names on a phone
      const lit = g.keys.some((k) => star.get(k).want === 1);
      g2.globalAlpha = (lit ? .95 : .35) * out; g2.fillStyle = g.col;
      const [x, y] = at(g); g2.fillText(g.name, Math.max(34, Math.min(W - 34, x)), Math.min(H - 5, y));
    });
    g2.globalAlpha = 1;
    if (moving) raf = requestAnimationFrame(draw);
  }
  const wake = () => { if (!raf) raf = requestAnimationFrame(draw); };
  function aim() {
    const q = input.value.trim(), keys = new Set(hits.map((h) => h.key));
    star.forEach((s, k) => { s.want = !q || keys.has(k) ? 1 : 0; });
    wake();
  }
  function reticle() {
    const it = hover ? hover.it : hits[sel], s = it && star.get(it.key);
    ret.classList.toggle('on', !!s); lab.classList.toggle('on', !!s);
    if (!s) return;
    ret.style.transform = `translate(${s.x}px, ${s.y}px)`;
    lab.textContent = it.name;
    const w = lab.offsetWidth, x = Math.max(6, Math.min(W - w - 6, s.x - w / 2)), y = s.y > 54 ? s.y - 48 : s.y + 20;
    lab.style.transform = `translate(${x}px, ${y}px)`;
  }
  function starAt(e) {
    const r = canvas.getBoundingClientRect(), x = e.clientX - r.left, y = e.clientY - r.top;
    let best = null, d = e.pointerType === 'touch' ? 22 : 13;
    star.forEach((s) => { const m = Math.hypot(s.x - x, s.y - y); if (s.want && m < d) { d = m; best = s; } });
    return best;
  }
  map.addEventListener('pointermove', (e) => { const s = starAt(e); if (s === hover) return; hover = s; map.classList.toggle('hit', !!s); reticle(); });
  map.addEventListener('pointerleave', () => { hover = null; map.classList.remove('hit'); reticle(); });
  // A star is small, so a click brings it to the top of the list; Hear and Enter work from there.
  map.addEventListener('click', (e) => {
    const s = starAt(e);
    if (!s) return;
    hover = null;
    input.value = s.it.name; typed();
    sel = Math.max(0, hits.findIndex((h) => h.key === s.it.key)); mark(true);
  });

  // ----- Opening, closing, keys -----
  function show() {
    if (open() || byId('recBtn').matches('.armed, .recording')) return;
    lastFocus = document.activeElement;
    wrap.hidden = false;
    document.documentElement.classList.add('finder-lock');
    input.value = '';
    born = performance.now(); hover = null;
    place(); render(); input.focus();
  }
  function close() {
    if (!open()) return;
    stopHearing();
    wrap.hidden = true;
    document.documentElement.classList.remove('finder-lock');
    if (lastFocus && lastFocus !== document.body && lastFocus.isConnected) lastFocus.focus({ preventScroll: true });
  }
  function typed() {
    top.classList.remove('typed'); void top.offsetWidth; top.classList.add('typed');
    render();
  }
  opener.addEventListener('click', show);
  byId('finderClose').addEventListener('click', close);
  wrap.addEventListener('pointerdown', (e) => { if (e.target === wrap) close(); });
  wrap.addEventListener('mousedown', (e) => { if (e.target !== input) e.preventDefault(); }); // keep the keyboard in the search box
  input.addEventListener('input', typed);
  list.addEventListener('pointermove', (e) => { const r = e.target.closest('.finder-row'); if (r && +r.dataset.n !== sel) { sel = +r.dataset.n; mark(); } });
  list.addEventListener('click', (e) => {
    const r = e.target.closest('.finder-row');
    if (!r) return;
    if (e.target.closest('.finder-hear')) { sel = +r.dataset.n; mark(); hear(hits[sel]); } else choose(+r.dataset.n);
  });
  wrap.addEventListener('keydown', (e) => {
    e.stopPropagation(); // the page's own shortcuts (Space, Ctrl+Z) wait until the Finder closes
    if (e.isComposing) return;
    if (e.key === 'Escape' || ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k')) { e.preventDefault(); close(); return; }
    if (e.key === 'Tab') { e.preventDefault(); (document.activeElement === input ? byId('finderClose') : input).focus(); return; }
    if (document.activeElement !== input) return;
    if ((e.key === 'ArrowDown' || e.key === 'ArrowUp') && hits.length) {
      e.preventDefault(); hover = null;
      sel = (sel + (e.key === 'ArrowDown' ? 1 : -1) + hits.length) % hits.length; mark(true);
    } else if (e.key === 'Enter') {
      e.preventDefault();
      if (e.shiftKey) { if (hits[sel] && hits[sel].kind === 'sound') hear(hits[sel]); } else choose(sel);
    }
  });
  document.addEventListener('keydown', (e) => {
    const typing = e.target.closest && e.target.closest('input, textarea, select, [contenteditable]');
    const k = (e.ctrlKey || e.metaKey) && !e.shiftKey && !e.altKey && e.key.toLowerCase() === 'k';
    if (!k && (e.key !== '/' || typing || e.ctrlKey || e.metaKey || e.altKey)) return;
    if (document.querySelector('.dialog-back:not([hidden])')) return;
    e.preventDefault(); show();
  });
  window.addEventListener('resize', () => { if (open()) { place(); reticle(); wake(); } }, { passive: true });
  // On a phone the button steps aside while you scroll down, and comes back when you scroll up.
  let lastY = 0;
  window.addEventListener('scroll', () => {
    const y = scrollY;
    if (Math.abs(y - lastY) < 12) return;
    opener.classList.toggle('tucked', innerWidth <= 760 && y > lastY && y > 120);
    lastY = y;
  }, { passive: true });
  opener.addEventListener('focus', () => opener.classList.remove('tucked'));
})();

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
