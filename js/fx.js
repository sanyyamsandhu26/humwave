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

// ---------- Key wheel: see, hear and pick the song's key and mood ----------
// The top bar's Key and Scale lists are names only. This wheel lets you try a key and a mood by ear first and
// says what it would do to your notes; nothing changes until you press the button, which then uses those same
// two lists, so main.js still does all the moving. Notes sit in fifths, so keys that share most notes are
// neighbours. No frame loop: CSS moves everything, and timers light the notes as they sound.
(async function keyWheel() {
  const keySel = document.getElementById('key'), scaleSel = document.getElementById('scale');
  if (!keySel || !scaleSel || !window.HTMLDialogElement) return;
  const [T, I, F] = await Promise.all([import('./theory.js'), import('./data/instruments.js'), import('./audio/fxchain.js')]);
  const MOODS = {
    major: ['#ffd34d', 'Bright, happy'], minor: ['#7c9cff', 'Sad, serious'],
    dorian: ['#4cf0a0', 'Cool, soulful'], phrygian: ['#ff6a5e', 'Dark, tense'],
    lydian: ['#c39bff', 'Dreamy, floating'], mixolydian: ['#ffb35c', 'Easy, rootsy'],
    harmonicMinor: ['#ff6fa1', 'Dramatic'], minorPent: ['#5ef2ff', 'Simple, tough'],
    majorPent: ['#b6ff5c', 'Simple, open'], blues: ['#52aeff', 'Gritty, bluesy'],
  };
  const app = () => window.humwave;
  const isTonal = (role) => role !== 'drums' && role !== 'sfx';
  const spot = (pc) => (pc * 7) % 12; // place on the circle of fifths
  const at = (deg, r) => [Math.sin((deg * Math.PI) / 180) * r, -Math.cos((deg * Math.PI) / 180) * r];
  const pt = (deg, r) => at(deg, r).map((v) => v.toFixed(1)).join(' ');

  const opener = document.createElement('button');
  opener.type = 'button';
  opener.className = 'kw-open';
  opener.title = 'Key wheel: hear keys and moods before you pick one';
  opener.setAttribute('aria-label', 'Open the key wheel');
  opener.innerHTML = `<svg viewBox="-13 -13 26 26" aria-hidden="true">${T.NOTE_NAMES.map((_, pc) => { const [x, y] = at(spot(pc) * 30, 9.5); return `<circle data-pc="${pc}" cx="${x.toFixed(2)}" cy="${y.toFixed(2)}" r="1.9"/>`; }).join('')}</svg>`;
  scaleSel.after(opener);

  const wedge = `M${pt(-14, 190)}A190 190 0 0 1 ${pt(14, 190)}L${pt(13, 128)}A128 128 0 0 0 ${pt(-13, 128)}Z`;
  const [lx, ly] = at(0, 159);
  const dlg = document.createElement('dialog');
  dlg.className = 'kw';
  dlg.setAttribute('aria-labelledby', 'kwTitle');
  dlg.innerHTML = `<div class="kw-body">
    <div class="kw-top"><h2 id="kwTitle">Pick a home note and a mood</h2>
      <button type="button" class="kw-x" aria-label="Close"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 5l14 14"/><path d="M19 5L5 19"/></svg></button></div>
    <svg class="kw-wheel" viewBox="-204 -212 408 416" role="radiogroup" aria-label="Home note">
      <path class="kw-pin" d="M-9 -211H9L0 -196Z"/>
      <g class="kw-rotor"><path class="kw-star" pathLength="1"/>
      ${T.NOTE_NAMES.map((name, pc) => {
    const a = spot(pc) * 30, [ox, oy] = at(0, 7);
    return `<g class="kw-key" data-pc="${pc}" role="radio" aria-label="${name.replace('#', ' sharp')}" tabindex="-1" transform="rotate(${a})" style="--ox:${ox}px;--oy:${oy}px"><g class="kw-slide"><path class="seg" d="${wedge}"/><path class="flare" d="${wedge}"/><g transform="translate(${lx} ${ly}) rotate(${-a})"><text class="kw-lab">${name}</text></g></g></g>`;
  }).join('')}</g>
      <circle class="kw-hub" r="66"/><text class="kw-now" y="-9"></text><text class="kw-now-s" y="24"></text>
    </svg>
    <div class="kw-moods" role="radiogroup" aria-label="Mood">
      ${Object.keys(T.SCALES).map((s) => `<button type="button" class="kw-mood ${s}" data-scale="${s}" role="radio" tabindex="-1" style="--c:${(MOODS[s] || ['#7c9cff'])[0]}"><svg viewBox="0 0 44 36" aria-hidden="true"><g>${T.SCALES[s].map((n, i) => `<rect style="--i:${i}" x="${1 + n * 3.4}" y="${28 - n * 2.2}" width="3" height="${8 + n * 2.2}" rx="1.2"/>`).join('')}</g></svg><span><b>${T.SCALE_LABELS[s]}</b><small>${(MOODS[s] || ['', ''])[1]}</small></span></button>`).join('')}
    </div></div>
    <div class="kw-foot"><p class="kw-effect" role="status"></p>
      <button type="button" class="kw-hear"><svg viewBox="0 0 22 18" aria-hidden="true">${[0, 1, 2, 3].map((i) => `<rect style="--i:${i}" x="${i * 6}" y="0" width="4" height="18" rx="1.5"/>`).join('')}</svg><span>Hear it</span></button>
      <button type="button" class="kw-undo" hidden>Undo</button>
      <button type="button" class="kw-use"></button></div>`;
  document.body.appendChild(dlg);
  const q = (s) => dlg.querySelector(s);
  const wheel = q('.kw-wheel'), star = q('.kw-star'), hear = q('.kw-hear'), use = q('.kw-use'), undo = q('.kw-undo');
  const keys = [...dlg.querySelectorAll('.kw-key')], moods = [...dlg.querySelectorAll('.kw-mood')];

  let key = 0, scale = 'minor', rot = 0, starFor = '', justSet = false;
  const song = () => app().state.project;
  const nameOf = (k, s) => `${T.NOTE_NAMES[k]} ${T.SCALE_LABELS[s]}`;

  // The same sums main.js does: move by the shortest way, then snap to the scale if the scale changes.
  function effect() {
    const p = song();
    if (app().rt.rec !== 'idle') return 'You are recording. Finish the take before changing the key.';
    const same = p.key === key && p.scale === scale;
    if (same) return justSet ? `Done. Your song is in ${nameOf(key, scale)}.` : 'This is where your song is now. Tap any note or mood to try it.';
    let diff = T.mod(key - p.key, 12);
    if (diff > 6) diff -= 12;
    const notes = app().state.stems.filter((s) => isTonal(s.role)).flatMap((s) => s.phrase.notes);
    if (!notes.length) return `New ideas will be written in ${nameOf(key, scale)}.`;
    const by = Math.abs(diff);
    const move = diff ? `Your notes move ${diff > 0 ? 'up' : 'down'} ${by} semitone${by > 1 ? 's' : ''}` : '';
    if (p.scale === scale) return `${move}. The tune stays the same.`;
    const bent = notes.filter((n) => T.snapToScale(n.m + diff, key, scale) !== n.m + diff).length;
    const fit = !bent ? `all ${notes.length} notes already fit this mood` : `${bent} of ${notes.length} notes ${bent > 1 ? 'change' : 'changes'} to fit this mood`;
    return move ? `${move}, and ${fit}.` : `${fit[0].toUpperCase()}${fit.slice(1)}${bent ? '' : ', so nothing changes until new ideas'}.`;
  }

  function paint() {
    const p = song(), pcs = T.scalePcs(key, scale), same = p.key === key && p.scale === scale;
    dlg.style.setProperty('--mood', (MOODS[scale] || ['#7c9cff'])[0]);
    // Turn the short way round, so the wheel never spins back through everything.
    const goal = -spot(key) * 30;
    rot = goal + 360 * Math.round((rot - goal) / 360);
    wheel.style.setProperty('--rot', `${rot}deg`);
    keys.forEach((k) => {
      const pc = +k.dataset.pc, home = pc === key;
      k.classList.toggle('in', pcs.includes(pc));
      k.classList.toggle('home', home);
      k.setAttribute('aria-checked', String(home));
      k.setAttribute('tabindex', home ? '0' : '-1');
    });
    moods.forEach((m) => { const on = m.dataset.scale === scale; m.setAttribute('aria-checked', String(on)); m.tabIndex = on ? 0 : -1; });
    if (starFor !== `${key}${scale}`) {
      starFor = `${key}${scale}`;
      star.setAttribute('d', `M${pcs.map((pc) => pt(spot(pc) * 30, 120)).join('L')}Z`);
      star.classList.remove('draw'); void star.getBoundingClientRect(); star.classList.add('draw');
    }
    q('.kw-now').textContent = T.NOTE_NAMES[key];
    q('.kw-now-s').textContent = T.SCALE_LABELS[scale];
    q('.kw-effect').textContent = effect();
    use.disabled = same || app().rt.rec !== 'idle';
    use.textContent = same ? `In ${nameOf(key, scale)}` : `Use ${nameOf(key, scale)}`;
    undo.hidden = !(same && justSet);
  }

  // The dial in the top bar shows the song itself, not what is being tried.
  let dialFor = '';
  function paintDial() {
    if (!app()) return;
    const p = song(), pcs = T.scalePcs(p.key, p.scale), now = `${p.key}${p.scale}`;
    opener.style.setProperty('--mood', (MOODS[p.scale] || ['#7c9cff'])[0]);
    opener.querySelectorAll('circle').forEach((c) => { const pc = +c.dataset.pc; c.classList.toggle('in', pcs.includes(pc)); c.classList.toggle('home', pc === p.key); });
    if (dialFor && dialFor !== now) { opener.classList.remove('changed'); void opener.offsetWidth; opener.classList.add('changed'); }
    dialFor = now;
  }
  opener.addEventListener('animationend', () => opener.classList.remove('changed'));

  // ----- Sound: the scale upwards, then its home chord, on the picked instrument (piano for drums and effects) -----
  let take = 0, timers = [], tapTimer = 0;
  function quiet() {
    take++;
    clearTimeout(tapTimer);
    timers.forEach(clearTimeout);
    timers = [];
    hear.classList.remove('on');
    hear.lastElementChild.textContent = 'Hear it';
    keys.forEach((k) => k.classList.remove('sounding'));
  }
  async function sound() {
    quiet();
    if (app().rt.rec !== 'idle') return;
    const mine = take, player = app().player;
    const picked = I.instrumentById(app().state.instrumentId);
    const inst = picked && isTonal(picked.role) && picked.cat !== 'percussion' ? picked : I.instrumentById('piano_grand');
    const [lo, hi] = inst.range || [48, 84];
    let base = 60 + key - (key > 6 ? 12 : 0);
    while (base + 12 > hi && base - 12 >= lo) base -= 12;
    while (base < lo) base += 12;
    const steps = [...T.SCALES[scale], 12];
    const notes = steps.map((n, i) => ({ m: base + n, t: i * 0.5, d: 0.48, v: 0.72 }));
    const end = steps.length * 0.5 + 0.25;
    const chord = inst.role === 'bass' ? [key] : T.diatonicChord(key, T.HARMONY_FOR_SCALE[scale], 1);
    chord.forEach((pc) => notes.push({ m: base + T.mod(pc - key, 12), t: end, d: 2.4, v: 0.68 }));
    hear.classList.add('on');
    hear.lastElementChild.textContent = 'Stop';
    try {
      await player.audition(inst, { ...F.DEFAULT_SOUND, ...inst.fx }, notes, 130);
    } catch (e) {
      if (mine === take) { quiet(); q('.kw-effect').textContent = 'That sound could not be loaded. Check your connection and try again.'; }
      return;
    }
    if (mine !== take) { if (!hear.classList.contains('on') && player.mode === 'preview') player.stop(); return; } // closed while it loaded
    const beat = 60000 / 130;
    notes.forEach((n) => timers.push(setTimeout(() => {
      const k = keys.find((x) => +x.dataset.pc === T.mod(n.m, 12));
      k.classList.remove('sounding'); void k.getBoundingClientRect(); k.classList.add('sounding');
      timers.push(setTimeout(() => k.classList.remove('sounding'), n.t === end ? 900 : 200));
    }, 50 + n.t * beat)));
    timers.push(setTimeout(quiet, 50 + (end + 2.4) * beat));
  }
  // Trying a note plays it, except over a playing song: there, only Hear it may stop the song.
  function tryOut(k, s) {
    key = k; scale = s; justSet = false;
    paint();
    quiet();
    if (app().player.mode !== 'song') tapTimer = setTimeout(sound, 140);
  }

  hear.onclick = () => {
    if (hear.classList.contains('on')) { quiet(); app().player.stop(); } else sound();
  };
  use.onclick = () => {
    const p = song();
    if (app().player.mode !== 'song') { quiet(); app().player.stop(); }
    const set = (sel, v) => { sel.value = v; sel.dispatchEvent(new Event('change', { bubbles: true })); };
    if (p.key !== key) set(keySel, String(key));
    if (p.scale !== scale) set(scaleSel, scale);
    justSet = true;
    paint();
    dlg.classList.remove('locked'); void dlg.offsetWidth; dlg.classList.add('locked');
    undo.focus();
  };
  undo.onclick = () => {
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'z', ctrlKey: true, bubbles: true }));
    follow();
    keys[key].focus();
  };
  function follow() { key = song().key; scale = song().scale; justSet = false; if (dlg.open) paint(); paintDial(); }

  wheel.addEventListener('click', (e) => { const k = e.target.closest('.kw-key'); if (k) { tryOut(+k.dataset.pc, scale); k.focus({ preventScroll: true }); } });
  q('.kw-moods').addEventListener('click', (e) => { const m = e.target.closest('.kw-mood'); if (m) tryOut(key, m.dataset.scale); });
  dlg.addEventListener('keydown', (e) => {
    e.stopPropagation(); // Space and the page's other shortcuts stay out of the window
    const k = e.target.closest('.kw-key'), m = e.target.closest('.kw-mood');
    if (!k && !m) return;
    const dir = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 }[e.key];
    if (dir) {
      e.preventDefault();
      if (k) tryOut(T.mod(key + dir * 7, 12), scale); // one place round the wheel
      else tryOut(key, moods[T.mod(moods.indexOf(m) + dir, moods.length)].dataset.scale);
      dlg.querySelector(k ? '.kw-key.home' : '.kw-mood[aria-checked=true]').focus();
    } else if (k && (e.key === 'Enter' || e.key === ' ')) { e.preventDefault(); tryOut(+k.dataset.pc, scale); }
  });
  opener.onclick = () => { follow(); starFor = ''; dlg.showModal(); paint(); keys[key].focus(); };
  const shut = () => { if (hear.classList.contains('on')) app().player.stop(); quiet(); dlg.close(); };
  q('.kw-x').onclick = shut;
  dlg.addEventListener('click', (e) => { if (e.target === dlg) shut(); });
  dlg.addEventListener('cancel', (e) => { e.preventDefault(); shut(); }); // Esc

  // main.js redraws both lists after an undo, a build or an opened project; its own handlers run on change.
  let queued = false;
  const later = () => { if (queued) return; queued = true; setTimeout(() => { queued = false; if (dlg.open && justSet) paintDial(); else follow(); }, 0); };
  new MutationObserver(later).observe(keySel, { childList: true });
  keySel.addEventListener('change', later);
  scaleSel.addEventListener('change', later);
  const ready = () => (app() ? paintDial() : setTimeout(ready, 60));
  ready();
})();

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
