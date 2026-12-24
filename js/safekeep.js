// Keeps saved songs safe, and says so when it can't:
//  - asks the browser to protect the site's storage, so it isn't cleared to free up space;
//  - shows a warning that stays up when the working copy can't be written, with the way out: a project file.

const SNOOZE_MS = 10 * 60 * 1000;
let bar = null;
let snoozedUntil = 0;
let asked = false;

// Writes the working copy. True if it was stored; if not, the warning appears and stays until a later
// save works, a project file is saved or it is closed.
export function writeCopy(key, value) {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch (e) {
    console.warn('Could not save the song in this browser:', e.name || e);
    markSaved(false);
    if (!value.stems.length) hideBar(); // no song to lose
    else if (Date.now() >= snoozedUntil) showBar();
    return false;
  }
  markSaved(true);
  hideBar();
  snoozedUntil = 0;
  return true;
}

// The little "Saved" in the top bar must not claim what isn't true.
function markSaved(ok) { const s = document.getElementById('savedState'); if (s) s.hidden = !ok; }

// Stop warning for a while: a project file was just saved, or the warning was closed.
export function snoozeWarning() { snoozedUntil = Date.now() + SNOOZE_MS; hideBar(); }

// main.js passes the action behind the warning's button.
let saveFile = () => {};
export function onSaveFile(fn) { saveFile = fn; }

function button(text, cls, onclick) {
  const b = document.createElement('button');
  b.className = cls;
  b.textContent = text;
  b.onclick = onclick;
  return b;
}
function showBar() {
  if (!bar) {
    bar = document.createElement('div');
    bar.id = 'saveWarning';
    bar.className = 'toast err';
    bar.setAttribute('role', 'alert');
    // Above the ordinary toasts, so the two never cover each other.
    bar.style.cssText = 'bottom:104px;display:flex;flex-wrap:wrap;gap:10px;align-items:center;justify-content:center;width:max-content';
    const text = document.createElement('span');
    text.textContent = 'Your latest changes aren\'t saved: this browser won\'t store them. Save a project file to keep them.';
    bar.append(text, button('Save project file', 'btn small primary', () => saveFile()), button('Not now', 'btn small', snoozeWarning));
  }
  if (!bar.isConnected) document.body.append(bar);
}
function hideBar() { if (bar) bar.remove(); }

// Asks the browser, once per visit, to protect this site's storage. Call it when there is a song worth
// protecting, soon after a tap: Chrome and Safari decide silently, Firefox asks the person.
export async function protectStorage() {
  if (asked || !navigator.storage || !navigator.storage.persist) return;
  asked = true;
  try { if (!(await navigator.storage.persisted())) await navigator.storage.persist(); } catch (e) { /* stays unprotected */ }
}

// One sentence for the Versions window.
export async function storageStatus() {
  let safe = false;
  try { safe = await navigator.storage.persisted(); } catch (e) { /* not supported: treat as unprotected */ }
  return safe
    ? 'Your songs are protected on this device: the browser won\'t clear them to free up space. They are still lost if you clear this site\'s data.'
    : 'This browser may clear saved songs to free up space or after a long break. For songs you care about, use File → Save project file.';
}
