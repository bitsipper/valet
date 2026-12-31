// What happened on Today, one record a day: swiping, shuffling, wearing, and "Did you wear this?". js/days.js on its own, then in the app,
// also without a connection, on two phones, and with a database that doesn't take the new kind of record yet.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { start, open, POSES } from './helpers.mjs';
import { makeCloud } from './cloud.mjs';
import * as days from '../js/days.js';

const DAY = '2027-01-04', NOW = `${DAY}T09:00:00`, NEXT = '2027-01-05', phone = POSES['closed, app'], EMAIL = 'sam@example.com', PASS = 'long enough 1';
const CLOSET = Object.fromEntries([
  ['shirt', 'White Oxford Shirt', 'top', 'shirt', '#f4f4f1', 2, 4], ['knit', 'Navy Merino Sweater', 'top', 'knit', '#22304f', 3, 3], ['tee', 'Black Tee', 'top', 'tee', '#232326', 1, 2], ['twin', 'Blue Oxford Shirt', 'top', 'shirt', '#dfe9f5', 2, 4],
  ['jeans', 'Indigo Jeans', 'bottom', 'jeans', '#2c3e63', 3, 2], ['trousers', 'Charcoal Trousers', 'bottom', 'trousers', '#3b3d42', 3, 4], ['coat', 'Camel Coat', 'layer', 'coat', '#b98d5a', 5, 4], ['loafers', 'Brown Loafers', 'shoes', 'loafers', '#6d4128', 2, 4],
].map(([id, name, category, kind, color, warmth, formality], n) => [id, { name, brand: '', category, kind, color, pattern: '', warmth, formality, typed: true, added: `2026-12-${10 + n}` }]));
const clean = o => JSON.parse(JSON.stringify(o));

/* On its own */
const now = (more = {}) => ({ place: 'home', temp: 44, rain: 10, hand: false, had: ['a', 'b', 'c', 'd'], ...more }), look = (at, ids, more = {}) => ({ at, by: 'rules', n: 1, plan: 'work', temp: 44, ids, ...more }), fresh = () => days.saneDay(undefined, DAY);
test('An outfit counts once while it stays, and what was at hand is what the day began with', () => {
  let d = days.saw(fresh(), look(1, ['a', 'b']), now()); d = days.saw(d, look(2, ['b', 'a']), now({ temp: 50, had: ['a', 'b'] })); assert.equal(d.shown.length, 1); assert.deepEqual([d.temp, d.had.length], [50, 4]);
  d = days.saw(d, look(3, ['c', 'b']), now()); d = days.saw(d, look(4, ['a', 'b']), now()); assert.deepEqual(d.shown.map(o => o.at), [1, 3, 4], 'seen again later is another time');
  d = days.saw(d, look(5, ['a', 'b'], { plan: 'casual' }), now()); assert.equal(d.shown.length, 4, 'another plan'); d = days.saw(d, look(6, ['x', 'y']), now({ place: { id: 't', type: 'business' }, had: ['x', 'y'] })); assert.deepEqual([d.place.id, d.had], ['t', ['x', 'y']], 'from a suitcase, other clothes are at hand');
});
test('Six swipes are one swap, and back to the start is none', () => {
  let d = days.saw(fresh(), look(1, ['a', 'b']), now()); const s = to => ({ at: 2, plan: 'work', cat: 'top', from: 'a', to });
  for (const to of ['c', 'd', 'e']) d = days.saw(days.swapped(d, s(to)), look(2, [to, 'b'], { by: 'user' }), now()); assert.deepEqual(d.swaps, [s('e')]); assert.deepEqual(d.shown.map(o => o.ids[0]), ['a', 'e']);
  assert.equal(days.because(d, 2, 'warm').swaps[0].why, 'warm'); d = days.saw(days.swapped(d, s('a')), look(3, ['a', 'b']), now()); assert.deepEqual([d.swaps, d.shown.map(o => o.at)], [[], [1]]);
});
test('The log follows what was worn, both parts of the day, and taking it back', () => {
  const by = { at: 5, by: 'agent', n: 1 }; let d = days.wore(fresh(), { ids: ['a', 'b'], plan: 'work' }, by); assert.deepEqual(d.worn, [{ at: 5, plan: 'work', ids: ['a', 'b'], by: 'agent', n: 1 }]);
  d = days.wore(d, { ids: ['c', 'd'], plan: 'evening', also: ['a', 'b'] }, { at: 9, by: 'user' }); assert.deepEqual(d.worn.map(w => [w.plan, w.by, w.at]), [['work', 'agent', 5], ['evening', 'user', 9]]);
  d = days.wore(d, undefined, { at: 12 }); assert.deepEqual([d.worn, d.wornAt], [[], 12]);
});
test('A record from anywhere is made safe, and what is safe is left as it is', () => {
  for (const bad of [null, 7, 'x', [], { shown: 'x', swaps: [null, 3], had: { a: 1 }, shuffles: [], worn: {}, temp: '<b>', place: { id: 9 } }, { shown: [{ at: 1, plan: 'gym', ids: ['a', 'b'] }, { at: 1, plan: 'work', ids: ['a'] }, { at: 'x', plan: 'work', ids: ['a', 'b'] }], swaps: [{ at: 1, plan: 'work', cat: 'hat', from: 'a', to: 'b' }], day: '<img>' }]) assert.deepEqual(days.saneDay(bad, DAY), fresh());
  let d = days.saw(fresh(), look(1, ['a', 'b'], { around: 'a' }), now()); d = days.shuffled(days.answered(days.swapped(d, { at: 2, plan: 'work', cat: 'top', from: 'a', to: 'c', why: 'plain' }), true, true), 'work'); d = clean({ ...days.wore(d, { ids: ['a', 'b'], plan: 'work' }, { at: 3, by: 'rules', n: 1 }), test: { side: 'left' } }); assert.deepEqual(days.saneDay(d, DAY), d); assert.equal(days.saneDay({ ...d, swaps: [{ ...d.swaps[0], why: 'ugly' }] }, DAY).swaps[0].why, undefined);
  assert.equal(days.dayOf('2027-01-04.ab12cd34'), DAY); assert.equal(days.dayOf('main'), '');
});
test('However busy the day, it stays well under what the database takes', () => {
  const id = n => `i-${String(n).padStart(4, '0')}-${'x'.repeat(90)}`; let d = days.saneDay({ had: Array.from({ length: 900 }, (_, n) => id(n)) }, DAY);
  for (let n = 1; n < 900; n++) d = days.saw(days.swapped(d, { at: n, plan: 'work', cat: 'top', from: id(n), to: id(n + 1) }), look(n, [id(n), 'b', 'c', 'd'], n > 1 ? { by: 'user' } : {}), now({ had: d.had }));
  const f = days.fitted(d), size = Buffer.byteLength(JSON.stringify(f)); assert.ok(size <= days.LIMIT, `${size}`); assert.equal(f.shown[0].at, 1, 'the first suggestion stays'); assert.equal(f.shown.at(-1).at, 899); assert.deepEqual(days.saneDay(f, DAY), f); assert.ok(Buffer.byteLength(JSON.stringify(f, null, 1)) < 100000, 'also with the spaces that Postgres adds');
  const odd = days.fitted(days.saneDay({ had: Array.from({ length: 900 }, (_, n) => '衣'.repeat(95) + n) }, DAY)); assert.ok(Buffer.byteLength(JSON.stringify(odd)) <= days.LIMIT);
});
test('Two phones on one day are read as one', () => {
  const a = days.wore(days.shuffled(days.saw(fresh(), look(1, ['a', 'b']), now()), 'work'), { ids: ['a', 'b'], plan: 'work' }, { at: 5, by: 'rules' }), b = days.answered(days.wore(days.shuffled(days.saw(fresh(), look(3, ['c', 'd']), now({ temp: 60 })), 'work'), undefined, { at: 9 }));
  for (const order of [[a, b], [b, a]]) { const d = days.whole(order.map((x, n) => [days.partId(DAY, n), x]), DAY); assert.deepEqual([d.shown.map(o => o.at), d.shuffles, d.temp, d.worn, d.asked], [[1, 3], { work: 2 }, 60, [], true]); }
  assert.equal(days.whole([[`${NEXT}.x`, a]], DAY), null);
});
test('Only what two pieces make plausible is asked', () => {
  const p = (warmth, formality) => ({ warmth, formality }); assert.deepEqual([[p(3, 3), p(1, 2)], [p(1, 2), p(3, 2)], [p(2, 2), p(2, 4)], [p(2, 4), p(2, 4)]].map(x => days.doubts(...x)), [['warm', 'dressy'], ['cold'], ['plain'], []]);
});

