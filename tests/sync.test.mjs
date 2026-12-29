// js/store.js and js/sync.js in a real browser, against the stand-in cloud. A "phone" is a browser context of its own.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { start } from './helpers.mjs';
import { makeCloud } from './cloud.mjs';

let app;
before(async () => { app = await start(); });
after(() => app.stop());
const ME = 'me@example.com', PASS = 'correct horse';
const site = () => app.url.replace('index.html', 'js/samples.js'); // same origin, without the app running

// Runs in the page: opens the store, starts sync and records what the app would see.
const boot = async ({ sync, wait }) => {
  const [{ openStore }, { startSync }, A] = await Promise.all([import('/js/store.js'), import('/js/sync.js'), import('/js/account.js')]);
  const w = window; w.A = A; w.seen = {}; w.calls = []; w.states = [];
  w.store = await openStore((name, map) => { w.seen[name] = map; w.calls.push(name); });
  w.picture = color => new Promise(r => { const c = document.createElement('canvas'); c.width = c.height = 24; const x = c.getContext('2d'); x.fillStyle = color; x.fillRect(0, 0, 24, 24); c.toBlob(r, 'image/webp'); });
  w.add = async (id, color, extra) => { const it = { name: id, category: 'top', ...extra }; if (color) { it.photo = await w.store.savePhoto(await w.picture(color)); it.original = await w.store.savePhoto(await w.picture(color)); } await w.store.set('items', id, it); return it; };
  w.color = async id => { const b = await w.store.photoBlob(id); if (!b) return null; const i = await createImageBitmap(b), c = new OffscreenCanvas(1, 1), x = c.getContext('2d'); x.drawImage(i, 0, 0); return [...x.getImageData(0, 0, 1, 1).data].slice(0, 3).map(v => Math.round(v / 85)).join(''); };
  w.all = () => Object.fromEntries(Object.entries(w.seen).map(([k, m]) => [k, Object.fromEntries([...m].sort())]));
  w.raw = (name, id, value) => new Promise((ok, no) => { const r = indexedDB.open('valet'); r.onsuccess = () => { const t = r.result.transaction(name, 'readwrite'), s = t.objectStore(name), q = value === undefined ? id === undefined ? s.getAllKeys() : s.get(id) : s.put(value, id); t.oncomplete = () => { r.result.close(); ok(q.result); }; }; r.onerror = no; });
  if (sync) { w.sync = startSync(w.store, { onStatus: s => w.states.push(s) }); if (wait) await w.sync.now(); }
};
async function phone(cloud, { signedIn = true, sync = true, wait = true, before } = {}) {
  const context = await app.browser.newContext(); await cloud.attach(context);
  let page = await context.newPage();
  const p = {
    context, get page() { return page; },
    run: (fn, arg) => page.evaluate(fn, arg),
    boot: (o = {}) => page.evaluate(boot, { sync, wait, ...o }),
    synced: async (state = 'saved') => { await page.waitForFunction(s => { const x = window.sync.status(); return x.state === s && (s !== 'saved' || x.waiting === 0); }, state, { timeout: 8000 }); },
    async reopen(o) { await page.close(); page = await context.newPage(); await page.goto(site()); await p.boot(o); },
    close: () => context.close(),
  };
  await page.goto(site());
  if (before) await page.evaluate(before);
  if (signedIn) await page.evaluate(x => import('/js/account.js').then(A => A.signIn(...x)), [ME, PASS]);
  await p.boot();
  return p;
}
const owned = o => { const c = makeCloud(o); c.addOwner(ME, PASS); return c; };
const obj = m => Object.fromEntries([...m].sort());

