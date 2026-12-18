// The prompt composer: reads a plain-English idea ("8-bar intro, bluesy guitar riff like Hendrix and SRV")
// and builds matching stems, or a whole instrumental arranged into sections.
// Artist names steer the STYLE (scales, chords, rhythm feel, tone, phrasing); melodies are always new.
import { GENRES, genreById } from './data/genres.js';
import { ARTISTS, findArtists } from './data/artists.js';
import { instrumentById, parseSoundWords } from './data/instruments.js';
import { DEFAULT_SOUND } from './audio/fxchain.js';
import { NOTE_NAMES, SCALE_LABELS, rng, mod, stepInScale, isMinorish } from './theory.js';
import { wandOptions, generateMelody, addFlair, fitRange, polish, CONTOUR_NAMES, CHORD_STYLES } from './wand.js';

const cap = (s) => (s ? s.charAt(0).toUpperCase() + s.slice(1) : s);

const SECTIONS = ['Intro', 'Verse', 'Hook', 'Outro'];

const GENRE_ALIASES = {
  'hip hop': 'boombap', 'hip-hop': 'boombap', 'boom bap': 'boombap', rap: 'boombap', 'r&b': 'rnb', rnb: 'rnb', 'r and b': 'rnb',
  'lo-fi': 'lofi', lofi: 'lofi', 'lo fi': 'lofi', 'drum and bass': 'dnb', 'drum & bass': 'dnb', dnb: 'dnb', 'd&b': 'dnb',
  edm: 'edm', 'big room': 'edm', 'uk garage': 'ukg', garage: 'ukg', 'future bass': 'futurebass', 'deep house': 'deephouse',
  'tech house': 'techhouse', 'blues rock': 'bluesrock60s', 'psychedelic': 'bluesrock60s', '60s': 'bluesrock60s', 'neo soul': 'neosoul',
  'neo-soul': 'neosoul', 'k-pop': 'kpop', kpop: 'kpop', afrobeat: 'afrobeats', afro: 'afrobeats', 'bossa nova': 'bossa',
  synthwave: 'synthwave', '80s': 'synthwave', retrowave: 'synthwave', film: 'cinematic', movie: 'cinematic', epic: 'cinematic',
  orchestra: 'orchestral', classical: 'orchestral', 'heavy metal': 'metal', 'pop punk': 'punk', bhangra: 'bollywood', desi: 'bollywood',
};

// Words that ask for a particular part (and optionally a particular instrument).
const PART_WORDS = [
  [/\b(drums?|beat|groove|percussion|kit|hi-?hats?)\b/, 'drums', null],
  [/\b808s?\b/, 'bass', 'bass_808'], [/\bsub ?bass\b/, 'bass', 'bass_sub'], [/\bslap bass\b/, 'bass', 'bass_slap'],
  [/\b(bass ?line|bass)\b/, 'bass', null],
  [/\b(piano chords|chords?|progression|comping)\b/, 'chords', null],
  [/\b(rhodes|electric piano)\b/, 'chords', 'ep_1'], [/\borgan\b/, 'chords', 'organ_drawbar'], [/\bpads?\b/, 'chords', 'pad_warm'],
  [/\bstrings\b/, 'chords', 'strings_ensemble'],
  [/\b(guitar riff|riff|guitar solo|solo|guitar lead|lick|licks)\b/, 'melody', 'guitar'],
  [/\bguitar\b/, 'melody', 'guitar'],
  [/\b(melody|lead|hook|topline|motif)\b/, 'melody', null],
  [/\bpiano\b/, 'melody', 'piano_grand'], [/\bflute\b/, 'melody', 'flute'], [/\bsax(ophone)?\b/, 'melody', 'sax_alto'],
  [/\btrumpet|horns?\b/, 'melody', 'trumpet'], [/\bviolin\b/, 'melody', 'violin'], [/\bbells?\b/, 'melody', 'bell_fm'],
  [/\b(synth lead|synth)\b/, 'melody', 'synth_saw'], [/\bsitar\b/, 'melody', 'sitar'], [/\bharmonica\b/, 'melody', 'harmonica'],
  [/\b(risers?|sfx|fx|transition|impact|sweep)\b/, 'sfx', null],
];

