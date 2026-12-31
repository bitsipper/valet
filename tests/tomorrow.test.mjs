// Items 12 to 14: Today can look at tomorrow, with tomorrow's forecast, and what is chosen there is what Today shows the next day.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { start, open, POSES, mild } from './helpers.mjs';
import { makeCloud } from './cloud.mjs';

const DAY = '2027-01-04', NEXT = '2027-01-05', LAST = '2027-01-06', SLOT = 'planned1', EVE = `${DAY}T20:00:00`, MORNING = `${NEXT}T07:30:00`, phone = POSES['closed, app'], EMAIL = 'sam@example.com', PASS = 'long enough 1';
const DENVER = { name: 'Denver', region: 'Colorado', lat: 39.74, lon: -104.98 }, LISBON = { name: 'Lisbon', region: 'Portugal', lat: 38.72, lon: -9.14 };
const CLOSET = Object.fromEntries([
  ['shirt', 'White Oxford Shirt', 'top', 'shirt', '#f4f4f1', 2, 4], ['knit', 'Navy Merino Sweater', 'top', 'knit', '#22304f', 3, 3], ['tee', 'Black Tee', 'top', 'tee', '#232326', 1, 2], ['twin', 'Blue Oxford Shirt', 'top', 'shirt', '#dfe9f5', 2, 4],
  ['jeans', 'Indigo Jeans', 'bottom', 'jeans', '#2c3e63', 3, 2], ['trousers', 'Charcoal Trousers', 'bottom', 'trousers', '#3b3d42', 3, 4], ['shorts', 'Khaki Shorts', 'bottom', 'shorts', '#cfc3a9', 1, 2], ['coat', 'Camel Coat', 'layer', 'coat', '#b98d5a', 5, 4], ['loafers', 'Brown Loafers', 'shoes', 'loafers', '#6d4128', 2, 4],
].map(([id, name, category, kind, color, warmth, formality], n) => [id, { name, brand: '', category, kind, color, pattern: '', warmth, formality, typed: true, added: `2026-12-${10 + n}` }]));
const forecast = (today, next, more = {}) => ({ ...mild(), days: { [DAY]: today, [NEXT]: next }, on(d) { return { rain: 0, ...(typeof this.days[d] === 'number' ? { temp: this.days[d] } : this.days[d] || { temp: 58 }) }; }, ...more });

let app; before(async () => { app = await start(); }); after(() => app.stop());
const until = async (fn, what) => { for (let i = 0; i < 100; i++) { if (await fn()) return; await new Promise(r => setTimeout(r, 100)); } assert.fail(what); };
const read = (page, name) => page.evaluate(async name => { const { openStore } = await import('./js/store.js'), out = {}; await openStore((n, m) => { out[n] = [...m]; }); return Object.fromEntries(out[name] || []); }, name);
const put = (page, records) => page.evaluate(async l => { const { openStore } = await import('./js/store.js'), s = await openStore(() => {}); for (const [n, id, v] of l) await s.set(n, id, v); }, records);
const leave = async page => { await page.evaluate(() => { dispatchEvent(new Event('pagehide')); }); await page.waitForTimeout(150); };
const ready = async page => { await page.waitForSelector('body[data-ready] .hero img, .empty'); await page.waitForTimeout(350); }, again = async page => { await leave(page); await page.reload(); await ready(page); };
const at = async (page, time) => { await leave(page); await page.context().clock.setFixedTime(new Date(time)); await page.reload(); await ready(page); };
const worn = page => page.$$eval('.hero .cloth', e => e.map(x => x.dataset.item)), sorted = async page => (await worn(page)).sort(), topOf = async page => (await worn(page)).find(i => CLOSET[i].category === 'top');
const flip = async page => { await page.click('[data-do=day]'); await page.waitForTimeout(350); }, main = page => page.innerText('[data-do=wear]'), why = page => page.innerText('.why'), deg = async page => parseInt(await page.innerText('.deg')), swipe = async (page, cat = 'top') => { await page.focus(`.hero .${cat}`); await page.keyboard.press('ArrowRight'); };
const slide = async (page, temp) => { await page.click('.deg'); await page.$eval('#temp', (t, v) => { t.value = v; t.dispatchEvent(new Event('input', { bubbles: true })); }, temp); await page.click('dialog [data-do=close]'); await page.waitForTimeout(250); };
async function evening({ sky = forecast(44, 40), home = DENVER, items = CLOSET, more = [], main: m, pose = phone, now = EVE, ...o } = {}) { // a phone at 8 PM with these clothes and no account
  const x = await open(app, pose, { now, sky, ...o }); await put(x.page, [...Object.entries(items).map(([id, i]) => ['items', id, i]), ['settings', 'homeAsked', { value: true }], ...(home ? [['settings', 'home', { value: home }]] : []), ['settings', 'main', { samples: false, temp: 50, plan: 'work', ...m }], ...more]);
  await x.page.reload(); await ready(x.page); return { ...x, sky };
}

