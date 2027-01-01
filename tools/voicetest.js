// Test bench for "Keep my voice": a recording as a stem (js/audio/voicetake.js, takes in js/history.js).
// Uses the app's real buttons with a made-up hum. Puts your song and recordings back afterwards.
// Start with File > New project, then in the browser console on the app page, after clicking the page once:
//   (await import('/tools/voicetest.js')).run().then(console.table)
import { player } from '../js/audio/player.js';
import { saveTake, listTakes, deleteTake, addTake, getTake } from '../js/history.js';
import { packRecordings, unpackRecordings, takeInstrument } from '../js/audio/voicetake.js';

const $ = (id) => document.getElementById(id);
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
async function until(ok, ms = 15000) {
  const end = performance.now() + ms;
  while (!(await ok())) { if (performance.now() > end) return false; await wait(25); }
  return true;
}

// Hummed notes, one per beat with a gap after each, starting `lead` seconds in.
function hum(sr, bpm, beats, lead = 0, amp = 0.05) {
  const spb = 60 / bpm;
  const x = new Float32Array(Math.round((lead + beats * spb) * sr));
  const scale = [0, 3, 5, 7, 7, 5, 3, 0];
  let ph = 0;
  for (let i = 0; i < x.length; i++) {
    const t = i / sr - lead;
    if (t < 0) continue;
    const n = Math.floor(t / spb), u = t - n * spb, len = spb * 0.75;
    if (u >= len) continue;
    ph += (2 * Math.PI * 220 * 2 ** (scale[n % 8] / 12)) / sr;
    x[i] = amp * Math.min(1, u / 0.01, (len - u) / 0.03) * (Math.sin(ph) + 0.4 * Math.sin(2 * ph));
  }
  return x;
}
// Times (s) where sound starts after a quiet stretch.
function onsets(buf, thr) {
  const x = buf.getChannelData(0), sr = buf.sampleRate, out = [];
  let quiet = 1e9;
  for (let i = 0; i < x.length; i++) {
    if (Math.abs(x[i]) > thr) { if (quiet > sr * 0.05) out.push(i / sr); quiet = 0; } else quiet++;
  }
  return out;
}
// How far (ms) the repeats of a loop are from where they should be: the shift that fits each one best on the
// second repeat (the first differs a little, because the compressors are still settling).
function repeatError(buf, lenSec, count) {
  const x = buf.getChannelData(0), sr = buf.sampleRate, n = Math.round(sr * 0.5);
  const at = (r) => Math.round(r * lenSec * sr);
  let worst = 0;
  for (let r = 2; r < count; r++) {
    let best = -Infinity, lag = 0;
    for (let d = -400; d <= 400; d++) {
      let sum = 0;
      for (let i = 400; i < n; i += 3) sum += x[at(1) + i] * x[at(r) + i + d];
      if (sum > best) { best = sum; lag = d; }
    }
    worst = Math.max(worst, Math.abs(lag) / sr * 1000);
  }
  return worst;
}
const peakOf = (buf) => buf.getChannelData(0).reduce((a, v) => Math.max(a, Math.abs(v)), 0);
const DRY = { bright: 1, space: 0, energy: 0 };

