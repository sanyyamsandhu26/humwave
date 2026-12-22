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

// ---------- Prompt panel: it reads along while you type ----------
// The words Humwave will use light up inside the text box, and six tiles show what they add up to. Nothing here
// guesses: it asks the composer's own parser (parsePrompt / blendStyle), so what lights up is what gets built.
// Tap an empty tile to add a word, tap again for another one; tap a tile you wrote yourself to select its words.
// (Imports are hoisted; they sit here, as namespaces, so this block stays in one piece.)
import * as composer from './compose.js';
import * as theory from './theory.js';
import * as sounds from './data/instruments.js';

(function promptPanel() {
  const panel = document.getElementById('promptPanel');
  const box = document.getElementById('promptText');
  const deck = document.getElementById('decoder');
  const examples = document.getElementById('promptExamples');
  const mirror = panel && panel.querySelector('.pf-mirror');
  if (!box || !deck || !mirror || !examples) return;

  const SVG = (inner) => `<svg viewBox="0 0 48 32" aria-hidden="true">${inner}</svg>`;
  const whites = [0, 2, 4, 5, 7, 9, 11], blacks = [1, 3, 6, 8, 10];
  const keys = whites.map((n, i) => `<rect data-n="${n}" x="${3 + i * 6}" y="4" width="5.4" height="24" rx="1.2"/>`).join('')
    + blacks.map((n) => `<rect class="blk" data-n="${n}" x="${3 + (whites.indexOf(n - 1) + 1) * 6 - 2}" y="4" width="3.6" height="14" rx="1"/>`).join('');
  // id, label, picture (each has its own motion in css/prompt.css), words a tap adds
  const TILES = [
    ['where', 'Part', SVG('<rect x="2" y="9" width="9" height="14" rx="2"/><rect x="13.5" y="9" width="9" height="14" rx="2"/><rect x="25" y="9" width="9" height="14" rx="2"/><rect x="36.5" y="9" width="9" height="14" rx="2"/><path class="head" d="M1 4v24"/>'), ['full instrumental', '8-bar intro', '8-bar verse', '4-bar hook']],
    ['style', 'Style', SVG('<circle cx="22" cy="16" r="13"/><g class="disc"><path d="M22 7a9 9 0 0 1 9 9M22 25a9 9 0 0 1-9-9"/><circle cx="22" cy="16" r="3.4"/></g><path class="arm" d="M42 4v11l-8 6"/>'), ['trap', 'lo-fi', 'house', 'jazz', 'synthwave', 'afrobeats']],
    ['band', 'Band', SVG('<rect data-r="drums" x="4" y="4" width="6" height="24" rx="3"/><rect data-r="bass" x="13" y="4" width="6" height="24" rx="3"/><rect data-r="chords" x="22" y="4" width="6" height="24" rx="3"/><rect data-r="melody" x="31" y="4" width="6" height="24" rx="3"/><rect data-r="sfx" x="40" y="4" width="6" height="24" rx="3"/>'), ['drums and a bassline', 'piano chords', 'a flute melody', 'a guitar riff']],
    ['tempo', 'Tempo', SVG('<path class="floor" d="M5 28h38"/><path class="arc" d="M7 26C11 2 20 2 24 26C28 2 37 2 41 26"/><g class="hop"><circle cx="24" cy="24" r="3.6"/></g>'), ['90 bpm', '120 bpm', '140 bpm', '174 bpm']],
    ['key', 'Key', SVG(keys), ['A minor', 'C major', 'F# minor', 'G major']],
    ['mood', 'Mood', SVG('<g class="rays"><path d="M24 1.5v3M24 27.5v3M9.5 16h3M35.5 16h3M13.8 5.8l2.1 2.1M32.1 24.1l2.1 2.1M13.8 26.2l2.1-2.1M32.1 7.9l2.1-2.1"/></g><mask id="pfMoon"><rect width="48" height="32" fill="#fff"/><circle class="bite" cx="24" cy="16" r="8" fill="#000"/></mask><circle class="orb" cx="24" cy="16" r="8.5" mask="url(#pfMoon)"/>'), ['dark', 'chill', 'uplifting', 'dreamy', 'funky', 'hype']],
  ];
  const tiles = {};
  TILES.forEach(([id, label, svg, adds]) => {
    const b = document.createElement('button');
    b.type = 'button';
    b.className = `pf-tile pf-${id}`;
    b.innerHTML = `<span class="pf-pic">${svg}</span><span class="pf-txt"><span class="pf-lbl">${label}</span><b class="pf-val"></b><span class="pf-sub"></span></span><span class="pf-plus" aria-hidden="true"></span>`;
    b.onclick = () => tap(id);
    deck.append(b);
    tiles[id] = { el: b, adds, next: 0, added: '', on: false, val: b.querySelector('.pf-val'), sub: b.querySelector('.pf-sub') };
  });

  deck.addEventListener('animationend', (e) => { if (e.animationName === 'pf-nope') e.target.classList.remove('nope'); });

  const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
  const EMPTY = composer.parsePrompt('');
  const read = (text) => {
    const s = composer.parsePrompt(text);
    return {
      spec: s, where: [s.section, s.bars], style: [s.genreId, s.artists.map((a) => a.id || a.label)], band: s.parts,
      tempo: s.bpm, key: [s.key, s.scale], mood: [s.mood, sounds.parseSoundWords(text)],
    };
  };

  // Which tiles did the person actually set (rather than leave to Humwave)?
  function saidIn(r, text, adding) {
    const s = r.spec;
    // An idea with no parts and no section becomes a whole song by default; naming a part tells the two apart.
    const song = s.section === 'song' && composer.parsePrompt(`${text} drums`).section === 'song';
    return {
      where: song || (!!s.section && s.section !== 'song') || !!s.bars,
      style: !!s.genreId || s.artists.length > 0,
      band: !same(s.parts, EMPTY.parts),
      tempo: !!s.bpm && !adding,
      key: s.key != null && !adding,
      mood: !same(r.mood, [EMPTY.mood, {}]),
    };
  }

  // A word belongs to a tile if leaving it out changes that tile. Words that repeat each other hide in that test,
  // so the rest are also read on their own and matched if they agree with the whole idea.
  const ORDER = ['key', 'tempo', 'where', 'style', 'band', 'mood'];
  function wordsOf(text, full, said) {
    const words = [...text.matchAll(/[^\s,.;:!?]+(?:[.:][^\s,.;:!?]+)*/g)].slice(0, 60).map((m) => ({ at: m.index, end: m.index + m[0].length, text: m[0], tile: null }));
    const roles = full.band.map((p) => p.role);
    const lower = text.toLowerCase();
    // Whole artist names, not only the part that settles who it is.
    full.spec.artists.forEach((a) => {
      const n = a.names.filter((x) => lower.includes(x)).sort((x, y) => y.length - x.length)[0];
      if (n) words.forEach((w) => { const at = lower.indexOf(n); if (w.end > at && w.at < at + n.length) w.tile = 'style'; });
    });
    words.forEach((w) => {
      if (w.tile) return;
      const r = read(`${text.slice(0, w.at)}§${text.slice(w.end)}`);
      w.tile = ORDER.find((k) => said[k] && !same(r[k], full[k])) || null;
      if (w.tile) return;
      const own = read(w.text), section = composer.parsePrompt(`${w.text} drums`).section;
      if (said.where && section && section === full.spec.section) w.tile = 'where';
      else if (said.style && own.spec.genreId && own.spec.genreId === full.spec.genreId) w.tile = 'style';
      else if (said.band && !same(own.band, EMPTY.parts) && own.band.every((p) => roles.includes(p.role))) w.tile = 'band';
      else if (said.mood && !same(own.mood, [EMPTY.mood, {}])) w.tile = 'mood';
    });
    return words;
  }

  let words = [], lastSig = '', fresh = true;
  function refresh() {
    const app = window.humwave;
    if (!app) return;
    const st = app.state;
    const text = box.value;
    // Same rule as main.js: "add", "also", "plus"... keep the current song, with its tempo and key.
    const adding = st.stems.length > 0 && /\b(add|also|plus|layer|on top|with my|to my)\b/i.test(text);
    const p = st.project;
    const sig = [text, adding, st.genreId, p.bpm, p.key, p.scale].join('|');
    if (sig === lastSig) return;
    lastSig = sig;
    const r = read(text), s = r.spec;
    const said = saidIn(r, text, adding);
    const style = composer.blendStyle(s, st.genreId);
    const bpm = adding ? p.bpm : s.bpm || Math.round((style.bpm[0] + style.bpm[1]) / 2);
    const key = adding || s.key == null ? p.key : s.key;
    const scale = adding ? p.scale : s.scale || style.scale;
    const auto = 'Humwave picks';

    const roles = [...new Set(s.parts.map((x) => x.role))];
    const NAME = { drums: 'Drums', bass: 'Bass', chords: 'Chords', melody: 'Melody', sfx: 'Effects' };
    const names = s.parts.map((x) => (x.inst === 'guitar' ? 'Guitar' : x.inst ? sounds.instrumentById(x.inst).name : NAME[x.role]));
    const moodWords = [];
    const bright = style.fx.bright == null ? 0.5 : style.fx.bright;

    const old = Object.fromEntries(ORDER.map((k) => [k, tiles[k].on]));
    words = text.trim() ? wordsOf(text, r, said) : [];
    words.forEach((w) => { if (w.tile === 'mood') moodWords.push(w.text.replace(/[^\p{L}\p{N}&'-]/gu, '')); });
    const set = (id, val, sub) => {
      const t = tiles[id];
      if (t.val.textContent !== val && !fresh && !reduce.matches) { t.val.classList.remove('flip'); void t.val.offsetWidth; t.val.classList.add('flip'); }
      t.val.textContent = val;
      t.sub.textContent = sub;
      t.on = said[id];
      t.el.classList.toggle('on', said[id]);
    };
    const barsSub = s.bars ? `${s.bars} bar${s.bars > 1 ? 's' : ''}` : '';
    set('where', s.section === 'song' ? 'Whole song' : s.section || 'Every part', said.where ? barsSub || 'You chose this' : auto);
    set('style', style.name, s.artists.length ? `Like ${s.artists.map((a) => a.label).join(' + ')}` : said.style ? 'You chose this' : 'From step 2');
    set('band', said.band ? names.slice(0, 2).join(', ') + (names.length > 2 ? ` +${names.length - 2}` : '') : 'Full band', said.band ? `${names.length} part${names.length > 1 ? 's' : ''}` : s.section === 'song' && said.where ? 'Everyone plays' : auto);
    set('tempo', `${bpm} BPM`, adding ? 'From your song' : said.tempo ? 'You chose this' : 'Fits the style');
    set('key', `${theory.NOTE_NAMES[key]} ${(theory.SCALE_LABELS[scale] || scale).toLowerCase()}`, adding ? 'From your song' : said.key ? 'You chose this' : 'Fits the style');
    set('mood', moodWords.length ? cap(moodWords.slice(0, 3).join(', ')) : said.mood ? 'Set by your words' : 'Open', said.mood ? 'You chose this' : auto);

    // The pictures show the real values.
    const segs = tiles.where.el.querySelectorAll('rect');
    ['Intro', 'Verse', 'Hook', 'Outro'].forEach((n, i) => segs[i].classList.toggle('lit', !s.section || s.section === 'song' || s.section === n));
    tiles.band.el.querySelectorAll('rect').forEach((e) => e.classList.toggle('lit', roles.includes(e.dataset.r) || (e.dataset.r === 'sfx' && s.section === 'song')));
    tiles.tempo.el.style.setProperty('--beat', `${(60 / bpm).toFixed(3)}s`);
    tiles.key.el.querySelectorAll('rect').forEach((e) => e.classList.toggle('lit', +e.dataset.n === key));
    tiles.mood.el.style.setProperty('--bite', `${4 + bright * 18}px`);
    tiles.mood.el.style.setProperty('--sun', Math.max(0, (bright - 0.4) / 0.6).toFixed(2));
    // Words the composer would ignore are not offered: a whole song always gets the full band, and an idea added
    // to a song keeps that song's tempo and key.
    tiles.band.lock = said.where && s.section === 'song' ? 'A whole song always has the full band' : '';
    tiles.tempo.lock = adding ? 'You are adding to your song, so its tempo stays' : '';
    tiles.key.lock = adding ? 'You are adding to your song, so its key stays' : '';
    Object.entries(tiles).forEach(([id, t]) => {
      t.el.classList.toggle('locked', !!t.lock);
      t.el.dataset.tip = t.lock ? t.lock : !t.on ? `Add a ${id === 'where' ? 'part of the song' : id} to your idea`
        : t.added && text.includes(t.added) ? 'Try another one' : 'Show me the words that set this';
    });

    drawMirror(text);
    if (!fresh) ORDER.filter((k) => said[k] && !old[k]).forEach(spark);
    fresh = false;
  }

  // The coloured light behind the words: a copy of the text with the same line breaks, under the real one.
  function drawMirror(text) {
    const out = [];
    let at = 0;
    words.forEach((w, i) => {
      if (!w.tile) return;
      const joined = words[i - 1] && words[i - 1].tile === w.tile; // neighbours share one light
      const gap = text.slice(at, w.at);
      if (joined) out[out.length - 1].append(gap); else out.push(gap);
      if (joined) out[out.length - 1].append(w.text);
      else {
        const m = document.createElement('mark');
        m.className = `pf-${w.tile}`;
        m.dataset.tile = w.tile;
        m.append(w.text);
        out.push(m);
      }
      at = w.end;
    });
    mirror.replaceChildren(...out, `${text.slice(at)}\u200b`);
    mirror.scrollTop = box.scrollTop;
  }

  // A newly understood word throws a spark from the text down into its tile.
  function spark(id) {
    const t = tiles[id].el;
    if (reduce.matches || document.hidden) return;
    t.classList.remove('caught'); void t.offsetWidth; t.classList.add('caught');
    const m = mirror.querySelector(`mark.pf-${id}`);
    if (!m) return;
    const a = m.getBoundingClientRect(), b = t.querySelector('.pf-pic').getBoundingClientRect();
    if (b.top > innerHeight || a.bottom < 0) return;
    const d = document.createElement('span');
    d.className = 'pf-spark';
    d.style.setProperty('--col', getComputedStyle(t).getPropertyValue('--c'));
    fxLayer().appendChild(d);
    const x0 = a.left + a.width / 2, y0 = a.bottom, x1 = b.left + b.width / 2, y1 = b.top + b.height / 2;
    d.animate([
      { transform: `translate(${x0}px, ${y0}px) scale(.4)` },
      { transform: `translate(${x0 + (x1 - x0) * 0.25}px, ${y0 + (y1 - y0) * 0.55}px) scale(1.3)`, offset: 0.45 },
      { transform: `translate(${x1}px, ${y1}px) scale(.5)` },
    ], { duration: 420, easing: 'cubic-bezier(.5,0,.3,1)', fill: 'both' });
    setTimeout(() => d.remove(), 460);
  }

  function tap(id) {
    refresh();
    const t = tiles[id];
    if (t.lock) {
      if (!reduce.matches) { t.el.classList.remove('nope'); void t.el.offsetWidth; t.el.classList.add('nope'); }
      return;
    }
    const text = box.value;
    const mine = t.added && text.includes(t.added);
    if (t.on && !mine) {
      // Written by hand: select those words, ready to type over.
      const run = [];
      words.forEach((w, i) => { if (w.tile === id && (!run.length || words[i - 1] === run[run.length - 1])) run.push(w); });
      box.focus();
      if (run.length) box.setSelectionRange(run[0].at, run[run.length - 1].end);
      return;
    }
    let word = t.adds[t.next++ % t.adds.length];
    // A whole song would drop the instruments already named, so offer a single part instead.
    if (word === 'full instrumental' && tiles.band.on) word = t.adds[t.next++ % t.adds.length];
    if (mine) box.value = text.replace(t.added, () => word);
    else box.value = text.trim() ? `${text.trimEnd().replace(/,$/, '')}, ${word}` : word;
    t.added = word;
    refresh();
  }

  let timer = 0;
  const later = (ms) => { clearTimeout(timer); timer = setTimeout(refresh, ms); };
  box.addEventListener('input', () => {
    // Keep the light under the letters at once; read the meaning when the typing pauses.
    let i = 0;
    const text = box.value;
    words = words.filter((w) => { const at = text.indexOf(w.text, i); if (at < 0) return false; w.at = at; w.end = at + w.text.length; i = w.end; return true; });
    drawMirror(text);
    later(140);
  });
  box.addEventListener('scroll', () => { mirror.scrollTop = box.scrollTop; }, { passive: true });
  examples.addEventListener('click', () => later(0));
  // Style, tempo and key can also change elsewhere on the page.
  document.addEventListener('click', () => later(60));
  document.addEventListener('change', () => later(60));

  // Pointing at a tile brightens its words, and the other way round.
  deck.addEventListener('pointerover', (e) => { const t = e.target.closest('.pf-tile'); mirror.dataset.focus = t ? t.className.match(/pf-(where|style|band|tempo|key|mood)/)[1] : ''; });
  deck.addEventListener('pointerleave', () => { mirror.dataset.focus = ''; });

  // Example cards: each idea gets its own moving picture.
  const PICS = [
    [/guitar|hendrix/i, 'string', '<path class="st s1" d="M2 7h28"/><path class="st s2" d="M2 14h28"/><path class="st s3" d="M2 21h28"/><path class="pick" d="M13 2l7 0-3.5 7z"/>'],
    [/trap|808/i, 'boom', '<circle class="r1" cx="16" cy="14" r="12"/><circle class="r2" cx="16" cy="14" r="8"/><circle class="core" cx="16" cy="14" r="4"/>'],
    [/lo-?fi|nujabes/i, 'vinyl', '<g class="spin"><circle cx="16" cy="14" r="12"/><path d="M16 6a8 8 0 0 1 8 8M16 22a8 8 0 0 1-8-8"/></g><circle class="core" cx="16" cy="14" r="2.5"/>'],
    [/edm|synth/i, 'stairs', '<path class="b1" d="M4 26v-6"/><path class="b2" d="M12 26V15"/><path class="b3" d="M20 26V10"/><path class="b4" d="M28 26V3"/>'],
    [/funk|daft/i, 'ball', '<path class="cord" d="M16 0v5"/><g class="turn"><circle cx="16" cy="15" r="10"/><path d="M6 15h20M8 9.5h16M8 20.5h16"/><path class="mer" d="M16 5c-7 6-7 14 0 20M16 5c7 6 7 14 0 20"/></g>'],
    [/cinematic|epic|zimmer/i, 'peak', '<circle class="sun" cx="16" cy="15" r="6"/><path class="hill" d="M1 26l9-13 6 8 5-6 10 11z"/>'],
  ];
  function dress() {
    examples.querySelectorAll('button:not([data-pf])').forEach((b) => {
      const text = b.textContent;
      const pic = PICS.find(([re]) => re.test(text)) || PICS[3];
      b.dataset.pf = pic[1];
      const s = document.createElement('span');
      s.className = 'pf-ex';
      s.innerHTML = `<svg viewBox="0 0 32 28" aria-hidden="true">${pic[2]}</svg>`;
      b.prepend(s);
    });
  }
  new MutationObserver(dress).observe(examples, { childList: true });
  dress();

  // Building: main.js marks the buttons "busy" while it writes the song and Play "loading" while sounds arrive.
  const build = document.getElementById('promptBuild'), play = document.getElementById('playSong');
  let until = 0, off = 0;
  function state() {
    const busy = build.classList.contains('busy');
    if (busy && !panel.classList.contains('building')) { until = performance.now() + 1100; panel.classList.add('building'); }
    if (!panel.classList.contains('building')) return;
    clearTimeout(off);
    if (busy || play.classList.contains('loading')) return;
    off = setTimeout(() => { panel.classList.remove('building'); lastSig = ''; refresh(); }, Math.max(0, until - performance.now()));
  }
  const watch = new MutationObserver(state);
  [build, play].forEach((n) => n && watch.observe(n, { attributes: true, attributeFilter: ['class'] }));

  // Nothing moves while the panel is off screen.
  if (window.IntersectionObserver) new IntersectionObserver(([e]) => panel.classList.toggle('pf-away', !e.isIntersecting)).observe(panel);

  function cap(s) { return s ? s[0].toUpperCase() + s.slice(1) : s; }
  // main.js publishes the app state once it has started.
  (function start(n) { if (window.humwave) refresh(); else if (n < 100) setTimeout(() => start(n + 1), 50); })(0);
})();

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