test('Undo brings back who had suggested the outfit, and the log in `wears` has the last word', () => {
  let d = days.saw(fresh(), look(1, ['a', 'b'], { n: 2 }), now()); d = days.wore(d, { ids: ['a', 'b'], plan: 'work' }, { at: 2, by: 'rules', n: 2 }); d = days.wore(d, { ids: ['c', 'b'], plan: 'work' }, { at: 3, by: 'user' }); d = days.wore(d, { ids: ['a', 'b'], plan: 'work' }, { at: 4 }); assert.deepEqual([d.worn[0].by, d.worn[0].n], ['rules', 2]);
  const bare = { ...d, worn: [] }; assert.deepEqual(days.wornOf(bare, { ids: ['a', 'b'], plan: 'work', also: ['c', 'd'] }).map(w => [w.ids.join(''), w.plan, w.by]), [['cd', 'evening', undefined], ['ab', 'work', 'rules']]); assert.deepEqual(days.wornOf(d, undefined), d.worn); assert.deepEqual(days.wornOf(d, { ids: ['c', 'd'], plan: 'work' }).map(w => w.ids), [['c', 'd']], 'also over what this phone believed');
});

/* In the app */
let app; before(async () => { app = await start(); }); after(() => app.stop());
const until = async (fn, what) => { for (let i = 0; i < 120; i++) { if (await fn()) return; await new Promise(r => setTimeout(r, 100)); } assert.fail(what); };
const read = (page, name = 'days') => page.evaluate(async name => { const { openStore } = await import('./js/store.js'), out = {}; await openStore((n, m) => { out[n] = [...m]; }); return out[name]; }, name);
const leave = page => page.evaluate(() => { dispatchEvent(new Event('pagehide')); }), saved = async page => { await leave(page); await page.waitForTimeout(150); return await read(page) || []; };
const one = async (page, day = DAY) => { const l = (await saved(page)).filter(([k]) => k.startsWith(day)); assert.ok(l.length < 2, 'one record per day'); return l[0]?.[1]; };
const worn = page => page.$$eval('.hero .cloth', e => e.map(x => x.dataset.item)), topIs = async page => (await worn(page)).find(i => CLOSET[i].category === 'top');
const swipe = async (page, cat = 'top', key = 'ArrowRight') => { await page.focus(`.hero .${cat}`); await page.keyboard.press(key); }, row = page => page.locator('.doubts:not([hidden]) button'), asks = page => page.locator('.wore').count();
const ready = async page => { await page.waitForSelector('body[data-ready] .hero img, .empty'); await page.waitForTimeout(300); }, again = async page => { await leave(page); await page.waitForTimeout(100); await page.reload(); await ready(page); };
const at = async (page, time) => { await leave(page); await page.waitForTimeout(100); await page.context().clock.setFixedTime(new Date(time)); await page.reload(); await ready(page); };
async function wardrobe(o = {}) { // a phone with these clothes and no account
  const x = await open(app, o.pose || phone, { now: NOW, ...o }); await x.page.evaluate(async ([items, main, trips]) => { const { openStore } = await import('./js/store.js'), s = await openStore(() => {}); for (const [id, i] of Object.entries(items)) await s.set('items', id, i); for (const [id, t] of Object.entries(trips)) await s.set('trips', id, t); await s.set('settings', 'homeAsked', { value: true }); await s.set('settings', 'main', main); }, [o.items || CLOSET, { samples: false, temp: 44, hand: DAY, plan: 'work', ...o.main }, o.trips || {}]);
  await x.page.reload(); await ready(x.page); return x;
}
const sign = async page => { await page.click('[data-tab-to=settings]'); await page.click('.settings [data-do=sign-in]'); await page.fill('#s-email', EMAIL); await page.fill('#s-pass', PASS); await page.click('[data-do=sign-go]'); await page.waitForFunction(() => /Everything is saved/.test(document.querySelector('#sync-line')?.textContent), null, { timeout: 15000 }); await page.click('[data-tab-to=today]'); await ready(page); };
const world = o => { const c = makeCloud(o); c.addOwner(EMAIL, PASS); for (const [id, i] of Object.entries(CLOSET)) c.put('items', id, i); c.put('settings', 'main', { samples: false, temp: 44, hand: DAY, plan: 'work' }); c.put('settings', 'homeAsked', { value: true }); c.put('settings', 'styleDraft', { value: 'x' }); c.put('settings', 'blind', { value: false }); return c; };
const account = async (cloud, o = {}) => { const x = await open(app, phone, { now: NOW, ...o }); await cloud.attach(x.context); await sign(x.page); return x; };

