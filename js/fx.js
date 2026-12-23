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

// ---------- Spotlight: step 1's instrument list, drawn ----------
// Every instrument gets a picture whose moving part does what the real one does (the bow glides, the slide
// slides, the valve dips). A spotlight above the list shows the instrument you point at, else the one that is
// sounding, else the one you picked: its picture, what it plays, its real note range and one big Hear it button.
// It only reads the rows main.js draws and the player's state; every click still goes to main.js's own buttons.
import { INSTRUMENTS } from './data/instruments.js';

// Pictures, 48 x 48, drawn with lines. A class starting with "m-" marks the part that moves (see spotlight.css).
const line = (d, k = '') => `<path d="${d}"${k && ` class="${k}"`}/>`;
const dot = (x, y, r, k = '') => `<circle cx="${x}" cy="${y}" r="${r}"${k && ` class="${k}"`}/>`;
const box = (x, y, w, h, r = 2, k = '', i = 0) => `<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="${r}"${k && ` class="${k}"`}${i ? ` style="--i:${i}"` : ''}/>`;
const part = (k, inner) => `<g class="${k}">${inner}</g>`;
const each = (n, f) => Array.from({ length: n }, (_, i) => f(i)).join('');
const tooth = (y, h, w = 12) => `M-24 ${y}` + each(8, () => `l${w} ${-h}v${h}`);
const FIDDLE = 'M24 6v8M24 14c-6-1-8 3-8 7 0 3 2 4 2 6s-4 3-4 8c0 6 5 9 10 9s10-3 10-9c0-5-4-6-4-8s2-3 2-6c0-4-2-8-8-7zM20 31v4M28 31v4M22 5c0-3 4-3 4 0s-4 3-4 0z';
const GUITAR = 'M31 17L42 6M28 19c-4-5-11-1-11 4-7-1-12 6-9 12s12 9 18 3c3-3 3-6 3-8 5 0 7-7 3-10z';
const PICTURE = {
  pads: () => box(6, 6, 36, 36, 5) + each(9, (i) => box(11 + (i % 3) * 9.5, 11 + Math.floor(i / 3) * 9.5, 7, 7, 1.5, 'm-pad', i + 1)),
  machine: () => box(4, 12, 40, 25, 4) + dot(12, 20, 3) + dot(22, 20, 3) + line('M30 18h9M30 22h6') + each(6, (i) => box(8 + i * 5.6, 28, 3.6, 5, 1, 'm-step', i + 1)),
  kit: () => dot(24, 31, 10) + dot(24, 31, 3, 'm-kick') + line('M5 16l13-3', 'm-cym') + line('M12 15v26M36 17v24') + line('M30 16l13 2', 'm-cym2') + line('M20 4l8 13', 'm-stick'),
  conga: () => line('M8 14c0 10 2 20 4 27h8c2-7 4-17 4-27M27 18c0 8 1 16 3 23h8c2-7 3-15 3-23') + part('m-skin', '<ellipse cx="16" cy="13" rx="8" ry="3"/>') + part('m-skin late', '<ellipse cx="34" cy="17" rx="7" ry="2.6"/>'),
  cowbell: () => part('m-clang', line('M18 12h12l6 26H12zM20 12c0-6 8-6 8 0')) + line('M4 20l5 2M5 30h4M44 20l-5 2M43 30h-4', 'm-spark'),
  taiko: () => line('M7 21c-3 6-2 14 2 20h30c4-6 5-14 2-20M9 27l2 .1M37 27h2M9 36h2M37 36h2') + part('m-skin', '<ellipse cx="24" cy="21" rx="17" ry="5"/>') + line('M8 4l12 12', 'm-mal-l') + line('M40 4L28 16', 'm-mal-r'),
  cassette: () => box(4, 11, 40, 27, 4) + line('M14 38l3-7h14l3 7') + part('m-reel', dot(16, 22, 4.5) + line('M16 17.5v9M11.5 22h9')) + part('m-reel', dot(32, 22, 4.5) + line('M32 17.5v9M27.5 22h9')),
  phones: () => line('M8 28v-4a16 16 0 0 1 32 0v4') + box(5, 27, 9, 14, 4, 'm-cone') + box(34, 27, 9, 14, 4, 'm-cone late') + line('M20 28l4-4 4 4M20 35l4-4 4 4', 'm-spark'),
  w808: () => line('M2 24C6-4 10-4 14 24s8 22 12 0 7-13 10 0 6 6 10 0', 'm-boom'),
  sub: () => line('M-24 24' + each(4, () => 'c6-20 12-20 12 0s6 20 12 0'), 'm-scan slow'),
  reese: () => line('M-24 24' + each(8, () => 'l6-13 6 13'), 'm-scan') + line('M-24 28' + each(8, () => 'l6 12 6-12'), 'm-scan back'),
  acid: () => line('M3 36h8l4-26 4 34 4-26 4 22 3-14 3 10h12', 'm-squelch'),
  synthbass: () => line(tooth(34, 20, 12), 'm-scan'),
  supersaw: () => line(tooth(30, 14), 'm-spread up') + line(tooth(31, 14)) + line(tooth(32, 14), 'm-spread down'),
  saw: () => line(tooth(34, 22, 24), 'm-scan'),
  square: () => line('M-24 34' + each(5, () => 'v-20h12v20h12'), 'm-scan steps'),
  pluck: () => line('M4 24q2-36 5 0t5 0 5 0M19 24q2-18 4 0t4 0 4 0M31 24q2-7 4 0t4 0 5 0', 'm-pluckwave'),
  chip: () => part('m-pixel', '<path class="fill" d="M14 10h4v4h12v-4h4v4h4v6h4v12h-4v-6h-2v8h-6v4h-4v-4h-4v4h-4v-4h-6v-8h-2v6H6V20h4v-6h4z"/><path class="hole" d="M16 20h4v4h-4zM28 20h4v4h-4z"/>'),
  bell: () => part('m-swing', line('M24 7c-9 0-9 14-14 24h28C33 21 33 7 24 7zM24 7V3')) + dot(24, 36, 3, 'm-clapper'),
  cloud: () => line('M4 34c8-14 12-14 20-4s12 8 20-4', 'm-drift a') + line('M4 26c8-14 12-14 20-4s12 8 20-4', 'm-drift b') + line('M4 18c8-14 12-14 20-4s12 8 20-4', 'm-drift c'),
  halo: () => part('m-halo', '<ellipse cx="24" cy="13" rx="15" ry="5"/>') + dot(24, 30, 8) + line('M24 42v3M10 30H7M41 30h-3', 'm-spark'),
  grand: () => line('M5 27V13c0-6 9-8 14-4 6 5 9 4 15 8 5 3 9 6 9 10z', 'm-lid') + line('M5 27h38v7H5zM9 34v8M39 34v8') + each(6, (i) => line(`M${11 + i * 5.4} 28v5`, `m-key k${i % 3}`)),
  keys: () => box(4, 12, 40, 24, 3) + each(4, (i) => line(`M${12 + i * 8} 26v10`)) + each(5, (i) => `<rect class="fill m-key k${i % 3}" x="${9.5 + i * 7}" y="12" width="4.4" height="13" rx="1"/>`),
  tine: () => box(4, 30, 40, 9, 3) + each(5, (i) => line(`M${10 + i * 7} 30V${10 + i * 3}`, `m-tine k${i % 3}`)),
  organ: () => each(5, (i) => box(6 + i * 7.6, [16, 10, 5, 10, 16][i], 5, [22, 28, 33, 28, 22][i], 2.5)) + each(5, (i) => dot(8.5 + i * 7.6, [11, 5, 1, 5, 11][i], 1.4, `m-steam k${i % 3}`)) + line('M4 42h40'),
  drawbar: () => box(4, 6, 40, 9, 2) + each(5, (i) => part(`m-draw k${i % 3}`, line(`M${9 + i * 7.5} 15v${[16, 22, 12, 18, 9][i]}`) + dot(9 + i * 7.5, [34, 40, 30, 36, 27][i], 2.4))),
  accordion: () => part('m-sq-l', box(4, 9, 9, 30, 3) + line('M8 16v.1M8 24v.1M8 32v.1')) + part('m-sq-r', box(35, 9, 9, 30, 3) + line('M39 15v18')) + line('M13 12l4 24 4-24 3 24 4-24 3 24 4-24', 'm-bellows'),
  aguitar: () => line(GUITAR) + dot(22, 28, 3.4) + part('m-strum', line('M14 36L38 10M16 38L40 12')),
  eguitar: () => line('M30 18L43 5M27 18c-5-1-5-5-9-4s-3 6-5 9-8 4-7 10 7 9 12 7 6-5 9-7 8-2 9-6-4-3-6-6z') + part('m-strum', line('M14 35L38 10')) + line('M12 30l7 7'),
  chug: () => line('M30 18L43 5M27 18c-5-1-5-5-9-4s-3 6-5 9-8 4-7 10 7 9 12 7 6-5 9-7 8-2 9-6-4-3-6-6z') + line('M8 25l14 14', 'm-palm'),
  amp: () => box(5, 8, 38, 34, 4) + line('M5 17h38M11 12.5h.1M17 12.5h.1M23 12.5h.1') + dot(24, 30, 9) + dot(24, 30, 4, 'm-cone') + line('M1 22v16M47 22v16', 'm-spark'),
  bolt: () => dot(24, 24, 19) + line('M27 7L14 27h9l-3 14 14-21h-9z', 'm-bolt'),
  wah: () => line('M4 42h40') + part('m-treadle', line('M7 35L41 22l2 6-34 13zM15 33l3 6M23 30l3 6M31 27l3 6')) + line('M8 20c4-16 12-16 16-6', 'm-spark'),
  chime: () => line('M4 24h40') + part('m-node', line('M4 24q10-17 20 0t20 0')) + part('m-node flip', line('M4 24q10 17 20 0t20 0')) + dot(24, 24, 2.4),
  bass: () => line('M29 21L45 5M45 5l-4-2M29 21c-3-4-5-2-7 0s-3 7-7 8-8 4-7 9 8 5 12 2 5-7 8-8 6-3 5-6z') + part('m-wide', line('M13 37L42 8')),
  slap: () => line('M29 21L45 5M29 21c-3-4-5-2-7 0s-3 7-7 8-8 4-7 9 8 5 12 2 5-7 8-8 6-3 5-6z') + line('M26 40c4 2 9-1 8-5l-7-7', 'm-thumb'),
  violin: () => line(FIDDLE) + line('M24 14v20') + line('M5 34L43 20', 'm-bow'),
  cello: () => `<g transform="translate(-2.4 -2) scale(1.1 1.02)">${line(FIDDLE)}</g>` + line('M24 43v5') + line('M4 29h40', 'm-bow long'),
  tremolo: () => line(FIDDLE) + line('M5 34L43 20', 'm-tremble') + line('M37 6l8-3M37 10l8-3M37 14l8-3'),
  pizz: () => line(FIDDLE) + part('m-strum', line('M22 14v22M26 14v22')) + dot(36, 26, 3, 'm-finger'),
  section: () => `<g transform="translate(-9 6) scale(.8)">${line(FIDDLE)}</g><g transform="translate(18 6) scale(.8)">${line(FIDDLE)}</g>` + line('M3 32l18-7', 'm-bow') + line('M28 32l18-7', 'm-bow late'),
  harp: () => line('M10 42L12 8c8-6 12 6 27 1L18 42zM8 42h13') + each(5, (i) => line(`M${15 + i * 4.4} ${11 + (i > 2 ? 1 : i * .5)}V${40 - i * 6.6}`, 'm-harp').replace('/>', ` style="--i:${i}"/>`)),
  trumpet: () => line('M3 20h27c6 0 9-3 13-8v22c-4-5-7-8-13-8H18M12 20v14h18V20M18 26h-6') + each(3, (i) => line(`M${16 + i * 5} 20v-8m-2 0h4`, `m-valve k${i}`)),
  muted: () => line('M3 21h23c6 0 7-3 10-6v20c-3-4-4-7-10-7H9v-7') + each(3, (i) => line(`M${12 + i * 5} 21v-7m-2 0h4`, `m-valve k${i}`)) + line('M40 18l5 3v8l-5 3z', 'm-mute'),
  trombone: () => line('M16 16h14c6 0 8-3 12-7v20c-4-4-6-7-12-7H16') + part('m-slide', line('M4 16h16M4 30h22c5 0 5-14 0-14M4 16v3')) + line('M16 22v8'),
  tuba: () => line('M12 5h22c-3 5-5 7-5 14v13c0 12-17 12-17 0v-7c0-6 9-6 9 0v7M29 22h6c6 0 6 14-1 14h-5') + each(3, (i) => line(`M${32 + i * 4} 18v-5`, `m-valve k${i}`)),
  horn: () => part('m-coil', dot(21, 22, 12) + dot(21, 22, 7)) + line('M30 30c4 4 5 7 4 13L46 32c-6 1-9 0-13-5M3 12l9 3'),
  brassline: () => line('M3 14h14c5 0 7-2 11-6v18c-4-4-6-6-11-6H9v-6', 'm-stab') + line('M16 32h12c5 0 8-2 12-6v18c-4-4-7-6-12-6H20v-6', 'm-stab late'),
  flute: () => line('M3 31L41 12l3 5L6 37z') + each(4, (i) => dot(18 + i * 5.4, 27.4 - i * 2.8, 1.3, `m-tone k${i % 3}`)) + line('M4 23c3-3 1-6 4-9M11 19c3-3 1-6 4-9', 'm-air'),
  reed: () => line('M12 5l5-2 14 34-5 2zM24 41l10-4 3 6-12 4z') + each(4, (i) => dot(18.4 + i * 2.5, 13 + i * 6.2, 1.5, `m-tone k${i % 3}`)) + line('M36 12c4 2 0 6 4 8M39 24c4 2 0 6 4 8', 'm-air'),
  oboe: () => line('M23 2v7M20 9h7l1 30h-9zM18 39h11l3 6H15z') + each(4, (i) => dot(23.5, 15 + i * 6, 1.4, `m-tone k${i % 3}`)) + line('M36 10c4 3 0 7 4 10M10 10c-4 3 0 7-4 10', 'm-air'),
  bassoon: () => line('M18 3h5v41h-5zM25 12h5v32h-5zM23 16c-6-2-9-6-15-4') + each(3, (i) => dot(27.5, 19 + i * 7, 1.3, `m-tone k${i}`)) + line('M36 6c4 3 0 7 4 10', 'm-air'),
  sax: () => line('M9 7h7c3 0 4 3 4 6v17c0 8 9 7 10 0l2-8h12c-4 5-3 9-5 15-4 10-24 9-24-6V13') + each(3, (i) => dot(17.5, 17 + i * 6, 1.6, `m-tone k${i}`)) + line('M36 16c-2-4 3-5 1-9M42 16c-2-4 3-5 1-9', 'm-air'),
  panflute: () => each(6, (i) => box(7 + i * 6, 14, 5, 27 - i * 3.6, 2)) + line('M5 24h38') + line('M6 8h7', 'm-sweepair'),
  ocarina: () => line('M5 27c0-9 9-13 18-13 5 0 6-6 11-6l2 7c5 3 8 7 8 11 0 9-9 14-19 14S5 36 5 27z') + each(4, (i) => dot(15 + i * 6.4, i % 2 ? 24 : 30, 1.8, `m-tone k${i % 3}`)),
  harmonica: () => box(3, 17, 42, 16, 4) + each(6, (i) => box(8 + i * 5.6, 23, 3.4, 5, .6)) + line('M10 11c4-4 8 4 12 0s8 4 12 0', 'm-sway'),
  choir: () => dot(9, 17, 6) + dot(39, 17, 6) + dot(24, 13, 7) + line('M2 41c0-15 14-15 14-4M46 41c0-15-14-15-14-4M14 43c0-22 20-22 20 0') + '<ellipse class="m-mouth" cx="24" cy="15.5" rx="2.6" ry="2.6"/><ellipse class="m-mouth late" cx="9" cy="19" rx="2" ry="2"/><ellipse class="m-mouth late" cx="39" cy="19" rx="2" ry="2"/>',
  voice: () => line('M6 24c6-9 12-10 18-6 6-4 12-3 18 6-6 12-30 12-36 0z') + '<ellipse class="m-mouth" cx="24" cy="25" rx="9" ry="4"/>',
  robot: () => box(9, 13, 30, 26, 6) + line('M24 13V6M17 22h.1M31 22h.1') + dot(24, 5, 1.8, 'm-spark') + each(5, (i) => line(`M${16 + i * 4} 28v6`, `m-eq k${i % 3}`)),
  sitar: () => line('M21 28L38 4M25 30L42 7M38 4l5 3') + dot(15, 35, 9) + dot(38, 17, 3.5) + part('m-buzz', line('M12 38L39 6')) + line('M10 33l8 6'),
  zither: () => line('M3 34L36 8l9 6-32 27z') + each(4, (i) => line(`M${10 + i * 7.5} ${31 - i * 5.9}l6.5 6`, `m-bridge k${i % 3}`)) + part('m-strum', line('M8 36L40 11')),
  shamisen: () => box(6, 26, 16, 16, 3) + line('M20 28L41 5M37 3l7 6') + part('m-strum', line('M13 36L39 7')) + line('M26 40l10-5-4 9z', 'm-plectrum'),
  banjo: () => dot(16, 32, 12) + dot(16, 32, 8) + line('M24 23L41 5M38 2l6 6') + part('m-strum fast', line('M12 37L40 7')),
  kalimba: () => box(8, 8, 32, 36, 7) + dot(24, 36, 3.5) + each(5, (i) => line(`M${14 + i * 5} 13v${[8, 12, 16, 12, 8][i]}`, `m-tine2 k${i % 3}`)),
  steelpan: () => '<ellipse cx="24" cy="18" rx="20" ry="8"/>' + line('M4 18c0 10 8 20 20 20s20-10 20-20') + '<ellipse class="m-note k0" cx="14" cy="18" rx="4" ry="2"/><ellipse class="m-note k1" cx="25" cy="15" rx="4" ry="2"/><ellipse class="m-note k2" cx="33" cy="20" rx="4" ry="2"/>',
  bagpipe: () => part('m-bag', line('M14 24c10-7 26-3 26 7s-16 12-24 5c-4-4-5-9-2-12z')) + line('M20 22L13 4M26 21L23 3M32 22V5M16 37L9 46M12 27L4 23'),
  shehnai: () => line('M21 3h5M22 3l-1 26c-1 8-5 11-8 14h22c-3-3-7-6-8-14L25 3') + each(4, (i) => dot(23.7, 12 + i * 5, 1.3, `m-tone k${i % 3}`)) + line('M9 36c-4-2-2-5-6-7M39 36c4-2 2-5 6-7', 'm-air'),
  mallets: () => each(6, (i) => box(5 + i * 6.6, 14 + i * 1.6, 5, 28 - i * 3.6, 1.5, 'm-bar', i + 1)) + part('m-mallet', line('M40 2L22 11') + dot(20, 12, 2.6)),
  vibes: () => each(5, (i) => box(5 + i * 8, 10, 6, 14, 1.5) + line(`M${8 + i * 8} 27v${14 - i * 2}`)) + each(5, (i) => `<ellipse class="m-fan k${i % 3}" cx="${8 + i * 8}" cy="27" rx="3" ry="1.4"/>`),
  glock: () => each(5, (i) => box(6 + i * 2, 8 + i * 7, 36 - i * 4, 4.6, 1.5, 'm-bar', i + 1)) + line('M4 6l2-4M44 8l-1-5M46 14l2-1', 'm-spark'),
  musicbox: () => box(5, 24, 30, 17, 3) + line('M5 24L9 9h26l0 15', 'm-boxlid') + part('m-crank', line('M35 33h6v-8') + dot(41, 24, 2)) + line('M12 32h.1M18 35h.1M24 31h.1M29 36h.1'),
  tubular: () => line('M4 6h40') + each(5, (i) => part(`m-tube k${i % 3}`, line(`M${10 + i * 7} 6v4`) + box(8 + i * 7, 10, 4, 32 - i * 3.6, 2))),
  timpani: () => line('M6 18c0 12 7 18 18 18s18-6 18-18M14 34l-5 10M34 34l5 10') + part('m-skin', '<ellipse cx="24" cy="17" rx="18" ry="4.5"/>') + line('M42 2L31 13', 'm-mal-r'),
  burst: () => line('M24 3l4 13 13-5-8 11 12 7-14 1 3 14-10-10-10 10 3-14-14-1 12-7-8-11 13 5z', 'm-burst'),
  riser: () => line('M4 42C24 40 36 30 42 8') + part('m-rise', line('M34 14l8-7 3 10')) + line('M10 42v-3M18 42v-6M26 42V32M34 42V25', 'm-spark'),
  faller: () => line('M4 6c20 2 32 12 38 34') + part('m-fall', line('M34 33l8 8 3-10')),
  impact: () => dot(24, 24, 5, 'm-core') + dot(24, 24, 12, 'm-shock') + dot(24, 24, 19, 'm-shock late'),
  subdrop: () => part('m-drop', line('M24 5c8 11 11 15 11 20 0 14-22 14-22 0 0-5 3-9 11-20z')) + '<ellipse class="m-shock" cx="24" cy="42" rx="17" ry="3"/>',
  wind: () => line('M3 17h26c8 0 8-11 1-11-4 0-5 4-3 6', 'm-gust') + line('M3 25h36c8 0 7 11 0 11-3 0-4-3-3-5', 'm-gust b') + line('M3 33h20c6 0 6 9 1 9', 'm-gust c'),
  laser: () => line('M4 22h15l4-6h8v14H19l-4 10H8l3-10H4z') + line('M34 23h4M41 23h5', 'm-pew'),
  glitch: () => line('M5 10h38M5 14h24', 'm-tear') + line('M12 22h31M5 26h30', 'm-tear b') + line('M5 34h38M17 38h24', 'm-tear c'),
  vinyl: () => part('m-spin', dot(22, 26, 18) + dot(22, 26, 11) + dot(22, 26, 3) + line('M22 8v4')) + line('M44 5v14L33 30'),
  scratch: () => part('m-scratch', dot(22, 26, 18) + dot(22, 26, 3) + line('M22 8v9M9 14l5 5')) + line('M44 14c-6-2-12 3-14 8'),
  airhorn: () => line('M12 26h11v18H12zM15 26v-5h5v5') + line('M12 18h10L40 7v22L22 21', '') + line('M44 12l3-2M45 18h3M44 24l3 2', 'm-spark'),
  cymbal: () => part('m-cymrev', '<ellipse cx="24" cy="16" rx="21" ry="5"/>' + line('M20 12c1-4 7-4 8 0')) + line('M24 21v23M16 44h16') + line('M8 30c6-2 8 5 13 1', 'm-gust'),
  sea: () => line('M-24 20' + each(8, () => 'q6-12 12 0'), 'm-scan slow') + line('M-24 30' + each(8, () => 'q6-12 12 0'), 'm-scan back slow') + line('M-24 40' + each(8, () => 'q6-12 12 0'), 'm-scan slow'),
  bird: () => part('m-hop', line('M7 30c0-12 10-16 18-13 1-8 13-9 14-1l5 3-6 2c0 13-8 19-17 19S7 36 7 30zM7 30L2 23M35 14h.1M22 40v5M27 39v5') + line('M15 28c5 5 11 4 14-2', 'm-wing')),
  heli: () => line('M10 21h20c9 0 13 6 13 13H20c-6 0-7-5-10-9L2 22v-7M27 21v-9M16 41h25M23 34v7M35 34v7') + line('M10 11h34', 'm-rotor'),
  crowd: () => line('M12 41V25c0-4 5-4 5 0l5-14c1-4 6-2 5 2l-3 13', 'm-clap') + line('M36 41V25c0-4-5-4-5 0L26 11', 'm-clap r') + line('M8 9l3 4M40 9l-3 4M24 2v5', 'm-spark'),
  bang: () => line('M6 18h26v8H20l-4 14H8l3-14H6zM20 26c0 5 6 5 6 0') + line('M36 22h9M36 16l7-5M36 28l7 5', 'm-pew'),
};
// First match wins; the last one catches instruments added later.
const LOOK = Object.entries({
  kit_808retro: 'machine', kit_808: 'machine', kit_909: 'machine', kit_boombap: 'pads', kit_dnb: 'pads', kit_pop: 'pads', kit_lofi: 'cassette', kit_rnb: 'phones', kit_afro: 'conga', kit_phonk: 'cowbell', kit_cinematic: 'taiko', kit_: 'kit',
  bass_808: 'w808', bass_sub: 'sub', bass_reese: 'reese', bass_acid: 'acid', bass_synth: 'synthbass', bass_slap: 'slap', bass_upright: 'cello', bass_: 'bass',
  piano_: 'grand', ep_: 'tine', organ_church: 'organ', organ_: 'drawbar', accordion: 'accordion',
  guitar_nylon: 'aguitar', guitar_steel: 'aguitar', guitar_muted: 'chug', guitar_overdrive: 'amp', guitar_distortion: 'bolt', guitar_fuzz: 'wah', guitar_harmonics: 'chime', guitar_: 'eguitar',
  strings_ensemble: 'section', strings_tremolo: 'tremolo', strings_pizz: 'pizz', cello: 'cello', contrabass: 'cello', harpsichord: 'keys', harp: 'harp', viol: 'violin', viola: 'violin', fiddle: 'violin',
  trumpet_muted: 'muted', trumpet: 'trumpet', trombone: 'trombone', tuba: 'tuba', french_horn: 'horn', brass_section: 'brassline', synth_brass: 'saw',
  flute: 'flute', piccolo: 'flute', clarinet: 'reed', oboe: 'oboe', bassoon: 'bassoon', sax_: 'sax', pan_flute: 'panflute', shakuhachi: 'reed', ocarina: 'ocarina', harmonica: 'harmonica',
  synth_supersaw: 'supersaw', synth_square: 'square', synth_pluck: 'pluck', synth_chip: 'chip', synth_choir: 'robot', synth_bell: 'bell', bell_: 'bell', pad_halo: 'halo', pad_: 'cloud', synth_: 'saw',
  choir: 'choir', voice: 'voice', sitar: 'sitar', koto: 'zither', shamisen: 'shamisen', kalimba: 'kalimba', banjo: 'banjo', steel_drums: 'steelpan', bagpipe: 'bagpipe', shanai: 'shehnai',
  marimba: 'mallets', xylophone: 'mallets', vibraphone: 'vibes', glock: 'glock', music_box: 'musicbox', tubular: 'tubular', timpani: 'timpani', taiko: 'taiko', orchestra_hit: 'burst',
  sfx_riser: 'riser', sfx_down: 'faller', sfx_impact: 'impact', sfx_subdrop: 'subdrop', sfx_sweep: 'wind', sfx_laser: 'laser', sfx_glitch: 'glitch', sfx_vinyl: 'vinyl', sfx_scratch: 'scratch', sfx_airhorn: 'airhorn', sfx_rev: 'cymbal', sfx_sea: 'sea', sfx_birds: 'bird', sfx_heli: 'heli', sfx_applause: 'crowd', sfx_gun: 'bang',
});
const BY_FAMILY = { drums: 'kit', bass: 'bass', keys: 'keys', guitar: 'eguitar', strings: 'violin', brass: 'trumpet', woodwinds: 'flute', synths: 'saw', vocals: 'voice', world: 'sitar', percussion: 'mallets', sfx: 'burst' };
function picture(inst) {
  const hit = LOOK.find(([start]) => inst.id.startsWith(start));
  return `<svg class="ic" viewBox="0 0 48 48" aria-hidden="true">${PICTURE[hit ? hit[1] : BY_FAMILY[inst.cat] || 'saw']()}</svg>`;
}

