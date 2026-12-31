// Laundry by itself (item 49): what goes to the wash follows from what was logged as worn, on the phone and on the server.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { start, open, POSES, mild } from './helpers.mjs';
import { makeCloud } from './cloud.mjs';
import { AFTER, back, joined, laundered, limit, LOOK, saneLaundry, soiled, worn } from '../js/laundry.js';
import { KINDS } from '../js/art.js';
import { planSlot } from '../js/pick.js';
import { addDays } from '../js/weather.js';

const DAY = '2027-01-04', phone = POSES['closed, app'], EMAIL = 'sam@example.com', PASS = 'long enough 1', DENVER = { name: 'Denver', region: 'Colorado', lat: 39.74, lon: -104.98, zone: 'America/Denver' };
const CLOSET = Object.fromEntries([
  ['shirt', 'White Oxford Shirt', 'top', 'shirt', '#f4f4f1', 2, 4], ['tee', 'Black Tee', 'top', 'tee', '#232326', 1, 2], ['knit', 'Navy Merino Sweater', 'top', 'knit', '#22304f', 3, 3],
  ['jeans', 'Indigo Jeans', 'bottom', 'jeans', '#2c3e63', 3, 2], ['trousers', 'Charcoal Trousers', 'bottom', 'trousers', '#3b3d42', 3, 4], ['coat', 'Camel Coat', 'layer', 'coat', '#b98d5a', 5, 4], ['loafers', 'Brown Loafers', 'shoes', 'loafers', '#6d4128', 2, 4],
].map(([id, name, category, kind, color, warmth, formality], n) => [id, { name, brand: '', category, kind, color, pattern: '', warmth, formality, typed: true, added: `2026-12-${10 + n}` }]));
const pieces = (more = {}) => Object.entries(CLOSET).map(([id, i]) => ({ id, ...i, ...more[id] })), RULE = saneLaundry({ since: '2026-12-01' }), wear = (d, ids, more) => [d, { ids, at: `${d}T15:00:00Z`, plan: 'work', ...more }];
const wash = (wears, { day = DAY, items = pieces(), trips = new Map(), rule = RULE } = {}) => [...soiled(items, trips, new Map(wears), rule, day).keys()].sort();

