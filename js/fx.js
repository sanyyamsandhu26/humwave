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

// ---------- Song deck (head of step 4): the song's length, its band, and the way out ----------
// Reads the app's state after main.js draws the stems, and acts only by pressing the app's own controls:
// the section-length select, a category tile and instrument row, the wand and the two export buttons.
// Export progress is read from #toast ("Rendering your song", "... downloaded", "Rendering failed").
import { INSTRUMENTS as deckInstruments, instrumentById as deckInstrument } from './data/instruments.js';
import { genreById as deckGenre } from './data/genres.js';
(function songDeck() {
  const deck = document.getElementById('songDeck');
  const size = document.getElementById('sectionBars');
  const stemsBox = document.getElementById('stems');
  const toastBox = document.getElementById('toast');
  const playBtn = document.getElementById('playSong');
  if (!deck || !size || !stemsBox) return;
  const $ = (s) => deck.querySelector(s);
  const app = () => window.humwave;
  const PARTS = [
    { role: 'drums', name: 'Drums', noun: 'drums', key: 'drums', svg: '<path class="d-l" d="M4 5l10 9"/><path class="d-r" d="M32 5l-10 9"/><ellipse class="d-skin" cx="18" cy="18" rx="12" ry="4"/><path d="M6 18v8c0 2.2 5.4 4 12 4s12-1.8 12-4v-8M12 22v7.5M24 22v7.5"/>' },
    { role: 'bass', name: 'Bass', noun: 'a bass', key: 'bass', svg: '<path d="M4 6v24M32 6v24"/><path class="b-1" stroke-width="3" d="M4 13c7-4 21 4 28 0"/><path class="b-2" stroke-width="2" d="M4 23c7 3 21-3 28 0"/>' },
    { role: 'chords', name: 'Chords', noun: 'chords', key: 'chords', svg: '<rect class="c-k c-k1" x="4" y="8" width="8" height="20" rx="2"/><rect class="c-k c-k2" x="14" y="8" width="8" height="20" rx="2"/><rect class="c-k c-k3" x="24" y="8" width="8" height="20" rx="2"/>' },
    { role: 'melody', name: 'Melody', noun: 'a melody', key: 'lead', svg: '<path stroke-width="1.3" opacity=".55" d="M4 31h7M12 25h6M19 20h6M26 14h6"/><g class="m-n"><ellipse cx="8" cy="26" rx="3.6" ry="2.8" fill="currentColor"/><path d="M11.5 26V13"/></g>' },
    { role: 'sfx', name: 'Effects', noun: 'an effect', key: null, svg: '<path class="f-ramp" pathLength="1" d="M4 30c11 0 17-6 20-16"/><path class="f-ray" d="M26 3v5M26 13v3M19.5 9.5h4M28.5 9.5h4M21.5 5l2 2M30.5 5l-2 2"/>' },
  ];
  const band = $('.sd-band');
  PARTS.forEach((p) => {
    const b = document.createElement('button');
    b.type = 'button';
    b.className = 'sd-part';
    b.dataset.role = p.role;
    b.innerHTML = `<span class="sd-fill" aria-hidden="true"></span><svg viewBox="0 0 36 36" aria-hidden="true">${p.svg}</svg><b>${p.name}</b><small></small>`;
    b.onclick = () => (p.rows.length ? show(p) : add(p));
    band.appendChild(b);
    Object.assign(p, { el: b, rows: [], was: null, turn: 0 });
  });
  const clock = (sec) => `${Math.floor(sec / 60)}:${String(Math.floor(sec % 60)).padStart(2, '0')}`;
  const plural = (n, w) => `${n} ${w}${n === 1 ? '' : 's'}`;
  const once = (node, cls, ms) => { node.classList.remove(cls); void node.offsetWidth; node.classList.add(cls); setTimeout(() => node.classList.remove(cls), ms); };
  const scroll = (node, block) => node.scrollIntoView({ behavior: reduce.matches ? 'auto' : 'smooth', block });

  // The style's own instrument for a part, or the closest one that really plays that part.
  function pick(p) {
    if (p.role === 'sfx') return deckInstruments.find((i) => i.role === 'sfx');
    const usual = deckGenre(app().state.genreId).defaults;
    const own = [usual[p.key], ...Object.values(usual)].map(deckInstrument).filter(Boolean);
    return own.find((i) => i.role === p.role) || deckInstruments.find((i) => i.role === p.role && i.cat === (own[0] || {}).cat) || deckInstruments.find((i) => i.role === p.role);
  }

  // Missing part: pick its instrument in step 1, cast the wand, and bring the ideas on screen.
  function add(p) {
    if (!app() || app().rt.rec !== 'idle') return;
    const i = pick(p);
    const tile = document.querySelector(`#categories [data-cat="${i.cat}"]`);
    if (!tile) return;
    if (app().state.instrumentId !== i.id) {
      tile.click();
      const row = [...document.querySelectorAll('#instruments .inst')].find((r) => r.querySelector('.t')?.textContent === i.name);
      if (row && app().state.instrumentId !== i.id) row.click();
    }
    document.getElementById('wandBtn').click();
    say(`Ideas for ${p.noun} on ${i.name}: preview them above, then press "Keep as stem".`);
    setTimeout(() => scroll(document.getElementById('options'), 'center'), 260);
  }
  // Part already in the song: point at its row (the next one each time, if there are several).
  function show(p) {
    const row = stemsBox.querySelectorAll(':scope > .stem')[p.rows[p.turn++ % p.rows.length]];
    if (!row) return;
    scroll(row, 'center');
    once(row, 'sd-found', 1400);
  }
  const line = $('.sd-say');
  function say(text) { if (line.textContent !== text) line.textContent = text; }

  let total = 0, first = true;
  function refresh() {
    const s = app() && app().state;
    if (!s) return;
    const { sections, sectionBars, bpm } = s.project;
    const solo = s.stems.some((st) => st.solo), heard = ({ st }) => (solo ? st.solo : !st.muted); // same rule as song.js
    const bars = sections.length * sectionBars;
    total = (bars * 4 * 60) / bpm;
    if (!timer) $('.sd-clock b').textContent = clock(total);
    $('.sd-clock span').textContent = `${plural(bars, 'bar')} at ${bpm} BPM`;
    deck.querySelectorAll('.sd-size').forEach((l) => {
      const r = l.querySelector('input'), n = Number(r.value);
      r.checked = n === sectionBars;
      l.dataset.tip = `Every section lasts ${n} bars: a ${clock((sections.length * n * 240) / bpm)} song`;
    });
    PARTS.forEach((p) => {
      const mine = s.stems.map((st, k) => ({ st, k })).filter(({ st }) => (st.role || deckInstrument(st.instrumentId)?.role) === p.role);
      p.rows = mine.map((m) => m.k);
      const on = mine.length > 0, muted = on && !mine.some(heard);
      p.el.classList.toggle('in', on);
      p.el.classList.toggle('muted', muted);
      const plays = sections.map((_, k) => mine.some((m) => heard(m) && m.st.sections[k]));
      const note = p.el.querySelector('small');
      if (muted) note.textContent = solo ? 'solo off' : 'muted';
      else if (on) note.innerHTML = `<span class="sd-dots">${plays.map((v) => `<i class="${v ? 'on' : ''}"></i>`).join('')}</span>`;
      else note.textContent = '+ add';
      const where = sections.filter((_, k) => plays[k]).join(', ');
      const tip = !on ? `Get ideas for ${p.noun} (${pick(p).name})` : muted ? `${p.name}: silent, because ${solo ? 'another stem is soloed' : 'it is muted'}. Tap to find it` : `${p.name}: ${where ? `plays in ${where}` : 'switched off in every section'}. Tap to find it`;
      p.el.dataset.tip = tip;
      p.el.setAttribute('aria-label', tip);
      if (on && p.was === false && !first && !reduce.matches) once(p.el, 'arrive', 1500);
      p.was = on;
    });
    const missing = PARTS.filter((p) => !p.rows.length && p.role !== 'sfx');
    PARTS.forEach((p) => p.el.classList.toggle('next', p === missing[0]));
    deck.classList.toggle('is-empty', !s.stems.length);
    say(!s.stems.length ? 'Tap a part and the wand writes ideas for it in your style.'
      : missing.length ? `Still missing: ${missing.map((p) => p.name.toLowerCase()).join(', ')}. Tap one to get ideas for it.`
        : PARTS[4].rows.length ? 'The whole band is in. Your song is ready to export.' : 'The main parts are all in. Add an effect, or export your song.');
    first = false;
  }

  // The app's own select stays the source of truth; the three sizes just set it.
  deck.addEventListener('change', (e) => {
    if (e.target.name !== 'sdBars') return;
    size.value = e.target.value;
    size.dispatchEvent(new Event('change'));
    if (!reduce.matches) once(e.target.closest('.sd-size'), 'just', 900);
  });

  // While the song plays: the clock runs and the section being heard stands up in every lit part.
  let timer = 0, lastSec = -1;
  function beat() {
    const h = app();
    if (!h || h.player.mode !== 'song') return stop();
    const p = h.state.project, beats = p.sections.length * p.sectionBars * 4;
    const at = (Math.max(0, h.player.positionBeats() || 0) % beats) / beats;
    const text = clock(at * total);
    if ($('.sd-clock b').textContent !== text) $('.sd-clock b').textContent = text;
    $('.sd-run i').style.transform = `scaleX(${at.toFixed(4)})`;
    const sec = Math.floor(at * p.sections.length);
    if (sec === lastSec && deck.querySelector('.sd-dots .now')) return;
    lastSec = sec;
    deck.querySelectorAll('.sd-dots').forEach((d) => [...d.children].forEach((i, k) => i.classList.toggle('now', k === sec && i.classList.contains('on'))));
  }
  function stop() {
    clearInterval(timer);
    timer = 0; lastSec = -1;
    deck.classList.remove('is-running');
    $('.sd-run i').style.transform = '';
    $('.sd-clock b').textContent = clock(total);
    deck.querySelectorAll('.sd-dots .now').forEach((i) => i.classList.remove('now'));
  }
  new MutationObserver(() => {
    const on = playBtn.classList.contains('playing');
    if (on && !timer) { deck.classList.add('is-running'); timer = setInterval(beat, 200); } else if (!on && timer) stop();
  }).observe(playBtn, { attributes: true, attributeFilter: ['class'] });

  // Exports: working, ready, failed.
  const OUT = { midi: document.getElementById('exportMidiBtn'), wav: document.getElementById('exportWavBtn') };
  function mark(btn, cls, text, ms) {
    const note = btn.querySelector('small');
    btn.dataset.rest = btn.dataset.rest || note.textContent;
    clearTimeout(btn.sdTimer);
    btn.classList.remove('is-working', 'is-ready', 'is-failed');
    if (cls) btn.classList.add(cls);
    note.textContent = text || btn.dataset.rest;
    if (ms) btn.sdTimer = setTimeout(() => mark(btn), ms);
  }
  new MutationObserver(() => {
    const m = toastBox.textContent;
    if (/^Rendering your song/.test(m)) mark(OUT.wav, 'is-working', 'rendering…');
    else if (/^Song WAV downloaded/.test(m)) mark(OUT.wav, 'is-ready', 'downloaded', 3500);
    else if (/^Rendering failed/.test(m) && OUT.wav.classList.contains('is-working')) mark(OUT.wav, 'is-failed', 'try again', 6000);
    else if (/^MIDI downloaded/.test(m)) mark(OUT.midi, 'is-ready', 'downloaded', 3500);
  }).observe(toastBox, { childList: true, characterData: true, subtree: true });

  // main.js re-draws the stems after every song change; tempo and style only change their own controls.
  let queued = false;
  const later = () => { if (queued) return; queued = true; setTimeout(() => { queued = false; refresh(); }, 0); };
  new MutationObserver(later).observe(stemsBox, { childList: true });
  new MutationObserver(later).observe(document.getElementById('genreDesc'), { childList: true, characterData: true, subtree: true });
  document.getElementById('bpm').addEventListener('change', later);
  later();
})();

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