/* 12: the choice, and its forecast */
test('Tomorrow has its own forecast, from 8 to 8 at home, and it changes the outfit', async () => {
  const { page, context, sky, errors } = await evening({ sky: forecast(38, 84) }); assert.equal(await deg(page), 38); assert.equal(await page.locator('.hero .layer').count(), 1); const now = await worn(page);
  await flip(page); assert.equal(await deg(page), 84); assert.equal(await page.locator('.hero .layer').count(), 0, 'no coat at 84°'); assert.notDeepEqual(await worn(page), now); assert.match(await page.innerText('.lead h1'), /Tomorrow,\s+Jan 5/); assert.match(await page.innerText('.hello'), /Much warmer/); assert.equal(await main(page), 'Wear Tomorrow');
  const url = sky.calls.at(-1).searchParams; assert.deepEqual([url.get('end_date'), url.get('latitude'), url.get('longitude')], [NEXT, '39.74', '-104.98']); // the stand-in is 30° colder outside 8 AM to 8 PM
  await flip(page); assert.equal(await deg(page), 38); assert.deepEqual(await worn(page), now); assert.match(await page.innerText('.lead h1'), /Mon,\s+Jan 4/); assert.deepEqual(errors, []); await context.close();
});
test('Rain is said when it is likely, and not otherwise', async () => {
  for (const [rain, says] of [[70, /^Rain likely/], [20, /^A cool day/]]) { const { page, context } = await evening({ sky: forecast(60, { temp: 58, rain }) }); await flip(page); assert.match(await page.innerText('.hello'), says); assert.doesNotMatch(await page.innerText('.hello'), /today/); await context.close(); }
});
test('Where the phone is comes first when that is allowed, but on the last day of a trip it is home', async () => {
  const o = { permissions: ['geolocation'], geolocation: { latitude: 47.6, longitude: -122.3 }, main: { geo: true } }, a = await evening(o); await flip(a.page); assert.equal(a.sky.calls.at(-1).searchParams.get('latitude'), '47.6'); await a.context.close();
  const b = await evening({ ...o, more: [['trips', 't', { place: 'Lisbon', city: LISBON, start: '2027-01-03', days: 2, type: 'business', ids: ['knit', 'jeans', 'coat'], packed: { knit: true, jeans: true, coat: true }, in: 'x', looks: [], weather: { at: 1, days: {} } }]] }); await flip(b.page); assert.deepEqual([b.sky.calls.at(-1).searchParams.get('latitude'), b.sky.calls.at(-1).searchParams.get('end_date')], ['39.74', NEXT]); assert.ok(!(await worn(b.page)).includes('coat'), 'what is still in the suitcase isn’t at home'); await b.context.close();
});
test('The forecast is asked for once, not at every look', async () => {
  const { page, context, sky } = await evening(); await flip(page); const n = sky.calls.length; for (let i = 0; i < 4; i++) await flip(page); assert.equal(sky.calls.length, n); await context.close();
});