/* The rule */
test('Each type goes after its own number of wears, the day after the last one, and coats, jackets, blazers and shoes never do', () => {
  assert.deepEqual(AFTER, { tee: 1, polo: 1, shirt: 1, knit: 3, hoodie: 3, trousers: 5, jeans: 5, shorts: 5 }); for (const k of [...Object.keys(KINDS.layer), ...Object.keys(KINDS.shoes)]) assert.equal(limit({ kind: k }, RULE), 0, k); for (const k of [...Object.keys(KINDS.top), ...Object.keys(KINDS.bottom)]) assert.ok(limit({ kind: k }, RULE), k);
  for (const [id, n] of [['shirt', 1], ['tee', 1], ['knit', 3], ['jeans', 5], ['trousers', 5], ['coat', 0], ['loafers', 0]]) {
    const days = Array.from({ length: 9 }, (_, i) => addDays(DAY, i)), log = k => days.slice(0, k).map(d => wear(d, [id]));
    if (!n) { assert.deepEqual(wash(log(9), { day: addDays(DAY, 30) }), []); continue; }
    assert.deepEqual(wash(log(n - 1), { day: addDays(DAY, 20) }), [], `${id}, not yet`); assert.deepEqual(wash(log(n), { day: days[n - 1] }), [], `${id}, still worn`); assert.deepEqual(wash(log(n), { day: days[n] }), [id]); assert.deepEqual(wash(log(n), { day: addDays(DAY, 40) }), [id], 'until someone brings it back');
  }
});
test('Two outfits on one day are one wear of what is in both', () => {
  assert.equal(worn(pieces(), new Map([wear('2027-01-02', ['shirt', 'jeans'], { also: ['knit', 'jeans'] })]), RULE, DAY).get('jeans').n, 1); assert.deepEqual(wash([wear('2027-01-02', ['shirt', 'jeans'], { also: ['tee', 'jeans'] })]), ['shirt', 'tee']);
});
test('What came back starts again, and a late answer about a day before that changes nothing', () => {
  const clean = { shirt: { clean: '2027-01-03T08:00:00Z' } }; assert.deepEqual(wash([wear('2027-01-02', ['shirt', 'jeans'])], { items: pieces(clean) }), []); assert.deepEqual(wash([wear('2027-01-02', ['shirt', 'jeans']), wear('2027-01-03', ['shirt', 'jeans'])], { items: pieces(clean) }), ['shirt'], 'worn again after it came back');
  assert.deepEqual(wash([['2027-01-02', { ids: ['shirt', 'jeans'] }]], { items: pieces(clean) }), [], 'a wear without a time goes by its day'); const i = back({ id: 'x', laundry: true, name: 'X' }, Date.parse('2027-01-04T09:00:00Z')); assert.deepEqual(i, { id: 'x', laundry: false, name: 'X', clean: '2027-01-04T09:00:00.000Z' });
});
test('Nothing goes before the counting began, when it is off, or by numbers that make no sense', () => {
  const l = [wear('2027-01-02', ['shirt', 'jeans'])]; assert.deepEqual(wash(l, { rule: saneLaundry() }), []); assert.deepEqual(wash(l, { rule: saneLaundry({ since: '2027-01-03' }) }), []); assert.deepEqual(wash(l, { rule: saneLaundry({ since: '2026-12-01', off: true }) }), []);
  assert.deepEqual(wash(l, { rule: saneLaundry({ since: '2026-12-01', after: { shirt: 2 } }) }), []); assert.deepEqual(wash(l, { rule: saneLaundry({ since: '2026-12-01', after: { shirt: 0, jeans: 1 } }) }), ['jeans']);
  assert.deepEqual(saneLaundry({ since: 'x', after: { shirt: 99, tee: '2', knit: -1, coat: 3, constructor: 1, jeans: 7 } }), { since: '', off: false, after: { jeans: 7 } }); assert.deepEqual(saneLaundry(null), { since: '', off: false, after: {} });
  assert.deepEqual(wash([wear(addDays(DAY, -LOOK - 1), ['shirt', 'jeans'])], { rule: saneLaundry({ since: '2020-01-01' }) }), [], 'the phone looks back as far as the server');
});
test('A phone that began on its own gives way to the account, but keeps what the user changed there', () => {
  const account = { since: '2026-12-01', off: true, after: { shirt: 2, jeans: 7 } }; assert.deepEqual(joined({ since: DAY, fresh: true }, account), account); assert.deepEqual(joined({ since: DAY, fresh: true, off: false, after: { jeans: 4 } }, account), { since: '2026-12-01', off: false, after: { shirt: 2, jeans: 4 } });
  const mine = { since: DAY, off: false }; assert.equal(joined(mine, account), mine, 'turned on again on purpose'); const fresh = { since: DAY, fresh: true }; assert.equal(joined(fresh, {}), fresh);
});
test('In a suitcase nothing goes by itself. The count goes on after unpacking', () => {
  const ids = ['shirt', 'jeans', 'knit'], trip = { place: 'Lisbon', start: '2027-01-02', days: 2, plans: [], looks: [], ids, packed: Object.fromEntries(ids.map(i => [i, true])), in: '2027-01-01T20:00:00Z' }, l = [...['2026-12-28', '2026-12-29', '2026-12-30', '2026-12-31'].map(d => wear(d, ['jeans', 'tee'])), wear('2027-01-02', ['shirt', 'jeans'])];
  assert.deepEqual(wash(l, { trips: new Map([['t', trip]]) }), ['tee'], 'what stayed at home is as always'); assert.deepEqual(wash(l, { trips: new Map([['t', { ...trip, home: '2027-01-04T07:00:00Z' }]]) }), ['jeans', 'shirt', 'tee']);
});
test('Made-up months come out as if someone had kept count by hand', () => {
  let s = 7; const r = () => (s = Math.imul(s ^ s >>> 15, 2246822519) + 1 | 0, ((s ^ s >>> 13) >>> 0) / 4294967296), of = l => l[Math.floor(r() * l.length)]; let gone = 0;
  for (let run = 0; run < 150; run++) {
    const items = Array.from({ length: 14 }, (_, n) => { const c = n < 7 ? 'top' : n < 11 ? 'bottom' : of(['layer', 'shoes']); return { id: `p${n}`, category: c, kind: of(Object.keys(KINDS[c])) }; }), rule = saneLaundry({ since: '2026-11-30', after: r() < 0.5 ? { [of(Object.keys(AFTER))]: Math.floor(r() * 11) } : {} }), wears = new Map(), count = {}, inWash = new Set();
    for (let d = 0, day = '2026-12-01'; d < 45; d++, day = addDays(day, 1)) {
      for (const i of items) { const most = Object.hasOwn(AFTER, i.kind) ? rule.after[i.kind] ?? AFTER[i.kind] : 0; if (most && (count[i.id] || 0) >= most) inWash.add(i.id); } gone += inWash.size;
      assert.deepEqual([...soiled(items, new Map(), wears, rule, day).keys()].sort(), [...inWash].sort(), `run ${run}, ${day}`); assert.deepEqual(laundered(items, new Map(), wears, rule, day).filter(i => i.laundry).map(i => i.id).sort(), [...inWash].sort());
      if (r() < 0.2) for (const i of items) if (inWash.has(i.id) && r() < 0.7) { inWash.delete(i.id); count[i.id] = 0; i.clean = `${day}T08:00:00.000Z`; }
      const dress = () => ['top', 'bottom', 'layer', 'shoes'].map(c => of(items.filter(i => i.category === c && !inWash.has(i.id)))).filter(Boolean).map(i => i.id); if (r() < 0.2) continue; const ids = dress(), also = r() < 0.3 && dress(); wears.set(day, { ids, at: `${day}T${also ? 18 : '09'}:00:00.000Z`, ...(also && { also }) }); for (const id of new Set([...ids, ...(also || [])])) count[id] = (count[id] || 0) + 1;
    }
  }
  assert.ok(gone > 5000);
});