// A closet as version 1 of the app left it.
const version1 = () => new Promise((ok, no) => {
  const r = indexedDB.open('valet', 1);
  r.onupgradeneeded = () => ['items', 'wears', 'trips', 'settings', 'photos'].forEach(n => r.result.createObjectStore(n));
  r.onerror = no;
  r.onsuccess = async () => {
    const c = document.createElement('canvas'); c.width = c.height = 24; const x = c.getContext('2d'); x.fillStyle = 'red'; x.fillRect(0, 0, 24, 24); const blob = await new Promise(b => c.toBlob(b, 'image/webp'));
    const t = r.result.transaction(['items', 'wears', 'trips', 'settings', 'photos'], 'readwrite'), put = (n, id, v) => t.objectStore(n).put(v, id);
    put('photos', 'p1', blob); put('photos', 'p2', blob); put('items', 'i-old', { name: 'Old Tee', photo: 'p1', original: 'p2' }); put('items', 'i-bare', { name: 'Drawn Tee' }); put('items', 'i-cut', { name: 'Only a photo', photo: 'p1' });
    put('wears', '2026-12-01', { ids: ['i-old'] }); put('trips', 't1', { place: 'Lisbon' }); put('settings', 'main', { temp: 50, samples: false });
    t.oncomplete = () => { if (!window.keepOpen) r.result.close(); ok(); };
  };
});
const OLD = { items: { 'i-bare': { name: 'Drawn Tee' }, 'i-cut': { name: 'Only a photo', photo: 'p1' }, 'i-old': { name: 'Old Tee', photo: 'p1', original: 'p2' } }, wears: { '2026-12-01': { ids: ['i-old'] } }, trips: { t1: { place: 'Lisbon' } }, settings: { main: { temp: 50, samples: false } } };
const inCloud = c => Object.fromEntries(Object.keys(OLD).map(k => [k, obj(c.live(k))]));

