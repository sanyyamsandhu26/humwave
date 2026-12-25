// The "FL Studio pack": one zip with a WAV per stem, the MIDI file and a short read-me.
import { instrumentById } from '../data/instruments.js';
import { NOTE_NAMES, SCALE_LABELS, isMinorish } from '../theory.js';
import { stemEvents } from '../song.js';
import { buildMidi } from './midi.js';
import { renderStems, encodeWav } from './render.js';

export const safeName = (s) => (s || 'humwave').replace(/[^\w\- ]+/g, '').trim().replace(/\s+/g, '-').toLowerCase() || 'humwave';

const bpmText = (bpm) => String(Math.round(bpm * 100) / 100);

// "midnight-140bpm-Emin"
export function packName(project) {
  return `${safeName(project.name)}-${bpmText(project.bpm)}bpm-${NOTE_NAMES[project.key]}${isMinorish(project.scale) ? 'min' : 'maj'}`;
}

// ---------------- MIDI ----------------
// Effects made by code (risers, impacts...) have no MIDI instrument: they would arrive as one long
// piano note, so they are left out and returned in `skipped`.
export function midiTracks(project, stems, { song = true } = {}) {
  let ch = 0;
  const tracks = [];
  const skipped = [];
  stems.forEach((s) => {
    const i = instrumentById(s.instrumentId);
    const isDrum = i.role === 'drums';
    if (i.role === 'sfx' && i.program == null) { skipped.push(s); return; }
    const channel = isDrum ? 9 : ch;
    if (!isDrum) ch = ch === 8 ? 10 : (ch + 1) % 16;
    const clean = { ...s, sound: { ...s.sound, humanize: 0 } };
    tracks.push({ name: `${s.name} - ${s.title}`, channel, program: i.program ?? 0, notes: stemEvents(clean, project, { song }) });
  });
  return { tracks, skipped };
}

