// Checks that a song that can't be saved is never silent about it. Makes the browser's storage fail on
// purpose, edits the song like a person would, and looks at the page. Puts your song back at the end;
// reload the page afterwards.
// Run in the browser console on the app page:  (await import('/tools/safekeeptest.js')).run().then(console.table)
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const warning = () => document.getElementById('saveWarning');
const savedText = () => document.getElementById('savedState');

export async function run() {
  const app = window.humwave;
  const stored = localStorage.getItem('humwave.v1');
  const song = JSON.stringify({ project: app.state.project, stems: app.state.stems });
  const realSet = Storage.prototype.setItem;
  const realPersist = StorageManager.prototype.persist;
  const rows = [];
  const check = (name, ok, detail = '') => rows.push({ check: name, ok: !!ok, detail: String(detail) });
  let blocked = false, asks = 0;
  Storage.prototype.setItem = function (k, v) {
    if (blocked && k === 'humwave.v1') throw new DOMException('full', 'QuotaExceededError');
    return realSet.call(this, k, v);
  };
  StorageManager.prototype.persist = function () { asks++; return Promise.resolve(false); };
  const vol = async (v) => { // move a stem's volume slider, then wait for the delayed save
    const s = document.querySelector('#stems .vol');
    s.value = v; s.dispatchEvent(new Event('input', { bubbles: true }));
    await wait(450);
  };
  try {
    if (!app.state.stems.length) {
      app.runWand(); await wait(1500);
      app.keepOption(0); await wait(450);
    }
    await vol(41);
    check('A normal save shows no warning', !warning());
    check('The song is in storage', JSON.parse(localStorage.getItem('humwave.v1')).stems[0].sound.volume === 0.41);
    await vol(42);
    check('Storage protection is asked for at most once', asks <= 1, `${asks} this run`);
    blocked = true;
    await vol(43);
    check('A failed save shows the warning', warning());
    check('"Saved" is hidden meanwhile', savedText() && savedText().hidden);
    check('The warning outlasts a toast', (await wait(4200), warning()));
    warning()?.querySelectorAll('button')[1].click();
    await vol(44);
    check('"Not now" closes it and it stays closed', !warning());
    blocked = false;
    await vol(45);
    check('The next good save stores everything', JSON.parse(localStorage.getItem('humwave.v1')).stems[0].sound.volume === 0.45);
    check('"Saved" is back', savedText() && !savedText().hidden);
    blocked = true;
    await vol(46);
    check('A new failure warns again', warning());
    blocked = false;
    await vol(47);
    check('The warning goes away by itself once saving works', !warning());
  } finally {
    Storage.prototype.setItem = realSet;
    StorageManager.prototype.persist = realPersist;
    Object.assign(app.state, JSON.parse(song));
    if (stored == null) localStorage.removeItem('humwave.v1'); else localStorage.setItem('humwave.v1', stored);
  }
  return rows;
}
