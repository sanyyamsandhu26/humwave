// Turns stems into timed events for the whole song (used for playback, WAV and MIDI export).
import { genreById } from './data/genres.js';
import { instrumentById } from './data/instruments.js';
import { rng } from './theory.js';

export const SECTION_NAMES = ['Intro', 'Verse', 'Hook', 'Outro'];

export function songBeats(project) {
  return project.sections.length * project.sectionBars * 4;
}

// Swing pushes every second 16th note later. swing 0.5 = straight, ~0.66 = triplet feel.
export function swingBeat(t, swing) {
  const pos = Math.round(t * 4);
  if (Math.abs(t * 4 - pos) < 0.01 && pos % 2 === 1) return t + (swing - 0.5) * 0.5;
  return t;
}

export function stemSound(stem) {
  return { ...stem.sound };
}

// Events for one stem looped over a span. With song=true, it follows the stem's section switches.
export function stemEvents(stem, project, { song = true, loopBeats = null } = {}) {
  const genre = genreById(stem.genreId || project.genreId);
  const swing = stem.swing ?? genre.swing ?? 0.5;
  const phrase = stem.phrase;
  const len = Math.max(1, phrase.bars) * 4;
  const r = rng(stem.seed || 7);
  const human = (stem.sound && stem.sound.humanize) ?? 0.3;
  const isDrum = instrumentById(stem.instrumentId).role === 'drums';
  const events = [];
  const pushLoop = (offset, spanBeats) => {
    for (let rep = 0; rep * len < spanBeats - 0.001; rep++) {
      phrase.notes.forEach((n) => {
        const local = rep * len + n.t;
        if (local >= spanBeats - 0.001) return;
        let t = swingBeat(n.t, swing) + rep * len + offset;
        t += (r.next() - 0.5) * human * 0.03;
        const v = Math.max(0.05, Math.min(1, n.v * (1 - human * 0.15 + r.next() * human * 0.3)));
        const d = Math.min(n.d, spanBeats - local);
        events.push({ t: Math.max(0, t), d: Math.max(0.05, d), m: n.m, v, glide: n.glide, bend: n.bend, slide: n.slide, vib: n.vib, mute: n.mute, drum: isDrum });
      });
    }
  };
  if (!song) {
    pushLoop(0, loopBeats || len);
  } else {
    const secBeats = project.sectionBars * 4;
    project.sections.forEach((_, i) => { if (stem.sections[i]) pushLoop(i * secBeats, secBeats); });
  }
  return events.sort((a, b) => a.t - b.t);
}

export function audibleStems(project, stems) {
  const solo = stems.some((s) => s.solo);
  return stems.filter((s) => (solo ? s.solo : !s.muted));
}
