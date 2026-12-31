// Smaller copies of pictures for screens with many of them: made on the phone when it is idle, never sent, never in a backup, gone with their picture.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { start, open, POSES } from './helpers.mjs';
import { makeCloud } from './cloud.mjs';

let app; const phone = POSES['closed, app'], EMAIL = 'sam@example.com', PASS = 'long enough 1';
before(async () => { app = await start(); }); after(() => app.stop());
const tab = (page, name) => page.click(`[data-tab-to=${name}]`);
// Pieces with a see-through picture, `size` pixels high, saved the way the app does it.
const fill = async (page, list, size = 1100) => { await page.evaluate(async ([list, size]) => {
  const { openStore } = await import('./js/store.js'), { draw } = await import('./js/art.js'), s = await openStore(() => {});
  for (const [id, category, kind, color] of list) { const img = Object.assign(new Image(), { src: draw(kind, color) }); await img.decode(); const c = Object.assign(document.createElement('canvas'), { width: size * 0.8, height: size }); c.getContext('2d').drawImage(img, size * 0.1, size * 0.1, size * 0.6, size * 0.8); const photo = await s.savePhoto(await new Promise(r => c.toBlob(r, 'image/png'))); await s.set('items', id, { name: id, brand: '', category, kind, color, warmth: 3, formality: 2, added: '2026-12-01', typed: true, photo, profile: {} }); }
}, [list, size]); };
const THREE = [['Red Sweater', 'top', 'knit', '#8c1f2f'], ['Blue Jeans', 'bottom', 'jeans', '#2f4368'], ['Brown Boots', 'shoes', 'boots', '#6d4128']];
const held = page => page.evaluate(() => new Promise(ok => { const q = indexedDB.open('valet'); q.onsuccess = () => { const t = q.result.transaction(['items', 'photos', 'meta', 'outbox']), read = n => new Promise(r => { const s = t.objectStore(n), k = s.getAllKeys(), v = s.getAll(); v.onsuccess = () => r(k.result.map((id, i) => [id, v.result[i]])); }); Promise.all(['items', 'photos', 'meta', 'outbox'].map(read)).then(async ([items, photos, meta, outbox]) => {
  q.result.close(); const copies = {}; for (const [k, b] of meta.filter(([k]) => k.startsWith('grids/'))) { if (!b) { copies[k.slice(6)] = ''; continue; } const i = await createImageBitmap(b), c = new OffscreenCanvas(i.width, i.height), x = c.getContext('2d'); x.drawImage(i, 0, 0); copies[k.slice(6)] = { size: Math.max(i.width, i.height), corner: x.getImageData(1, 1, 1, 1).data[3], filled: x.getImageData(0, 0, i.width, i.height).data.filter((v, n) => n % 4 === 3 && v > 200).length / (i.width * i.height) }; }
  ok({ items: Object.fromEntries(items), photos: photos.map(p => p[0]), copies, outbox: outbox.map(o => o[0]) }); }); }; }));
const until = async (page, test) => { const end = Date.now() + 40000; let h; do { h = await held(page); if (test(h)) return h; await page.waitForTimeout(200); } while (Date.now() < end); assert.fail(`never happened: ${test} ${JSON.stringify(h).slice(0, 900)}`); };
const all = h => Object.values(h.items).every(i => h.copies[i.photo]) && Object.keys(h.copies).length === Object.keys(h.items).length;
const reopen = async page => { await page.reload(); await page.waitForSelector('.hero img, .empty'); };