/* On the server */
test('The early pick leaves out what went by itself overnight, before any phone was opened', async () => {
  const cloud = makeCloud(); cloud.addOwner(EMAIL, PASS); cloud.stylist.now = `${DAY}T09:00:00`; let seen; cloud.stylist.answer = clothes => { seen = clothes.map(c => c.name); return { work: [{ pieces: [clothes.find(c => /Sweater/.test(c.name)).n, clothes.find(c => /Trousers/.test(c.name)).n], why: 'x' }] }; };
  for (const [id, i] of Object.entries(CLOSET)) cloud.put('items', id, i); for (const [k, v] of Object.entries({ home: { value: DENVER }, main: { samples: false, temp: 60 }, blind: { value: false }, laundry: { value: { since: '2026-08-01' } } })) cloud.put('settings', k, v);
  cloud.put('wears', '2027-01-03', { ids: ['shirt', 'jeans', 'coat'], at: '2027-01-03T15:00:00Z', plan: 'work' }); for (const d of ['2026-09-20', '2026-10-01', '2026-11-20', '2026-12-20']) cloud.put('wears', d, { ids: ['jeans'], at: `${d}T15:00:00Z` }); // the first two are months ago
  await cloud.actions.pick({ day: DAY }); assert.deepEqual(seen.sort(), ['Black Tee', 'Brown Loafers', 'Camel Coat', 'Charcoal Trousers', 'Navy Merino Sweater']);
});

