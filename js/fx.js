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

// ---------- Play surface: the picked instrument under your fingers ----------
// Every lane is a note of the song's key, so nothing sounds wrong. It makes its own Voice on the app's
// master bus, so it plays on top of the song and never touches the stems or the recording. The picture
// follows how the instrument makes sound: strings swing, bars sink, air rises, synths draw their wave,
// and each drum pad has its own shape. One canvas; its loop sleeps as soon as everything is still.
(function playSurface() {
  const $ = (id) => document.getElementById(id);
  const panel = $('playPanel'), surface = $('playSurface'), cv = $('playCanvas'), labels = $('playLabels');
  if (!panel || !surface || !cv || !labels) return;
  const foot = $('playFoot'), what = $('playWhat'), chordBtn = $('playChords'), down = $('playDown'), up = $('playUp');
  const FAMILY = { drums: '#ff4f8b', bass: '#7c6cff', keys: '#5ef2ff', guitar: '#ffb35c', strings: '#e3a6ff', brass: '#ffd34d', woodwinds: '#4cf0a0', synths: '#00e1ff', vocals: '#ff7ad9', world: '#ff8a3d', percussion: '#b6ff5c', sfx: '#9d7bff' };
  const LOOK = { guitar: 'string', bass: 'string', world: 'string', strings: 'bow', keys: 'bar', percussion: 'bar', brass: 'air', woodwinds: 'air', vocals: 'air', synths: 'beam', drums: 'pad', sfx: 'pad' };
  const LOOK_OF = { strings_pizz: 'string', harp: 'string', kalimba: 'bar', steel_drums: 'bar', bagpipe: 'air', shanai: 'air' }; // not like the rest of their family
  // These sound for as long as you hold them; everything else is struck or plucked and rings out.
  const HELD = ['strings', 'brass', 'woodwinds', 'vocals', 'synths'];
  const HELD_TOO = ['organ_drawbar', 'organ_rock', 'organ_church', 'accordion', 'bagpipe', 'shanai'];
  const NOT_HELD = ['strings_pizz', 'harp'];
  const KEYS = 'asdfghjkl;\''.split('');
  const DRUMS = [[36, 'Kick'], [38, 'Snare'], [39, 'Clap'], [37, 'Rim'], [42, 'Hat'], [46, 'Open hat'], [45, 'Tom'], [49, 'Crash']];
  const EFFECTS = [[1, 'Short'], [2, 'Medium'], [4, 'Long']];
  const g = cv.getContext('2d');

  let lib = null, inst = null, look = 'string', col = FAMILY.guitar, rgb = '255,179,92';
  let lanes = [], cols = 8, rows = 1, shift = 0, chords = false, sig = '';
  let W = 0, H = 0, running = false, last = 0;
  let voice = null, voiceId = null, soundSig = '', loadingId = null, idleTimer = 0, played = [];
  const held = new Map(); // pointer id or key -> lane index

  const app = () => window.humwave;
  const busyMic = () => { const a = app(); return !!(a && a.rt.rec !== 'idle'); };

  // The same sound main.js gives the picked instrument: style, sound words and sliders included.
  function sound() {
    const s = app().state, gfx = lib.genreById(s.genreId).fx, i = inst;
    const o = { space: gfx.space, energy: gfx.energy, bright: gfx.bright, lofi: gfx.lofi || 0 };
    if (['guitar', 'synths'].includes(i.cat)) o.grit = (gfx.grit || 0) * (i.cat === 'guitar' ? 1 : 0.5);
    if (i.cat === 'guitar') o.wah = gfx.wah || 0;
    return { ...lib.DEFAULT_SOUND, ...o, ...i.fx, ...lib.parseSoundWords(s.describe), ...s.overrides };
  }

  // ----- Which notes are on the surface -----
  function chordName(ns) {
    const third = ns[1] - ns[0], fifth = ns[2] - ns[0];
    return lib.NOTE_NAMES[lib.mod(ns[0], 12)] + (fifth === 6 ? '°' : fifth === 8 ? '+' : third === 3 ? 'm' : '');
  }
  function noteLanes(p) {
    const useChords = chords && canChord();
    const scale = lib.SCALES[useChords ? lib.HARMONY_FOR_SCALE[p.scale] || 'minor' : p.scale] || lib.SCALES.minor;
    const size = scale.length;
    const [lo, hi] = inst.range;
    const base = lo + lib.mod(p.key - lo, 12);
    const at = (d) => base + scale[lib.mod(d, size)] + 12 * Math.floor(d / size);
    let total = 0;
    while (at(total) <= hi) total++;
    const n = Math.min(cols, total);
    // Octave 0 is where the instrument's demo plays; stay inside its real range.
    const home = inst.role === 'bass' ? 0 : size;
    const maxStart = Math.max(0, total - n);
    let start = Math.min(maxStart, Math.max(0, home + shift * size));
    down.disabled = start <= 0;
    up.disabled = start >= maxStart;
    return Array.from({ length: n }, (_, k) => {
      const d = start + k, m = at(d);
      const ns = useChords ? [at(d), at(d + 2), at(d + 4)] : [m];
      const name = useChords ? chordName(ns) : lib.midiToName(m);
      return { notes: ns.map((x) => (x > hi ? x - 12 : x)), name, root: lib.mod(d, size) === 0 };
    });
  }
  const holds = () => !!inst && !NOT_HELD.includes(inst.id) && (HELD.includes(inst.cat) || HELD_TOO.includes(inst.id));
  const canChord = () => !!inst && !['drums', 'sfx', 'bass'].includes(inst.role);

  function rebuild(dir = '') {
    const a = app();
    if (!lib || !a || !W) return;
    inst = lib.instrumentById(a.state.instrumentId);
    if (!inst) return;
    const p = a.state.project;
    look = inst.role === 'drums' || inst.role === 'sfx' ? 'pad' : LOOK_OF[inst.id] || LOOK[inst.cat] || 'string';
    col = FAMILY[inst.cat] || PALETTE[0];
    rgb = [1, 3, 5].map((k) => parseInt(col.slice(k, k + 2), 16)).join(',');
    if (inst.role === 'drums') { cols = W < 560 ? 4 : 8; rows = W < 560 ? 2 : 1; }
    else if (inst.role === 'sfx') { cols = 3; rows = 1; }
    else { cols = Math.max(7, Math.min(15, Math.floor(W / 66))); rows = 1; }
    const now = [inst.id, p.key, p.scale, cols, rows, shift, chords].join('|');
    if (now === sig) return;
    const changedInst = !sig.startsWith(`${inst.id}|`);
    sig = now;
    letGoAll();
    let list;
    if (inst.role === 'drums') list = DRUMS.map(([m, name]) => ({ notes: [m], name }));
    else if (inst.role === 'sfx') list = EFFECTS.map(([sec, name]) => ({ notes: [60], sec, name }));
    else list = noteLanes(p);
    if (look !== 'pad') cols = list.length;
    lanes = list.map((l) => ({ ...l, e: 0, hold: 0, y: 0.5, v: 0.8, t: 0 }));
    panel.style.setProperty('--fam', col);
    labels.style.setProperty('--cols', cols);
    labels.style.setProperty('--rows', rows);
    labels.className = look === 'pad' ? 'play-labels pads' : 'play-labels';
    if (dir) { void labels.offsetWidth; labels.classList.add(dir); }
    labels.replaceChildren(...lanes.map((l, i) => {
      const s = document.createElement('span');
      if (l.root) s.className = 'root';
      s.append(l.name);
      const k = document.createElement('kbd');
      k.textContent = KEYS[i] ? KEYS[i].toUpperCase() : '\u00a0'; // keeps every note name on one line
      s.append(k);
      return s;
    }));
    const pads = look === 'pad';
    chordBtn.hidden = !canChord();
    down.hidden = up.hidden = pads || (down.disabled && up.disabled); // hidden when every note already fits
    what.textContent = pads ? inst.name : `${inst.name} in ${lib.NOTE_NAMES[p.key]} ${lib.SCALE_LABELS[p.scale].toLowerCase()}`;
    const last = KEYS[Math.min(KEYS.length, lanes.length) - 1].toUpperCase();
    surface.setAttribute('aria-label', `Play ${inst.name}. Keys A to ${last} play ${lanes.slice(0, KEYS.length).map((l) => l.name).join(', ')}.${pads ? '' : ' Left and right arrows change the octave.'}`);
    if (changedInst) { played = []; if (voiceId && voiceId !== inst.id) dropVoice(); }
    say();
    // A silent ripple across the new lanes shows that the surface has changed.
    if (!reduce.matches) lanes.forEach((l, i) => { if (!l.sec) { l.e = 0.35; l.t = -i * 0.035; } }); // an effect pad would look as if it were playing
    wake();
  }

  function say(text) {
    if (text) { foot.textContent = text; return; }
    if (busyMic()) { foot.textContent = 'Paused while you record.'; return; }
    if (played.length) {
      const b = document.createElement('b');
      b.textContent = played.join('  ');
      foot.replaceChildren('You played ', b);
      return;
    }
    foot.textContent = look === 'pad' ? 'Tap a pad. Lower on the pad is louder.' : 'Tap a note or slide across. Every note fits your key; lower down is louder.';
  }

  // ----- Sound -----
  function dropVoice() {
    clearTimeout(idleTimer);
    const v = voice;
    voice = null; voiceId = null; soundSig = '';
    if (v) { v.releaseAll(); setTimeout(() => v.dispose(), 1500); }
  }
  function touchIdle() { // an unused voice still costs audio time, so let it go after a while
    clearTimeout(idleTimer);
    idleTimer = setTimeout(() => { if (held.size) touchIdle(); else dropVoice(); }, 30000);
  }
  // Returns the voice when it is ready to play now. Otherwise starts loading it and returns null.
  function ready() {
    const id = inst.id;
    if (voice && voiceId === id && loadingId !== id) {
      const s = sound(), key = JSON.stringify(s);
      if (key !== soundSig) { voice.setSettings(s); soundSig = key; }
      return voice;
    }
    if (loadingId === id) return null;
    dropVoice();
    loadingId = id;
    const s = sound();
    const v = new lib.Voice(inst, s, lib.player.master.input);
    voice = v; voiceId = id; soundSig = JSON.stringify(s);
    const slow = setTimeout(() => { panel.classList.add('loading'); say(`Loading ${inst.name}…`); }, 250);
    const t0 = performance.now();
    v.ready.then(() => {
      if (voice !== v) return;
      // Play what is still held, or a tap from a moment ago; an old tap would only surprise.
      const wanted = held.size ? [...held.values()] : performance.now() - t0 < 300 && lastHit >= 0 ? [lastHit] : [];
      loadingId = null;
      wanted.forEach((i) => sing(lanes[i]));
      say(wanted.length || played.length ? '' : `${inst.name} is ready.`);
    }).catch(() => {
      if (voice === v) { dropVoice(); say('That sound could not be loaded. Check your internet connection and try again.'); }
    }).finally(() => {
      clearTimeout(slow);
      if (loadingId === id && voice !== v) loadingId = null;
      if (loadingId === null) panel.classList.remove('loading');
    });
    return null;
  }
  function sing(l) {
    if (!l || !voice) return;
    const long = holds();
    if (long && held.size <= 1) voice.releaseAll();
    const dur = l.sec || (look === 'pad' ? 0.4 : long ? 8 : inst.role === 'bass' ? 1.4 : 2.4);
    const t = window.Tone.immediate() + 0.01;
    const roll = inst.cat === 'guitar' ? 0.018 : 0.004; // a guitar chord is strummed
    l.notes.forEach((m, k) => voice.play(m, t + k * roll, dur, l.notes.length > 1 ? l.v * 0.75 : l.v));
    played.push(l.name);
    if (played.length > 10) played.shift();
    say();
  }

  // ----- Playing -----
  let lastHit = -1;
  function strike(id, i, y) {
    const l = lanes[i];
    if (!l || busyMic()) return;
    const from = held.get(id);
    if (from != null && lanes[from]) lanes[from].hold = 0;
    held.set(id, i);
    lastHit = i;
    l.y = y; l.v = 0.45 + 0.5 * y;
    l.e = 1; l.t = 0; l.hold = 1;
    window.Tone.start().catch(() => {});
    if (ready()) sing(l);
    touchIdle();
    wake();
  }
  function letGo(id) {
    if (!held.has(id)) return;
    const i = held.get(id);
    held.delete(id);
    if (lanes[i] && ![...held.values()].includes(i)) lanes[i].hold = 0;
    if (!held.size && voice && holds()) voice.releaseAll();
    wake();
  }
  function letGoAll() { [...held.keys()].forEach(letGo); }

  function hit(e) {
    const r = surface.getBoundingClientRect();
    const x = (e.clientX - r.left) / r.width, y = (e.clientY - r.top) / r.height;
    if (x < 0 || x >= 1 || y < 0 || y >= 1) return null;
    const row = Math.floor(y * rows);
    return { i: row * cols + Math.floor(x * cols), y: y * rows - row };
  }
  surface.addEventListener('pointerdown', (e) => {
    if (e.button) return;
    const h = hit(e);
    if (h) strike(e.pointerId, h.i, h.y);
  });
  // On the window, so a slide that leaves the surface goes quiet and one that comes back plays on.
  window.addEventListener('pointermove', (e) => {
    if (!held.has(e.pointerId)) return;
    const h = hit(e);
    if (!h) letGo(e.pointerId);
    else if (h.i !== held.get(e.pointerId)) strike(e.pointerId, h.i, h.y);
  }, { passive: true });
  ['pointerup', 'pointercancel'].forEach((n) => window.addEventListener(n, (e) => letGo(e.pointerId)));
  window.addEventListener('blur', letGoAll);

  surface.addEventListener('keydown', (e) => {
    if (e.ctrlKey || e.metaKey || e.altKey) return;
    if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') {
      e.preventDefault();
      (e.key === 'ArrowLeft' ? down : up).click();
      return;
    }
    const i = KEYS.indexOf(e.key.toLowerCase());
    if (i < 0 || i >= lanes.length) return;
    e.preventDefault();
    if (!e.repeat) strike(`k${i}`, i, 0.7);
  });
  surface.addEventListener('keyup', (e) => letGo(`k${KEYS.indexOf(e.key.toLowerCase())}`));
  surface.addEventListener('blur', () => [...held.keys()].filter((k) => typeof k === 'string').forEach(letGo));

  down.addEventListener('click', () => { if (!down.disabled) { shift--; rebuild('from-left'); } });
  up.addEventListener('click', () => { if (!up.disabled) { shift++; rebuild('from-right'); } });
  chordBtn.addEventListener('click', () => {
    chords = !chords;
    chordBtn.setAttribute('aria-pressed', String(chords));
    rebuild();
  });

  // ----- Drawing -----
  function wake() {
    if (running) return;
    running = true;
    last = 0;
    requestAnimationFrame(frame);
  }
  function frame(now) {
    const dt = last ? Math.min(0.25, (now - last) / 1000) : 0.016;
    last = now;
    const long = holds() || reduce.matches;
    let alive = false;
    for (const l of lanes) {
      l.t += dt;
      if (l.t > (l.sec || 0) && !(l.hold && long)) l.e *= Math.exp(-dt * (look === 'pad' ? 5 : look === 'string' ? 2.2 : 3.5));
      if (l.e < 0.012) l.e = 0;
      if (l.e || l.hold) alive = true;
    }
    draw();
    panel.classList.toggle('sounding', held.size > 0);
    if (alive) requestAnimationFrame(frame);
    else running = false;
  }
  function draw() {
    if (!W) return;
    g.clearRect(0, 0, W + 2, H + 2); // past the edge: a part-covered last pixel column would keep old frames
    const lw = W / cols, lh = H / rows;
    lanes.forEach((l, i) => {
      const x = (i % cols) * lw, y = Math.floor(i / cols) * lh;
      const e = l.t < 0 ? 0 : l.e;
      // Reduced motion: a plain lit lane, no movement.
      if (reduce.matches) {
        g.fillStyle = `rgba(${rgb},${0.06 + e * 0.4})`;
        g.fillRect(x + 3, y + 6, lw - 6, lh - 12);
      } else SHAPES[look](x, y, lw, lh, l, e, i);
    });
  }
  function line(pts, width, alpha) {
    g.strokeStyle = `rgba(${rgb},${alpha})`;
    g.lineWidth = width;
    g.beginPath();
    pts.forEach(([a, b], k) => (k ? g.lineTo(a, b) : g.moveTo(a, b)));
    g.stroke();
  }
  function glowLine(pts, e, base = 0.3) {
    if (e > 0.03) line(pts, 9, e * 0.18);
    line(pts, 1.5 + e * 1.5, base + e * (1 - base));
  }
  function ring(cx, cy, r, alpha, width = 2) {
    if (r <= 0 || alpha <= 0) return;
    g.strokeStyle = `rgba(${rgb},${alpha})`;
    g.lineWidth = width;
    g.beginPath(); g.arc(cx, cy, r, 0, 6.2832); g.stroke();
  }
  const SHAPES = {
    // A plucked string: bends most where you touched it, swings, dies away.
    string(x, y, w, h, l, e, i) {
      const cx = x + w / 2, amp = e * Math.min(15, w * 0.32) * Math.cos(l.t * (46 + i * 2.5));
      const pts = [], peak = Math.max(0.12, Math.min(0.88, l.y));
      for (let k = 0; k <= 20; k++) {
        const u = k / 20;
        const tri = u < peak ? u / peak : (1 - u) / (1 - peak);
        const sag = Math.max(0, 1 - l.t * 6);
        pts.push([cx + amp * (tri * sag + Math.sin(Math.PI * u) * (1 - sag)), y + u * h]);
      }
      glowLine(pts, e, l.root ? 0.5 : 0.28);
      if (e > 0.5 && l.t < 0.25) ring(cx, y + l.y * h, l.t * 90, (0.25 - l.t) * 3);
    },
    // A bowed string: a corner of light runs along it for as long as you hold, with the bow at your finger.
    bow(x, y, w, h, l, e) {
      const cx = x + w / 2, amp = e * Math.min(11, w * 0.25);
      const u0 = (l.t * 3.1) % 2, corner = u0 < 1 ? u0 : 2 - u0, side = u0 < 1 ? 1 : -1;
      const swell = Math.sin(Math.PI * corner);
      glowLine([[cx, y], [cx + amp * side * swell, y + corner * h], [cx, y + h]], e, l.root ? 0.5 : 0.28);
      if (e > 0.05) {
        const s = Math.sin(l.t * 5) * w * 0.16, by = y + l.y * h;
        line([[cx - w * 0.34 + s, by + 4], [cx + w * 0.34 + s, by - 4]], 3, e * 0.8);
      }
    },
    // A key or a mallet bar: sinks under your finger and light runs out from the touch.
    bar(x, y, w, h, l, e) {
      const sink = l.hold ? 7 : e * 5;
      const bx = x + 3, by = y + 8 + sink, bw = w - 6, bh = h - 22;
      g.fillStyle = `rgba(${rgb},${(l.root ? 0.13 : 0.06) + e * 0.2})`;
      g.beginPath(); g.roundRect(bx, by, bw, bh, 7); g.fill();
      g.fillStyle = `rgba(${rgb},${0.25 + e * 0.75})`;
      g.fillRect(bx + 5, by + bh - 3, bw - 10, 2);
      if (e > 0.02) {
        g.save();
        g.beginPath(); g.roundRect(bx, by, bw, bh, 7); g.clip();
        const reach = l.t * 260, cy = by + l.y * bh;
        g.fillStyle = `rgba(${rgb},${e * 0.45})`;
        g.fillRect(bx, cy - reach, bw, reach * 2);
        g.fillStyle = `rgba(255,255,255,${e * 0.55})`;
        g.fillRect(bx, cy - reach, bw, 2);
        g.fillRect(bx, cy + reach, bw, 2);
        g.restore();
      }
    },
    // A column of air: rings rise through the tube for as long as you blow.
    air(x, y, w, h, l, e) {
      const cx = x + w / 2, rx = w * 0.32;
      line([[cx - rx, y + 10], [cx - rx, y + h]], 1, (l.root ? 0.4 : 0.2) + e * 0.4);
      line([[cx + rx, y + 10], [cx + rx, y + h]], 1, (l.root ? 0.4 : 0.2) + e * 0.4);
      g.lineWidth = 1.5;
      g.strokeStyle = `rgba(${rgb},${0.3 + e * 0.7})`;
      g.beginPath(); g.ellipse(cx, y + 10, rx, 4 + e * 2, 0, 0, 6.2832); g.stroke();
      if (e < 0.02) return;
      for (let k = 0; k < 6; k++) {
        const u = (l.t * 0.9 + k / 6) % 1;
        if (l.t * 0.9 + k / 6 < 1 && l.t < 0.15) continue;
        g.strokeStyle = `rgba(${rgb},${e * (1 - u) * 0.95})`;
        g.lineWidth = 2.5;
        g.beginPath(); g.ellipse(cx, y + h - u * (h - 12), rx * (0.35 + u * 0.65), 5, 0, 0, 6.2832); g.stroke();
      }
    },
    // A synth: the lane is a scope beam that draws a saw wave.
    beam(x, y, w, h, l, e, i) {
      const cx = x + w / 2, amp = e * w * 0.36, turns = 3 + i * 0.35, pts = [];
      if (e < 0.02) { glowLine([[cx, y], [cx, y + h]], 0, l.root ? 0.5 : 0.28); return; }
      const n = 56;
      for (let k = 0; k <= n; k++) {
        const u = k / n, ph = (u * turns + l.t * 2.4) % 1;
        pts.push([cx + amp * (ph * 2 - 1) * Math.min(1, Math.sin(Math.PI * u) * 1.6), y + u * h]);
      }
      glowLine(pts, e);
    },
    // Drum pads and effects: a shape for each, not one flash for all.
    pad(x, y, w, h, l, e, i) {
      const cx = x + w / 2, cy = y + h * 0.42, R = Math.min(w, h) * 0.34;
      g.fillStyle = `rgba(${rgb},${0.05 + e * 0.16})`;
      g.beginPath(); g.roundRect(x + 4, y + 5, w - 8, h - 10, 12); g.fill();
      g.strokeStyle = `rgba(${rgb},${0.28 + e * 0.6})`;
      g.lineWidth = 1.2; g.stroke();
      const out = 1 - e, a = 0.45 + e * 0.55;
      if (l.sec) { // an effect sweeps up for as long as it lasts
        const u = l.hold || e ? Math.min(1, Math.max(0, l.t) / l.sec) : 0;
        const x0 = x + w * 0.16, x1 = x + w * 0.84, y0 = y + h * 0.66, y1 = y + h * 0.24;
        line([[x0, y0], [x1, y1], [x1, y0], [x0, y0]], 1.5, 0.45);
        g.fillStyle = `rgba(${rgb},${0.15 + e * 0.6})`;
        g.beginPath(); g.moveTo(x0, y0); g.lineTo(x0 + (x1 - x0) * u, y0 + (y1 - y0) * u); g.lineTo(x0 + (x1 - x0) * u, y0); g.fill();
        return;
      }
      const spokes = (n, r0, r1, turn = 0, width = 2) => {
        for (let k = 0; k < n; k++) {
          const q = (k / n) * 6.2832 + turn;
          line([[cx + Math.cos(q) * r0, cy + Math.sin(q) * r0], [cx + Math.cos(q) * r1, cy + Math.sin(q) * r1]], width, a);
        }
      };
      switch (l.notes[0]) {
        case 36: // kick: the head punches out, a wave follows
          g.fillStyle = `rgba(${rgb},${0.25 + e * 0.7})`;
          g.beginPath(); g.arc(cx, cy, R * (0.45 + e * 0.5), 0, 6.2832); g.fill();
          if (e) ring(cx, cy, R * (0.6 + out * 1.1), e, 3);
          break;
        case 38: { // snare: the wires under the head rattle
          ring(cx, cy, R * 0.8, a);
          for (let k = -2; k <= 2; k++) {
            const pts = [];
            for (let q = 0; q <= 8; q++) pts.push([cx + (q / 8 - 0.5) * R * 1.3, cy + k * R * 0.2 + (q % 2 ? 1 : -1) * e * 5 * Math.sin(l.t * 90 + k)]);
            line(pts, 1.3, a);
          }
          break;
        }
        case 39: { // clap: two hands meet, sparks fly
          const gap = e ? R * 0.75 * Math.min(1, l.t * 4) : R * 0.55;
          [-1, 1].forEach((s) => line([[cx + s * gap, cy - R * 0.7], [cx + s * (gap * 0.75), cy], [cx + s * gap, cy + R * 0.7]], 4, a));
          if (e > 0.1) spokes(6, R * (0.2 + out * 0.6), R * (0.4 + out * 0.8), 0.5);
          break;
        }
        case 37: { // rim: the stick rocks onto the edge
          ring(cx, cy + R * 0.2, R * 0.65, a);
          const q = -0.75 + (e ? Math.min(0.45, l.t * 5) * e : 0);
          line([[cx - R * 0.5, cy + R * 0.2], [cx - R * 0.5 + Math.cos(q) * R * 1.6, cy + R * 0.2 + Math.sin(q) * R * 1.6]], 4, a);
          break;
        }
        case 42: case 46: { // hats: two cymbals; closed ones snap shut, open ones shake apart
          const open = l.notes[0] === 46;
          const gap = open ? 14 + e * 7 * Math.sin(l.t * 22) : 6 - e * 4;
          line([[cx - R, cy - gap + 4], [cx, cy - gap - 4], [cx + R, cy - gap + 4]], 3, a);
          line([[cx - R, cy + gap - 4], [cx, cy + gap + 4], [cx + R, cy + gap - 4]], 3, a);
          if (open && e > 0.05) [1.15, 1.3].forEach((r) => line([[cx - R * r, cy - 6], [cx - R * r, cy + 6]], 2, e));
          break;
        }
        case 45: // tom: the skin dips and rings settle inward
          for (let k = 0; k < 3; k++) ring(cx, cy, R * (0.9 - k * 0.27) * (1 + 0.16 * e * Math.sin(l.t * 30 + k)), a - k * 0.1);
          break;
        default: { // crash: the cymbal tilts and throws light
          const tilt = e * 0.5 * Math.sin(l.t * 16);
          g.strokeStyle = `rgba(${rgb},${a})`; g.lineWidth = 3;
          g.beginPath(); g.ellipse(cx, cy, R, R * 0.3, tilt - 0.2, 0, 6.2832); g.stroke();
          if (e > 0.05) spokes(12, R * (0.9 + out * 0.3), R * (1 + out * 0.8), tilt, 1.6);
        }
      }
    },
  };

  // ----- Keeping up with the app -----
  function resize(w, h) {
    if (!w || (w === W && h === H)) return;
    W = w; H = h;
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    cv.width = Math.round(W * dpr); cv.height = Math.round(H * dpr);
    g.setTransform(dpr, 0, 0, dpr, 0, 0);
    rebuild();
    wake();
  }
  function micChanged() {
    const off = busyMic();
    if (off === panel.classList.contains('off')) return;
    panel.classList.toggle('off', off);
    if (off) { letGoAll(); dropVoice(); }
    say();
  }

  // The sound engine and data are loaded here rather than at the top of the file, because main.js must set
  // up the audio context before any of them run.
  const start = async () => {
    try {
      const [v, pl, fx, ins, gen, th] = await Promise.all([import('./audio/voice.js'), import('./audio/player.js'), import('./audio/fxchain.js'), import('./data/instruments.js'), import('./data/genres.js'), import('./theory.js')]);
      lib = { ...th, Voice: v.Voice, player: pl.player, DEFAULT_SOUND: fx.DEFAULT_SOUND, instrumentById: ins.instrumentById, parseSoundWords: ins.parseSoundWords, genreById: gen.genreById };
    } catch (e) { panel.hidden = true; return; }
    if (!app()) { panel.hidden = true; return; }
    new ResizeObserver(([en]) => resize(Math.round(en.contentRect.width), Math.round(en.contentRect.height))).observe(surface);
    // main.js re-draws these whenever the instrument, key or scale changes from code…
    const watch = new MutationObserver(() => { if (inst && inst.id !== app().state.instrumentId) shift = 0; rebuild(); });
    [$('instruments'), $('key'), $('scale')].forEach((n) => n && watch.observe(n, { childList: true }));
    // …and the user changes them here.
    document.addEventListener('change', (e) => { if (e.target.id === 'key' || e.target.id === 'scale') rebuild(); });
    if ($('recBtn')) new MutationObserver(micChanged).observe($('recBtn'), { attributes: true, attributeFilter: ['class'], subtree: true, childList: true });
    reduce.addEventListener('change', wake);
  };
  if (document.readyState === 'complete') start(); else window.addEventListener('load', start, { once: true });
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