test('Pictures that are here already get a copy: smaller, see-through, and only on this phone', async () => {
  const { page, context, errors } = await open(app, phone); await fill(page, THREE); await reopen(page); const h = await until(page, all);
  for (const c of Object.values(h.copies)) { assert.equal(c.size, 600); assert.equal(c.corner, 0, 'nothing behind the garment'); assert.ok(c.filled > 0.1 && c.filled < 0.6, `${c.filled}`); }
  assert.equal(h.photos.length, 3, 'they aren’t photos'); assert.ok(!h.outbox.some(k => k.includes('grids')), 'and nothing waits to be sent');
  await tab(page, 'settings'); const [file] = await Promise.all([page.waitForEvent('download'), page.click('[data-do=export]')]), text = await readFile(await file.path(), 'utf8'); assert.ok(!text.includes('grids')); assert.deepEqual(Object.keys(JSON.parse(text).photos).sort(), [...h.photos].sort());
  const b = await open(app, phone); await tab(b.page, 'settings'); await b.page.setInputFiles('#backup-file', { name: 'b.json', mimeType: 'application/json', buffer: Buffer.from(text) }); await b.page.waitForSelector('#toast:has-text("Backup restored")'); const two = await until(b.page, all); assert.equal(Object.keys(two.copies).length, 3, 'a phone that got a backup makes its own'); await b.context.close();
  assert.deepEqual(errors, []); await context.close();
});
test('A copy goes with its picture, and a new picture gets a new one', async () => {
  const { page, context } = await open(app, phone); await fill(page, THREE); await reopen(page); const was = await until(page, all), old = was.items['Red Sweater'].photo;
  await tab(page, 'closet'); await page.click('.piece:has-text("Brown Boots")'); await page.click('dialog [data-do=delete]'); await page.waitForSelector('#toast:has-text("Removed")'); assert.ok((await held(page)).copies[was.items['Brown Boots'].photo], 'Undo is still possible'); let h = await until(page, h => h.photos.length === 2); assert.deepEqual(Object.keys(h.copies).sort(), [...h.photos].sort());
  await page.evaluate(async old => { const { openStore } = await import('./js/store.js'), s = await openStore(() => {}), c = Object.assign(document.createElement('canvas'), { width: 700, height: 1000 }); c.getContext('2d').fillRect(100, 100, 500, 800); const photo = await s.savePhoto(await new Promise(r => c.toBlob(r))); await s.edit('items', 'Red Sweater', i => ({ ...i, photo })); await s.dropPhoto(old); }, old);
  h = await until(page, h => h.items['Red Sweater'].photo !== old && all(h)); assert.ok(!h.copies[old]); await context.close();
});
test('Pictures that are small enough, or can’t be opened, are left alone', async () => {
  const { page, context, errors } = await open(app, phone); await fill(page, THREE.slice(0, 2), 640); await page.evaluate(async () => { const { openStore } = await import('./js/store.js'), s = await openStore(() => {}); await s.set('items', 'Broken', { name: 'Broken', category: 'top', kind: 'tee', color: '#ffffff', added: '2026-12-02', profile: {}, photo: await s.savePhoto(new Blob(['no picture'], { type: 'image/png' })) }); });
  await reopen(page); const h = await until(page, h => Object.keys(h.copies).length === 2); assert.ok(Object.values(h.copies).every(c => c === '')); await page.waitForTimeout(2500); assert.equal(Object.keys((await held(page)).copies).length, 2); assert.deepEqual(errors, []); await context.close();
});
test('A phone without room for copies does without, and says nothing', async () => {
  const { page, context, errors } = await open(app, phone); await fill(page, THREE); let tries = 0; await page.exposeFunction('tried', () => { tries++; });
  await page.addInitScript(() => { const put = IDBObjectStore.prototype.put; IDBObjectStore.prototype.put = function (v, k) { if (String(k).startsWith('grids/')) { window.tried(); throw new DOMException('full', 'QuotaExceededError'); } return put.call(this, v, k); }; });
  await reopen(page); for (let i = 0; i < 100 && !tries; i++) await page.waitForTimeout(100); await tab(page, 'closet'); await page.click('.piece:has-text("Blue Jeans")'); await page.click('dialog [data-do=laundry]'); await page.click('dialog [data-do=close]'); await page.waitForTimeout(3500);
  assert.equal(tries, 1, 'it asks once'); assert.equal(await page.textContent('#toast'), ''); assert.equal((await held(page)).items['Blue Jeans'].laundry, true, 'everything else is saved'); assert.ok(await page.$$eval('.grid img', l => l.filter(i => i.src.startsWith('blob:')).every(i => i.complete && i.naturalHeight === 1100)), 'the pictures themselves are shown'); assert.deepEqual(errors, []); await context.close();
});
test('Copies never reach the account, and a second phone makes its own', async () => {
  const cloud = makeCloud(); cloud.addOwner(EMAIL, PASS); const on = async () => { const o = await open(app, phone); await cloud.attach(o.context); return o; }, join = async page => { await tab(page, 'settings'); await page.click('.settings [data-do=sign-in]'); await page.fill('#s-email', EMAIL); await page.fill('#s-pass', PASS); await page.click('[data-do=sign-go]'); await page.waitForFunction(() => /Everything is saved/.test(document.querySelector('#sync-line')?.textContent), null, { timeout: 20000 }); };
  const a = await on(); await fill(a.page, THREE); await reopen(a.page); await until(a.page, all); await join(a.page);
  const b = await on(); await join(b.page); const h = await until(b.page, all); assert.equal(Object.keys(h.copies).length, 3); await b.page.waitForTimeout(1500);
  for (const id of cloud.photos.keys()) assert.ok(h.photos.includes(id.split('/')[1].replace(/-s$/, '')) && !id.includes('grids'), id); assert.ok(!cloud.log.some(l => l.includes('grids'))); assert.ok(!JSON.stringify([...cloud.records.values()]).includes('grids'));
  // Removed on one phone: the other lets go of the copy too.
  await tab(a.page, 'closet'); await a.page.click('.piece:has-text("Brown Boots")'); await a.page.click('dialog [data-do=delete]'); await a.page.waitForTimeout(9000); await b.page.evaluate(() => dispatchEvent(new Event('online'))); const left = await until(b.page, h => Object.keys(h.items).length === 2 && h.photos.filter(p => !p.endsWith('-s')).length === 2); assert.equal(Object.keys(left.copies).length, 2);
  await a.context.close(); await b.context.close();
});
test('The closet shows the copies, a piece and the outfit show the picture itself', async () => {
  const { page, context, errors } = await open(app, phone); await fill(page, THREE); await reopen(page); const own = '.grid img[src^="blob:"]', high = sel => page.$$eval(sel, l => Promise.all(l.map(async i => { i.loading = 'eager'; await i.decode(); return i.naturalHeight; })));
  await page.evaluate(() => document.querySelector('[data-tab-to=closet]').click()); assert.deepEqual(await high(own), [1100, 1100, 1100], 'until there are copies'); await until(page, all); await tab(page, 'today'); await tab(page, 'closet'); assert.deepEqual(await high(own), [600, 600, 600]);
  await page.click('.piece:has-text("Blue Jeans")'); assert.deepEqual(await high('dialog .mat img'), [1100]); await page.click('dialog [data-do=around]'); await page.waitForSelector('.hero .bottom img'); assert.deepEqual(await high('.hero .bottom img'), [1100]);
  await reopen(page); await tab(page, 'closet'); assert.deepEqual(await high(own), [600, 600, 600], 'and from the start the next time'); assert.deepEqual(errors, []); await context.close();
});
