// Works offline, and keeps every version whole. A version is downloaded completely before any of it is used, and the
// phone then runs only from that copy, so files from two versions can never meet. Meeting is what left a blank screen once.
// VERSION is a fingerprint of the files. `npm run stamp` writes it, and a test fails when it is out of date.
<<<<<<< HEAD
const VERSION = 'f7fc7d25d743', CACHE = `valet-${VERSION}`, MODEL = 'valet-model-1';
=======
const VERSION = 'dea6b0cded2c', CACHE = `valet-${VERSION}`, MODEL = 'valet-model-1';
>>>>>>> wt/c
const SHELL = ['./', 'css/app.css', 'fonts/mona-title.woff2', 'manifest.webmanifest', 'icons/icon-180.png', ...['account', 'app', 'art', 'batch', 'brain', 'color', 'cutout', 'cutout.worker', 'days', 'engine', 'filter', 'habits', 'icons', 'motion', 'names', 'pick', 'samples', 'store', 'suitcase', 'sync', 'weather'].map(n => `js/${n}.js`)];
// The version in the address gets past copies that the browser or the host kept from before.
async function download() {
  const cache = await caches.open(CACHE);
  await Promise.all(SHELL.map(async path => {
    const res = await fetch(`${path}?v=${VERSION}`, { cache: 'reload' });
    if (!res.ok || res.redirected) throw new Error(`${path}: ${res.status}`);
    await cache.put(path, res);
  }));
}
self.addEventListener('install', e => e.waitUntil(download().then(() => self.skipWaiting(), async err => { await caches.delete(CACHE); throw err; })));
self.addEventListener('activate', e => e.waitUntil(caches.keys().then(k => Promise.all(k.filter(n => ![CACHE, MODEL].includes(n)).map(n => caches.delete(n)))).then(() => self.clients.claim())));
self.addEventListener('fetch', e => {
  const url = new URL(e.request.url);
  if (e.request.method !== 'GET' || url.origin !== location.origin || url.pathname.endsWith('/sw.js')) return;
  const model = url.pathname.includes('/model/');
  e.respondWith((async () => {
    const cache = await caches.open(model ? MODEL : CACHE), page = e.request.mode === 'navigate';
    const saved = await cache.match(page ? './' : e.request, { ignoreSearch: true, ignoreVary: true });
    if (saved) return saved;
    const res = await fetch(e.request);
    if (model && res.ok) e.waitUntil(cache.put(e.request, res.clone()));
    return res;
  })());
});
