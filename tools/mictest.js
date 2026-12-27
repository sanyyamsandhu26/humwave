// Checks that the microphone is let go after each take, and that a mic that died is replaced.
// Needs no microphone: a synthetic hum stands in for it. Click the page once so audio may start, then
// run in its console:
//   (await import('/tools/mictest.js')).run().then(console.table)
// Takes about 30 s; every row should say ok: true. The last check adds two takes to Your recordings.
import { MicRecorder } from '../js/capture/recorder.js';

const wait = (ms) => new Promise((r) => { setTimeout(r, ms); });
async function until(fn, ms) {
  const end = performance.now() + ms;
  while (performance.now() < end) { if (fn()) return true; await wait(20); }
  return !!fn();
}
const rms = (a) => Math.sqrt(a.reduce((s, x) => s + x * x, 0) / (a.length || 1));

export async function run() {
  const T = window.Tone;
  await T.start();
  const ctx = T.getContext().rawContext;

  // The stand-in microphone: 0.35 s notes with 0.15 s gaps. Each request gets a track of its own.
  const osc = ctx.createOscillator();
  const env = ctx.createGain();
  osc.type = 'sawtooth';
  env.gain.value = 0;
  osc.connect(env);
  const t0 = ctx.currentTime + 0.05;
  for (let i = 0; i < 240; i++) {
    osc.frequency.setValueAtTime([220, 246.94, 261.63, 293.66][i % 4], t0 + i * 0.5);
    env.gain.setTargetAtTime(0.2, t0 + i * 0.5, 0.008);
    env.gain.setTargetAtTime(0, t0 + i * 0.5 + 0.35, 0.015);
  }
  osc.start();
  const tracks = [];
  let refuse = false;
  const media = navigator.mediaDevices;
  media.getUserMedia = async () => {
    await wait(100);
    if (refuse) throw new DOMException('no', 'NotAllowedError');
    const out = ctx.createMediaStreamDestination();
    env.connect(out);
    tracks.push(out.stream.getAudioTracks()[0]);
    return out.stream;
  };
  // What the browser does when a mic is unplugged: the track ends and says so.
  const unplug = (track) => { track.stop(); track.dispatchEvent(new Event('ended')); };
  const live = () => tracks.filter((t) => t.readyState === 'live').length;

  const session = { log: [], set type(v) { this.log.push(v); } };
  Object.defineProperty(navigator, 'audioSession', { value: session, configurable: true });

  const rows = [];
  async function check(name, fn) {
    tracks.length = 0;
    session.log.length = 0;
    const mic = new MicRecorder();
    let ok = false; let detail = '';
    try { [ok, detail] = await fn(mic); } catch (e) { detail = String(e); }
    rows.push({ name, ok: !!ok, detail });
    mic.close();
    tracks.forEach((t) => t.stop());
  }
  async function take(mic, ms = 800) { await mic.open(); mic.start(); await wait(ms); return mic.stop(); }

  await check('released after a take, and the meter drops to zero', async (mic) => {
    let level = 1;
    mic.onlevel = (v) => { level = v; };
    const heard = rms(await take(mic));
    const t = performance.now();
    const gone = await until(() => !live(), 4000);
    return [heard > 0.01 && gone && level === 0, `heard ${heard.toFixed(3)}, released: ${gone} after ${Math.round(performance.now() - t)} ms, meter ${level.toFixed(3)}`];
  });
  await check('a quick retake uses the same mic', async (mic) => {
    await take(mic); await wait(500);
    const heard = rms(await take(mic, 2600)); // longer than the release pause
    return [tracks.length === 1 && heard > 0.01, `asked ${tracks.length}x, heard ${heard.toFixed(3)}`];
  });
  await check('a later take opens the mic again', async (mic) => {
    await take(mic); await until(() => !live(), 4000);
    const heard = rms(await take(mic));
    return [tracks.length === 2 && heard > 0.01, `asked ${tracks.length}x, heard ${heard.toFixed(3)}`];
  });
  await check('released when no take follows', async (mic) => {
    await mic.open();
    const gone = await until(() => !live(), 4000);
    return [gone, `released: ${gone}`];
  });
  await check('opening twice at once gives one mic', async (mic) => {
    await Promise.all([mic.open(), mic.open()]);
    return [tracks.length === 1, `asked ${tracks.length}x`];
  });
  await check('a mic unplugged between takes is replaced', async (mic) => {
    await take(mic); unplug(tracks[0]);
    const heard = rms(await take(mic));
    return [tracks.length === 2 && heard > 0.01, `asked ${tracks.length}x, heard ${heard.toFixed(3)}`];
  });
  await check('unplugged during a take: says so, keeps what was heard, then recovers', async (mic) => {
    let told = 0;
    mic.onlost = () => { told++; };
    await mic.open(); mic.start(); await wait(900);
    unplug(tracks[0]); await wait(300);
    const kept = rms(mic.stop());
    const heard = rms(await take(mic));
    return [told === 1 && kept > 0.01 && heard > 0.01, `told ${told}x, kept ${kept.toFixed(3)}, next take ${heard.toFixed(3)}`];
  });
  await check('works again after the mic was refused', async (mic) => {
    refuse = true;
    const err = await mic.open().then(() => '', (e) => e.name);
    refuse = false;
    const heard = rms(await take(mic));
    return [err === 'NotAllowedError' && heard > 0.01, `${err}, then heard ${heard.toFixed(3)}`];
  });
  await check('tells the browser when it records and when it plays', async (mic) => {
    await take(mic); await until(() => !live(), 4000);
    return [session.log.join() === 'play-and-record,playback', session.log.join(', ') || 'nothing'];
  });
  await check('Record button: two takes, a pause between, mic off after each', async () => {
    const { state, rt } = window.humwave;
    const was = state.metronome;
    state.metronome = false;
    const btn = document.getElementById('recBtn');
    const out = [];
    for (let i = 0; i < 2; i++) {
      const id = rt.sourceId;
      btn.click();
      await until(() => rt.rec === 'recording', 3000);
      await wait(2200);
      btn.click();
      await until(() => rt.rec === 'idle', 4000);
      const off = await until(() => !live(), 4000);
      out.push({ notes: rt.sourceId > id && rt.source ? rt.source.notes.length : 0, off });
    }
    state.metronome = was;
    return [out.every((o) => o.notes >= 3 && o.off) && tracks.length === 2, out.map((o) => `${o.notes} notes, off: ${o.off}`).join('; ')];
  });

  delete navigator.audioSession;
  delete media.getUserMedia;
  osc.stop();
  env.disconnect();
  return rows;
}
