// Writes Standard MIDI Files (type 1). Each stem becomes its own track, named after the stem,
// so FL Studio can give each one its own channel (File > Import > MIDI file).

const PPQ = 480;

function vlq(n) {
  const bytes = [n & 0x7f];
  n >>= 7;
  while (n > 0) { bytes.unshift((n & 0x7f) | 0x80); n >>= 7; }
  return bytes;
}
const str = (s) => [...unescape(encodeURIComponent(s))].map((c) => c.charCodeAt(0));
const u32 = (n) => [(n >>> 24) & 255, (n >>> 16) & 255, (n >>> 8) & 255, n & 255];
const u16 = (n) => [(n >>> 8) & 255, n & 255];

function chunk(type, data) { return [...str(type), ...u32(data.length), ...data]; }

function trackData(events) {
  // events: [{tick, bytes}] sorted
  events.sort((a, b) => a.tick - b.tick || a.order - b.order);
  const out = [];
  let last = 0;
  events.forEach((e) => { out.push(...vlq(Math.max(0, e.tick - last)), ...e.bytes); last = e.tick; });
  out.push(0, 0xff, 0x2f, 0);
  return out;
}

// tracks: [{ name, channel, program, notes: [{t (beats), d (beats), m, v}] }]
export function buildMidi(tracks, bpm, timeSig = [4, 4]) {
  const tempo = Math.round(60000000 / bpm);
  const tempoTrack = trackData([
    { tick: 0, order: 0, bytes: [0xff, 0x03, ...vlq(str('Humwave').length), ...str('Humwave')] },
    { tick: 0, order: 1, bytes: [0xff, 0x51, 0x03, (tempo >> 16) & 255, (tempo >> 8) & 255, tempo & 255] },
    { tick: 0, order: 2, bytes: [0xff, 0x58, 0x04, timeSig[0], 2, 24, 8] },
  ]);
  const chunks = [chunk('MTrk', tempoTrack)];
  tracks.forEach((tr) => {
    const ch = tr.channel & 15;
    const ev = [{ tick: 0, order: 0, bytes: [0xff, 0x03, ...vlq(str(tr.name).length), ...str(tr.name)] }];
    if (tr.program != null && ch !== 9) ev.push({ tick: 0, order: 1, bytes: [0xc0 | ch, tr.program & 127] });
    // Last note first, so each note can end where the same pitch starts again. Overlapping notes
    // on one pitch would otherwise cut the second one short.
    const nextOn = {};
    [...tr.notes].sort((a, b) => b.t - a.t).forEach((n) => {
      const on = Math.round(n.t * PPQ);
      const m = Math.max(0, Math.min(127, Math.round(n.m)));
      let off = Math.max(on + 1, Math.round((n.t + n.d) * PPQ));
      if (nextOn[m] > on) off = Math.min(off, nextOn[m]);
      nextOn[m] = on;
      const v = Math.max(1, Math.min(127, Math.round(n.v * 127)));
      ev.push({ tick: on, order: 3, bytes: [0x90 | ch, m, v] });
      ev.push({ tick: off, order: 2, bytes: [0x80 | ch, m, 0] });
    });
    chunks.push(chunk('MTrk', trackData(ev)));
  });
  const header = chunk('MThd', [...u16(1), ...u16(chunks.length), ...u16(PPQ)]);
  return new Uint8Array([...header, ...chunks.flat()]);
}

export function downloadBytes(bytes, filename, mime) {
  const blob = new Blob([bytes], { type: mime });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url; a.download = filename;
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 5000);
}
