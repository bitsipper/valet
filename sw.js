// Works offline: fresh files when online, saved ones when not. The cutout model is saved once and reused.
const CACHE = 'valet-3', MODEL = 'valet-model-1';
const SHELL = ['./', 'css/app.css', 'fonts/mona-title.woff2', 'manifest.webmanifest', 'icons/icon-180.png', ...['account', 'app', 'art', 'brain', 'color', 'cutout', 'cutout.worker', 'engine', 'filter', 'icons', 'samples', 'store', 'sync'].map(n => `js/${n}.js`)];
self.addEventListener('install', e => e.waitUntil(caches.open(CACHE).then(c => c.addAll(SHELL)).then(() => self.skipWaiting())));
self.addEventListener('activate', e => e.waitUntil(caches.keys().then(k => Promise.all(k.filter(n => ![CACHE, MODEL].includes(n)).map(n => caches.delete(n)))).then(() => self.clients.claim())));
self.addEventListener('fetch', e => {
  const url = new URL(e.request.url);
  if (e.request.method !== 'GET' || url.origin !== location.origin) return;
  const model = url.pathname.includes('/model/');
  e.respondWith((async () => {
    const cache = await caches.open(model ? MODEL : CACHE);
    const saved = await cache.match(e.request, { ignoreSearch: true });
    if (model && saved) return saved;
    try { const res = await fetch(e.request); if (res.ok) e.waitUntil(cache.put(e.request, res.clone())); return res; }
    catch (err) { if (saved) return saved; throw err; }
  })());
});