const MOODS = [
  [/\b(dark|sad|moody|melanchol\w*|emotional|haunting|sinister|evil)\b/, { minor: true, fx: { bright: 0.3 } }],
  [/\b(happy|bright|uplifting|joyful|sunny|feel ?good|euphoric)\b/, { major: true, fx: { bright: 0.7 } }],
  [/\b(chill|mellow|laid ?back|relaxed|calm|soft|smooth)\b/, { density: 0.7, fx: { energy: 0.35, space: 0.5 } }],
  [/\b(hype|aggressive|energetic|hard|heavy|intense|banger)\b/, { density: 1.25, fx: { energy: 0.9, grit: 0.5 } }],
  [/\b(dreamy|spacey|atmospheric|ethereal|ambient)\b/, { density: 0.6, fx: { space: 0.75, chorus: 0.3 } }],
  [/\b(funky|groovy|bouncy)\b/, { density: 1.1, swing: 0.58 }],
];

export function parsePrompt(text) {
  const raw = (text || '').trim();
  const t = ` ${raw.toLowerCase()} `;
  const spec = { text: raw, artists: findArtists(raw), genreId: null, section: null, bars: null, bpm: null, key: null, scale: null, parts: [], mood: {} };
  // Style
  let best = null;
  const esc = (s) => s.replace(/[.*+?^${}()|[\]\\&/]/g, '\\$&');
  // Ignore artist names when spotting the style ("Daft Punk" is not punk).
  let ts = t;
  spec.artists.forEach((a) => a.names.forEach((n) => { ts = ts.split(n).join(" "); }));
  GENRES.forEach((g) => { const n = g.name.toLowerCase(); if (new RegExp(`\\b${esc(n)}\\b`).test(ts) && (!best || n.length > best[0].length)) best = [n, g.id]; });
  Object.entries(GENRE_ALIASES).forEach(([a, id]) => { if (new RegExp(`\\b${a.replace(/[.*+?^${}()|[\]\\&]/g, '\\$&')}\\b`).test(ts) && (!best || a.length > best[0].length)) best = [a, id]; });
  if (best) spec.genreId = best[1];
  // Section or whole song
  if (/\b(full|whole|entire|complete)\b.*\b(song|track|beat|instrumental)\b|\binstrumental\b|\bfull song\b/.test(t)) spec.section = 'song';
  else if (/\bintro\b/.test(t)) spec.section = 'Intro';
  else if (/\bverse\b/.test(t)) spec.section = 'Verse';
  else if (/\b(hook|chorus|drop)\b/.test(t)) spec.section = 'Hook';
  else if (/\b(outro|ending)\b/.test(t)) spec.section = 'Outro';
  const bars = t.match(/\b(\d{1,2})\s*-?\s*bars?\b/);
  if (bars) spec.bars = Math.max(1, Math.min(8, Number(bars[1])));
  const bpm = t.match(/\b(\d{2,3})\s*bpm\b/) || t.match(/\bbpm\s*(\d{2,3})\b/);
  if (bpm) spec.bpm = Math.max(50, Math.min(220, Number(bpm[1])));
  const key = raw.match(/\b(?:in\s+)?([A-Ga-g])\s*(#|b|♯|♭|sharp|flat)?\s*(major|minor|maj|min|m)\b/);
  if (key) {
    let k = NOTE_NAMES.indexOf(key[1].toUpperCase());
    if (/#|♯|sharp/.test(key[2] || '')) k += 1;
    if (/^b$|♭|flat/.test(key[2] || '')) k -= 1;
    spec.key = mod(k, 12);
    spec.scale = /^(minor|min|m)$/i.test(key[3]) ? 'minor' : 'major';
  }
  // Read part words in order, consuming each match so "piano chords" doesn't also count as a piano melody.
  let rest = t;
  PART_WORDS.forEach(([re, role, inst]) => {
    const g = new RegExp(re.source, 'g');
    if (!g.test(rest)) return;
    rest = rest.replace(new RegExp(re.source, 'g'), ' ');
    const dup = spec.parts.find((p) => p.role === role && (p.inst === inst || !inst || !p.inst));
    if (dup) { if (!dup.inst && inst) dup.inst = inst; return; }
    spec.parts.push({ role, inst });
  });
  if (/\bpiano chords\b/.test(t)) spec.parts.forEach((p) => { if (p.role === 'chords' && !p.inst) p.inst = 'piano_grand'; });
  // Two melody instruments: a keys/pad/strings one becomes the chords.
  const mels = spec.parts.filter((p) => p.role === 'melody');
  if (mels.length > 1 && !spec.parts.some((p) => p.role === 'chords')) {
    const k = mels.find((p) => ['piano_grand', 'ep_1', 'organ_drawbar', 'pad_warm', 'strings_ensemble'].includes(p.inst));
    if (k) k.role = 'chords';
  }
  MOODS.forEach(([re, m]) => { if (re.test(t)) spec.mood = { ...spec.mood, ...m, fx: { ...(spec.mood.fx || {}), ...(m.fx || {}) } }; });
  if (!spec.parts.length && spec.section !== 'song') spec.section = spec.section || 'song';
  if (spec.section === 'song' || !spec.parts.length) spec.parts = [{ role: 'drums' }, { role: 'bass' }, { role: 'chords' }, { role: 'melody' }];
  return spec;
}

// Blend the base genre with the named artists' habits into one style profile.
export function blendStyle(spec, fallbackGenreId) {
  const artists = spec.artists;
  const baseId = spec.genreId || (artists[0] && artists[0].genre) || fallbackGenreId;
  const base = genreById(baseId);
  const s = {
    ...base, fx: { ...base.fx }, defaults: { ...base.defaults }, artistFx: {}, phrasing: null, artistLabels: artists.map((a) => a.label), traits: [],
  };
  artists.forEach((a, i) => {
    const first = i === 0;
    ['scale', 'swing', 'chordStyle', 'bass', 'sevenths'].forEach((k) => { if (a[k] !== undefined && (first || s[k] === base[k])) s[k] = a[k]; });
    if (a.bpm) s.bpm = first ? a.bpm.slice() : [Math.round((s.bpm[0] + a.bpm[0]) / 2), Math.round((s.bpm[1] + a.bpm[1]) / 2)];
    if (a.swing !== undefined && !first) s.swing = Math.max(s.swing, a.swing);
    if (a.progs) s.progs = first ? a.progs.slice() : s.progs.concat(a.progs);
    Object.entries(a.fx || {}).forEach(([k, v]) => { s.fx[k] = first ? v : Math.max(s.fx[k] || 0, v); s.artistFx[k] = first ? v : Math.max(s.artistFx[k] || 0, v); });
    if (a.lead && first) s.defaults.lead = a.lead;
    if (a.chords && first) s.defaults.chords = a.chords;
    if (a.bassInst && first) s.defaults.bass = a.bassInst;
    if (a.drums && first) s.defaults.drums = a.drums;
    if (a.phrasing && !s.phrasing) s.phrasing = a.phrasing;
    if (a.density) s.density = first ? a.density : (s.density + a.density) / 2;
    s.traits.push(...(a.traits || []).slice(0, 3));
  });
  const m = spec.mood || {};
  if (m.density) s.density = Math.max(0.2, Math.min(1.2, s.density * m.density));
  if (m.swing) s.swing = Math.max(s.swing, m.swing);
  Object.assign(s.fx, m.fx || {});
  Object.assign(s.artistFx, m.fx || {});
  if (m.minor && !isMinorish(s.scale)) s.scale = s.scale === 'majorPent' ? 'minorPent' : 'minor';
  if (m.major && isMinorish(s.scale)) s.scale = ['minorPent', 'blues'].includes(s.scale) ? 'majorPent' : 'major';
  s.styleLabel = artists.length ? `${base.name}, in the style of ${artists.map((a) => a.label).join(' + ')}` : base.name;
  return s;
}

// ----- Blues-rock lead lines (guitar-hero phrasing: bends, triplet licks, call and answer) -----
const BLUES = [0, 3, 5, 6, 7, 10];
function bluesNote(anchor, step) {
  const oct = Math.floor(step / BLUES.length);
  return anchor + BLUES[mod(step, BLUES.length)] + 12 * oct;
}
// Each lick: [time in beats, length, scale step, flag]. 'b' = bend up into the note, 'd' = double-stop, 'v' = held with vibrato.
const LICKS = [
  [[0, 1 / 3, 4], [1 / 3, 1 / 3, 3], [2 / 3, 1 / 3, 2], [1, 1, 0, 'b']],
  [[0, 1.5, 3, 'b'], [1.5, 0.5, 2], [2, 1, 0, 'v']],
  [[0, 0.25, 4], [0.25, 0.25, 4], [0.5, 0.25, 4], [0.75, 0.25, 3], [1, 0.5, 2], [1.5, 1, 0]],
  [[0, 0.25, -1], [0.25, 0.25, 0], [0.5, 0.25, 1], [0.75, 0.25, 2], [1, 1.5, 4, 'b']],
  [[0, 0.5, 0, 'd'], [0.5, 0.5, -1], [1, 0.5, -2], [1.5, 1.5, -3, 'v']],
  [[0, 1 / 3, 6], [1 / 3, 1 / 3, 5], [2 / 3, 1 / 3, 4], [1, 1 / 3, 3], [4 / 3, 1 / 3, 2], [5 / 3, 1 / 3, 1], [2, 1, 0, 'v']],
  [[0, 0.5, 2, 'b'], [0.5, 0.5, 2, 'b'], [1, 0.5, 1], [1.5, 0.5, 0], [2, 0.75, -2, 'd']],
  [[0, 0.75, 5, 'b'], [0.75, 0.25, 4], [1, 0.5, 3], [1.5, 0.5, 2], [2, 0.5, 0], [2.5, 1, -1, 'v']],
];

export function bluesLead(project, inst, r, bars, density = 0.6, majorThird = false) {
  const centre = Math.round((inst.range[0] + inst.range[1]) / 2) + 4;
  const anchor = centre - mod(centre - project.key, 12); // a home note in the upper-middle of the instrument
  const out = [];
  for (let bar = 0; bar < bars; bar++) {
    const call = bar % 2 === 0;
    const at = bar * 4;
    const count = call ? (density > 0.65 ? 2 : 1) : (r.chance(density) ? 1 : 0);
    let cursor = call ? r.pick([0, 0, 0.5]) : r.pick([1, 1.5, 2]);
    for (let k = 0; k < count && cursor < 3.5; k++) {
      const lick = r.pick(LICKS);
      const lift = r.pick([0, 0, 2, -1]);
      let end = cursor;
      lick.forEach(([t, d, step, flag]) => {
        const time = cursor + t;
        if (time >= 4) return;
        const m = bluesNote(anchor, step + lift);
        const v = 0.7 + r.next() * 0.25;
        if (flag === 'b' && inst.deep) {
          // Real recorded guitar: one note that bends up into pitch, like a player pushing the string.
          out.push({ t: at + time, d, m, v, bend: r.chance(0.6) ? -2 : -1, vib: d >= 0.75 });
        } else if (flag === 'b') {
          out.push({ t: at + time, d: 0.12, m: m - (r.chance(0.6) ? 2 : 1), v: v * 0.8 });
          out.push({ t: at + time + 0.12, d: Math.max(0.12, d - 0.12), m, v });
        } else out.push({ t: at + time, d, m, v, vib: flag === 'v' && inst.deep ? true : undefined });
        if (flag === 'd') out.push({ t: at + time, d, m: m + (r.chance(0.5) ? 3 : 4), v: v * 0.8 });
        if (majorThird && step === 1 && r.chance(0.5)) out.push({ t: at + time + d * 0.5, d: d * 0.5, m: anchor + 4, v: v * 0.85 });
        end = Math.max(end, time + d);
      });
      cursor = end + r.pick([0.25, 0.5, 1]);
    }
  }
  if (out.length) {
    const last = out[out.length - 1];
    if (last.t < bars * 4 - 1) out.push({ t: Math.min(bars * 4 - 1.5, last.t + last.d + 0.5), d: 1.5, m: anchor, v: 0.85 });
  }
  return out;
}

// A short motif repeated with a changing tail: the backbone of riff-based styles.
function riffLine(project, genre, inst, r, bars, prog) {
  const one = generateMelody(project, { ...genre, density: Math.max(0.55, genre.density) }, inst, r, 1, prog, r.pick(['zigzag', 'arch', 'wave']), 1.2);
  const out = [];
  for (let b = 0; b < bars; b++) {
    one.forEach((n, i) => {
      let m = n.m;
      if (b % 2 === 1 && i >= one.length - 2) m = stepInScale(m, r.pick([-2, -1, 1, 2]), project.key, project.scale);
      out.push({ ...n, t: n.t + b * 4, m });
    });
  }
  return out;
}

function melodyFor(style, project, inst, r, bars, prog, source, sound) {
  const ph = style.phrasing;
  if (source && source.notes.length) {
    const p = fitRange(polish(source, project), inst.range);
    if (ph === 'bluesLead' || inst.cat === 'guitar') return { notes: addFlair(p, project, inst, sound, r), title: 'Your melody, with lead-guitar phrasing' };
    return { notes: p, title: 'Your melody' };
  }
  if (ph === 'bluesLead') {
    const hendrixish = style.artistLabels.some((l) => /Hendrix|Page|Slash/.test(l));
    return { notes: bluesLead(project, inst, r, bars, style.density, hendrixish), title: 'Blues-rock lead' };
  }
  if (ph === 'riff') return { notes: riffLine(project, style, inst, r, bars, prog), title: 'Riff' };
  const contour = ph === 'cinematic' ? 'rise' : ph === 'sparse' ? 'fall' : ph === 'smooth' ? 'wave' : r.pick(Object.keys(CONTOUR_NAMES));
  const dens = ph === 'sparse' || ph === 'cinematic' ? 0.6 : ph === 'smooth' ? 0.8 : 1;
  return { notes: generateMelody(project, style, inst, r, bars, prog, contour, dens), title: CONTOUR_NAMES[contour] };
}

// Which sections each part plays in a full song.
const SONG_SECTIONS = {
  drums: [false, true, true, false], bass: [false, true, true, true], chords: [true, true, true, true],
  melody: [true, false, true, false], counter: [false, true, false, true], sfx: [false, true, false, false],
};

function instFor(part, style) {
  if (part.inst && part.inst !== 'guitar') return part.inst;
  if (part.inst === 'guitar') {
    const lead = style.defaults.lead;
    return instrumentById(lead) && instrumentById(lead).cat === 'guitar' ? lead : (style.fx.grit > 0.5 ? 'guitar_overdrive' : 'guitar_clean');
  }
  if (part.role === 'melody') return style.defaults.lead;
  if (part.role === 'sfx') return 'sfx_riser';
  return style.defaults[part.role];
}

// Builds stems for a prompt. ctx: { project, stems (existing), source, sourceKind, fallbackGenreId, seed }
// Returns { spec, style, project (settings to apply), stems: [new stem objects] }.
export function composeFromPrompt(text, ctx) {
  const spec = parsePrompt(text);
  const style = blendStyle(spec, ctx.fallbackGenreId);
  const r = rng(ctx.seed || 7);
  const fresh = !ctx.stems.length;
  const project = { ...ctx.project };
  if (fresh) {
    project.bpm = spec.bpm || Math.round((style.bpm[0] + style.bpm[1]) / 2);
    project.scale = spec.scale || style.scale;
    if (spec.key != null) project.key = spec.key;
    project.genreId = style.id;
  }
  if (spec.bars) project.sectionBars = Math.max(project.sectionBars, spec.bars <= 4 ? 4 : 8);
  const bars = spec.bars || project.sectionBars;
  const progs = style.progs.length ? style.progs : [[1, 4, 5, 1]];
  const prog = (!fresh && project.progression) || r.pick(progs);
  project.progression = prog;
  const words = parseSoundWords(spec.text);
  const sectionMask = (role) => {
    if (spec.section === 'song') return SONG_SECTIONS[role] || [true, true, true, true];
    if (spec.section) return SECTIONS.map((s) => s === spec.section);
    return [true, true, true, true];
  };
  const melodySource = ctx.source && ctx.sourceKind === 'melody' ? ctx.source : null;
  const beatSource = ctx.source && ctx.sourceKind === 'beats' ? ctx.source : null;
  const parts = spec.parts.slice();
  if (spec.section === 'song') {
    parts.push({ role: 'counter' });
    parts.push({ role: 'sfx' });
  }
  const stems = [];
  parts.forEach((part, idx) => {
    const role = part.role === 'counter' ? 'melody' : part.role;
    const instId = part.role === 'counter' ? counterInst(style) : instFor(part, style);
    const inst = instrumentById(instId);
    if (!inst) return;
    // Room and energy come from the style; the instrument brings its own tone; artists shape guitars and synths most.
    const { space, energy, bright, lofi } = style.fx;
    const sound = { ...DEFAULT_SOUND, ...Object.fromEntries(Object.entries({ space, energy, bright, lofi }).filter(([, v]) => v != null)), ...inst.fx };
    const af = style.artistFx;
    const toneKeys = ['guitar', 'synths'].includes(inst.cat) ? Object.keys(af) : ['space', 'energy', 'bright', 'lofi', 'chorus', 'phaser', 'delay'].filter((k) => k in af && inst.role !== 'drums' && inst.role !== 'bass');
    toneKeys.forEach((k) => { sound[k] = af[k]; });
    Object.assign(sound, words);
    if (!['guitar', 'synths'].includes(inst.cat)) { sound.grit = Math.min(sound.grit, inst.fx?.grit ?? 0.15); sound.wah = inst.fx?.wah ?? 0; }
    if (inst.role === 'bass' || inst.role === 'drums') { sound.phaser = 0; sound.chorus = 0; sound.wah = 0; }
    let phrase;
    let title;
    const seed = Math.floor(r.next() * 1e9);
    if (role === 'melody') {
      const src = part.role === 'counter' ? null : melodySource;
      const m = part.role === 'counter'
        ? { notes: generateMelody(project, style, inst, rng(seed), bars, prog, 'wave', 0.55), title: 'Counter-melody' }
        : melodyFor(style, project, inst, rng(seed), bars, prog, src, sound);
      phrase = { bars, notes: m.notes.filter((n) => n.t < bars * 4).map((n) => ({ ...n, d: Math.min(n.d, bars * 4 - n.t) })) };
      title = m.title;
    } else {
      const prefer = role === 'drums' ? (beatSource ? 'Your beat + ' : `${style.name} groove`)
        : role === 'bass' ? `${style.name} bass`
          : role === 'sfx' ? 'Build into the drop'
            : role === 'chords' && CHORD_STYLES[style.chordStyle] ? cap(CHORD_STYLES[style.chordStyle]) : null;
      const opts = wandOptions({
        inst: { ...inst, role }, genre: style, project, sound, source: role === 'drums' ? beatSource : null, sourceKind: role === 'drums' ? 'beats' : 'melody',
        stems: ctx.stems.concat(stems), seed, bars, prefer, history: [], round: 0,
      });
      const chordPick = role === 'chords' ? opts.find((o) => o.progression && o.progression.join() === prog.join()) : null;
      const o = chordPick || opts[0];
      phrase = o.phrase;
      title = o.title;
    }
    if (!phrase.notes.length) return;
    stems.push({
      name: inst.name, title, instrumentId: inst.id, genreId: style.id, role: ['melody', 'chords'].includes(role) && ['melody', 'chords'].includes(inst.role) ? role : inst.role, phrase, sound,
      sections: sectionMask(part.role), swing: style.swing, seed,
    });
  });
  return { spec, style, project, stems };
}

function counterInst(style) {
  const pool = ['strings_ensemble', 'pad_warm', 'ep_1', 'flute', 'synth_pluck', 'vibraphone'];
  const lead = style.defaults.lead;
  return pool.find((p) => p !== lead && p !== style.defaults.chords) || 'pad_warm';
}

// A one-line, human summary of what the composer understood.
export function describeSpec(spec, style, project) {
  const bits = [];
  bits.push(spec.section === 'song' ? 'Whole song (Intro, Verse, Hook, Outro)' : spec.section ? `${spec.section} section` : 'All sections');
  bits.push(style.styleLabel);
  bits.push(spec.parts.map((p) => (p.inst && p.inst !== 'guitar' ? instrumentById(p.inst)?.name : p.inst === 'guitar' ? 'guitar' : p.role)).join(', '));
  bits.push(`${project.bpm} BPM, ${NOTE_NAMES[project.key]} ${(SCALE_LABELS[project.scale] || project.scale).toLowerCase()}`);
  return bits.join(' · ');
}

export const PROMPT_EXAMPLES = [
  '8-bar intro, bluesy guitar riff in the style of Jimi Hendrix and Stevie Ray Vaughan',
  'Full instrumental: dark trap like Metro Boomin, 140 bpm',
  'Chill lo-fi piano chords with jazzy drums, like Nujabes',
  'Uplifting EDM hook with a piano and a big synth lead',
  'Funky bassline and drums, Daft Punk style',
  'Epic cinematic intro with strings and pounding drums, like Hans Zimmer',
];

export { ARTISTS };
