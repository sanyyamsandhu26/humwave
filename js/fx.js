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

// ---------- Signal: every message as a capsule whose picture acts out what happened ----------
// main.js writes its messages into #toast; this only reads them (text, .err, hidden) and shows them in its own
// element, so the app logic and anything else that reads #toast stay untouched. It adds: a picture per kind of
// message, a spark from the button you pressed, one useful next step (undo, show me, turn sound on…), and enough
// time to read. Pointing at the capsule or focusing it holds it open. Styles: css/signal.css.
(function signal() {
  const src = document.getElementById('toast');
  if (!src) return;
  const byId = (id) => document.getElementById(id);
  const svg = (inner, box = 28) => `<svg viewBox="0 0 ${box} ${box}" aria-hidden="true">${inner}</svg>`;
  const REEL = '<g class="reel"><circle cx="14" cy="14" r="10"/><circle class="f" cx="14" cy="8.6" r="2"/><circle class="f" cx="9.3" cy="16.7" r="2"/><circle class="f" cx="18.7" cy="16.7" r="2"/></g>';
  const many = (n, f) => Array.from({ length: n }, (_, i) => f(i)).join('');
  const PIC = {
    kept: '<path class="dim" d="M4 19l10 5 10-5"/><path class="dim" d="M4 14.5l10 5 10-5"/><path class="top f" d="M14 4l10 5-10 5L4 9z"/>',
    gone: '<path class="paper" d="M11 11h6v7h-6z"/><path d="M7 11l1.3 13h11.4L21 11"/><path class="lid" d="M5 8h18M11.5 8V5h5v3"/>',
    undo: REEL,
    redo: REEL,
    export: '<path class="tray" d="M4 17v6h20v-6"/><path class="arrow" d="M14 4v13M8.5 12l5.5 5.5 5.5-5.5"/>',
    saved: '<path class="star f" d="M14 4l3 6.6 7.2.8-5.4 4.8 1.6 7.1L14 19.6l-6.4 3.7 1.6-7.1-5.4-4.8 7.2-.8z"/><path class="rays" d="M14-1v3M27 9l-3 1M23 26l-2-2.4M5 26l2-2.4M1 9l3 1"/>',
    back: '<circle cx="14" cy="14" r="10.5"/><path class="hand" d="M14 14V6.5"/><path class="hand slow" d="M14 14l5 3"/>',
    fresh: '<path class="page" d="M7 4h9l5 5v15H7z"/><path class="fold" d="M16 4v5h5"/>',
    built: many(4, (i) => `<rect class="b${i % 2 ? '' : ' f'}" style="--n:${i}" x="${i % 2 ? 14.6 : 4}" y="${i < 2 ? 15 : 5}" width="9.4" height="8.4" rx="1.6"/>`),
    render: many(6, (i) => `<path class="bar" style="--n:${i}" d="M${4 + i * 4} ${14 - [4, 8, 5, 10, 6, 3][i]}v${2 * [4, 8, 5, 10, 6, 3][i]}"/>`) + '<path class="head" d="M3 2v24"/>',
    load: '<circle class="core f" cx="14" cy="14" r="3.4"/>' + many(3, (i) => `<circle class="orb f" style="--n:${i}" cx="14" cy="2.6" r="2.4"/>`),
    rec: '<circle class="ring" style="--n:0" cx="14" cy="14" r="13"/><circle class="ring" style="--n:1" cx="14" cy="14" r="13"/><circle class="tally f" cx="14" cy="14" r="5.5"/>',
    mic: '<rect x="10.5" y="3" width="7" height="13" rx="3.5"/><path d="M6.5 13a7.5 7.5 0 0 0 15 0M14 20.500v4"/><path class="slash" d="M4 4l20 20"/>',
    wake: '<path class="f" d="M3 11h4l6-5v16l-6-5H3z"/><path class="w" style="--n:0" d="M17.5 10.500a5 5 0 0 1 0 7"/><path class="w" style="--n:1" d="M21 7.500a9.5 9.5 0 0 1 0 13"/>',
    offline: '<g class="plug"><path d="M1 14h4M5 9h5v10H5zM10 11.500h3M10 16.500h3"/></g><path d="M27 14h-3M24 9h-4v10h4z"/><path class="z" d="M16.5 5v3M16.5 20v3"/>',
    error: '<circle cx="14" cy="14" r="11"/><path class="crack" d="M15.5 3l-4 8 5 3-4 5 2 6"/>',
    hint: '<path class="glow f" d="M14 3a8 8 0 0 0-4.5 14.600V20h9v-2.400A8 8 0 0 0 14 3z"/><path d="M14 3a8 8 0 0 0-4.5 14.600V20h9v-2.400A8 8 0 0 0 14 3zM11 24h6"/>',
    info: '<circle class="ping" cx="14" cy="14" r="13"/><path d="M14 13v7"/><circle class="f" cx="14" cy="8.5" r="1.7"/>',
  };
  const GO = {
    undo: '<path d="M4 8h7.500a4.5 4.5 0 0 1 0 9H7M7.5 4.500L4 8l3.5 3.5"/>',
    redo: '<path d="M16 8H8.500a4.5 4.5 0 0 0 0 9H13M12.5 4.500L16 8l-3.5 3.5"/>',
    down: '<path d="M10 3.500v12M5 11l5 5 5-5"/>',
    open: '<path d="M6 14L15 5M8 5h7v7"/>',
    sound: '<path d="M3 8h3l4-3.500v11L6 12H3zM13 7.500a4 4 0 0 1 0 5M15.5 5a7.5 7.5 0 0 1 0 10"/>',
  };
  const show = (node, focus) => {
    if (!node) return;
    node.scrollIntoView({ behavior: reduce.matches ? 'auto' : 'smooth', block: 'center' });
    if (focus) node.focus({ preventScroll: true });
  };
  const press = (id) => () => { const b = byId(id); if (b) b.click(); };
  const UNDO = { go: 'undo', label: 'Undo', run: press('undoBtn'), watch: 'undoBtn' };
  const REDO = { go: 'redo', label: 'Redo', run: press('redoBtn'), watch: 'redoBtn' };
  const IDEAS = { go: 'down', label: 'Get ideas', run: () => show(byId('wandBtn'), true) };

  // What a message is about, from its words. The first match wins; names people typed only appear later in the
  // sentence, so most rules look at how it starts. [test, kind, colour, next step]
  const RULES = [
    [/^Undid/, 'undo', '#b98cff', REDO],
    [/^Redid/, 'redo', '#b98cff', UNDO],
    [/^Rendering(?! failed)/, 'render', '#ffb35c'],
    [/^(Still )?loading/i, 'load', '#ffb35c'],
    [/^Recording\b/, 'rec', '#ff4f8b'],
    [/^Added "/, 'kept', '#4cf0a0', { go: 'down', label: 'Show me', run: () => show(document.querySelector('#stems .stem:last-child') || byId('panel4')) }],
    [/^Already in your stems/, 'kept', '#5ef2ff', { go: 'down', label: 'Show me', run: () => show(byId('panel4')) }],
    [/^(Deleted|Removed)/, 'gone', '#ff8a6b', UNDO],
    [/^Saved version/, 'saved', '#f5c96a', { go: 'open', label: 'Versions', run: press('versionsBtn') }],
    [/^Project file saved/, 'saved', '#f5c96a'],
    [/^(Restored|Opened) "/, 'back', '#b98cff', UNDO],
    [/^New project/, 'fresh', '#5ef2ff', { ...UNDO, label: 'Bring it back' }],
    [/^(Built |Added to your song)/, 'built', '#4cf0a0', UNDO],
    [/^MIDI downloaded/, 'export', '#4cf0a0', { go: 'open', label: 'Show me how', run: press('flBtn') }],
    [/(WAV downloaded\.|^Stems downloaded)/, 'export', '#4cf0a0'],
    [/^Type an idea/, 'hint', '#ffd36b', { go: 'down', label: 'Type it', run: () => show(byId('promptText'), true) }],
    [/^(Keep at least one|Nothing to export)/, 'hint', '#ffd36b', IDEAS],
  ];
  const ERRORS = [
    [/^(Rendering failed|Stems downloaded)/, 'error', '#ff4f8b'],
    [/microphone/i, 'mic', '#ff4f8b'],
    [/blocked the sound/i, 'wake', '#ffb35c', { go: 'sound', label: 'Turn sound on', run: () => { if (window.Tone) window.Tone.start(); } }],
    [/internet|network|failed to fetch/i, 'offline', '#ff8a6b'],
  ];

  const box = document.createElement('div');
  box.className = 'signal';
  box.id = 'signal';
  box.innerHTML = `<span class="sig-glass" aria-hidden="true"><i></i></span><span class="sig-lens" aria-hidden="true"></span>
    <span class="sig-body" aria-hidden="true"><span class="sig-lead"></span><span class="sig-more"></span><span class="sig-cells"></span></span>
    <button type="button" class="sig-act" hidden></button>
    <button type="button" class="sig-x" aria-label="Close this message">${svg('<path d="M3.5 3.5l9 9"/><path d="M12.5 3.5l-9 9"/>', 16)}</button>`;
  // Screen readers hear it from here: a live region has to be on the page before its words arrive.
  const say = document.createElement('p');
  say.className = 'sig-say';
  say.setAttribute('role', 'status');
  document.body.append(box, say);
  document.documentElement.classList.add('sig-on');
  const q = (s) => box.querySelector(s);
  const glass = q('.sig-glass'), lens = q('.sig-lens'), lead = q('.sig-lead'), more = q('.sig-more'), cells = q('.sig-cells'), act = q('.sig-act');

  let kind = '', action = null, armed = '', timer = 0, armTimer = 0, poll = 0, left = 0, since = 0, pressed = null;
  document.addEventListener('pointerdown', (e) => { if (!box.contains(e.target)) pressed = { x: e.clientX, y: e.clientY, at: performance.now() }; }, true);

  // ----- How long it stays: time to read it, more when there is something to press -----
  const hovers = window.matchMedia('(hover: hover)'); // a tap leaves :hover behind on touch screens
  const held = () => (hovers.matches && box.matches(':hover')) || box.contains(document.activeElement);
  function run() { since = performance.now(); clearTimeout(timer); timer = setTimeout(() => { if (held()) { left = 1200; run(); } else close(); }, left); box.classList.remove('held'); }
  function pause() {
    if (!box.classList.contains('timed') || box.classList.contains('held')) return;
    clearTimeout(timer);
    left = Math.max(1200, left - (performance.now() - since));
    box.classList.add('held');
  }
  function resume() { if (box.classList.contains('held') && !held()) run(); }
  box.addEventListener('pointerenter', pause);
  box.addEventListener('pointerleave', () => setTimeout(resume, 0));
  box.addEventListener('focusin', pause);
  box.addEventListener('focusout', () => setTimeout(resume, 0));

  function close() {
    clearTimeout(timer); clearTimeout(armTimer); clearInterval(poll);
    if (box.contains(document.activeElement)) document.activeElement.blur();
    box.classList.remove('on', 'in', 'timed', 'held');
    kind = ''; action = null;
  }
  q('.sig-x').addEventListener('click', close);
  box.addEventListener('keydown', (e) => { if (e.key === 'Escape') { e.stopPropagation(); close(); } });

  // ----- The next step. Undo and Redo only stay while they would still undo THIS: the song is saved a moment
  // after the message, then any later change relabels the real button and takes the offer away. -----
  function offer(a) {
    clearTimeout(armTimer);
    action = a || null;
    armed = '';
    act.hidden = !a;
    if (!a) return;
    act.dataset.go = a.go;
    act.innerHTML = svg(GO[a.go], 20);
    act.append(a.label);
    act.disabled = !!a.watch;
    if (a.watch) armTimer = setTimeout(() => {
      const b = byId(a.watch);
      if (action !== a) return;
      if (!b || b.disabled) { act.hidden = true; return; }
      armed = b.dataset.tip || '';
      act.disabled = false;
    }, 450);
  }
  act.addEventListener('click', () => { const a = action; if (!a) return; close(); a.run(); });
  ['undoBtn', 'redoBtn'].forEach((id) => {
    const b = byId(id);
    if (b) new MutationObserver(() => {
      if (action && action.watch === id && !act.disabled && (b.disabled || (b.dataset.tip || '') !== armed)) { act.hidden = true; action = null; }
    }).observe(b, { attributes: true, attributeFilter: ['data-tip', 'disabled'] });
  });

  // ----- Words: the first sentence leads, names in quotes light up -----
  function words(text) {
    const m = text.match(/^((?:"[^"]*"|[^"])*?[.!?…])\s+(\S.*)$/s);
    lead.replaceChildren(...(m ? m[1] : text).split(/("[^"]*")/).filter(Boolean).map((s) => {
      if (s[0] !== '"' || s.length < 2) return document.createTextNode(s);
      const e = document.createElement('em');
      e.textContent = s;
      return e;
    }));
    more.textContent = m ? m[2] : '';
  }

  // A press sends a spark along a curve into the lens.
  function spark(colour) {
    if (reduce.matches || !pressed || performance.now() - pressed.at > 700) return;
    const r = box.getBoundingClientRect(), x1 = r.left + 30, y1 = r.top + r.height / 2;
    const { x, y } = pressed, cx = (x + x1) / 2 + (x < x1 ? -60 : 60), cy = Math.max(y, y1) - Math.abs(y1 - y) * 0.2;
    const path = [];
    for (let k = 0; k <= 10; k++) {
      const t = k / 10, u = 1 - t;
      path.push({ transform: `translate(${u * u * x + 2 * u * t * cx + t * t * x1}px, ${u * u * y + 2 * u * t * cy + t * t * y1}px) scale(${1 - t * 0.4})` });
    }
    const s = document.createElement('span');
    s.className = 'sig-spark';
    s.style.setProperty('--c', colour);
    fxLayer().appendChild(s);
    s.animate(path, { duration: 260, easing: 'ease-in', fill: 'both' });
    setTimeout(() => s.remove(), 270);
  }

  // Two stacked bars never cover each other: sit above the "changes aren't saved" bar when it reaches down here.
  function place() {
    box.style.bottom = '';
    const w = byId('saveWarning');
    if (!w || !w.offsetHeight) return;
    const top = w.offsetTop, end = top + w.offsetHeight; // where it rests, even while it is still sliding in
    if (innerHeight - end < box.offsetHeight + 30) box.style.bottom = `${innerHeight - top + 10}px`;
  }

  function read() {
    const text = src.textContent.trim();
    if (src.hidden || !text) return;
    const err = src.classList.contains('err');
    const [, k, colour, a] = (err ? ERRORS : RULES).find((r) => r[0].test(text)) || (err ? [0, 'error', '#ff4f8b'] : [0, 'info', '#5ef2ff']);
    const busy = k === 'render' || k === 'load';
    const same = busy && k === kind && box.classList.contains('on'); // "stem 2 of 6" follows on, it doesn't arrive again
    clearInterval(poll);
    kind = k;
    box.dataset.kind = k;
    box.style.setProperty('--c', colour);
    words(text);
    const n = text.match(/^Rendering stem (\d+) of (\d+)/);
    cells.replaceChildren(...(n && +n[2] <= 32 ? Array.from({ length: +n[2] }, (_, i) => {
      const c = document.createElement('i');
      c.className = i < +n[1] - 1 ? 'done' : i === +n[1] - 1 ? 'now' : '';
      return c;
    }) : []));
    box.classList.toggle('long', text.length > 24); // on a phone the next step then gets its own row
    offer(a);
    say.setAttribute('aria-live', err ? 'assertive' : 'polite');
    say.textContent = text;
    if (!same) {
      lens.dataset.pic = k;
      lens.innerHTML = svg(PIC[k]);
      box.classList.remove('in', 'timed', 'held');
      void box.offsetWidth; // start the arrival again
      spark(colour);
      box.classList.add('on', 'in');
    }
    place();
    clearTimeout(timer);
    box.classList.toggle('timed', !busy);
    if (!busy) {
      left = Math.max(err || a ? 7000 : 3800, 1500 + text.length * 60);
      box.style.setProperty('--life', `${left}ms`);
      run();
      if (held()) pause();
    } else if (k === 'load') {
      // Gone as soon as the sound it was waiting for starts.
      const player = () => window.humwave && window.humwave.player;
      const quiet = player() && player().mode === 'stopped';
      poll = setInterval(() => { if (quiet && player().mode !== 'stopped') close(); }, 200);
    }
  }
  new MutationObserver((list) => {
    if (list.some((m) => m.type === 'childList')) read();
    else if (src.hidden && (kind === 'render' || kind === 'load')) close(); // work finished, or main.js gave up waiting
  }).observe(src, { childList: true, attributes: true, attributeFilter: ['hidden'] });
  if (!src.hidden) read();
})();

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
