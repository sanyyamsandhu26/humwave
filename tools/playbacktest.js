// Playback bench: "the last thing you pressed wins", even while sounds are still loading.
// Run it from the app's page (console): (await import('/tools/playbacktest.js')).run().then(console.table)
// Every voice is made to load slowly, then buttons are "pressed" on top of each other. It uses its own
// Player and made-up stems, so your song is not touched. Takes about 10 seconds.
import { Player } from '../js/audio/player.js';
import { Voice } from '../js/audio/voice.js';
import { instrumentById } from '../js/data/instruments.js';

const LOAD_MS = 400;
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const project = { bpm: 120, key: 0, scale: 'minor', genreId: 'bluesrock60s', sections: ['Intro'], sectionBars: 1, progression: null };
const phrase = (m) => ({ bars: 1, notes: [0, 1, 2, 3].map((t) => ({ t, d: 0.5, m, v: 0.5 })) });
// A code-made synth, so nothing is downloaded. Each stem or idea plays its own single note, to tell them apart.
const stem = (id, m) => ({ id, name: id, title: id, instrumentId: inst.id, genreId: project.genreId, role: inst.role, phrase: phrase(m), sound: { humanize: 0, volume: 0.2 }, sections: [true], muted: false, solo: false, seed: 1 });
let inst;

const SCENARIOS = {
  'preview A, then preview B': { want: [62], go: (p) => { p.preview(idea(60)); p.preview(idea(62)); } },
  'preview A, B a moment later': { want: [62], go: async (p) => { p.preview(idea(60)); await wait(LOAD_MS / 2); p.preview(idea(62)); } },
  'preview, then stop': { want: [], go: async (p) => { p.preview(idea(60)); await wait(LOAD_MS / 2); p.stop(); } },
  'play song, then stop': { want: [], go: async (p) => { p.playSong(project, [stem('a', 60)]); await wait(LOAD_MS / 2); p.stop(); } },
  'play song, then preview': { want: [62], go: async (p) => { p.playSong(project, [stem('a', 60)]); await wait(LOAD_MS / 2); p.preview(idea(62)); } },
  'preview, then play song': { want: [60], go: async (p) => { p.preview(idea(62)); await wait(LOAD_MS / 2); p.playSong(project, [stem('a', 60)]); } },
  'song restarted while loading': { want: [60], go: async (p) => { p.playSong(project, [stem('a', 60)]); await wait(LOAD_MS / 2); p.playSong(project, [stem('a', 60)]); } },
  'song replaced while loading': { want: [64], go: async (p) => { p.playSong(project, [stem('a', 60)]); await wait(LOAD_MS / 2); p.playSong(project, [stem('b', 64)]); } },
  'audition, then stop': { want: [], go: async (p) => { p.audition(inst, { volume: 0.2 }, phrase(60).notes, 120); await wait(LOAD_MS / 2); p.stop(); } },
  'just play (control)': { want: [60], go: (p) => { p.playSong(project, [stem('a', 60)]); } },
};
const idea = (m) => ({ phrase: phrase(m), inst, sound: { humanize: 0, volume: 0.2 }, project });

export async function run({ instrumentId = 'synth_saw' } = {}) {
  await window.Tone.start();
  inst = instrumentById(instrumentId);
  const init = Voice.prototype._init;
  const play = Voice.prototype.play;
  const heard = [];
  Voice.prototype._init = async function slowInit() { await wait(LOAD_MS); return init.call(this); };
  Voice.prototype.play = function countedPlay(m, ...rest) { if (this.src && !this.disposed) heard.push(m); return play.call(this, m, ...rest); };
  const rows = [];
  try {
    for (const [name, s] of Object.entries(SCENARIOS)) {
      const p = new Player();
      heard.length = 0;
      await s.go(p);
      await wait(LOAD_MS + 850); // long enough to load and play two beats (three at most)
      const got = [...new Set(heard)].sort();
      const perBeat = p.parts.length;
      const shouldPlay = s.want.length > 0;
      const ok = got.join() === s.want.join() && perBeat === (shouldPlay ? 1 : 0) && (p.mode === 'stopped') === !shouldPlay;
      rows.push({ scenario: name, wanted: s.want.join() || 'silence', heard: got.join() || 'silence', layers: perBeat, mode: p.mode, ok });
      await p.stop();
      p.voices.forEach((v) => v.voice.dispose());
    }
  } finally {
    Voice.prototype._init = init;
    Voice.prototype.play = play;
  }
  return rows;
}