export async function run() {
  const app = window.humwave, { state, rt } = app;
  if (rt.rec !== 'idle' || rt.source || state.stems.length) throw new Error('Use File > New project first.');
  await window.Tone.start();
  const rows = [];
  const check = (test, ok, note = '') => rows.push({ test, ok: !!ok, note: String(note) });
  const before = { project: JSON.stringify(state.project), instrumentId: state.instrumentId };
  const mine = await listTakes();
  const had = new Set(mine.map((t) => t.id));
  const sr = 44100, bpm = 100, spb = 0.6;
  const takeIn = async (x, opts) => {
    $('clearRec').click();
    app.analyse(x, sr, opts);
    return until(() => rt.rec === 'idle' && rt.source);
  };
  const keep = async () => { const n = state.stems.length; $('keepVoice').click(); return until(() => state.stems.length > n, 3000); };
  const render = (stem, opts = {}) => app.renderAudio(state.project, [{ ...stem, sound: { ...stem.sound, ...DRY } }], { song: true, tail: 0.5, ...opts });
  try {
    state.instrumentId = 'guitar_fuzz'; // anything that hears notes, not drum hits
    Object.assign(state.project, { bpm, sectionBars: 4 });

    // 1. Count-in take: two bars, repeated to fill every section.
    await takeIn(hum(sr, bpm, 8), { bars: 2, aligned: true });
    check('button appears after a take', !$('keepVoice').hidden);
    check('Keep my voice adds a stem', await keep() && takeInstrument(state.stems[0].instrumentId));
    $('keepVoice').click(); await wait(300);
    check('the same take is added once', state.stems.length === 1);
    const s = state.stems[0];
    const wav = await render(s);
    const on = onsets(wav, 0.02 * peakOf(wav) + 0.002);
    const beats = state.project.sections.length * 16;
    const late = on.map((t, i) => (t - i * spb) * 1000);
    const drift = repeatError(wav, 8 * spb, beats / 8);
    check('every repeat is in time in the WAV', on.length === beats && drift < 2, `${on.length}/${beats} notes, first at ${late[0]?.toFixed(1)} ms, repeats within ${drift.toFixed(2)} ms`);

    // 2. Section switches and microphone level.
    const off = await render({ ...s, sections: s.sections.map((_, i) => i === 1) });
    const o2 = onsets(off, 0.01);
    check('only plays in its sections', o2.length === 16 && Math.abs(o2[0] - 16 * spb) < 0.05, `${o2.length} notes, first at ${o2[0]?.toFixed(2)} s`);

    // 3. Starting in the middle, as after any edit while the song plays.
    const level = () => Math.max(...player.master.wave.getValue().map(Math.abs));
    await player.playSong(state.project, state.stems, { fromBeat: 2.1 });
    let heard = 0;
    for (const end = performance.now() + 700; performance.now() < end;) { heard = Math.max(heard, level()); await wait(15); }
    check('heard at once when starting mid-recording', heard > 0.02, `peak ${heard.toFixed(3)}`);
    await player.stop(); await wait(250);
    check('Stop silences it', level() < 0.01, `peak ${level().toFixed(4)}`);
    const wasKey = state.project.key, wasNotes = JSON.stringify(s.phrase);
    $('key').value = String((wasKey + 2) % 12); $('key').onchange({ target: $('key') });
    check('a key change is flagged on the stem', /sung in/.test($('stems').textContent) && JSON.stringify(s.phrase) === wasNotes);
    $('key').value = String(wasKey); $('key').onchange({ target: $('key') });
    $('bpm').value = '120'; $('bpm').onchange({ target: $('bpm') });
    check('a tempo change is flagged on the stem', /recorded at 100 BPM/.test($('stems').textContent));
    $('bpm').value = '100'; $('bpm').onchange({ target: $('bpm') });
    check('and cleared when it fits again', !/recorded at|sung in/.test($('stems').textContent));

    // 4. Without a count-in: 1.3 s of silence first. The voice must line up with the detected notes.
    await takeIn(hum(sr, bpm, 8, 1.3), { aligned: false });
    const firstNote = rt.source.notes[0].t * spb;
    await keep();
    const free = await render(state.stems[1]);
    const f0 = onsets(free, 0.01)[0];
    check('free recording lines up with its notes', Math.abs(f0 - late[0] / 1000 - firstNote) < 0.03, `voice ${f0?.toFixed(3)} s, notes ${firstNote.toFixed(3)} s`);

    // 5. Loud and quiet microphones end up alike.
    await takeIn(hum(sr, bpm, 8, 0, 0.006), { bars: 2, aligned: true }); await keep();
    const quiet = await render(state.stems[2]);
    const diff = 20 * Math.log10(peakOf(quiet) / peakOf(wav));
    check('an 18 dB quieter take comes out as loud', Math.abs(diff) < 1.5, `${diff.toFixed(1)} dB`);

    // 6. Recordings in use survive the 40-take limit, unused ones still go.
    const used = takeInstrument(s.instrumentId).src.id;
    const spare = await saveTake(new Float32Array(50), sr, {});
    for (let i = 0; i < 45; i++) await saveTake(new Float32Array(50), sr, {});
    const left = await listTakes();
    check('recordings in the song are never deleted', await getTake(used) && !(await getTake(spare)), `${left.length} takes kept`);

    // 7. Project file on another computer: same number there, different recording.
    const file = JSON.stringify({ project: state.project, stems: [s], recordings: await packRecordings([s]) });
    const orig = await getTake(used);
    await deleteTake(used);
    await addTake({ ...orig, time: orig.time + 5, pcm: new Int16Array(orig.length).buffer });
    const opened = JSON.parse(await (await unpackRecordings(new Blob([file]))).text());
    const again = await render(opened.stems[0]);
    const a = wav.getChannelData(0), b = again.getChannelData(0);
    let worst = 0;
    for (let i = 0; i < a.length; i++) worst = Math.max(worst, Math.abs(a[i] - b[i]));
    check('project file brings the recording along', opened.stems[0].instrumentId !== s.instrumentId && !opened.recordings && worst < 0.001, `${Math.round(file.length / 1024)} KB, largest difference ${worst.toExponential(1)}`);
    const plain = '{"project":{},"stems":[{"instrumentId":"x"}]}';
    check('other files pass through unchanged', await (await unpackRecordings(new Blob([plain]))).text() === plain && await (await unpackRecordings(new Blob(['no']))).text() === 'no');
    // A song whose recording is gone. Another number, because the real one is still in memory.
    const lost = { ...s, id: 'lost', instrumentId: 'take:999999:1:0' };
    const err = await render(lost).then(() => '', (e) => e.message);
    check('a missing recording is explained', /isn't on this device/.test(err), err);
    await player.playSong(state.project, state.stems);
    heard = 0;
    for (const end = performance.now() + 900; performance.now() < end;) { heard = Math.max(heard, level()); await wait(15); }
    check('the app still plays after a failed export', heard > 0.02, `peak ${heard.toFixed(3)}`);
  } finally {
    await player.stop();
    $('clearRec').click();
    state.stems.length = 0;
    Object.assign(state.project, JSON.parse(before.project));
    state.instrumentId = before.instrumentId;
    for (const t of await listTakes()) if (!had.has(t.id)) await deleteTake(t.id);
    for (const t of mine) if (!(await getTake(t.id))) await addTake(t);
    $('bpm').value = String(state.project.bpm); $('bpm').onchange({ target: $('bpm') });
    window.dispatchEvent(new Event('resize'));
  }
  return rows;
}
