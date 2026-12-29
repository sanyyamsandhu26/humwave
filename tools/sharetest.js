// Checks the Share button that follows an export on phones. The share sheet, the touch screen and the download
// click are faked, so it runs on a computer and saves nothing. From the app page's console:
//   (await import('/tools/sharetest.js')).run().then(console.table)
// Every row should say ok: true. Takes about a second.
import { downloadBytes } from '/js/export/midi.js';

export async function run() {
  const rows = [];
  const check = (name, ok, got = '') => rows.push({ name, ok: !!ok, got: String(got) });
  const realMatch = window.matchMedia, realClick = HTMLAnchorElement.prototype.click;
  const own = ['share', 'canShare'].map((k) => [k, Object.getOwnPropertyDescriptor(navigator, k)]);
  const fake = (k, value) => Object.defineProperty(navigator, k, { value, configurable: true, writable: true });
  const bar = () => document.getElementById('shareOffer');
  const [shareBtn, closeBtn] = [() => bar().querySelectorAll('button')[0], () => bar().querySelectorAll('button')[1]];
  const settle = () => new Promise((r) => setTimeout(r, 20));
  const fail = (name) => async () => { throw new DOMException('test', name); };
  const bytes = new Uint8Array([82, 73, 70, 70, 1, 2, 3]);
  const wav = (name = 'song.wav') => downloadBytes(bytes, name, 'audio/wav');
  let touch = true, downloads = 0, shared = null;
  try {
    window.matchMedia = (q) => (q === '(pointer: coarse)' ? { matches: touch } : realMatch.call(window, q));
    HTMLAnchorElement.prototype.click = function click() { if (this.download) downloads++; else realClick.call(this); };
    fake('canShare', ({ files }) => files.every((f) => !f.name.endsWith('.mid')));
    fake('share', async (d) => { shared = d; });

    wav();
    check('phone: still downloads', downloads === 1, downloads);
    check('phone: offers Share and names the file', bar() && bar().textContent.includes('song.wav'), bar() && bar().textContent);
    check('nothing is shared before a tap', shared === null);
    shareBtn().click(); await settle();
    const f = shared && shared.files[0];
    check('shares only the file', shared && Object.keys(shared).join() === 'files' && shared.files.length === 1);
    check('right name and type', f && f.name === 'song.wav' && f.type === 'audio/wav', f && `${f.name} ${f.type}`);
    check('right contents', f && new Uint8Array(await f.arrayBuffer()).join() === bytes.join());
    check('offer goes away once shared', !bar());

    fake('share', fail('AbortError'));
    wav(); shareBtn().click(); await settle();
    check('closing the sheet keeps the button', bar() && !shareBtn().disabled && bar().textContent.includes('is ready'));
    fake('share', fail('NotAllowedError'));
    shareBtn().click(); await settle();
    check('a failed share says where the file is', bar() && bar().textContent.includes('downloads'), bar() && bar().textContent);
    closeBtn().click();
    check('close button works', !bar());

    let finish;
    fake('share', () => new Promise((r) => { finish = r; }));
    wav('a.wav'); shareBtn().click();
    check('no second tap while sharing', shareBtn().disabled);
    wav('b.wav');
    check('a new export replaces the old offer', document.querySelectorAll('#shareOffer').length === 1 && bar().textContent.includes('b.wav'));
    finish(); await settle();
    check('the old share leaves the new offer alone', bar() && bar().textContent.includes('b.wav'));

    downloads = 0;
    downloadBytes(bytes, 'song.mid', 'audio/midi');
    check('refused file type: download only, no stale offer', downloads === 1 && !bar(), downloads);
    touch = false; wav();
    check('computer: download only', downloads === 2 && !bar(), downloads);
    touch = true; fake('canShare', undefined); wav();
    check('no share support: download only', downloads === 3 && !bar(), downloads);
  } finally {
    if (bar()) closeBtn().click();
    window.matchMedia = realMatch;
    HTMLAnchorElement.prototype.click = realClick;
    own.forEach(([k, d]) => { if (d) Object.defineProperty(navigator, k, d); else delete navigator[k]; });
  }
  return rows;
}
