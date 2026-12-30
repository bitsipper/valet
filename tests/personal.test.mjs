// Home city, first name, and what clothes are called on screen. The weather service and the account are stand-ins.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { start, open, POSES, mild } from './helpers.mjs';
import { makeCloud } from './cloud.mjs';
import { dayWords } from '../js/weather.js';

let app; const phone = POSES['closed, app'], NOW = '2027-01-04T09:00:00', DENVER = { name: 'Denver', region: 'Colorado', lat: 39.74, lon: -104.98, zone: 'America/Denver' };
const here = { latitude: 39.7, longitude: -104.9 }, away = { latitude: 47.6, longitude: -122.3 };
before(async () => { app = await start(); }); after(() => app.stop());
const read = page => page.evaluate(async () => { const { openStore } = await import('./js/store.js'), out = {}; await openStore((n, m) => { out[n] = Object.fromEntries(m); }); return out; });
const CLOSET = [
  ['a', 'Dark Navy Jeans', 'Levi’s', 'bottom', 'jeans', '#22304f', { profile: { fit: 'slim through the leg' } }], ['b', 'Dark Navy Jeans', 'Levi’s', 'bottom', 'jeans', '#22304f', { profile: { fit: 'straight leg' } }],
  ['c', 'White Oxford Shirt', 'Maison Extraordinairement Longue de Paris', 'top', 'shirt', '#f4f4f1', { formality: 4 }], ['d', 'Heavyweight Brushed Flannel Overshirt', 'Abercrombie & Fitch', 'top', 'shirt', '#6d2332', { typed: false }], ['e', 'dad’s old jacket', 'Carhartt', 'layer', 'jacket', '#64683f', {}],
  ['f', 'Brown Loafers', 'Hermes', 'shoes', 'loafers', '#6d4128', {}], ['g', 'Black Loafers', 'Hermès', 'shoes', 'loafers', '#232326', {}],
];
// Puts clothes and settings on the phone and opens it again.
async function fill(page, settings = {}, closet = CLOSET) {
  await page.evaluate(async ([closet, settings]) => {
    const { openStore } = await import('./js/store.js'), s = await openStore(() => {});
    for (const [n, [id, name, brand, category, kind, color, more]] of closet.entries()) await s.set('items', id, { name, brand, category, kind, color, pattern: '', warmth: 2, formality: 2, added: `2026-12-0${n + 1}`, ...more });
    const { name, home, homeAsked, ...main } = settings; await s.set('settings', 'main', { samples: false, temp: 38, ...main }); for (const [k, value] of Object.entries({ name, home, homeAsked })) await s.set('settings', k, { value });
  }, [closet, settings]);
  await page.reload(); await page.waitForSelector('.hero img, .empty'); await page.waitForTimeout(300);
}
const tab = (page, t) => page.click(`[data-tab-to=${t}]`), shut = async (page, b = 'dialog [data-do=close]') => { await page.click(b); await page.waitForFunction(() => !document.querySelector('#sheet').innerHTML); };
const setHome = async (page, city = 'Denver') => { await page.fill('#h-city', city); await page.click('[data-home]'); await page.waitForFunction(() => !document.querySelector('#sheet').innerHTML); };
const boxes = (page, selector) => page.$$eval(selector, els => els.filter(e => e.checkVisibility() && !e.closest('[hidden]')).map(e => { const r = e.getBoundingClientRect(); return { name: (e.getAttribute('aria-label') || e.textContent).trim().slice(0, 40), x: r.left, y: r.top, r: r.right, b: r.bottom, w: r.width, h: r.height }; }));
// Where the pictures of the clothes really are, inside the boxes that hold them.
const clothes = page => page.$$eval('.hero .cloth', els => els.map(e => { const i = e.querySelector('img:last-of-type'), r = i.getBoundingClientRect(), k = Math.min(r.width / i.naturalWidth, r.height / i.naturalHeight), w = i.naturalWidth * k * 0.8, h = i.naturalHeight * k * 0.92, x = r.left + (r.width - w) / 2, y = r.top + (r.height - h) / 2; return { name: e.dataset.swipe, x, y, r: x + w, b: y + h }; }));
const hits = (a, b) => a.x < b.r - 1 && a.r > b.x + 1 && a.y < b.b - 1 && a.b > b.y + 1;
const asksHome = page => page.locator('.case:has-text("Where is home?")').count();
const saysAway = page => page.waitForSelector('#toast.on:has-text("away from home")', { timeout: 4000 }).then(() => true, () => false);