/* 13: without a forecast */
for (const [line, o] of [['no connection', { sky: forecast(44, 40, { down: true }) }], ['no home city and no location', { home: null }]]) test(`Without a forecast it says so, and the slider works: ${line}`, async () => {
  const { page, context, sky, errors } = await evening(o); await flip(page); assert.match(await page.innerText('.case'), /No forecast for tomorrow/); assert.match(await page.innerText('.hello'), /If it’s like today/); const before = await worn(page), today = await deg(page); assert.ok(before.length > 1, 'there is an outfit anyway');
  await page.click('.case [data-do=weather]'); assert.equal(await page.innerText('#sheet-title'), 'Weather Tomorrow'); await page.click('dialog [data-do=close]'); await slide(page, 88); assert.equal(await deg(page), 88); assert.notDeepEqual(await worn(page), before); assert.equal(await page.locator('.hero .layer').count(), 0); assert.equal(await page.locator('.case').count(), 0, 'nothing to complain about any more');
  await page.click('.deg'); await page.click('dialog [data-do=locate]'); await page.waitForSelector('#toast:has-text("Couldn’t get your weather")'); await page.click('dialog [data-do=close]'); assert.equal(await deg(page), 88);
  await flip(page); assert.equal(await deg(page), today, 'today keeps its own'); await again(page); assert.equal(await deg(page), today); sky.down = false; await flip(page); assert.equal(await deg(page), 88, 'set by hand, it stays'); assert.deepEqual(errors, []); await context.close();
});
test('Use My Location brings tomorrow’s forecast, in place of a temperature set by hand', async () => {
  const { page, context, sky } = await evening({ home: null, permissions: ['geolocation'], geolocation: { latitude: 47.6, longitude: -122.3 }, sky: forecast(44, 71) }); await flip(page); await slide(page, 20); await page.click('.deg'); await page.click('dialog [data-do=locate]'); await page.waitForFunction(() => document.querySelector('#t-out').textContent === '71'); await page.click('dialog [data-do=close]'); await page.waitForTimeout(200); assert.equal(await deg(page), 71); assert.equal(sky.calls.at(-1).searchParams.get('end_date'), NEXT); await flip(page); assert.equal((await read(page, 'settings')).main.geo, true); await context.close();
});

