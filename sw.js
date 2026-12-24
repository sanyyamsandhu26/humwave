// Humwave service worker: lets the app be installed and keeps working offline.
// - The app's own files: all saved on the first visit, then network first (you always get the newest
//   version), saved copy when offline.
// - Libraries and instrument samples from the web: cache first (they never change), so instruments
//   you have used once also work offline and load instantly.
const APP_CACHE = 'humwave-app-v3';
const LIB_CACHE = 'humwave-libs-v1';
const LIB_HOSTS = ['cdn.jsdelivr.net', 'gleitz.github.io'];
const SAMPLE_CACHE = 'humwave-samples-v1';

// The files a page, module or stylesheet needs, read from its own text. There is no file list to keep up
// to date: a new module or stylesheet is found through the tag or import that uses it.
// `must` files are needed to start the app; `may` files are only wanted later.
function filesUsedBy(url, type, text) {
  const all = (re, s = text) => [...s.matchAll(re)].map((m) => m[1]);
  let must = [], may = [];
  if (type.includes('html')) {
    const html = text.replace(/<!--[\s\S]*?-->/g, '');
    must = all(/<script\b[^>]*?\ssrc="([^"]+)"/g, html);
    for (const [tag] of html.matchAll(/<link\b[^>]*>/g)) {
      const href = tag.match(/\shref="([^"]+)"/);
      if (href && /\srel="[^"]*(stylesheet|icon|manifest|modulepreload)/.test(tag)) must.push(href[1]);
    }
  } else if (type.includes('javascript')) {
    must = all(/^\s*(?:import|export)\s(?:[^'";]*?\sfrom\s*)?['"](\.[^'"]+)['"]/gm);
    may = all(/\b(?:import|new URL)\(\s*['"](\.[^'"]+\.js)['"]/g);
  } else if (type.includes('css')) {
    may = all(/url\(\s*['"]?(?!data:|#)([^'")]+)/g);
  }
  const full = (list) => list.map((u) => new URL(u, url).href);
  return { must: full(must), may: full(may) };
}

// Download the whole app, following every reference, and save it only once it is complete. If a needed file
// fails, the install fails and the browser tries again on the next visit, instead of keeping half an app.
async function saveApp() {
  const files = new Map();
  const later = [];
  const get = async (url) => {
    if (files.has(url)) return;
    files.set(url, null);
    const own = new URL(url).origin === self.location.origin;
    if (!own && !LIB_HOSTS.includes(new URL(url).hostname)) return;
    // 'reload' skips the browser's ordinary cache, which may still hold the previous version.
    const res = await fetch(url, own ? { cache: 'reload' } : {});
    if (!res.ok) throw new Error(`${res.status} for ${url}`);
    files.set(url, res);
    if (!own) return;
    const uses = filesUsedBy(url, res.headers.get('content-type') || '', await res.clone().text());
    later.push(...uses.may);
    await Promise.all(uses.must.map(get));
  };
  await get(new URL('./', self.location).href);
  while (later.length) await get(later.pop()).catch(() => {});
  const [app, libs] = await Promise.all([caches.open(APP_CACHE), caches.open(LIB_CACHE)]);
  await Promise.all([...files].filter(([, res]) => res).map(([url, res]) => (url.startsWith(self.location.origin) ? app : libs).put(url, res)));
}

self.addEventListener('install', (e) => {
  e.waitUntil(saveApp());
  self.skipWaiting();
});
self.addEventListener('activate', (e) => {
  e.waitUntil(caches.keys().then((keys) => Promise.all(keys.filter((k) => ![APP_CACHE, LIB_CACHE, SAMPLE_CACHE].includes(k)).map((k) => caches.delete(k)))).then(() => self.clients.claim()));
});
self.addEventListener('fetch', (e) => {
  const req = e.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (LIB_HOSTS.includes(url.hostname)) {
    e.respondWith(caches.open(LIB_CACHE).then(async (c) => {
      const hit = await c.match(req);
      if (hit) return hit;
      const res = await fetch(req);
      if (res.ok || res.type === 'opaque') c.put(req, res.clone());
      return res;
    }));
    return;
  }
  if (url.origin !== self.location.origin) return;
  if (url.pathname.includes('/samples/') && url.pathname.endsWith('.flac')) {
    // Recorded instrument notes never change: cache first, so they load instantly and work offline.
    e.respondWith(caches.open(SAMPLE_CACHE).then(async (c) => {
      const hit = await c.match(req);
      if (hit) return hit;
      const res = await fetch(req);
      if (res.ok) c.put(req, res.clone());
      return res;
    }));
    return;
  }
  e.respondWith(fetch(req).then((res) => {
    if (res.ok) { const copy = res.clone(); caches.open(APP_CACHE).then((c) => c.put(req, copy)); }
    return res;
  }).catch(async () => (await caches.match(req, { ignoreSearch: true }))
    // Only a page load may get the app's page instead: a missing script or sample must fail as itself.
    || (req.mode === 'navigate' && await caches.match('./'))
    || Response.error()));
});
