// Outfits without shoes, closet filters, and adding clothes from a store. The server function is a stand-in.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { start, open, POSES } from './helpers.mjs';

let app, jeans, sweater;
const phone = POSES['closed, app'];
before(async () => {
  app = await start();
  const { page, context } = await open(app, phone);
  const picture = (kind, color) => page.evaluate(async ([kind, color]) => { // a drawn garment on white stands in for a store's photo
    const { draw } = await import('./js/art.js'), img = Object.assign(new Image(), { src: draw(kind, color) }); await img.decode();
    const c = Object.assign(document.createElement('canvas'), { width: 600, height: 800 }), x = c.getContext('2d'); x.fillStyle = '#fff'; x.fillRect(0, 0, 600, 800); x.drawImage(img, 130, 60, 340, 616);
    return c.toDataURL('image/png').split(',')[1];
  }, [kind, color]).then(b => Buffer.from(b, 'base64'));
  jeans = await picture('jeans', '#2f4368'); sweater = await picture('knit', '#8c1f2f');
  await context.close();
});
after(() => app.stop());

const DETAILS = { name: 'Slim Indigo Jeans', brand: 'Example Denim', category: 'bottom', kind: 'jeans', color: '#30456b', pattern: '', warmth: 3, formality: 2 };
const shot = n => `https://img.shop.example/${n}.png`;
// Answers like the server function does, and keeps a list of what was asked.
async function shop(page, answers = {}) {
  const asked = [], cors = { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*' };
  await page.route('https://img.shop.example/**', r => r.fulfill({ body: jeans, contentType: 'image/png' }));
  await page.route('**/functions/v1/**', async r => {
    if (r.request().method() === 'OPTIONS') return r.fulfill({ status: 204, headers: cors });
    const body = r.request().postDataJSON(), given = { photo: jeans, tag: DETAILS, ...answers }[body.action]; asked.push(body);
    const a = typeof given === 'function' ? given(body) : given;
    if (Buffer.isBuffer(a)) return r.fulfill({ body: a, contentType: 'image/png', headers: cors });
    return r.fulfill({ status: a?.status || (a ? 200 : 500), json: a?.body || a || { code: 'server', message: 'No stand-in for this.' }, headers: cors });
  });
  return asked;
}
const boxes = (page, selector) => page.$$eval(selector, els => els.filter(e => e.checkVisibility() && !e.closest('[hidden]')).map(e => { const r = e.getBoundingClientRect(); return { name: (e.getAttribute('aria-label') || e.textContent).trim().slice(0, 40), x: r.left, y: r.top, r: r.right, b: r.bottom, w: r.width, h: r.height }; }));
const hits = (a, b) => a.x < b.r - 1 && a.r > b.x + 1 && a.y < b.b - 1 && a.b > b.y + 1;
const shut = async (page, button = 'dialog [data-do=close]') => { await page.click(button); await page.waitForFunction(() => !document.querySelector('#sheet').innerHTML); }; // the page is redrawn just after a sheet closes
const worn = page => page.$$eval('.hero .cloth', e => e.map(x => x.dataset.item));
const saved = page => page.evaluate(async () => { const { openStore } = await import('./js/store.js'); const out = {}; const s = await openStore((n, m) => { out[n] = [...m]; }); return Promise.all(out.items.filter(([, i]) => !i.hidden).map(async ([id, i]) => ({ id, ...i, bytes: i.photo ? (await s.photoBlob(i.photo))?.size : 0 }))); });
const find = async (page, text) => { await page.click('#add'); await page.click('[data-do=find]'); await page.fill('#find', text); await page.click('[data-do=find-go]'); };
const cutout = page => page.waitForSelector('#cut', { timeout: 60000 });

// Safari draws a focus ring on the first button of a sheet when it opens, which put a square around Done.
test('Opening a sheet puts no focus ring on its buttons, and the ring for a keyboard is round', async () => {
  const { page, context, errors } = await open(app, phone);
  const at = () => page.evaluate(() => document.activeElement.id || document.activeElement.textContent.trim());
  const sheets = [['today', '.deg'], ['today', '#add'], ['closet', '.piece'], ['closet', '[data-list=colors]'], ['trips', '[data-do=new-trip]']];
  for (const [tab, button] of sheets) {
    await page.click(`[data-tab-to=${tab}]`); await page.click(button);
    assert.equal(await at(), 'sheet-title', `${button}: the title has the focus, not a button`);
    assert.equal(await page.$eval('#sheet-title', e => getComputedStyle(e).outlineStyle), 'none');
    await page.keyboard.press('Tab');
    const ring = await page.evaluate(() => { const c = getComputedStyle(document.activeElement); return { line: c.outlineStyle, round: parseFloat(c.borderTopLeftRadius), tag: document.activeElement.tagName }; });
    assert.ok(ring.tag !== 'BODY' && ring.line === 'solid' && ring.round > 0, `${button}: a keyboard still shows where it is, ${JSON.stringify(ring)}`);
    await shut(page);
  }
  assert.deepEqual(errors, []); await context.close();
});

/* Shoes are optional */
test('Leaving shoes out changes the outfits and is remembered', async () => {
  const { page, context, errors } = await open(app, phone);
  assert.ok(await page.locator('.hero .shoes').count());
  await page.click('.deg'); await page.click('dialog [data-seg=shoes][data-value=off]'); await shut(page);
  assert.equal(await page.locator('.hero .shoes').count(), 0); assert.ok(await page.locator('.hero .top').count() && await page.locator('.hero .bottom').count());
  for (let i = 0; i < 3; i++) { await page.click('[data-do=shuffle]'); assert.equal(await page.locator('.hero .shoes').count(), 0); }
  await page.click('[data-do=wear]'); const kept = await worn(page); await page.waitForTimeout(300);
  await page.reload(); await page.waitForSelector('.hero img'); await page.waitForTimeout(400);
  assert.deepEqual(await worn(page), kept, 'the logged outfit comes back'); assert.match(await page.textContent('[data-do=wear]'), /Wearing This/);
  assert.deepEqual(errors, []); await context.close();
});
test('Shoes can be dropped from the outfit on screen, with undo', async () => {
  const { page, context } = await open(app, phone);
  await page.locator('.hero .shoes').click(); await shut(page, 'dialog [data-do=no-shoes]'); assert.equal(await page.locator('.hero .shoes').count(), 0);
  await page.click('#toast button'); assert.equal(await page.locator('.hero .shoes').count(), 1);
  await context.close();
});
test('A closet with no clean shoes still gets outfits, and a trip', async () => {
  const { page, context } = await open(app, phone);
  await page.click('[data-tab-to=closet]');
  for (const name of ['White Leather Sneakers', 'Brown Loafers', 'Black Leather Boots']) { await page.click(`.piece:has-text("${name}")`); await page.click('dialog [data-do=laundry]'); await shut(page); }
  await page.click('[data-tab-to=today]'); assert.equal(await page.locator('.hero .shoes').count(), 0); assert.equal(await page.locator('.hero .top').count(), 1);
  await page.click('[data-tab-to=trips]'); await page.click('[data-do=new-trip]'); await page.fill('#t-place', 'Seattle'); await page.click('[data-do=pack]'); await page.waitForSelector('.bag');
  for (const name of ['Sneakers', 'Loafers', 'Boots']) assert.equal(await page.locator(`.bag [aria-label*="${name}"]`).count(), 0, 'shoes in the wash aren’t packed for tomorrow'); assert.ok(await page.locator('.days figure').count() >= 3);
  await context.close();
});

/* Filters */
async function tag(page, name, brand) { await page.click(`.piece:has-text("${name}")`); await page.click('dialog [data-do=edit]'); await page.fill('#f-brand', brand); await page.click('dialog [data-do=save]'); await page.waitForFunction(() => !document.querySelector('#sheet').innerHTML); }
const names = page => page.$$eval('.piece > span', e => e.map(x => x.textContent));
test('The closet narrows by color, by brand, and by both with a category', async () => {
  const { page, context, errors } = await open(app, phone);
  await page.click('[data-tab-to=closet]'); await page.click('[data-list=brands]'); assert.match(await page.textContent('dialog'), /None of your pieces has a brand/); await shut(page, 'dialog .main');
  await tag(page, 'Navy Blazer', 'J.Crew'); await tag(page, 'Navy Shorts', 'J. Crew'); await tag(page, 'Dark Jeans', 'Levi’s');
  await page.click('[data-list=colors]'); await page.click('[data-narrow=navy]'); const navy = await names(page);
  assert.ok(navy.includes('Navy Blazer') && navy.includes('Navy Shorts') && !navy.includes('White T-Shirt')); assert.match(await page.textContent('dialog .main'), new RegExp(`Show ${navy.length} Piece`));
  await shut(page, 'dialog .main'); await page.click('[data-list=brands]'); await page.click('dialog [data-narrow=jcrew]'); await shut(page, 'dialog .main');
  assert.deepEqual((await names(page)).sort(), ['Navy Blazer', 'Navy Shorts'], 'two spellings are one brand'); assert.match(await page.textContent('.head'), /2 of 20/);
  await page.click('[data-seg=filter][data-value=layer]'); assert.deepEqual(await names(page), ['Navy Blazer']);
  await page.click('[data-seg=filter][data-value=shoes]'); assert.match(await page.textContent('.page'), /Nothing matches/);
  await page.click('.empty [data-do=clear-filters]'); assert.equal((await names(page)).length, 3); await page.click('[data-seg=filter][data-value=all]'); assert.equal((await names(page)).length, 20);
  assert.deepEqual(errors, []); await context.close();
});

/* From a store */
test('Looking up a style number brings the store’s photo, and nothing is redrawn', async () => {
  const { page, context, errors } = await open(app, phone, { connected: true });
  const asked = await shop(page, { lookup: { ...DETAILS, url: 'https://shop.example/p/1', images: [shot(1), shot(2)] } });
  await find(page, 'Example 511'); await cutout(page);
  assert.equal(await page.inputValue('#f-name'), `${DETAILS.brand} ${DETAILS.name}`); assert.equal(await page.inputValue('#f-brand'), DETAILS.brand); assert.equal(await page.locator('.shots button').count(), 2);
  await page.click('[data-shot="1"]'); await cutout(page); assert.deepEqual(asked.filter(a => a.action === 'photo').map(a => a.url), [shot(1), shot(2)]);
  await page.click('dialog [data-do=save]'); await page.waitForFunction(() => !document.querySelector('#sheet').innerHTML);
  const [it] = await saved(page); assert.equal(it.category, 'bottom'); assert.ok(it.bytes > 2000, 'a real picture is saved'); assert.ok(!asked.some(a => a.action === 'studio'), 'no studio shot was made');
  assert.deepEqual(errors, []); await context.close();
});
test('With no store photo it says so, and offers a photo instead', async () => {
  const { page, context } = await open(app, phone, { connected: true });
  await shop(page, { lookup: { ...DETAILS, url: '', images: [] } });
  await find(page, 'Example 511'); await page.waitForSelector('dialog [data-do=use-photo]');
  assert.match(await page.textContent('dialog'), /No store photo turned up/); assert.equal(await page.inputValue('#f-name'), `${DETAILS.brand} ${DETAILS.name}`);
  await page.fill('#f-name', 'My Jeans'); await page.setInputFiles('#files', []); const [chooser] = await Promise.all([page.waitForEvent('filechooser'), page.click('dialog [data-do=use-photo]')]);
  await chooser.setFiles({ name: 'a.png', mimeType: 'image/png', buffer: jeans }); await page.waitForSelector('dialog #ghost, dialog #cut, dialog #shot', { timeout: 60000 }); assert.equal(await page.inputValue('#f-name'), 'My Jeans', 'typed details stay');
  await context.close();
});
test('A listing page is ticked, then added one after another, past a picture that fails', async () => {
  const { page, context, errors } = await open(app, phone, { connected: true });
  const products = ['One', 'Two', 'Three', 'Four'].map((n, i) => ({ name: `Jeans ${n}`, brand: 'Example', url: `https://shop.example/p/${i}`, images: [shot('l' + i)], details: null, guess: { category: 'bottom', kind: 'jeans' } }));
  await shop(page, { page: { kind: 'list', products }, photo: b => b.url === shot('l2') ? { status: 502, body: { code: 'image', message: 'x' } } : jeans });
  await find(page, 'https://shop.example/jeans'); await page.waitForSelector('.picks'); assert.ok(await page.isDisabled('[data-do=add-picks]'));
  for (const i of [3, 0, 2, 1]) await page.click(`[data-pick-product="${i}"]`); await page.click('[data-pick-product="1"]');
  assert.equal(await page.textContent('[data-do=add-picks]'), 'Add 3 Pieces'); await page.click('[data-do=add-picks]');
  await cutout(page); assert.equal(await page.inputValue('#f-name'), 'Example Indigo Jeans One'); await page.click('dialog [data-do=save]');
  await page.waitForFunction(() => document.querySelector('#f-name')?.value === 'Example Indigo Jeans Four', null, { timeout: 60000 }); await cutout(page); await page.click('dialog [data-do=save]'); await page.waitForFunction(() => !document.querySelector('#sheet').innerHTML);
  assert.deepEqual((await saved(page)).map(i => i.name).sort(), ['Jeans Four', 'Jeans One']); assert.deepEqual(errors, []); await context.close();
});
test('A store that says no is reported, and typed details survive going back', async () => {
  const { page, context } = await open(app, phone, { connected: true });
  await shop(page, { page: { status: 422, body: { code: 'blocked', message: 'This store doesn’t let other apps read its pages.' } } });
  await page.click('#add'); await page.click('[data-do=manual]'); await page.fill('#f-name', 'Half typed'); await page.click('dialog [data-do=find]');
  await page.fill('#find', 'https://shop.example/p/1'); await page.press('#find', 'Enter'); await page.waitForSelector('#find-note:not([hidden])'); assert.match(await page.textContent('#find-note'), /doesn’t let/); assert.ok(await page.isEnabled('[data-do=find-go]'));
  await page.click('[data-do=find-back]'); assert.equal(await page.inputValue('#f-name'), 'Half typed');
  await context.close();
});
test('A drawn piece already in the closet can get its store photo and keeps its details', async () => {
  const { page, context } = await open(app, phone, { connected: true });
  await shop(page, { page: { kind: 'product', products: [{ name: 'Store Name', brand: 'Store', url: 'https://shop.example/p/1', images: [shot(1)], details: DETAILS }] } });
  await page.click('#add'); await page.click('[data-do=manual]'); await page.fill('#f-name', 'My Jeans'); await page.click('dialog [data-seg=category][data-value=bottom]'); await page.click('dialog [data-do=save]'); await page.waitForFunction(() => !document.querySelector('#sheet').innerHTML);
  await page.click('[data-tab-to=closet]'); await page.click('.piece:has-text("My Jeans")'); await page.click('dialog [data-do=find]'); await page.fill('#find', 'https://shop.example/p/1'); await page.click('[data-do=find-go]'); await cutout(page);
  await page.click('dialog [data-do=save]'); await page.waitForFunction(() => !document.querySelector('#sheet').innerHTML); const list = await saved(page);
  assert.equal(list.length, 1); assert.equal(list[0].name, 'My Jeans'); assert.ok(list[0].bytes > 2000); await context.close();
});
test('One unreadable photo in a batch does not drop the ones after it', async () => {
  const { page, context } = await open(app, phone);
  const good = (name, buffer) => ({ name, mimeType: 'image/png', buffer });
  await page.setInputFiles('#files', [good('a.png', jeans), good('b.png', Buffer.from('not a picture')), good('c.png', sweater)]);
  await page.waitForFunction(() => document.querySelectorAll('.piece:not(.raw) img[src^="blob:"]').length === 2, null, { timeout: 60000 });
  await page.waitForSelector('.note [data-do=check]'); await page.click('.note [data-do=check]'); assert.match(await page.textContent('#sheet'), /b\.png/);
  assert.equal((await saved(page)).length, 2); await context.close();
});

/* Nothing is lost or doubled. Each of these happened once. */
const sheetGone = page => page.waitForFunction(() => !document.querySelector('#sheet').innerHTML);
const file = (buffer, name = 'a.png') => ({ name, mimeType: 'image/png', buffer });
async function addPhoto(page, buffer, name) { await page.setInputFiles('#files', [file(buffer)]); await cutout(page); await page.fill('#f-name', name); await page.click('dialog [data-do=save]'); await sheetGone(page); }
const edit = async (page, name) => { await page.click('[data-tab-to=closet]'); await page.click(`.piece:has-text("${name}")`); await page.click('dialog [data-do=edit]'); };
test('A form left open does not undo a new photo, or bring back a removed piece', async () => {
  const { page, context } = await open(app, phone); await addPhoto(page, jeans, 'My Jeans');
  const other = await context.newPage(); await other.goto(app.url); await other.waitForSelector('.hero img'); await edit(other, 'My Jeans');
  await page.evaluate(async bytes => { const { openStore } = await import('./js/store.js'); let items; const s = await openStore((n, m) => { if (n === 'items') items = m; }), [id, it] = [...items][0], photo = await s.savePhoto(new Blob([new Uint8Array(bytes)], { type: 'image/png' })); await s.set('items', id, { ...it, photo }); await s.dropPhoto(it.photo); }, [...sweater]);
  await other.waitForTimeout(300); await other.fill('#f-name', 'Renamed Jeans'); await other.click('dialog [data-do=save]'); await sheetGone(other);
  let [it] = await saved(page); assert.equal(it.name, 'Renamed Jeans'); assert.equal(it.bytes, sweater.length, 'the newer photo is kept');
  await edit(other, 'Renamed Jeans'); await page.evaluate(async id => { const { openStore } = await import('./js/store.js'); await (await openStore(() => {})).remove('items', id); }, it.id);
  await other.waitForTimeout(300); await other.click('dialog [data-do=save]'); assert.match(await other.textContent('#toast'), /removed somewhere else/); assert.equal((await saved(page)).length, 0);
  await context.close();
});
test('Tapping Save twice, or Cancel while saving, never doubles or skips a piece', async () => {
  const { page, context, errors } = await open(app, phone, { connected: true });
  await page.addInitScript(() => { const real = HTMLCanvasElement.prototype.toBlob; HTMLCanvasElement.prototype.toBlob = function (f, ...a) { real.call(this, b => setTimeout(() => f(b), 500), ...a); }; }); await page.reload(); await page.waitForSelector('.hero img');
  let answer; const products = ['One', 'Two'].map((n, i) => ({ name: `Jeans ${n}`, brand: 'Example', url: 'https://shop.example/' + i, images: [shot(i)], details: null, guess: { category: 'bottom', kind: 'jeans' } }));
  await shop(page, { page: { kind: 'list', products } }); await page.route('**/functions/v1/**', async r => { if (r.request().method() === 'POST' && r.request().postDataJSON().action === 'tag') await new Promise(ok => { answer = ok; }); await r.fallback(); });
  await find(page, 'https://shop.example/all'); await page.waitForSelector('.picks'); await page.click('[data-pick-product="0"]'); await page.click('[data-pick-product="1"]'); await page.click('[data-do=add-picks]'); await cutout(page);
  for (let i = 0; !answer && i < 100; i++) await page.waitForTimeout(50); await page.click('dialog [data-do=save]'); answer(); await page.waitForTimeout(120); assert.ok(await page.isDisabled('dialog [data-do=save]'), 'redrawing the form must not wake the button'); await page.evaluate(() => document.querySelector('dialog [data-do=save]').click());
  await page.waitForFunction(() => document.querySelector('#f-name')?.value === 'Example Indigo Jeans Two', null, { timeout: 60000 }); await cutout(page); answer?.(); await page.waitForTimeout(100);
  await page.click('dialog [data-do=save]'); await page.click('dialog [data-do=close]'); await page.waitForSelector('#toast.on:has-text("Added Example Indigo Jeans Two")', { timeout: 10000 }); await page.waitForTimeout(300);
  assert.deepEqual((await saved(page)).map(i => i.name).sort(), ['Jeans One', 'Jeans Two']); assert.deepEqual(errors, []); await context.close();
});
test('Photos of a removed piece wait for Undo, not only for the clock', async () => {
  const { page, context } = await open(app, phone);
  const due = await page.evaluate(async bytes => {
    const { openStore } = await import('./js/store.js'), s = await openStore(() => {}), photo = await s.savePhoto(new Blob([new Uint8Array(bytes)])), real = Date.now; await s.set('items', 'x', { name: 'X', photo }); s.hold([photo]); await s.remove('items', 'x');
    await s.cloud.settle((await s.cloud.pending()).map(({ key, n }) => ({ key, n }))); Date.now = () => real() + 60000; const held = (await s.cloud.drops()).due.length; s.release([photo]); return [held, (await s.cloud.drops()).due.length];
  }, [...jeans]); assert.deepEqual(due, [0, 1]);
  await addPhoto(page, jeans, 'My Jeans'); await page.click('[data-tab-to=closet]'); await page.click('.piece:has-text("My Jeans")'); await page.click('dialog [data-do=delete]'); await page.click('#toast button'); await page.waitForTimeout(7500);
  assert.equal((await saved(page))[0].bytes > 2000, true, 'undo brings the photo back for good'); await context.close();
});
test('A listing piece gets its category from its name, and says when details could not be read', async () => {
  const { page, context } = await open(app, phone, { connected: true }); const base = { brand: 'Example', url: 'https://shop.example/1', images: [shot(1)], details: null };
  await shop(page, { tag: { status: 429, body: { code: 'cap', message: 'x' } }, page: { kind: 'list', products: [{ ...base, name: 'Slim Jeans', guess: { category: 'bottom', kind: 'jeans' } }, { ...base, url: 'https://shop.example/2', name: 'Mystery', guess: {} }] } });
  await find(page, 'https://shop.example/all'); await page.waitForSelector('.picks'); await page.click('[data-pick-product="0"]'); await page.click('[data-pick-product="1"]'); await page.click('[data-do=add-picks]'); await page.waitForSelector('dialog:has-text("couldn’t be read")', { timeout: 60000 });
  assert.equal(await page.getAttribute('dialog [data-seg=category][data-value=bottom]', 'aria-pressed'), 'true'); await page.click('dialog [data-do=save]'); await page.waitForSelector('dialog:has-text("check the category")', { timeout: 60000 }); await context.close();
});
test('Restoring a backup that lacks a photo keeps the one on the phone, and a crafted one runs nothing', async () => {
  const { page, context, errors } = await open(app, phone); await addPhoto(page, jeans, 'My Jeans'); const [it] = await saved(page), { id, bytes, ...item } = it, bad = '"><img src=x onerror="window.ran=1">';
  const load = async data => { await page.click('[data-tab-to=settings]'); await page.evaluate(() => { document.querySelector('#toast').textContent = ''; }); await page.setInputFiles('#backup-file', { name: 'b.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify({ app: 'valet', version: 1, wears: [], trips: [], photos: {}, settings: {}, ...data })) }); await page.waitForFunction(() => /^Backup restored/.test(document.querySelector('#toast').textContent)); await page.waitForTimeout(100); };
  await load({ items: [[id, item]] }); assert.equal((await saved(page))[0].bytes, bytes); 
  await load({ items: [['evil', { name: bad, brand: bad, category: 'top', kind: bad, color: bad, pattern: bad, warmth: bad, formality: bad, added: 7 }], ['evil2', { name: 'Two', category: bad, kind: 'tee', color: '#fff' }]], trips: [['t', { place: bad, start: '2026-12-30', days: bad, temp: bad, looks: [{ date: '2026-12-30', plan: 'work', ids: ['evil'] }], ids: ['evil'] }]], settings: { temp: bad, layer: bad, plan: bad } });
  await page.reload(); await page.waitForSelector('.hero img, .empty'); await page.click('.deg'); await shut(page); await page.click('[data-tab-to=closet]'); await page.locator('.piece').first().click(); await page.click('dialog [data-do=edit]'); await shut(page); for (const n of await page.locator('.piece').all()) { await n.click(); await shut(page); }
  await page.click('[data-list=brands]'); await shut(page); await page.click('[data-tab-to=trips]'); await page.click('.trip'); await page.waitForTimeout(300);
  assert.equal(await page.evaluate(() => window.ran), undefined); assert.deepEqual(errors, []); await context.close();
});
test('Names and picture addresses from a store are never run as code', async () => {
  const { page, context } = await open(app, phone, { connected: true }); const bad = '<img src=x onerror="window.ran=1">', images = [`https://img.shop.example/a.png?"onerror="window.ran=1`, shot(2)];
  await shop(page, { page: { kind: 'list', products: [{ name: bad, brand: bad, url: 'https://shop.example/1', images, details: null, guess: {} }] } }); await find(page, 'https://shop.example/all'); await page.waitForSelector('.picks'); await page.evaluate(async () => { const { SAMPLES } = await import('./js/samples.js'); return SAMPLES.length; });
  assert.equal(await page.locator('.picks img').count(), 1); await page.click('[data-pick-product="0"]'); await page.click('[data-do=add-picks]'); await cutout(page); assert.equal(await page.locator('.shots img').count(), 2); assert.equal(await page.evaluate(() => window.ran), undefined); await context.close();
});
test('Switching pictures while one is loading shows the last one chosen', async () => {
  const { page, context } = await open(app, phone, { connected: true }); let slow; const asked = await shop(page, { lookup: { ...DETAILS, images: [shot(1), shot(2)] }, photo: b => b.url === shot(1) ? jeans : sweater });
  await page.route('**/functions/v1/**', async r => { if (r.request().method() === 'POST' && r.request().postDataJSON().url === shot(1)) await new Promise(ok => { slow = ok; }); await r.fallback(); });
  await find(page, 'x'); await page.click('[data-shot="1"]'); await cutout(page); slow(); await page.waitForTimeout(4000);
  const [r, , b] = await page.$eval('#cut', c => [...c.getContext('2d').getImageData(c.width / 2, c.height * 0.6, 1, 1).data]); assert.ok(r > b + 30, `the sweater stays (${r}, ${b})`); assert.ok(asked.length); await context.close();
});
test('Backing out of a photo for one piece does not change what is added next, and a filter never hides it', async () => {
  const { page, context } = await open(app, phone); await page.click('#add'); await page.click('[data-do=manual]'); await page.fill('#f-name', 'Drawn One'); await page.click('dialog [data-do=save]'); await sheetGone(page);
  await edit(page, 'Drawn One'); await Promise.all([page.waitForEvent('filechooser'), page.click('dialog [data-do=use-photo]')]); await shut(page);
  await page.click('[data-list=colors]'); await page.click('[data-narrow=red]'); await shut(page, 'dialog .main'); await addPhoto(page, jeans, 'Second'); const list = await saved(page); assert.equal(list.length, 2); assert.equal(list.find(i => i.name === 'Drawn One').bytes, 0);
  assert.ok((await names(page)).includes('Second')); 
  await page.click('#add'); await page.click('[data-do=manual]'); await Promise.all([page.waitForEvent('filechooser'), page.click('dialog [data-do=use-photo]')]); // chooser closed without a photo, form still open
  await page.fill('#f-name', 'Third'); await page.click('dialog [data-do=save]'); await sheetGone(page); await addPhoto(page, jeans, 'Fourth'); assert.equal((await saved(page)).length, 4); await context.close();
});
test('Long brands, names and emails stay readable and tappable', async () => {
  for (const name of ['small iPhone', 'closed, app', 'closed sideways, Safari']) {
    const { page, context } = await open(app, POSES[name]); await page.click('[data-tab-to=closet]'); await tag(page, 'Navy Blazer', 'Maison Extraordinairement Longue de Paris');
    await page.click('[data-list=brands]'); await page.locator('dialog [data-narrow]').first().click(); await shut(page, 'dialog .main'); await page.click('[data-list=colors]'); await page.click('[data-narrow=navy]'); await shut(page, 'dialog .main');
    const [brand, color] = await boxes(page, '.pill'); assert.ok(brand.w >= 44 && color.w >= 44, `${name}: ${brand.w | 0} and ${color.w | 0}`); assert.equal(await page.$eval('.pill[data-list=colors] span', e => e.scrollWidth <= e.clientWidth + 1), true, `${name}: Navy is cut off`);
    await context.close();
  }
});

/* Every new sheet, in every pose */
for (const [name, pose] of Object.entries(POSES)) test(`New sheets fit: ${name}`, async () => {
  const { page, context, errors } = await open(app, pose, { connected: true });
  const many = Array.from({ length: 12 }, (_, i) => ({ name: 'Relaxed Selvedge Denim Trucker Jacket in Rinse ' + i, brand: 'Example', url: 'https://shop.example/' + i, images: [shot(i)], details: null }));
  await shop(page, { page: { kind: 'list', products: many }, lookup: { status: 422, body: { code: 'blocked', message: 'This store doesn’t let other apps read its pages. Save the picture to your phone and add it as a photo.' } } });
  const strip = pose.strip && { x: pose.w - 84, y: 0, r: pose.w, b: pose.strip };
  const fits = async (where, main) => {
    await page.waitForTimeout(60);
    for (const b of await boxes(page, 'dialog, dialog button, dialog input, .page .head > *, .page .row button')) { assert.ok(b.x >= -1 && b.r <= pose.w + 1 || /^Photo/.test(b.name), `${name}, ${where}: "${b.name}" runs off the side`); if (strip) assert.ok(!hits(b, strip), `${name}, ${where}: "${b.name}" is under the clock and camera`); }
    const [title] = await boxes(page, '#sheet-title'); if (title) for (const b of await boxes(page, '.bar button')) assert.ok(!hits(title, b), `${name}, ${where}: the title touches "${b.name}"`);
    const spills = await page.$$eval('dialog button:not(.seg button), .pill', els => els.filter(e => e.checkVisibility() && e.textContent.trim() && !e.closest('.picks')).flatMap(e => { const r = document.createRange(); r.selectNodeContents(e); const t = r.getBoundingClientRect(), b = e.getBoundingClientRect(); return t.width > b.width + 1 || [...e.querySelectorAll('span')].some(s => s.scrollWidth > s.clientWidth + 1 && getComputedStyle(s).display === 'block') ? [e.textContent.trim()] : []; }));
    assert.deepEqual(spills, [], `${name}, ${where}: labels wider than their buttons`);
    for (const b of await boxes(page, 'dialog button:not(.seg button), .pill')) assert.ok(b.h >= 43.5 && b.w >= 43.5, `${name}, ${where}: "${b.name}" is ${b.w | 0}x${b.h | 0}, too small to tap`);
    if (main) { const [b] = await boxes(page, main); assert.ok(b.y >= 0 && b.b <= pose.h - (pose.bottom || 0) + 1, `${name}, ${where}: "${b.name}" needs scrolling to reach`); assert.ok(await page.isDisabled(main) || await page.evaluate(([x, y, m]) => document.elementFromPoint(x, y)?.closest(m), [(b.x + b.r) / 2, (b.y + b.b) / 2, main]), `${name}, ${where}: something covers "${b.name}"`); }
  };
  const seen = async (sel, where) => { const [b] = await boxes(page, sel), [m] = await boxes(page, 'dialog .main.wide'); assert.ok(b.y >= 0 && b.b <= m.y + 1, `${name}, ${where}: the message is hidden`); };
  await page.click('.deg'); await fits('Weather'); await page.click('dialog [data-seg=shoes][data-value=off]'); await shut(page);
  const [deg] = await boxes(page, '.deg'), dock = await boxes(page, '.dock > *'); for (const c of await boxes(page, '.hero .cloth')) { assert.ok(!hits(c, deg), `${name}: ${c.name} covers the temperature`); for (const d of dock) assert.ok(!hits(c, d), `${name}: the tabs cover ${c.name}`); }
  await page.click('[data-tab-to=closet]'); await page.click('[data-list=colors]'); await fits('Color', 'dialog .main'); await page.click('[data-narrow=navy]'); await page.click('[data-narrow=brown]'); await shut(page, 'dialog .main'); await fits('Closet, two colors');
  await page.click('[data-list=brands]'); await fits('Brand', 'dialog .main'); await shut(page, 'dialog .main'); await page.click('.narrow [data-do=clear-filters]');
  await find(page, 'Example 511'); await page.waitForSelector('#find-note:not([hidden])'); await fits('Find in a Store', '[data-do=find-go]'); await seen('#find-note', 'Find in a Store');
  await page.fill('#find', 'https://shop.example/all'); await page.click('[data-do=find-go]'); await page.waitForSelector('.picks'); await fits('listing', '[data-do=add-picks]'); await page.click('[data-pick-product="0"]'); await fits('listing, one ticked', '[data-do=add-picks]'); await shut(page);
  await page.click('[data-tab-to=settings]'); await fits('Settings'); await page.click('.settings [data-do=sign-in]'); await fits('New Account', '[data-do=sign-go]'); await page.click('[data-sign=in]'); await fits('Sign In', '[data-do=sign-go]');
  await page.click('[data-do=sign-go]'); await page.waitForSelector('#sign-note:not([hidden])'); await seen('#sign-note', 'Sign In'); await page.click('[data-sign=reset]'); await fits('New Password', '[data-do=sign-go]');
  assert.deepEqual(errors, []); await context.close();
});
