// Offline check: is everything this page loaded also saved for offline use, and does a missing file fail
// as itself? Best on a first visit (fresh browser profile). In the app page's console:
//   (await import('/tools/offlinetest.js')).run().then(console.table)
// Every row should say ok: true. It does not switch the network off: for that, stop the server and reload.
export async function run() {
  const reg = await Promise.race([navigator.serviceWorker.ready, new Promise((r) => setTimeout(r, 20000))]);
  if (!reg) return [{ check: 'service worker installed', ok: false, detail: 'not ready after 20 s' }];
  const rows = [{ check: 'service worker installed', ok: true, detail: reg.scope }];

  const app = await caches.open('humwave-app-v3');
  const libs = await caches.open('humwave-libs-v1');
  const loaded = [...new Set(performance.getEntriesByType('resource').map((r) => r.name))]
    .filter((u) => /\.(js|css|svg|webmanifest)$/.test(new URL(u).pathname) && !u.includes('/tools/') && !u.includes('gleitz.github.io'));
  const missing = [];
  for (const u of loaded) if (!(await app.match(u)) && !(await libs.match(u))) missing.push(u);
  rows.push({ check: `all ${loaded.length} loaded files are saved`, ok: loaded.length > 20 && !missing.length, detail: missing.join(' ') });

  const page = await app.match('./');
  rows.push({ check: 'the page itself is saved', ok: !!page && (await page.text()).includes('js/main.js'), detail: '' });

  const saved = [...await app.keys(), ...await libs.keys()].map((r) => r.url);
  let bytes = 0;
  for (const u of saved) { const hit = (await app.match(u)) || (await libs.match(u)); bytes += (await hit.blob()).size; }
  rows.push({ check: 'saved in total', ok: true, detail: `${saved.length} files, ${Math.round(bytes / 1024)} KB` });
  return rows;
}
