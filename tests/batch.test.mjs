// Adding many photos at once: js/batch.js, its storage, the closet while it works, and the list of pieces to check. The server is a stand-in.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { start, open, POSES } from './helpers.mjs';
import { makeCloud } from './cloud.mjs';

let app, pictures;
const phone = POSES['closed, app'], CORS = { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*' };
const COLORS = Array.from({ length: 49 }, (_, i) => `#${[60 + i * 3, 40 + (i * 37) % 150, 30 + (i * 71) % 170].map(v => v.toString(16).padStart(2, '0')).join('')}`);
before(async () => {
  app = await start(); const { page, context } = await open(app, phone);
  pictures = (await page.evaluate(async colors => { const { draw } = await import('./js/art.js'); return Promise.all(colors.map(async (c, i) => { // drawn garments on white stand in for photos
    const img = Object.assign(new Image(), { src: draw(['shirt', 'jeans', 'knit'][i % 3], c) }); await img.decode(); const k = Object.assign(document.createElement('canvas'), { width: 240, height: 320 }), x = k.getContext('2d'); x.fillStyle = '#fff'; x.fillRect(0, 0, 240, 320); x.drawImage(img, 40, 20, 160, 280); return k.toDataURL('image/png').split(',')[1]; })); }, COLORS)).map(b => Buffer.from(b, 'base64'));
  await context.close();
});
after(() => app.stop());

const file = (i, buffer = pictures[i]) => ({ name: `IMG_${1000 + i}.png`, mimeType: 'image/png', buffer });
const files = n => Array.from({ length: n }, (_, i) => file(i));
const TAG = { name: 'Blue Jeans', brand: 'Example', category: 'bottom', kind: 'jeans', color: '#30456b', pattern: '', warmth: 3, formality: 2, profile: { fit: 'Straight', fabric: 'Denim', weight: 'Heavy', texture: 'Smooth', suits: 'Knits', avoid: '' } };
// Answers like the server function. Each action gives a value or a function of (how many so far, the request).
async function server(page, answers = {}) {
  const asked = { tag: 0, studio: 0 }, state = { answers };
  await page.route('**/functions/v1/**', async r => {
    if (r.request().method() === 'OPTIONS') return r.fulfill({ status: 204, headers: CORS });
    const body = r.request().postDataJSON(), n = asked[body.action] = (asked[body.action] || 0) + 1, given = state.answers[body.action] ?? { tag: TAG, studio: () => Buffer.from(body.image, 'base64') }[body.action];
    const a = typeof given === 'function' ? await given(n, body) : given;
    if (a === 'offline') return r.abort('internetdisconnected');
    return Buffer.isBuffer(a) ? r.fulfill({ body: a, contentType: 'image/jpeg', headers: CORS }) : r.fulfill({ status: a?.status || 200, json: a?.body || a, headers: CORS });
  });
  return { asked, state };
}
const closet = page => page.evaluate(() => new Promise(ok => { const q = indexedDB.open('valet'); q.onsuccess = () => { const t = q.result.transaction(['items', 'photos', 'meta']), all = n => new Promise(r => { const s = t.objectStore(n), k = s.getAllKeys(), v = s.getAll(); v.onsuccess = () => r(k.result.map((id, i) => [id, v.result[i]])); }); Promise.all([all('items'), all('photos'), all('meta')]).then(([items, photos, meta]) => { q.result.close(); ok({ items: items.map(([id, i]) => ({ id, ...i })), photos: photos.map(p => p[0]), stash: meta.map(m => m[0]).filter(k => /^(stash|bytes)\//.test(k)), waiting: meta.filter(([k, v]) => k.startsWith('stash/') && !v.bad).length }); }); }; }));
const until = async (page, test, ms = 60000) => { const end = Date.now() + ms; let c; do { c = await closet(page); if (test(c)) return c; await page.waitForTimeout(150); } while (Date.now() < end); assert.fail(`never happened: ${test}\n${JSON.stringify(c.items.map(({ name, todo, check }) => ({ name, todo, check }))).slice(0, 1500)}\n${c.stash}`); };
const settled = c => !c.waiting && c.items.length > 0 && c.items.every(i => !i.todo);
const begin = async (options = {}, answers) => { const o = await open(app, phone, { connected: true, ...options }); return { ...o, ...await server(o.page, answers) }; };
const choose = (page, list) => page.setInputFiles('#files', list);
const whole = c => { const used = c.items.flatMap(i => [i.photo, i.original]).filter(Boolean); assert.equal(new Set(used).size, used.length, 'no two pieces share a photo'); for (const p of used) assert.ok(c.photos.includes(p), 'every photo is there'); return used; };

test('49 good photos and a broken one give 49 pieces and one listed problem, with no further taps', async () => {
  const { page, context, errors, asked } = await begin(); await choose(page, [...files(20), { name: 'broken.jpg', mimeType: 'image/jpeg', buffer: Buffer.from('not a picture') }, ...files(49).slice(20)]);
  const c = await until(page, c => settled(c) && c.items.length === 49, 240000); whole(c);
  assert.ok(c.items.every(i => i.photo && i.original && i.name === 'Blue Jeans' && i.category === 'bottom' && i.profile?.fabric === 'Denim' && !i.by)); assert.equal(asked.tag, 49); assert.equal(asked.studio, 49); await until(page, c => c.photos.length === 98); // cutouts that were replaced are gone
  assert.deepEqual(c.items.map(i => i.added).sort(), [...new Set(c.items.map(i => i.added))].sort(), 'each has its own place in the order');
  await page.waitForSelector('#toast:has-text("49 pieces are ready")'); await page.click('.note [data-do=check]'); assert.match(await page.textContent('#sheet'), /broken\.jpg.*couldn’t be opened/s);
  await page.click('[data-do=check-open]'); await page.waitForTimeout(1500); assert.equal(await page.textContent('#sheet-title'), '1 to Check', 'it stays on the list when it fails again'); await page.click('[data-do=check-drop]'); await page.waitForTimeout(300); assert.ok(!(await closet(page)).stash.length); assert.deepEqual(errors, []); await context.close();
});
test('Closing the app over and over loses nothing, doubles nothing and pays once', async () => {
  const { page, context, asked } = await begin(); await choose(page, files(16)); await page.waitForFunction(() => /to go/.test(document.querySelector('#batch')?.textContent || ''));
  for (const wait of [0, 300, 900, 1500, 2500]) { await page.waitForTimeout(wait); const c = await closet(page); assert.equal(c.items.length + c.stash.filter(k => k.startsWith('bytes/')).length, 16, 'all 16 are on the phone'); await page.reload(); await page.waitForSelector('.hero img, .today'); }
  const c = await until(page, c => settled(c) && c.items.length === 16, 120000); whole(c); assert.equal(new Set(c.items.map(i => i.from)).size, 16);
  assert.ok(c.items.every(i => i.name === 'Blue Jeans' && !i.check?.includes('type'))); assert.ok(asked.tag <= 16 + 5 * 3 && asked.studio <= 16 + 5 * 3, `only requests cut off by closing are repeated: ${JSON.stringify(asked)}`); await context.close();
});
test('Choosing the same photos again skips the ones already here', async () => {
  const { page, context, asked } = await begin(); await choose(page, [...files(3), file(1)]); await until(page, c => settled(c) && c.items.length === 3); await page.waitForTimeout(300);
  await choose(page, files(5)); await page.waitForSelector('#toast:has-text("3 were already here")'); await until(page, c => settled(c) && c.items.length === 5); assert.equal(asked.studio, 5); await context.close();
});
test('Without a connection everything is saved, says why it waits, and goes on by itself', async () => {
  const { page, context, state } = await begin({}, { tag: 'offline', studio: 'offline' }); await choose(page, files(4)); const c = await until(page, c => c.items.length === 4 && c.items.every(i => i.photo));
  assert.ok(c.items.every(i => i.todo.includes('details') && !i.check), 'waiting is not a failure'); assert.match(await page.textContent('#batch'), /4 photos to go.*Waiting for a connection/s);
  state.answers = {}; await page.evaluate(() => dispatchEvent(new Event('online'))); await until(page, settled); await context.close();
});
test('The daily limit pauses the rest, and nothing is marked as failed', async () => {
  const { page, context, asked } = await begin({}, { studio: (n, b) => n > 2 ? { status: 429, body: { code: 'cap', message: 'x' } } : Buffer.from(b.image, 'base64') }); await choose(page, files(6)); await page.waitForSelector('#batch:has-text("today’s limit")', { timeout: 30000 }); await page.waitForTimeout(800);
  const c = await until(page, c => c.items.length === 6 && c.items.every(i => i.photo && !i.todo?.includes('cut'))); assert.equal(c.items.filter(i => i.todo?.includes('shot')).length, 4); assert.ok(c.items.every(i => i.photo && !i.check?.includes('shot'))); assert.ok(asked.studio <= 5, `it stops asking: ${asked.studio}`); await context.close();
});
test('A failed studio shot keeps the cutout, is listed, and works when tried again', async () => {
  const { page, context, errors, state } = await begin({}, { studio: { status: 502, body: { code: 'no_image', message: 'x' } } }); await choose(page, files(2)); let c = await until(page, settled);
  assert.ok(c.items.every(i => i.photo && i.check.includes('shot'))); whole(c); await page.click('.note [data-do=check]'); assert.equal(await page.textContent('#sheet-title'), '2 to Check'); assert.match(await page.textContent('.check'), /studio shot didn’t work/);
  await page.locator('[data-do=check-ok]').first().click(); await page.waitForSelector('#sheet-title:has-text("1 to Check")'); state.answers = {}; const cut = (await closet(page)).items.find(i => i.check).photo;
  await page.click('[data-do=check-again]'); c = await until(page, c => settled(c) && c.items.every(i => !i.check)); assert.ok(!c.items.some(i => i.photo === cut)); await until(page, c => c.photos.length === 4); await page.waitForFunction(() => !document.querySelector('.note [data-do=check]')); assert.deepEqual(errors, []); await context.close();
});
for (const [name, answer] of Object.entries({ 'a 500': { status: 500, body: { code: 'server' } }, 'Google overloaded': { status: 502, body: { code: 'gemini' } }, 'a 503 from the host': { status: 503, body: {} }, 'a 429 without a code': { status: 429, body: {} }, 'a Wi-Fi login page': Buffer.from('<html>Sign in</html>') })) test(`Trouble with the server pauses the work and never counts as a failed photo: ${name}`, async () => {
  const { page, context, asked, state } = await begin({}, { tag: answer, studio: answer }); await choose(page, files(5)); await page.waitForSelector('#batch:has-text("having trouble")', { timeout: 40000 }); await page.waitForTimeout(6000);
  let c = await until(page, c => c.items.length === 5 && c.items.every(i => i.photo)); assert.ok(c.items.every(i => !i.check && i.todo.includes('details')), JSON.stringify(c.items.map(i => i.check))); assert.ok(asked.tag <= 12, `it does not hammer: ${asked.tag}`);
  state.answers = {}; await page.evaluate(() => dispatchEvent(new Event('online'))); c = await until(page, settled, 90000); assert.ok(c.items.every(i => !i.check && i.name === 'Blue Jeans')); await context.close();
});
test('One photo the server always stumbles over goes to the user, the others are fine', async () => {
  let bad; const { page, context } = await begin({}, { studio: (n, b) => { bad ??= b.image; return b.image === bad ? { status: 500, body: { code: 'server' } } : Buffer.from(b.image, 'base64'); } }); await choose(page, files(12));
  await until(page, c => c.items.length === 12 && c.items.filter(i => !i.todo).length === 11, 150000); for (let k = 0; k < 6; k++) { await page.reload(); await page.waitForTimeout(2500); } await aDayLater(page); await page.reload();
  const c = await until(page, settled, 60000); assert.equal(c.items.filter(i => i.check?.includes('shot')).length, 1); assert.equal(c.items.filter(i => !i.check).length, 11); await context.close();
});
test('A studio shot in the photo’s own color is never listed, however pale', async () => {
  const { page, context } = await begin({}, { tag: { ...TAG, color: '#000000' } }); await choose(page, files(12)); const c = await until(page, settled, 90000); assert.deepEqual(c.items.filter(i => i.check).map(i => [i.tone, i.check]), []); await context.close();
});
test('A studio shot in another color is listed, and the cutout can be used instead', async () => {
  const red = Buffer.from(pictures[0]), { page, context } = await begin({}, { tag: { ...TAG, color: COLORS[1] }, studio: () => red }); await choose(page, [file(1), file(4)]);
  let c = await until(page, settled); assert.ok(c.items.some(i => i.check?.includes('color')), JSON.stringify(c.items.map(i => [i.tone, i.read, i.check]))); const id = c.items.find(i => i.check?.includes('color')).id, photo = c.items.find(i => i.id === id).photo;
  await page.click('.note [data-do=check]'); await page.click(`[data-do=check-cutout][data-id="${id}"]`); c = await until(page, c => settled(c) && !c.items.find(i => i.id === id).check); assert.notEqual(c.items.find(i => i.id === id).photo, photo); await until(page, c => !c.photos.includes(photo)); await context.close();
});
test('With no Gemini the pieces are cut out, wait for a type, and stay out of outfits until then', async () => {
  const { page, context, asked } = await begin({ connected: false }); await choose(page, files(2)); let c = await until(page, settled); assert.ok(c.items.every(i => i.photo && i.check.join() === 'type')); assert.equal(asked.tag, 0);
  await page.click('[data-value=top]'); assert.equal(await page.locator('.piece:has-text("New Piece")').count(), 0, 'not among the tops yet'); await page.click('.note [data-do=check]'); await page.locator('[data-do=check-type][data-value=shoes]').first().click(); await page.waitForSelector('#sheet-title:has-text("1 to Check")');
  c = await closet(page); const done = c.items.find(i => !i.check); assert.equal(done.category, 'shoes'); assert.notEqual(done.name, 'New Piece'); await context.close();
});
test('Details saved by hand while Gemini is reading are not overwritten', async () => {
  let go; const wait = new Promise(r => { go = r; }), { page, context } = await begin({}, { tag: async () => { await wait; return TAG; } }); await choose(page, files(2)); await until(page, c => c.items.length === 2 && c.items.every(i => i.photo));
  await page.locator('.piece:has-text("Reading")').first().click(); await page.click('dialog [data-do=edit]'); await page.fill('#f-name', 'My Own Name'); await page.click('dialog [data-value=layer]'); await page.click('dialog [data-do=save]'); await page.waitForFunction(() => !document.querySelector('#sheet').innerHTML); go();
  const c = await until(page, settled), it = c.items.find(i => i.name === 'My Own Name'); assert.equal(it.category, 'layer'); assert.equal(it.profile.fabric, 'Denim', 'the profile still arrives'); assert.equal(c.items.length, 2); whole(c); await context.close();
});
test('A piece removed while it is being worked on stays removed, and Undo lets it finish', async () => {
  let go; const wait = new Promise(r => { go = r; }), { page, context } = await begin({}, { studio: async (n, b) => { await wait; return Buffer.from(b.image, 'base64'); } }); await choose(page, files(2)); await until(page, c => c.items.length === 2 && c.items.every(i => i.todo?.join() === 'shot'));
  await page.locator('.grid .piece:has-text("Blue Jeans"):has-text("studio shot")').first().click(); await page.click('dialog [data-do=delete]'); await page.waitForTimeout(200); go(); await until(page, c => c.items.length === 1 && settled(c)); await page.click('#toast button'); const c = await until(page, c => c.items.length === 2 && settled(c)); whole(c); await context.close();
});
test('A photo that stops the app twice is set aside instead of stopping it forever', async () => {
  const { page, context } = await begin(); await page.evaluate(() => { const set = localStorage.setItem.bind(localStorage); window.keepDoing = set; });
  await page.evaluate(async bytes => { const { openStore } = await import('./js/store.js'); const s = await openStore(() => {}); await s.stash({ id: 'x-0-bad', at: 1, label: 'Huge.heic', from: 'aa', type: 'image/png' }, Uint8Array.from(atob(bytes), c => c.charCodeAt(0)).buffer); localStorage.setItem('valet-doing', JSON.stringify({ 'stash/x-0-bad': 2 })); }, pictures[0].toString('base64'));
  await page.reload(); await page.waitForSelector('.hero img'); await page.click('[data-tab-to=closet]'); await page.click('.note [data-do=check]'); assert.match(await page.textContent('#sheet'), /Huge\.heic/); assert.equal((await closet(page)).items.length, 0); await context.close();
});
test('A full phone keeps what fits and says how much didn’t', async () => {
  const { page, context } = await begin(); await page.evaluate(() => { const put = IDBObjectStore.prototype.put; let n = 0; IDBObjectStore.prototype.put = function (v, k) { if (String(k).startsWith('bytes/') && ++n > 3) throw new DOMException('full', 'QuotaExceededError'); return put.call(this, v, k); }; });
  await choose(page, files(5)); await page.waitForSelector('#toast:has-text("out of space. 2 photos weren’t added")'); await until(page, c => settled(c) && c.items.length === 3); await context.close();
});
test('Two open windows share the work instead of doing it twice', async () => {
  const { page, context, asked } = await begin({}, { studio: async (n, b) => { await new Promise(r => setTimeout(r, 300)); return Buffer.from(b.image, 'base64'); } }); const other = await context.newPage(); const b = await server(other); await choose(page, files(6)); await other.goto(app.url);
  const c = await until(page, c => settled(c) && c.items.length === 6); whole(c); assert.equal(asked.studio + b.asked.studio, 6); assert.equal(asked.tag + b.asked.tag, 6); await context.close();
});
test('Pieces from before get a profile, once, and an old server is left alone', async () => {
  const { page, context, asked, state } = await begin({}, { tag: { ...TAG, profile: undefined } }); await choose(page, files(2)); await until(page, settled); await page.waitForTimeout(800); assert.equal(asked.tag, 3, 'one question is enough to see that the server has none');
  state.answers = {}; await page.reload(); const c = await until(page, c => c.items.every(i => i.profile)); assert.equal(asked.tag, 5); assert.ok(c.items.every(i => i.profile.fit === 'Straight')); await page.reload(); await page.waitForTimeout(1200); assert.equal(asked.tag, 5); await context.close();
});
test('With an account the pieces reach it, and a second phone shows them without doing the work again', async () => {
  const cloud = makeCloud(), asked = [0, 0]; cloud.addOwner('sam@example.com', 'long enough 1');
  const phoneIn = async n => { const o = await open(app, phone); await cloud.attach(o.context); await o.page.click('[data-tab-to=settings]'); await o.page.click('.settings [data-do=sign-in]'); await o.page.fill('#s-email', 'sam@example.com'); await o.page.fill('#s-pass', 'long enough 1'); await o.page.click('[data-do=sign-go]'); await o.page.waitForFunction(() => !document.querySelector('#sheet').innerHTML); return o; };
  let go; const wait = new Promise(r => { go = r; }); cloud.actions.tag = async () => { asked[0]++; return TAG; }; cloud.actions.studio = async b => { asked[1]++; await wait; return Buffer.from(b.image, 'base64'); };
  const a = await phoneIn(), b = await phoneIn(); await choose(a.page, files(3)); await until(a.page, c => c.items.length === 3 && c.items.every(i => i.todo?.join() === 'shot'));
  await b.page.evaluate(() => dispatchEvent(new Event('online'))); await b.page.reload(); await b.page.waitForSelector('.hero img'); await until(b.page, c => c.items.length === 3); await b.page.waitForTimeout(800); go();
  const one = await until(a.page, settled); for (let i = 0; i < 100 && ![...cloud.live('items').values()].every(r => !(r.data || r).todo); i++) await a.page.waitForTimeout(200);
  await b.page.reload(); await b.page.waitForSelector('.hero img'); const two = await until(b.page, c => c.items.length === 3 && settled(c)); assert.deepEqual(two.items.map(i => i.photo).sort(), one.items.map(i => i.photo).sort()); assert.deepEqual(asked, [3, 3], 'each was asked for once'); await a.context.close(); await b.context.close();
});
// Each of these happened in the first review.
test('Closing the app while a photo is being opened is not a crash, however often', async () => {
  const { page, context } = await begin(); await page.addInitScript(() => { const d = HTMLImageElement.prototype.decode; HTMLImageElement.prototype.decode = function () { return this.src.startsWith('blob:') && !sessionStorage.quick ? new Promise(r => setTimeout(r, 4000)).then(() => d.call(this)) : d.call(this); }; }); await page.reload(); await page.waitForSelector('.hero img');
  await choose(page, files(2)); for (let i = 0; i < 4; i++) { await page.waitForFunction(() => /stash/.test(localStorage['valet-doing'] || '')); await page.reload(); } await page.evaluate(() => { sessionStorage.quick = 1; }); await page.reload();
  const c = await until(page, c => settled(c) && c.items.length === 2); assert.ok(!c.stash.length); assert.equal(await page.evaluate(() => localStorage['valet-doing']), '{}', 'the count does not grow'); await context.close();
});
test('A hiccup in the phone’s storage costs no photo', async () => {
  const { page, context } = await begin(); await page.evaluate(() => { const put = IDBObjectStore.prototype.put; let n = 0; IDBObjectStore.prototype.put = function (v, k) { if (this.name === 'photos' && n++ < 2) throw new DOMException('Connection to Indexed Database server lost', 'UnknownError'); return put.call(this, v, k); }; });
  await choose(page, files(3)); const c = await until(page, c => settled(c) && c.items.length === 3); assert.ok(c.items.every(i => !i.check)); assert.ok(!c.stash.length); await context.close();
});
test('A photo set aside keeps its file, and can be opened after all', async () => {
  const { page, context } = await begin(); await page.evaluate(() => { const d = HTMLImageElement.prototype.decode; window.refuse = true; HTMLImageElement.prototype.decode = function () { return window.refuse && this.src.startsWith('blob:') ? Promise.reject(new DOMException('no', 'EncodingError')) : d.call(this); }; });
  await choose(page, files(2)); await page.waitForSelector('.note:has-text("2 photos need")', { timeout: 20000 }); assert.equal((await closet(page)).stash.filter(k => k.startsWith('bytes/')).length, 2); await page.evaluate(() => { window.refuse = false; });
  await page.click('.note [data-do=check]'); await page.locator('[data-do=check-open]').first().click(); await page.waitForTimeout(200); await page.locator('[data-do=check-open]').first().click(); const c = await until(page, c => settled(c) && c.items.length === 2); assert.ok(!c.stash.length); await context.close();
});
test('A piece whose photo is missing holds up nothing and asks for little', async () => {
  const { page, context } = await begin(); await page.evaluate(async () => { const { openStore } = await import('./js/store.js'); const s = await openStore(() => {}); await s.set('items', 'i-gone', { name: 'Gone', category: 'top', kind: 'shirt', color: '#123456', warmth: 2, formality: 3, added: '2026-01-01T00:00:00Z', original: 'nowhere', todo: ['details', 'cut', 'shot'], by: 'other' }); });
  await page.addInitScript(() => { const get = IDBObjectStore.prototype.get; window.gets = 0; IDBObjectStore.prototype.get = function (k) { if (k === 'nowhere') window.gets++; return get.call(this, k); }; }); await page.reload(); await page.waitForSelector('.hero img'); await choose(page, files(3));
  await until(page, c => c.items.filter(i => i.id !== 'i-gone' && !i.todo).length === 3); assert.ok(await page.evaluate(() => window.gets) < 25, `${await page.evaluate(() => window.gets)} reads`); await context.close();
});
test('Restoring a backup in the middle leaves every piece finished', async () => {
  let go; const wait = new Promise(r => { go = r; }), { page, context } = await begin({}, { tag: async () => { await wait; return TAG; } }); await choose(page, files(2)); await until(page, c => c.items.length === 2 && c.items.every(i => i.photo));
  await page.click('[data-tab-to=settings]'); const [d] = await Promise.all([page.waitForEvent('download'), page.click('[data-do=export]')]); await page.setInputFiles('#backup-file', await d.path().then(async p => ({ name: 'b.json', mimeType: 'application/json', buffer: await (await import('node:fs/promises')).readFile(p) }))); await page.waitForSelector('#toast:has-text("Backup restored")'); go();
  const c = await until(page, settled); assert.ok(c.items.every(i => i.name === 'Blue Jeans' && i.category === 'bottom' && i.photo)); whole(c); await context.close();
});
test('A photo already added on its own, or chosen twice in a hurry, is not doubled', async () => {
  const { page, context, asked } = await begin(); await choose(page, [file(0)]); await page.waitForSelector('#cut, #shot', { timeout: 30000 }); await page.waitForFunction(() => !document.querySelector('dialog [data-do=save]').disabled && !/Making/.test(document.querySelector('#preview').textContent), null, { timeout: 30000 }); await page.waitForTimeout(300); await page.click('dialog [data-do=save]'); await page.waitForFunction(() => !document.querySelector('#sheet').innerHTML);
  await choose(page, files(4)); await page.waitForTimeout(30); await choose(page, files(4)); const c = await until(page, c => settled(c) && c.items.length >= 4); await page.waitForTimeout(500); assert.equal((await closet(page)).items.length, 4); assert.ok(asked.studio <= 4); whole(c); await context.close();
});
test('Changing only the brand while Gemini reads keeps the rest of what it finds', async () => {
  let go; const wait = new Promise(r => { go = r; }), { page, context } = await begin({}, { tag: async () => { await wait; return TAG; } }); await choose(page, files(2)); await until(page, c => c.items.length === 2 && c.items.every(i => i.photo)); const open1 = async () => { await page.locator('.piece:has-text("Reading")').first().click(); await page.click('dialog [data-do=edit]'); };
  await open1(); assert.equal(await page.locator('dialog [data-seg=category][aria-pressed=true]').count(), 0, 'no type is shown as chosen'); await page.fill('#f-brand', 'Levi’s'); await page.click('dialog [data-do=save]'); await page.waitForFunction(() => !document.querySelector('#sheet').innerHTML);
  await page.waitForTimeout(400); await page.locator('.piece:has-text("Reading")').nth(1).click(); await page.click('dialog [data-do=edit]'); await page.fill('#f-brand', 'Acme'); go(); await until(page, c => c.items.every(i => i.name === 'Blue Jeans')); await page.click('dialog [data-do=save]'); // open since before the details came
  const c = await until(page, c => settled(c) && c.items.some(i => i.brand === 'Acme')); assert.ok(c.items.every(i => i.name === 'Blue Jeans' && i.category === 'bottom' && i.kind === 'jeans')); assert.deepEqual(c.items.map(i => i.brand).sort(), ['Acme', 'Levi’s']); await context.close();
});
test('From the check list, a piece without a type can’t be saved until one is picked', async () => {
  const { page, context } = await begin({ connected: false }); await choose(page, files(2)); await until(page, settled); await page.click('.note [data-do=check]'); await page.locator('[data-do=check-edit]').first().click(); await page.fill('#f-brand', 'Acme'); await page.click('dialog [data-do=save]'); await page.waitForSelector('#toast:has-text("Pick a category first")');
  await page.click('dialog [data-seg=category][data-value=layer]'); await page.click('dialog [data-do=save]'); await page.waitForSelector('#sheet-title:has-text("1 to Check")'); const c = await closet(page); assert.ok(c.items.some(i => i.category === 'layer' && i.brand === 'Acme' && !i.check)); await context.close();
});
test('One photo that can’t get a profile doesn’t stop the others', async () => {
  const { page, context, asked, state } = await begin({}, { tag: { ...TAG, profile: undefined } }); await choose(page, files(4)); await until(page, settled); await page.waitForTimeout(500); let n = 0; state.answers = { tag: () => n++ ? TAG : { status: 400, body: { code: 'image' } } }; await page.reload();
  const c = await until(page, c => c.items.every(i => i.profile)); assert.equal(c.items.filter(i => i.profile.fit).length, 3); const before = asked.tag; await page.reload(); await page.waitForTimeout(1200); assert.equal(asked.tag, before); await context.close();
});
test('The end of a batch leaves an Undo and the morning pick alone', async () => {
  let go; const wait = new Promise(r => { go = r; }), { page, context } = await begin({}, { studio: async (n, b) => { await wait; return Buffer.from(b.image, 'base64'); } }); await choose(page, files(2)); await until(page, c => c.items.length === 2 && c.items.every(i => i.todo?.join() === 'shot'));
  await page.click('[data-tab-to=today]'); const looks = await page.evaluate(async () => { const { outfits, dayKey } = await import('./js/engine.js'), { SAMPLES } = await import('./js/samples.js'), { openStore } = await import('./js/store.js'), s = await openStore(() => {}), l = outfits(SAMPLES, { temp: 38, plan: 'work' }).slice(3, 5).map(o => o.map(i => i.id)); await s.set('settings', 'pick', { value: { day: dayKey(new Date()), at: 1, key: 'here', style: '', temp: 38, rain: 0, picks: { work: l.map((ids, n) => ({ ids, why: `Pick number ${n}` })) } } }); return l; });
  await page.waitForSelector('.why:has-text("Pick number 0")'); await page.click('[data-do=shuffle]'); await page.waitForSelector('.why:has-text("Pick number 1")'); await page.click('[data-do=wear]'); await page.waitForSelector('#toast:has-text("Undo")'); go(); await until(page, settled); await page.waitForTimeout(600);
  assert.match(await page.textContent('#toast'), /Undo/); assert.match(await page.textContent('.why'), /Pick number 1/); assert.deepEqual(await page.$$eval('.hero .cloth', e => e.map(x => x.dataset.item)), looks[1]); await page.waitForSelector('#toast:has-text("2 pieces are ready")', { timeout: 12000 }); await context.close();
});
test('The check list doesn’t move while a piece is tried again', async () => {
  const { page, context, state } = await begin({}, { studio: { status: 502, body: { code: 'no_image' } } }); await choose(page, files(6)); await until(page, settled); await page.click('.note [data-do=check]'); let go; const wait = new Promise(r => { go = r; }); state.answers = { studio: async (n, b) => { await wait; return Buffer.from(b.image, 'base64'); } };
  await page.locator('[data-do=check-again]').first().click(); await page.waitForSelector('.check:has-text("Working on it")'); await page.locator('.check').nth(5).scrollIntoViewIfNeeded(); const at = () => page.locator('.check').nth(5).evaluate(e => [e.getBoundingClientRect().y, e.querySelector('button').dataset.id]), was = await at(); go(); await page.waitForSelector('.check:has-text("Done.")'); await page.waitForTimeout(500); assert.deepEqual(await at(), was); await context.close();
});
test('A redraw never swallows a tap', async () => {
  const { page, context } = await begin(); await page.click('[data-tab-to=closet]'); const b = await page.locator('.piece').first().boundingBox(); await page.mouse.move(b.x + 20, b.y + 20);
  await page.evaluate(() => dispatchEvent(new PointerEvent('pointerup'))); await page.waitForTimeout(20); await page.mouse.down(); // right after another tap, whose end must not count for this one
  await page.evaluate(async () => { const { openStore } = await import('./js/store.js'); const s = await openStore(() => {}); await s.set('items', 'i-new', { name: 'From Elsewhere', category: 'top', kind: 'tee', color: '#aa2233', warmth: 1, formality: 1, added: '2027-01-01' }); }); await page.waitForTimeout(500); await page.mouse.up(); await page.waitForSelector('dialog[open]'); await page.click('dialog [data-do=close]'); await page.waitForSelector('.piece:has-text("From Elsewhere")'); await context.close();
});
test('Strange values from a backup do no harm', async () => {
  const { page, context, errors } = await begin(); await page.evaluate(async () => { const { openStore } = await import('./js/store.js'); const s = await openStore(() => {}); const base = { name: 'Odd', category: 'top', kind: 'tee', color: '#aa2233', warmth: 1, formality: 1, added: '2026-01-01' }; await s.set('items', 'a', { ...base, check: 'color' }); await s.set('items', 'b', { ...base, todo: ['fly'], by: 5 }); await s.set('items', 'c', null); await s.set('items', 'd', { ...base, todo: 7, check: [{}], mine: 'x' }); });
  await page.reload(); await page.waitForSelector('.hero img'); await page.click('[data-tab-to=closet]'); assert.equal(await page.locator('#batch').count(), 0); await choose(page, files(2)); await until(page, c => c.items.filter(i => i.from && !i.todo).length === 2); assert.deepEqual(errors, []); await context.close();
});
test('An expired session with Gemini off doesn’t wait for the account', async () => {
  const { page, context } = await begin({ connected: false }); await page.evaluate(() => localStorage.setItem('valet-gemini-off', '1')); await page.reload(); await page.waitForSelector('.hero img'); await choose(page, files(2)); const c = await until(page, settled); assert.ok(c.items.every(i => i.photo && i.check.join() === 'type')); await context.close();
});
// And these in the second.
test('An odd picture or record holds up nothing', async () => {
  const { page, context } = await begin(); await page.evaluate(async () => { const { openStore } = await import('./js/store.js'); const s = await openStore(() => {}); await s.set('items', 'i-odd', { name: 'Odd', category: 'top', kind: 'shirt', color: '#123456', warmth: 2, formality: 3, added: new Date().toISOString(), todo: ['details', 'cut', 'shot'], by: localStorage['valet-phone'], since: Date.now() }); });
  const thin = Buffer.from(await page.evaluate(() => { const c = Object.assign(document.createElement('canvas'), { width: 3000, height: 1 }); c.getContext('2d').fillRect(0, 0, 3000, 1); return c.toDataURL().split(',')[1]; }), 'base64'); await page.reload(); await page.waitForSelector('.hero img');
  await choose(page, [{ name: 'thin.png', mimeType: 'image/png', buffer: thin }, file(1), file(2)]); const c = await until(page, c => c.items.filter(i => i.name === 'Blue Jeans' && !i.todo).length >= 2 && settled(c), 90000); assert.ok(c.items.find(i => i.id === 'i-odd').check); await context.close();
});
test('Photos the storage refuses are never dropped in silence', async () => {
  const { page, context } = await begin(); await page.evaluate(() => { const put = IDBObjectStore.prototype.put; let n = 0; IDBObjectStore.prototype.put = function (v, k) { if (String(k).startsWith('bytes/') && ++n > 2) throw new DOMException('gone', 'UnknownError'); return put.call(this, v, k); }; });
  await choose(page, files(5)); await page.waitForSelector('#toast:has-text("3 photos weren’t added, so choose them again")'); await until(page, c => settled(c) && c.items.length === 2); await context.close();
});
test('A phone that was away for days listens to the account before it goes on', async () => {
  const cloud = makeCloud(); cloud.addOwner('sam@example.com', 'long enough 1'); let studio = 0; cloud.actions.tag = async () => TAG; cloud.actions.studio = async b => { studio++; return Buffer.from(b.image, 'base64'); };
  const o = await open(app, phone); await cloud.attach(o.context); const { page } = o; await page.click('[data-tab-to=settings]'); await page.click('.settings [data-do=sign-in]'); await page.fill('#s-email', 'sam@example.com'); await page.fill('#s-pass', 'long enough 1'); await page.click('[data-do=sign-go]'); await page.waitForFunction(() => !document.querySelector('#sheet').innerHTML);
  await choose(page, files(2)); await until(page, settled); for (let i = 0; i < 60 && [...cloud.live('items').values()].some(r => (r.data || r).todo); i++) await page.waitForTimeout(200); const before = studio;
  await page.evaluate(() => new Promise(ok => { const q = indexedDB.open('valet'); q.onsuccess = () => { const t = q.result.transaction('items', 'readwrite'), s = t.objectStore('items'); s.getAllKeys().onsuccess = e => e.target.result.forEach(id => { s.get(id).onsuccess = g => s.put({ ...g.target.result, name: 'Old Copy', todo: ['shot'], by: localStorage['valet-phone'], since: Date.now() - 3 * 864e5 }, id); }); t.oncomplete = () => { q.result.close(); ok(); }; }; }));
  for (const id of cloud.live('items').keys()) { const r = cloud.records.get(`items/${id}`); cloud.put('items', id, { ...r.data, name: 'Renamed' }); }
  await page.reload(); await page.waitForSelector('.hero img, .empty'); const c = await until(page, c => settled(c) && c.items.every(i => i.name === 'Renamed')); assert.equal(c.items.length, 2); assert.equal(studio, before, 'nothing is paid again'); assert.ok([...cloud.live('items').values()].every(r => (r.data || r).name === 'Renamed')); await o.context.close();
});
test('A piece whose type never came can’t pass as a top', async () => {
  let go; const wait = new Promise(r => { go = r; }), { page, context } = await begin({}, { tag: { ...TAG, category: 'hat' }, studio: async (n, b) => { await wait; return Buffer.from(b.image, 'base64'); } }); await choose(page, files(2)); await until(page, c => c.items.length === 2 && c.items.every(i => i.todo?.join() === 'shot'));
  await page.locator('.grid .piece').first().click(); await page.click('dialog [data-do=edit]'); await page.fill('#f-brand', 'Acme'); await page.click('dialog [data-do=save]'); await page.waitForSelector('#toast:has-text("Pick a category first")'); await page.click('dialog [data-seg=category][data-value=shoes]'); await page.click('dialog [data-do=save]'); await page.waitForFunction(() => !document.querySelector('#sheet').innerHTML); go();
  const c = await until(page, settled), it = c.items.find(i => i.brand === 'Acme'); assert.equal(it.category, 'shoes'); assert.notEqual(it.name, 'New Piece'); assert.ok(c.items.find(i => i !== it).check.includes('type')); await context.close();
});
// The same photo can fail because of itself or because of the server, and Valet can't tell. So it takes 5 tries and a day.
const aDayLater = page => page.evaluate(() => { const f = JSON.parse(localStorage['valet-fails'] || '{}'); for (const k in f) f[k].at -= 25 * 36e5; localStorage['valet-fails'] = JSON.stringify(f); });
test('Photos that always fail reach the user after a day, one or two of them, and reopening doesn’t start the count again', async () => {
  for (const many of [1, 2]) {
    const bad = new Set(); let n = 0; const { page, context } = await begin({}, { studio: (k, b) => { if (bad.size < many) bad.add(b.image); if (!bad.has(b.image)) return Buffer.from(b.image, 'base64'); n++; return { status: 500, body: { code: 'server' } }; } }); await choose(page, files(many + 1)); await page.waitForTimeout(12000);
    for (let k = 0; k < 6; k++) { await page.reload(); await page.waitForTimeout(3500); } let c = await closet(page); assert.equal(c.items.filter(i => i.check?.includes('shot')).length, 0, 'not on the same day'); const tries = n;
    await aDayLater(page); await page.reload(); c = await until(page, settled, 150000); assert.equal(c.items.filter(i => i.check?.includes('shot')).length, many); assert.ok(n <= tries + many * 2, `${n - tries} more requests`); await context.close();
  }
});
test('When the server goes down before the last photo, that photo waits and is not marked', async () => {
  let down = false, back = false; const { page, context } = await begin({}, { studio: (n, b) => { const no = down && !back; down = true; return no ? { status: 502, body: { code: 'gemini' } } : Buffer.from(b.image, 'base64'); } }); await choose(page, files(2));
  await page.waitForSelector('#batch:has-text("Trying again")', { timeout: 60000 }); for (let i = 0; i < 8; i++) { assert.equal((await closet(page)).items.filter(i => i.check?.includes('shot')).length, 0); await page.evaluate(() => dispatchEvent(new Event('online'))); await page.waitForTimeout(2500); }
  back = true; await page.reload(); const c = await until(page, settled, 60000); assert.ok(c.items.every(i => !i.check)); await context.close();
});
const member = async cloud => { const o = await open(app, phone); await cloud.attach(o.context); const { page } = o; await page.click('[data-tab-to=settings]'); await page.click('.settings [data-do=sign-in]'); await page.fill('#s-email', 'sam@example.com'); await page.fill('#s-pass', 'long enough 1'); await page.click('[data-do=sign-go]'); await page.waitForFunction(() => !document.querySelector('#sheet').innerHTML); return o; };
const owned = () => { const cloud = makeCloud(); cloud.addOwner('sam@example.com', 'long enough 1'); cloud.actions.tag = async () => TAG; cloud.actions.studio = async b => Buffer.from(b.image, 'base64'); return cloud; };
const age = (page, days, more = {}) => page.evaluate(([days, more]) => new Promise(ok => { const q = indexedDB.open('valet'); q.onsuccess = () => { const t = q.result.transaction('items', 'readwrite'), s = t.objectStore('items'); s.getAllKeys().onsuccess = e => e.target.result.forEach(id => { s.get(id).onsuccess = g => s.put({ ...g.target.result, todo: ['shot'], by: localStorage['valet-phone'], since: Date.now() - days * 864e5, ...more }, id); }); t.oncomplete = () => { q.result.close(); ok(); }; }; }), [days, more]);
test('A phone left open for days listens to the account before it goes on', async () => {
  const cloud = owned(), { page, context } = await member(cloud); let studio = 0; cloud.actions.studio = async b => { studio++; return Buffer.from(b.image, 'base64'); }; await choose(page, files(2)); await until(page, settled); for (let i = 0; i < 60 && [...cloud.live('items').values()].some(r => (r.data || r).todo); i++) await page.waitForTimeout(200);
  cloud.actions.studio = async () => { throw new Error('down'); }; await age(page, 0, { name: 'Old Copy' }); await page.reload(); await page.waitForSelector('.hero img, .empty'); await page.waitForTimeout(2500); // open, with work left, and nothing getting through
  for (const id of cloud.live('items').keys()) { const r = cloud.records.get(`items/${id}`), { todo, by, since, ...data } = r.data; cloud.put('items', id, { ...data, name: 'Renamed' }); } studio = 0; cloud.actions.studio = async b => { studio++; return Buffer.from(b.image, 'base64'); };
  await context.clock.setFixedTime(new Date(Date.now() + 3 * 864e5)); await page.evaluate(() => document.dispatchEvent(new Event('visibilitychange'))); await page.waitForTimeout(6000);
  const c = await until(page, c => settled(c) && c.items.every(i => i.name === 'Renamed')); assert.equal(c.items.length, 2); assert.equal(studio, 0, 'nothing is paid again'); assert.ok([...cloud.live('items').values()].every(r => (r.data || r).name === 'Renamed')); await context.close();
});
test('One photo the account refuses doesn’t hold up older pieces', async () => {
  const cloud = owned(), { page, context } = await member(cloud); await choose(page, files(2)); await until(page, settled); await page.waitForTimeout(1500); await age(page, 2);
  await context.route(/storage\/v1\/object\/photos\//, (r, q) => q.method() === 'POST' ? r.fulfill({ status: 413, headers: { 'access-control-allow-origin': '*' }, json: { statusCode: '413', message: 'too large' } }) : r.fallback());
  await page.evaluate(async () => { const { openStore } = await import('./js/store.js'), s = await openStore(() => {}); await s.savePhoto('stuck', new Blob([new Uint8Array(9)], { type: 'image/png' })); await s.set('items', 'i-other', { name: 'Other', category: 'top', kind: 'tee', color: '#222222', photo: 'stuck' }); }); await page.reload(); await page.waitForSelector('.hero img, .empty');
  const c = await until(page, c => settled(c), 60000); assert.ok(c.items.every(i => !i.check)); await context.close();
});
test('Photos that can’t be downloaded yet are waited for, not marked', async () => {
  const cloud = owned(), a = await member(cloud); await choose(a.page, files(2)); await until(a.page, settled); await a.page.waitForTimeout(2000); await a.context.close();
  for (const id of cloud.live('items').keys()) { const r = cloud.records.get(`items/${id}`); cloud.put('items', id, { ...r.data, todo: ['details', 'cut', 'shot'], by: 'gone', since: Date.now() - 3 * 864e5 }); }
  const o = await open(app, phone); let block = true; await cloud.attach(o.context); await o.context.route(/storage\/v1\/object\/photos\//, (r, q) => block && q.method() === 'GET' ? r.abort() : r.fallback()); const { page } = o;
  await page.click('[data-tab-to=settings]'); await page.click('.settings [data-do=sign-in]'); await page.fill('#s-email', 'sam@example.com'); await page.fill('#s-pass', 'long enough 1'); await page.click('[data-do=sign-go]'); await page.waitForFunction(() => !document.querySelector('#sheet').innerHTML); await page.click('[data-tab-to=closet]'); await page.waitForSelector('#batch:has-text("Waiting for a connection")', { timeout: 30000 });
  for (let i = 0; i < 8; i++) { await page.evaluate(() => dispatchEvent(new Event('online'))); await page.waitForTimeout(700); } assert.ok((await closet(page)).items.every(i => !i.check && i.todo.length === 3));
  block = false; await page.evaluate(() => dispatchEvent(new Event('online'))); const c = await until(page, settled, 90000); assert.ok(c.items.length === 2 && c.items.every(i => !i.check)); await o.context.close();
});
test('New Studio Shot doesn’t turn an unknown type into a top', async () => {
  const { page, context } = await begin({}, { tag: { ...TAG, category: 'hat' } }); await choose(page, files(2)); await until(page, settled); await page.click('[data-tab-to=closet]'); await page.locator('.grid .piece').first().click(); await page.click('dialog [data-do=restudio]'); await page.waitForSelector('dialog #shot', { timeout: 60000 });
  await page.click('dialog [data-do=save]'); await page.waitForSelector('#toast:has-text("Pick a category first")'); await page.click('dialog [data-seg=category][data-value=shoes]'); await page.click('dialog [data-do=save]'); await page.waitForFunction(() => !document.querySelector('#sheet').innerHTML); const c = await closet(page); assert.deepEqual(c.items.map(i => i.category === 'shoes' && !i.check).sort(), [false, true]); await context.close();
});
test('A set-aside file chosen again is tried again', async () => {
  const { page, context } = await begin(); await page.evaluate(() => { const d = HTMLImageElement.prototype.decode; window.refuse = true; HTMLImageElement.prototype.decode = function () { return window.refuse && this.src.startsWith('blob:') ? Promise.reject(new DOMException('no', 'EncodingError')) : d.call(this); }; }); await choose(page, files(2)); await page.waitForSelector('.note:has-text("2 photos need")', { timeout: 20000 }); await page.evaluate(() => { window.refuse = false; });
  await choose(page, files(2)); const c = await until(page, c => settled(c) && c.items.length === 2); assert.ok(!c.stash.length); await page.waitForFunction(() => !document.querySelector('.note [data-do=check]')); await context.close();
});
for (const name of ['closed, app', 'closed sideways, app', 'open sideways, app', 'ordinary iPhone', 'small iPhone']) test(`The progress note and the check list fit: ${name}`, async () => {
  const pose = POSES[name], o = await open(app, pose, { connected: true }), { page } = o, { state } = await server(page, { tag: 'offline', studio: 'offline' }); await choose(page, files(2)); await page.waitForSelector('#batch:has-text("Waiting")', { timeout: 30000 });
  const inside = async (q, where) => { for (const b of await page.$$eval(q, e => e.map(x => { const r = x.getBoundingClientRect(); return [x.textContent.trim().slice(0, 30), r.left, r.right, r.top, r.bottom]; }))) { assert.ok(b[1] >= -1 && b[2] <= pose.w + 1, `${where}: ${b}`); if (pose.strip) assert.ok(b[2] <= pose.w - 83 || b[3] >= pose.strip, `${where}, under the clock: ${b}`); } };
  await inside('#batch, #batch *', 'note'); state.answers = { tag: { ...TAG, category: 'hat' }, studio: { status: 502, body: { code: 'no_image' } } }; await page.evaluate(() => dispatchEvent(new Event('online'))); await until(page, settled); await page.waitForSelector('.note [data-do=check]'); await inside('.note, .note button', 'after'); await page.click('.note [data-do=check]'); await page.waitForTimeout(200);
  await inside('.check, .check button, .check figure', 'check'); await o.context.close();
});

/* The studio shot doesn't wait for the cutout */
// Holds back the cutout's model, so the cutout comes last. `free()` lets it go on.
const slowCut = async page => { let free; const gate = new Promise(r => { free = r; }); await page.route('**/model/**', async r => { await gate; await r.fallback(); }); return () => free(); };
// Shots with nothing behind the garment, as Gemini usually sends them. Any other needs the model too.
const clear = async colors => { const { page, context } = await open(app, phone), l = await page.evaluate(async colors => { const { draw } = await import('./js/art.js'); return Promise.all(colors.map(async c => { const img = Object.assign(new Image(), { src: draw('jeans', c) }); await img.decode(); const k = Object.assign(document.createElement('canvas'), { width: 240, height: 320 }); k.getContext('2d').drawImage(img, 40, 20, 160, 280); return k.toDataURL('image/png').split(',')[1]; })); }, colors); await context.close(); return l.map(b => Buffer.from(b, 'base64')); };
test('The studio shot starts with the details, and a cutout that comes later never replaces it', async () => {
  const [shot] = await clear([TAG.color]), { page, context, asked } = await begin({}, { studio: () => shot }), free = await slowCut(page); await choose(page, files(2)); let c = await until(page, c => c.items.length === 2 && c.items.every(i => i.photo && i.todo?.join() === 'tone'));
  const shots = c.items.map(i => i.photo).sort(); assert.equal(asked.studio, 2); assert.ok(c.items.every(i => !i.tone && !i.check)); whole(c); free();
  c = await until(page, settled); assert.deepEqual(c.items.map(i => i.photo).sort(), shots, 'the shot stays'); assert.ok(c.items.every(i => i.tone && !i.check), 'and is compared with the photo'); assert.deepEqual(asked, { tag: 2, studio: 2 }); c = await until(page, c => c.photos.length === 4); whole(c); await context.close();
});
test('A shot in another color is listed when the cutout comes last, also after closing in between', async () => {
  const [red] = await clear(['#c01818']), { page, context, asked } = await begin({}, { studio: () => red }), free = await slowCut(page); await choose(page, [file(1), file(4)]);
  let c = await until(page, c => c.items.length === 2 && c.items.every(i => i.photo && i.todo?.join() === 'tone')); assert.ok(c.items.every(i => !i.check), 'nothing is said before both are known'); const shots = c.items.map(i => i.photo).sort();
  for (let i = 0; i < 2; i++) { await page.reload(); await page.waitForSelector('.hero img'); await page.waitForTimeout(400); } c = await closet(page); assert.ok(c.items.every(i => i.todo?.join() === 'tone')); free(); await page.reload();
  c = await until(page, settled); assert.ok(c.items.every(i => i.check?.join() === 'color' && i.tone)); assert.deepEqual(c.items.map(i => i.photo).sort(), shots); assert.equal(asked.studio, 2, 'paid once'); await page.waitForSelector('.hero img'); whole(await until(page, c => c.photos.length === 4));
  await page.click('[data-tab-to=closet]'); await page.click('.note [data-do=check]'); await page.click('.check [data-do=check-cutout]'); c = await until(page, c => settled(c) && c.items.filter(i => i.check).length === 1); assert.equal(c.items.filter(i => shots.includes(i.photo)).length, 1, 'a cutout that was asked for does replace it'); await context.close();
});
test('No garment in the photo and a shot in the right color: nothing to check', async () => {
  const blank = await (async () => { const { page, context } = await open(app, phone), b = await page.evaluate(() => { const c = Object.assign(document.createElement('canvas'), { width: 240, height: 320 }), x = c.getContext('2d'); x.fillStyle = '#fff'; x.fillRect(0, 0, 240, 320); return c.toDataURL('image/png').split(',')[1]; }); await context.close(); return Buffer.from(b, 'base64'); })();
  const [shot] = await clear([TAG.color]), { page, context } = await begin({}, { studio: () => shot }), free = await slowCut(page); await choose(page, [file(0, blank), file(1)]); await until(page, c => c.items.length === 2 && c.items.every(i => i.photo && i.todo?.join() === 'tone')); free();
  const c = await until(page, settled); assert.ok(c.items.every(i => i.photo && !i.check), JSON.stringify(c.items.map(i => i.check))); await context.close();
});
