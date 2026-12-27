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
// Reads the master bus analysers while something plays and feeds two things:
//   1. the CSS variables --lvl (loudness), --bass (kick / 808) and --b0..--b6 (seven bands), all 0..1.
//      They are written only on the elements whose styles use them. Writing them on <html>, as this did
//      before, made the browser restyle the whole page on every frame, right next to the audio work.
//   2. the Room: the light behind the page (css/room.css). It takes the colour of the picked instrument
//      family, re-lights from the point you clicked, turns cyan while the mic listens, and sends a
//      shockwave up through the panels on kicks.
// One loop at 30 fps (15 while recording). It stops completely when nothing moves.
const root = document.documentElement;
let lvl = 0, bass = 0;
const bands = new Array(7).fill(0);

// Finds the rules that use the live variables, so a new stylesheet needs no change here.
const liveFeed = (() => {
  const USES = /var\(\s*(--(?:lvl|bass|b[0-6]))\b/g;
  const last = new WeakMap();
  let rules = [], sheets = -1, hits = [], tick = 0, pseudo = null;
  function collect(list) {
    for (const r of list) {
      if (r.selectorText) {
        const vars = new Set([...r.cssText.matchAll(USES)].map((m) => m[1]));
        // A pseudo-element can't be written to, so its element is; hover states are dropped so the value is ready in time.
        if (vars.size) rules.push({ sel: r.selectorText.replace(/::[\w-]+|:(?:hover|active|focus-visible|focus)\b/g, ''), vars, full: r.selectorText });
      } else if (r.cssRules && r.type !== CSSRule.KEYFRAMES_RULE) collect(r.cssRules);
    }
  }
  return (values) => {
    if (sheets !== document.styleSheets.length) {
      sheets = document.styleSheets.length; rules = []; tick = 0;
      for (const sh of document.styleSheets) { try { collect(sh.cssRules); } catch (e) { /* another site's stylesheet */ } }
      // room.css declares these variables as not inherited, so a write to a big element leaves its children
      // alone. Only the ::before / ::after that use them ask for the value.
      if (document.adoptedStyleSheets) {
        if (!pseudo) { pseudo = new CSSStyleSheet(); document.adoptedStyleSheets = [...document.adoptedStyleSheets, pseudo]; }
        pseudo.replaceSync(rules.filter((r) => r.full.includes('::')).map((r) => `${r.full} { ${[...r.vars].map((v) => `${v}: inherit;`).join(' ')} }`).join('\n'));
      }
    }
    if (tick++ % 8 === 0) {
      const map = new Map();
      for (const { sel, vars } of rules) {
        let els = [];
        try { els = document.querySelectorAll(sel); } catch (e) { /* a selector this can't simplify */ }
        for (const n of els) { if (!map.has(n)) map.set(n, new Set()); vars.forEach((v) => map.get(n).add(v)); }
      }
      hits = [...map];
    }
    for (const [n, vars] of hits) {
      let seenVals = last.get(n);
      if (!seenVals) last.set(n, seenVals = {});
      for (const v of vars) if (seenVals[v] !== values[v]) n.style.setProperty(v, seenVals[v] = values[v]);
    }
  };
})();

const room = (() => {
  const wrap = document.createElement('div');
  wrap.className = 'room';
  wrap.setAttribute('aria-hidden', 'true');
  wrap.innerHTML = '<div class="room-stars"></div><canvas class="room-light"></canvas>';
  document.body.prepend(wrap);
  const cv = wrap.querySelector('canvas');
  const c = cv.getContext('2d');
  const LIVE = '#5ef2ff'; // cyan means "live input"
  const SWEEP = 900;
  let W = 0, H = 0, t = 40, now = null, next = null, sweep = null;
  const waves = [];

  // One colour becomes a small set of ready-made light strips: the family colour, and a neighbour hue.
  function lightOf(hex) {
    const n = parseInt(hex.slice(1), 16);
    const rgb = [n >> 16, (n >> 8) & 255, n & 255];
    const far = [185, 140, 255]; // violet ties every family to the rest of the interface
    const mix = rgb.map((v, i) => Math.round(v * 0.45 + far[i] * 0.55));
    const strip = (col) => {
      const s = document.createElement('canvas');
      s.width = 1; s.height = 128;
      const x = s.getContext('2d'), g = x.createLinearGradient(0, 0, 0, 128);
      g.addColorStop(0, `rgba(${col},0)`); g.addColorStop(0.62, `rgba(${col},.42)`);
      g.addColorStop(0.86, `rgba(${col},1)`); g.addColorStop(1, `rgba(${col},0)`);
      x.fillStyle = g; x.fillRect(0, 0, 1, 128);
      return s;
    };
    return { hex, rgb: rgb.join(), a: strip(rgb), b: strip(mix) };
  }

  // Four curtains of light hang behind the page; each one is lifted by its own part of the sound.
  function paint(light, k) {
    c.globalCompositeOperation = 'source-over';
    c.fillStyle = '#07080d'; c.fillRect(0, 0, W, H);
    c.globalCompositeOperation = 'lighter';
    const step = Math.max(2, Math.round(W / 130)); // whole pixels, so strips never overlap into stripes
    for (let i = 0; i < 4; i++) {
      const v = k[i];
      const base = H * (0.34 + i * 0.2), tall = H * (0.34 + v * 0.34);
      for (let x = 0; x < W; x += step) {
        const u = x / W * 6.28;
        const fold = Math.sin(u * (0.8 + i * 0.35) + t * (0.22 + i * 0.05) + i * 2.1) + 0.5 * Math.sin(u * 2.3 - t * 0.31 + i);
        const fine = 0.72 + 0.28 * Math.sin(u * (2.6 + i * 0.7) + t * 0.6 + fold * 1.4);
        c.globalAlpha = (0.2 + v * 0.4) * fine;
        const h = tall * (0.8 + 0.2 * fine);
        c.drawImage(i % 2 ? light.b : light.a, x, base + fold * H * 0.07 - h * 0.8, step, h);
      }
    }
    // The horizon: a rim of light under the page that swells with the bass.
    c.globalAlpha = 1;
    const r = H * (0.5 + k[0] * 0.22);
    c.save(); c.translate(W / 2, H * 1.04); c.scale(W / H * 1.1, 1);
    const g = c.createRadialGradient(0, 0, 0, 0, 0, r);
    g.addColorStop(0, `rgba(${light.rgb},${(0.3 + k[0] * 0.35).toFixed(3)})`); g.addColorStop(1, `rgba(${light.rgb},0)`);
    c.fillStyle = g; c.fillRect(-r, -r, r * 2, r); c.restore();
    // Shockwaves rise from the horizon.
    for (const w of waves) {
      c.globalAlpha = (1 - w.p) * 0.5 * w.v; c.strokeStyle = `rgb(${light.rgb})`; c.lineWidth = 2 + w.p * H * 0.05;
      c.beginPath(); c.ellipse(W / 2, H * 1.04, W * 0.95 * w.p + 1, H * 1.15 * w.p + 1, 0, Math.PI, Math.PI * 2); c.stroke();
    }
    c.globalAlpha = 1;
  }

  function size() {
    const w = Math.max(160, Math.round(innerWidth / 4)), h = Math.max(120, Math.round(innerHeight / 4));
    if (w === W && h === H) return;
    W = cv.width = w; H = cv.height = h;
  }

  function draw(dt) {
    size();
    if (!now) return;
    t += dt * (0.8 + lvl * 2.2);
    for (let i = waves.length - 1; i >= 0; i--) { waves[i].p += dt / 0.75; if (waves[i].p >= 1) waves.splice(i, 1); }
    const k = [bass, (bands[1] + bands[2]) / 2, (bands[3] + bands[4]) / 2, (bands[5] + bands[6]) / 2].map((v) => 0.3 + v * 0.7);
    paint(now, k);
    if (!sweep) return;
    sweep.p = Math.min(1, sweep.p + dt * 1000 / SWEEP);
    const e = 1 - Math.pow(1 - sweep.p, 3), R = Math.hypot(W, H) * e + 1;
    const x = sweep.x * W, y = sweep.y * H;
    c.save(); c.beginPath(); c.arc(x, y, R, 0, 6.29); c.clip(); paint(next, k); c.restore();
    c.globalCompositeOperation = 'lighter'; c.globalAlpha = 1 - e; c.strokeStyle = `rgb(${next.rgb})`; c.lineWidth = H * 0.05;
    c.beginPath(); c.arc(x, y, R, 0, 6.29); c.stroke(); c.globalAlpha = 1;
    if (sweep.p >= 1) { now = next; next = sweep = null; }
  }

  // Re-light the room in a new colour, spreading from a point on the screen.
  function light(hex, x, y) {
    if (!/^#[0-9a-f]{6}$/i.test(hex) || (next || now || {}).hex === hex) return;
    if (!now || reduce.matches) { now = lightOf(hex); next = sweep = null; draw(0); return; }
    if (next) now = next;
    next = lightOf(hex); sweep = { x: x / innerWidth, y: y / innerHeight, p: 0 };
    wake();
  }

  // A kick: a wave on the canvas, and each panel's edge lights up as the wave reaches it.
  // At least 0.4 s apart, so nothing ever flashes more than three times a second.
  let lastKick = 0;
  function kick(v, ms) {
    if (ms - lastKick < 400) return;
    lastKick = ms;
    waves.push({ p: 0, v });
    for (const p of document.querySelectorAll('.panel')) {
      const r = p.getBoundingClientRect();
      if (r.bottom < 0 || r.top > innerHeight) continue;
      const far = Math.max(0, innerHeight - r.bottom) / innerHeight;
      p.animate([{ opacity: v }, { opacity: 0 }], { duration: 480, delay: far * 600, easing: 'ease-out', pseudoElement: '::before' });
    }
  }
  addEventListener('resize', () => draw(0), { passive: true });
  return { wrap, light, draw, kick, LIVE, busy: () => !!sweep || waves.length > 0 };
})();

// When does the kick drum hit? The song's own notes say so exactly. (Listening for it fails under a held
// 808, which keeps the low end full.) Previews and single stems have no song position, so there a jump in
// the low end counts instead. Returns how hard the kick hit since the last frame, or 0.
const kickNow = (() => {
  let kicks = [], readAt = -1e9, before = null, slow = 0;
  function read() {
    const { state, stemEvents } = window.humwave;
    const solo = state.stems.some((s) => s.solo);
    kicks = [];
    for (const s of state.stems) {
      if (s.role !== 'drums' || (solo ? !s.solo : s.muted)) continue;
      for (const e of stemEvents(s, state.project)) if (e.m === 35 || e.m === 36) kicks.push(e);
    }
  }
  return (B, ms) => {
    const jump = B - slow;
    slow += jump * 0.18;
    const player = window.humwave.player;
    if (player.mode !== 'song') { before = null; return jump > 0.07 && B > 0.3 ? Math.min(1, 0.45 + jump * 2.5) : 0; }
    if (ms - readAt > 1000) { read(); readAt = ms; } // muting or editing a stem changes the answer
    const tr = player.transport();
    if (tr.state !== 'started') return 0;
    const at = tr.getTicksAtTime(window.Tone.immediate()) / tr.PPQ; // what is heard now, not what is scheduled
    // Look back to the last frame (or to bar 1 if the song looped), but never further than 0.12 s: after a
    // stall, a late wave looks worse than none.
    const from = Math.max(at - 0.12 * tr.bpm.value / 60, before !== null && before < at ? before : -0.01);
    before = at;
    let hit = 0;
    for (const k of kicks) if (k.t > from && k.t <= at) hit = Math.max(hit, k.v);
    return hit;
  };
})();

let looping = false, lastFrame = 0, punch = 0;
function isPlaying() {
  const p = window.humwave && window.humwave.player;
  return !!(p && p.mode && p.mode !== 'stopped' && p._master);
}
const recBtnEl = document.getElementById('recBtn');
const isRecording = () => !!recBtnEl && recBtnEl.classList.contains('recording');
function liveFrame(ms) {
  if (!looping) return;
  requestAnimationFrame(liveFrame);
  const rec = isRecording();
  if (ms - lastFrame < (rec ? 62 : 29)) return;
  const dt = Math.min(0.1, (ms - lastFrame) / 1000);
  lastFrame = ms;
  const playing = isPlaying();
  let L = 0, B = 0;
  if (playing) {
    try {
      const m = window.humwave.player._master;
      const wave = m.wave.getValue();
      let s = 0;
      for (let i = 0; i < wave.length; i++) s += wave[i] * wave[i];
      L = Math.min(1, Math.sqrt(s / wave.length) * 1.8);
      const fft = m.fft.getValue(); // dB values
      const norm = (db) => Math.max(0, Math.min(1, (db + 90) / 70));
      B = norm((fft[1] + fft[2] + fft[3]) / 3);
      const edges = [1, 3, 6, 11, 20, 36, 64, 127];
      for (let k = 0; k < 7; k++) {
        let top = -140;
        for (let i = edges[k]; i < edges[k + 1]; i++) top = Math.max(top, fft[i]);
        bands[k] += (norm(top) - bands[k]) * 0.6;
      }
      const hit = kickNow(B, ms);
      if (hit && !rec) room.kick(hit, ms);
      punch = Math.max(hit, punch * 0.8);
      B = B * 0.45 + punch * 0.55; // a held bass note glows, a kick jumps
    } catch (e) { /* analysers not ready */ }
  } else { punch = 0; bands.forEach((v, k) => { bands[k] = v * 0.72; }); }
  if (rec) { // the room follows your voice, not the backing track
    const meter = document.getElementById('meterFill');
    const mic = Math.min(1, (parseFloat(meter && meter.style.width) || 0) / 100);
    B = mic; bands.forEach((v, k) => { bands[k] = v + (mic * (1 - k * 0.09) - v) * 0.5; });
  }
  lvl += (L - lvl) * (L > lvl ? 0.75 : 0.23);
  bass += (B - bass) * (B > bass ? 0.84 : 0.28);
  const rest = !playing && !rec && !room.busy() && lvl < 0.005 && bass < 0.005 && Math.max(...bands) < 0.005;
  if (rest) { lvl = bass = 0; bands.fill(0); looping = false; }
  const values = { '--lvl': lvl.toFixed(2), '--bass': bass.toFixed(2) };
  bands.forEach((v, k) => { values[`--b${k}`] = v.toFixed(2); });
  root.classList.toggle('is-playing', playing);
  liveFeed(values);
  room.draw(dt);
}
function wake() {
  if (looping || reduce.matches) return;
  looping = true;
  lastFrame = performance.now() - 33;
  requestAnimationFrame(liveFrame);
}
// The player has no "started" event to listen to here, so a light check eight times a second wakes the loop.
setInterval(() => { if (!looping && (isPlaying() || isRecording())) wake(); }, 125);

// What lights the room: the picked instrument family, or the mic while it listens.
(function roomLight() {
  const cats = document.getElementById('categories');
  if (!cats) return;
  let px = innerWidth / 2, py = innerHeight, at = -1e9;
  document.addEventListener('pointerdown', (e) => { px = e.clientX; py = e.clientY; at = performance.now(); }, true);
  const middle = (n) => { const r = n.getBoundingClientRect(); return [r.left + r.width / 2, r.top + r.height / 2]; };
  function sync() {
    if (isRecording()) { room.light(room.LIVE, ...middle(recBtnEl)); return; }
    const cat = cats.querySelector('.cat.active');
    if (!cat) return;
    const from = performance.now() - at < 1500 ? [px, py] : middle(cat);
    room.light(getComputedStyle(cat).getPropertyValue('--accent').trim(), ...from);
  }
  new MutationObserver(sync).observe(cats, { childList: true, subtree: true, attributes: true, attributeFilter: ['class'] });
  if (recBtnEl) new MutationObserver(sync).observe(recBtnEl, { attributes: true, attributeFilter: ['class'] });
  sync();

  // The panel of the next step wears the travelling light, so the eye lands on what to do next.
  const pills = [...document.querySelectorAll('.step-pill')];
  const mark = () => {
    const a = pills.find((p) => p.classList.contains('active'));
    document.querySelectorAll('.panel[data-step]').forEach((p) => p.classList.toggle('is-next', !!a && p.dataset.step === a.dataset.step));
  };
  pills.forEach((p) => new MutationObserver(mark).observe(p, { attributes: true, attributeFilter: ['class'] }));
  mark();
})();

// The room leans away from the pointer. One element moves, and only while the pointer does.
let ptrQueued = false;
window.addEventListener('pointermove', (e) => {
  if (ptrQueued || reduce.matches || e.pointerType === 'touch') return;
  ptrQueued = true;
  requestAnimationFrame(() => {
    room.wrap.style.transform = `translate3d(${((0.5 - e.clientX / innerWidth) * 36).toFixed(1)}px, ${((0.5 - e.clientY / innerHeight) * 26).toFixed(1)}px, 0)`;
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