/* On the phone */
let app; before(async () => { app = await start(); }); after(() => app.stop());
const until = async (fn, what) => { for (let i = 0; i < 100; i++) { if (await fn()) return; await new Promise(r => setTimeout(r, 100)); } assert.fail(what); };
const read = (page, name) => page.evaluate(async name => { const { openStore } = await import('./js/store.js'), out = {}; await openStore((n, m) => { out[n] = [...m]; }); return Object.fromEntries(out[name] || []); }, name);
const put = (page, records) => page.evaluate(async l => { const { openStore } = await import('./js/store.js'), s = await openStore(() => {}); for (const [n, id, v] of l) await s.set(n, id, v); }, records);
const ready = async page => { await page.waitForSelector('body[data-ready] .hero img, body[data-ready] .empty'); await page.waitForTimeout(350); };
const at = async (page, time) => { await page.evaluate(() => { dispatchEvent(new Event('pagehide')); }); await page.waitForTimeout(150); await page.context().clock.setFixedTime(new Date(time)); await page.reload(); await ready(page); };
const on = async page => (await page.$$eval('.hero .cloth', e => e.map(x => x.dataset.item))).sort(), topOf = async page => (await on(page)).find(i => CLOSET[i].category === 'top'), toast = page => page.textContent('#toast span'), undo = async page => { await page.click('#toast button'); await page.waitForTimeout(300); };
const inWash = async page => { await page.click('[data-tab-to=closet]'); await page.waitForTimeout(150); const l = await page.$$eval('.piece.wash', e => e.map(x => x.dataset.item).sort()); await page.click('[data-tab-to=today]'); await page.waitForTimeout(150); return l; };
const log = (...l) => l.map(([d, ids, more]) => ['wears', d, wear(d, ids, more)[1]]), rule = (more = {}) => ['settings', 'laundry', { value: { since: '2026-12-01', ...more } }];
async function home({ now = `${DAY}T09:00:00`, items = CLOSET, more = [], pose = phone, main = {}, temp = 44, ...o } = {}) {
  const x = await open(app, pose, { now, sky: { ...mild(), on: () => ({ temp, rain: 0 }) }, ...o }); await put(x.page, [...Object.entries(items).map(([id, i]) => ['items', id, i]), ['settings', 'homeAsked', { value: true }], ['settings', 'home', { value: DENVER }], ['settings', 'main', { samples: false, temp, plan: 'work', ...main }], ...more]); await x.page.reload(); await ready(x.page); return x;
}
const pic = async (page, name) => { if (process.env.PICS) { await page.waitForTimeout(300); await page.screenshot({ path: `${process.env.PICS}/49-${name}.png` }); } };