/* 14: what was chosen is there the next day */
test('An outfit chosen for tomorrow is what Today shows the next day, with its occasion', async () => {
  const { page, context, errors } = await evening(); await flip(page); await page.click('[data-seg=plan][data-value=evening]'); await swipe(page); await swipe(page); const mine = await sorted(page); await page.click('[data-do=wear]'); await page.waitForSelector('#toast:has-text("Saved for tomorrow")'); assert.equal(await main(page), 'Planned');
  const { [SLOT]: planned, main: settings } = await read(page, 'settings'); assert.deepEqual([planned.value.day, planned.value.plan, planned.value.temp, planned.value.ids.toSorted()], [NEXT, 'evening', 40, mine]); assert.equal(settings.plan, 'work', 'today keeps its occasion');
  await again(page); assert.equal(await page.getAttribute('[data-value=work]', 'aria-pressed'), 'true'); await flip(page); assert.deepEqual(await sorted(page), mine); assert.equal(await main(page), 'Planned');
  await at(page, MORNING); assert.match(await page.innerText('.lead h1'), /Tue,\s+Jan 5/); assert.deepEqual(await sorted(page), mine); assert.equal(await page.getAttribute('[data-value=evening]', 'aria-pressed'), 'true'); assert.match(await why(page), /^You chose this yesterday/); assert.equal(await main(page), 'Wear Today');
  await page.click('[data-do=wear]'); await leave(page); const d = Object.entries(await read(page, 'days')).find(([k]) => k.startsWith(NEXT))[1]; assert.deepEqual([d.shown[0].by, d.shown[0].ids.toSorted(), d.worn[0].by], ['planned', mine, 'planned'], 'the record says who chose it'); await page.click('[data-do=shuffle]'); assert.doesNotMatch(await why(page), /yesterday/);
  await at(page, '2027-01-06T08:00:00'); assert.doesNotMatch(await why(page), /yesterday/, 'for one day only'); assert.deepEqual(errors, []); await context.close();
});
test('It comes ahead of the morning pick, on every phone, and nothing is asked of Gemini for tomorrow', async () => {
  const cloud = makeCloud(); cloud.addOwner(EMAIL, PASS); for (const [id, i] of Object.entries(CLOSET)) cloud.put('items', id, i); cloud.put('settings', 'main', { samples: false, temp: 44, plan: 'work' }); cloud.put('settings', 'home', { value: DENVER }); cloud.put('settings', 'styleDraft', { value: 'x' });
  const pick = (day, ids) => ({ day, at: 1, key: 'home 39.74,-104.98', style: '', temp: 40, rain: 0, picks: { work: [{ ids, why: 'Reasons.', styled: false }], casual: [], evening: [] } }); cloud.put('settings', 'pick', { value: pick(DAY, ['coat', 'knit', 'trousers', 'loafers']) });
  const phones = []; for (let i = 0; i < 2; i++) { const x = await open(app, phone, { now: EVE, sky: forecast(44, 40) }); await cloud.attach(x.context); phones.push(x); const { page } = x; await page.click('[data-tab-to=settings]'); await page.click('.settings [data-do=sign-in]'); await page.fill('#s-email', EMAIL); await page.fill('#s-pass', PASS); await page.click('[data-do=sign-go]'); await page.waitForFunction(() => /Everything is saved/.test(document.querySelector('#sync-line')?.textContent), null, { timeout: 15000 }); await page.click('[data-tab-to=today]'); await ready(page); }
  const [{ page }, { page: other }] = phones, asked = () => cloud.log.filter(l => /functions/.test(l)).length, n = asked(); assert.match(await why(page), /^Today’s pick/); await flip(page); assert.doesNotMatch(await why(page), /pick/); await swipe(page); await swipe(page); const mine = await sorted(page); await page.click('[data-do=wear]'); await until(() => cloud.live('settings').get(SLOT)?.value, 'it reaches the account'); await page.waitForTimeout(500); assert.equal(asked(), n); assert.equal(cloud.stylist.asked.length, 0);
  cloud.put('settings', 'pick', { value: pick(NEXT, ['coat', 'twin', 'trousers', 'loafers']) }); await other.evaluate(() => dispatchEvent(new Event('online'))); await until(async () => (await read(other, 'settings'))[SLOT], 'and the other phone'); await at(other, MORNING); assert.deepEqual(await sorted(other), mine); assert.match(await why(other), /^You chose this yesterday/); await other.click('[data-do=shuffle]'); assert.match(await why(other), /^Today’s pick/, 'the pick waits behind Shuffle'); for (const x of phones) await x.context.close();
});
test('It can be taken back: the button again, Undo, and choosing another', async () => {
  const { page, context } = await evening(), planned = async () => (await read(page, 'settings'))[SLOT]?.value ?? null; await flip(page); await page.click('[data-do=wear]'); await page.click('[data-do=wear]'); assert.equal(await main(page), 'Wear Tomorrow'); await page.waitForTimeout(100); assert.equal(await planned(), null);
  const first = await sorted(page); await page.click('[data-do=wear]'); await page.click('[data-do=shuffle]'); assert.equal(await main(page), 'Wear Tomorrow'); await page.click('[data-do=wear]'); await page.waitForSelector('#toast:has-text("Changed for tomorrow")'); assert.notDeepEqual((await planned()).ids.toSorted(), first); await page.click('#toast button'); await page.waitForTimeout(100); assert.deepEqual((await planned()).ids.toSorted(), first);
  await flip(page); await flip(page); assert.deepEqual(await sorted(page), first); assert.equal(await main(page), 'Planned'); await page.click('[data-do=wear]'); await at(page, MORNING); assert.doesNotMatch(await why(page), /yesterday|chose/); await context.close();
});
const chose = async (o = {}) => { const x = await evening(o); await flip(x.page); await swipe(x.page); x.mine = await sorted(x.page); await x.page.click('[data-do=wear]'); await x.page.waitForTimeout(100); return x; };
test('A piece in the wash or gone from the closet: it says so and suggests another', async () => {
  const { page, context, mine } = await chose(), top = mine.find(i => CLOSET[i].category === 'top'); await put(page, [['items', top, { ...CLOSET[top], laundry: true }]]); await at(page, MORNING); assert.ok(!(await worn(page)).includes(top)); assert.equal((await worn(page)).length, 4); assert.match(await why(page), new RegExp(`^Not the one you chose\\s*In the wash: ${CLOSET[top].name}\\.`));
  await page.click('[data-do=shuffle]'); assert.doesNotMatch(await why(page), /chose/); await put(page, [['items', top, CLOSET[top]]]); await again(page); assert.deepEqual(await sorted(page), mine, 'clean again in time'); await page.evaluate(async id => { const { openStore } = await import('./js/store.js'); await (await openStore(() => {})).remove('items', id); }, top); await again(page); assert.match(await why(page), /has left your closet/); await context.close();
});
test('Weather that moved too far: it says so. A bold choice in the weather it was made for stays', async () => {
  const { page, context, mine, sky } = await chose(); sky.days[NEXT] = 88; await at(page, MORNING); await page.waitForTimeout(400); assert.notDeepEqual(await sorted(page), mine); assert.match(await why(page), /^Not the one you chose\s*The weather went from 40° to 88°\./); await context.close();
  const b = await evening(); await flip(b.page); while (!(await worn(b.page)).includes('shorts')) await swipe(b.page, 'bottom'); const bold = await sorted(b.page); await b.page.click('[data-do=wear]'); b.sky.days[NEXT] = 42; await at(b.page, MORNING); await b.page.waitForTimeout(400); assert.deepEqual(await sorted(b.page), bold); assert.match(await why(b.page), /^You chose this/); await b.context.close();
});
test('With no connection the next day, it is judged by the weather it was chosen for', async () => {
  const { page, context, mine, sky } = await chose({ sky: forecast(80, 36) }); sky.down = true; await at(page, MORNING); assert.deepEqual(await sorted(page), mine); assert.equal(await deg(page), 36); await context.close();
});