for (const line of ['with a connection', 'without one']) test(`A day of swiping, shuffling and wearing gives the right record, ${line}`, async () => {
  const cloud = world(), { page, context, errors } = await account(cloud); if (line === 'without one') { cloud.fail('offline'); await page.evaluate(() => dispatchEvent(new Event('offline'))); }
  const first = await worn(page), from = await topIs(page); for (let i = 0; i < 2; i++) await swipe(page); const second = await worn(page), to = await topIs(page); assert.notEqual(from, to);
  await page.click('[data-do=shuffle]'); await page.click('[data-do=shuffle]'); const third = await worn(page); await page.click('[data-do=wear]'); await page.waitForSelector('#toast:has-text("Logged for today")');
  const d = await one(page); assert.deepEqual([d.day, d.place, d.temp, d.hand, d.shuffles], [DAY, 'home', 44, true, { work: 2 }]); assert.deepEqual(d.had.toSorted(), Object.keys(CLOSET).sort());
  assert.deepEqual(d.swaps.map(({ at: _, ...s }) => s), [{ plan: 'work', cat: 'top', from, to }], 'one swap, from the first to the one that was kept'); assert.deepEqual(d.shown[0].ids, first); assert.deepEqual([d.shown[0].by, d.shown[0].n], ['rules', 1]); assert.deepEqual([d.shown[1].ids, d.shown[1].by], [second, 'user']); assert.equal(d.shown.length, 4); assert.equal(d.shown[2].n, 2);
  assert.deepEqual(d.worn.map(({ at: _, ...w }) => w), [{ plan: 'work', ids: third, by: 'rules', n: 3 }]); assert.deepEqual((await read(page, 'wears'))[0][1].ids, third);
  if (line === 'without one') { assert.equal(cloud.live('days').size, 0); cloud.fix(); await page.evaluate(() => dispatchEvent(new Event('online'))); }
  await until(() => [...cloud.live('days').values()][0]?.worn?.length === 1, 'it reaches the account'); assert.deepEqual([...cloud.live('days').values()], [d]); assert.match([...cloud.live('days').keys()][0], /^2027-01-04\.[0-9a-f]{8}$/); assert.deepEqual(errors, []); await context.close();
});
test('Undo takes a wear out of the record too, also after closing Valet', async () => {
  const { page, context } = await wardrobe(); await page.click('[data-do=wear]'); await page.click('#toast button:has-text("Undo")'); let d = await one(page); assert.deepEqual(d.worn, []); assert.ok(d.wornAt);
  await page.click('[data-do=wear]'); assert.equal((await one(page)).worn.length, 1); await again(page); await page.click('[data-do=wear]'); assert.deepEqual((await one(page)).worn, []);
  await page.click('[data-do=wear]'); await page.click('[data-seg=plan][data-value=evening]'); await page.click('[data-do=shuffle]'); await page.click('[data-do=wear]'); d = await one(page); assert.deepEqual(d.worn.map(w => w.plan), ['work', 'evening']); await page.click('[data-do=wear]'); assert.deepEqual((await one(page)).worn.map(w => w.plan), ['work']); await context.close();
});
test('It writes a few times at most, not at every swipe, and saves when Valet is left', async () => {
  const { page, context } = await wardrobe(); await saved(page); await page.evaluate(() => { window.puts = 0; const put = IDBObjectStore.prototype.put; IDBObjectStore.prototype.put = function (v, k) { if (String(k).startsWith('days/')) { window.puts++; if (this.name !== 'meta' && this.name !== 'outbox') window.wrong = this.name; } return put.call(this, v, k); }; });
  for (let i = 0; i < 9; i++) { await swipe(page); await page.waitForTimeout(40); } assert.equal(await page.evaluate(() => window.puts), 0); await page.evaluate(() => { Object.defineProperty(document, 'hidden', { value: true, configurable: true }); document.dispatchEvent(new Event('visibilitychange')); }); await page.waitForTimeout(200); assert.equal(await page.evaluate(() => window.puts), 2, 'the record and its note for the account'); assert.equal((await read(page))[0][1].swaps.length, 1);
  assert.equal(await page.evaluate(() => window.wrong), undefined); assert.equal(await page.evaluate(() => new Promise(r => { const q = indexedDB.open('valet'); q.onsuccess = () => { r(q.result.version); q.result.close(); }; })), 2, 'the phone’s database is not upgraded for this'); await context.close();
});
test('Days with sample clothes leave no record, no reasons and no question', async () => {
  const { page, context } = await open(app, phone, { now: NOW }); await swipe(page); await page.waitForTimeout(1300); assert.equal(await row(page).count(), 0); await page.click('[data-do=shuffle]'); await page.click('[data-do=wear]'); await page.click('#toast button'); assert.deepEqual(await saved(page), []); await at(page, `${NEXT}T09:00:00`); assert.equal(await asks(page), 0); await context.close();
  const b = await wardrobe({ main: { samples: true } }); await swipe(b.page); assert.deepEqual(await saved(b.page), [], 'samples between their own clothes'); await b.context.close();
});
test('The agent’s pick is told from the rules’ outfits', async () => {
  const cloud = world(); cloud.put('settings', 'home', { value: { name: 'Denver', region: 'Colorado', lat: 39.74, lon: -104.98 } }); cloud.put('settings', 'pick', { value: { day: DAY, at: 1, key: 'home 39.74,-104.98', style: '', temp: 44, rain: 0, picks: { work: [{ ids: ['coat', 'knit', 'trousers', 'loafers'], why: 'x', styled: false }], casual: [], evening: [] } } });
  const { page, context } = await account(cloud); await again(page); await page.waitForTimeout(500); await page.click('[data-do=shuffle]'); const d = await one(page), pick = d.shown.find(o => o.by === 'agent'); assert.deepEqual([pick.ids, pick.n], [['coat', 'knit', 'trousers', 'loafers'], 1]); assert.equal(d.shown.at(-1).by, 'rules'); await context.close();
  const late = world(), b = await account(late); late.put('settings', 'home', { value: { name: 'Denver', region: 'Colorado', lat: 39.74, lon: -104.98 } }); await b.page.click('[data-do=shuffle]'); const mine = await worn(b.page); late.put('settings', 'pick', { value: { ...cloud.live('settings').get('pick').value } }); await b.page.evaluate(() => dispatchEvent(new Event('online'))); await until(async () => (await read(b.page, 'settings')).some(([k]) => k === 'pick'), 'a pick arrives late'); await b.page.waitForTimeout(500);
  assert.deepEqual(await worn(b.page), mine); await b.page.click('[data-do=wear]'); const w = (await one(b.page)).worn[0]; assert.deepEqual([w.by, w.n], ['rules', 2], 'what was on screen before it is still the rules’'); await again(b.page); await b.page.click('[data-do=wear]'); await b.page.click('[data-do=wear]'); assert.equal((await one(b.page)).worn[0].by, 'rules', 'also after opening Valet again'); await b.context.close();
});

