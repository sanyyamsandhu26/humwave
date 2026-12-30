// "Copy song link" in the File menu, and the window shown when someone opens such a link.
// Opening a link changes nothing until the person chooses. The packing itself is in songlink.js.
// The menu entry and windows are made here, so the page needs no markup for them.
import { packSong, unpackSong, hasSong } from './songlink.js';

const HOME = 'https://sanyyamsandhu26.github.io/humwave/'; // used when Humwave runs on this computer only
const LONG = 1900; // Discord's limit is 2,000 characters per message

const WHY = {
  newer: 'This link was made with a newer Humwave. Reload the page and open it again.',
  browser: 'This browser is too old for song links. Update it, or ask for the project file instead.',
  broken: 'This song link is cut short or damaged. Ask for it again, or for the project file. Your song is unchanged.',
};

function make(tag, props = {}, ...kids) {
  const n = Object.assign(document.createElement(tag), props);
  n.append(...kids);
  return n;
}
let closeOpen = null; // one window at a time: a second link replaces the first
function showWindow(title, body, buttons, onClose = () => {}) {
  if (closeOpen) closeOpen();
  const before = document.activeElement;
  const heading = make('h2', { id: 'linkTitle', textContent: title });
  const back = make('div', { className: 'dialog-back' });
  const box = make('div', { className: 'dialog' }, heading, ...body);
  box.setAttribute('role', 'dialog');
  box.setAttribute('aria-modal', 'true');
  box.setAttribute('aria-labelledby', 'linkTitle');
  const close = () => {
    if (closeOpen !== close) return;
    closeOpen = null;
    document.removeEventListener('keydown', onKey, true);
    back.remove();
    if (before && before.isConnected) before.focus();
  };
  const dismiss = () => { close(); onClose(); };
  const onKey = (e) => { if (e.key === 'Escape') { e.stopPropagation(); dismiss(); } };
  const row = make('div', { className: 'dialog-actions' });
  row.style.gap = '8px';
  row.append(...buttons.map(({ text, primary, run, stay }) => make('button', { className: `btn${primary ? ' primary' : ''}`, textContent: text, onclick: () => { if (!run) { dismiss(); return; } if (!stay) close(); run(close); } })));
  box.append(row);
  back.append(box);
  back.onclick = (e) => { if (e.target === back) dismiss(); };
  document.addEventListener('keydown', onKey, true);
  document.body.append(back);
  closeOpen = close;
  row.lastChild.focus();
  return box;
}

// app: { getSong, check(raw) => song or null, describe(song) => { facts, stems: [text] }, hasStems(), open(song), toast }
export function wireSongLinks(app) {
  async function copyLink() {
    const song = app.getSong();
    if (!song.stems.length) { app.toast('Nothing to share yet. Add a stem first.'); return; }
    let packed;
    try { packed = await packSong(song); } catch (e) {
      app.toast(e.why === 'big' ? 'This song is too big for a link. Use File → Save project file instead.' : 'This browser can\'t make song links. Use File → Save project file instead.', true, 6000);
      return;
    }
    const local = ['localhost', '127.0.0.1', '[::1]'].includes(location.hostname) || location.protocol === 'file:';
    const link = `${local ? HOME : location.origin + location.pathname}#s=${packed}`;
    const long = link.length > LONG ? ' It is a long link, and some chat apps may cut it. The project file always works.' : '';
    const holds = 'It holds the notes and sounds, not your recordings.';
    try {
      await navigator.clipboard.writeText(link);
      app.toast(`Song link copied. ${holds}${long}`, false, long ? 9000 : 6000);
    } catch (e) {
      // Safari and some in-app browsers only allow copying straight from a press, so offer the link itself.
      const field = make('textarea', { className: 'search', readOnly: true, rows: 4, value: link });
      field.setAttribute('aria-label', 'Song link');
      field.onfocus = field.onclick = () => field.select();
      showWindow('Song link', [make('p', { textContent: `Copy this link and send it. ${holds}${long}` }), field], [
        { text: 'Close' },
        { text: 'Copy', primary: true, stay: true, run: async (close) => {
          field.select();
          const copied = document.execCommand('copy'); // works where the newer way is blocked
          try { if (!copied) await navigator.clipboard.writeText(link); } catch (err) { app.toast('This browser blocked copying. Press and hold the link to copy it by hand.', true, 6000); return; }
          close();
          app.toast('Song link copied.');
        } },
      ]);
    }
  }

  // Without this, a reload would offer the old song again over newer work.
  const forget = () => history.replaceState(history.state, '', location.pathname + location.search);

  async function arrive() {
    const hash = location.hash;
    if (!hasSong(hash)) return;
    let song = null;
    let unknown = 0;
    let why = 'broken';
    try {
      const raw = await unpackSong(hash);
      unknown = raw.unknown;
      song = app.check(raw);
    } catch (e) { why = e.why || 'broken'; }
    if (location.hash !== hash) return; // another link was opened meanwhile
    if (!song || !song.stems.length) {
      forget();
      app.toast(unknown ? WHY.newer : WHY[why], true, 9000);
      return;
    }
    const { facts, stems } = app.describe(song);
    const list = make('ul', {}, ...stems.map((text) => make('li', { textContent: text })));
    const lost = song.dropped + unknown;
    showWindow(`Someone sent you "${song.project.name}"`, [
      make('p', { textContent: facts }), list,
      ...(lost ? [make('p', { textContent: `${lost} more could not be read and will be missing.` })] : []),
      ...(app.hasStems() ? [make('p', { className: 'small', textContent: 'Opening it replaces the song you have open. Yours is kept in Versions, and Undo brings it back.' })] : []),
    ], [
      { text: 'Not now' },
      { text: 'Open it', primary: true, run: () => { forget(); app.open(song); } },
    ], forget);
  }

  const menu = document.getElementById('fileMenu');
  const entry = make('button', { textContent: 'Copy song link' });
  entry.dataset.act = 'link';
  const openEntry = menu.querySelector('[data-act="open"]');
  if (openEntry) openEntry.after(entry); else menu.append(entry);
  entry.addEventListener('click', copyLink);

  window.addEventListener('hashchange', arrive);
  arrive();
}
