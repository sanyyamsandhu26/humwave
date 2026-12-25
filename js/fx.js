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

// Only the Versions window (below) uses these two.
import * as tmHistory from './history.js';
import * as tmTheory from './theory.js';

// ---------- Versions window: travel back through your song ----------
// main.js still lists, restores and deletes. This draws what is inside each version and recording, adds the
// scrubber and the big window, and says what going back would change. Every action presses main.js's own button.
(function timeMachine() {
  const byId = (id) => document.getElementById(id);
  const dialog = byId('versionsDialog'), list = byId('versionList'), takes = byId('takeList');
  const view = byId('verView'), scrub = byId('verScrub'), marks = byId('verMarks'), go = byId('verGo');
  if (!dialog || !list || !takes || !view || !scrub) return;
  const portal = view.closest('.ver-portal');
  let stops = [];      // oldest first: { v, row }; the scrubber's last step is the song as it is now
  let at = 0, shown = null, raf = 0, run = 0, retries = 0;
  let known = null;    // version ids already seen in this visit to the window, to spot a new one
  let wanted = null;   // id to stay on when the list is drawn again
  let listenTimer = 0;
  const SAME = 'Same as your song now';

  const songNow = () => { const s = window.humwave && window.humwave.state; return s ? { project: s.project, stems: s.stems } : { project: { sections: [], sectionBars: 4 }, stems: [] }; };
  const node = (tag, cls, text) => { const n = document.createElement(tag); if (cls) n.className = cls; if (text) n.textContent = text; return n; };

  // Draws a song as lanes (stems) by columns (sections) with its real notes. Always on a detached canvas:
  // writing text on one that is in the page restyles the whole page.
  function drawSong(w, h, song, labels) {
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    const cv = document.createElement('canvas');
    cv.width = Math.max(1, Math.round(w * dpr)); cv.height = Math.max(1, Math.round(h * dpr));
    const c = cv.getContext('2d');
    c.scale(dpr, dpr);
    const { stems } = song, secs = song.project.sections || [];
    const left = labels ? (w < 500 ? 78 : 132) : 3, top = labels ? 24 : 3, pad = labels ? 10 : 3;
    const colW = (w - left - pad) / Math.max(1, secs.length);
    c.textBaseline = 'middle';
    if (labels) {
      c.font = '600 12px "Segoe UI", system-ui, sans-serif'; c.fillStyle = '#aeb4cf';
      secs.forEach((s, i) => c.fillText(s, left + i * colW + 4, 13, colW - 6));
    }
    if (!stems.length) {
      if (labels) { c.textAlign = 'center'; c.font = '14px "Segoe UI", system-ui, sans-serif'; c.fillStyle = '#aeb4cf'; c.fillText('No stems in your song yet', w / 2, h / 2 + 8); }
      return cv;
    }
    const laneH = Math.min(labels ? 38 : 14, (h - top - pad) / stems.length);
    const y0 = top + (h - top - pad - laneH * stems.length) / 2;
    const beats = song.project.sectionBars * 4;
    stems.forEach((s, row) => {
      const y = y0 + row * laneH, ih = Math.max(1, laneH - (labels ? 4 : 1));
      const notes = (s.phrase && s.phrase.notes) || [];
      const loop = Math.max(1, (s.phrase && s.phrase.bars) || 1) * 4;
      const pitches = notes.map((n) => n.m);
      const lo = Math.min(...pitches), span = Math.max(1, Math.max(...pitches) - lo);
      const nh = Math.max(1, Math.min(3, ih / 5));
      const dim = s.muted ? 0.3 : 1;
      if (labels && laneH >= 9) {
        c.globalAlpha = dim; c.fillStyle = s.color;
        c.font = `${Math.min(12, Math.floor(laneH))}px "Segoe UI", system-ui, sans-serif`;
        c.fillText(s.name, 10, y + ih / 2, left - 18);
      }
      secs.forEach((_, i) => {
        const on = s.sections[i], x = left + i * colW, cw = Math.max(1, colW - (labels ? 4 : 1));
        c.fillStyle = on ? s.color : '#ffffff';
        c.globalAlpha = on ? 0.16 * dim : 0.03;
        c.fillRect(x, y, cw, ih);
        if (!on) return;
        c.globalAlpha = dim;
        for (let off = 0; off < beats; off += loop) {
          for (const n of notes) {
            const t = n.t + off;
            if (t >= beats) continue;
            const len = Math.min(n.d, beats - t);
            c.fillRect(x + (t / beats) * cw, y + 1 + (1 - (n.m - lo) / span) * Math.max(0, ih - nh - 2), Math.max(1, (len / beats) * cw - 0.5), nh);
          }
        }
      });
    });
    return cv;
  }
  function paint(cv, pic) { cv.width = pic.width; cv.height = pic.height; cv.getContext('2d').drawImage(pic, 0, 0); }

  // Travelling: the old picture rushes past and the new one arrives from the other side of time.
  function show(song, dir) {
    cancelAnimationFrame(raf);
    const w = view.clientWidth, h = view.clientHeight;
    if (!w) return;
    const next = drawSong(w, h, song, true), prev = shown;
    shown = next;
    if (!prev || !dir || reduce.matches || prev.width !== next.width || prev.height !== next.height) { paint(view, next); return; }
    const c = view.getContext('2d'), W = next.width, H = next.height;
    view.width = W; view.height = H;
    const t0 = performance.now(), D = 340;
    const layer2 = (pic, scale, alpha) => {
      if (alpha <= 0) return;
      c.globalAlpha = alpha;
      c.drawImage(pic, (W - W * scale) / 2, (H - H * scale) / 2, W * scale, H * scale);
    };
    const step = (now) => {
      const p = Math.min(1, Math.max(0, (now - t0) / D)), e = 1 - (1 - p) ** 3;
      c.globalAlpha = 1; c.clearRect(0, 0, W, H);
      // Back in time you fall inward, so the old picture grows past you; forward is the reverse.
      layer2(prev, dir < 0 ? 1 + e * 0.6 : 1 - e * 0.35, 1 - p * 1.6);
      layer2(next, dir < 0 ? 0.65 + e * 0.35 : 1.6 - e * 0.6, e);
      if (p < 1) raf = requestAnimationFrame(step);
    };
    raf = requestAnimationFrame(step);
  }

  // What would change if you went back to this version?
  function changes(old, now) {
    const out = [], names = (a) => (a.length > 3 ? `${a.length} stems` : a.map((s) => s.name).join(', '));
    const had = new Map(old.stems.map((s) => [s.id, s])), has = new Map(now.stems.map((s) => [s.id, s]));
    const back = old.stems.filter((s) => !has.has(s.id)), lose = now.stems.filter((s) => !had.has(s.id));
    if (back.length) out.push(['add', `Brings back ${names(back)}`]);
    if (lose.length) out.push(['cut', `Removes ${names(lose)}`]);
    const p = old.project, q = now.project;
    if (p.bpm !== q.bpm) out.push(['chg', `Tempo ${q.bpm} → ${p.bpm} BPM`]);
    const key = (x) => `${tmTheory.NOTE_NAMES[x.key]} ${(tmTheory.SCALE_LABELS[x.scale] || x.scale || '').toLowerCase()}`;
    if (p.key !== q.key || p.scale !== q.scale) out.push(['chg', `Key ${key(q)} → ${key(p)}`]);
    const differ = (a, b, f) => JSON.stringify(a[f]) !== JSON.stringify(b[f]);
    const edited = old.stems.filter((s) => has.has(s.id) && ['phrase', 'sound', 'sections', 'muted', 'solo'].some((f) => differ(s, has.get(s.id), f)));
    if (edited.length) out.push(['chg', `Changes ${names(edited)}`]);
    if (p.sectionBars !== q.sectionBars || differ(p, q, 'sections')) out.push(['chg', 'Different song sections']);
    if (p.name !== q.name) out.push(['', `Named "${p.name}"`]);
    if (!out.length) out.push(['', JSON.stringify(old) === JSON.stringify(now) ? SAME : 'Almost the same as your song now']);
    return out;
  }

  function travel(i, animate = true) {
    const to = Math.max(0, Math.min(stops.length, i));
    const dir = animate ? Math.sign(to - at) : 0;
    if (animate && !dir) return;
    at = to;
    scrub.value = String(to);
    const stop = stops[to], now = songNow();
    wanted = stop ? stop.v.id : null;
    stops.forEach((s, k) => { s.row.classList.toggle('at', k === to); marks.children[k].classList.toggle('at', k === to); });
    portal.classList.toggle('past', !!stop);
    const when = stop ? tmHistory.timeAgo(stop.v.time) : '';
    byId('verName').textContent = stop ? `${stop.v.label} · ${when}` : 'Your song now';
    scrub.setAttribute('aria-valuetext', stop ? `${stop.v.label}, ${when}` : 'Your song now');
    const lines = stop ? changes(stop.v.song, now) : [['', stops.length ? 'Drag the slider left to travel back' : 'Your first version will appear on this line']];
    go.hidden = !stop || lines[0][1] === SAME; // nothing to go back to
    byId('verDiff').replaceChildren(...lines.map(([k, t]) => node('span', k, t)));
    show(stop ? stop.v.song : now, dir);
  }

  const dayName = (t) => {
    const mid = (d) => new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
    const days = Math.round((mid(new Date()) - mid(new Date(t))) / 864e5);
    return days < 1 ? 'Today' : days === 1 ? 'Yesterday' : new Date(t).toLocaleDateString([], { weekday: 'long', day: 'numeric', month: 'long' });
  };

  // main.js has just drawn the rows, newest first: pair each with its stored version and dress it.
  async function dressVersions() {
    if (list.querySelector('[data-dressed]')) return; // our own additions
    const mine = ++run, rows = [...list.querySelectorAll('.ver')];
    let all = [];
    if (rows.length) { try { all = await tmHistory.listVersions(); } catch (e) { return; } }
    if (mine !== run || rows.some((r) => !r.isConnected)) return;
    const same = all.length === rows.length && rows.every((r, i) => r.querySelector('.ver-label').textContent.endsWith(all[i].label));
    if (!same) {
      // An autosave landed in between: ask main.js to draw the list again rather than show the wrong picture.
      if (retries++ < 3 && !dialog.hidden) byId('versionsBtn').click();
      return;
    }
    retries = 0;
    let day = '';
    rows.forEach((row, i) => {
      const v = all[i], d = dayName(v.time);
      row.dataset.dressed = '1';
      if (d !== day) { day = d; const h = node('div', 'ver-day', d); row.before(h); }
      const cv = node('canvas', 'ver-thumb');
      cv.setAttribute('aria-hidden', 'true');
      paint(cv, drawSong(74, 36, v.song, false));
      row.prepend(cv);
      if (known && !known.has(v.id)) row.classList.add('fresh');
    });
    const added = known && all.find((v) => !known.has(v.id));
    if (added) { wanted = added.id; list.scrollTop = 0; } // just saved: go and look at it
    known = new Set(all.map((v) => v.id));
    stops = all.map((v, i) => ({ v, row: rows[i] })).reverse();
    marks.replaceChildren(...stops.map((s, i) => {
      const m = node('i', s.v.starred ? 'named' : '');
      m.style.left = `${(i / stops.length) * 100}%`;
      return m;
    }));
    scrub.max = String(stops.length);
    scrub.disabled = !stops.length;
    byId('verOldest').textContent = stops.length ? tmHistory.timeAgo(stops[0].v.time) : '';
    const keep = stops.findIndex((s) => s.v.id === wanted);
    travel(keep < 0 ? stops.length : keep, false);
  }

  async function dressTakes() {
    const rows = [...takes.querySelectorAll('.ver:not([data-dressed])')];
    if (!rows.length) return;
    let all;
    try { all = await tmHistory.listTakes(); } catch (e) { return; }
    if (all.length !== rows.length) return; // a take was just added; its row comes with the next drawing
    rows.forEach((row, i) => {
      if (!row.isConnected || row.dataset.dressed) return;
      const t = all[i], pcm = new Int16Array(t.pcm);
      row.dataset.dressed = '1';
      row.style.setProperty('--len', `${(t.length / t.sr).toFixed(2)}s`);
      const box = node('div', 'ver-wave'), cv = node('canvas');
      box.setAttribute('aria-hidden', 'true');
      cv.width = 192; cv.height = 72;
      const c = cv.getContext('2d'), N = 48, size = Math.max(1, Math.floor(pcm.length / N));
      const peaks = Array.from({ length: N }, (_, k) => {
        let m = 0;
        for (let j = k * size, end = Math.min(pcm.length, j + size), hop = Math.max(1, size >> 7); j < end; j += hop) m = Math.max(m, Math.abs(pcm[j]));
        return m;
      });
      const top = Math.max(1, ...peaks);
      c.fillStyle = t.kind === 'beats' ? '#ff4f8b' : '#5ef2ff';
      peaks.forEach((p, k) => { const bh = Math.max(3, (p / top) * 60); c.fillRect(k * 4, 36 - bh / 2, 2.6, bh); });
      box.append(cv);
      row.prepend(box);
      row.dataset.ms = String((t.length / t.sr) * 1000);
      // main.js writes these as bare symbols; give screen readers words.
      row.querySelectorAll('.tog').forEach((b, k) => b.setAttribute('aria-label', ['Listen', 'Use this take again', 'Download as WAV'][k]));
    });
  }
  function stopListening() {
    clearTimeout(listenTimer);
    takes.querySelectorAll('.listening').forEach((r) => r.classList.remove('listening'));
  }

  new MutationObserver(dressVersions).observe(list, { childList: true });
  new MutationObserver(dressTakes).observe(takes, { childList: true });
  scrub.addEventListener('input', () => {
    travel(+scrub.value);
    // Scroll the list only, never the whole window: the picture has to stay in view.
    const row = stops[at] && stops[at].row;
    if (row && list.scrollHeight > list.clientHeight + 1) list.scrollTop = row.offsetTop - list.offsetTop - (list.clientHeight - row.offsetHeight) / 2;
  });
  list.addEventListener('click', (e) => {
    const row = e.target.closest('.ver');
    const i = stops.findIndex((s) => s.row === row);
    if (i >= 0 && !e.target.closest('button')) travel(i);
  });
  // Capture: main.js removes the row (or closes the window) as soon as its own handler runs.
  list.addEventListener('click', (e) => {
    const b = e.target.closest('button'), row = b && b.closest('.ver');
    if (!row || reduce.matches) return;
    const L = fxLayer();
    if (b.classList.contains('tog')) {
      const r = row.getBoundingClientRect(), g = row.cloneNode(true);
      const from = row.querySelector('.ver-thumb'), to = g.querySelector('.ver-thumb');
      if (from && to) to.getContext('2d').drawImage(from, 0, 0);
      g.classList.add('ver-ghost');
      g.style.cssText += `;left:${r.left}px;top:${r.top}px;width:${r.width}px`;
      L.append(g);
      setTimeout(() => g.remove(), 600);
    } else {
      const r = view.getBoundingClientRect();
      for (let k = 0; k < 4; k++) {
        const w = node('span', 'ver-warp');
        w.style.cssText = `left:${r.left + r.width / 2}px;top:${r.top + r.height / 2}px;animation-delay:${k * 90}ms`;
        L.append(w);
        setTimeout(() => w.remove(), 1200);
      }
    }
  }, true);
  go.addEventListener('click', () => { const s = stops[at]; if (s) s.row.querySelector('button.btn').click(); });
  takes.addEventListener('click', (e) => {
    const b = e.target.closest('.tog'), row = b && b.closest('.ver');
    if (!row || b !== row.querySelector('.tog')) return; // the first button is Listen
    stopListening();
    void row.offsetWidth;
    row.classList.add('listening');
    listenTimer = setTimeout(stopListening, +row.dataset.ms || 0);
  });
  dialog.addEventListener('animationend', (e) => { if (e.animationName === 'ver-land') e.target.classList.remove('fresh'); });

  // Opening always starts at "now"; Esc closes and hands the keyboard back to the button that opened it.
  let open = !dialog.hidden;
  new MutationObserver(() => {
    if (open === !dialog.hidden) return;
    open = !dialog.hidden;
    if (!open) { cancelAnimationFrame(raf); stopListening(); return; }
    known = null; wanted = null; shown = null; retries = 0;
    dialog.firstElementChild.scrollTop = 0; list.scrollTop = 0;
    travel(stops.length, false);
    scrub.focus({ preventScroll: true });
  }).observe(dialog, { attributes: true, attributeFilter: ['hidden'] });
  document.addEventListener('keydown', (e) => {
    if (e.key !== 'Escape' || dialog.hidden) return;
    byId('versionsClose').click();
    byId('versionsBtn').focus();
  });
  // Redraw when the picture gets a new size (window resized, phone turned).
  new ResizeObserver(() => {
    if (shown && view.clientWidth && Math.abs(shown.width - view.clientWidth * Math.min(2, window.devicePixelRatio || 1)) > 1) travel(at, false);
  }).observe(view);
})();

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