test('A closet from the earlier version is kept whole and sent up once', async () => {
  const cloud = owned(), p = await phone(cloud, { before: version1, signedIn: false });
  assert.deepEqual(await p.run(() => window.all()), OLD); assert.equal(await p.run(() => window.color('p1')), '300'); assert.deepEqual(await p.run(() => window.sync.status()), { state: 'off', waiting: 6, at: null, message: '' });
  assert.equal(cloud.log.length, 0, 'nothing is sent without an account');
  await p.run(x => window.A.signIn(...x), [ME, PASS]); await p.synced();
  assert.deepEqual(inCloud(cloud), OLD); assert.equal(cloud.photos.size, 2);
  const n = cloud.log.filter(l => l.startsWith('POST /rest') || l.startsWith('POST /storage')).length; await p.reopen(); assert.equal(cloud.log.filter(l => l.startsWith('POST /rest') || l.startsWith('POST /storage')).length, n, 'and not again');
  await p.close();
});
test('An old tab that holds up the upgrade is waited for, nothing is lost', async () => {
  const cloud = owned(), context = await app.browser.newContext(); await cloud.attach(context);
  const old = await context.newPage(); await old.goto(site()); await old.evaluate(() => { window.keepOpen = true; }); await old.evaluate(version1);
  const page = await context.newPage(); await page.goto(site());
  await page.evaluate(async () => { const { openStore } = await import('/js/store.js'); window.ready = openStore((n, m) => { (window.seen ||= {})[n] = m; }, { onBlocked: () => { window.blocked = true; } }).then(s => { window.store = s; }); });
  await page.waitForFunction(() => window.blocked); assert.equal(await page.evaluate(() => window.store), undefined);
  await old.close(); await page.evaluate(() => window.ready);
  assert.deepEqual(await page.evaluate(() => [window.store.kind, window.seen.items.size]), ['device', 3]);
  await context.close();
});
test('Adding, editing, wearing, planning a trip, settings and removing reach the account on their own', async () => {
  const cloud = owned(), p = await phone(cloud);
  await p.run(async () => { await window.add('i-1', 'red'); await window.add('i-2'); await window.store.set('wears', '2026-12-29', { ids: ['i-1'] }); await window.store.set('trips', 't', { place: 'Oslo' }); await window.store.set('settings', 'main', { temp: 40 }); });
  assert.ok(await p.run(() => window.sync.status().waiting) >= 1);
  await p.synced();
  assert.deepEqual([...cloud.live('items').keys()], ['i-1', 'i-2']); assert.deepEqual(obj(cloud.live('wears')), { '2026-12-29': { ids: ['i-1'] } }); assert.deepEqual(obj(cloud.live('trips')), { t: { place: 'Oslo' } }); assert.deepEqual(obj(cloud.live('settings')), { main: { temp: 40 } });
  assert.equal(cloud.photos.size, 2);
  const posts = cloud.log.filter(l => l.startsWith('POST') && !l.includes('auth')); assert.ok(posts[0].includes('storage') && posts[1].includes('storage'), 'photos go before the piece that shows them');
  await p.run(async () => { await window.store.set('items', 'i-2', { name: 'Edited' }); await window.store.remove('wears', '2026-12-29'); });
  await p.synced(); assert.equal(cloud.live('items').get('i-2').name, 'Edited'); assert.equal(cloud.live('wears').size, 0); assert.ok(cloud.records.get('wears/2026-12-29').deleted);
  assert.ok(await p.run(() => window.sync.status().at));
  await p.close();
});
test('Changes made offline are sent once the connection is back', async () => {
  const cloud = owned(), p = await phone(cloud); cloud.fail('offline');
  await p.run(() => window.add('i-1', 'blue')); await p.synced('offline');
  const s = await p.run(() => window.sync.status()); assert.equal(s.waiting, 1); assert.match(s.message, /offline/); assert.equal(cloud.records.size, 0);
  cloud.fix(); await p.run(() => dispatchEvent(new Event('online'))); await p.synced();
  assert.equal(cloud.live('items').size, 1); assert.equal(cloud.photos.size, 2);
  await p.close();
});
test('Retries happen without any event, and a broken server is not called offline', async () => {
  const cloud = owned(), p = await phone(cloud); cloud.fail(500, { match: /records/, times: 1 });
  await p.run(() => window.add('i-1')); await p.synced('error'); await p.synced(); assert.equal(cloud.live('items').size, 1);
  await p.close();
});
test('A new phone gets the same pieces, photos, wears, trips and settings, and works offline after', async () => {
  const cloud = owned(), a = await phone(cloud, { before: version1 }); await a.synced();
  const b = await phone(cloud); assert.deepEqual(await b.run(() => window.all()), OLD);
  await b.page.waitForFunction(() => window.store.cloud.missing().then(m => !m.length)); cloud.fail('offline'); await b.reopen({ wait: false });
  assert.equal(await b.run(() => window.color('p2')), '300'); assert.match(await b.run(() => window.store.photoUrl('p1')), /^blob:/); assert.deepEqual(await b.run(() => window.all()), OLD);
  await a.close(); await b.close();
});
test('A new phone’s own settings don’t replace the account’s, later ones do', async () => {
  const cloud = owned(); cloud.put('settings', 'main', { temp: 50, plan: 'work' });
  const p = await phone(cloud, { signedIn: false });
  await p.run(() => window.store.set('settings', 'main', { temp: 38, geo: true })); await p.run(x => window.A.signIn(...x), [ME, PASS]); await p.synced();
  assert.deepEqual(obj(cloud.live('settings')), { main: { temp: 50, plan: 'work', geo: true } }); assert.deepEqual(await p.run(() => window.all().settings), { main: { temp: 50, plan: 'work', geo: true } });
  await p.run(() => window.store.set('settings', 'main', { temp: 70 })); await p.synced(); assert.deepEqual(obj(cloud.live('settings')), { main: { temp: 70 } });
  await p.close();
});
test('Two phones that both have clothes end up with all of them', async () => {
  const cloud = owned(), a = await phone(cloud, { signedIn: false }), b = await phone(cloud, { signedIn: false });
  await a.run(() => window.add('i-a', 'red')); await b.run(() => window.add('i-b', 'blue'));
  for (const p of [a, b]) { await p.run(x => window.A.signIn(...x), [ME, PASS]); await p.synced(); }
  await a.run(() => window.sync.now());
  for (const p of [a, b]) assert.deepEqual(await p.run(() => Object.keys(window.all().items)), ['i-a', 'i-b']);
  assert.equal(await a.run(async () => window.color(window.seen.items.get('i-b').photo)), '003');
  await a.close(); await b.close();
});
test('Closing the app in the middle of an upload loses nothing and doubles nothing', async () => {
  const cloud = owned(), p = await phone(cloud);
  cloud.fail('slow', { match: /storage/, ms: 700 });
  await p.run(async () => { for (let i = 0; i < 4; i++) await window.add(`i-${i}`, 'red'); });
  while (cloud.photos.size < 3) await new Promise(r => setTimeout(r, 20));
  cloud.fix(); assert.equal(cloud.records.size, 0); const done = [...cloud.photos.keys()];
  const from = cloud.log.length; await p.reopen(); await p.synced();
  assert.equal(cloud.live('items').size, 4); assert.equal(cloud.photos.size, 8);
  const again = cloud.log.slice(from).filter(l => l.startsWith('POST /storage')).length; assert.ok(again < 8 + 1 && again >= 8 - done.length, `sent ${again} more`);
  await p.close();
});
test('A change made while the one before it is being sent still goes up', async () => {
  const cloud = owned(), p = await phone(cloud); cloud.fail('slow', { match: /records/, method: 'POST', times: 1, ms: 600 });
  await p.run(() => window.store.set('items', 'i-1', { name: 'First' })); while (!cloud.log.some(l => l.startsWith('POST /rest'))) await new Promise(r => setTimeout(r, 20));
  await p.run(() => window.store.set('items', 'i-1', { name: 'Second' })); await p.synced();
  assert.equal(cloud.live('items').get('i-1').name, 'Second'); assert.equal(await p.run(() => window.seen.items.get('i-1').name), 'Second');
  await p.close();
});
test('An answer lost after the server saved is harmless', async () => {
  const cloud = owned(), p = await phone(cloud);
  cloud.fail('lost', { match: /storage/, method: 'POST', times: 1 }); cloud.fail('lost', { match: /records/, method: 'POST', times: 1 });
  await p.run(() => window.add('i-1', 'green'));
  await p.page.waitForFunction(() => window.states.filter(s => s.state === 'offline').length >= 1); await p.synced();
  assert.equal(cloud.live('items').size, 1); assert.equal(cloud.photos.size, 2); assert.equal(await p.run(() => window.sync.status().waiting), 0);
  await p.close();
});
test('Two phones changing different pieces, then the same piece', async () => {
  const cloud = owned(), a = await phone(cloud); await a.run(async () => { await window.add('i-1'); await window.add('i-2'); }); await a.synced();
  const b = await phone(cloud);
  await a.run(() => window.store.set('items', 'i-1', { name: 'A' })); await b.run(() => window.store.set('items', 'i-2', { name: 'B' })); await a.synced(); await b.synced();
  for (const p of [a, b]) { await p.run(() => window.sync.now()); assert.deepEqual(await p.run(() => window.all().items), { 'i-1': { name: 'A' }, 'i-2': { name: 'B' } }); }
  cloud.fail('offline'); await b.run(() => window.store.set('items', 'i-1', { name: 'B offline' })); await b.synced('offline'); cloud.fix();
  await a.run(() => window.store.set('items', 'i-1', { name: 'A later' })); await a.run(() => window.sync.now());
  await b.run(() => window.sync.now()); await a.run(() => window.sync.now());
  for (const p of [a, b]) assert.equal(await p.run(() => window.all().items['i-1'].name), 'B offline', 'the change still waiting on a phone wins');
  await a.close(); await b.close();
});
test('Removing with Undo keeps the photos, removing for good clears them everywhere', async () => {
  const cloud = owned(), a = await phone(cloud); const it = await a.run(() => window.add('i-1', 'red')); await a.synced();
  const b = await phone(cloud); await b.page.waitForFunction(() => window.store.cloud.missing().then(m => !m.length));
  await a.run(() => window.store.remove('items', 'i-1')); await a.synced(); assert.equal(cloud.live('items').size, 0); assert.equal(cloud.photos.size, 2, 'Undo is still possible');
  await b.run(() => window.sync.now()); assert.deepEqual(await b.run(async () => [window.seen.items.size, (await window.raw('photos')).length]), [0, 0]);
  await a.run(x => window.store.set('items', 'i-1', x), it); await a.synced(); await a.run(async id => window.raw('outbox', `drops/${id}`, { n: 'x', at: 0 }), it.photo); await a.run(() => window.sync.now()); assert.equal(cloud.photos.size, 2, 'a photo in use is never cleared');
  await b.run(() => window.sync.now()); assert.equal(await b.run(id => window.color(id), it.photo), '300', 'the other phone gets it back');
  await a.run(async x => { await window.store.remove('items', 'i-1'); await window.store.dropPhoto(x.photo); await window.store.dropPhoto(x.original); }, it); await a.synced(); await a.page.waitForFunction(() => window.raw('outbox').then(k => !k.length));
  assert.equal(cloud.photos.size, 0); await a.close(); await b.close();
});
test('Closing before Undo runs out still clears the photos later', async () => {
  const cloud = owned(), p = await phone(cloud); const it = await p.run(() => window.add('i-1', 'red')); await p.synced();
  await p.run(() => window.store.remove('items', 'i-1')); await p.synced(); assert.equal(cloud.photos.size, 2);
  await p.run(async x => { for (const id of [x.photo, x.original]) await window.raw('outbox', `drops/${id}`, { n: 'x', at: Date.now() - 11000 }); }, it);
  await p.reopen(); assert.equal(cloud.photos.size, 0); assert.deepEqual(await p.run(async () => [await window.raw('photos'), await window.raw('outbox')]), [[], []]);
  await p.close();
});
test('Unused photos wait until the record change is confirmed', async () => {
  const cloud = owned(), p = await phone(cloud); const it = await p.run(() => window.add('i-1', 'red')); await p.synced();
  cloud.fail(500, { match: /records/, method: 'POST' });
  await p.run(async x => { await window.store.set('items', 'i-1', { name: 'i-1' }); await window.store.dropPhoto(x.photo); await window.store.dropPhoto(x.original); }, it); await p.synced('error');
  assert.equal(cloud.photos.size, 2); cloud.fix(); await p.run(() => window.sync.now()); assert.equal(cloud.photos.size, 0);
  await p.close();
});
test('An older edit on a second phone brings its photos back up', async () => {
  const cloud = owned(), a = await phone(cloud); const it = await a.run(() => window.add('i-1', 'red')); await a.synced();
  const b = await phone(cloud); await b.page.waitForFunction(() => window.store.cloud.missing().then(m => !m.length));
  cloud.fail('offline'); await b.run(x => window.store.set('items', 'i-1', { ...x, laundry: true }), it); await b.synced('offline'); cloud.fix();
  await a.run(async x => { await window.store.remove('items', 'i-1'); await window.store.dropPhoto(x.photo); await window.store.dropPhoto(x.original); }, it); await a.run(() => window.sync.now()); assert.equal(cloud.photos.size, 0);
  await b.run(() => window.sync.now()); assert.equal(cloud.live('items').get('i-1').laundry, true); assert.equal(cloud.photos.size, 2);
  await a.run(() => window.sync.now()); assert.equal(await a.run(id => window.color(id), it.photo), '300');
  await a.close(); await b.close();
});
test('A photo that fails to download doesn’t block the rest and arrives later', async () => {
  const cloud = owned(), a = await phone(cloud); const it = await a.run(() => window.add('i-1', 'red')), two = await a.run(() => window.add('i-2', 'blue')); await a.synced();
  cloud.fail(500, { match: new RegExp(`GET .*${it.photo}`) }); const b = await phone(cloud);
  await b.page.waitForFunction(() => window.store.cloud.missing().then(m => m.length === 1)); assert.equal(await b.run(id => window.store.photoUrl(id), it.photo), ''); assert.match(await b.run(id => window.store.photoUrl(id), two.photo), /^blob:/); assert.equal(await b.run(() => window.sync.status().state), 'saved');
  cloud.fix(); const calls = await b.run(() => window.calls.length); await b.run(() => window.sync.now());
  await b.page.waitForFunction(n => window.calls.length > n, calls); assert.match(await b.run(id => window.store.photoUrl(id), it.photo), /^blob:/, 'an earlier miss is not remembered');
  await a.close(); await b.close();
});
test('A phone that is out of space still shows the photos', async () => {
  const cloud = owned(), a = await phone(cloud); const it = await a.run(() => window.add('i-1', 'red')); await a.synced();
  const b = await phone(cloud, { sync: false });
  await b.run(async () => { const put = IDBObjectStore.prototype.put; IDBObjectStore.prototype.put = function (v, k) { if (this.name === 'photos') throw new DOMException('full', 'QuotaExceededError'); return put.call(this, v, k); }; const { startSync } = await import('/js/sync.js'); window.sync = startSync(window.store); await window.sync.now(); });
  await b.page.waitForFunction(async id => !!await window.store.photoUrl(id), it.photo); assert.equal(await b.run(id => window.color(id), it.photo), '300');
  assert.match(await b.run(() => window.sync.status().message), /out of space/); assert.equal(await b.run(() => window.sync.status().state), 'saved');
  await a.close(); await b.close();
});
test('A big closet comes down page by page, with one update to the screen per page', async () => {
  const cloud = owned(); for (let i = 0; i < 450; i++) cloud.put('items', `i-${i}`, { name: `Piece ${i}` });
  const p = await phone(cloud); assert.equal(await p.run(() => window.seen.items.size), 450); assert.equal(await p.run(() => window.calls.filter(n => n === 'items').length), 1 + 3);
  await p.close();
});
test('Signing out keeps the clothes, and changes made meanwhile go up at the next sign-in', async () => {
  const cloud = owned(), p = await phone(cloud); await p.run(() => window.add('i-1', 'red')); await p.synced();
  await p.run(() => window.A.signOut()); await p.synced('off'); const n = cloud.log.length;
  await p.run(async () => { await window.add('i-2', 'blue'); await window.store.remove('items', 'i-1'); }); await p.page.waitForTimeout(1200);
  assert.equal(cloud.log.length, n); assert.deepEqual(await p.run(() => [Object.keys(window.all().items), window.sync.status()]).then(([k, s]) => [k, s.state, s.waiting]), [['i-2'], 'off', 2]);
  await p.run(x => window.A.signIn(...x), [ME, PASS]); await p.synced(); assert.deepEqual([...cloud.live('items').keys()], ['i-2']);
  await p.close();
});
test('A refused session keeps everything and picks up after signing in again', async () => {
  const cloud = owned(), p = await phone(cloud); cloud.endSessions(); await p.run(() => window.add('i-1', 'red')); await p.synced('error');
  assert.match(await p.run(() => window.sync.status().message), /Sign in again/); assert.equal(await p.run(() => window.seen.items.size), 1);
  await p.run(x => window.A.signIn(...x), [ME, PASS]); await p.synced(); assert.equal(cloud.live('items').size, 1); assert.equal(cloud.photos.size, 2);
  await p.close();
});
test('A token that ran out early is renewed in the middle of things', async () => {
  const cloud = owned(), p = await phone(cloud); cloud.expireTokens(); await p.run(() => window.add('i-1', 'red')); await p.synced();
  assert.equal(cloud.live('items').size, 1); assert.equal(await p.run(() => window.states.filter(s => s.state === 'error').length), 0);
  cloud.expireTokens(); assert.equal((await p.run(async () => { await window.sync.now(); return window.sync.status(); })).state, 'saved');
  await p.close();
});
test('Another account neither gets this closet nor puts its own in', async () => {
  const cloud = owned(), p = await phone(cloud); await p.run(() => window.add('i-1', 'red')); await p.synced(); await p.run(() => window.A.signOut()); await p.run(() => window.add('i-2'));
  cloud.addStranger('other@example.com', PASS); const n = cloud.log.length;
  await p.run(x => window.A.signIn(...x), ['other@example.com', PASS]); await p.synced('error');
  assert.match(await p.run(() => window.sync.status().message), /another account/); assert.equal(cloud.log.slice(n).filter(l => !l.includes('/auth/')).length, 0); assert.equal(await p.run(() => window.seen.items.size), 2);
  await p.close();
  const q = await phone(cloud, { signedIn: false }); await q.run(() => window.add('i-3')); await q.run(x => window.A.signIn(...x), ['other@example.com', PASS]); await q.synced('error');
  assert.match(await q.run(() => window.sync.status().message), /owner’s account/); assert.equal(await q.run(() => window.seen.items.size), 1);
  await q.run(x => window.A.signIn(...x), [ME, PASS]); await q.synced(); assert.ok(cloud.live('items').has('i-3'), 'an account that never worked here doesn’t lock the owner out'); await q.close();
});
test('The same email with an account made anew gets the whole closet again', async () => {
  const cloud = owned(), p = await phone(cloud); await p.run(() => window.add('i-1', 'red')); await p.synced(); await p.run(() => window.A.signOut());
  cloud.forgetOwner(); cloud.addOwner(ME, PASS); await p.run(x => window.A.signIn(...x), [ME, PASS]); await p.synced();
  assert.equal(cloud.live('items').size, 1); assert.equal(cloud.photos.size, 2);
  await p.close();
});
test('One record the server won’t take doesn’t hold up the others', async () => {
  const cloud = owned(), p = await phone(cloud);
  await p.run(async () => { await window.store.set('trips', 'big', { note: 'x'.repeat(100001) }); await window.add('i-1', 'red'); }); await p.synced('error');
  assert.match(await p.run(() => window.sync.status().message), /still on this phone/); assert.equal(cloud.live('items').size, 1);
  await p.run(() => window.store.set('trips', 'big', { note: 'short' })); await p.synced(); assert.equal(cloud.live('trips').size, 1);
  await p.close();
});
test('A photo the server won’t take is reported, not forgotten', async () => {
  const cloud = owned(), p = await phone(cloud);
  await p.run(async () => { const photo = await window.store.savePhoto(new Blob(['<svg/>'], { type: 'image/svg+xml' })); await window.store.set('items', 'i-1', { name: 'Odd', photo }); await window.add('i-2', 'red'); });
  for (let i = 0; i < 2; i++) { await p.synced('error'); assert.equal(await p.run(() => window.sync.status().waiting), 1); assert.deepEqual([...cloud.live('items').keys()], ['i-1', 'i-2']); assert.equal(cloud.photos.size, 2); await p.run(() => window.sync.now()); }
  await p.close();
});
test('Two tabs share the work and see each other’s changes', async () => {
  const cloud = owned(), p = await phone(cloud), tab = await p.context.newPage(); await tab.goto(site()); await tab.evaluate(boot, { sync: true, wait: true });
  await Promise.all([p.run(() => window.add('i-1', 'red')), tab.evaluate(() => window.add('i-2', 'blue'))]);
  await p.page.waitForFunction(() => window.seen.items.size === 2); await tab.waitForFunction(() => window.seen.items.size === 2);
  await p.synced(); await tab.waitForFunction(() => window.sync.status().state === 'saved');
  assert.equal(cloud.live('items').size, 2); assert.equal(cloud.photos.size, 4); assert.equal(cloud.log.filter(l => l.startsWith('POST /storage')).length, 4);
  await p.close();
});
test('Private browsing without storage still works for the visit', async () => {
  const cloud = owned(); cloud.put('items', 'i-1', { name: 'From the account' });
  const p = await phone(cloud, { before: () => { IDBFactory.prototype.open = () => { throw new Error('no'); }; } });
  assert.equal(await p.run(() => window.store.kind), 'memory'); assert.equal(await p.run(() => window.seen.items.size), 1); await p.run(() => window.add('i-2', 'red')); await p.synced(); assert.equal(cloud.live('items').size, 2);
  await p.close();
});