test('Choosing for the day after leaves today’s choice alone, also with Undo, and “Worn yesterday?” asks about what was chosen', async () => {
  const { page, context, mine, sky } = await chose(); sky.days[LAST] = 41; await at(page, `${NEXT}T19:00:00`); assert.deepEqual(await sorted(page), mine); await page.waitForTimeout(3200); await flip(page); await page.click('[data-do=shuffle]'); await swipe(page); const next = await sorted(page); assert.notDeepEqual(next, mine); await page.click('[data-do=wear]'); await page.waitForSelector('#toast:has-text("Saved for tomorrow")'); await flip(page); assert.deepEqual(await sorted(page), mine); assert.match(await why(page), /^You chose this/);
  await flip(page); await page.click('#toast button'); await flip(page); assert.deepEqual(await sorted(page), mine, 'after Undo too'); await flip(page); await page.click('[data-do=wear]'); await flip(page); await again(page); assert.deepEqual(await sorted(page), mine); await at(page, `${LAST}T07:30:00`); assert.deepEqual(await sorted(page), next); await page.click('[data-do=wore-yes]'); await page.waitForTimeout(200); assert.deepEqual((await read(page, 'wears'))[NEXT].ids.toSorted(), mine); await context.close();
});
test('A choice saved in the first shape is still read, and can be taken back', async () => {
  const ids = ['coat', 'tee', 'trousers', 'loafers'], { page, context } = await evening({ more: [['settings', 'planned', { value: { day: NEXT, plan: 'work', ids, temp: 40, at: 1 } }]] }); await flip(page); assert.deepEqual(await sorted(page), ids.toSorted()); assert.equal(await main(page), 'Planned'); await page.click('[data-do=wear]'); await again(page); await flip(page); assert.equal(await main(page), 'Wear Tomorrow'); await context.close();
});
test('A piece that another phone puts in the wash leaves the screen at once', async () => {
  const { page, context, mine } = await chose(), top = mine.find(i => CLOSET[i].category === 'top'); await at(page, MORNING); assert.deepEqual(await sorted(page), mine); await put(page, [['items', top, { ...CLOSET[top], laundry: true }]]); await page.waitForFunction(() => /In the wash/.test(document.querySelector('.why')?.textContent), null, { timeout: 4000 }); assert.ok(!(await worn(page)).includes(top)); await context.close();
});

