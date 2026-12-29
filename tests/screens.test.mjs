// Outfits without shoes, closet filters, and adding clothes from a store. The server function is a stand-in.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { start, open, POSES } from './helpers.mjs';

let app, jeans;
const phone = POSES['closed, app'];
before(async () => {
  app = await start();
  const { page, context } = await open(app, phone);
  jeans = Buffer.from(await page.evaluate(async () => { // a drawn garment on white stands in for a store's photo
    const { draw } = await import('./js/art.js'), img = Object.assign(new Image(), { src: draw('jeans', '#2f4368') }); await img.decode();
    const c = Object.assign(document.createElement('canvas'), { width: 600, height: 800 }), x = c.getContext('2d'); x.fillStyle = '#fff'; x.fillRect(0, 0, 600, 800); x.drawImage(img, 130, 60, 340, 616);
    return c.toDataURL('image/png').split(',')[1];
  }), 'base64');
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
  await page.click('[data-tab-to=trips]'); await page.click('[data-do=new-trip]'); assert.equal(await page.textContent('#s-shoes'), '0'); await page.click('[data-do=pack]'); await page.waitForSelector('.bag');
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
  assert.equal(await page.inputValue('#f-name'), DETAILS.name); assert.equal(await page.inputValue('#f-brand'), DETAILS.brand); assert.equal(await page.locator('.shots button').count(), 2);
  await page.click('[data-shot="1"]'); await cutout(page); assert.deepEqual(asked.filter(a => a.action === 'photo').map(a => a.url), [shot(1), shot(2)]);
  await page.click('dialog [data-do=save]'); await page.waitForFunction(() => !document.querySelector('#sheet').innerHTML);
  const [it] = await saved(page); assert.equal(it.category, 'bottom'); assert.ok(it.bytes > 2000, 'a real picture is saved'); assert.ok(!asked.some(a => a.action === 'studio'), 'no studio shot was made');
  assert.deepEqual(errors, []); await context.close();
});
test('With no store photo it says so, and offers a photo instead', async () => {
  const { page, context } = await open(app, phone, { connected: true });
  await shop(page, { lookup: { ...DETAILS, url: '', images: [] } });
  await find(page, 'Example 511'); await page.waitForSelector('dialog [data-do=use-photo]');
  assert.match(await page.textContent('dialog'), /No store photo turned up/); assert.equal(await page.inputValue('#f-name'), DETAILS.name);
  await page.fill('#f-name', 'My Jeans'); await page.setInputFiles('#files', []); const [chooser] = await Promise.all([page.waitForEvent('filechooser'), page.click('dialog [data-do=use-photo]')]);
  await chooser.setFiles({ name: 'a.png', mimeType: 'image/png', buffer: jeans }); await page.waitForSelector('dialog #ghost, dialog #cut, dialog #shot', { timeout: 60000 }); assert.equal(await page.inputValue('#f-name'), 'My Jeans', 'typed details stay');
  await context.close();
});
test('A listing page is ticked, then added one after another, past a picture that fails', async () => {
  const { page, context, errors } = await open(app, phone, { connected: true });
  const products = ['One', 'Two', 'Three', 'Four'].map((n, i) => ({ name: `Jeans ${n}`, brand: 'Example', url: `https://shop.example/p/${i}`, images: [shot('l' + i)], details: null }));
  await shop(page, { page: { kind: 'list', products }, photo: b => b.url === shot('l2') ? { status: 502, body: { code: 'image', message: 'x' } } : jeans });
  await find(page, 'https://shop.example/jeans'); await page.waitForSelector('.picks'); assert.ok(await page.isDisabled('[data-do=add-picks]'));
  for (const i of [3, 0, 2, 1]) await page.click(`[data-pick-product="${i}"]`); await page.click('[data-pick-product="1"]');
  assert.equal(await page.textContent('[data-do=add-picks]'), 'Add 3 Pieces'); await page.click('[data-do=add-picks]');
  await cutout(page); assert.equal(await page.inputValue('#f-name'), 'Jeans One'); await page.click('dialog [data-do=save]');
  await page.waitForFunction(() => document.querySelector('#f-name')?.value === 'Jeans Four', null, { timeout: 60000 }); await cutout(page); await page.click('dialog [data-do=save]'); await page.waitForFunction(() => !document.querySelector('#sheet').innerHTML);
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
  const good = name => ({ name, mimeType: 'image/png', buffer: jeans });
  await page.setInputFiles('#files', [good('a.png'), { name: 'b.png', mimeType: 'image/png', buffer: Buffer.from('not a picture') }, good('c.png')]);
  await cutout(page); assert.equal(await page.textContent('#sheet-title'), '1 of 3'); await page.click('dialog [data-do=save]');
  await page.waitForFunction(() => document.querySelector('#sheet-title')?.textContent === '3 of 3', null, { timeout: 60000 }); await cutout(page); await page.click('dialog [data-do=save]'); await page.waitForFunction(() => !document.querySelector('#sheet').innerHTML);
  assert.equal((await saved(page)).length, 2); await context.close();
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
  await page.click('[data-list=brands]'); await fits('Brand', 'dialog .main'); await shut(page, 'dialog .main'); await page.click('.head [data-do=clear-filters]');
  await find(page, 'Example 511'); await page.waitForSelector('#find-note:not([hidden])'); await fits('Find in a Store', '[data-do=find-go]'); await seen('#find-note', 'Find in a Store');
  await page.fill('#find', 'https://shop.example/all'); await page.click('[data-do=find-go]'); await page.waitForSelector('.picks'); await fits('listing', '[data-do=add-picks]'); await page.click('[data-pick-product="0"]'); await fits('listing, one ticked', '[data-do=add-picks]'); await shut(page);
  await page.click('[data-do=settings]'); await fits('Settings'); await page.click('dialog [data-do=sign-in]'); await fits('New Account', '[data-do=sign-go]'); await page.click('[data-sign=in]'); await fits('Sign In', '[data-do=sign-go]');
  await page.click('[data-do=sign-go]'); await page.waitForSelector('#sign-note:not([hidden])'); await seen('#sign-note', 'Sign In'); await page.click('[data-sign=reset]'); await fits('New Password', '[data-do=sign-go]');
  assert.deepEqual(errors, []); await context.close();
});
