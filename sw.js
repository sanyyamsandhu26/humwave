// Humwave service worker: lets the app be installed and keeps working offline.
// - The app's own files: network first (you always get the newest version), cached copy when offline.
// - Libraries and instrument samples from the web: cache first (they never change), so instruments
//   you have used once also work offline and load instantly.
const APP_CACHE = 'humwave-app-v1';
const LIB_CACHE = 'humwave-libs-v1';
const LIB_HOSTS = ['cdn.jsdelivr.net', 'gleitz.github.io'];

self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(APP_CACHE).then((c) => c.addAll(['./', 'index.html', 'css/app.css', 'js/main.js', 'icon.svg', 'manifest.webmanifest']).catch(() => {})));
  self.skipWaiting();
});
self.addEventListener('activate', (e) => {
  e.waitUntil(caches.keys().then((keys) => Promise.all(keys.filter((k) => ![APP_CACHE, LIB_CACHE].includes(k)).map((k) => caches.delete(k)))).then(() => self.clients.claim()));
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
  e.respondWith(fetch(req).then((res) => {
    if (res.ok) { const copy = res.clone(); caches.open(APP_CACHE).then((c) => c.put(req, copy)); }
    return res;
  }).catch(() => caches.match(req, { ignoreSearch: true }).then((hit) => hit || caches.match('index.html'))));
});