/* Today is left alone */
test('Looking at tomorrow changes nothing about today, on screen or in the day’s record', async () => {
  const { page, context } = await evening(); await swipe(page); await swipe(page); const mine = await worn(page); await flip(page); await page.click('[data-seg=plan][data-value=casual]'); await page.click('[data-do=shuffle]'); await swipe(page); const tomorrow = await worn(page); await page.waitForTimeout(1200); assert.equal(await page.locator('.doubts:not([hidden])').count(), 0, 'and it isn’t asked why'); await page.click('[data-do=wear]');
  await flip(page); assert.deepEqual(await worn(page), mine); assert.equal(await page.getAttribute('[data-value=work]', 'aria-pressed'), 'true'); assert.equal(await main(page), 'Wear Today'); await leave(page); const [d] = Object.values(await read(page, 'days')); assert.deepEqual([d.shuffles, d.swaps.length, d.worn, d.shown.every(o => o.plan === 'work')], [{}, 1, [], true]); assert.deepEqual(await read(page, 'wears'), {});
  await flip(page); assert.deepEqual(await worn(page), tomorrow); await page.click('[data-tab-to=closet]'); await page.click('[data-tab-to=today]'); assert.match(await page.innerText('.lead h1'), /Tomorrow/, 'the closet can be looked at in between'); await page.click('[data-tab-to=today]'); assert.match(await page.innerText('.lead h1'), /Mon/, 'the tab leads back to today'); await context.close();
});
test('A top worn today isn’t suggested for tomorrow. Swiped in, the reason says so', async () => {
  const { page, context } = await evening({ sky: forecast(44, 44) }), top = await topOf(page); await page.click('[data-do=wear]'); await flip(page); assert.notEqual(await topOf(page), top); const seen = new Set(); for (let i = 0; i < 12; i++) { seen.add(await topOf(page)); await page.click('[data-do=shuffle]'); } assert.ok(!seen.has(top)); assert.doesNotMatch(await why(page), /wearing/);
  while (await topOf(page) !== top) await swipe(page); assert.match(await why(page), new RegExp(`You’re wearing the ${CLOSET[top].name} today`)); await context.close();
  const few = await evening({ items: Object.fromEntries(['knit', 'trousers'].map(k => [k, CLOSET[k]])) }); await few.page.click('[data-do=wear]'); await flip(few.page); assert.deepEqual(await sorted(few.page), ['knit', 'trousers'], 'with one top there is no other'); assert.match(await why(few.page), /You’re wearing/); await few.context.close();
});
test('Midnight passes while tomorrow is on screen: it is today now, with what was chosen', async () => {
  const { page, context, mine } = await chose({ now: `${DAY}T23:58:00` }); await context.clock.setFixedTime(new Date(`${NEXT}T00:02:00`)); await page.evaluate(() => { document.querySelector('#toast').classList.remove('on'); document.dispatchEvent(new Event('visibilitychange')); }); await page.waitForTimeout(400); assert.match(await page.innerText('.lead h1'), /Tue,\s+Jan 5/); assert.deepEqual(await sorted(page), mine); assert.match(await why(page), /^You chose this/); await flip(page); assert.match(await page.innerText('.lead h1'), /Jan 6/); await context.close();
  const b = await evening({ now: `${DAY}T23:58:00` }); await flip(b.page); await b.context.clock.setFixedTime(new Date(`${NEXT}T00:00:20`)); await b.page.click('[data-do=wear]'); await b.page.waitForTimeout(100); assert.equal((await read(b.page, 'settings'))[SLOT].value.day, NEXT, 'a tap just after midnight is for the day the screen says'); await b.context.close();
});