test('An outfit that only flashed is no suggestion', async () => {
  const { page, context } = await wardrobe({ main: { hand: null, temp: 85 } }); await page.evaluate(async () => { const { openStore } = await import('./js/store.js'), s = await openStore(() => {}); await s.set('settings', 'home', { value: { name: 'Denver', region: 'Colorado', lat: 39.74, lon: -104.98 } }); localStorage.removeItem('valet-sky'); });
  await context.route(/open-meteo\.com/, async r => { await new Promise(ok => setTimeout(ok, 900)); const time = [DAY, NEXT, '2027-01-06'].flatMap(day => Array.from({ length: 24 }, (_, h) => `${day}T${String(h).padStart(2, '0')}:00`)); await r.fulfill({ status: 200, contentType: 'application/json', headers: { 'access-control-allow-origin': '*' }, body: JSON.stringify({ hourly: { time, apparent_temperature: time.map(() => 30), precipitation_probability: time.map(() => 0) } }) }); });
  await at(page, `${NEXT}T08:00:00`); await page.waitForFunction(() => /30/.test(document.querySelector('.deg').textContent), null, { timeout: 8000 }); await page.waitForTimeout(300); const d = await one(page, NEXT); assert.deepEqual([d.shown.length, d.shown[0].temp, d.temp], [1, 30, 30]); assert.ok(d.shown[0].ids.includes('coat')); await context.close();
  const b = await wardrobe(); await b.page.waitForTimeout(3300); await b.page.click('[data-tab-to=closet]'); assert.equal((await one(b.page)).shown.length, 1, 'one that stood is'); await b.context.close();
});
test('A piece that comes back is no swap, whatever happened in between', async () => {
  const boots = { ...CLOSET.loafers, name: 'Black Boots', kind: 'boots', color: '#222222', warmth: 4, formality: 3 }, { page, context } = await wardrobe({ items: { ...CLOSET, boots } }), first = await worn(page); await swipe(page); await swipe(page, 'shoes'); await swipe(page, 'top', 'ArrowLeft'); let d = await one(page); assert.deepEqual(d.swaps.map(s => s.cat), ['shoes']); assert.deepEqual(d.shown.at(-1).ids, await worn(page)); assert.deepEqual(d.shown.map(o => o.at), d.shown.map(o => o.at).toSorted((a, b) => a - b)); await swipe(page, 'shoes'); d = await one(page); assert.deepEqual([await worn(page), d.swaps], [first, []]);
  const start = first.find(i => CLOSET[i]?.category === 'top'), order = []; while (await topIs(page) !== 'tee') { await swipe(page); order.push(1); } await row(page).first().waitFor({ timeout: 3000 }); await page.click('.doubts [data-why=warm]'); assert.equal((await one(page)).swaps[0].why, 'warm'); for (let i = 0; i < order.length; i++) await swipe(page, 'top', 'ArrowLeft'); assert.equal(await topIs(page), start); assert.deepEqual((await one(page)).swaps, [], 'also after an answer');
  await swipe(page); const to = await topIs(page); await swipe(page, 'shoes'); await swipe(page); d = await one(page); assert.deepEqual(d.swaps.map(s => [s.cat, s.from]).sort(), [['shoes', first.find(i => ['loafers', 'boots'].includes(i))], ['top', start]], 'going on later is still one'); assert.notEqual(d.swaps.find(s => s.cat === 'top').to, to); await context.close();
});
test('Undo of a second log gives the first one back as the rules’', async () => {
  const { page, context } = await wardrobe(); await page.click('[data-do=wear]'); const first = await worn(page); await swipe(page); await page.click('[data-do=wear]'); await page.click('#toast button:has-text("Undo")'); assert.deepEqual((await one(page)).worn.map(w => [w.ids, w.by, w.n]), [[first, 'rules', 1]]); await context.close();
});
test('Just after midnight what is on screen still belongs to the day that is drawn, and the question comes in the morning by itself', async () => {
  const { page, context } = await wardrobe({ now: `${DAY}T23:58:00` }), look = () => page.evaluate(() => document.dispatchEvent(new Event('visibilitychange'))); await context.clock.setFixedTime(new Date(`${NEXT}T00:00:20`)); await swipe(page); await page.click('[data-do=shuffle]'); assert.deepEqual((await saved(page)).map(([k, d]) => [k.slice(0, 10), d.swaps.length, d.shuffles.work]), [[DAY, 1, 1]]);
  await look(); await page.waitForSelector('h1:has-text("Tue")'); assert.equal(await asks(page), 0); await context.clock.setFixedTime(new Date(`${NEXT}T08:00:00`)); await look(); await page.waitForSelector('.wore'); await context.close();
});