test('The first start counts from that day on, so what was worn before stays in the closet', async () => {
  const { page, context, errors } = await home({ more: log(['2027-01-02', ['shirt', 'jeans']], ['2027-01-03', ['tee', 'jeans']]) }); await until(async () => (await read(page, 'settings')).laundry, 'it began'); assert.deepEqual((await read(page, 'settings')).laundry, { value: { since: DAY, fresh: true } }); assert.deepEqual(await inWash(page), []);
  await page.click('[data-do=wear]'); await page.waitForTimeout(300); const top = await topOf(page), was = await on(page); assert.deepEqual(await inWash(page), [], 'an outfit that is worn stays'); assert.deepEqual(await on(page), was);
  await at(page, '2027-01-05T09:00:00'); assert.deepEqual((await read(page, 'settings')).laundry, { value: { since: DAY, fresh: true } }, 'it begins once'); assert.deepEqual(await inWash(page), AFTER[CLOSET[top].kind] === 1 ? [top] : []); assert.notEqual(await topOf(page), top); assert.deepEqual(errors, []); await context.close();
});
test('Undo of a wear takes it back, and tomorrow already goes without the shirt of today', async () => {
  const { page, context, errors } = await home({ more: [rule()], items: Object.fromEntries(Object.entries(CLOSET).filter(([id]) => id !== 'knit')) }), top = await topOf(page), next = async () => { await page.click('[data-do=day]'); await page.waitForTimeout(350); };
  await page.click('[data-do=wear]'); await page.waitForTimeout(200); await next(); assert.notEqual(await topOf(page), top); const seen = new Set(); for (let i = 0; i < 6; i++) { seen.add(await topOf(page)); await page.click('[data-do=shuffle]'); await page.waitForTimeout(120); } assert.ok(!seen.has(top), 'not behind Shuffle either'); await next();
  await page.click('[data-do=wear]'); await page.waitForTimeout(200); assert.deepEqual(await read(page, 'wears'), {}); await at(page, '2027-01-05T09:00:00'); assert.deepEqual(await inWash(page), []); assert.deepEqual(errors, []); await context.close();
});
test('A late "Worn yesterday?" sends it to the wash too, and Undo brings it back', async () => {
  const { page, context, errors } = await home({ more: [rule()], now: '2027-01-03T09:00:00' }), top = await topOf(page); await page.waitForTimeout(3200); await at(page, `${DAY}T09:00:00`); assert.deepEqual(await inWash(page), []);
  await page.click('[data-do=wore-yes]'); await page.waitForTimeout(400); const gone = AFTER[CLOSET[top].kind] === 1 ? [top] : []; assert.equal(gone.length, 1, 'the test needs a shirt'); assert.notEqual(await topOf(page), top, 'Today goes on without it'); await undo(page); assert.deepEqual(await inWash(page), []);
  await page.click('[data-do=wore-yes]'); await page.waitForTimeout(400); assert.deepEqual(await inWash(page), gone); assert.deepEqual(errors, []); await context.close();
});
test('Still Clean is one tap, on the piece and on Today for what doesn’t go every day, and the count starts again', async () => {
  const days = ['2026-12-30', '2026-12-31', '2027-01-01', '2027-01-02', '2027-01-03'], { page, context, errors } = await home({ more: [rule(), ...log(...days.map((d, n) => [d, ['jeans', n === 4 ? 'shirt' : 'coat']]))] });
  assert.deepEqual(await inWash(page), ['jeans', 'shirt']); assert.match(await page.innerText('.case'), /In the wash: Indigo Jeans/); assert.doesNotMatch(await page.innerText('.case'), /Shirt/); await pic(page, 'line');
  await page.click('.case [data-do=still]'); await page.waitForTimeout(300); assert.match(await toast(page), /Still clean: Indigo Jeans/); assert.equal(await page.locator('.case').count(), 0); assert.deepEqual(await inWash(page), ['shirt']); await undo(page); assert.deepEqual(await inWash(page), ['jeans', 'shirt']); await page.click('.case [data-do=still]'); await page.waitForTimeout(300);
  await page.click('[data-tab-to=closet]'); await page.click('.piece[data-item=shirt]'); await page.waitForTimeout(200); assert.match(await page.innerText('#wash-line'), /By itself, after one wear/); assert.equal(await page.getAttribute('dialog [data-do=laundry]', 'aria-checked'), 'true'); await pic(page, 'piece'); await page.click('dialog [data-do=still]'); await page.waitForTimeout(300); assert.equal(await page.locator('.piece.wash').count(), 0);
  await page.click('.piece[data-item=jeans]'); assert.match(await page.innerText('#wash-line'), /By itself after 5 wears/); await page.click('dialog [data-do=close]'); await page.click('.piece[data-item=coat]'); assert.equal(await page.innerText('#wash-line'), ''); await page.click('dialog [data-do=close]');
  const i = (await read(page, 'items')).shirt; assert.equal(i.laundry, false); assert.ok(Date.parse(i.clean)); await at(page, '2027-01-05T09:00:00'); assert.deepEqual(await inWash(page), []); assert.deepEqual(errors, []); await context.close();
});
test('By hand it works as before, and editing a piece keeps its count', async () => {
  const { page, context, errors } = await home({ more: [rule(), ...log(['2027-01-02', ['knit', 'jeans']], ['2027-01-03', ['knit', 'jeans']])] }); await page.click('[data-tab-to=closet]'); await page.click('.piece[data-item=knit]'); assert.match(await page.innerText('#wash-line'), /By itself after one more wear/); const turn = async () => { await page.click('dialog [data-do=laundry]'); await page.waitForTimeout(250); };
  await turn(); assert.equal(await page.isDisabled('dialog [data-do=around]'), true); assert.equal(await page.innerText('#wash-line'), ''); await turn(); assert.equal(await page.isDisabled('dialog [data-do=around]'), false); assert.match(await page.innerText('#wash-line'), /after 3 wears/, 'it was washed'); const { clean } = (await read(page, 'items')).knit; assert.ok(clean);
  await page.click('dialog [data-do=edit]'); await page.fill('#f-name', 'Blue Sweater'); await page.click('dialog [data-do=save]'); await page.waitForTimeout(400); const now = (await read(page, 'items')).knit; assert.equal(now.name, 'Blue Sweater'); assert.equal(now.clean, clean); assert.deepEqual(errors, []); await context.close();
});
test('When everything is in the wash Today says so, and All Clean dresses the user again, without an account and offline', async () => {
  for (const [name, dark] of [['closed, app'], ['closed sideways, Safari'], ['small iPhone', true], ['open sideways, app']]) {
    const few = Object.fromEntries(['shirt', 'tee', 'jeans', 'coat', 'loafers'].map(k => [k, CLOSET[k]])), { page, context, errors } = await home({ pose: POSES[name], colorScheme: dark ? 'dark' : 'light', items: few, more: [rule(), ...log(['2027-01-02', ['shirt', 'jeans']], ['2027-01-03', ['tee', 'jeans']])] });
    await context.setOffline(true); assert.match(await page.innerText('.empty h2'), /^Every top is in the wash/); const cut = await page.evaluate(() => [...document.querySelectorAll('.empty button')].filter(b => { const r = b.getBoundingClientRect(); return r.height < 43.5 || r.left < 0 || r.right > innerWidth || b.scrollWidth > b.clientWidth + 1; }).map(b => b.textContent)); assert.deepEqual(cut, []); await pic(page, `empty-${name.replace(/\W+/g, '-')}`);
    await page.click('[data-do=clean]'); await page.waitForSelector('.hero img'); await page.waitForTimeout(200); assert.match(await toast(page), /2 pieces back in the closet/); await undo(page); assert.match(await page.innerText('.empty h2'), /^Every top/); await page.click('[data-do=clean]'); await page.waitForSelector('.hero img'); await page.waitForTimeout(300);
    await context.setOffline(false); await at(page, '2027-01-05T09:00:00'); assert.deepEqual(await inWash(page), []); assert.deepEqual(errors, []); await context.close();
  }
});
test('Settings has the numbers per type, and turns it off', async () => {
  for (const [name, dark] of [['closed, app'], ['closed sideways, Safari'], ['small iPhone', true], ['open sideways, app'], ['closed, Safari']]) {
    const { page, context, errors } = await home({ pose: POSES[name], colorScheme: dark ? 'dark' : 'light', more: [rule(), ...log(['2027-01-03', ['shirt', 'jeans']])] }); await page.click('[data-tab-to=settings]'); assert.match(await page.innerText('[data-do=laundry-sheet]'), /Laundry\s+By Itself/); await pic(page, `row-${name.replace(/\W+/g, '-')}`); await page.click('[data-do=laundry-sheet]'); await page.waitForTimeout(250); assert.equal(await page.locator('[data-after]').count(), 8);
    const bad = await page.evaluate(() => [...document.querySelectorAll('dialog button, dialog select, dialog label')].filter(b => b.offsetParent && (b.offsetHeight < 43.5 || b.scrollWidth > b.clientWidth + 1)).map(b => b.textContent.slice(0, 30))); assert.deepEqual(bad, []); await pic(page, `sheet-${name.replace(/\W+/g, '-')}`);
    await page.selectOption('[data-after=shirt]', '2'); await page.waitForTimeout(250); assert.deepEqual((await read(page, 'settings')).laundry.value.after, { shirt: 2 }); await page.click('dialog [data-do=close]'); assert.deepEqual(await inWash(page), []); await page.click('[data-tab-to=settings]'); await page.click('[data-do=laundry-sheet]'); await page.selectOption('[data-after=shirt]', '1'); await page.selectOption('[data-after=jeans]', '0'); await page.waitForTimeout(250);
    await page.click('[data-do=laundry-on]'); await page.waitForTimeout(250); assert.equal(await page.locator('[data-after]').count(), 0); await page.click('dialog [data-do=close]'); assert.match(await page.innerText('[data-do=laundry-sheet]'), /By Hand/); assert.deepEqual(await inWash(page), []); await page.click('[data-tab-to=settings]'); await page.click('[data-do=laundry-sheet]'); await page.click('[data-do=laundry-on]'); await page.waitForTimeout(250);
    assert.deepEqual((await read(page, 'settings')).laundry.value, { since: DAY, off: false, after: { shirt: 1, jeans: 0 } }, 'turned on again it counts from now, and keeps the numbers'); assert.deepEqual(errors, []); await context.close();
  }
});
test('A suitcase keeps its own rules, and what is closed into one counts as washed', async () => {
  const ids = ['shirt', 'tee', 'jeans', 'trousers', 'coat', 'loafers'], trip = { place: 'Lisbon', city: null, start: DAY, days: 2, plans: [{ plan: 'work' }, { plan: 'casual' }], type: 'leisure', temp: 44, looks: [], ids, packed: {}, weather: { at: 1, days: {} } }, l = log(...['2026-12-29', '2026-12-30', '2026-12-31', '2027-01-01'].map((d, n) => [d, ['jeans', n < 2 ? 'trousers' : 'coat']]), ['2027-01-03', ['shirt', 'jeans']]);
  const { page, context, errors } = await home({ more: [rule(), ...l, ['trips', 't', trip]] }); await page.click('[data-do=all-in]'); await page.waitForSelector('.hero img'); await page.waitForTimeout(400); const items = await read(page, 'items'); assert.ok(items.shirt.clean && items.jeans.clean); assert.ok(!items.trousers.clean, 'what wasn’t due keeps its count'); assert.deepEqual(await inWash(page), []);
  await page.click('[data-do=wear]'); await page.waitForTimeout(300); const top = await topOf(page), bottom = (await on(page)).find(i => CLOSET[i].category === 'bottom'); await at(page, '2027-01-05T09:00:00'); assert.deepEqual(await inWash(page), []); assert.ok(['shirt', 'tee'].includes(await topOf(page)) && await topOf(page) !== top, 'rule 41'); assert.ok((await on(page)).some(i => CLOSET[i].category === 'bottom'));
  await page.click('[data-tab-to=trips]'); await page.click('.trip'); await page.click('[data-do=unpack]'); await page.waitForTimeout(500); await page.click('[data-tab-to=today]'); assert.deepEqual(await inWash(page), [top, bottom].sort(), 'rule 42'); assert.deepEqual(errors, []); await context.close();
});
test('Two phones agree, whichever logged it and whichever brought it back', async () => {
  const cloud = makeCloud(); cloud.addOwner(EMAIL, PASS); for (const [id, i] of Object.entries(CLOSET)) cloud.put('items', id, i); for (const [k, v] of Object.entries({ home: { value: DENVER }, main: { samples: false, temp: 44, plan: 'work' }, styleDraft: { value: 'x' }, blind: { value: false }, laundry: { value: { since: '2026-12-01', after: { jeans: 2 } } } })) cloud.put('settings', k, v); cloud.stylist.fail = true;
  const join = async () => { const x = await open(app, phone, { now: '2027-01-03T09:00:00', sky: { ...mild(), on: () => ({ temp: 44, rain: 0 }) } }); await cloud.attach(x.context); await x.page.evaluate(async ([e, p]) => { await (await import('./js/account.js')).signIn(e, p); }, [EMAIL, PASS]); await x.page.reload(); await ready(x.page); await until(async () => (await read(x.page, 'items')).shirt, 'the closet came'); await x.page.waitForTimeout(600); return x; }, sync = p => p.evaluate(() => dispatchEvent(new Event('online')));
  const a = await join(), b = await join(); assert.deepEqual((await read(a.page, 'settings')).laundry.value.after, { jeans: 2 }, 'a new phone doesn’t begin the counting anew'); await a.page.click('[data-do=wear]'); await until(() => cloud.live('wears').size, 'sent'); const top = await topOf(a.page); assert.ok(['shirt', 'tee'].includes(top));
  for (const x of [a, b]) { await at(x.page, `${DAY}T09:00:00`); await x.page.waitForTimeout(900); assert.deepEqual(await inWash(x.page), [top]); }
  await b.page.click('[data-tab-to=closet]'); await b.page.click(`.piece[data-item=${top}]`); await b.page.click('dialog [data-do=still]'); await until(() => cloud.live('items').get(top).clean, 'sent'); await sync(a.page); await until(async () => !(await inWash(a.page)).length, 'the other phone heard'); assert.deepEqual([...a.errors, ...b.errors], []); await a.context.close(); await b.context.close();
});
test('It counts from the first start also when the account can’t be read, and what the account holds comes first later', async () => {
  const cloud = makeCloud(); cloud.addOwner(EMAIL, PASS); for (const [id, i] of Object.entries(CLOSET)) cloud.put('items', id, i); for (const [k, v] of Object.entries({ home: { value: DENVER }, main: { samples: false, temp: 44, plan: 'work' }, styleDraft: { value: 'x' }, blind: { value: false } })) cloud.put('settings', k, v);
  const { page, context, errors } = await open(app, phone, { now: '2027-01-03T09:00:00', sky: { ...mild(), on: () => ({ temp: 44, rain: 0 }) } }); await cloud.attach(context); await page.evaluate(async ([e, p]) => { await (await import('./js/account.js')).signIn(e, p); }, [EMAIL, PASS]); await page.reload(); await ready(page); await until(async () => (await read(page, 'items')).shirt, 'the closet came'); await page.waitForTimeout(500);
  await page.evaluate(async () => { const { openStore } = await import('./js/store.js'), s = await openStore(() => {}); await s.remove('settings', 'laundry'); }); await until(() => !cloud.live('settings').get('laundry'), 'as before this version'); cloud.fail('offline'); await page.reload(); await ready(page);
  await page.click('[data-tab-to=settings]'); await page.click('[data-do=laundry-sheet]'); await page.selectOption('[data-after=jeans]', '4'); await page.waitForTimeout(300); await page.click('dialog [data-do=close]'); assert.deepEqual((await read(page, 'settings')).laundry.value, { since: '2027-01-03', fresh: true, after: { jeans: 4 } });
  await page.click('[data-tab-to=today]'); await page.click('[data-do=wear]'); await page.waitForTimeout(300); const top = await topOf(page); assert.ok(['shirt', 'tee'].includes(top)); await at(page, `${DAY}T09:00:00`); assert.deepEqual(await inWash(page), [top], 'offline too');
  cloud.put('settings', 'laundry', { value: { since: '2026-12-20', after: { knit: 2 } } }); cloud.fix(); await page.evaluate(() => dispatchEvent(new Event('online'))); await until(() => cloud.live('settings').get('laundry').value.after.jeans === 4, 'sent'); assert.deepEqual(cloud.live('settings').get('laundry').value, { since: '2026-12-20', after: { knit: 2, jeans: 4 } }); assert.deepEqual(errors, []); await context.close();
});
test('Still Clean gives back the outfit that was chosen, and a changed number never takes away what is worn today', async () => {
  const planned = { day: DAY, plan: 'work', ids: ['shirt', 'jeans', 'coat'], temp: 44, at: 1 }, l = log(...['2026-12-30', '2026-12-31', '2027-01-01', '2027-01-02', '2027-01-03'].map(d => [d, ['jeans', 'coat']])), { page, context, errors } = await home({ more: [rule(), ...l, ['settings', planSlot(DAY), { value: planned }]] });
  assert.match(await page.innerText('.why'), /Not the one you chose\s+In the wash: Indigo Jeans/); await page.click('.case [data-do=still]'); await page.waitForTimeout(400); assert.deepEqual(await on(page), ['coat', 'jeans', 'shirt']); assert.match(await page.innerText('.why'), /^You chose this/); await undo(page); assert.match(await page.innerText('.why'), /Not the one/); await page.click('.case [data-do=still]'); await page.waitForTimeout(400);
  await page.click('[data-do=wear]'); await page.waitForTimeout(200); await page.click('.hero .top'); await page.click('dialog [data-do=laundry]'); await page.click('dialog [data-do=close]'); await page.click('[data-tab-to=settings]'); await page.click('[data-do=laundry-sheet]'); await page.selectOption('[data-after=knit]', '4'); await page.waitForTimeout(200); await page.click('dialog [data-do=close]'); await page.click('[data-tab-to=today]'); await page.waitForTimeout(200); assert.deepEqual(await on(page), ['coat', 'jeans', 'shirt']); assert.match(await page.innerText('[data-do=wear]'), /Wearing This/); assert.deepEqual(errors, []); await context.close();
});
