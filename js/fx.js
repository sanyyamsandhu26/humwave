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
// ---------- Thumb deck: on phones, sound, play, record, ideas and stems stay under your thumb ----------
// Presses the page's own buttons and reads only what the page shows: the class of #playSong, #recBtn and #wandBtn,
// the record label, the level meter and the lists. One loop, asleep unless a song plays or a take runs (30 fps
// while recording, 8 otherwise). It also tucks the top bar up to the step path once you scroll down.
(function thumbDeck() {
  const $ = (id) => document.getElementById(id);
  const html = document.documentElement;
  const deck = $('deck'), play = $('playSong'), rec = $('recBtn'), label = $('recLabel'), wand = $('wandBtn');
  const bar = document.querySelector('.topbar'), steps = $('steps');
  if (!deck || !play || !rec || !label || !wand) return;
  const q = (s) => deck.querySelector(s);
  const phone = window.matchMedia('(max-width: 760px)');
  const tile = { sound: q('.dk-sound'), play: q('.dk-play'), wand: q('.dk-wand'), stems: q('.dk-stems') };
  const num = q('.dk-num'), run = q('.dk-run'), line = q('.dk-line'), orb = q('.dk-rec'), meter = $('meterFill');
  const app = () => window.humwave;
  const glide = () => (reduce.matches ? 'auto' : 'smooth');
  const say = (b, text) => { if (b.getAttribute('aria-label') !== text) b.setAttribute('aria-label', text); };
  // Restarts a one-shot motion class on a tile.
  const once = (el, cls, ms) => {
    if (reduce.matches) return;
    el.classList.remove(cls); void el.offsetWidth; el.classList.add(cls);
    setTimeout(() => el.classList.remove(cls), ms);
  };

  // Eleven bars each side of the orb; a level starts at the orb and runs outwards.
  const BARS = 11, trail = new Array(BARS).fill(0);
  const sides = [...deck.querySelectorAll('.dk-voice')].map((v) => trail.map(() => v.appendChild(document.createElement('i'))));
  const drawBars = (f) => sides.forEach((side) => side.forEach((b, k) => { b.style.transform = `scaleY(${Math.max(0.09, Math.min(1, f(k))).toFixed(2)})`; }));

  let mode = 'idle', running = false, last = 0;
  function frame(t) {
    const recording = mode === 'recording', playing = deck.classList.contains('playing');
    if (!phone.matches || (!recording && !playing)) { running = false; return; }
    requestAnimationFrame(frame);
    if (t - last < (recording ? 32 : 120)) return;
    last = t;
    if (recording) {
      trail.unshift(Math.min(1, (parseFloat(meter && meter.style.width) || 0) / 100));
      trail.pop();
      drawBars((k) => trail[k] * (1 - k * 0.045));
    } else {
      const p = app() && app().player, at = p && p.positionBeats();
      run.style.transform = `scaleX(${at == null || !p.loopBeats ? 0 : ((at % p.loopBeats) / p.loopBeats).toFixed(4)})`;
    }
  }
  const wake = () => { if (!running && phone.matches) { running = true; requestAnimationFrame(frame); } };

  function syncPlay() {
    const on = play.classList.contains('playing'), busy = play.classList.contains('loading') && !on;
    deck.classList.toggle('playing', on);
    deck.classList.toggle('loading', busy);
    tile.play.querySelector('.dk-lbl').textContent = busy ? 'Loading' : on ? 'Stop' : 'Play';
    say(tile.play, busy ? 'Loading the sounds' : on ? 'Stop the song' : 'Play the song');
    if (on) { drawSections(); wake(); }
  }

  // The deck's top edge is the song: one tick where each section starts.
  let ticks = -1;
  function drawSections() {
    const n = ((app() && app().state.project.sections) || []).length;
    if (n === ticks) return;
    ticks = n;
    line.replaceChildren(...Array.from({ length: Math.max(0, n - 1) }, (_, k) => {
      const i = document.createElement('i');
      i.style.left = `${((k + 1) / n) * 100}%`;
      return i;
    }));
  }

  function syncRec() {
    const text = label.textContent.trim();
    const was = mode;
    mode = rec.classList.contains('armed') ? 'countin' : rec.classList.contains('recording') ? 'recording' : text === 'Record' ? 'idle' : 'thinking';
    const count = /^\d+$/.test(text);
    ['countin', 'recording', 'thinking'].forEach((m) => deck.classList.toggle(m, m === mode));
    deck.classList.toggle('take', mode !== 'idle');
    const shown = mode === 'thinking' ? '…' : mode === 'idle' ? '' : text;
    if (num.textContent !== shown) {
      num.textContent = shown;
      num.classList.toggle('word', !count && mode !== 'thinking');
      if (count) once(num, 'beat', 320);
    }
    // Count-in: the bars light up a quarter at a time, from the orb out.
    if (mode === 'countin') drawBars((k) => (k < (5 - Number(text)) * (BARS / 4) ? 0.45 : 0.09));
    if (mode === 'recording' && was !== mode) { trail.fill(0); drawBars(() => 0); wake(); }
    say(orb, mode === 'idle' ? 'Record' : mode === 'thinking' ? 'Listening to your recording' : mode === 'countin' ? 'Get ready' : count ? 'Recording' : 'Stop recording');
    syncNext();
  }

  let sound = '';
  function syncSound() {
    const cat = document.querySelector('#categories .cat.active');
    const t = document.querySelector('#instruments .inst.active .t');
    if (!cat || !t) return;
    const name = t.textContent.trim();
    if (name === sound) return;
    const first = !sound;
    sound = name;
    const g = cat.querySelector('.glyph');
    tile.sound.querySelector('.dk-ico').textContent = (g && g.textContent.trim()) || '♪';
    tile.sound.querySelector('.dk-lbl').textContent = name;
    tile.sound.style.setProperty('--c', getComputedStyle(cat).getPropertyValue('--accent').trim() || PALETTE[0]);
    say(tile.sound, `Sound: ${name}. Change it`);
    if (!first) once(tile.sound, 'flip', 650);
  }

  let stems = -1;
  function syncStems() {
    const n = document.querySelectorAll('#stems .stem').length;
    if (n !== stems) {
      if (stems >= 0 && n > stems) once(tile.stems, 'drop', 750);
      stems = n;
      tile.stems.classList.toggle('has', n > 0);
      tile.stems.querySelector('.dk-lbl').textContent = n === 1 ? '1 stem' : n ? `${n} stems` : 'Stems';
      say(tile.stems, n === 1 ? 'Go to your 1 stem' : n ? `Go to your ${n} stems` : 'Go to your stems');
    }
    syncNext();
  }
  // The orb calls softly only while there is nothing yet: no stems, no ideas.
  function syncNext() { deck.classList.toggle('calls', mode === 'idle' && !stems && !document.querySelector('#options .opt')); }

  // Out of the way while you type (the keyboard needs the room) or a window is open.
  const TYPING = 'textarea, [contenteditable], input:not([type=checkbox]):not([type=range]):not([type=file])';
  function syncAway() {
    const a = document.activeElement;
    const open = [...document.querySelectorAll('.dialog-back')].some((d) => !d.hidden);
    deck.classList.toggle('away', open || !!(a && a.matches && a.matches(TYPING)));
  }

  function measure() {
    if (!bar || !steps) return;
    const tuck = phone.matches ? Math.max(0, steps.offsetTop - 5) : 0;
    html.style.setProperty('--tuck', `${tuck}px`);
    html.style.setProperty('--bar', `${bar.offsetHeight - tuck}px`);
  }

  // Scrolls there first, then calls back, so what happens next is on screen.
  function goTo(el, then) {
    const r = el.getBoundingClientRect();
    const seen = r.top >= bar.getBoundingClientRect().bottom && r.bottom <= innerHeight - deck.offsetHeight - 30;
    if (!seen) el.scrollIntoView({ behavior: glide(), block: 'start' });
    if (!then) return;
    if (seen || reduce.matches) { then(); return; }
    let done = false;
    const go = () => { if (done) return; done = true; removeEventListener('scrollend', go); then(); };
    addEventListener('scrollend', go);
    setTimeout(go, 900);
  }

  let casting = false;
  const act = {
    sound: () => goTo($('panel1')),
    stems: () => goTo($('panel4')),
    play: () => play.click(),
    // Pressed straight away: browsers only open the microphone from inside a tap.
    rec: () => { const fresh = mode === 'idle'; rec.click(); if (fresh) goTo($('panel3')); },
    wand: () => {
      if (casting) return;
      casting = true;
      tile.wand.classList.add('wind');
      goTo(wand.closest('.wand-box') || wand, () => {
        casting = false;
        tile.wand.classList.remove('wind');
        once(tile.wand, 'cast', 900);
        wand.click();
      });
    },
  };
  deck.addEventListener('click', (e) => { const b = e.target.closest('[data-deck]'); if (b) act[b.dataset.deck](); });

  const watch = (el, fn, opt) => { if (el) new MutationObserver(fn).observe(el, opt); };
  const cls = { attributes: true, attributeFilter: ['class'] }, deep = { childList: true, subtree: true };
  watch(play, syncPlay, cls);
  watch(rec, syncRec, cls);
  watch(label, syncRec, { characterData: true, ...deep });
  watch($('categories'), syncSound, { ...cls, ...deep });
  watch($('instruments'), syncSound, { ...cls, ...deep });
  watch($('stems'), syncStems, { childList: true });
  watch($('options'), syncNext, { childList: true });
  document.querySelectorAll('.dialog-back').forEach((d) => watch(d, syncAway, { attributes: true, attributeFilter: ['hidden'] }));
  document.addEventListener('focusin', syncAway);
  document.addEventListener('focusout', () => setTimeout(syncAway, 60));
  phone.addEventListener('change', () => { measure(); syncPlay(); syncRec(); });
  if (window.ResizeObserver && bar) new ResizeObserver(measure).observe(bar);
  measure(); syncPlay(); syncRec(); syncSound(); syncStems(); syncAway();
})();

// ---------- Bubble tooltips, continued ----------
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
