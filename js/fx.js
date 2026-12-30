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

// ---------- Sound words: the "describe the sound" box shows what it understood ----------
// Reads the same word list the app uses, and says for each word what it changed, or why it changed nothing
// (another word or your own slider wins). The scope draws the described sound over the sound without words.
// Words are written into the text box like typing, so main.js handles them as always.
(function soundWords() {
  const $ = (id) => document.getElementById(id);
  const box = $('describe'), tags = $('swTags'), bank = $('swBank'), cv = $('swCanvas'), hear = $('swHear'), ab = $('swAb');
  if (!box || !tags || !bank || !cv || !hear || !ab) return;
  const wrap = $('soundWords'), sliders = $('sliders'), g = cv.getContext('2d');
  const FX = {
    grit: ['Grit', '#ff6a5c'], space: ['Space', '#b98cff'], energy: ['Energy', '#4cf0a0'], bright: ['Tone', '#ffd34d'],
    wah: ['Wah', '#ff8a3d'], chorus: ['Chorus', '#5ef2ff'], phaser: ['Phaser', '#ff7ad9'], delay: ['Echo', '#7c9bff'],
    lofi: ['Lo-fi', '#d9b48a'], humanize: ['Human feel', '#b6ff5c'],
  };
  const WORDS = [
    ['Clean', 'grit'], ['Overdrive', 'grit'], ['Crunchy', 'grit'], ['Fuzzy', 'grit'], ['Dark', 'bright'], ['Bright', 'bright'], ['Gentle', 'energy'], ['Punchy', 'energy'], ['Dry', 'space'],
    ['Huge', 'space'], ['Echo', 'delay'], ['Wah', 'wah'], ['Lush', 'chorus'], ['Swirly', 'phaser'], ['Dusty', 'lofi'], ['8-bit', 'lofi'], ['Loose', 'humanize'], ['Robotic', 'humanize'],
  ];
  // Words that carry no sound of their own, so they are not listed as "no effect".
  const FILLER = /^(a|an|and|the|with|of|like|in|on|to|for|but|or|my|me|i|it|its|is|very|really|bit|more|some|sound|sounds|sounding|tone|lead|guitar|bass|drums?|piano|synth|keys|strings?|vocals?|music|song|style|feel)$/i;

  let lib = null, loading = null, seen = new Set(), hits = [], plainOn = false;
  let W = 0, H = 0, running = false, last = 0, phase = 0, hover = false;
  let goal = null, base = null, now = null, cols = [FX.chorus[1]];
  let voice = null, waiting = 0, before = null;
  const app = () => window.humwave;
  const player = () => app() && app().player;
  const idle = () => !app() || app().rt.rec === 'idle';

  function load() {
    loading = loading || Promise.all([import('./data/instruments.js'), import('./data/genres.js'), import('./audio/fxchain.js')])
      .then(([ins, gen, fx]) => { lib = { words: ins.SOUND_WORDS, parse: ins.parseSoundWords, inst: ins.instrumentById, genre: gen.genreById, start: fx.DEFAULT_SOUND }; });
    return loading;
  }

  // The sound main.js gives the picked instrument, with or without the words.
  function sound(withWords) {
    const s = app().state, f = lib.genre(s.genreId).fx, i = lib.inst(s.instrumentId);
    const o = { space: f.space, energy: f.energy, bright: f.bright, lofi: f.lofi || 0 };
    if (i.cat === 'guitar' || i.cat === 'synths') o.grit = (f.grit || 0) * (i.cat === 'guitar' ? 1 : 0.5);
    if (i.cat === 'guitar') o.wah = f.wah || 0;
    return { ...lib.start, ...o, ...i.fx, ...(withWords ? lib.parse(box.value) : {}), ...s.overrides };
  }

  // ----- What the text says -----
  function read(text) {
    const covered = [], found = [], winner = {};
    lib.words.forEach((rule, n) => {
      const re = new RegExp(rule.re.source, 'gi');
      let m, word = '', pos = 0;
      while ((m = re.exec(text)) && m[0]) {
        let a = m.index, b = a + m[0].length;
        while (a > 0 && /[\w-]/.test(text[a - 1])) a--;
        while (b < text.length && /[\w-]/.test(text[b])) b++;
        covered.push([a, b]);
        if (!word) { word = text.slice(a, b); pos = a; }
      }
      if (word) Object.entries(rule.set).forEach(([key, v]) => { found.push({ id: `${n}${key}`, word: word.toLowerCase(), key, v, pos }); winner[key] = `${n}${key}`; });
    });
    const over = app().state.overrides;
    found.forEach((h) => {
      h.by = h.key in over ? 'slider' : winner[h.key] === h.id ? '' : found.find((x) => x.id === winner[h.key]).word;
    });
    const unknown = [];
    for (const m of text.matchAll(/[\p{L}\d][\p{L}\d'-]*/gu)) {
      if (!covered.some(([a, b]) => m.index >= a && m.index < b) && !FILLER.test(m[0]) && !unknown.includes(m[0].toLowerCase())) unknown.push(m[0].toLowerCase());
    }
    return { found: found.sort((a, b) => a.pos - b.pos), unknown };
  }

  function make(tag, cls, text) { const n = document.createElement(tag); if (cls) n.className = cls; if (text) n.textContent = text; return n; }
  function tagFor(h) {
    const [name, col] = FX[h.key];
    const t = make('span', `sw-tag${h.by ? ' off' : ''}${seen.has(h.id) ? '' : ' new'}`);
    t.style.setProperty('--c', col);
    t.dataset.key = h.key;
    t.append(make('b', '', h.word));
    if (h.by === 'slider') {
      t.append(`your ${name} slider decides`);
      const b = make('button', '', 'Use the word');
      b.type = 'button';
      b.onclick = () => { delete app().state.overrides[h.key]; seen.delete(h.id); write(box.value); box.focus({ preventScroll: true }); };
      t.append(b);
    } else t.append(h.by ? `${name}: “${h.by}” wins` : `${name} ${Math.round(h.v * 100)}`);
    return t;
  }

  let readTimer = 0, tagSig = null;
  function refresh() {
    if (!lib || !app()) return;
    const { found, unknown } = read(box.value);
    hits = found;
    const sig = JSON.stringify([found.map((h) => [h.id, h.word, h.by]), unknown]);
    if (sig !== tagSig) {
      const first = tagSig === null;
      tagSig = sig;
      if (first) found.forEach((h) => seen.add(h.id));
      const fresh = found.filter((h) => !seen.has(h.id) && !h.by);
      const kids = found.map(tagFor);
      if (unknown.length) kids.push(make('span', '', `No effect: ${unknown.slice(0, 4).join(', ')}${unknown.length > 4 ? '…' : ''}`));
      if (!kids.length) kids.push(make('span', '', 'Type above, or tap words below.'));
      tags.replaceChildren(...kids);
      seen = new Set(found.map((h) => h.id));
      if (fresh.length) setTimeout(() => fresh.forEach(answer), 330); // main.js re-draws the sliders after 250 ms
      clearTimeout(readTimer);
      if (!first) readTimer = setTimeout(() => { $('swRead').textContent = found.map((h) => `${h.word}: ${h.by ? 'no change' : `${FX[h.key][0]} ${Math.round(h.v * 100)}`}`).join(', '); }, 900);
    }
    bank.querySelectorAll('.sw-word').forEach((b) => b.setAttribute('aria-pressed', String(has(b.dataset.word))));
    const live = found.filter((h) => !h.by);
    cols = live.length ? [...new Set(live.map((h) => FX[h.key][1]))] : ['#5ef2ff'];
    wrap.style.setProperty('--c', cols[cols.length - 1]);
    if (!live.length) plainOn = false;
    ab.toggleAttribute('data-off', !live.length);
    ab.classList.toggle('plain', plainOn);
    ab.querySelectorAll('button').forEach((b) => { b.disabled = !live.length; b.setAttribute('aria-pressed', String((b.dataset.ab === 'plain') === plainOn)); });
    goal = sound(!plainOn);
    base = sound(false);
    if (!now || reduce.matches) now = { ...goal };
    const v = player() && player().previewVoice; // what is playing follows, as it does for a slider
    if (v && v.inst && v.inst.id === app().state.instrumentId) v.setSettings(goal);
    wake();
  }

  // A spark carries the new word to the slider it set.
  function answer(h) {
    const [name, col] = FX[h.key];
    const input = sliders.querySelector(`input[aria-label="${name}"]`);
    const to = input ? input.closest('.slider') : $('moreSound');
    const from = tags.querySelector(`[data-key="${h.key}"]:not(.off)`);
    if (!to || !from || reduce.matches) return;
    const a = from.getBoundingClientRect(), b = to.getBoundingClientRect();
    const x0 = a.left + a.width / 2, y0 = a.bottom, x1 = b.left + Math.min(40, b.width / 2), y1 = b.top + b.height / 2;
    for (let k = 0; k < 4; k++) {
      const d = make('span', 'fx-comet');
      d.style.cssText = `width:${9 - k * 2}px;height:${9 - k * 2}px;--col:${col};opacity:${1 - k * 0.2}`;
      fxLayer().appendChild(d);
      const at = (x, y) => ({ transform: `translate(${x}px, ${y}px)` });
      d.animate([at(x0, y0), at((x0 + x1) / 2 + 30, (y0 + y1) / 2), at(x1, y1)], { duration: 480, delay: k * 26, easing: 'cubic-bezier(.5,0,.7,1)', fill: 'both' });
      setTimeout(() => d.remove(), 620);
    }
    setTimeout(() => {
      to.style.setProperty('--c', col);
      to.classList.remove('sw-hit'); void to.offsetWidth; to.classList.add('sw-hit');
      setTimeout(() => to.classList.remove('sw-hit'), 900);
    }, 440);
  }

  // ----- The word bank -----
  const wordRe = (w) => new RegExp(`(^|[^\\p{L}\\d-])${w}(?![\\p{L}\\d-])`, 'iu');
  const has = (w) => wordRe(w).test(box.value);
  function write(text) { box.value = text; box.dispatchEvent(new Event('input', { bubbles: true })); }
  function without(text, w) {
    return text.replace(wordRe(w), '$1').replace(/\s*,(\s*,)+/g, ',').replace(/[\s,]+and[\s,]*$/i, '').replace(/^[\s,]+|[\s,]+$/g, '').replace(/ {2,}/g, ' ');
  }
  function go(b) { b.classList.remove('go'); void b.offsetWidth; b.classList.add('go'); }
  WORDS.forEach(([word, key]) => {
    const b = make('button', `sw-word m-${word === '8-bit' ? 'bit' : word.toLowerCase()}`);
    b.type = 'button';
    b.dataset.word = word.toLowerCase();
    b.setAttribute('aria-label', word);
    b.setAttribute('aria-pressed', 'false');
    b.style.setProperty('--c', FX[key][1]);
    const s = make('span');
    s.setAttribute('aria-hidden', 'true');
    [...word].forEach((ch, i) => { const l = make('i', '', ch); l.style.setProperty('--i', i); s.append(l); });
    if (/Fuzzy|Huge|Lush|Echo/.test(word)) s.append(make('u', '', word), make('u', '', word));
    b.append(s);
    b.addEventListener('pointerenter', () => go(b));
    b.addEventListener('focus', () => { if (b.matches(':focus-visible')) go(b); });
    b.addEventListener('click', () => {
      let t = box.value;
      if (has(b.dataset.word)) t = without(t, b.dataset.word);
      else {
        // One bank word per effect: Huge replaces Dry. Words you typed yourself stay.
        WORDS.forEach(([w, k]) => { if (k === key) t = without(t, w.toLowerCase()); });
        t = t.trim() ? `${t.replace(/[\s,]+$/, '')}, ${b.dataset.word}` : b.dataset.word;
      }
      write(t);
      go(b);
    });
    bank.append(b);
  });

  // ----- Hear it, with or without the words -----
  function setHear(state) {
    hear.classList.toggle('on', state === 'on');
    hear.classList.toggle('wait', state === 'wait');
    $('swHearText').textContent = state === 'on' ? 'Stop' : state === 'wait' ? 'Loading…' : 'Hear it';
  }
  function watch() { // runs while a sound we started loads or plays
    const p = player();
    if (waiting) {
      if (p.previewVoice && p.previewVoice !== before) { voice = p.previewVoice; before = voice; if (plainOn) voice.setSettings(goal); }
      if (voice && p.mode === 'preview') { waiting = 0; setHear('on'); wake(); } else if (performance.now() > waiting || (voice && p.previewVoice !== voice)) { waiting = 0; voice = null; setHear(''); return; }
    } else if (p.previewVoice !== voice) { voice = null; setHear(''); return; }
    setTimeout(watch, 25);
  }
  hear.addEventListener('click', () => {
    const p = player();
    if (!p || !idle() || waiting) return;
    if (voice) { p.stop(); return; }
    const row = document.querySelector('#instruments .inst.active .audition');
    if (!row) return;
    before = p.previewVoice;
    waiting = performance.now() + 30000;
    setHear('wait');
    row.click();
    watch();
  });
  ab.addEventListener('click', (e) => {
    const b = e.target.closest('[data-ab]');
    if (!b) return;
    plainOn = b.dataset.ab === 'plain';
    refresh();
  });

  // ----- The scope: one note, shaped by the real settings -----
  function size() {
    const w = cv.clientWidth, h = cv.clientHeight, d = Math.min(2, window.devicePixelRatio || 1);
    if (!w || (w === W && h === H && cv.width === Math.round(w * d))) return;
    W = w; H = h;
    cv.width = Math.round(w * d); cv.height = Math.round(h * d);
    g.setTransform(d, 0, 0, d, 0, 0);
  }
  // How loud the picture is at x (0..1): the note, its echoes, and the room it rings in.
  function level(x, s) {
    let v = 0;
    const body = 0.13 + s.energy * 0.09;
    for (let k = 0; k < 4; k++) {
      const a = k ? Math.pow(s.delay, k * 0.7) * 0.85 : 1, t = x - 0.03 - k * 0.22;
      if (a > 0.03 && t > 0) v = Math.max(v, a * Math.min(1, t / (0.05 - s.energy * 0.042)) * Math.exp(-t / body));
    }
    const t = x - 0.05;
    return (0.5 + s.energy * 0.5) * Math.max(v, t > 0 ? s.space * 0.42 * Math.min(1, t / 0.08) * Math.exp(-t / (0.08 + s.space * 0.75)) : 0);
  }
  function shape(x, s, ph) {
    if (s.lofi > 0.02) { const st = 1 / (420 - s.lofi * 330); x = Math.round(x / st) * st; }
    const p = x * 22 * Math.PI * 2 + ph + s.phaser * 2.6 * Math.sin(x * 11 + ph * 0.3);
    const open = s.bright * s.bright * (1 - s.wah * 0.7 + s.wah * 1.4 * Math.max(0, Math.sin(x * 19 + ph * 0.5)));
    let y = Math.sin(p) + open * (0.45 * Math.sin(2 * p + 0.6) + 0.4 * Math.sin(3 * p) + 0.3 * Math.sin(5 * p));
    const drive = 1 + s.grit * 9;
    y = Math.tanh(y * 0.8 * drive) / Math.tanh(1.2 * drive);
    if (s.lofi > 0.02) { const q = 9 - s.lofi * 6.5; y = Math.round(y * q) / q; }
    return y * (1 - s.wah * 0.45 + s.wah * 0.45 * Math.sin(x * 19 + ph * 0.5));
  }
  function trace(s, ph, dx, dy, colour, width, alpha) {
    g.beginPath();
    const n = Math.min(520, Math.round(W * 1.3)), mid = H / 2 - 4, amp = H * 0.4;
    for (let k = 0; k <= n; k++) {
      const x = k / n, y = mid + dy - shape(x, s, ph) * level(x, s) * amp;
      if (k) g.lineTo(x * W + dx, y); else g.moveTo(x * W + dx, y);
    }
    g.globalAlpha = alpha; g.lineWidth = width; g.strokeStyle = colour; g.stroke();
  }
  function draw() {
    size();
    if (!W || !now) return;
    g.clearRect(0, 0, W, H);
    g.lineJoin = 'round';
    const col = g.createLinearGradient(0, 0, W * 0.7, 0);
    cols.forEach((c, i) => col.addColorStop(cols.length > 1 ? i / (cols.length - 1) : 0, c));
    // The room, as light behind the note.
    g.beginPath();
    const mid = H / 2 - 4;
    for (let k = 0; k <= 60; k++) g.lineTo((k / 60) * W, mid - level(k / 60, now) * H * 0.43);
    for (let k = 60; k >= 0; k--) g.lineTo((k / 60) * W, mid + level(k / 60, now) * H * 0.43);
    g.globalAlpha = 0.08 + now.space * 0.14; g.fillStyle = col; g.fill();
    if (hits.some((h) => !h.by) && !plainOn) trace(base, 0, 0, 0, '#8b93ad', 1, 0.45);
    if (now.chorus > 0.02) {
      trace(now, phase + 0.7, -5 * now.chorus, -7 * now.chorus, '#5ef2ff', 1.2, now.chorus * 0.8);
      trace(now, phase - 0.7, 5 * now.chorus, 7 * now.chorus, '#ff7ad9', 1.2, now.chorus * 0.8);
    }
    trace(now, phase, 0, 0, plainOn ? '#aeb4cb' : col, 2, 1);
    // Human feel: beats that drift off the grid marks.
    g.fillStyle = plainOn ? '#aeb4cb' : col;
    for (let k = 0; k < 16; k++) {
      const x = ((k + 0.5) / 16) * W, off = Math.sin(k * 12.9) * now.humanize * W * 0.02;
      g.globalAlpha = 0.3; g.fillRect(x - 0.5, H - 9, 1, 6);
      g.globalAlpha = 0.9; g.beginPath(); g.arc(x + off, H - 6, 1.7, 0, 7); g.fill();
    }
    g.globalAlpha = 1;
  }
  function frame(t) {
    const sounding = !!voice && !waiting;
    if (t - last < 30) { requestAnimationFrame(frame); return; }
    const dt = Math.min(0.1, (t - last) / 1000);
    last = t;
    let moving = 0;
    Object.keys(goal).forEach((k) => {
      const d = goal[k] - now[k];
      now[k] = Math.abs(d) < 0.004 ? goal[k] : now[k] + d * Math.min(1, dt * 9);
      moving += Math.abs(goal[k] - now[k]);
    });
    if (sounding || hover) phase -= dt * (sounding ? 9 : 3);
    draw();
    if (!reduce.matches && idle() && (moving || sounding || hover)) requestAnimationFrame(frame);
    else running = false;
  }
  function wake() {
    if (!now) return;
    if (reduce.matches || !idle()) { now = { ...goal }; draw(); return; }
    if (running) return;
    running = true; last = performance.now() - 33;
    requestAnimationFrame(frame);
  }
  cv.addEventListener('pointerenter', () => { hover = true; wake(); });
  cv.addEventListener('pointerleave', () => { hover = false; });
  if (window.ResizeObserver) new ResizeObserver(wake).observe(cv);

  // main.js re-draws the sliders for a new sound, a new style, new words or a restored song.
  box.addEventListener('input', refresh);
  sliders.addEventListener('input', refresh);
  new MutationObserver(refresh).observe(sliders, { childList: true });
  load().then(function first() { if (app()) refresh(); else setTimeout(first, 50); }).catch((e) => console.warn('Sound words:', e));
})();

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
