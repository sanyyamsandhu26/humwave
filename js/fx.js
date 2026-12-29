// Interface effects: cursor glow, bubble tooltips, click splashes, magnetic big buttons.
// Everything uses event delegation, so it works for elements the app creates later.
// Respects the system "reduce motion" setting.

const reduce = window.matchMedia('(prefers-reduced-motion: reduce)');
const CLICKABLE = 'button, .inst, .cat, [role=button], .chip, .genre-chip, .step-pill, label.check, .sec-cell';
const GLOW = '.btn, .cat, .inst, .opt, .stem, .genre-chip, .chip, .step-pill, .wand-btn, .rec-btn, .tog, .panel';
const MAGNET = '.rec-btn, .wand-btn, .btn.primary, .btn-play';
const PALETTE = ['#5ef2ff', '#b98cff', '#ff4f8b', '#ffb35c', '#4cf0a0'];

// ---------- Idea stage: compare the wand's ideas, hear them with 1 to 4, and go back to earlier rounds ----------
// main.js still owns the ideas: this reads window.humwave.rt and dresses the cards it renders into #options.
// The canvases are redrawn only while an idea plays, at 30 fps, and sleep otherwise.
(function ideaStage() {
  const box = document.getElementById('options');
  const more = document.getElementById('rerollBtn');
  if (!box || !more) return;
  const COL = ['#b98cff', '#ff4f8b', '#7d9bff', '#ffb35c'];
  const HUM = '#5ef2ff';
  const NAMES = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B'];
  const nameOf = (m) => NAMES[((Math.round(m) % 12) + 12) % 12] + (Math.floor(Math.round(m) / 12) - 1);
  const app = () => window.humwave;
  const make = (tag, cls, text) => { const n = document.createElement(tag); if (cls) n.className = cls; if (text) n.textContent = text; return n; };
  const isDrums = () => app().state.category === 'drums';
  const isEffects = () => app().state.category === 'sfx'; // their pitch only bends the effect, so no note names

  // ----- The bar -----
  const bar = make('div', 'idea-bar'); bar.hidden = true;
  const head = make('h3', '', 'Pick the idea you like');
  const tip = make('span', 'idea-tip');
  tip.innerHTML = '<kbd>1</kbd> to <kbd>4</kbd> to hear, with <kbd>Shift</kbd> to keep';
  const hum = make('span', 'idea-hum');
  hum.innerHTML = '<svg viewBox="0 0 26 12" aria-hidden="true"><path d="M1 6c3-7 5-7 8 0s5 7 8 0 5-7 8 0"/></svg>your recording';
  const rounds = make('div', 'idea-rounds');
  rounds.setAttribute('role', 'group'); rounds.setAttribute('aria-label', 'Rounds of ideas');
  bar.append(head, tip, hum, rounds);
  box.before(bar);

  let trail = [], cur = null, cards = [], focus = null;
  const context = () => { const s = app().state; return [s.instrumentId, s.genreId, s.project.key, s.project.scale].join('|'); };
  const keptIn = (r) => r.options.map((_, i) => app().state.stems.some((s) => (s.fromOption || '').startsWith(`${r.seed}:${i}:`)));

  function drawTrail() {
    const btns = trail.map((r, n) => {
      const b = make('button', 'idea-round');
      const kept = keptIn(r);
      r.options.forEach((_, i) => b.append(make('i', kept[i] ? 'kept' : '')));
      b.append(make('b', '', String(r.no)));
      const k = kept.filter(Boolean).length;
      b.setAttribute('aria-label', `Round ${r.no}${k ? `, ${k} kept` : ''}`);
      b.setAttribute('aria-pressed', String(r === cur));
      b.dataset.tip = r === cur ? `Round ${r.no}, showing now` : `Back to round ${r.no}`;
      b.onclick = () => goTo(n);
      return b;
    });
    const deal = make('button', 'idea-more');
    deal.append(make('span'), 'Deal new ideas');
    deal.onclick = () => more.click();
    const at = [...rounds.children].indexOf(document.activeElement), wasDeal = at >= 0 && at === rounds.children.length - 1;
    rounds.replaceChildren(...(trail.length > 1 ? btns : []), deal); // one round needs no way back
    if (at >= 0) (wasDeal ? deal : rounds.children[at] || deal).focus({ preventScroll: true });
  }

  async function goTo(n) {
    const a = app(), r = trail[n];
    if (!r || r === cur) return;
    if (a.rt.playingOpt !== -1) { await a.player.stop(); a.rt.playingOpt = -1; }
    if (r.ctx !== context()) { prune(); return; }
    box.style.setProperty('--from', n < trail.indexOf(cur) ? -1 : 1);
    a.rt.options = r.options; a.rt.seed = r.seed;
    box.classList.add('dealt');
    clearTimeout(goTo.t); goTo.t = setTimeout(() => box.classList.remove('dealt'), 700);
    window.dispatchEvent(new Event('resize')); // main.js re-renders the cards from rt on resize
  }
  // Earlier rounds were written for one sound, style, key and scale; drop them when that changes.
  function prune() {
    if (!cur || !app() || cur.ctx === context()) return;
    trail = [cur]; drawTrail();
  }
  ['key', 'scale'].forEach((id) => { const n = document.getElementById(id); if (n) n.addEventListener('change', () => setTimeout(prune, 0)); });

  // ----- What makes each idea different -----
  function measure(o, drums) {
    const ns = o.phrase.notes, bars = Math.max(1, o.phrase.bars);
    const on = [...new Set(ns.map((n) => Math.round(n.t * 8)))]; // strums and chords count as one hit
    const ms = ns.map((n) => n.m), avg = (f) => ns.reduce((s, n) => s + f(n), 0) / (ns.length || 1);
    return {
      stacked: ns.length > on.length * 1.3, hits: on.length, rate: on.length / bars, len: avg((n) => n.d), mid: avg((n) => n.m),
      lo: Math.min(...ms), hi: Math.max(...ms), span: Math.max(...ms) - Math.min(...ms),
      off: on.filter((t) => t % 8).length / (on.length || 1), kicks: ns.filter((n) => n.m === 35 || n.m === 36).length / bars,
      kinds: new Set(ms).size, drums,
    };
  }
  // Each label is only given to an idea that clearly beats every other one in the round; one label per idea.
  function badges(ms, drums) {
    const tests = [['rate', 1, 'Busiest', .5], ['rate', -1, 'Simplest', .5], ['off', 1, 'Most off-beat', .08]];
    if (drums) tests.push(['kicks', 1, 'Most kicks', .5], ['kinds', 1, 'Most drum sounds', 1], ['off', -1, 'Most on the beat', .08]);
    else tests.push(['span', 1, 'Widest range', 2], ['len', 1, 'Longest notes', .15], ['mid', 1, 'Highest', 1.5], ['mid', -1, 'Lowest', 1.5], ['span', -1, 'Narrowest range', 2]);
    const out = ms.map(() => '');
    if (ms.length < 2) return out;
    tests.forEach(([k, dir, label, gap]) => {
      const order = ms.map((m, i) => [m[k] * dir, i]).sort((a, b) => b[0] - a[0]);
      if (order[0][0] - order[1][0] >= gap && !out[order[0][1]]) out[order[0][1]] = label;
    });
    return out;
  }
  // How many of the recorded notes are still there: same note name, within a third of a beat.
  const keeps = (o, src) => src.filter((s) => o.phrase.notes.some((n) => Math.abs(n.t - s.t) < 0.34 && (Math.round(n.m) - Math.round(s.m)) % 12 === 0)).length;

  // ----- The lens -----
  function buildLens(card, i, o, drums, src) {
    const lens = make('div', 'idea-lens');
    const cv = document.createElement('canvas');
    cv.setAttribute('role', 'img');
    lens.append(cv);
    lens.onclick = () => card.querySelector('.row .btn').click();
    const bars = make('div', 'idea-bars'); bars.setAttribute('aria-hidden', 'true');
    for (let b = 0; b < Math.max(1, o.phrase.bars); b++) bars.append(make('i'));
    return { card, lens, cv, bars, o, drums, src, col: COL[i % 4], beats: Math.max(1, o.phrase.bars) * 4, barOn: -1 };
  }
  function layout(L) {
    const w = L.lens.clientWidth, h = L.lens.clientHeight, dpr = Math.min(2, window.devicePixelRatio || 1);
    if (!w) return false;
    L.w = w; L.h = h; L.dpr = dpr; L.cv.width = Math.round(w * dpr); L.cv.height = Math.round(h * dpr);
    const ns = L.o.phrase.notes, pad = 14;
    const x = (t) => 6 + (t / L.beats) * (w - 12);
    if (L.drums) {
      // Low drums at the bottom, cymbals at the top, one lane per sound.
      const rank = (m) => (m === 35 || m === 36 ? 0 : [37, 38, 39, 40].includes(m) ? 1 : [41, 43, 45, 47, 48, 50].includes(m) ? 2 : [42, 44, 46].includes(m) ? 3 : 4);
      const lanes = [...new Set(ns.map((n) => n.m))].sort((a, b) => rank(a) - rank(b) || a - b);
      const step = (h - pad * 2) / Math.max(1, lanes.length - 1);
      L.pts = ns.map((n) => ({ x: x(n.t), y: lanes.length > 1 ? h - pad - lanes.indexOf(n.m) * step : h / 2, t: n.t, d: 0.18, v: n.v, k: rank(n.m) }));
    } else {
      let lo = Math.min(...ns.map((n) => n.m)), hi = Math.max(...ns.map((n) => n.m));
      let ghost = [];
      if (L.src) {
        const mean = (a) => a.reduce((s, n) => s + n.m, 0) / a.length;
        const shift = Math.round((mean(ns) - mean(L.src)) / 12) * 12;
        ghost = L.src.map((n) => ({ ...n, m: n.m + shift }));
        lo = Math.min(lo, ...ghost.map((n) => n.m)); hi = Math.max(hi, ...ghost.map((n) => n.m));
      }
      if (hi - lo < 6) { const c = (hi + lo) / 2; lo = c - 3; hi = c + 3; }
      const y = (m) => h - pad - ((m - lo) / (hi - lo)) * (h - pad * 2);
      L.pts = ns.map((n) => ({ x: x(n.t), x2: Math.max(x(n.t) + 3, x(Math.min(L.beats, n.t + n.d)) - 2), y: y(n.m), t: n.t, d: n.d, v: n.v }));
      L.ghost = ghost.filter((n) => n.t < L.beats).map((n) => ({ x: x(n.t), x2: x(Math.min(L.beats, n.t + n.d)), y: y(n.m) }));
    }
    L.pts.sort((a, b) => a.t - b.t);
    L.z = L.drums ? Math.max(.45, Math.min(1, (w - 12) / L.beats / 4 / 9)) : 1; // smaller hits when 16ths sit close together
    L.dim = paint(L, false); L.lit = paint(L, true);
    return true;
  }
  function shape(c, p, L, grow = 0) {
    c.beginPath();
    if (!L.drums) { const r = 2.5 + p.v * 1.5 + grow; c.roundRect(p.x - grow, p.y - r, Math.max(r, p.x2 - p.x) + grow * 2, r * 2, r); c.fill(); return; }
    const s = (2.5 + p.v * 3) * L.z + grow;
    if (p.k === 0) c.arc(p.x, p.y, s + 1.5 * L.z, 0, 6.3);                                   // kick: a round boom
    else if (p.k === 1) { c.moveTo(p.x, p.y - s - 1); c.lineTo(p.x + s, p.y); c.lineTo(p.x, p.y + s + 1); c.lineTo(p.x - s, p.y); } // snare: a crack
    else if (p.k === 2) c.roundRect(p.x - s, p.y - s * .7, s * 2, s * 1.4, 3);          // toms: a barrel
    else if (p.k === 3) c.rect(p.x - 1 - grow / 2, p.y - s, 2 + grow, s * 2);           // hats: a tick
    else c.ellipse(p.x, p.y, s * 1.4, s * .6, -.3, 0, 6.3);                            // cymbals and percussion: a tilted disc
    c.fill();
  }
  // Both layers are painted once, off the page; frames only copy them.
  function paint(L, lit) {
    const off = document.createElement('canvas'); off.width = L.cv.width; off.height = L.cv.height;
    const c = off.getContext('2d'); c.scale(L.dpr, L.dpr);
    for (let b = 0; b <= L.beats; b += 1) { c.fillStyle = b % 4 ? 'rgba(255,255,255,.045)' : 'rgba(255,255,255,.13)'; c.fillRect(6 + (b / L.beats) * (L.w - 12), 0, 1, L.h); }
    if (L.ghost) {
      c.strokeStyle = HUM; c.globalAlpha = lit ? .8 : .5; c.lineWidth = 2; c.setLineDash([2, 4]); c.lineCap = 'round';
      L.ghost.forEach((g) => { c.beginPath(); c.moveTo(g.x, g.y); c.lineTo(g.x2, g.y); c.stroke(); });
      c.setLineDash([]);
    }
    c.globalAlpha = lit ? .55 : .3; c.strokeStyle = L.col; c.lineWidth = 1.5;
    if (!L.drums) { // the tune's path from note to note (top notes only, so chords stay readable)
      const top = []; L.pts.forEach((p) => { const q = top[top.length - 1]; if (q && p.t - q.t < .1) { if (p.y < q.y) top[top.length - 1] = p; } else top.push(p); });
      c.beginPath(); top.forEach((p, i) => { if (i) { const q = top[i - 1], mx = (q.x2 + p.x) / 2; c.bezierCurveTo(mx, q.y, mx, p.y, p.x, p.y); c.lineTo(p.x2, p.y); } else { c.moveTo(p.x, p.y); c.lineTo(p.x2, p.y); } }); c.stroke();
    }
    c.fillStyle = L.col;
    if (lit) { c.shadowColor = L.col; c.shadowBlur = 8 * L.dpr; }
    L.pts.forEach((p) => { c.globalAlpha = lit ? 1 : .45 + p.v * .4; shape(c, p, L); });
    return off;
  }
  function draw(L, beat) {
    if (!L.w && !layout(L)) return;
    const c = L.cv.getContext('2d');
    c.setTransform(1, 0, 0, 1, 0, 0); c.globalAlpha = 1;
    c.clearRect(0, 0, L.cv.width, L.cv.height);
    c.drawImage(L.dim, 0, 0);
    if (beat == null) return;
    const px = 6 + (beat / L.beats) * (L.w - 12), cut = Math.max(1, Math.round(px * L.dpr));
    c.drawImage(L.lit, 0, 0, cut, L.cv.height, 0, 0, cut, L.cv.height);
    c.scale(L.dpr, L.dpr);
    c.fillStyle = '#fff';
    L.pts.forEach((p) => { // sounding now: white hot, then cooling
      const age = beat - p.t; if (age < 0 || age > Math.max(p.d, .35)) return;
      c.globalAlpha = Math.max(.25, 1 - age / Math.max(p.d, .35)); shape(c, p, L, Math.max(0, 3 - age * 9));
    });
    c.globalAlpha = .9; c.fillRect(px, 0, 1.5, L.h);
  }

  // ----- Playback: the picture follows the sound -----
  let running = false, last = 0;
  // The transport runs ahead of the speakers by its look-ahead and the output delay.
  function heardBeat() {
    const p = app().player, pos = p.mode === 'preview' ? p.positionBeats() : null;
    if (pos == null) return null;
    const ctx = window.Tone.getContext();
    const lag = (ctx.lookAhead || 0) + (ctx.rawContext.outputLatency || 0);
    const b = pos - lag * p.transport().bpm.value / 60;
    return b >= 0 ? b : (heardBeat.looped ? b + p.loopBeats : null);
  }
  function setBar(L, n) {
    if (L.barOn === n) return;
    L.barOn = n; [...L.bars.children].forEach((b, i) => b.classList.toggle('on', i <= n));
  }
  function frame(t) {
    const a = app(), L = cards[a.rt.playingOpt];
    if (!L || !L.card.isConnected) { running = false; return; }
    requestAnimationFrame(frame);
    if (t - last < 32) return;
    last = t;
    const beat = heardBeat();
    L.card.classList.toggle('idea-loading', a.player.mode !== 'preview');
    if (beat == null) return;
    if (beat > 1) heardBeat.looped = true;
    const b = beat % L.beats;
    setBar(L, Math.floor(b / 4));
    if (!reduce.matches) draw(L, b); // with reduced motion only the bar lights step forward
  }

  // ----- Dress the cards each time main.js renders them -----
  function dress() {
    const a = app(), opts = [...box.querySelectorAll('.opt')];
    bar.hidden = !opts.length;
    if (!a || !opts.length) { cards = []; if (a) { trail = []; cur = null; } return; }
    const { rt } = a, drums = isDrums();
    if (!cur || cur.options !== rt.options) {
      const known = trail.find((r) => r.options === rt.options);
      if (known) cur = known;
      else {
        const ctx = context();
        if (cur && cur.ctx !== ctx) trail = [];
        const fits = !isEffects() && rt.source && rt.source.notes.length && (drums ? rt.sourceKind === 'beats' : rt.sourceKind === 'melody');
        cur = { options: rt.options, seed: rt.seed, ctx, no: trail.length ? trail[trail.length - 1].no + 1 : 1, src: fits ? rt.source.notes.map((n) => ({ ...n })) : null };
        trail.push(cur);
        if (trail.length > 6) trail.shift();
      }
    }
    if (!cur.info) { cur.info = rt.options.map((o) => measure(o, drums)); cur.badges = badges(cur.info, drums); }
    hum.hidden = !cur.src || drums;
    cards = opts.map((card, i) => {
      const o = rt.options[i], m = cur.info[i];
      const L = buildLens(card, i, o, drums, drums ? null : cur.src);
      card.classList.add('has-lens'); card.style.setProperty('--i', i);
      const facts = make('div', 'idea-facts');
      if (cur.badges[i]) facts.append(make('span', 'idea-badge', cur.badges[i]));
      const rate = Math.round(m.rate * 10) / 10;
      const first = Math.floor(Math.min(...o.phrase.notes.map((n) => n.t)) / 4) + 1;
      const text = isEffects() ? `${m.hits} hit${m.hits === 1 ? '' : 's'}, starting in bar ${first}` : `${rate} ${drums || m.stacked ? 'hit' : 'note'}${rate === 1 ? '' : 's'} a bar` + (drums ? '' : `, ${m.span ? `${nameOf(m.lo)} to ${nameOf(m.hi)}` : nameOf(m.lo)}`);
      facts.append(make('span', '', text));
      // Only said when it is most of them: an idea can use the tune in other ways (faster, answered, as chords).
      const same = cur.src && !drums && !m.stacked ? keeps(o, cur.src) : 0;
      if (same && same >= cur.src.length / 2) facts.append(make('span', 'idea-match', `Keeps ${same} of your ${cur.src.length} notes`));
      L.cv.setAttribute('aria-label', `Notes of ${o.title}: ${text}`);
      const key = make('span', 'idea-key', String(i + 1)); key.setAttribute('aria-hidden', 'true');
      card.querySelector('.row').before(facts, L.lens, L.bars);
      card.append(key);
      return L;
    });
    cards.forEach((L) => draw(L, null));
    drawTrail();
    if (a.player.mode !== 'preview') heardBeat.looped = false;
    if (rt.playingOpt !== -1) {
      const L = cards[rt.playingOpt];
      if (L) L.card.classList.toggle('idea-loading', a.player.mode !== 'preview');
      if (!running) { running = true; requestAnimationFrame(frame); }
    }
    // main.js replaces the buttons on every press (often more than once), which drops keyboard focus: give it back.
    if (focus && document.activeElement === document.body) {
      const b = opts[focus.i] && opts[focus.i].querySelectorAll('.row .btn')[focus.n];
      if (b) b.focus({ preventScroll: true });
    }
  }
  new MutationObserver(dress).observe(box, { childList: true });
  box.addEventListener('click', (e) => {
    const b = e.target.closest('.row .btn'); if (!b) return;
    const card = b.closest('.opt');
    focus = b === document.activeElement ? { i: [...box.children].indexOf(card), n: [...card.querySelectorAll('.row .btn')].indexOf(b) } : null;
  }, true);
  document.addEventListener('focusin', (e) => { if (!box.contains(e.target)) focus = null; });
  document.addEventListener('pointerdown', () => { focus = null; }, true);

  // ----- Keys: 1 to 4 hear or stop, with Shift they keep. Only while the cards are on screen. -----
  document.addEventListener('keydown', (e) => {
    const m = /^Digit([1-4])$/.exec(e.code);
    if (!m || e.repeat || e.ctrlKey || e.metaKey || e.altKey || !cards.length) return;
    if (e.target.closest('input, textarea, select, [contenteditable], [role=dialog]')) return;
    if (document.querySelector('.dialog-back:not([hidden])')) return;
    const r = box.getBoundingClientRect();
    if (r.bottom < 80 || r.top > window.innerHeight - 60) return;
    const L = cards[m[1] - 1]; if (!L) return;
    e.preventDefault();
    L.card.querySelectorAll('.row .btn')[e.shiftKey ? 1 : 0].click();
    const cap = cards[m[1] - 1] && cards[m[1] - 1].card.querySelector('.idea-key'); // the card may have been re-rendered
    if (cap) { cap.classList.add('down'); setTimeout(() => cap.classList.remove('down'), 160); }
  });
})();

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
