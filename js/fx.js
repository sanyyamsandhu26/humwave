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
// ---------- Song map: a skyline of the whole song that you can play from, loop and paint ----------
// One tower per beat, stacked from the parts that sound on it, in the same columns as the pads below.
//   Click or arrow keys + Enter: play from that bar. Ring: loop one section (listening only, exports ignore it).
//   Drag across the pads: switch many sections on or off in one go (each pad's own click does the work).
// Reads window.humwave.state and wraps player.playSong so every start and restart respects the place you
// picked and the loop. Recording over the song passes startAt and is left alone.
window.addEventListener('load', function songMap() {
  const app = window.humwave;
  const headEl = document.getElementById('timelineHead');
  const stemsEl = document.getElementById('stems');
  const playBtn = document.getElementById('playSong');
  if (!app || !app.player || !headEl || !stemsEl || !playBtn) return;
  const { state, player } = app;
  const mk = (tag, cls, parent) => { const n = document.createElement(tag); n.className = cls; if (parent) parent.append(n); return n; };

  const map = document.createElement('div');
  map.className = 'timeline-head song-map';
  map.hidden = true;
  const say = mk('section', 'sm-say', map);
  const where = mk('span', 'sm-where', say);
  const hint = mk('span', 'sm-hint', say);
  const stage = mk('section', 'sm-stage', map);
  stage.tabIndex = 0;
  stage.setAttribute('role', 'slider');
  stage.setAttribute('aria-label', 'Play from a bar. Arrow keys choose, Enter plays.');
  stage.setAttribute('aria-valuemin', '1');
  const dim = mk('canvas', 'sm-dim', stage);
  const litBox = mk('span', 'sm-lit', stage);
  const lit = mk('canvas', '', litBox);
  const gate = mk('span', 'sm-gate', stage);
  const ghost = mk('span', 'sm-ghost', stage);
  const ghostText = mk('span', '', ghost);
  const head = mk('span', 'sm-head', stage);
  const bead = mk('i', '', head);
  headEl.before(map);
  headEl.classList.add('songmap-on');

  const secBeats = () => state.project.sectionBars * 4;
  const total = () => state.project.sections.length * secBeats();
  const secName = (beat) => state.project.sections[Math.floor(beat / secBeats())] || '';
  const barIn = (beat) => Math.floor((beat % secBeats()) / 4) + 1;
  const heard = () => { const solo = state.stems.some((s) => s.solo); return state.stems.filter((s) => (solo ? s.solo : !s.muted)); };
  let W = 0, H = 0, loopSec = -1, aimBar = 0, startBeat = null;

  // ----- Playing from a place, and looping -----
  let settling = false; // a restart is under way: see playSong below
  const loopOn = () => loopSec >= 0 && loopSec < state.project.sections.length;
  function applyLoop() {
    if (player.mode !== 'song' || settling) return;
    const tr = player.transport(), k = loopOn() ? loopSec : -1;
    tr.loopStart = `${(k < 0 ? 0 : k * secBeats()) * tr.PPQ}i`;
    tr.loopEnd = `${(k < 0 ? total() : (k + 1) * secBeats()) * tr.PPQ}i`;
  }
  const basePlay = player.playSong;
  player.playSong = async function playSong(project, stems, opts = {}) {
    if (opts.startAt != null) { settling = false; return basePlay.call(player, project, stems, opts); }
    let from = startBeat != null ? startBeat : opts.fromBeat || 0;
    startBeat = null;
    settling = true;
    if (loopOn() && Math.floor(from / secBeats()) !== loopSec) from = loopSec * secBeats();
    const res = await basePlay.call(player, project, stems, { ...opts, fromBeat: from });
    // Set the loop from inside the new run. Tone.js is still working through the last ticks of the old run here,
    // and an old tick beyond a shorter loop would throw away the place we just chose.
    const tr = player.transport();
    tr.scheduleOnce(() => { settling = false; applyLoop(); }, `${Math.round(from * tr.PPQ) + 12}i`);
    return res;
  };
  function playFrom(beat) {
    if (!state.stems.length) return;
    if (loopOn() && Math.floor(beat / secBeats()) !== loopSec) setLoop(-1); // you chose a place outside the loop
    startBeat = beat;
    if (player.mode === 'song') player.playSong(state.project, state.stems);
    else playBtn.click(); // the app's own start: loading state, messages and errors stay the same
    startBeat = null; // both paths read it at once; if a start was refused, forget it
    land(beat);
  }
  function setLoop(k) {
    loopSec = k;
    const now = player.mode === 'song' ? player.positionBeats() : null;
    if (k >= 0 && now != null && Math.floor((now % total()) / secBeats()) !== k) player.playSong(state.project, state.stems, { fromBeat: k * secBeats() });
    else applyLoop();
    dress();
  }

  // ----- Loop rings, gate, dimmed pads, words -----
  let rings = [];
  function buildRings() {
    const secs = state.project.sections;
    if (rings.length !== secs.length) {
      rings.forEach((r) => r.remove());
      rings = secs.map((_, k) => {
        const b = mk('button', 'sm-loop', stage);
        b.type = 'button';
        b.innerHTML = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 13a7 7 0 0 0 12.5 3.3M19 11A7 7 0 0 0 6.500 7.700"/><path d="M6 3.500v4.500h4.500M18 20.500V16h-4.500"/></svg>';
        b.style.left = `${((k + 1) / secs.length) * 100}%`;
        b.onclick = () => setLoop(loopSec === k ? -1 : k);
        return b;
      });
    }
  }
  function dress() {
    const n = state.project.sections.length, on = loopOn();
    rings.forEach((b, k) => {
      const mine = on && k === loopSec;
      b.setAttribute('aria-pressed', String(mine));
      b.setAttribute('aria-label', `Loop ${state.project.sections[k]}`);
      b.dataset.tip = mine ? 'Stop looping this section' : `Loop ${state.project.sections[k]} while you work on it`;
    });
    if (on) { gate.style.left = `${(loopSec / n) * 100}%`; gate.style.width = `${100 / n}%`; }
    gate.classList.toggle('on', on);
    lit.style.clipPath = on ? `inset(0 0 0 ${(loopSec / n) * 100}%)` : ''; // only the looped part counts as played
    stemsEl.querySelectorAll('.stem').forEach((r) => r.querySelectorAll('.sec-cell').forEach((c, k) => c.classList.toggle('sm-out', on && k !== loopSec)));
    words();
  }
  let said = '';
  function words(beat = null) {
    const secs = state.project.sections;
    let key, a, b;
    if (beat != null) { a = secName(beat); b = `bar ${barIn(beat)} of ${state.project.sectionBars}`; } else { a = 'Song map'; b = ''; }
    const list = heard();
    const sets = secs.map((_, k) => list.map((s) => (s.sections[k] ? 1 : 0)).join(''));
    const empty = sets.findIndex((s) => !s.includes('1'));
    let h;
    if (loopOn()) h = `Looping ${secs[loopSec]}. Exports still hold the whole song.`;
    else if (empty >= 0) h = `${secs[empty]} is silent. Switch a pad on below.`;
    else if (list.length > 1 && sets.every((s) => s === sets[0])) h = `Every section sounds the same. Drag across the pads to thin out the ${secs[0]}.`;
    else h = 'Click to play from any bar.';
    key = `${a}|${b}|${h}`;
    if (key === said) return;
    said = key;
    where.replaceChildren(a, ...(b ? [' ', Object.assign(document.createElement('b'), { textContent: b })] : []));
    hint.textContent = h;
  }

  // ----- The skyline -----
  // How busy each stem is on each beat, 0..1, scaled by its volume.
  function measure() {
    const beats = total(), sb = secBeats(), out = new Map(), live = new Set(heard());
    state.stems.forEach((s) => {
      const row = new Float32Array(beats);
      if (live.has(s)) {
        const len = Math.max(1, s.phrase.bars) * 4, one = new Float32Array(len);
        s.phrase.notes.forEach((n) => {
          const a = Math.max(0, Math.floor(n.t)), z = Math.min(len - 1, Math.floor(n.t + Math.max(0.05, n.d) - 0.001));
          if (a < len) one[a] += 0.16 * n.v;
          for (let i = a; i <= z; i++) one[i] = Math.max(one[i], 0.3) + 0.05 * n.v;
        });
        const vol = 0.35 + 0.8 * (s.sound.volume ?? 0.8);
        for (let b = 0; b < beats; b++) if (s.sections[Math.floor(b / sb)]) row[b] = Math.min(1, one[(b % sb) % len]) * vol;
      }
      out.set(s.id, { color: s.color, row });
    });
    return out;
  }
  let shown = new Map(), from = null, goal = new Map(), t0 = 0, sig = '', tweening = false;
  function paint(cv, data, bright) {
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    const w = Math.round(W * dpr), h = Math.round(H * dpr);
    if (cv.width !== w || cv.height !== h) { cv.width = w; cv.height = h; }
    const c = cv.getContext('2d');
    c.setTransform(dpr, 0, 0, dpr, 0, 0);
    c.clearRect(0, 0, W, H);
    const beats = total(), sb = secBeats(), bw = W / beats, gap = Math.min(3, bw * 0.28);
    for (let b = 0; b < beats; b += 4) { c.fillStyle = b % sb ? 'rgba(255,255,255,.06)' : 'rgba(255,255,255,.2)'; if (b) c.fillRect(b * bw, b % sb ? H - 10 : 0, 1, H); }
    const rows = [...data.values()];
    let top = 2.2;
    for (let b = 0; b < beats; b++) { let s = 0; rows.forEach((r) => { s += r.row[b] || 0; }); top = Math.max(top, s); }
    const unit = (H - 44) / top;
    for (let b = 0; b < beats; b++) {
      let y = H - 5;
      rows.forEach((r) => {
        const v = (r.row[b] || 0) * unit;
        if (v < 0.6) return;
        c.fillStyle = r.color;
        c.fillRect(b * bw + gap / 2, y - v, bw - gap, Math.max(1, v - 1.5));
        y -= v;
      });
      if (bright && y < H - 6) { c.fillStyle = '#fff'; c.fillRect(b * bw + gap / 2, y - 2, bw - gap, 2); }
    }
  }
  function draw(data) { paint(dim, data, false); paint(lit, data, true); }
  function tween(now) {
    const p = Math.min(1, (now - t0) / 520), beats = total();
    shown = new Map();
    new Set([...from.keys(), ...goal.keys()]).forEach((id) => {
      const a = from.get(id), z = goal.get(id), row = new Float32Array(beats);
      for (let b = 0; b < beats; b++) {
        // Towers settle from left to right, with a small overshoot.
        const q = Math.max(0, Math.min(1, p * 1.6 - (b / beats) * 0.6)), e = 1 + 2.2 * (q - 1) ** 3 + 1.2 * (q - 1) ** 2;
        const v0 = (a && a.row[b]) || 0, v1 = (z && z.row[b]) || 0;
        row[b] = Math.max(0, v0 + (v1 - v0) * e);
      }
      shown.set(id, { color: (z || a).color, row });
    });
    if (p < 1) { draw(shown); requestAnimationFrame(tween); } else { tweening = false; shown = goal; draw(goal); }
  }
  function refresh() {
    map.hidden = !state.stems.length;
    if (map.hidden) { sig = ''; shown = new Map(); loopSec = -1; return; }
    if (loopSec >= state.project.sections.length) loopSec = -1;
    buildRings();
    stage.setAttribute('aria-valuemax', String(total() / 4));
    dress();
    const w = stage.clientWidth, h = stage.clientHeight;
    const next = measure();
    const s = `${total()}|${[...next].map(([id, r]) => `${id}${r.color}${Array.from(r.row, (v) => v.toFixed(2)).join()}`).join('/')}`;
    const sized = w !== W || h !== H;
    W = w; H = h;
    if (s === sig) { if (sized && !tweening) draw(shown); return; }
    sig = s;
    goal = next;
    if (reduce.matches || document.hidden) { tweening = false; shown = goal; draw(goal); return; }
    from = shown; t0 = performance.now();
    if (!tweening) { tweening = true; requestAnimationFrame(tween); }
  }
  let queued = false;
  const later = () => { if (queued) return; queued = true; setTimeout(() => { queued = false; refresh(); }, 30); };
  new MutationObserver(later).observe(stemsEl, { childList: true });
  new MutationObserver(later).observe(headEl, { childList: true });
  stemsEl.addEventListener('input', later); // volume
  if (window.ResizeObserver) new ResizeObserver(later).observe(stage);

  // ----- Playhead: runs only while the song plays, about 30 frames a second -----
  let running = false, last = 0;
  function frame(now) {
    if (player.mode !== 'song' || map.hidden) { running = false; wake(); return; }
    requestAnimationFrame(frame);
    if (now - last < 30) return;
    last = now;
    const raw = player.positionBeats();
    if (raw == null) return;
    const pos = raw % total(), x = pos / total();
    head.style.transform = `translateX(${x * W}px)`;
    litBox.style.transform = `translateX(${(x - 1) * 100}%)`;
    lit.style.transform = `translateX(${(1 - x) * 100}%)`;
    if (!reduce.matches) { const f = 1 - (pos % 1), big = pos % 4 < 1 ? 1.1 : 0.55; bead.style.transform = `scale(${(0.7 + big * f * f * f).toFixed(3)})`; }
    words(pos);
  }
  const wake = () => {
    const on = player.mode === 'song' && !map.hidden;
    stage.classList.toggle('playing', on);
    if (!on) words(); else if (!running) { running = true; requestAnimationFrame(frame); }
  };
  new MutationObserver(wake).observe(playBtn, { attributes: true, childList: true, subtree: true });

  function land(beat) {
    if (reduce.matches || !stage.animate) return;
    const x = (beat / total()) * W;
    [-1, 1].forEach((d) => {
      const f = mk('span', 'sm-front', stage);
      const at = (px) => `translateX(${d > 0 ? px - 90 : px}px) scaleX(${d})`;
      f.animate([{ transform: at(x), opacity: 0.9 }, { transform: at(x + d * W * 0.45), opacity: 0 }], { duration: 620, easing: 'cubic-bezier(.1,.7,.3,1)' });
      setTimeout(() => f.remove(), 640);
    });
  }

  // ----- Choosing a bar: pointer and keys -----
  function aim(bar) {
    aimBar = Math.max(0, Math.min(total() / 4 - 1, bar));
    const x = (aimBar * 4) / total();
    ghost.style.transform = `translateX(${x * W}px)`;
    ghost.classList.toggle('flip', x > 0.6);
    ghostText.textContent = `${secName(aimBar * 4)}, bar ${barIn(aimBar * 4)}`;
    stage.setAttribute('aria-valuenow', String(aimBar + 1));
    stage.setAttribute('aria-valuetext', ghostText.textContent);
    stage.classList.add('aim');
  }
  const barAt = (e) => { const r = stage.getBoundingClientRect(); return Math.floor(((e.clientX - r.left) / r.width) * (total() / 4)); };
  const onRing = (e) => e.target.closest && e.target.closest('.sm-loop');
  stage.addEventListener('pointermove', (e) => { if (onRing(e)) stage.classList.remove('aim'); else aim(barAt(e)); });
  stage.addEventListener('pointerleave', () => stage.classList.remove('aim'));
  stage.addEventListener('click', (e) => { if (!onRing(e)) { aim(barAt(e)); playFrom(aimBar * 4); if (e.pointerType === 'touch') stage.classList.remove('aim'); } });
  stage.addEventListener('focus', () => { if (stage.matches(':focus-visible')) aim(aimBar); });
  stage.addEventListener('blur', () => stage.classList.remove('aim'));
  stage.addEventListener('keydown', (e) => {
    if (e.target !== stage) return;
    const bars = state.project.sectionBars;
    const to = { ArrowRight: aimBar + 1, ArrowUp: aimBar + 1, ArrowLeft: aimBar - 1, ArrowDown: aimBar - 1, PageUp: aimBar + bars, PageDown: aimBar - bars, Home: 0, End: 1e6 }[e.key];
    if (to != null) { e.preventDefault(); aim(to); } else if (e.key === 'Enter') { e.preventDefault(); playFrom(aimBar * 4); }
  });

  // ----- Painting across the pads -----
  let brush = null, swallow = false;
  const cellAt = (x, y) => { const n = document.elementFromPoint(x, y); return n && n.closest('#stems .sec-cell'); };
  const spot = (cell) => { const row = cell.closest('.stem'); return [[...stemsEl.querySelectorAll('.stem')].indexOf(row), [...row.querySelectorAll('.sec-cell')].indexOf(cell)]; };
  function dab(cell, x) {
    const [r, k] = spot(cell), id = `${r}:${k}`;
    if (brush.done.has(id)) return;
    brush.done.add(id);
    if (cell.classList.contains('on') === brush.on) return;
    brush.change.push([r, k]);
    const box = cell.getBoundingClientRect();
    const p = mk('span', `sm-pour${brush.on ? '' : ' off'}`, cell);
    p.style.setProperty('--from', x < box.left + box.width / 2 ? 'left' : 'right');
  }
  function stroke(x, y) {
    const c = cellAt(x, y);
    if (!c) return;
    if (!brush.moving) {
      if (c === brush.first) return;
      if (!brush.first.isConnected) { brush = null; return; }
      brush.moving = true;
      stemsEl.classList.add('sm-painting');
      dab(brush.first, x);
    }
    dab(c, x);
  }
  function endBrush(keep) {
    const b = brush;
    brush = null;
    stemsEl.classList.remove('sm-painting');
    stemsEl.querySelectorAll('.sm-pour').forEach((p) => p.remove());
    if (!b || !b.moving) return;
    swallow = true;
    setTimeout(() => { swallow = false; }, 0);
    if (!keep) return;
    // Each press re-draws the list, so look the pad up again every time.
    b.change.forEach(([r, k]) => {
      const row = stemsEl.querySelectorAll('.stem')[r], c = row && row.querySelectorAll('.sec-cell')[k];
      if (c && c.classList.contains('on') !== b.on) c.click();
    });
  }
  stemsEl.addEventListener('pointerdown', (e) => {
    const c = e.target.closest('.sec-cell');
    if (!c || e.button !== 0) return;
    brush = { id: e.pointerId, x: e.clientX, y: e.clientY, first: c, on: !c.classList.contains('on'), moving: false, done: new Set(), change: [] };
    if (c.hasPointerCapture && c.hasPointerCapture(e.pointerId)) c.releasePointerCapture(e.pointerId);
  });
  document.addEventListener('pointermove', (e) => {
    if (!brush || e.pointerId !== brush.id) return;
    if (!e.buttons) { endBrush(false); return; }
    // Walk the line since the last event, so a fast drag doesn't jump over a pad.
    const x0 = brush.x, y0 = brush.y, n = Math.max(1, Math.ceil(Math.hypot(e.clientX - x0, e.clientY - y0) / 12));
    brush.x = e.clientX; brush.y = e.clientY;
    for (let i = 1; i <= n && brush; i++) stroke(x0 + ((e.clientX - x0) * i) / n, y0 + ((e.clientY - y0) * i) / n);
  }, { passive: true });
  document.addEventListener('pointerup', (e) => { if (brush && e.pointerId === brush.id) endBrush(true); });
  document.addEventListener('pointercancel', (e) => { if (brush && e.pointerId === brush.id) endBrush(false); });
  document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && brush && brush.moving) endBrush(false); });
  stemsEl.addEventListener('click', (e) => { if (swallow && e.isTrusted) { e.stopPropagation(); e.preventDefault(); } }, true);

  refresh();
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
