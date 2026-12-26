// Brings the sound back after something outside the app stopped it: a phone call, the lock screen, another
// app, a computer that slept. Two things can be wrong when the page comes back:
//  - the audio context is no longer "running" ("suspended", or "interrupted" on iPhone): resume it;
//  - it says "running" but its clock stands still (a known Safari bug): suspend it, then resume it.
// A song that was playing runs on the same clock, so it carries on from where it stopped.
// It tries by itself first. Some browsers insist on a tap, so every tap tries too, and if the person is
// waiting for sound, a message says so. If a tap doesn't help either, the message offers a reload.

const STEP = 100;        // ms between looks at the clock
const STILL = 800;       // a clock that hasn't moved for this long is stuck
const RESTART = 1500;    // time a restarted output gets to begin moving (Bluetooth can be slow)
const ANSWER = 1000;     // resume() and suspend() may never answer: stop waiting after this

const wait = (ms) => new Promise((r) => { setTimeout(r, ms); });
const settle = (fn) => Promise.race([Promise.resolve().then(fn).catch(() => {}), wait(ANSWER)]);

export class SoundKeeper {
  // ctx       the live audio context
  // wanted()  true while the person expects to hear or record something
  // reload()  last resort, behind the message's button
  constructor({ ctx, wanted, reload, doc = document, win = window }) {
    Object.assign(this, { ctx, wanted, reload, doc });
    this.started = ctx.state === 'running'; // before the first sound, "suspended" is normal: leave it alone
    this.checking = null;
    this.bar = null;
    ctx.addEventListener('statechange', () => {
      if (ctx.state === 'running') this.started = true;
      else this.check();
    });
    doc.addEventListener('visibilitychange', () => this.check());
    win.addEventListener('pageshow', () => this.check());
    // Capture: also when a button stops the event. Several kinds, because browsers differ in which count as a tap.
    ['pointerup', 'click', 'keydown'].forEach((type) => doc.addEventListener(type, () => this._tap(), true));
  }

  _tap() {
    if (!this.started) return;
    // Inside the tap itself, even if a check is under way: that is when browsers allow it.
    if (this.ctx.state !== 'running') settle(() => this.ctx.resume());
    // A check that began before this tap doesn't tell whether the tap helped, so look again after it.
    if (this.checking && !this.tapped) this.checking.then(() => this.check(true));
    else this.check(true);
  }

  // Looks whether the sound works and repairs it if not. Resolves to true when it works.
  check(tapped = false) {
    if (!this.started || this.doc.visibilityState === 'hidden' || this.ctx.state === 'closed') return Promise.resolve(false);
    if (!this.checking) {
      this.tapped = tapped;
      this.checking = this._repair().then((ok) => {
        this.checking = null;
        if (ok || !this.wanted()) this._hide();
        else this._show(tapped);
        return ok;
      });
    }
    return this.checking;
  }

  async _repair() {
    const { ctx } = this;
    if (ctx.state !== 'running') await settle(() => ctx.resume());
    if (ctx.state !== 'running') return false;
    if (await this._moves(STILL)) return true;
    await settle(() => ctx.suspend());
    await settle(() => ctx.resume());
    return this._moves(RESTART);
  }

  // Does the audio clock move within `ms`?
  async _moves(ms) {
    const t = this.ctx.currentTime;
    for (let waited = 0; waited < ms; waited += STEP) {
      await wait(STEP);
      if (this.ctx.currentTime !== t) return this.ctx.state === 'running';
    }
    return false;
  }

  _show(tapFailed) {
    if (!this.bar) {
      this.bar = document.createElement('div');
      this.bar.id = 'soundLost';
      this.bar.className = 'toast err';
      this.bar.setAttribute('role', 'alert');
      // Above the ordinary messages, so they don't cover each other.
      this.bar.style.cssText = 'bottom:180px;display:flex;flex-wrap:wrap;gap:10px;align-items:center;justify-content:center;width:max-content';
      this.text = document.createElement('span');
      this.button = document.createElement('button');
      this.button.className = 'btn small primary';
      this.bar.append(this.text, this.button);
    }
    // The first button needs no action of its own: pressing it is the tap.
    this.text.textContent = tapFailed ? 'The sound is still off. If you are in a call, end it first. Otherwise reload the page.' : 'Your device stopped the sound.';
    this.button.textContent = tapFailed ? 'Reload the page' : 'Tap to bring it back';
    this.button.onclick = tapFailed ? () => this.reload() : null;
    if (this.bar.isConnected) return;
    document.body.append(this.bar);
    // The device may give the sound back by itself, or the person may press Stop: then the message goes.
    let t = this.ctx.currentTime;
    this.watch = setInterval(() => {
      const moved = this.ctx.state === 'running' && this.ctx.currentTime !== t;
      t = this.ctx.currentTime;
      if (moved || !this.wanted()) this._hide();
    }, 500);
  }

  _hide() {
    clearInterval(this.watch);
    if (this.bar) this.bar.remove();
  }
}