/* The reason */
test('After a swap it asks why, once, and goes away by itself', async () => {
  const { page, context, errors } = await wardrobe(); const start = await topIs(page), size = () => page.$eval('.card', e => e.offsetHeight); while (await topIs(page) !== 'tee') await swipe(page); const was = await size(); assert.equal(await row(page).count(), 0, 'not while swiping'); await row(page).first().waitFor({ timeout: 3000 });
  assert.deepEqual(await row(page).allTextContents(), ['Too Warm', 'Too Dressy']); assert.equal(await size(), was, 'nothing moves'); assert.equal(await page.$eval('.why', e => getComputedStyle(e).opacity), '0'); await page.click('.doubts [data-why=warm]'); assert.equal(await row(page).count(), 0);
  let d = await one(page); assert.deepEqual(d.swaps.map(s => [s.from, s.to, s.why]), [[start, 'tee', 'warm']]); await swipe(page); await page.click('[data-do=shuffle]'); await page.waitForTimeout(1300); assert.equal(await row(page).count(), 0, 'they went on'); d = await one(page); assert.equal(d.swaps.length, 2, 'an answer ends the swap'); assert.equal(d.swaps[1].why, undefined);
  while (await topIs(page) !== 'tee') await swipe(page); if (await row(page).first().waitFor({ timeout: 2000 }).then(() => 1, () => 0)) { await page.waitForTimeout(6500); assert.equal(await row(page).count(), 0, 'by itself'); assert.equal(await page.$eval('.why', e => getComputedStyle(e).opacity), '1'); } assert.deepEqual(errors, []); await context.close();
});
test('It never asks after a swipe back to where it was, or when the two pieces are alike', async () => {
  const { page, context } = await wardrobe(); await swipe(page); await swipe(page, 'top', 'ArrowLeft'); await page.waitForTimeout(1500); assert.equal(await row(page).count(), 0); let d = await one(page); assert.deepEqual([d.swaps.length, d.shown.length], [0, 1]);
  await swipe(page); await row(page).first().waitFor({ timeout: 3000 }).catch(() => {}); await swipe(page, 'top', 'ArrowLeft'); assert.equal(await row(page).count(), 0); await page.waitForTimeout(1200); assert.equal(await row(page).count(), 0, 'also when it was asked in between');
  while (await topIs(page) !== 'shirt') await swipe(page); await page.click('[data-do=wear]'); const n = (await one(page)).swaps.length; while (await topIs(page) !== 'twin') await swipe(page); d = await one(page); assert.deepEqual([d.swaps.at(-1).from, d.swaps.at(-1).to, d.swaps.length], ['shirt', 'twin', n + 1]); await page.waitForTimeout(1300); assert.equal(await row(page).count(), 0); await context.close();
});