/* Trips */
const TRIP = { place: 'Lisbon', city: LISBON, days: 3, type: 'business', looks: [], ids: ['knit', 'shirt', 'tee', 'trousers', 'coat'], packed: { knit: true, shirt: true, tee: true, trousers: true, coat: true }, weather: { at: 1, days: {} } };
test('On a trip tomorrow is dressed from the suitcase, for the trip’s city, without the tops already worn', async () => {
  const { page, context, sky } = await evening({ more: [['trips', 't', { ...TRIP, start: DAY, in: 'x' }]], sky: forecast(50, { temp: 47, rain: 80 }) }), top = await topOf(page); await page.click('[data-do=wear]'); await flip(page); assert.equal(await deg(page), 47); assert.match(await page.innerText('.case'), /Rain likely, Lisbon suitcase/); assert.deepEqual([...new Set(sky.calls.filter(u => u.searchParams.get('end_date') > DAY).map(u => u.searchParams.get('latitude')))], ['38.72']);
  for (let i = 0; i < 8; i++) { const on = await worn(page); assert.ok(on.every(x => TRIP.ids.includes(x)) && !on.includes(top), on.join()); await page.click('[data-do=shuffle]'); } await slide(page, 85); assert.equal(await deg(page), 85); await flip(page); assert.equal(await deg(page), 50); const mine = await sorted(page); await flip(page); await page.click('[data-do=wear]'); const next = await sorted(page); assert.notDeepEqual(next, mine); await at(page, MORNING); assert.deepEqual(await sorted(page), next); await context.close();
});
test('The evening before leaving it asks what is in the suitcase first', async () => {
  const { page, context, errors } = await evening({ more: [['trips', 't', { ...TRIP, start: NEXT, packed: {} }]] }); assert.match(await page.innerText('.case'), /Lisbon tomorrow/); await flip(page); assert.match(await page.innerText('.empty'), /What’s in your Lisbon suitcase\?[\s\S]*You leave tomorrow/); assert.equal(await page.locator('[data-do=not-gone]').count(), 0); await page.click('[data-do=all-in]'); await page.waitForSelector('.hero'); await page.waitForTimeout(300); assert.ok((await worn(page)).every(x => TRIP.ids.includes(x)));
  const mine = await sorted(page); await page.click('[data-do=wear]'); await flip(page); assert.ok((await worn(page)).every(x => !TRIP.ids.includes(x)) || await page.locator('.empty').count(), 'today, nothing out of the packed bag'); await at(page, MORNING); assert.deepEqual(await sorted(page), mine); assert.match(await why(page), /^You chose this/); await context.close(); assert.deepEqual(errors, []);
});

