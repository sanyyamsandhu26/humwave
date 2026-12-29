// On phones and tablets a downloaded file is hard to find again, so a finished export also gets a Share button
// (messages, mail, Files, another music app). It waits for a tap: browsers only open the share sheet right after
// one, and rendering takes longer than that. The download itself has already happened, so nothing depends on it.

let bar = null;

// The file as something this device can share, or null (computers, old browsers, file types it refuses).
export function shareable(blob, filename, mime) {
  try {
    if (!navigator.share || !navigator.canShare || !window.matchMedia('(pointer: coarse)').matches) return null;
    const file = new File([blob], filename, { type: mime });
    return navigator.canShare({ files: [file] }) ? file : null;
  } catch (e) { return null; }
}

// Shows "NAME is ready" with a Share button until it is shared, closed or replaced by the next export.
export function offerShare(blob, filename, mime) {
  hide(); // an older offer would share an older file
  const file = shareable(blob, filename, mime);
  if (!file) return false;
  const text = document.createElement('span');
  text.style.overflowWrap = 'anywhere';
  text.textContent = `${filename} is ready.`;
  const share = button('Share', 'btn small primary');
  const close = button('✕', 'btn small');
  close.setAttribute('aria-label', 'Close');
  close.onclick = hide;
  const mine = bar = document.createElement('div');
  bar.id = 'shareOffer';
  bar.className = 'toast';
  bar.setAttribute('role', 'status');
  // Above the ordinary messages, and under a warning if there is one.
  bar.style.cssText = 'bottom:104px;z-index:59;display:flex;gap:10px;align-items:center;width:max-content';
  bar.append(text, share, close);
  document.body.append(bar);
  share.onclick = async () => {
    share.disabled = true;
    try {
      // Only the file: with a title or text, iPhones share those as a second item.
      await navigator.share({ files: [file] });
      if (bar === mine) hide();
    } catch (e) {
      // AbortError: the share sheet was closed without choosing. Leave the button for another try.
      if (e.name !== 'AbortError') {
        console.warn('Share failed:', e);
        text.textContent = `Couldn't share ${filename}. Look for it in your downloads.`;
      }
    }
    share.disabled = false;
  };
  return true;
}

function hide() { if (bar) bar.remove(); bar = null; }

function button(label, cls) {
  const b = document.createElement('button');
  b.type = 'button';
  b.className = cls;
  b.textContent = label;
  b.style.minHeight = b.style.minWidth = '40px'; // a thumb's width
  b.style.flex = 'none'; // a long file name wraps instead of squeezing the button
  return b;
}
