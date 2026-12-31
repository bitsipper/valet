// "Must keep working" in SPEC.md, where no other file covers it: offline use with the cutout, text that can be read in light and dark,
// sorting, building around a piece, a photo touched up and corrected, and a backup moved to an empty phone. None of it needs an account.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { start, open, POSES } from './helpers.mjs';

let app; const phone = POSES['closed, app'], NOW = '2026-12-30T09:00:00', CORS = { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*' };
before(async () => { app = await start(); }); after(() => app.stop());
const shut = async (page, button = 'dialog [data-do=close]') => { await page.click(button); await page.waitForFunction(() => !document.querySelector('#sheet').innerHTML); };
const tab = (page, name) => page.click(`[data-tab-to=${name}]`), names = page => page.$$eval('.piece > span', e => e.map(x => x.dataset.name));
const garment = (page, kind, color) => page.evaluate(async ([kind, color]) => { // a drawn garment on a floor stands in for a photo
  const { draw } = await import('./js/art.js'), img = Object.assign(new Image(), { src: draw(kind, color) }); await img.decode();
  const c = Object.assign(document.createElement('canvas'), { width: 600, height: 800 }), x = c.getContext('2d'); x.fillStyle = '#e9e4da'; x.fillRect(0, 0, 600, 800); x.drawImage(img, 130, 60, 340, 616); return c.toDataURL('image/png').split(',')[1];
}, [kind, color]).then(b => ({ name: `${kind}.png`, mimeType: 'image/png', buffer: Buffer.from(b, 'base64') }));
const add = async (page, photo, name) => { await page.setInputFiles('#files', [photo]); await page.waitForSelector('#cut', { timeout: 60000 }); await page.fill('#f-name', name); await shut(page, 'dialog [data-do=save]'); };
// What the closet holds, photos included. A photo is told apart by its size.
const all = page => page.evaluate(() => new Promise(ok => { const q = indexedDB.open('valet'); q.onsuccess = () => { const t = q.result.transaction(['items', 'wears', 'trips', 'photos']), read = n => new Promise(r => { const s = t.objectStore(n), k = s.getAllKeys(), v = s.getAll(); v.onsuccess = () => r(Object.fromEntries(k.result.map((id, i) => [id, n === 'photos' ? v.result[i].size : v.result[i]]))); }); Promise.all(['items', 'wears', 'trips', 'photos'].map(read)).then(([items, wears, trips, photos]) => { q.result.close(); ok({ items, wears, trips, photos }); }); }; }));

/* Offline */
test('With no connection Valet opens, dresses, saves, and still cuts out a photo with its own model', async () => {
  const own = await start(), context = await own.browser.newContext({ viewport: { width: phone.w, height: phone.h }, hasTouch: true, isMobile: true, reducedMotion: 'reduce' }), page = await context.newPage(), errors = [], basic = [];
  page.on('pageerror', e => errors.push(e.message)); page.on('console', m => /basic cutout/.test(m.text()) && basic.push(m.text()));
  try {
    await context.addInitScript(() => { window.valetOffline = true; }); await context.route(/open-meteo\.com/, r => r.abort());
    await page.goto(own.url); await page.waitForSelector('.hero img'); await page.waitForFunction(() => navigator.serviceWorker.controller);
    await add(page, await garment(page, 'knit', '#8c1f2f'), 'Added Online');
    await context.setOffline(true); await own.stopServer(); await page.reload(); await page.waitForSelector('.hero img');
    await page.click('[data-do=shuffle]'); await page.click('[data-do=wear]'); await page.waitForSelector('[data-do=wear]:has-text("Wearing This")');
    const worn = await page.$$eval('.hero .cloth', e => e.map(x => x.dataset.item));
    await add(page, await garment(page, 'jeans', '#2f4368'), 'Added Offline');
    await page.reload(); await page.waitForSelector('.hero img'); assert.deepEqual(await page.$$eval('.hero .cloth', e => e.map(x => x.dataset.item)), worn);
    await tab(page, 'closet'); for (const name of ['Added Online', 'Added Offline']) assert.ok(await page.locator(`.piece:has-text("${name}") img`).evaluate(async i => { i.loading = 'eager'; await i.decode(); return i.naturalWidth > 100 && i.src.startsWith('blob:'); }), name);
    await tab(page, 'trips'); await page.waitForSelector('[data-do=new-trip]'); await tab(page, 'settings'); await page.waitForSelector('.settings');
    assert.deepEqual(basic, [], 'the model was kept, so nothing fell back to the simple cutout'); assert.deepEqual(errors, []);
  } finally { await context.close(); await own.stop(); }
});

/* Text that can be read. The background is measured from the picture of the screen, with the letters made invisible. */
async function faint(page) {
  const texts = await page.evaluate(() => {
    const c = Object.assign(document.createElement('canvas'), { width: 1, height: 1 }).getContext('2d', { willReadFrequently: true }), rgba = color => { c.clearRect(0, 0, 1, 1); c.fillStyle = color; c.fillRect(0, 0, 1, 1); return [...c.getImageData(0, 0, 1, 1).data]; };
    const top = document.querySelector('dialog[open]') || document.body, out = [], walk = document.createTreeWalker(top, NodeFilter.SHOW_TEXT);
    for (let n; (n = walk.nextNode());) {
      const e = n.parentElement; if (!n.data.trim() || !e.checkVisibility({ opacityProperty: true, visibilityProperty: true }) || e.closest('script, style, option, [disabled], .leaving, .boot')) continue;
      const range = document.createRange(); range.selectNodeContents(n); const r = range.getBoundingClientRect(), x = r.x + r.width / 2, y = r.y + r.height / 2; if (r.width < 2 || x < 0 || y < 0 || x > innerWidth || y > innerHeight) continue;
      const at = document.elementFromPoint(x, y); if (!at || !(at === e || e.contains(at) || at.contains(e))) continue; // covered, by the tabs for example
      const s = getComputedStyle(e), size = parseFloat(s.fontSize); let seen = 1; for (let p = e; p; p = p.parentElement) seen *= +getComputedStyle(p).opacity;
      const [R, G, B, A] = rgba(s.color); out.push({ text: n.data.trim().slice(0, 40), color: [R, G, B], alpha: A / 255 * seen, need: size >= 24 || size >= 18.66 && +s.fontWeight >= 700 ? 3 : 4.5, box: [Math.max(0, r.x), Math.max(0, r.y), Math.min(innerWidth, r.right), Math.min(innerHeight, r.bottom)].map(Math.round) });
    }
    return out;
  });
  const hide = await page.addStyleTag({ content: '* { color: transparent !important; -webkit-text-fill-color: transparent !important; caret-color: transparent !important; transition: none !important; }' });
  const shot = (await page.screenshot({ scale: 'css', animations: 'disabled' })).toString('base64'); await hide.evaluate(e => e.remove());
  return page.evaluate(async ([texts, shot]) => {
    const img = Object.assign(new Image(), { src: `data:image/png;base64,${shot}` }); await img.decode(); const c = Object.assign(document.createElement('canvas'), { width: img.width, height: img.height }), x = c.getContext('2d', { willReadFrequently: true }); x.drawImage(img, 0, 0);
    const light = rgb => { const [r, g, b] = rgb.map(v => { v /= 255; return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; }); return 0.2126 * r + 0.7152 * g + 0.0722 * b; };
    return texts.map(t => {
      const [l, top, r, bottom] = t.box, d = x.getImageData(l, top, Math.max(1, r - l), Math.max(1, bottom - top)).data, seen = [];
      for (let i = 0; i < d.length; i += 4) { const back = [d[i], d[i + 1], d[i + 2]], ink = back.map((v, k) => v + (t.color[k] - v) * t.alpha), [a, b] = [light(ink), light(back)]; seen.push((Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05)); }
      seen.sort((a, b) => a - b); return { ...t, ratio: seen[Math.floor(seen.length * 0.1)] };
    });
  }, [texts, shot]);
}
for (const colorScheme of ['dark', 'light']) test(`Every text can be read: ${colorScheme}`, async () => {
  const { page, context, errors } = await open(app, phone, { connected: true, colorScheme, now: NOW }), poor = []; let read = 0;
  const check = async where => { // from the top of the page or the sheet to its end
    for (let n = 0; ; n++) {
      await page.waitForTimeout(150); const found = await faint(page); assert.ok(n || found.length > 2, `${where} has text`); read += found.length; for (const t of found) if (t.ratio < t.need) poor.push(`${where}: "${t.text}" ${t.ratio.toFixed(2)} of ${t.need}`);
      if (!await page.evaluate(() => { const e = document.querySelector('dialog[open] .body') || document.scrollingElement, was = e.scrollTop; e.scrollTop += e.clientHeight * 0.7; return e.scrollTop > was + 1; })) break;
    }
    await page.evaluate(() => { (document.querySelector('dialog[open] .body') || document.scrollingElement).scrollTop = 0; });
  };
  assert.equal(await page.evaluate(() => { const c = document.createElement('canvas').getContext('2d'); c.fillStyle = getComputedStyle(document.body).backgroundColor; c.fillRect(0, 0, 1, 1); return c.getImageData(0, 0, 1, 1).data[0] < 128; }), colorScheme === 'dark', 'the page follows the phone');
  await check('Today'); await page.click('.deg'); await check('Weather'); await shut(page); await page.locator('.hero .top').click(); await check('A piece on Today'); await shut(page); await page.click('#add'); await check('Add Clothes'); await shut(page);
  await tab(page, 'closet'); await check('Closet'); await page.click('[data-list=colors]'); await check('Color'); await shut(page); await page.click('.piece'); await check('A piece'); await page.click('dialog [data-do=edit]'); await check('Edit Details'); await shut(page);
  await tab(page, 'trips'); await check('Trips, empty'); await page.click('[data-do=new-trip]'); await page.fill('#t-place', 'Seattle'); await check('New Trip'); await page.click('[data-do=pack]'); await page.waitForSelector('.bag'); await check('A trip'); if (await page.locator('dialog[open]').count()) await shut(page); await tab(page, 'trips'); await check('Trips');
  await tab(page, 'settings'); await check('Settings'); await page.click('[data-do=sign-in]'); await check('Sign In'); await shut(page);
  await page.click('[data-tab-to=today]'); await page.click('[data-do=wear]'); await check('Today, with a message');
  assert.ok(read > 120, `${read} texts were looked at`); assert.deepEqual(poor, []); assert.deepEqual(errors, []); await context.close();
});

/* Today and Closet */
test('The closet sorts by newest, least worn and color', async () => {
  const { page, context } = await open(app, phone); await tab(page, 'closet'); await page.click('#add'); await page.click('[data-do=manual]'); await page.fill('#f-name', 'Added Last'); await shut(page, 'dialog [data-do=save]');
  await tab(page, 'closet'); await page.selectOption('#sort', 'new'); assert.equal((await names(page))[0], 'Added Last');
  await tab(page, 'today'); const worn = await page.$$eval('.hero .cloth', e => e.map(x => x.dataset.item)); await page.click('[data-do=wear]'); await tab(page, 'closet'); await page.selectOption('#sort', 'least');
  const order = await page.$$eval('.grid > .piece', e => e.map(x => x.dataset.item)); assert.deepEqual(order.slice(-worn.length).sort(), worn.sort(), 'what was worn comes last'); assert.match(await page.locator('.piece').last().textContent(), /Worn 1×/);
  await page.selectOption('#sort', 'color'); const byColor = await names(page); assert.equal(byColor.length, 21); assert.ok(Math.abs(byColor.indexOf('Dark Jeans') - byColor.indexOf('Light Wash Jeans')) < 5 && byColor.indexOf('Black Knit Polo') > byColor.indexOf('Dark Jeans'), 'alike beside alike, the ones without a color last'); await context.close();
});
test('An outfit built around a piece keeps it, until it is let go', async () => {
  const { page, context } = await open(app, phone); await tab(page, 'closet'); await page.click('.piece:has-text("Burgundy Crewneck")'); await page.click('dialog [data-do=around]'); await page.waitForSelector('.around:not([hidden])');
  for (let i = 0; i < 4; i++) { assert.equal(await page.locator('.hero [data-item=s-burg]').count(), 1); await page.click('[data-do=shuffle]'); }
  await page.click('.around button'); await page.waitForSelector('.around', { state: 'hidden' }); assert.ok(await page.locator('.hero .cloth').count() >= 2); await context.close();
});

/* One photo */
test('A photo can be touched up by finger, and a studio shot corrected in words', async () => {
  const { page, context, errors } = await open(app, phone, { connected: true }), asked = [], photo = await garment(page, 'shirt', '#8c1f2f');
  await page.route('**/functions/v1/**', r => { if (r.request().method() === 'OPTIONS') return r.fulfill({ status: 204, headers: CORS }); const b = r.request().postDataJSON(); asked.push(b); return b.action === 'studio' ? r.fulfill({ body: Buffer.from(b.image, 'base64'), contentType: 'image/jpeg', headers: CORS }) : b.action === 'tag' ? r.fulfill({ json: { name: 'Red Shirt', category: 'top', kind: 'shirt', color: '#8c1f2f', warmth: 2, formality: 3 }, headers: CORS }) : r.fulfill({ status: 500, json: {}, headers: CORS }); });
  await page.setInputFiles('#files', [photo]); await page.waitForSelector('#fix', { timeout: 60000 }); await page.fill('#fix', 'The collar is darker'); await page.click('[data-do=reshoot]'); await page.waitForFunction(() => document.querySelector('#fix')?.value === 'The collar is darker', null, { timeout: 60000 });
  assert.equal(asked.filter(a => a.action === 'studio').at(-1).fix, 'The collar is darker');
  // Solid pixels of the cutout, counted before and after a stroke across the middle.
  const solid = () => page.evaluate(() => { const c = document.querySelector('#cut'), d = c.getContext('2d').getImageData(0, 0, c.width, c.height).data; let n = 0; for (let i = 3; i < d.length; i += 4) n += d[i] > 200; return n / (d.length / 4); });
  const stroke = async () => { const b = await page.locator('#touch').boundingBox(); await page.mouse.move(b.x + b.width / 2, b.y + b.height * 0.4); await page.mouse.down(); await page.mouse.move(b.x + b.width / 2, b.y + b.height * 0.6, { steps: 6 }); await page.mouse.up(); };
  await page.click('[data-seg=mode][data-value=clean]'); await page.waitForSelector('#cut'); const whole = await solid();
  await page.click('[data-do=touch]'); await page.waitForSelector('#touch'); await page.click('[data-do=erase]'); await stroke(); await page.click('[data-do=touch-done]'); await page.waitForSelector('#cut'); const erased = await solid(); assert.ok(erased < whole - 0.01, `the stroke left a hole: ${whole} to ${erased}`);
  await page.click('[data-do=touch]'); await page.waitForSelector('#touch'); await page.click('[data-do=restore]'); await stroke(); await page.click('[data-do=touch-done]'); await page.waitForSelector('#cut'); assert.ok(Math.abs(await solid() - whole) < 0.01, 'and Restore fills it again');
  await shut(page, 'dialog [data-do=save]'); const { items, photos } = await all(page), [it] = Object.values(items); assert.equal(it.name, 'Red Shirt'); assert.ok(photos[it.photo] > 2000); assert.deepEqual(errors, []); await context.close();
});

/* Backup */
test('A backup brings everything to an empty phone, with no account', async () => {
  const a = await open(app, phone, { now: NOW }); await add(a.page, await garment(a.page, 'coat', '#64683f'), 'My Coat'); await a.page.click('[data-tab-to=today]'); await a.page.click('[data-do=wear]');
  await tab(a.page, 'trips'); await a.page.click('[data-do=new-trip]'); await a.page.fill('#t-place', 'Seattle'); await a.page.click('[data-do=pack]'); await a.page.waitForSelector('.bag'); await a.page.waitForTimeout(300); if (await a.page.locator('dialog[open]').count()) await shut(a.page);
  await tab(a.page, 'settings'); const [file] = await Promise.all([a.page.waitForEvent('download'), a.page.click('[data-do=export]')]), buffer = await readFile(await file.path()), was = await all(a.page); await a.context.close();
  assert.ok(Object.keys(was.wears).length === 1 && Object.keys(was.trips).length === 1 && Object.keys(was.photos).length >= 1);
  const b = await open(app, phone, { now: NOW }); await tab(b.page, 'settings'); await b.page.setInputFiles('#backup-file', { name: 'valet.json', mimeType: 'application/json', buffer }); await b.page.waitForSelector('#toast:has-text("Backup restored")'); await b.page.waitForTimeout(300);
  const plain = c => { let s = JSON.stringify([c.items, c.wears, c.trips]); for (const [id, size] of Object.entries(c.photos)) s = s.replaceAll(id, `photo of ${size}`); return JSON.parse(s); }; // photos get a new id
  const got = await all(b.page); assert.deepEqual(plain(got), plain(was)); assert.deepEqual(Object.values(got.photos).sort(), Object.values(was.photos).sort()); await tab(b.page, 'closet'); await b.page.waitForSelector('.piece:has-text("My Coat")'); assert.deepEqual([...a.errors, ...b.errors], []); await b.context.close();
});