// ---------------- Zip ----------------
const CRC = new Uint32Array(256).map((_, n) => {
  let c = n;
  for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  return c;
});
function crc32(bytes) {
  let c = 0xffffffff;
  for (let i = 0; i < bytes.length; i++) c = CRC[(c ^ bytes[i]) & 255] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

// files: [{ name, bytes }]. Stored without compression, because WAV hardly shrinks.
export function makeZip(files, date = new Date()) {
  const time = (date.getHours() << 11) | (date.getMinutes() << 5) | (date.getSeconds() >> 1);
  const day = ((date.getFullYear() - 1980) << 9) | ((date.getMonth() + 1) << 5) | date.getDate();
  const parts = [];
  const directory = [];
  let offset = 0;
  files.forEach(({ name, bytes }) => {
    const nameBytes = new TextEncoder().encode(name);
    // The 26 bytes that a file's own header and its directory entry have in common.
    const common = new DataView(new ArrayBuffer(26));
    common.setUint16(0, 20, true); // zip version 2.0
    common.setUint16(2, 0x0800, true); // names are UTF-8
    common.setUint16(6, time, true);
    common.setUint16(8, day, true);
    common.setUint32(10, crc32(bytes), true);
    common.setUint32(14, bytes.length, true);
    common.setUint32(18, bytes.length, true);
    common.setUint16(22, nameBytes.length, true);
    parts.push(new Uint8Array([0x50, 0x4b, 3, 4]), common.buffer, nameBytes, bytes);
    const rest = new DataView(new ArrayBuffer(14));
    rest.setUint32(10, offset, true);
    directory.push(new Uint8Array([0x50, 0x4b, 1, 2, 20, 0]), common.buffer, rest.buffer, nameBytes);
    offset += 30 + nameBytes.length + bytes.length;
  });
  const end = new DataView(new ArrayBuffer(22));
  end.setUint32(0, 0x06054b50, true);
  end.setUint16(8, files.length, true);
  end.setUint16(10, files.length, true);
  end.setUint32(12, directory.reduce((n, p) => n + p.byteLength, 0), true);
  end.setUint32(16, offset, true);
  return new Blob([...parts, ...directory, end.buffer], { type: 'application/zip' });
}

// ---------------- The pack ----------------
function isSilent(buf) {
  for (let c = 0; c < buf.numberOfChannels; c++) {
    if (buf.getChannelData(c).some((v) => Math.abs(v) > 0.0001)) return false; // -80 dBFS
  }
  return true;
}

function readMe(project, { wavs, midi, skipped, missing }) {
  const bpm = bpmText(project.bpm);
  const lines = [
    `${project.name || 'Humwave song'}`,
    `Tempo: ${bpm} BPM`,
    `Key: ${NOTE_NAMES[project.key]} ${SCALE_LABELS[project.scale] || project.scale}`,
    '',
    'THE SOUND (WAV files)',
    `1. In FL Studio, set the tempo to ${bpm}.`,
    '2. Drop the WAV files on the Playlist, one per track, all starting at bar 1.',
    '   They are all the same length, so they line up.',
    '3. Each file went through Humwave\'s master effects on its own, so the mix can sound a little',
    '   different from the song in Humwave. If it is too loud together, turn the tracks down.',
    '',
    ...wavs.map((w) => `   ${w.file}${w.muted ? '   (muted in Humwave)' : ''}`),
  ];
  if (midi) {
    lines.push('', 'THE NOTES (MIDI file)',
      '1. Choose File > Import > MIDI file and pick the .mid file.',
      '2. Tick "Create one channel per track". Leave "Realign events" off.',
      `3. Check that the tempo says ${bpm}. If not, type it in.`,
      '4. Pick a sound for each channel. For drums, try FPC: the drums use General MIDI note numbers.',
      '   The MIDI notes sit exactly on the beat; the WAV files keep the small human timing.');
  }
  if (skipped.length) lines.push('', `Not in the MIDI file, because they are sound effects: ${skipped.map((s) => s.name).join(', ')}.`);
  if (missing.length) lines.push('', 'No WAV file for:', ...missing.map((m) => `   ${m.name} (${m.why})`));
  return new TextEncoder().encode(lines.join('\r\n') + '\r\n');
}

// Renders every stem and returns { blob, filename, wavs, missing, skipped }.
// A stem that fails or comes out silent never costs you the others: it is listed in `missing`.
export async function buildPack(liveProject, liveStems, { onProgress = () => {}, render = renderStems } = {}) {
  // Work on a copy, so edits made while it renders can't mix two versions of the song.
  const { project, stems } = JSON.parse(JSON.stringify({ project: liveProject, stems: liveStems }));
  const folder = packName(project);
  const files = [];
  const wavs = [];
  const missing = [];
  const used = stems.filter((s) => s.phrase.notes.length && project.sections.some((_, i) => s.sections[i]));
  for (let i = 0; i < stems.length; i++) {
    const s = stems[i];
    if (!used.includes(s)) { missing.push({ name: s.name, why: 'not used in any section' }); continue; }
    onProgress(i + 1, stems.length, s);
    try {
      const buf = await render(project, [{ ...s, muted: false, solo: false }], { song: true });
      if (isSilent(buf)) { missing.push({ name: s.name, why: 'it came out silent' }); continue; }
      const file = `${String(i + 1).padStart(2, '0')}-${safeName(s.name)}.wav`;
      files.push({ name: `${folder}/${file}`, bytes: encodeWav(buf) });
      wavs.push({ file, muted: s.muted });
    } catch (e) {
      console.error(e);
      missing.push({ name: s.name, why: 'it could not be rendered' });
    }
  }
  const { tracks, skipped } = midiTracks(project, used);
  if (tracks.length) files.push({ name: `${folder}/${folder}.mid`, bytes: buildMidi(tracks, project.bpm) });
  if (!files.length) throw new Error('no stem made any sound');
  files.push({ name: `${folder}/READ ME.txt`, bytes: readMe(project, { wavs, midi: tracks.length > 0, skipped, missing }) });
  return { blob: makeZip(files), filename: `${folder}.zip`, wavs, missing, skipped };
}
