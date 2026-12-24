// Presses the real Record button in every awkward moment and checks that it always obeys.
// Needs no microphone: a synthetic hum (plus the app's own sound, like speakers in a room) stands in for it.
// Reload the page, click it once so audio may start, then run in its console:
//   (await import('/tools/taketest.js')).run().then(console.table)
// Takes about 30 s. The takes it makes are added to Versions > Your recordings.

const wait = (ms) => new Promise((r) => { setTimeout(r, ms); });
async function until(fn, ms) {
  const end = performance.now() + ms;
  while (performance.now() < end) { if (fn()) return true; await wait(15); }
  return !!fn();
}

export async function run() {
  const { state, rt, player } = window.humwave;
  const T = window.Tone;
  const $ = (id) => document.getElementById(id);
  await T.start();
  const ctx = T.getContext().rawContext;

  // The stand-in microphone: 0.3 s notes with 0.15 s gaps, forever.
  const room = ctx.createMediaStreamDestination();
  const osc = ctx.createOscillator();
  const env = ctx.createGain();
  osc.type = 'sawtooth';
  env.gain.value = 0;
  osc.connect(env); env.connect(room);
  const t0 = ctx.currentTime + 0.05;
  for (let i = 0; i < 250; i++) {
    const t = t0 + i * 0.45;
    osc.frequency.setValueAtTime([220, 246.94, 261.63, 293.66][i % 4], t);
    env.gain.setTargetAtTime(0.2, t, 0.008);
    env.gain.setTargetAtTime(0, t + 0.3, 0.015);
  }
  osc.start();
  const tap = ctx.createAnalyser(); // hears what the app plays (the clicks)
  tap.fftSize = 2048;
  T.connect(T.getDestination(), tap);
  T.connect(T.getDestination(), room);
  const peak = () => { const d = new Float32Array(2048); tap.getFloatTimeDomainData(d); return d.reduce((m, x) => Math.max(m, Math.abs(x)), 0); };
  async function loudest(ms) { let m = 0; const end = performance.now() + ms; while (performance.now() < end) { m = Math.max(m, peak()); await wait(20); } return m; }

  const media = navigator.mediaDevices;
  let asked = 0;
  media.getUserMedia = async () => { asked++; await wait(250); return room.stream; };
  const saved = { metronome: state.metronome, playAlong: state.playAlong, recBars: state.recBars, bpm: state.project.bpm };
  Object.assign(state, { metronome: true, playAlong: false, recBars: 2 });
  state.project.bpm = 140;
  const beat = 60 / 140 * 1000;

  const press = () => $('recBtn').click();
  const esc = () => document.body.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
  const phase = (p, ms = 4000) => until(() => rt.rec === p, ms);
  const settle = async () => { await until(() => rt.rec === 'idle', 9000); await wait(1300); };
  const rows = [];
  async function check(name, fn) {
    let ok = false; let detail = '';
    try { [ok, detail] = await fn(); } catch (e) { detail = String(e); }
    rows.push({ name, ok: !!ok, detail });
    // Get a stuck recording going again, so one failure doesn't spoil the next check.
    if (rt.rec === 'recording' && !(await until(() => rt.rec === 'idle', 6000))) { state.metronome = false; press(); }
    await settle();
    state.metronome = true;
    await player.stop();
  }

  await check('double press while the mic opens starts one take', async () => {
    press(); press();
    await phase('countin');
    await phase('recording');
    await phase('idle', 7000);
    return [asked === 1, `asked for the mic ${asked}x`];
  });
  await check('a full take is untouched', async () => {
    const id = rt.sourceId; rt.lastSync = null;
    press(); await phase('countin'); await phase('recording');
    const t = performance.now();
    await phase('idle', 7000);
    const sec = (performance.now() - t) / 1000;
    return [rt.sourceId === id + 1 && rt.source.bars === 2 && rt.source.notes.length >= 6 && rt.lastSync && rt.lastSync.ok,
      `${rt.source && rt.source.notes.length} notes, ${rt.source && rt.source.bars} bars, ${sec.toFixed(1)} s, latency ${rt.lastSync && rt.lastSync.ms} ms`];
  });
  await check('press during the count-in cancels, and the clicks stop', async () => {
    const id = rt.sourceId; const src = rt.source;
    press(); await phase('countin'); await wait(beat);
    press();
    const quick = await until(() => rt.rec === 'idle', 300);
    await wait(150);
    const click = await loudest(beat * 2.5);
    return [quick && click < 0.001 && rt.sourceId === id && rt.source === src, `idle: ${quick}, click level after: ${click.toFixed(4)}`];
  });
  await check('press while recording stops early and keeps the take', async () => {
    const id = rt.sourceId;
    press(); await phase('recording'); await wait(beat * 3);
    press();
    const quick = await until(() => rt.rec === 'idle', 1500);
    return [quick && rt.sourceId === id + 1 && rt.source.bars === 1 && rt.source.notes.length >= 2,
      `idle: ${quick}, ${rt.source && rt.source.notes.length} notes, ${rt.source && rt.source.bars} bar`];
  });
  await check('Esc throws the take away and keeps the last recording', async () => {
    const id = rt.sourceId; const src = rt.source;
    press(); await phase('recording'); await wait(beat);
    esc();
    const quick = await until(() => rt.rec === 'idle', 300);
    await wait(600);
    return [quick && rt.sourceId === id && rt.source === src, `idle: ${quick}`];
  });
  await check('free recording still stops after ticking the click box', async () => {
    const id = rt.sourceId;
    state.metronome = false;
    press(); await phase('recording'); await wait(1300);
    state.metronome = true;
    press();
    const quick = await until(() => rt.rec === 'idle', 1500);
    return [quick && rt.sourceId === id + 1, `idle: ${quick}`];
  });
  await check('count-in take survives unticking the click box', async () => {
    const id = rt.sourceId;
    press(); await phase('recording'); await wait(beat * 3);
    state.metronome = false;
    press();
    await until(() => rt.rec === 'idle', 1500);
    await wait(beat * 6 + 800); // the old code came back here with an empty take
    return [rt.sourceId === id + 1 && !!rt.source && rt.rec === 'idle', `takes heard: ${rt.sourceId - id}, kept: ${!!rt.source}`];
  });

  const { bpm, ...rest } = saved;
  Object.assign(state, rest);
  state.project.bpm = bpm;
  delete media.getUserMedia;
  osc.stop();
  T.disconnect(T.getDestination(), tap);
  T.disconnect(T.getDestination(), room);
  return rows;
}
