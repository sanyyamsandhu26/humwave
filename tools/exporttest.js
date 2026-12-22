// Test bench for the start of WAV exports (js/export/render.js), under a minute.
// The same note is played on beats 1, 3, 5 and 7. The first one must be as loud as the later ones, and must
// start on the beat (0:00), so exports keep their punch and line up with the MIDI export in a DAW.
// Run in the browser console on the app page:
//   (await import('/tools/exporttest.js')).run().then(console.table)
import { renderStems as appRender } from '../js/export/render.js';

const CASES = [['kit_808', 36], ['kit_909', 36], ['kit_808', 38], ['kit_rock', 38], ['bass_808', 40], ['bass_synth', 40], ['piano_grand', 60], ['kit_909', 36, { grit: 0.5 }]];
const GAP = 1; // seconds between hits (2 beats at 120 BPM)

async function hits(render, instrumentId, m, sound) {
  const notes = [0, 2, 4, 6].map((t) => ({ t, d: 0.5, m, v: 0.9 }));
  const stem = { instrumentId, genreId: 'trap', seed: 1, sound: { volume: 0.8, humanize: 0, space: 0, ...sound }, sections: [true], phrase: { bars: 2, notes } };
  const buf = await render({ bpm: 120, sectionBars: 2, sections: [0], genreId: 'trap' }, [stem], { song: false, tail: 0.5 });
  const d = buf.getChannelData(0);
  const sr = buf.sampleRate;
  const rms = notes.map((_, k) => {
    let e = 0;
    for (let i = 0; i < sr * 0.1; i++) e += d[k * GAP * sr + i] ** 2;
    return Math.sqrt(e / (sr * 0.1));
  });
  const later = (rms[1] + rms[2] + rms[3]) / 3;
  // Where the first hit begins: the first sample above 2% of the file's peak.
  let peak = 0;
  for (let i = 0; i < d.length; i++) peak = Math.max(peak, Math.abs(d[i]));
  const start = d.findIndex((x) => Math.abs(x) > peak * 0.02) / sr;
  return { firstDb: 20 * Math.log10(rms[0] / later), startMs: start * 1000, seconds: buf.duration };
}

export async function run({ render = appRender } = {}) {
  const rows = [];
  for (const [id, m, sound] of CASES) {
    const h = await hits(render, id, m, sound);
    // Noise-based drums differ by up to about 1 dB from hit to hit on their own.
    const ok = Math.abs(h.firstDb) < 1.5 && h.startMs < 5 && Math.abs(h.seconds - 4.5) < 0.01;
    rows.push({ sound: `${id} ${m}${sound ? ' ' + JSON.stringify(sound) : ''}`, firstHitDb: +h.firstDb.toFixed(1), startMs: +h.startMs.toFixed(1), seconds: +h.seconds.toFixed(3), ok });
  }
  return rows;
}
