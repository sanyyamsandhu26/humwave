// Checks the zip of stems (js/export/pack.js) and the MIDI clean-up. From the app page's console:
//   (await import('/tools/packtest.js')).run().then(console.table)
// Takes a few seconds, downloads nothing. Every row should say ok: true.
import { buildPack, makeZip } from '../js/export/pack.js';
import { buildMidi } from '../js/export/midi.js';

// Reads a stored zip back through its directory, the way an unzip program does.
async function unzip(blob) {
  const b = new Uint8Array(await blob.arrayBuffer());
  const d = new DataView(b.buffer);
  const end = b.length - 22;
  if (d.getUint32(end, true) !== 0x06054b50) throw new Error('no end record');
  let p = d.getUint32(end + 16, true);
  const files = {};
  for (let i = 0; i < d.getUint16(end + 10, true); i++) {
    if (d.getUint32(p, true) !== 0x02014b50) throw new Error('bad directory entry');
    const size = d.getUint32(p + 24, true);
    const nameLen = d.getUint16(p + 28, true);
    const at = d.getUint32(p + 42, true);
    if (d.getUint32(at, true) !== 0x04034b50) throw new Error('bad file header');
    const start = at + 30 + d.getUint16(at + 26, true);
    files[new TextDecoder().decode(b.subarray(p + 46, p + 46 + nameLen))] = { bytes: b.slice(start, start + size), crc: d.getUint32(p + 16, true) };
    p += 46 + nameLen;
  }
  return files;
}

// Note-ons and note-offs per named track of a MIDI file.
function readMidi(b) {
  const tracks = [];
  let p = 14;
  while (p < b.length) {
    const len = new DataView(b.buffer, b.byteOffset + p + 4).getUint32(0);
    const end = p + 8 + len;
    p += 8;
    const tr = { name: '', events: [] };
    let tick = 0;
    const num = () => { let v = 0; let c; do { c = b[p++]; v = (v << 7) | (c & 127); } while (c & 128); return v; };
    while (p < end) {
      tick += num();
      const st = b[p++];
      if (st === 0xff) { const type = b[p++]; const n = num(); if (type === 3) tr.name = new TextDecoder().decode(b.subarray(p, p + n)); p += n; }
      else if ((st & 0xf0) === 0xc0) p += 1;
      else { tr.events.push({ tick, on: (st & 0xf0) === 0x90, m: b[p] }); p += 2; }
    }
    tracks.push(tr);
  }
  return tracks;
}

const stem = (name, instrumentId, extra = {}) => ({
  id: name, name, title: 'test', instrumentId, sections: [true], muted: false, solo: false, seed: 7,
  sound: { volume: 0.8, humanize: 0.3 }, phrase: { bars: 1, notes: [{ t: 0, d: 1, m: 48, v: 0.8 }] }, ...extra,
});
const fakeAudio = (value) => {
  const buf = new AudioBuffer({ length: 4410, numberOfChannels: 2, sampleRate: 44100 });
  buf.getChannelData(0).fill(value);
  return buf;
};

export async function run() {
  const rows = [];
  const check = (test, ok, got = '') => rows.push({ test, ok: !!ok, got: String(got) });
  const project = { name: 'Pack test', bpm: 140, key: 4, scale: 'minor', genreId: 'trap', sections: ['A'], sectionBars: 1 };

  const crc = (await unzip(makeZip([{ name: 'a', bytes: new TextEncoder().encode('123456789') }]))).a.crc;
  check('zip checksum matches the published CRC-32 example', crc === 0xcbf43926, crc.toString(16));

  const stems = [stem('Drums', 'x-drums'), stem('Muted', 'x', { muted: true }), stem('Same name', 'x'), stem('Same name', 'x'),
    stem('Riser', 'sfx_riser'), stem('Quiet', 'x'), stem('Broken', 'x'), stem('Unused', 'x', { sections: [false] })];
  stems.forEach((s) => { if (s.instrumentId === 'x') s.instrumentId = 'bass_808'; if (s.instrumentId === 'x-drums') s.instrumentId = 'kit_808'; });
  const quietLog = console.error;
  console.error = () => {}; // the "Broken" stem below fails on purpose
  let pack;
  const muteSeen = [];
  try {
    pack = await buildPack(project, stems, {
      render: async (p, [s]) => {
        muteSeen.push(s.muted);
        stems[2].name = 'Edited while rendering';
        if (s.name === 'Broken') throw new Error('on purpose');
        return fakeAudio(s.name === 'Quiet' ? 0 : 0.5);
      },
    });
  } finally { console.error = quietLog; }
  const files = await unzip(pack.blob);
  const names = Object.keys(files).map((n) => n.split('/')[1]);
  check('zip is named with tempo and key', pack.filename === 'pack-test-140bpm-Emin.zip', pack.filename);
  check('stems keep their order and never share a name', names.slice(0, 5).join() === '01-drums.wav,02-muted.wav,03-same-name.wav,04-same-name.wav,05-riser.wav', names.join());
  check('a muted stem is still rendered with sound', muteSeen.every((m) => m === false));
  check('silent, broken and unused stems are reported', pack.missing.map((m) => m.name).join() === 'Quiet,Broken,Unused', pack.missing.map((m) => `${m.name}: ${m.why}`).join('; '));
  const text = new TextDecoder().decode(files['pack-test-140bpm-Emin/READ ME.txt'].bytes);
  check('read-me has tempo, key and what is missing', ['Tempo: 140 BPM', 'Key: E Minor', 'Quiet (it came out silent)', 'sound effects: Riser'].every((t) => text.includes(t)));
  const midi = readMidi(files['pack-test-140bpm-Emin/pack-test-140bpm-Emin.mid'].bytes);
  check('MIDI has no riser and no unused stem', midi.length === 7 && !midi.some((t) => /Riser|Unused/.test(t.name)), midi.map((t) => t.name).join());

  const over = readMidi(buildMidi([{ name: 'o', channel: 0, program: 0, notes: [{ t: 0, d: 1.02, m: 60, v: 1 }, { t: 1, d: 1, m: 60, v: 1 }] }], 120))[1].events;
  check('a repeated note is not cut short by the one before', over.map((e) => `${e.on ? 'on' : 'off'}${e.tick}`).join() === 'on0,off480,on480,off960', over.map((e) => `${e.on ? 'on' : 'off'}${e.tick}`).join());

  // The real renderer, two short stems.
  const real = await buildPack(project, [stem('Kick', 'kit_808', { phrase: { bars: 1, notes: [{ t: 0, d: 0.5, m: 36, v: 1 }] } }), stem('Bass', 'bass_808')]);
  const wavs = Object.entries(await unzip(real.blob)).filter(([n]) => n.endsWith('.wav')).map(([, f]) => f.bytes);
  check('real stems: two WAVs of the same length', wavs.length === 2 && wavs[0].length === wavs[1].length && String.fromCharCode(...wavs[0].slice(0, 4)) === 'RIFF', wavs.map((w) => w.length).join());
  return rows;
}