/* Home city */
test('Home is chosen in Settings with the city search, and kept as a city', async () => {
  const { page, context, errors } = await open(app, phone, { now: NOW }); await tab(page, 'settings'); assert.match(await page.textContent('[data-do=home-city]'), /Add/);
  await page.click('[data-do=home-city]'); await setHome(page, 'Den'); assert.match(await page.textContent('[data-do=home-city]'), /Denver/); assert.deepEqual((await read(page)).settings.home.value, DENVER);
  await page.reload(); await page.waitForSelector('.hero img'); await tab(page, 'settings'); assert.match(await page.textContent('[data-do=home-city]'), /Denver/); assert.deepEqual(errors, []); await context.close();
});
test('Set at home, then opened far away with no trip, Valet asks about a suitcase, once a day', async () => {
  const { page, context, errors } = await open(app, phone, { now: NOW, permissions: ['geolocation'], geolocation: here }); await fill(page, { home: DENVER, geo: true }); assert.equal(await saysAway(page), false, 'at home there is nothing to ask');
  await context.setGeolocation(away); await page.reload(); assert.equal(await saysAway(page), true); await page.click('#toast button'); await page.click('[data-do=trip-here]'); assert.equal(await page.inputValue('#t-start'), '2027-01-04'); await shut(page);
  await page.reload(); await page.waitForSelector('.hero img'); assert.equal(await saysAway(page), false, 'not twice on one day'); assert.doesNotMatch(JSON.stringify(await read(page)), /47\.6|122\.3/, 'where the phone was is not kept');
  await context.clock.setFixedTime(new Date('2027-01-05T09:00:00')); await page.reload(); assert.equal(await saysAway(page), true); await page.click('#toast button'); await page.click('[data-do=home-here]'); await setHome(page, 'Seattle'); assert.equal((await read(page)).settings.home.value.name, 'Seattle'); assert.deepEqual(errors, []); await context.close();
});
test('Opened for the first time while traveling, that place isn’t taken for home, and an old guess is dropped', async () => {
  const { page, context } = await open(app, phone, { now: NOW, permissions: ['geolocation'], geolocation: away }); await page.evaluate(() => localStorage.setItem('valet-home', '{"lat":47.5,"lon":-122.5}')); await fill(page, { geo: true });
  assert.equal(await saysAway(page), false); assert.equal(await page.evaluate(() => localStorage.getItem('valet-home')), null); assert.equal((await read(page)).settings.home.value, undefined);
  await context.setGeolocation(here); await context.clock.setFixedTime(new Date('2027-01-06T09:00:00')); await page.reload(); assert.equal(await saysAway(page), false, 'back at home it doesn’t think it is away'); await context.close();
});
test('It asks for the city once: not about sample clothes, not after an answer, not after a refusal', async () => {
  const { page, context } = await open(app, phone, { now: NOW }); assert.equal(await asksHome(page), 0); await fill(page); assert.equal(await asksHome(page), 1);
  await page.click('.case [data-do=home-city]'); await shut(page); assert.equal(await asksHome(page), 0); await page.reload(); await page.waitForSelector('.hero img'); await page.waitForTimeout(300); assert.equal(await asksHome(page), 0, 'refused');
  await fill(page, { homeAsked: false }); await page.click('.case [data-do=home-city]'); await setHome(page); assert.equal(await asksHome(page), 0, 'answered'); await context.close();
});
test('A city that can’t be found, or looked up, says so', async () => {
  const sky = mild(), { page, context } = await open(app, phone, { now: NOW, sky }); await tab(page, 'settings'); await page.click('[data-do=home-city]'); await page.fill('#h-city', 'Xyzzy'); await page.waitForSelector('#h-note:has-text("No city by that name")');
  sky.down = true; await page.fill('#h-city', 'Denver'); await page.waitForSelector('#h-note:has-text("can’t look up cities")'); sky.down = false; await page.fill('#h-city', 'Denve'); await page.waitForSelector('[data-home]'); assert.ok(await page.isHidden('#h-note')); await context.close();
});
test('Home and name reach the account and another phone, which doesn’t ask again or erase them', async () => {
  const cloud = makeCloud({ code: 'OLD-CODE' }), EMAIL = 'sam@example.com', PASS = 'long enough 1';
  const join = async (page, isNew) => { await tab(page, 'settings'); await page.click('.settings [data-do=sign-in]'); if (isNew) await page.click('[data-sign=new]').catch(() => {}); await page.fill('#s-email', EMAIL); await page.fill('#s-pass', PASS); if (await page.locator('#s-code').count()) await page.fill('#s-code', 'OLD-CODE'); await page.click('[data-do=sign-go]'); await page.waitForFunction(() => /Everything is saved/.test(document.querySelector('#sync-line')?.textContent), null, { timeout: 15000 }); };
  const phoneOf = async () => { const o = await open(app, phone, { now: NOW }); await cloud.attach(o.context); return o; }, home = () => ({ name: cloud.live('settings').get('name')?.value, home: cloud.live('settings').get('home')?.value }), main = () => cloud.live('settings').get('main');
  const a = await phoneOf(), b = await phoneOf(); await fill(a.page); await join(a.page, true); await join(b.page); await b.context.setOffline(true); await b.page.reload().catch(() => {});
  await a.page.click('[data-do=home-city]'); await setHome(a.page); await a.page.click('[data-do=my-name]'); await a.page.fill('#m-name', 'Sam'); await a.page.click('[data-do=name-go]'); for (let i = 0; i < 80 && home()?.name !== 'Sam'; i++) await a.page.waitForTimeout(100); assert.equal(home().home.name, 'Denver');
  await b.context.setOffline(false); await b.page.goto(app.url); await b.page.waitForSelector('.hero img, .empty'); await b.page.click('.deg'); await b.page.click('[data-seg=shoes][data-value=off]'); await shut(b.page); // a setting changed here before this phone has heard the news
  await b.page.waitForTimeout(3000); assert.equal(home().name, 'Sam', 'still there'); assert.equal(home().home.name, 'Denver'); assert.equal(main().shoes, 'off'); assert.equal(await asksHome(b.page), 0); await tab(b.page, 'settings'); assert.match(await b.page.textContent('.settings'), /Sam.*Denver/s);
  // Now both know a home. One changes it while the other is closed, and then only the other is opened, changing the weather settings before it has read the account.
  await b.context.setOffline(true); await a.page.click('[data-do=home-city]'); await setHome(a.page, 'Seattle'); for (let i = 0; i < 80 && home()?.home?.name !== 'Seattle'; i++) await a.page.waitForTimeout(100);
  await tab(b.page, 'today'); await b.page.click('.deg'); await b.page.click('[data-seg=shoes][data-value=on]'); await shut(b.page); await b.context.setOffline(false); await b.page.waitForFunction(() => true); for (let i = 0; i < 80 && main()?.shoes !== 'on'; i++) await b.page.waitForTimeout(100); await b.page.waitForTimeout(500);
  assert.equal(main().shoes, 'on'); assert.equal(home().home.name, 'Seattle', 'an old home never comes back'); await tab(b.page, 'settings'); assert.match(await b.page.textContent('.settings'), /Seattle/); await a.context.close(); await b.context.close();
});
test('Two open phones: an answer, a refusal or a name on one never undoes what the other set', async () => {
  const cloud = makeCloud({ code: 'OLD-CODE' }), EMAIL = 'sam@example.com', PASS = 'long enough 1', of = k => cloud.live('settings').get(k)?.value, until = async (fn, what) => { for (let i = 0; i < 100; i++) { if (fn()) return; await new Promise(r => setTimeout(r, 100)); } assert.fail(what); };
  const join = async () => { const { page, context } = await open(app, phone, { now: NOW }); await cloud.attach(context); await tab(page, 'settings'); await page.click('.settings [data-do=sign-in]'); await page.fill('#s-email', EMAIL); await page.fill('#s-pass', PASS); await page.click('[data-do=sign-go]'); await page.waitForFunction(() => /Everything is saved/.test(document.querySelector('#sync-line')?.textContent), null, { timeout: 15000 }); return page; };
  cloud.addOwner(EMAIL, PASS); const a = await join(); await a.evaluate(async ([id, name, brand, category, kind, color]) => { const { openStore } = await import('./js/store.js'), s = await openStore(() => {}); await s.set('items', id, { name, brand, category, kind, color, pattern: '', warmth: 2, formality: 2, added: '2026-12-01' }); }, CLOSET[0]); await a.reload(); await until(() => cloud.live('items').size === 1, 'the piece reaches the account');
  const b = await join(); await tab(b, 'today'); await b.waitForSelector('.case:has-text("Where is home?")');
  await tab(a, 'settings'); await a.click('[data-do=home-city]'); await setHome(a); await a.click('[data-do=my-name]'); await a.fill('#m-name', 'Sam'); await a.click('[data-do=name-go]'); await until(() => of('home') && of('name') === 'Sam', 'home and name reach the account');
  await b.click('.case [data-do=home-city]'); await shut(b); await until(() => of('homeAsked'), 'the refusal arrives'); await b.waitForTimeout(1500); assert.equal(of('home').name, 'Denver'); assert.equal(of('name'), 'Sam');
  await a.click('[data-do=home-city]'); await setHome(a, 'Seattle'); await until(() => of('home').name === 'Seattle', 'the new home arrives'); await tab(b, 'settings'); await b.click('[data-do=my-name]'); await b.fill('#m-name', 'Alex'); await b.click('[data-do=name-go]'); await until(() => of('name') === 'Alex', 'the new name arrives'); await b.waitForTimeout(1500); assert.equal(of('home').name, 'Seattle');
  for (const p of [a, b]) await p.context().close();
});
test('A backup from before there was a home or a name doesn’t take them away', async () => {
  const { page, context } = await open(app, phone, { now: NOW }); await fill(page, { home: DENVER, name: 'Sam' }); await tab(page, 'settings');
  await page.setInputFiles('#backup-file', { name: 'b.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify({ app: 'valet', version: 1, items: [], wears: [], trips: [], settings: { temp: 70 }, photos: {} })) }); await page.waitForSelector('#toast:has-text("Backup restored")');
  const { main, name, home } = (await read(page)).settings; assert.equal(name.value, 'Sam'); assert.equal(home.value.name, 'Denver'); assert.equal(main.temp, 70);
  const [file] = await Promise.all([page.waitForEvent('download'), page.click('[data-do=export]')]), path = await file.path(); await fill(page); await tab(page, 'settings'); assert.match(await page.textContent('[data-do=home-city]'), /Add/);
  await page.setInputFiles('#backup-file', { name: 'b.json', mimeType: 'application/json', buffer: await readFile(path) }); await page.waitForSelector('[data-do=home-city]:has-text("Denver")'); assert.match(await page.textContent('[data-do=my-name]'), /Sam/, 'and a new one brings them back'); await context.close();
});

/* First name */
test('The first name is set, changed and cleared in Settings, and is only ever text', async () => {
  const { page, context, errors } = await open(app, phone, { now: NOW }), enter = async v => { await tab(page, 'settings'); await page.click('[data-do=my-name]'); await page.fill('#m-name', v); await page.press('#m-name', 'Enter'); await page.waitForFunction(() => !document.querySelector('#sheet').innerHTML); await tab(page, 'today'); return page.textContent('.hello'); };
  assert.equal(await page.textContent('.lead h1'), 'Mon, Jan 4'); assert.equal(await page.textContent('.hello'), 'Good morning'); assert.equal(await enter('  Sam '), 'Good morning, Sam'); assert.equal((await read(page)).settings.name.value, 'Sam'); assert.equal(await enter('<b>x'), 'Good morning, <b>x'); assert.equal(await enter(''), 'Good morning'); assert.deepEqual(errors, []); await context.close();
});
test('It appears at most once per screen, and every line reads well without it', async () => {
  const TRIP = { place: 'Denver', city: DENVER, start: '2027-01-04', days: 2, type: 'business', ids: ['a', 'c'], looks: [], packed: {} }, texts = {};
  for (const name of ['Sam', '']) {
    const { page, context } = await open(app, phone, { now: NOW }), got = texts[name] = [], see = async sel => { const all = await page.innerText('main'); got.push([await page.textContent(sel), all.split('Sam').length - 1, await page.$$eval('main h1, main h2, main p', e => e.filter(x => x.checkVisibility()).length)]); };
    await fill(page, { name, home: DENVER }); await see('.hello'); await tab(page, 'trips'); await see('.empty .quiet');
    await page.evaluate(async t => { const { openStore } = await import('./js/store.js'), s = await openStore(() => {}); await s.set('trips', 't', t); }, TRIP); await tab(page, 'today'); await page.reload(); await page.waitForSelector('.empty'); await page.waitForTimeout(300); await see('.empty h2');
    await context.close(); const o = await open(app, phone, { now: NOW }), p = o.page; await fill(p, { name, home: DENVER }, []); const look = async sel => got.push([await p.textContent(sel), (await p.innerText('main')).split('Sam').length - 1, await p.$$eval('main h1, main h2, main p', e => e.filter(x => x.checkVisibility()).length)]); await look('.empty h2'); await tab(p, 'closet'); await look('.empty h2'); await o.context.close();
  }
  { // nothing left to wear at home, because the tops are still in the suitcase
    const { page, context } = await open(app, phone, { now: NOW }); await fill(page, { name: 'Sam', home: DENVER }); await page.evaluate(async t => { const { openStore } = await import('./js/store.js'), s = await openStore(() => {}); await s.set('trips', 't', t); }, { ...TRIP, start: '2026-12-28', ids: ['a', 'b', 'c', 'd'], packed: { a: true, b: true, c: true, d: true }, in: true }); await page.reload(); await page.waitForSelector('.empty'); await page.waitForTimeout(400);
    assert.equal(await page.textContent('.empty h2'), 'No tops at home, Sam'); assert.equal((await page.innerText('main')).split('Sam').length - 1, 1); await context.close();
  }
  assert.deepEqual(texts.Sam.map(t => t[1]), [1, 1, 1, 1, 1], JSON.stringify(texts.Sam)); assert.deepEqual(texts.Sam.map(t => t[2]), texts[''].map(t => t[2]), 'the name never adds a line');
  for (const [k, [with_]] of texts.Sam.entries()) assert.equal(with_.replace(', Sam', ''), texts[''][k][0]); assert.equal(texts[''][2][0], 'What’s in your Denver suitcase?');
});

/* The greeting */
test('It says what kind of day it is, in words that can be trusted', async () => {
  for (const [w, says] of [[{ temp: 38 }, 'A chilly day'], [{ temp: 25 }, 'A freezing day'], [{ temp: 10, before: 40 }, 'Bitterly cold today'], [{ temp: 55 }, 'A cool day'], [{ temp: 68 }, 'A mild day'], [{ temp: 80 }, 'A warm day'], [{ temp: 90 }, 'A hot day'], [{ temp: 97 }, 'A very hot day'], [{ temp: 40, rain: 60 }, 'A cold, wet day'], [{ temp: 60, rain: 50, before: 90 }, 'Rain likely today'], [{ temp: 60, rain: 49 }, 'A cool day'], [{ temp: 38, before: 53 }, 'Much colder today'], [{ temp: 38, before: 52 }, 'A chilly day'], [{ temp: 70, before: 50 }, 'Much warmer today'], [{ temp: 20, before: 5 }, 'A freezing day'], [{ temp: 70, before: 90 }, 'A mild day'], [{ temp: 10, rain: 80 }, 'Snow likely today']]) assert.equal(dayWords(w), says, JSON.stringify(w));
});
const hello = page => page.innerText('.hello'), hi = (page, text) => page.waitForFunction(t => document.querySelector('.hello')?.innerText === t, text, { timeout: 5000 });
test('It comes from today’s forecast at home, dresses for it, and is asked for nowhere else', async () => {
  const sky = mild(); sky.on = () => ({ temp: 38, rain: 0 }); const { page, context, errors } = await open(app, phone, { now: NOW, sky }); await fill(page, { name: 'Sam', temp: 84 }); assert.equal(await hello(page), 'Good morning, Sam', 'an old number says nothing about today'); assert.equal(sky.calls.length, 0);
  await fill(page, { name: 'Sam', home: DENVER, temp: 84 }); await hi(page, 'A chilly day, Sam'); assert.equal((await page.innerText('.deg')).trim().replace(/\s/g, ''), '38°'); assert.ok(await page.locator('.hero .layer').count(), 'a layer for the cold'); const q = sky.calls.at(-1).searchParams; assert.equal(q.get('latitude'), '39.74'); assert.equal(q.get('start_date'), '2027-01-03');
  const was = JSON.stringify((await read(page)).settings.main); await page.reload(); await hi(page, 'A chilly day, Sam'); assert.equal(JSON.stringify((await read(page)).settings.main), was, 'a forecast isn’t saved to the account'); assert.deepEqual(errors, []);
  sky.down = true; await page.reload(); await page.waitForSelector('.hero img'); await page.waitForTimeout(400); assert.equal(await hello(page), 'A chilly day, Sam', 'offline later that day'); await context.clock.setFixedTime(new Date('2027-01-05T19:00:00')); await page.reload(); await page.waitForSelector('.hero img'); await page.waitForTimeout(400); assert.equal(await hello(page), 'Good evening, Sam', 'offline on the next one'); await context.close();
});
test('A temperature set by hand counts for the day, and the words follow it', async () => {
  const sky = mild(); sky.on = () => ({ temp: 38, rain: 0 }); const { page, context } = await open(app, phone, { now: NOW, sky }); await fill(page, { name: 'Sam', home: DENVER }); await hi(page, 'A chilly day, Sam'); await page.click('.deg'); await shut(page); await page.click('.deg'); await page.fill('#temp', '80'); await shut(page); assert.equal(await hello(page), 'A warm day, Sam'.replace('A warm day', dayWords({ temp: 80, before: 38 })));
  await page.reload(); await page.waitForSelector('.hero img'); await page.waitForTimeout(500); assert.match(await page.innerText('.deg'), /80/); await context.clock.setFixedTime(new Date('2027-01-05T09:00:00')); await page.reload(); await hi(page, 'A chilly day, Sam'); assert.match(await page.innerText('.deg'), /38/); await context.close();
});
test('A forecast that arrives late never takes away an outfit the user changed or wears', async () => {
  const sky = mild(); sky.on = () => ({ temp: 38, rain: 0 }); let free; const gate = new Promise(r => { free = r; }); const { page, context } = await open(app, phone, { now: NOW, sky }); await fill(page, { name: 'Sam', temp: 84 }); const worn = () => page.$$eval('.hero .cloth', e => e.map(x => x.dataset.item).sort().join());
  await page.evaluate(async h => { const { openStore } = await import('./js/store.js'), s = await openStore(() => {}); await s.set('settings', 'home', { value: h }); }, DENVER); await context.route(/api\.open-meteo/, async r => { await gate; await r.fallback(); }); await page.reload(); await page.waitForSelector('.hero img'); await page.waitForTimeout(400); await page.click('[data-do=shuffle]'); await page.waitForTimeout(400); await page.focus('.hero .top'); await page.keyboard.press('ArrowRight'); await page.waitForTimeout(400);
  const mine = await worn(); free(); await hi(page, 'A chilly day, Sam'); assert.equal(await worn(), mine); assert.match(await page.innerText('.deg'), /38/); await context.close();
});
test('Welcome back is for a return: after days away or a trip, not for every morning', async () => {
  const { page, context } = await open(app, phone, { now: NOW }), on = async d => { await context.clock.setFixedTime(new Date(`${d}T09:00:00`)); await page.reload(); await page.waitForSelector('.hero img, .empty'); await page.waitForTimeout(500); return hello(page); }; await fill(page, { name: 'Sam', home: DENVER });
  assert.equal(await on('2027-01-05'), 'A cool day, Sam'); assert.equal(await on('2027-01-08'), 'A cool day, Sam', 'three days'); assert.equal(await on('2027-01-12'), 'Welcome back, Sam', 'four days'); assert.equal(await on('2027-01-12'), 'A cool day, Sam', 'said once');
  await page.evaluate(async t => { const { openStore } = await import('./js/store.js'), s = await openStore(() => {}); await s.set('trips', 't', t); }, { place: 'Seattle', city: { name: 'Seattle', region: 'Washington', lat: 47.61, lon: -122.33 }, start: '2027-01-13', days: 2, type: 'business', ids: ['a', 'c'], looks: [], packed: { a: true, c: true }, in: true, weather: { days: { '2027-01-13': { temp: 45, rain: 80 }, '2027-01-14': { temp: 45, rain: 80, usual: true } } } });
  const sky = await on('2027-01-13'); assert.ok(['A cold, wet day, Sam', 'A cool day, Sam'].includes(sky), sky); assert.equal(await on('2027-01-15'), 'Welcome back, Sam'); assert.equal(await on('2027-01-16'), 'A cool day, Sam'); await context.close();
});

test('A trip’s forecast counts only when it is from today, and an answer for the old home comes too late', async () => {
  const sky = mild(), trip = at => ({ place: 'Seattle', city: { name: 'Seattle', region: 'Washington', lat: 47.61, lon: -122.33 }, start: '2027-01-04', days: 2, type: 'business', ids: ['a', 'c', 'd'], looks: [], packed: { a: true, c: true, d: true }, in: true, weather: { at, days: { '2027-01-04': { temp: 70, rain: 80 }, '2027-01-05': { temp: 70, rain: 80 } } } });
  const { page, context } = await open(app, phone, { now: NOW, sky }), put = async t => { await page.evaluate(async t => { const { openStore } = await import('./js/store.js'), s = await openStore(() => {}); await s.set('trips', 't', t); }, t); await page.reload(); await page.waitForSelector('.hero img'); await page.waitForTimeout(500); };
  await fill(page, { name: 'Sam', home: DENVER }); sky.down = true; await put(trip(+new Date('2026-12-21T09:00:00'))); assert.equal(await hello(page), 'Good morning, Sam'); await page.evaluate(() => localStorage.removeItem('valet-sky')); await put(trip(+new Date('2027-01-04T06:00:00'))); assert.equal(await hello(page), 'Rain likely today, Sam');
  sky.down = false; sky.on = () => ({ temp: 38, rain: 0 }); await tab(page, 'trips'); await page.click('.trip'); await page.click('dialog [data-do=unpack], main [data-do=unpack], [data-do=unpack]'); await tab(page, 'today'); await hi(page, 'A chilly day, Sam'); // unpacked early, it asks for home at once
  let free; const gate = new Promise(r => { free = r; }); await context.route(/api\.open-meteo/, async r => { const lat = new URL(r.request().url()).searchParams.get('latitude'); if (lat === '39.74') { await gate; sky.on = () => ({ temp: 20, rain: 0 }); } else sky.on = () => ({ temp: 75, rain: 0 }); await r.fallback(); });
  await page.evaluate(() => localStorage.removeItem('valet-sky')); await page.reload(); await page.waitForSelector('.hero img, .empty'); await tab(page, 'settings'); await page.click('[data-do=home-city]'); await setHome(page, 'Seattle'); await tab(page, 'today'); await hi(page, 'A warm day, Sam'); free(); await page.waitForTimeout(700); assert.equal(await hello(page), 'A warm day, Sam'); await context.close();
});
test('Use My Location, closed or overruled before the answer comes', async () => {
  const sky = mild(); sky.on = () => ({ temp: 38, rain: 0 }); let gate, free; const wait = () => { gate = new Promise(r => { free = r; }); }; const { page, context } = await open(app, phone, { now: NOW, sky, permissions: ['geolocation'], geolocation: here }); await context.route(/api\.open-meteo/, async r => { await gate; await r.fallback(); }); await fill(page, { name: 'Sam', temp: 84 });
  wait(); await page.click('.deg'); await page.click('[data-do=locate]'); await page.fill('#temp', '80'); free(); await page.waitForTimeout(500); assert.equal(await page.inputValue('#temp'), '80', 'the slider wins'); await shut(page); assert.match(await page.innerText('.deg'), /80/);
  wait(); await page.click('.deg'); await page.click('[data-do=locate]'); await shut(page); free(); await hi(page, 'A chilly day, Sam'); assert.match(await page.innerText('.deg'), /38/); assert.ok(await page.locator('.hero .layer').count(), 'the outfit follows'); await context.close();
});
test('A slow question at the opening neither beats Use My Location nor blocks the next day', async () => {
  const sky = mild(), seattle = { name: 'Seattle', region: 'Washington', lat: 47.61, lon: -122.33 }; let hold = null; const { page, context } = await open(app, phone, { now: NOW, sky, permissions: ['geolocation'], geolocation: here });
  await context.route(/api\.open-meteo/, async r => { const w = { temp: new URL(r.request().url()).searchParams.get('latitude') === '47.61' ? 75 : 38, rain: 0 }, h = hold; hold = null; if (h) { await h; } sky.on = () => w; await r.fallback().catch(() => {}); });
  await fill(page, { name: 'Sam', home: seattle, geo: true }); await hi(page, 'A chilly day, Sam'); await page.evaluate(() => localStorage.removeItem('valet-sky')); let free; hold = new Promise(r => { free = r; }); await page.reload(); await page.waitForSelector('.hero img'); await page.waitForTimeout(400);
  await page.click('.deg'); await page.click('[data-do=locate]'); await page.waitForTimeout(300); free(); await page.waitForTimeout(500); await shut(page); await hi(page, 'A chilly day, Sam'); assert.match(await page.innerText('.deg'), /38/); assert.equal(await page.locator('#toast.on:has-text("Couldn’t")').count(), 0);
  await page.evaluate(() => localStorage.removeItem('valet-sky')); hold = new Promise(() => {}); await page.reload(); await page.waitForSelector('.hero img'); await page.waitForTimeout(300); assert.equal(await hello(page), 'Good morning, Sam');
  await context.clock.setFixedTime(new Date('2027-01-05T08:00:00')); await page.evaluate(() => document.dispatchEvent(new Event('visibilitychange'))); await hi(page, 'A chilly day, Sam'); assert.equal(await page.textContent('.lead h1'), 'Tue, Jan 5'); await context.close();
});
test('With very large letters the greeting makes way for the clothes', async () => {
  for (const pose of ['small iPhone', 'closed, Safari', 'closed, app', 'closed sideways, app']) {
    const sky = mild(); sky.on = d => ({ temp: d === '2027-01-04' ? 58 : 38, rain: 0 }); const { page, context } = await open(app, POSES[pose], { now: NOW, sky }); await fill(page, { name: 'Sam', home: DENVER }); await page.waitForFunction(() => /^Much warmer today/.test(document.querySelector('.hello')?.innerText));
    for (const size of [115, 130, 150]) { await page.evaluate(s => { document.documentElement.style.fontSize = `${s}%`; dispatchEvent(new Event('resize')); }, size); await page.waitForTimeout(150); const [first] = await boxes(page, '.lead h1'); assert.ok(first.y >= 0, `${pose}, ${size}%: the date is off the top`); for (const c of (await page.$$eval('.hero .cloth', e => e.map(x => [x.dataset.swipe, x.getBoundingClientRect().height])))) assert.ok(c[1] > 40, `${pose}, ${size}%: ${c}`); }
    await context.close();
  }
});

/* What clothes are called */
test('Clothes already in the closet get their brand, no two alike, and nothing saved is changed', async () => {
  const { page, context, errors } = await open(app, phone, { now: NOW }); await fill(page, { home: DENVER }); const was = (await read(page)).items; await tab(page, 'closet');
  const names = Object.fromEntries(await page.$$eval('.grid .piece', e => e.map(x => [x.dataset.item, x.querySelector('span').dataset.name]))); assert.equal(names.a, 'Levi’s Dark Navy Slim Jeans'); assert.equal(names.b, 'Levi’s Dark Navy Straight Jeans'); assert.equal(names.e, 'dad’s old jacket'); assert.equal(names.f, 'Hermès Brown Loafers'); assert.equal(names.g, 'Hermès Black Loafers');
  await page.click('.piece[data-item=a]'); assert.equal(await page.textContent('#sheet-title'), 'Levi’s Dark Navy Slim Jeans'); assert.doesNotMatch(await page.textContent('dialog .body'), /Levi/, 'the brand isn’t said twice'); await shut(page); await page.click('.piece[data-item=e]'); assert.match(await page.textContent('dialog .quiet'), /Carhartt/, 'a typed name without it still shows it'); await shut(page);
  assert.deepEqual((await read(page)).items, was); assert.deepEqual(errors, []); await context.close();
});
test('The form shows the name a piece will have, follows the brand, and keeps what is typed', async () => {
  const { page, context, errors } = await open(app, phone, { now: NOW }); await fill(page, { home: DENVER }); await tab(page, 'closet'); const edit = async id => { await page.click(`.piece[data-item=${id}]`); await page.click('dialog [data-do=edit]'); }, save = () => shut(page, 'dialog [data-do=save]'), called = id => page.$eval(`.piece[data-item=${id}] span`, e => e.dataset.name), saved = async id => (await read(page)).items[id];
  await edit('b'); await page.fill('#f-brand', 'Lee'); assert.equal(await page.inputValue('#f-name'), 'Lee Dark Navy Jeans'); await save(); assert.equal(await called('b'), 'Lee Dark Navy Jeans'); assert.equal(await called('a'), 'Levi’s Dark Navy Jeans', 'alone again, it needs no more words'); assert.equal((await saved('b')).name, 'Dark Navy Jeans');
  await edit('b'); await page.selectOption('#f-kind', 'trousers'); await save(); assert.equal(await called('b'), 'Lee Dark Navy Trousers');
  await edit('b'); await page.fill('#f-name', 'Friday pants'); await page.fill('#f-brand', 'Wrangler'); assert.equal(await page.inputValue('#f-name'), 'Friday pants'); await save(); assert.equal(await called('b'), 'Friday pants'); assert.equal((await saved('b')).typed, true);
  await edit('b'); await page.fill('#f-brand', 'Lee'); await page.fill('#f-color', '#8c1f2f'); await save(); assert.equal(await called('b'), 'Friday pants', 'typed names don’t follow anything');
  await edit('b'); await page.fill('#f-name', ''); await save(); assert.equal(await called('b'), 'Lee Burgundy Trousers', 'cleared, Valet names it again'); assert.deepEqual(errors, []); await context.close();
});

test('A name known to be the user’s stays theirs after another edit, and a shortened one still tells its status', async () => {
  const { page, context } = await open(app, POSES['small iPhone'], { now: NOW }); await fill(page, { home: DENVER }, [...CLOSET, ['m', 'Dark Navy Jeans', 'Levi’s', 'bottom', 'jeans', '#22304f', { mine: ['name'] }], ['w', 'Relaxed Heavyweight Brushed Cotton Flannel Overshirt', 'Abercrombie & Fitch', 'top', 'shirt', '#6d2332', { typed: false, laundry: true }]]); await tab(page, 'closet');
  const called = id => page.$eval(`.piece[data-item=${id}] span`, e => e.dataset.name); assert.equal(await called('m'), 'Dark Navy Jeans'); assert.equal(await page.getAttribute('.piece[data-item=w]', 'aria-label'), 'Abercrombie & Fitch Burgundy Relaxed Heavyweight Brushed Cotton Flannel Overshirt, In the wash');
  await page.click('.piece[data-item=m]'); await page.click('dialog [data-do=edit]'); await page.fill('#f-brand', 'Levis'); await shut(page, 'dialog [data-do=save]'); assert.equal(await called('m'), 'Dark Navy Jeans'); await context.close();
});
test('With larger text, a title that fits is never shortened', async () => {
  const { page, context } = await open(app, phone, { now: NOW }); await fill(page, { home: DENVER, name: 'Sam' });
  for (const size of [100, 115, 130, 150, 175]) {
    await page.evaluate(s => { document.documentElement.style.fontSize = `${s}%`; }, size); await tab(page, 'closet'); await page.click('.piece[data-item=f]'); assert.equal(await page.textContent('#sheet-title'), 'Hermès Brown Loafers', `${size}%`); await page.click('dialog [data-do=edit]'); assert.equal(await page.textContent('#sheet-title'), 'Edit Details', `${size}%`); await shut(page);
    assert.ok((await page.$$eval('.grid .piece span', e => e.map(x => x.textContent.split(' ').at(-1) === x.dataset.name.split(' ').at(-1)))).every(Boolean), `${size}%: every tile says what it is`);
  }
  await context.close();
});

/* Every pose */
for (const [pose, size] of Object.entries(POSES)) test(`Names fit: ${pose}`, async () => {
  const sky = mild(), { page, context, errors } = await open(app, size, { now: NOW, connected: true, sky, permissions: ['geolocation'], geolocation: here }), strip = size.strip && { x: size.w - 84, y: 0, r: size.w, b: size.strip }, hold = (list, where) => { for (const b of list) { assert.ok(b.x >= -1 && b.r <= size.w + 1, `${where}: "${b.name}" runs off the side`); if (strip) assert.ok(!hits(b, strip), `${where}: "${b.name}" is under the clock`); } };
  const lines = sel => page.$$eval(sel, e => e.filter(x => x.checkVisibility()).map(x => ({ text: x.textContent, full: x.dataset.name, lines: Math.round((x.getBoundingClientRect().height) / parseFloat(getComputedStyle(x).lineHeight)), cut: x.scrollHeight > x.clientHeight + 1 || x.scrollWidth > x.clientWidth + 1 })));
  const whole = async (sel, where) => { const all = await lines(sel); assert.ok(all.length, where); for (const l of all) { assert.ok(l.lines <= 2, `${where}: "${l.text}" takes ${l.lines} lines`); assert.ok(!l.cut, `${where}: "${l.text}" is cut off`); assert.equal(l.text.split(' ').at(-1), l.full.split(' ').at(-1), `${where}: "${l.text}" hides the type`); } };
  sky.on = d => ({ temp: d === '2027-01-04' ? 38 : 60, rain: 0 }); // the longest thing it can say
  for (const name of ['', 'Bartholomew-Alexander', 'Sam']) {
    await fill(page, { name, plan: 'work', geo: true }); const where = `${pose}, ${name || 'no name'}`, [day] = await boxes(page, '.lead h1'), [hi] = await boxes(page, '.hello'), [deg] = await boxes(page, '.deg'), [card] = await boxes(page, '.card'); assert.equal(await asksHome(page), 1);
    hold(await boxes(page, '.lead h1, .deg, .hello, .card, .card button'), where); for (const [n, a] of [day, deg, hi, card].entries()) for (const b of [day, deg, hi, card].slice(n + 1)) assert.ok(!hits(a, b), `${where}: "${a.name}" and "${b.name}" overlap`);
    for (const c of await clothes(page)) assert.ok(!hits(c, hi) && !hits(c, deg) && !hits(c, day), `${where}: ${c.name} covers the greeting`);
    const said = await page.innerText('.hello'); assert.equal(said, name === 'Sam' ? 'Much colder today, Sam'.slice(0, size.w === 320 ? 17 : 99) : 'Much colder today'.concat(said.includes('Barth') ? `, ${name}` : '')); assert.equal(await page.$eval('.hello', e => e.scrollWidth <= e.clientWidth + 1), true, `${where}: the greeting is cut off`);
    for (const b of await boxes(page, '.card button')) assert.ok(b.y >= 0 && b.b <= size.h + 1, `${where}: "${b.name}" is off screen`);
    assert.equal(await page.$eval('.case span', e => e.scrollWidth <= e.clientWidth + 1 && e.scrollHeight <= e.clientHeight + 1), true, `${where}: the question is cut off`);
  }
  await tab(page, 'closet'); await whole('.grid .piece span', `${pose}, Closet`); hold(await boxes(page, '.piece'), pose);
  for (const id of ['c', 'd']) { await page.click(`.piece[data-item=${id}]`); await whole('#sheet-title', `${pose}, sheet`); const [title] = await boxes(page, '#sheet-title'), [x] = await boxes(page, '.bar button'); assert.ok(!hits(title, x)); await page.click('dialog [data-do=around]'); await whole('.around span[data-name]', `${pose}, built around`); await page.click('[data-do=unpin]'); await tab(page, 'closet'); }
  await tab(page, 'settings'); hold(await boxes(page, '.settings button'), `${pose}, Settings`); await page.click('[data-do=my-name]'); hold(await boxes(page, 'dialog, dialog button, dialog input'), `${pose}, First Name`); const [go] = await boxes(page, '[data-do=name-go]'); assert.ok(go.b <= size.h - (size.bottom || 0) + 1); await shut(page);
  await page.click('[data-do=home-city]'); await page.fill('#h-city', 'Denver'); await page.waitForSelector('[data-home]'); hold(await boxes(page, 'dialog, dialog button, dialog input'), `${pose}, Home City`); assert.deepEqual(errors, []); await context.close();
});
