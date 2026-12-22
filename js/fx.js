// Interface effects: cursor glow, bubble tooltips, click splashes, magnetic big buttons.
// Everything uses event delegation, so it works for elements the app creates later.
// Respects the system "reduce motion" setting.

import { GENRES } from './data/genres.js';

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

// ---------- Style deck (step 2): a groove ring, family rail and sliders that draw their own effect ----------
// main.js renders the style chips, the description and the sliders and re-draws them on every change. This block
// adds to what it renders and only reads the style data, so the logic stays untouched:
//   - the groove ring draws the style's real drum pattern (first bar) with its swing. Pointing at or focusing a
//     style previews it on the ring; while the song plays the ring locks to the song's beat and tempo.
//   - each slider gets a small drawing computed from its value, and glides when a new style changes the sound.
(function styleDeck() {
  const list = document.getElementById('genres');
  const stage = document.getElementById('groove');
  const desc = document.getElementById('genreDesc');
  const sliders = document.getElementById('sliders');
  if (!list || !stage || !desc || !sliders) return;

  const FAMILIES = [
    { group: 'Hip hop', id: 'hip', label: 'Hip hop', icon: '<rect x="2.5" y="7" width="19" height="12" rx="2"/><path d="M7 7V4.5h10V7"/><circle class="m" cx="7.5" cy="13" r="2.8"/><circle class="m" cx="16.5" cy="13" r="2.8"/>' },
    { group: 'R&B and soul', id: 'rnb', label: 'Soul', icon: '<g class="m"><circle cx="12" cy="12" r="9.5"/><circle cx="12" cy="12" r="3"/><path d="M12 5.5A6.5 6.5 0 0 1 18.5 12M12 18.5A6.5 6.5 0 0 1 5.5 12"/></g>' },
    { group: 'Electronic', id: 'ele', label: 'Electronic', icon: '<path class="m" d="M2 17l6-10v10l6-10v10l6-10v10h2"/>' },
    { group: 'Pop', id: 'pop', label: 'Pop & world', icon: '<path class="m" d="M12 2.5l2.9 6.3 6.8.8-5 4.7 1.3 6.8-6-3.4-6 3.4 1.3-6.8-5-4.7 6.8-.8z"/>' },
    { group: 'Rock and band', id: 'rock', label: 'Rock', icon: '<path class="m" d="M13.5 2L5 13.5h6L9.5 22 19 9.5h-6.5z"/>' },
    { group: 'Jazz and cinematic', id: 'jazz', label: 'Jazz & film', icon: '<path d="M3 10.5h18V20H3z"/><path class="m" d="M3 10.5L2.3 7 19.5 3.5l.7 3.5zM8 9.4L7 6M13.5 8.3l-1-3.4"/>' },
  ];
  const famOf = (group) => FAMILIES.find((f) => f.group === group) || FAMILIES[0];
  const SCALE = { majorPent: 'Major pent.', minorPent: 'Minor pent.', harmonicMinor: 'Harmonic minor' };
  const scaleName = (s) => SCALE[s] || s.charAt(0).toUpperCase() + s.slice(1);
  const byName = new Map(GENRES.map((g) => [g.name, g]));
  // outer ring: hats, ride, shaker, tambourine; middle: snare, clap, rim, toms, congas, cowbell; inner: kick
  const LANES = { k: 'k', s: 's', c: 's', r: 's', t: 's', T: 's', g: 's', G: 's', b: 's', h: 'h', o: 'h', i: 'h', m: 'h', n: 'h' };

  let shown = null, chosen = null, leave = 0, dwell = 0, inView = true;
  const rec = document.getElementById('recBtn');
  const awake = () => inView && !document.hidden && !(rec && (rec.classList.contains('recording') || rec.classList.contains('armed')));

  // Where the song is right now, so the ring can turn with it (null when nothing with a beat is playing).
  function songClock() {
    try {
      const p = window.humwave.player;
      const pos = p.positionBeats();
      const bpm = p.transport().bpm.value; // not Tone.Transport: the app plays in its own audio context
      return pos == null || !bpm ? null : { pos, bpm };
    } catch (e) { return null; }
  }

  function ringHtml(g) {
    const bar = (g.drums && g.drums[0]) || {};
    const best = new Map(); // one mark per lane and step: the strongest hit wins
    Object.entries(bar).forEach(([lane, steps]) => {
      const L = LANES[lane];
      if (!L || typeof steps !== 'string') return;
      [...steps].forEach((ch, i) => {
        if (ch === '.') return;
        const key = `${L}${i}`;
        if (!best.has(key) || best.get(key).ch === '-') best.set(key, { L, i, ch });
      });
    });
    let html = [0, 90, 180, 270].map((a) => `<i class="gv-tick" style="--a:${a}deg"></i>`).join('') + '<i class="gv-needle"></i>';
    best.forEach(({ L, i, ch }) => {
      // Same rule as swingBeat() in song.js: every second 16th lands late by (swing - 0.5) * 2 steps.
      const f = (i + (i % 2 ? ((g.swing || 0.5) - 0.5) * 2 : 0)) / 16;
      html += `<i class="gv-hit ${L}${/[23]/.test(ch) ? ' roll' : ''}" style="--a:${(f * 360).toFixed(1)}deg;--f:${f.toFixed(4)}${ch === '-' ? ';--z:.6' : ''}"></i>`;
    });
    return html;
  }

  function draw(g) {
    const clock = songClock();
    const mid = Math.round((g.bpm[0] + g.bpm[1]) / 2);
    const bpm = clock ? clock.bpm : mid;
    const sec = 240 / bpm;
    const ring = stage.querySelector('.gv-ring');
    ring.style.setProperty('--bar', `${sec.toFixed(4)}s`);
    ring.style.setProperty('--t0', `${clock ? (-((clock.pos % 4) * 60) / bpm).toFixed(3) : 0}s`);
    ring.innerHTML = `${ringHtml(g)}<span class="gv-core"><b>${Math.round(bpm)}</b><small>BPM</small></span>`;
  }

  function show(g, land) {
    shown = g;
    const fam = famOf(g.group);
    stage.style.setProperty('--fam', getComputedStyle(rail.querySelector(`[data-fam="${fam.id}"]`)).getPropertyValue('--accent').trim());
    stage.classList.toggle('peek', g !== chosen);
    stage.querySelector('.gv-fam').textContent = g.group;
    stage.querySelector('.gv-flag').textContent = g === chosen ? 'Your style' : 'Click to pick';
    stage.querySelector('.gv-name').textContent = g.name;
    desc.textContent = g.desc;
    const swing = g.swing > 0.51 && `Swing ${Math.round(g.swing * 100)}%`;
    stage.querySelector('.gv-facts').textContent = [`${g.bpm[0]}–${g.bpm[1]} BPM`, swing, g.half && 'Half-time', scaleName(g.scale)].filter(Boolean).join(' · ');
    draw(g);
    if (land && !reduce.matches) { stage.classList.remove('land'); void stage.offsetWidth; stage.classList.add('land'); }
  }
  stage.addEventListener('animationend', (e) => { if (e.animationName === 'gv-land') stage.classList.remove('land'); });

  // ----- Family rail: jumps to a family in the list; the family of your style stays lit -----
  const rail = document.createElement('div');
  rail.className = 'fam-rail';
  rail.setAttribute('role', 'group');
  rail.setAttribute('aria-label', 'Style families');
  FAMILIES.forEach((f) => {
    const b = document.createElement('button');
    b.type = 'button'; b.className = 'fam'; b.dataset.fam = f.id;
    b.innerHTML = `<svg viewBox="0 0 24 24" aria-hidden="true">${f.icon}</svg>`;
    b.append(f.label);
    b.onclick = () => {
      const g = list.querySelector(`.genre-group[data-fam="${f.id}"]`);
      if (!g) return;
      list.scrollTo({ top: g.offsetTop, behavior: reduce.matches ? 'auto' : 'smooth' });
      if (reduce.matches) return;
      g.classList.remove('hail'); void g.offsetWidth; g.classList.add('hail'); // its styles answer with the family's own move
      setTimeout(() => g.classList.remove('hail'), 1500);
    };
    rail.append(b);
  });
  list.before(rail);
  function lightRail() {
    const now = chosen && famOf(chosen.group).id;
    rail.querySelectorAll('.fam').forEach((b) => {
      b.classList.toggle('on', b.dataset.fam === now);
      b.disabled = !list.querySelector(`.genre-group[data-fam="${b.dataset.fam}"]`); // nothing left in it after a search
    });
  }

  // ----- Chips -----
  function dressChips() {
    list.querySelectorAll('.genre-group').forEach((n) => { n.dataset.fam = famOf(n.querySelector('.g').textContent).id; });
    list.querySelectorAll('.genre-chip').forEach((c) => { c.removeAttribute('title'); c.setAttribute('aria-pressed', c.classList.contains('active')); });
    const active = list.querySelector('.genre-chip.active');
    const g = active ? byName.get(active.textContent) : chosen; // the chosen style can be hidden by a search
    const first = !chosen;
    const changed = g && g !== chosen;
    if (g) chosen = g;
    clearTimeout(leave); clearTimeout(dwell);
    if (chosen) show(chosen, changed && !first);
    if (active && changed) { // bring the chosen style into view inside the list (never scrolls the page)
      const a = active.getBoundingClientRect(), l = list.getBoundingClientRect();
      if (a.top < l.top || a.bottom > l.bottom) list.scrollTop += a.top - l.top - 44;
    }
    lightRail();
  }
  const peek = (e) => {
    const c = e.target.closest && e.target.closest('.genre-chip');
    const g = c && byName.get(c.textContent);
    if (!g) return;
    clearTimeout(leave); clearTimeout(dwell);
    if (g !== shown) dwell = setTimeout(() => show(g), 90);
  };
  const back = () => { clearTimeout(dwell); clearTimeout(leave); leave = setTimeout(() => { if (chosen && shown !== chosen) show(chosen); }, 220); };
  list.addEventListener('pointerover', (e) => { if (e.pointerType !== 'touch') peek(e); });
  list.addEventListener('pointerleave', back);
  list.addEventListener('focusin', (e) => { if (e.target.matches(':focus-visible')) peek(e); });
  list.addEventListener('focusout', back);
  new MutationObserver(dressChips).observe(list, { childList: true });

  // ----- Sleep off screen and while recording; lock to the song when it starts -----
  function wake() {
    const on = awake();
    const was = !stage.classList.contains('asleep');
    stage.classList.toggle('asleep', !on);
    if (on && !was && shown) draw(shown);
  }
  if (window.IntersectionObserver) new IntersectionObserver((en) => { inView = en[en.length - 1].isIntersecting; wake(); }).observe(stage);
  document.addEventListener('visibilitychange', wake);
  if (rec) new MutationObserver(wake).observe(rec, { attributes: true, attributeFilter: ['class'] });
  let lock = 0;
  new MutationObserver(() => {
    clearInterval(lock);
    const sync = () => { if (shown && awake()) draw(shown); };
    setTimeout(sync, 150); // the transport starts 50 ms after the button
    if (root.classList.contains('is-playing')) lock = setInterval(sync, 8000); // stay on the beat after a tempo change
  }).observe(root, { attributes: true, attributeFilter: ['class'] });

  // ----- Sliders: a drawing per effect in a 52 x 36 box, from a value 0..1 -----
  const wave = (fn, x0 = 5, x1 = 47, n = 42) => Array.from({ length: n + 1 }, (_, i) => {
    const t = i / n;
    return `${i ? 'L' : 'M'}${(x0 + (x1 - x0) * t).toFixed(1)} ${fn(t).toFixed(1)}`;
  }).join('');
  const clip = (v, m) => Math.max(-m, Math.min(m, v));
  const sine = (t, cycles = 2, ph = 0) => Math.sin(t * Math.PI * 2 * cycles + ph);
  const BAR = [0.35, 0.8, 0.25, 0.6, 0.95, 0.4, 0.7];
  const LOOSE = [0.6, -0.9, 0.4, 1, -0.7];
  const DRAW = {
    Grit: (v) => wave((t) => 18 - clip(sine(t) * (7 + v * 45), 7 + v * 4)),                            // a sine driven into clipping
    Space: (v) => 'M9 18h.01' + [1, 2, 3, 4].map((i) => { const r = i * (2.5 + v * 7); return `M${(9 + r * 0.8).toFixed(1)} ${(18 - r * 0.6).toFixed(1)}A${r.toFixed(1)} ${r.toFixed(1)} 0 0 1 ${(9 + r * 0.8).toFixed(1)} ${(18 + r * 0.6).toFixed(1)}`; }).join(''), // sound travelling out into a room
    Energy: (v) => BAR.map((b, i) => `M${8 + i * 6} 31V${(31 - (b * (1 - v) + v) * (10 + v * 15)).toFixed(1)}`).join(''), // peaks squeezed up to one loud level
    Tone: (v) => wave((t) => 11 + 20 / (1 + Math.exp(-(t - 0.18 - v * 0.75) * 16))),                    // a low-pass filter opening
    Wah: (v) => wave((t) => 29 - 21 * Math.exp(-(((t - 0.15 - v * 0.7) / 0.13) ** 2))),                 // a resonant peak that moves
    Chorus: (v) => [-1, 0, 1].map((k) => wave((t) => 18 - 8 * sine(t, 1.5, k * v * 1.1) + k * v * 3)).join(''), // copies drifting apart
    Phaser: (v) => wave((t) => 11 + (4 + v * 18) * v ** 0.5 * [0.2, 0.5, 0.8].reduce((s, c) => s + Math.exp(-(((t - c) / 0.055) ** 2)), 0)), // notches
    Echo: (v) => [0, 1, 2, 3, 4].map((i) => { const h = 12 * (i ? (v * 0.9) ** i : 1); return h < 0.6 ? '' : `M${8 + i * 9} ${(18 - h).toFixed(1)}v${(h * 2).toFixed(1)}`; }).join(''), // repeats fading away
    'Lo-fi': (v) => { const q = 0.6 + v * 6; return wave((t) => { const s = Math.floor(t * (42 - v * 32)) / (42 - v * 32); return 18 - Math.round((sine(v > 0.02 ? s : t, 1.5) * 10) / q) * q; }, 5, 47, 84); }, // a wave crushed into steps
    'Human feel': (v) => LOOSE.map((o, i) => `M${8 + i * 9} 8v20M${(8 + i * 9 + o * v * 5).toFixed(1)} ${(18 + LOOSE[4 - i] * v * 7).toFixed(1)}h.01`).join(''), // hits sliding off the grid
  };
  const last = new Map();
  let glide = 0;
  function dressSliders() {
    cancelAnimationFrame(glide);
    const moving = [];
    sliders.querySelectorAll('.slider').forEach((s) => {
      const name = s.querySelector('span').textContent;
      const input = s.querySelector('input');
      if (!DRAW[name] || s.dataset.fx) return;
      s.dataset.fx = name;
      s.insertAdjacentHTML('afterbegin', '<svg class="sg" viewBox="0 0 52 36" aria-hidden="true"><path/></svg>');
      const path = s.querySelector('.sg path');
      const val = () => Number(input.value) / 100;
      const paint = (v) => { path.setAttribute('d', DRAW[name](v)); last.set(name, v); };
      const fill = () => s.style.setProperty('--v', val());
      const from = last.has(name) ? last.get(name) : val();
      fill();
      paint(from);
      const job = { from, to: val(), paint, live: true };
      input.addEventListener('input', () => { job.live = false; fill(); paint(val()); });
      if (Math.abs(job.to - from) > 0.005) moving.push(job);
    });
    if (!moving.length) return;
    if (reduce.matches) { moving.forEach((j) => j.paint(j.to)); return; }
    const t0 = performance.now();
    const step = (now) => {
      const p = Math.max(0, Math.min(1, (now - t0) / 520));
      const e = 1 - (1 - p) ** 3;
      moving.forEach((j) => { if (j.live) j.paint(j.from + (j.to - j.from) * e); });
      if (p < 1) glide = requestAnimationFrame(step);
    };
    glide = requestAnimationFrame(step);
  }
  new MutationObserver(dressSliders).observe(sliders, { childList: true });

  if (list.children.length) dressChips();
  dressSliders();
})();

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