/* Every pose */
const boxes = (page, selector) => page.$$eval(selector, els => els.filter(e => e.checkVisibility() && !e.closest('[hidden]')).map(e => { const r = e.getBoundingClientRect(); return { name: (e.getAttribute('aria-label') || e.textContent).trim().slice(0, 40), x: r.left, y: r.top, r: r.right, b: r.bottom, w: r.width, h: r.height, spill: e.scrollWidth > e.clientWidth + 1 }; }));
const hits = (a, b, by = 1) => a.x < b.r - by && a.r > b.x + by && a.y < b.b - by && a.b > b.y + by;
const reach = async (page, sel, where) => assert.ok(await page.evaluate(s => { const e = document.querySelector(s), r = e.getBoundingClientRect(), t = document.elementFromPoint((r.left + r.right) / 2, (r.top + r.bottom) / 2); return e === t || e.contains(t); }, sel), `${where}: something covers ${sel}`);
for (const [name, pose] of Object.entries(POSES)) test(`The choice fits, and works by name and keyboard: ${name}`, async () => {
  const { page, context, errors } = await evening({ pose, sky: forecast(101, { temp: 102, rain: 80 }), more: [['settings', 'name', { value: 'Maximiliana-Alexandrina' }]] }), strip = pose.strip && { x: pose.w - 84, y: 0, r: pose.w, b: pose.strip };
  const look = async (where, bodily = true) => {
    const [day] = await boxes(page, '.day'), [deg] = await boxes(page, '.deg'), [card] = await boxes(page, '.card'), cloth = await boxes(page, '.hero .cloth img'); assert.ok(day.w >= 43.5 && day.h >= 43.5, `${where}: too small to tap`); assert.ok(day.x >= 0 && day.r <= pose.w && day.y >= (bodily ? 0 : -10), `${where}: off screen ${JSON.stringify(day)}`); if (strip) assert.ok(!hits(day, strip), `${where}: under the clock`);
    assert.ok(!hits(day, deg, 11), `${where}: the date covers the temperature`); assert.ok(!hits(card, day) && !hits(card, deg), `${where}: the card covers the date`); if (bodily) for (const c of cloth) assert.ok(!hits(c, { ...deg, r: deg.r }, 2), `${where}: a piece covers the temperature`); /* with larger text the date may grow into the margin above it, and the plan labels touch, as before */ for (const s of ['.day', '.deg', '[data-do=wear]']) await reach(page, s, where);
    for (const b of await boxes(page, bodily ? '.card button' : '.acts button')) assert.ok(!b.spill && b.b <= pose.h - (pose.bottom || 0) + 1, `${where}: "${b.name}" doesn’t fit`);
  };
  await look(`${name}, today`); assert.equal(await page.getAttribute('.day', 'aria-label'), 'Monday, January 4. Choose for tomorrow'); await page.focus('.day'); await page.keyboard.press('Enter'); await page.waitForTimeout(350); await look(`${name}, tomorrow`);
  assert.equal(await page.evaluate(() => document.activeElement.getAttribute('aria-label')), 'Tomorrow, Tuesday, January 5. Back to today', 'the focus stays on it'); assert.match(await page.getAttribute('.deg', 'aria-label'), /^102 degrees tomorrow/);
  await page.click('[data-do=wear]'); await page.waitForSelector('#toast.on'); const [toast] = await boxes(page, '#toast'); for (const b of await boxes(page, '.card button')) assert.ok(!hits(toast, b), `${name}: the message covers "${b.name}"`); await page.evaluate(() => { document.querySelector('#toast').classList.remove('on'); }); await page.waitForTimeout(300); await look(`${name}, saved`); await page.evaluate(() => { document.documentElement.style.fontSize = '150%'; dispatchEvent(new Event('resize')); }); await page.waitForTimeout(150); await look(`${name}, large text`, false);
  await page.evaluate(() => { document.documentElement.style.fontSize = ''; }); await page.focus('.day'); await page.keyboard.press('Space'); await page.waitForTimeout(200); assert.match(await page.getAttribute('.day', 'aria-label'), /^Monday/); assert.equal(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth), 0); assert.deepEqual(errors, []); await context.close();
});