/* Did you wear this? */
const forgot = async (o = {}) => { const x = await wardrobe(o); await x.page.click('[data-do=shuffle]'); x.last = await worn(x.page); await at(x.page, `${NEXT}T08:00:00`); return x; };
test('A day without a log is asked about once, and Yes logs it for that day', async () => {
  const { page, context, last, errors } = await forgot(); assert.match(await page.innerText('.wore'), /Worn yesterday\?/); assert.equal(await page.locator('.look-back .cloth').count(), last.length); await page.click('[data-do=wore-yes]'); await page.waitForSelector('#toast:has-text("Logged for yesterday")'); assert.equal(await asks(page), 0);
  const w = await read(page, 'wears'); assert.deepEqual(w.map(([k, v]) => [k, v.ids, v.plan]), [[DAY, last, 'work']]); assert.equal(new Date(w[0][1].at).toDateString(), new Date(NOW).toDateString()); let d = await one(page); assert.deepEqual([d.asked, d.notWorn, d.worn[0].ids, d.worn[0].by, d.worn[0].n], [true, undefined, last, 'rules', 2]); await page.click('[data-tab-to=closet]'); await page.click(`.piece[data-item=${last[0]}]`); assert.match(await page.innerText('dialog'), /last on Jan 4/); await page.click('dialog [data-do=close]'); await page.click('[data-tab-to=today]');
  assert.equal(await page.innerText('[data-do=wear]'), 'Wear Today', 'today is still open'); await again(page); assert.equal(await asks(page), 0); assert.deepEqual(errors, []); await context.close();
});
test('Undo takes the answer back, and it may be asked again', async () => {
  const { page, context } = await forgot(); for (const b of ['wore-yes', 'wore-no']) { await page.click(`[data-do=${b}]`); await page.click('#toast button:has-text("Undo")'); await page.waitForSelector('.wore'); await page.waitForTimeout(200); const d = await one(page); assert.deepEqual([d.asked, d.notWorn, d.worn, await read(page, 'wears')], [undefined, undefined, [], []]); } await again(page); assert.equal(await asks(page), 1); await context.close();
});
test('No, and closing the question, are answers too', async () => {
  const { page, context } = await forgot(); await page.click('[data-do=wore-no]'); const d = await one(page); assert.deepEqual([d.asked, d.notWorn], [true, true]); await again(page); assert.equal(await asks(page), 0); assert.deepEqual(await read(page, 'wears'), []); await context.close();
  const b = await forgot(); await b.page.click('.look-back'); await b.page.waitForSelector('dialog .last'); await b.page.click('dialog [data-do=close]'); await b.page.waitForTimeout(200); assert.equal(await asks(b.page), 0); const e = await one(b.page); assert.deepEqual([e.asked, e.notWorn], [true, undefined]); await again(b.page); assert.equal(await asks(b.page), 0); await b.context.close();
  const c = await forgot(); await c.page.click('.look-back'); await c.page.click('dialog [data-do=wore-yes]'); await c.page.waitForSelector('#toast:has-text("Logged")'); assert.equal((await read(c.page, 'wears'))[0][0], DAY); await c.context.close();
});
test('Nothing is asked when it was logged, too long ago, in the night, or when a piece is gone', async () => {
  const a = await wardrobe(); await a.page.click('[data-do=wear]'); await at(a.page, `${NEXT}T08:00:00`); assert.equal(await asks(a.page), 0); await a.context.close();
  const b = await forgot(); await at(b.page, `${NEXT}T02:00:00`); assert.equal(await asks(b.page), 0, 'still last night'); await at(b.page, '2027-01-07T08:00:00'); assert.match(await b.page.innerText('.wore'), /Worn on Tuesday\?/, 'the last day it was open'); await at(b.page, '2027-01-19T08:00:00'); assert.equal(await asks(b.page), 0); await b.context.close();
  const c = await forgot(); await c.page.click('[data-tab-to=closet]'); await c.page.click(`.piece[data-item=${c.last[1]}]`); await c.page.click('[data-do=delete]'); await c.page.click('[data-tab-to=today]'); assert.equal(await asks(c.page), 0); await c.context.close();
});
const LISBON = { name: 'Lisbon', region: 'Portugal', lat: 38.72, lon: -9.14 }, TRIP = { place: 'Lisbon', city: LISBON, start: '2027-01-03', days: 4, type: 'leisure', temp: 44, looks: [], ids: ['knit', 'tee', 'shirt', 'trousers', 'coat', 'loafers'], packed: { knit: true, tee: true, shirt: true, trousers: true, coat: true, loafers: true }, in: '2027-01-02T20:00:00Z', weather: { at: 1, days: {} } };
test('On a trip, a top that was worn after all is out for the rest of it, and the suitcase line waits', async () => {
  const { page, context, last } = await forgot({ trips: { t: TRIP } }); const top = last.find(i => CLOSET[i].category === 'top'); assert.deepEqual((await saved(page)).at(-1)[1].place, { id: 't', type: 'leisure' }); await page.click('[data-do=wore-yes]'); await page.waitForSelector('.case:has-text("Lisbon suitcase")'); for (let i = 0; i < 12; i++) { assert.ok(!(await worn(page)).includes(top)); await page.click('[data-do=shuffle]'); } await context.close();
});
test('Unpacking comes first, and what was worn on that trip then goes to the wash', async () => {
  const { page, context, last } = await forgot({ trips: { t: { ...TRIP, days: 2 } } }); assert.match(await page.innerText('.case'), /Back from Lisbon/); assert.equal(await asks(page), 0, 'it waits its turn'); await page.click('[data-do=unpack]'); await page.waitForSelector('.wore'); const wash = async () => (await read(page, 'items')).filter(([, i]) => i.laundry).map(([id]) => id).sort(); assert.deepEqual(await wash(), []);
  await page.click('[data-do=wore-yes]'); await page.waitForTimeout(300); const gone = last.filter(i => ['top', 'bottom'].includes(CLOSET[i].category)).sort(); assert.deepEqual(await wash(), gone); for (const i of gone) assert.ok(!(await worn(page)).includes(i)); await page.click('#toast button'); await page.waitForTimeout(300); assert.deepEqual(await wash(), []); await context.close();
});

test('Dressed from home after unpacking on the last day, nothing goes to the wash', async () => {
  const { page, context } = await forgot({ now: `${DAY}T19:00:00`, trips: { t: { ...TRIP, days: 2, home: `${DAY}T12:00:00Z` } } }); await page.click('[data-do=wore-yes]'); await page.waitForTimeout(300); assert.deepEqual((await read(page, 'items')).filter(([, i]) => i.laundry), []); assert.equal((await read(page, 'wears')).length, 1); await context.close();
});

