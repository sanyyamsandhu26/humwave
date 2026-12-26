// Does the sound come back after something outside the app stopped it? Click the page once, then from the
// app page's console:  (await import('/tools/waketest.js')).run().then(console.table)
// About 10 s. The first rows use pretend audio contexts that fail the way phones do. The last ones stop
// the app's real audio in the middle of a song (built here, then put back) and read the real output.
import { SoundKeeper } from '../js/audio/wake.js';

const wait = (ms) => new Promise((r) => { setTimeout(r, ms); });

// A pretend context: `state`, a clock that can freeze, and resume() that may refuse, hang or need a tap.
class FakeContext extends EventTarget {
  constructor(o = {}) {
    super();
    Object.assign(this, { state: 'running', frozen: false, onresume: () => 'ok', calls: [] }, o);
    this.at = 0;
    this.last = performance.now();
  }
  get currentTime() {
    const now = performance.now();
    if (this.state === 'running' && !this.frozen) this.at += (now - this.last) / 1000;
    this.last = now;
    return this.at;
  }
  become(state) { this.currentTime; this.state = state; this.dispatchEvent(new Event('statechange')); }
  resume() {
    this.calls.push('resume');
    const answer = this.onresume(this);
    if (answer === 'hang') return new Promise(() => {});
    if (answer === 'refuse') return Promise.reject(new Error('not now'));
    if (this.state !== 'running') this.become('running');
    return Promise.resolve();
  }
  suspend() { this.calls.push('suspend'); this.become('suspended'); return Promise.resolve(); }
}

function setup(o, wanted = true) {
  const ctx = new FakeContext(o);
  const doc = new EventTarget();
  doc.visibilityState = 'visible';
  const k = new SoundKeeper({ ctx, wanted: () => wanted, reload: () => { k.reloaded = true; }, doc, win: new EventTarget() });
  k.tap = () => doc.dispatchEvent(new Event('pointerup'));
  k.look = () => doc.dispatchEvent(new Event('visibilitychange'));
  k.says = () => (k.bar && k.bar.isConnected ? k.bar.textContent : '');
  return { ctx, doc, k };
}

const FAKES = {
  'healthy sound is left alone': async () => {
    const { ctx, k } = setup();
    k.look(); k.tap(); await wait(1200);
    return !ctx.calls.length && !k.says();
  },
  'before the first sound: left alone': async () => {
    const { ctx, k } = setup({ state: 'suspended' });
    k.look(); k.tap(); await wait(1200);
    return !ctx.calls.length && !k.says();
  },
  'interrupted, then allowed: back by itself': async () => {
    const { ctx, k } = setup();
    ctx.become('interrupted'); await wait(800);
    return ctx.state === 'running' && !k.says();
  },
  'says running but the clock is frozen': async () => {
    const { ctx, k } = setup({ frozen: true, onresume: (c) => { c.frozen = false; return 'ok'; } });
    k.look(); await wait(2200);
    return ctx.calls.join() === 'suspend,resume' && !ctx.frozen && ctx.state === 'running' && !k.says();
  },
  'needs a tap: message, tap, back': async () => {
    let tapped = false;
    const { ctx, k } = setup({ onresume: () => (tapped ? 'ok' : 'refuse') });
    ctx.become('interrupted'); await wait(400);
    const asked = k.says().includes('Tap to bring it back');
    tapped = true; k.tap(); await wait(800);
    return asked && ctx.state === 'running' && !k.says();
  },
  'resume never answers, tap during the check': async () => {
    let tapped = false;
    const { ctx, k } = setup({ onresume: () => (tapped ? 'ok' : 'hang') });
    ctx.become('interrupted'); await wait(300);
    tapped = true; k.tap(); await wait(2500);
    return ctx.state === 'running' && !k.says();
  },
  'a tap does not help: offers a reload': async () => {
    const { ctx, k } = setup({ onresume: () => 'refuse' });
    ctx.become('interrupted'); await wait(400);
    k.tap(); await wait(400);
    const offered = k.says().includes('Reload the page');
    k.bar.querySelector('button').click();
    const ok = offered && k.reloaded === true;
    k._hide();
    return ok;
  },
  'nobody is waiting for sound: no message': async () => {
    const { ctx, k } = setup({ onresume: () => 'refuse' }, false);
    ctx.become('interrupted'); await wait(400);
    return !k.says();
  },
  'device gives it back later: message goes': async () => {
    const { ctx, k } = setup({ onresume: () => 'refuse' });
    ctx.become('interrupted'); await wait(400);
    const asked = !!k.says();
    ctx.become('running'); await wait(1300);
    return asked && !k.says();
  },
  'hidden page: waits until it is shown': async () => {
    const { ctx, doc, k } = setup();
    doc.visibilityState = 'hidden';
    ctx.become('interrupted'); await wait(400);
    const waited = !ctx.calls.length;
    doc.visibilityState = 'visible'; k.look(); await wait(600);
    return waited && ctx.state === 'running';
  },
};

// The app's own audio: stop the real context mid-song and see whether the song carries on.
async function realSong() {
  const { player, state, composeFromPrompt } = window.humwave;
  const ctx = window.Tone.getContext().rawContext;
  if (ctx.state !== 'running') return { ok: false, note: 'click the page once first' };
  if (document.visibilityState === 'hidden') return { ok: false, note: 'the page is hidden: bring it to the front' };
  const song = composeFromPrompt('4-bar trap drums, 140 bpm', { project: state.project, stems: [], fallbackGenreId: state.genreId, seed: 42 });
  const stems = song.stems.map((s, i) => ({ ...s, id: `waketest${i}`, muted: false, solo: false, sections: state.project.sections.map(() => true) }));
  const project = { ...state.project, ...song.project };
  const meter = new window.Tone.Meter({ smoothing: 0 });
  window.Tone.getDestination().connect(meter);
  // Peak level in dB over the next `ms`.
  const peak = async (ms) => { let p = -200; for (let i = 0; i < ms; i += 20) { p = Math.max(p, meter.getValue()); await wait(20); } return Math.round(p); };
  try {
    await player.playSong(project, stems);
    const before = await peak(1500);
    await ctx.suspend();
    const at = player.positionBeats();
    let ms = 0;
    while (ctx.state !== 'running' && ms < 3000) { await wait(20); ms += 20; }
    const resumedAt = player.positionBeats();
    const after = await peak(1500);
    const now = player.positionBeats();
    return { ok: ctx.state === 'running' && before > -60 && after > -60 && now > at && resumedAt - at < 0.5,
      note: `${before} dB before, ${ctx.state === 'running' ? `back in about ${ms} ms, ${after} dB after` : 'still silent after 3 s'}; beat ${at.toFixed(2)} → ${resumedAt.toFixed(2)} → ${now.toFixed(2)}` };
  } finally {
    await player.stop();
    if (ctx.state !== 'running') await ctx.resume();
    meter.dispose();
  }
}

export async function run() {
  const rows = await Promise.all(Object.entries(FAKES).map(async ([test, fn]) => {
    try { return { test, ok: await fn(), note: '' }; } catch (e) { return { test, ok: false, note: String(e) }; }
  }));
  try { rows.push({ test: 'real song carries on where it stopped', ...(await realSong()) }); } catch (e) { rows.push({ test: 'real song carries on where it stopped', ok: false, note: String(e) }); }
  return rows;
}