(function spotlight() {
  const list = document.getElementById('instruments');
  const stage = document.getElementById('spotlight');
  const panel = document.getElementById('panel1');
  const cats = document.getElementById('categories');
  const note = document.getElementById('loadNote');
  if (!list || !stage || !panel || !cats) return;
  const $s = (k) => stage.querySelector(k);
  const ui = { art: $s('.sl-art'), tag: $s('.sl-tag'), name: $s('.sl-name'), desc: $s('.sl-desc'), role: $s('.sl-role'), made: $s('.sl-made'), span: $s('.sl-span'), keys: $s('.sl-keys'), hear: $s('.sl-hear'), hearText: $s('.sl-hear b') };
  const ROLE = { melody: 'Plays the melody', chords: 'Plays the chords', bass: 'Plays the bass line', drums: 'Plays the beat', sfx: 'One-shot effect' };
  const MADE = { deep: 'Studio recorded', sf: 'Real samples', synth: 'Synth, made by code', kit: 'Drum kit', sfx: 'Effect, made by code' };
  const NOTE = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B'];
  const noteName = (m) => NOTE[m % 12] + (Math.floor(m / 12) - 1);
  const LOW = 24, HIGH = 108;
  for (let m = LOW; m <= HIGH; m++) {
    const k = document.createElement('i');
    if (NOTE[m % 12].length > 1) k.className = 'sharp';
    ui.keys.appendChild(k);
  }
  const keyEls = [...ui.keys.children];

  let rows = new Map();                 // instrument id -> its row
  let picked = null, pointed = null, shown = null;
  let sound = null;                     // { id, voice, since } while an instrument is being heard
  let watch = 0, leaveTimer = 0, arriveTimer = 0, fromKeys = false;

  function dress() {
    const cat = (cats.querySelector('.cat.active') || {}).dataset;
    const before = picked;
    rows = new Map(); picked = null; pointed = null;
    list.querySelectorAll('.inst').forEach((row) => {
      const name = row.querySelector('.t').textContent;
      const inst = INSTRUMENTS.find((i) => i.name === name && (!cat || i.cat === cat.cat)) || INSTRUMENTS.find((i) => i.name === name);
      if (!inst) return;
      rows.set(inst.id, row);
      row.dataset.inst = inst.id;
      const on = row.classList.contains('active');
      row.setAttribute('aria-pressed', on);
      if (on) picked = inst;
      const hear = row.querySelector('.audition');
      hear.innerHTML = `${picture(inst)}<span class="go" aria-hidden="true"></span>`;
    });
    const tab = cats.querySelector('.cat.active');
    if (tab) panel.style.setProperty('--fam', getComputedStyle(tab).getPropertyValue('--accent').trim() || '#5ef2ff');
    const row = picked && rows.get(picked.id);
    if (row) {
      // main.js redraws the list on every pick: keep the picked row in view, and keyboard focus on it.
      const r = row.getBoundingClientRect(), b = list.getBoundingClientRect();
      if (r.top < b.top || r.bottom > b.bottom) list.scrollTop += r.top - b.top - (b.height - r.height) / 2;
      if (fromKeys) row.focus({ preventScroll: true });
    }
    fromKeys = false;
    const fresh = before && picked && before.id !== picked.id;
    if (fresh && sound && sound.id !== picked.id) sound.aside = true; // a new pick takes the spotlight from a sound still playing
    show();
    if (fresh && !reduce.matches) {
      stage.classList.remove('arrive'); void stage.offsetWidth; stage.classList.add('arrive');
      clearTimeout(arriveTimer);
      arriveTimer = setTimeout(() => stage.classList.remove('arrive'), 800);
    }
  }

  function show() {
    const inst = pointed || (sound && !sound.aside && INSTRUMENTS.find((i) => i.id === sound.id)) || picked;
    if (!inst) { stage.hidden = true; return; }
    stage.hidden = false;
    if (inst !== shown) {
      shown = inst;
      ui.art.innerHTML = picture(inst);
      ui.name.textContent = inst.name;
      ui.desc.textContent = inst.desc || inst.kw.join(', ');
      ui.role.textContent = ROLE[inst.role] || '';
      ui.made.textContent = MADE[inst.src.type] || '';
      ui.made.dataset.type = inst.src.type;
      const pitched = inst.role !== 'drums' && inst.role !== 'sfx';
      stage.classList.toggle('unpitched', !pitched);
      ui.span.textContent = pitched ? `${noteName(inst.range[0])} to ${noteName(inst.range[1])}` : '';
      keyEls.forEach((k, n) => k.classList.toggle('lit', pitched && n + LOW >= inst.range[0] && n + LOW <= inst.range[1]));
    }
    ui.tag.textContent = inst === picked ? 'Your sound' : 'Have a listen';
    state();
  }

  function state() {
    const live = !!(sound && sound.voice), warm = !!(sound && !sound.voice);
    rows.forEach((row, id) => {
      const on = live && id === sound.id;
      if (on !== row.classList.contains('sounding')) {
        const hear = row.querySelector('.audition');
        row.classList.toggle('sounding', on);
        hear.dataset.tip = on ? 'Stop' : 'Hear it';
        hear.removeAttribute('title');
        hear.setAttribute('aria-label', `${on ? 'Stop' : 'Hear'} ${row.querySelector('.t').textContent}`);
      }
      row.classList.toggle('warming', warm && id === sound.id);
    });
    const mine = sound && shown && sound.id === shown.id;
    stage.classList.toggle('sounding', !!(mine && live));
    stage.classList.toggle('warming', !!(mine && warm));
    ui.hearText.textContent = mine ? (live ? 'Stop' : 'Loading') : 'Hear it';
    ui.hear.setAttribute('aria-label', `${ui.hearText.textContent}: ${shown ? shown.name : ''}`);
  }

  // Follow the player from the click until that sound ends or something else plays.
  function follow() {
    const p = window.humwave && window.humwave.player;
    if (!p || !sound) return done();
    const v = p.mode === 'preview' ? p.previewVoice : null;
    if (!sound.voice) {
      if (v && v !== sound.old) { sound.voice = v; show(); }
      else if (p.mode === 'song' || performance.now() - sound.since > 30000) done();
    } else if (v !== sound.voice) done();
  }
  function done() { clearInterval(watch); watch = 0; sound = null; show(); }

  list.addEventListener('click', (e) => {
    const b = e.target.closest('.audition');
    const row = b && b.closest('.inst');
    if (!row || !row.dataset.inst) return;
    const p = window.humwave && window.humwave.player;
    if (sound && sound.voice && sound.id === row.dataset.inst) { e.stopPropagation(); p.stop(); done(); return; }
    sound = { id: row.dataset.inst, voice: null, old: p && p.previewVoice, since: performance.now() };
    clearInterval(watch);
    watch = setInterval(follow, 100);
    show();
  }, true);
  ui.hear.addEventListener('click', () => {
    if (!shown) return;
    if (sound && sound.id === shown.id) {
      if (sound.voice) { window.humwave.player.stop(); done(); }
      return;
    }
    const row = rows.get(shown.id);
    if (row) row.querySelector('.audition').click();
  });

  // Pointing at (or tabbing to) a row puts it in the spotlight; leaving the list brings your own sound back.
  const point = (e) => {
    if (e.pointerType === 'touch') return;
    const row = e.target.closest('.inst');
    const inst = row && INSTRUMENTS.find((i) => i.id === row.dataset.inst);
    if (!inst || inst === pointed) return;
    clearTimeout(leaveTimer);
    pointed = inst;
    show();
  };
  // The short wait lets the pointer travel from a row up to the big Hear it button.
  const leave = () => { clearTimeout(leaveTimer); leaveTimer = setTimeout(() => { if (!stage.matches(':hover')) { pointed = null; show(); } }, 450); };
  list.addEventListener('pointerover', point);
  list.addEventListener('focusin', (e) => { if (e.target.matches(':focus-visible')) point(e); });
  list.addEventListener('pointerleave', leave);
  list.addEventListener('focusout', leave);
  stage.addEventListener('pointerleave', leave);
  list.addEventListener('keydown', (e) => { if (e.key === 'Enter' && e.target.matches('.inst')) fromKeys = true; }, true);

  // The loading note already says how far the samples are: draw it as a ring round the picture.
  function loading() {
    const text = note ? note.textContent : '';
    const busy = /^\s*Loading/.test(text);
    const pc = text.match(/(\d+)%/);
    stage.classList.toggle('loading', busy);
    stage.classList.toggle('unknown', busy && !pc);
    stage.style.setProperty('--load', pc ? +pc[1] / 100 : 0);
  }
  if (note) new MutationObserver(loading).observe(note, { childList: true, characterData: true, subtree: true });

  const redraw = new MutationObserver(dress);
  redraw.observe(list, { childList: true });
  redraw.observe(cats, { childList: true });
  dress();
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