/* The account */
test('A late Yes never replaces what was logged on another phone', async () => {
  const cloud = world(), a = await account(cloud), b = await account(cloud); await saved(b.page); await until(() => cloud.live('days').size, 'sent'); await b.page.waitForTimeout(1200); await a.page.click('[data-do=shuffle]'); await a.page.click('[data-do=wear]'); await until(() => cloud.live('wears').size, 'logged'); const real = cloud.live('wears').get(DAY).ids; cloud.fail('offline');
  await b.context.clock.setFixedTime(new Date(`${NEXT}T08:00:00`)); await b.page.evaluate(() => document.dispatchEvent(new Event('visibilitychange'))); await b.page.waitForSelector('h1:has-text("Tue")'); await b.page.waitForTimeout(800); assert.equal(await asks(b.page), 0, 'not before the account was read today');
  const other = real.map(i => i === 'jeans' ? 'trousers' : 'jeans').slice(0, 2); await b.page.evaluate(async ([day, ids]) => { const { openStore } = await import('./js/store.js'), s = await openStore(() => {}); await s.set('wears', day, { ids, plan: 'work', at: 'x', late: true }); }, [DAY, other]); // an answer that was given all the same, before the other phone's log was known
  cloud.fix(); await b.page.evaluate(() => dispatchEvent(new Event('online'))); await until(async () => (await read(b.page, 'wears'))[0][1].ids.join() === real.join(), 'the real one wins here'); await b.page.waitForTimeout(1500); assert.deepEqual(cloud.live('wears').get(DAY).ids, real); assert.equal(await asks(b.page), 0); await a.context.close(); await b.context.close();
});
test('Two phones on the same day keep both sides, whoever sends last', async () => {
  const cloud = world(), a = await account(cloud), b = await account(cloud); cloud.fail('offline');
  await a.page.click('[data-do=shuffle]'); await b.page.click('[data-do=shuffle]'); await b.page.click('[data-do=shuffle]'); await b.page.click('[data-do=wear]'); for (const x of [a, b]) await saved(x.page); cloud.fix(); for (const x of [a, b]) await x.page.evaluate(() => dispatchEvent(new Event('online')));
  await until(() => cloud.live('days').size === 2 && [...cloud.live('days').values()].some(d => d.worn.length), 'both are there'); const d = days.whole(cloud.live('days'), DAY); assert.deepEqual([d.shuffles, d.worn.length], [{ work: 3 }, 1]);
  await a.page.evaluate(() => dispatchEvent(new Event('online'))); await until(async () => (await read(a.page)).length === 2, 'each phone knows the other’s'); const n = cloud.log.filter(l => /^POST \/rest/.test(l)).length; await a.page.waitForTimeout(1500); assert.equal(cloud.log.filter(l => /^POST \/rest/.test(l)).length, n, 'and they don’t send each other’s back and forth');
  for (const x of [a, b]) await at(x.page, `${NEXT}T08:00:00`); await a.page.waitForTimeout(800); assert.equal(await asks(a.page), 0, 'the other phone logged it'); await a.context.close(); await b.context.close();
});
test('A question answered on one phone isn’t asked on the other', async () => {
  const cloud = world(), a = await account(cloud), b = await account(cloud); await saved(a.page); await until(() => cloud.live('days').size, 'sent'); for (const x of [a, b]) await at(x.page, `${NEXT}T08:00:00`); await a.page.waitForSelector('.wore'); await b.page.waitForSelector('.wore'); await a.page.click('[data-do=wore-no]'); await until(() => days.whole(cloud.live('days'), DAY).asked, 'answered'); await b.page.evaluate(() => dispatchEvent(new Event('online'))); await b.page.waitForFunction(() => !document.querySelector('.wore'), null, { timeout: 8000 }); await a.context.close(); await b.context.close();
});
test('A database that doesn’t take the new kind yet holds up nothing, and gets the days later', async () => {
  const cloud = world({ kinds: ['items', 'wears', 'trips', 'settings'] }), { page, context, errors } = await account(cloud), posts = () => cloud.log.filter(l => /^POST \/rest/.test(l)).length; await page.click('[data-do=shuffle]'); await saved(page); await page.click('[data-do=wear]'); await saved(page);
  await until(() => cloud.live('wears').size === 1, 'the wear arrives'); await page.waitForTimeout(1500); await page.click('[data-tab-to=settings]'); assert.match(await page.textContent('#sync-line'), /Everything is saved/); const n = posts(); await page.click('[data-tab-to=today]'); await page.click('[data-do=shuffle]'); await saved(page); await page.waitForTimeout(1500); assert.equal(posts(), n, 'it isn’t asked again and again'); assert.equal(cloud.live('days').size, 0);
  await page.evaluate(async () => { const { openStore } = await import('./js/store.js'), s = await openStore(() => {}); await s.remove('items', 'twin'); }); await page.evaluate(() => dispatchEvent(new Event('online'))); await until(() => !cloud.live('items').has('twin'), 'other records still go');
  cloud.allow('days'); await again(page); await until(() => cloud.live('days').size === 1, 'once it is allowed, the day arrives'); assert.equal([...cloud.live('days').values()][0].worn.length, 1); assert.deepEqual(errors, []); await context.close();
});
test('A kind of record from a newer version is ignored', async () => {
  const cloud = world(); cloud.put('dreams', 'x', { a: 1 }); const { page, context, errors } = await account(cloud); assert.ok(await topIs(page)); assert.deepEqual(errors, []); assert.equal(await page.evaluate(async () => { const { openStore } = await import('./js/store.js'), seen = []; await openStore(n => seen.push(n)); return seen.includes('dreams'); }), false); await context.close();
});
test('The day doesn’t reach the model that picks the outfit', async () => {
  const cloud = world(); cloud.put('settings', 'home', { value: { name: 'Denver', region: 'Colorado', lat: 39.74, lon: -104.98 } }); cloud.stylist.now = NOW; cloud.stylist.answer = clothes => ({ work: [{ pieces: clothes.map(c => c.n).slice(0, 0) }] }); await cloud.actions.pick({ day: DAY }).catch(() => {}); const without = cloud.stylist.asked[0].text; cloud.stylist.busy.clear();
  cloud.put('days', `${DAY}.ab12cd34`, { day: DAY, had: ['DREAMS'], shown: [{ at: 1, plan: 'work', ids: ['shirt', 'jeans'], by: 'rules' }] }); await cloud.actions.pick({ day: DAY }).catch(() => {}); assert.equal(cloud.stylist.asked.length, 2); assert.equal(cloud.stylist.asked[1].text, without); assert.doesNotMatch(JSON.stringify(cloud.stylist.asked[1].parts), /DREAMS/);
});
test('A backup holds the days, and brings them back', async () => {
  const { page, context } = await wardrobe(); await page.evaluate(async () => { const { openStore } = await import('./js/store.js'), s = await openStore(() => {}); for (let n = 1; n < 21; n++) await s.set('days', `2026-11-${String(n).padStart(2, '0')}.ab12cd34`, { day: `2026-11-${String(n).padStart(2, '0')}`, temp: n }); }); await again(page); await page.click('[data-do=shuffle]');
  assert.ok((await read(page)).length <= 14, 'only the last ones are kept in memory'); await page.click('[data-tab-to=settings]'); const [file] = await Promise.all([page.waitForEvent('download'), page.click('[data-do=export]')]), path = await file.path(); const { readFile } = await import('node:fs/promises'), text = await readFile(path, 'utf8'), out = JSON.parse(text); assert.equal(out.days.length, 21); assert.equal(out.days.find(([k]) => k.startsWith(DAY))[1].shuffles.work, 1, 'today is in it too'); await context.close();
  const b = await open(app, phone, { now: NOW }); out.days.push(['nonsense', {}], [`${'2026-10-01'}.x`, 'nonsense']); await b.page.setInputFiles('#backup-file', { name: 'b.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify(out)) }); await b.page.waitForSelector('#toast:has-text("Backup restored")'); const every = await b.page.evaluate(async () => { const { openStore } = await import('./js/store.js'); return (await openStore(() => {})).every('days'); }); assert.equal(every.filter(([k]) => /2026-11/.test(k)).length, 20); assert.ok(!every.some(([k]) => k === 'nonsense')); await b.context.close();
});
test('My Style says when a change counts', async () => {
  const { page, context } = await open(app, phone, { connected: true }); await page.click('[data-tab-to=settings]'); await page.click('[data-do=my-style]'); assert.match(await page.innerText('#style-note'), /After three picks in one day, a change counts from the next morning/); await context.close();
});

/* Every pose */
const boxes = (page, selector) => page.$$eval(selector, els => els.filter(e => e.checkVisibility() && !e.closest('[hidden]')).map(e => { const r = e.getBoundingClientRect(); return { name: (e.getAttribute('aria-label') || e.textContent).trim().slice(0, 40), x: r.left, y: r.top, r: r.right, b: r.bottom, w: r.width, h: r.height, spill: e.scrollWidth > e.clientWidth + 1 }; }));
const hits = (a, b, by = 1) => a.x < b.r - by && a.r > b.x + by && a.y < b.b - by && a.b > b.y + by;
const reach = async (page, sel, where) => assert.ok(await page.evaluate(s => { const e = document.querySelector(s), r = e.getBoundingClientRect(), t = document.elementFromPoint((r.left + r.right) / 2, (r.top + r.bottom) / 2); return e === t || e.contains(t); }, sel), `${where}: something covers ${sel}`);
for (const [name, pose] of Object.entries(POSES)) test(`The question and the reasons fit: ${name}`, async () => {
  const { page, context, errors } = await wardrobe({ pose }); await at(page, '2027-01-07T08:00:00'); await page.evaluate(() => { document.querySelector('.look-back > span').textContent = 'Worn on Wednesday?'; }); // the longest day
  for (const size of ['100%', '150%']) {
    await page.evaluate(s => { document.documentElement.style.fontSize = s; dispatchEvent(new Event('resize')); scrollTo(0, 0); }, size); await page.waitForTimeout(120); const where = `${name}, ${size}`, [card] = await boxes(page, '.card'), [deg] = await boxes(page, '.deg'), buttons = await boxes(page, '.card button'), dock = await boxes(page, '.dock > *');
    assert.ok(!hits(card, deg), `${where}: the card covers the temperature`); for (const b of buttons) { assert.ok(b.x >= card.x && b.r <= card.r + 1 && b.b <= pose.h - (pose.bottom || 0) + 1 && b.y >= 0, `${where}: "${b.name}" is out of place`); assert.ok(b.w >= 43.5 && b.h >= 43.5, `${where}: "${b.name}" is too small`); assert.ok(!b.spill || !/^(Yes|No|Did you)/.test(b.name), `${where}: "${b.name}" spills`); for (const d of dock) assert.ok(!hits(b, d), `${where}: the tabs cover "${b.name}"`); for (const o of buttons) if (o !== b && o.name !== b.name) assert.ok(!hits(o, b), `${where}: "${b.name}" and "${o.name}" overlap`); }
    assert.ok(await page.$eval('.look-back > span', e => e.scrollHeight <= e.clientHeight * 1.3 && e.scrollWidth <= e.clientWidth + 1), `${where}: the question is cut off`); for (const s of ['[data-do=wore-yes]', '.look-back', '[data-do=wear]']) await reach(page, s, where);
  }
  await page.evaluate(() => { document.documentElement.style.fontSize = ''; }); await page.click('.look-back'); await page.waitForTimeout(150); for (const s of ['wore-yes', 'wore-no']) { const [b] = await boxes(page, `dialog [data-do=${s}]`); assert.ok(b.y >= 0 && b.b <= pose.h - (pose.bottom || 0) + 1, `${name}: ${s} needs scrolling`); await reach(page, `dialog [data-do=${s}]`, name); }
  await page.click('dialog [data-do=wore-no]'); await page.waitForSelector('#toast.on'); const [toast] = await boxes(page, '#toast'); for (const b of await boxes(page, '.card button')) assert.ok(!hits(toast, b), `${name}: the message covers "${b.name}"`); await page.click('[data-do=wear]'); await page.waitForSelector('#toast:has-text("Logged for today")'); const [t2] = await boxes(page, '#toast'); for (const b of await boxes(page, '.card button')) assert.ok(!hits(t2, b), `${name}: "Logged for today" covers "${b.name}"`); await page.click('#toast button');
  const places = async () => boxes(page, '.hero .cloth, .card, .acts button, .seg button'); if (await topIs(page) === 'tee') await page.click('[data-do=shuffle]'); await page.evaluate(() => document.querySelector('.why').textContent = 'Blue. Right.'); const was = (await places()).map(b => [b.x, b.y, b.w, b.h]);
  for (const size of ['', '150%']) {
    await page.evaluate(s => { document.documentElement.style.fontSize = s; }, size); if (await topIs(page) === 'tee') await page.click('[data-do=shuffle]'); while (await topIs(page) !== 'tee') await swipe(page); await row(page).first().waitFor({ timeout: 3000 }); assert.ok(await row(page).count() >= 1); const where = `${name}, reasons ${size}`;
    const [card] = await boxes(page, '.card'), rest = await boxes(page, '.acts button, .seg button, .hero .cloth'); for (const b of await boxes(page, '.doubts button')) { assert.ok(b.x >= card.x && b.r <= card.r && !b.spill, `${where}: "${b.name}" doesn’t fit`); assert.ok(b.w >= 43.5 && b.h >= 43.5, `${where}: "${b.name}" is too small`); for (const o of rest) if (!/^(Layer|Top|Bottom|Shoes):/.test(o.name)) assert.ok(!hits(o, b), `${where}: "${b.name}" covers "${o.name}"`); }
    for (const c of (await boxes(page, '.hero .cloth'))) for (const b of await boxes(page, '.doubts button')) assert.ok(b.y >= card.y, `${where}: above the card, over ${c.name}`); await reach(page, '[data-do=wear]', where);
  }
  assert.equal(was.length > 0, true); assert.deepEqual(errors, []); await context.close();
});
