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

// ---------- Tempo pad: tap the beat in your head, and the song takes that tempo ----------
// Nothing changes until you press Use, which goes through the BPM box, so main.js still does the work.
// "Hear it" plays the song (or a click, if there is no song yet) at the tempo on the dial. The running light is
// one Web Animation whose speed follows the dial, so there is no frame loop.
(function tempoPad() {
  const box = document.getElementById('bpm');
  if (!box || !window.HTMLDialogElement) return;
  const LO = 50, HI = 220;
  const clamp = (v) => Math.max(LO, Math.min(HI, Math.round(v)));
  const app = () => window.humwave;
  const song = () => app().state.project;
  // Cool when slow, hot when fast.
  const SPEEDS = [[70, 'Slow', '#7c9cff'], [92, 'Laid back', '#5ef2ff'], [113, 'Walking pace', '#4cf0a0'], [133, 'Upbeat', '#ffd34d'], [161, 'Fast', '#ff9a4d'], [999, 'Racing', '#ff5c93']];
  const speed = (v) => SPEEDS.find((s) => v < s[0]);
  const turn = (v) => ((v - LO) / (HI - LO)) * 300 - 150; // degrees from the top
  const pt = (deg, r) => `${(Math.sin((deg * Math.PI) / 180) * r).toFixed(1)} ${(-Math.cos((deg * Math.PI) / 180) * r).toFixed(1)}`;
  const arc = (a, b, r) => `M${pt(a, r)}A${r} ${r} 0 ${b - a > 180 ? 1 : 0} 1 ${pt(b, r)}`;

  const opener = document.createElement('button');
  opener.type = 'button';
  opener.className = 'tp-open';
  opener.title = 'Tap the tempo: tap along to the tune in your head';
  opener.setAttribute('aria-label', 'Tap the tempo');
  opener.innerHTML = '<svg viewBox="-13 -13 26 26" aria-hidden="true"><circle class="wave" r="7.5"/><circle class="wave" r="11.5"/><circle class="skin" r="4"/></svg>';
  (box.closest('label') || box).after(opener);
  const dress = () => {
    const v = clamp(Number(box.value) || 100);
    opener.style.setProperty('--beat', `${(60 / v).toFixed(3)}s`);
    opener.style.setProperty('--hot', speed(v)[2]);
  };
  ['pointerenter', 'focus'].forEach((n) => opener.addEventListener(n, dress)); // main.js can set the box without an event
  box.addEventListener('change', dress);
  dress();

  let dlg, q, runner, genres, bpm = 100, taps = [], fit = null, settle = 0;

  function build() {
    dlg = document.createElement('dialog');
    dlg.className = 'tp';
    dlg.setAttribute('aria-labelledby', 'tpTitle');
    let ticks = '';
    for (let v = LO; v <= HI; v += 10) {
      const a = turn(v);
      ticks += `<path class="tp-tick" d="M${pt(a, 166)}L${pt(a, v % 20 ? 161 : 156)}"/>`;
      if (v % 20 === 0) ticks += `<text class="tp-num" x="${pt(a, 142).replace(' ', '" y="')}">${v}</text>`;
    }
    const bars = '<rect x="0" width="4" height="16" rx="1.5"/><rect class="alt" x="7" width="4" height="16" rx="1.5"/><rect x="14" width="4" height="16" rx="1.5"/><rect class="alt" x="21" width="4" height="16" rx="1.5"/>';
    dlg.innerHTML = `<div class="tp-body">
      <div class="tp-top"><h2 id="tpTitle">Tap the beat in your head</h2>
        <button type="button" class="tp-x" aria-label="Close"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 5l14 14"/><path d="M19 5L5 19"/></svg></button></div>
      <svg class="tp-dial" viewBox="-200 -200 400 380">
        <path class="tp-track" d="${arc(-150, 150, 180)}"/><path class="tp-band"/>${ticks}
        <path class="tp-grab" d="${arc(-150, 150, 180)}"/>
        <g class="tp-hand" role="slider" tabindex="0" aria-label="Tempo" aria-valuemin="${LO}" aria-valuemax="${HI}"><circle cy="-180" r="12"/></g>
        <circle class="tp-ring" r="116"/>
        ${[0, 90, 180, 270].map((a) => `<circle class="tp-lamp${a ? '' : ' one'}" cx="${pt(a, 116).replace(' ', '" cy="')}" r="6"/>`).join('')}
        <g class="tp-runner"><path d="${arc(-34, 0, 116)}"/><circle cy="-116" r="8"/></g>
        <g class="tp-pad" role="button" tabindex="0" aria-label="Tap the beat here"><circle class="skin" r="92"/><circle class="rim" r="78"/>
          <text y="-6">TAP</text><text class="tp-count" y="24"></text></g>
        <g class="tp-sparks"></g>
      </svg>
      <div class="tp-read"><button type="button" class="tp-step down" aria-label="One slower"><svg viewBox="0 0 18 18" aria-hidden="true"><path d="M3 9h12"/></svg></button>
        <div><div class="tp-val"></div><span class="tp-unit">BPM</span></div>
        <button type="button" class="tp-step up" aria-label="One faster"><svg viewBox="0 0 18 18" aria-hidden="true"><path d="M3 9h12M9 3v12"/></svg></button></div>
      <div class="tp-folds"><button type="button" class="tp-fold half"><svg viewBox="0 0 26 16" aria-hidden="true">${bars}</svg><span></span></button>
        <button type="button" class="tp-fold twice"><svg viewBox="0 0 26 16" aria-hidden="true">${bars}</svg><span></span></button></div>
      <div class="tp-foot"><p class="tp-say" role="status"></p>
      <div class="tp-acts"><button type="button" class="tp-hear"><svg viewBox="0 0 20 20" aria-hidden="true"><path d="M4 18h12"/><path class="arm" d="M10 17V2"/></svg><span>Hear it</span></button>
        <button type="button" class="tp-use"><span></span></button></div></div></div>`;
    document.body.appendChild(dlg);
    q = (s) => dlg.querySelector(s);
    wire();
  }

  // ----- Reading the taps -----
  // A straight line through all the taps of one run: its slope is the beat. A gap of about two or three beats
  // counts as missed taps, and a pause of over two seconds starts a new run.
  function tap(at) {
    const last = taps[taps.length - 1];
    if (last && at - last.at < 120) return; // one finger, counted twice
    if (!last || at - last.at > 2200) { taps = []; fit = null; }
    const gap = last && taps.length ? at - last.at : 0;
    const n = taps.length > 2 ? Math.max(1, Math.min(3, Math.round(gap / fit.beat))) : 1;
    taps.push({ at, i: taps.length ? last.i + n : 0 });
    if (taps.length > 16) taps.shift();
    if (taps.length > 1) {
      const N = taps.length, mi = taps.reduce((s, t) => s + t.i, 0) / N, ma = taps.reduce((s, t) => s + t.at, 0) / N;
      const beat = taps.reduce((s, t) => s + (t.i - mi) * (t.at - ma), 0) / taps.reduce((s, t) => s + (t.i - mi) ** 2, 0);
      const zero = ma - mi * beat;
      const off = Math.sqrt(taps.reduce((s, t) => s + (t.at - zero - t.i * beat) ** 2, 0) / Math.max(1, N - 2)) / beat;
      fit = { beat, zero, off };
      let v = 60000 / beat;
      while (v > HI) v /= 2;
      while (v < LO) v *= 2;
      set(v, { tapped: true });
      if (runner) runner.currentTime = ((((at - zero) / beat) % 4) + 4) % 4 * 1000; // the light meets your hand
    }
    sparks();
    say();
  }
  function sparks() {
    q('.tp-sparks').innerHTML = fit ? taps.map((t, k) => `<circle class="tp-spark" r="4" opacity="${(0.25 + 0.75 * ((k + 1) / taps.length)).toFixed(2)}" cx="${pt(((t.at - fit.zero) / fit.beat) * 90, 116).replace(' ', '" cy="')}"/>`).join('') : '';
    q('.tp-count').textContent = taps.length ? `${taps.length} tap${taps.length > 1 ? 's' : ''}` : 'four or more';
  }
  function dent(x, y) {
    if (reduce.matches) return;
    const r = document.createElementNS('http://www.w3.org/2000/svg', 'circle');
    r.setAttribute('class', 'tp-rip'); r.setAttribute('r', '90');
    q('.tp-pad').appendChild(r);
    const from = `translate(${x}px, ${y}px) scale(.08)`;
    r.animate([{ transform: from, opacity: 1 }, { transform: 'none', opacity: 0 }], { duration: 520, easing: 'cubic-bezier(.1,.7,.3,1)' }).onfinish = () => r.remove();
    setTimeout(() => r.remove(), 1500); // a hidden tab may never finish the animation
    q('.skin').animate([{ transform: `translate(${x * 0.05}px, ${y * 0.05}px) scale(.94)` }, { transform: 'scale(1.03)', offset: 0.5 }, { transform: 'none' }], { duration: 260, easing: 'ease-out' });
  }

  // ----- The tempo on the dial -----
  function set(v, { tapped = false } = {}) {
    bpm = clamp(v);
    if (!tapped) { taps = []; fit = null; sparks(); }
    paint();
    if (!tapped) say();
    // The sound follows at once from the dial, but waits until you stop tapping, so it never pulls at your hand.
    clearTimeout(settle);
    settle = setTimeout(follow, tapped ? 900 : 60);
  }
  function paint() {
    const [, , hot] = speed(bpm), recording = app().rt.rec !== 'idle';
    dlg.style.setProperty('--hot', hot);
    dlg.style.setProperty('--beat', `${(60 / bpm).toFixed(3)}s`);
    q('.tp-hand').style.setProperty('--turn', `${turn(bpm)}deg`);
    q('.tp-hand').setAttribute('aria-valuenow', bpm);
    q('.tp-hand').setAttribute('aria-valuetext', `${bpm} BPM, ${speed(bpm)[1]}`);
    q('.tp-val').textContent = bpm;
    if (runner) runner.playbackRate = bpm / 60;
    const half = Math.round(bpm / 2), twice = bpm * 2, [a, b] = range();
    const inside = (x) => x >= a && x <= b;
    [['.half', half, 'Half'], ['.twice', twice, 'Double']].forEach(([s, x, word]) => {
      const el = q(s);
      el.disabled = x < LO || x > HI;
      el.lastElementChild.textContent = el.disabled ? word : `${word}: ${x}`;
      el.classList.toggle('tip', !el.disabled && !inside(bpm) && inside(x));
    });
    const same = bpm === song().bpm;
    q('.tp-use').disabled = same || recording;
    q('.tp-use span').textContent = same ? `Song is at ${bpm}` : `Use ${bpm} BPM`;
  }
  const style = () => genres.genreById(app().state.genreId);
  const range = () => style().bpm;
  function say() {
    const g = style(), [a, b] = g.bpm, el = q('.tp-say');
    let head = speed(bpm)[1], body = `${g.name} is usually ${a} to ${b}.`;
    if (app().rt.rec !== 'idle') { head = 'You are recording'; body = 'Finish the take before changing the tempo.'; }
    else if (taps.length === 1) { head = 'Keep going'; body = 'Tap once on every beat.'; }
    else if (taps.length > 1 && taps.length < 4) { head = 'Keep going'; body = `About ${bpm} so far.`; }
    else {
      if (taps.length) head += fit.off < 0.035 ? ', and your taps are very even' : fit.off < 0.08 ? ', and your taps agree' : '. Your taps are uneven, so keep going';
      const tip = dlg.querySelector('.tp-fold.tip');
      if (tip) body += ` ${tip.textContent.trim().replace(':', ' is')}, which fits.`;
    }
    const b1 = document.createElement('b');
    b1.textContent = `${head}.`;
    el.replaceChildren(b1, body);
  }

  // ----- Hear it: the song, or a click when there is no song yet -----
  let mode = '', turnNo = 0, clicker = 0, synth = null, watch = 0, started = false;
  const transport = () => app().player.transport();
  function label(t) { q('.tp-hear').classList.toggle('on', !!mode); q('.tp-hear span').textContent = t || (mode ? 'Stop' : 'Hear it'); }
  function quiet(stopSong) {
    turnNo++;
    clearInterval(clicker); clearInterval(watch);
    if (synth) { const s = synth; synth = null; setTimeout(() => s.dispose(), 300); }
    if (mode === 'song' && app().player.mode === 'song') { if (stopSong) app().player.stop(); else transport().bpm.value = song().bpm; }
    mode = '';
    label();
  }
  function follow() { if (mode === 'song' && app().player.mode === 'song') transport().bpm.value = bpm; }
  function adopt() {
    mode = 'song';
    label();
    clearInterval(watch);
    watch = setInterval(() => { if (app().player.mode !== 'song') quiet(false); }, 250); // stopped from elsewhere
  }
  async function hear() {
    if (app().rt.rec !== 'idle') { say(); return; }
    const mine = ++turnNo, { player, state } = app(), T = window.Tone;
    T.start();
    started = true;
    if (state.stems.length) {
      label('Loading…');
      try { await player.playSong({ ...song(), bpm }, state.stems); } catch (e) {
        if (mine === turnNo) { quiet(true); q('.tp-say').textContent = 'The sounds could not be loaded. Check your connection and try again.'; }
        return;
      }
      if (mine !== turnNo) { if (player.mode === 'song') player.stop(); return; } // closed while it loaded
      adopt();
      follow();
      if (runner) runner.currentTime = 0;
      return;
    }
    await player.stop();
    if (mine !== turnNo) return;
    mode = 'click';
    label();
    synth = new T.Synth({ oscillator: { type: 'triangle' }, envelope: { attack: 0.001, decay: 0.06, sustain: 0, release: 0.02 } }).connect(player.master.input);
    let next = T.now() + 0.1, n = 0;
    if (runner) runner.currentTime = -0.1 * (bpm / 60) * 1000 + 4000;
    clicker = setInterval(() => {
      if (T.now() > next + 0.3) next = T.now() + 0.05; // the tab slept
      while (synth && next < T.now() + 0.15) { synth.triggerAttackRelease(n % 4 ? 1000 : 1500, 0.04, next, n % 4 ? 0.4 : 0.7); n++; next += 60 / bpm; }
    }, 30);
  }

  function wire() {
    const pad = q('.tp-pad'), dial = q('.tp-dial'), hand = q('.tp-hand'), grab = q('.tp-grab');
    const local = (e) => { const r = dial.getBoundingClientRect(), k = 400 / r.width; return [(e.clientX - r.left) * k - 200, (e.clientY - r.top) * k - 200]; };
    pad.addEventListener('pointerdown', (e) => {
      e.stopPropagation(); // the pad has its own ripple
      if (e.button) return;
      e.preventDefault();
      pad.focus({ preventScroll: true });
      const [x, y] = local(e);
      tap(e.timeStamp); dent(x, y);
    });
    pad.addEventListener('click', (e) => { if (e.detail === 0) { tap(e.timeStamp); dent(0, 0); } }); // a screen reader's press
    const drag = (e) => {
      const [x, y] = local(e);
      const a = Math.max(-150, Math.min(150, (Math.atan2(x, -y) * 180) / Math.PI));
      const v = clamp(LO + ((a + 150) / 300) * (HI - LO));
      if (v !== bpm) set(v);
    };
    grab.addEventListener('pointerdown', (e) => { if (e.button) return; e.preventDefault(); grab.setPointerCapture(e.pointerId); drag(e); dial.classList.add('drag'); });
    grab.addEventListener('pointermove', (e) => { if (dial.classList.contains('drag')) drag(e); });
    ['pointerup', 'pointercancel'].forEach((n) => grab.addEventListener(n, () => dial.classList.remove('drag')));
    q('.down').onclick = () => set(bpm - 1);
    q('.up').onclick = () => set(bpm + 1);
    q('.half').onclick = () => set(bpm / 2);
    q('.twice').onclick = () => set(bpm * 2);
    q('.tp-hear').onclick = () => { if (mode) quiet(true); else hear(); };
    q('.tp-use').onclick = () => {
      box.value = bpm;
      box.dispatchEvent(new Event('change', { bubbles: true }));
      opener.classList.remove('set'); void opener.offsetWidth; opener.classList.add('set');
      setTimeout(() => opener.classList.remove('set'), 1000);
      shut(true); // a song you are hearing carries on at its new tempo
    };
    dlg.addEventListener('keydown', (e) => {
      e.stopPropagation(); // the page's own shortcuts stay out of the window
      if (e.target === pad && (e.key === ' ' || e.key === 'Enter')) { e.preventDefault(); if (!e.repeat) { tap(e.timeStamp); dent(0, 0); } return; }
      const by = { ArrowRight: 1, ArrowUp: 1, ArrowLeft: -1, ArrowDown: -1, PageUp: 10, PageDown: -10 }[e.key];
      if (e.target === hand && by) { e.preventDefault(); set(bpm + by); }
    });
    q('.tp-x').onclick = shut;
    dlg.addEventListener('click', (e) => { if (e.target === dlg) shut(); });
    dlg.addEventListener('cancel', (e) => { e.preventDefault(); shut(); }); // Esc
  }
  function shut(keep) {
    clearTimeout(settle);
    quiet(started && keep !== true); // a song that was already playing keeps playing, at its own tempo
    if (runner) { runner.cancel(); runner = null; }
    dlg.close();
  }
  opener.onclick = async () => {
    if (!app()) return;
    genres = genres || await import('./data/genres.js');
    if (!dlg) build();
    if (dlg.open) return;
    started = false;
    bpm = clamp(song().bpm);
    dlg.showModal();
    if (!reduce.matches) runner = q('.tp-runner').animate([{ transform: 'rotate(0deg)' }, { transform: 'rotate(360deg)' }], { duration: 4000, iterations: Infinity });
    q('.tp-band').setAttribute('d', arc(turn(Math.max(LO, range()[0])), turn(Math.min(HI, range()[1])), 180));
    if (app().player.mode === 'song') {
      adopt();
      if (runner) runner.currentTime = ((app().player.positionBeats() || 0) % 4) * 1000;
    }
    set(bpm);
    q('.tp-pad').focus();
  };
})();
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
