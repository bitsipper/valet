// A trip from planning to unpacking, in the app. The weather service is a stand-in, and so is the date.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { start, open, mild, POSES } from './helpers.mjs';
import { makeCloud } from './cloud.mjs';

let app; const phone = POSES['closed, app'], NOW = '2027-01-04T18:00:00';
before(async () => { app = await start(); }); after(() => app.stop());
const at = async (page, day, hour = '09') => { await page.context().clock.setFixedTime(new Date(`${day}T${hour}:00:00`)); await page.waitForTimeout(100); await page.reload(); await page.waitForSelector('.hero img, .empty'); await page.waitForTimeout(300); };
const shut = async (page, b = 'dialog [data-do=close]') => { await page.click(b); await page.waitForFunction(() => !document.querySelector('#sheet').innerHTML); };
const read = (page, name) => page.evaluate(async name => { const { openStore } = await import('./js/store.js'), out = {}; await openStore((n, m) => { out[n] = [...m]; }); return out[name]; }, name);
const trip = async page => (await read(page, 'trips')).at(-1)[1];
const hero = page => page.$$eval('.hero .cloth', e => e.map(x => x.dataset.item)), bag = page => page.$$eval('.bag [data-pack]', e => e.map(x => x.dataset.pack));
const tab = (page, t) => page.click(`[data-tab-to=${t}]`);
async function plan(page, { city = 'Denver', leave, type, days, tap = true } = {}) {
  await tab(page, 'trips'); await page.click('[data-do=new-trip]'); await page.fill('#t-place', city); if (tap) { await page.waitForSelector('[data-city]'); await page.click('[data-city]'); }
  if (type) await page.click(`[data-value=${type}]`); if (leave) await page.fill('#t-start', leave);
  while (days && +await page.textContent('#s-days') !== days) await page.click(`[data-step=days][data-by="${+await page.textContent('#s-days') < days ? 1 : -1}"]`);
  await page.click('[data-do=pack]'); await page.waitForSelector('.bag');
}
const all = async page => { const seen = new Set(); for (const p of ['casual', 'work', 'evening']) { await page.click(`[data-seg=plan][data-value=${p}]`); for (let i = 0; i < 12; i++) { for (const id of await hero(page)) seen.add(id); await page.click('[data-do=shuffle]'); } } for (const id of await page.$$eval('.looks [data-item], .looks img', e => e.map(x => x.dataset.item).filter(Boolean))) seen.add(id); return seen; };

test('A business trip is three work days, and a leisure trip four with an evening out', async () => {
  const { page, context, errors } = await open(app, phone, { now: NOW }); await plan(page); let t = await trip(page);
  assert.deepEqual([t.place, t.city.region, t.start, t.days, t.type], ['Denver', 'Colorado', '2027-01-05', 3, 'business']); assert.deepEqual(t.plans.map(p => [p.plan, p.evening]), [['work', false], ['work', false], ['work', false]]);
  await page.click('[data-do=back]'); await plan(page, { type: 'leisure', leave: '2027-01-20' }); t = (await read(page, 'trips')).map(x => x[1]).find(x => x.type === 'leisure');
  assert.equal(t.days, 4); assert.deepEqual(t.plans.map(p => [p.plan, p.evening]), [['casual', true], ['casual', false], ['casual', false], ['casual', false]]);
  assert.deepEqual(errors, []); await context.close();
});
test('Each day has the city’s own weather, and far ahead it says what is usual', async () => {
  const sky = { ...mild(), on: d => ({ temp: d === '2027-01-06' ? 82 : 35, rain: d === '2027-01-05' ? 70 : 0 }), usual: 28 }, { page, context } = await open(app, phone, { now: NOW, sky }); await plan(page);
  const says = await page.$$eval('.days figcaption', e => e.map(x => x.textContent)); assert.match(says[0], /35°, rain/); assert.match(says[1], /82°$/); const t = await trip(page), coats = t.looks.map(l => l.ids.some(i => ['s-camel', 's-blazer', 's-merino', 's-chore', 's-check'].includes(i))); assert.equal(coats[1], false); assert.equal(coats[0], true);
  await page.click('[data-do=back]'); await plan(page, { leave: '2027-02-10' }); assert.match(await page.textContent('.days'), /28°, usually/); assert.ok(await page.isVisible('text=Too far ahead for a forecast'));
  sky.on = () => ({ temp: 47, rain: 0 }); await at(page, '2027-01-30'); await tab(page, 'trips'); await page.click('.trip:has-text("Feb 10")'); await page.waitForFunction(() => /47°/.test(document.querySelector('.days').textContent)); assert.doesNotMatch(await page.textContent('.days'), /usually/); await context.close();
});
test('Without a connection the temperature is set by hand, and the trip still packs', async () => {
  const sky = { ...mild(), down: true }, { page, context, errors } = await open(app, phone, { now: NOW, sky }); await tab(page, 'trips'); await page.click('[data-do=new-trip]'); await page.fill('#t-place', 'Denver'); await page.click('[data-do=pack]');
  await page.waitForSelector('#t-hand:not([hidden])'); await page.fill('#t-temp', '20'); await page.click('[data-do=pack]'); await page.waitForSelector('.bag'); assert.equal((await trip(page)).temp, 20); assert.match(await page.textContent('.days'), /20°/); assert.deepEqual(errors, []); await context.close();
});
test('With a packed bag, no piece from home reaches the screen', async () => {
  const sky = { ...mild(), on: () => ({ temp: 71, rain: 60 }) }, { page, context, errors } = await open(app, phone, { now: NOW, sky }); await plan(page); const inside = await bag(page); await page.click('[data-do=all-in]'); assert.ok(await page.isVisible('text=Packed. From tomorrow'));
  await tab(page, 'today'); for (const id of await all(page)) assert.ok(!inside.includes(id), `${id} is in the suitcase, the evening before`);
  await at(page, '2027-01-05'); assert.equal((await page.textContent('.deg')).trim(), '71°'); assert.match(await page.textContent('.case'), /Rain likely, Denver suitcase/); assert.equal(await page.getAttribute('[data-seg=plan][data-value=work]', 'aria-pressed'), 'true');
  const seen = await all(page); for (const id of seen) assert.ok(inside.includes(id), `${id} is at home`); assert.ok(seen.size >= 4);
  await page.locator('.hero .top').focus(); for (let i = 0; i < 8; i++) { await page.keyboard.press('ArrowRight'); for (const id of await hero(page)) assert.ok(inside.includes(id), `${id} by swiping`); }
  await tab(page, 'closet'); const away = await page.$$eval('.piece', (e, ids) => e.find(x => !ids.includes(x.dataset.item)).dataset.item, inside); await page.click(`.piece[data-item="${away}"]`); assert.equal(await page.isDisabled('[data-do=around]'), true); assert.ok(await page.isVisible('text=This one is at home')); await shut(page);
  assert.deepEqual(errors, []); await context.close();
});
test('A top is worn once on a trip, until none is left', async () => {
  const { page, context } = await open(app, phone, { now: NOW }); await plan(page); await page.click('[data-do=all-in]'); const used = [];
  for (const day of ['2027-01-05', '2027-01-06', '2027-01-07']) { await at(page, day); await tab(page, 'today'); for (const id of await all(page)) assert.ok(!used.includes(id), `${id} was worn already`); used.push(await page.getAttribute('.hero .top', 'data-item')); await page.click('[data-do=wear]'); await page.waitForTimeout(200); }
  await tab(page, 'trips'); await page.click('.trip'); await page.click('[data-do=stay]'); await at(page, '2027-01-08'); assert.ok(await page.isVisible('text=Every top has been worn')); await page.click('[data-do=again]'); assert.ok(used.includes(await page.getAttribute('.hero .top', 'data-item'))); await context.close();
});
test('A trip that begins with an open suitcase asks first', async () => {
  const { page, context } = await open(app, phone, { now: NOW }); await plan(page); const ids = await bag(page); await page.click(`.bag [data-pack="${ids[0]}"]`); assert.match(await page.textContent('#left'), /10 left/);
  await tab(page, 'today'); assert.match(await page.textContent('.case'), /Denver tomorrowPack/);
  await at(page, '2027-01-05'); assert.equal(await page.locator('.hero').count(), 0); assert.ok(await page.isVisible('text=What’s in your Denver suitcase?')); await page.click('[data-do=not-gone]'); assert.equal(await page.locator('.hero').count(), 1); await page.click('#toast button'); await page.click('[data-do=all-in]'); assert.ok((await hero(page)).every(i => ids.includes(i)));
  await context.close();
});
test('Ticking the last piece closes the suitcase, and ticks of pieces that left don’t count', async () => {
  const { page, context } = await open(app, phone, { now: NOW }); await plan(page); const [first, ...rest] = await bag(page); await page.click(`.bag [data-pack="${first}"]`); const before = await page.textContent('#left');
  await page.click('[data-do=fill-bag]'); await page.click(`dialog [data-bag="${first}"]`); await shut(page); const now = await bag(page); assert.ok(!now.includes(first)); assert.equal(parseInt(await page.textContent('#left')), now.length + 5, `was ${before}`);
  await page.click('[data-do=repack]'); const list = await bag(page); assert.ok(!list.includes(first)); assert.ok(rest.length); for (const id of list) if (await page.getAttribute(`.bag [data-pack="${id}"]`, 'aria-pressed') !== 'true') await page.click(`.bag [data-pack="${id}"]`);
  assert.ok((await trip(page)).in); assert.ok(await page.isVisible('text=Packed. From tomorrow')); await context.close();
});
test('A day can be changed on its own, and a piece swapped', async () => {
  const { page, context, errors } = await open(app, phone, { now: NOW }); await plan(page); const was = await trip(page);
  await page.click('.days [data-day="1"]'); await page.click('[data-do=evening]'); assert.equal(await page.getAttribute('[data-do=evening]', 'aria-checked'), 'true'); await page.click('[data-seg=day][data-value=casual]'); const id = await page.locator('[data-do=swap-day]').first().getAttribute('data-id'); await page.locator('[data-do=swap-day]').first().click(); assert.notEqual(await page.locator('[data-do=swap-day]').first().getAttribute('data-id'), id); await shut(page);
  const t = await trip(page); assert.deepEqual(t.looks.map(l => l.plan), ['work', 'casual', 'evening', 'work']); assert.deepEqual([t.looks[0].ids, t.looks[3].ids], [was.looks[0].ids, was.looks[2].ids]); assert.deepEqual([...await bag(page)].sort(), [...new Set(t.looks.flatMap(l => l.ids))].sort()); assert.deepEqual(errors, []); await context.close();
});
test('A piece left at home is never suggested, and can come back', async () => {
  const { page, context } = await open(app, phone, { now: NOW }); await plan(page); await page.click('[data-do=all-in]'); await at(page, '2027-01-05'); const top = await page.getAttribute('.hero .top', 'data-item');
  await page.click('.case [data-do=open-trip]'); await page.click(`.bag [data-pack="${top}"]`); await page.click('[data-do=left]'); await shut(page); assert.ok(await page.isVisible('.bag >> text=At home')); await tab(page, 'today'); assert.ok(!(await all(page)).has(top));
  await tab(page, 'trips'); await page.click('.trip'); await page.click(`.bag [data-pack="${top}"]`); await page.click('[data-do=left]'); await shut(page); await tab(page, 'today'); assert.ok((await all(page)).has(top)); await context.close();
});
test('One tap unpacks: what was worn goes to the wash, the rest home, and it can be undone', async () => {
  const { page, context, errors } = await open(app, phone, { now: NOW }); await plan(page); const inside = await bag(page); await page.click('[data-do=all-in]'); await at(page, '2027-01-05'); const on = await hero(page), dirty = await page.$$eval('.hero .top, .hero .bottom', e => e.map(x => x.dataset.item)); await page.click('[data-do=wear]'); await page.waitForTimeout(200);
  await at(page, '2027-01-09'); assert.match(await page.textContent('.case'), /Back from Denver\?/); for (const id of await all(page)) assert.ok(!inside.includes(id)); await page.click('.case [data-do=unpack]'); await page.waitForTimeout(300);
  const wash = () => read(page, 'items').then(l => l.filter(([, i]) => i.laundry).map(([id]) => id).sort()); assert.deepEqual(await wash(), dirty.sort()); assert.equal(await page.locator('.case').count(), 0); assert.match(await page.textContent('#toast'), /2 pieces to the wash/); assert.ok(on.length > 2);
  await page.click('#toast button'); await page.waitForTimeout(300); assert.deepEqual(await wash(), []); assert.match(await page.textContent('.case'), /Back from Denver/); assert.deepEqual(errors, []); await context.close();
});
test('The last city comes back with one tap, and the next trip leaves out what is still away', async () => {
  const { page, context } = await open(app, phone, { now: NOW }); await plan(page); const inside = await bag(page); await page.click('[data-do=all-in]'); await at(page, '2027-01-06');
  await tab(page, 'trips'); await page.click('[data-do=new-trip]'); await page.click('[data-repeat]'); assert.equal(await page.inputValue('#t-place'), 'Denver, Colorado'); await page.fill('#t-start', '2027-01-08'); await page.click('[data-do=pack]'); await page.waitForSelector('.bag'); const next = await bag(page), kind = Object.fromEntries(await page.evaluate(async () => { const { SAMPLES } = await import('./js/samples.js'); return SAMPLES.map(i => [i.id, i.category]); })); for (const id of next) if (['top', 'bottom'].includes(kind[id])) assert.ok(!inside.includes(id), `${id} is away or needs washing`); assert.ok(next.some(id => kind[id] === 'shoes')); await context.close();
});
test('A forecast that changes repacks an untouched bag, and only warns about one being packed', async () => {
  const sky = mild(), { page, context } = await open(app, phone, { now: NOW, sky }); await plan(page, { leave: '2027-01-08' }); sky.on = () => ({ temp: 25, rain: 0 }); await at(page, '2027-01-05'); await tab(page, 'trips'); await page.click('.trip'); await page.waitForFunction(() => /25°/.test(document.querySelector('.days').textContent)); assert.equal(await page.locator('text=changed since this was planned').count(), 0);
  const ids = await bag(page); await page.click(`.bag [data-pack="${ids[0]}"]`); await page.waitForTimeout(200); sky.on = () => ({ temp: 80, rain: 0 }); await at(page, '2027-01-06'); await tab(page, 'trips'); await page.click('.trip'); await page.waitForSelector('text=changed since this was planned'); assert.deepEqual(await bag(page), ids); await context.close();
});
test('Far from home with no trip, it asks once', async () => {
  const { page, context } = await open(app, phone, { now: NOW, permissions: ['geolocation'], geolocation: { latitude: 47.61, longitude: -122.33 } }); await page.click('.deg'); await page.click('[data-do=locate]'); await page.waitForFunction(() => document.querySelector('#temp')?.value === '58'); await shut(page);
  assert.equal(await page.evaluate(() => localStorage.getItem('valet-home')), null, 'home is never guessed from the position'); assert.doesNotMatch(JSON.stringify(await read(page, 'settings')), /lat|47\.6|122\.3/);
  await tab(page, 'settings'); await page.click('[data-do=home-city]'); await page.fill('#h-city', 'Seattle'); await page.click('[data-home]');
  await context.setGeolocation({ latitude: 39.74, longitude: -104.98 }); await at(page, '2027-01-05'); await page.waitForSelector('#toast:has-text("away from home")'); await page.click('#toast button'); await page.click('[data-do=trip-here]'); assert.equal(await page.inputValue('#t-start'), '2027-01-05'); await context.close();
});
test('A trip from before suitcases opens and can be packed', async () => {
  const { page, context, errors } = await open(app, phone, { now: NOW }); await page.evaluate(async () => { const { openStore } = await import('./js/store.js'), s = await openStore(() => {}); await s.set('trips', 't-old', { place: 'Seattle', start: '2027-01-05', days: 2, work: 1, evenings: 1, shoes: 2, temp: 50, looks: [{ date: '2027-01-05', plan: 'work', ids: ['s-oxford', 's-chino', 's-loafer'] }], ids: ['s-oxford', 's-chino', 's-loafer'], seed: 0, packed: {} }); });
  await at(page, '2027-01-04', '20'); await tab(page, 'trips'); await page.click('.trip'); assert.match(await page.textContent('.days'), /50°/); await page.click('[data-do=repack]'); await page.click('.days [data-day="0"]'); await shut(page); await page.click('[data-do=all-in]'); await at(page, '2027-01-05'); assert.ok(await page.isVisible('.case:has-text("Seattle suitcase")')); assert.deepEqual(errors, []); await context.close();
});
test('Left open overnight, Valet starts the new day by itself', async () => {
  const { page, context, errors } = await open(app, phone, { now: NOW }); await plan(page); const inside = await bag(page); await page.click('[data-do=all-in]'); await tab(page, 'today'); await page.context().clock.setFixedTime(new Date('2027-01-05T08:00:00'));
  await page.evaluate(() => document.dispatchEvent(new Event('visibilitychange'))); await page.waitForSelector('.case:has-text("Denver suitcase")'); for (const id of await all(page)) assert.ok(inside.includes(id)); assert.deepEqual(errors, []); await context.close();
});

/* Found by the first review */
test('A corrected typo gets the city and its forecast', async () => {
  const sky = { ...mild(), on: () => ({ temp: 21, rain: 0 }) }, { page, context } = await open(app, phone, { now: NOW, sky }); await tab(page, 'trips'); await page.click('[data-do=new-trip]'); await page.fill('#t-place', 'Dnever'); await page.click('[data-do=pack]'); await page.waitForSelector('#t-hand:not([hidden])');
  await page.fill('#t-place', 'Denver'); assert.equal(await page.isVisible('#t-hand'), false); await page.click('[data-do=pack]'); await page.waitForSelector('.bag'); const t = await trip(page); assert.equal(t.city?.region, 'Colorado'); assert.match(await page.textContent('.days'), /21°/); await context.close();
});
test('Nothing in the sheet can change while the weather is looked up', async () => {
  const { page, context } = await open(app, phone, { now: NOW }); let go; const wait = new Promise(r => { go = r; }); await tab(page, 'trips'); await page.click('[data-do=new-trip]'); await page.fill('#t-place', 'Denver'); await page.waitForSelector('[data-city]'); await page.click('[data-city]'); await context.route(/api\.open-meteo\.com\/v1\/forecast/, async r => { await wait; await r.fallback(); });
  await page.click('[data-do=pack]'); await page.waitForTimeout(100); assert.equal(await page.$eval('dialog .body', e => e.inert), true); await page.click('[data-do=close]'); go(); await page.waitForTimeout(400); assert.equal((await read(page, 'trips')).length, 0, 'Cancel still works'); await context.close();
});
test('Back to back trips: a piece is never in two suitcases, and the next bag says what won’t be there', async () => {
  const { page, context, errors } = await open(app, phone, { now: NOW }); await plan(page); const first = await bag(page); await page.click('[data-do=all-in]'); await page.evaluate(async ids => { const { openStore } = await import('./js/store.js'); let trips; const s = await openStore((n, m) => { if (n === 'trips') trips = m; }), [, a] = [...trips][0]; await s.set('trips', 't-next', { ...a, in: null, packed: {}, place: 'Seattle', city: null, weather: { at: 0, days: {} }, start: '2027-01-08', looks: a.looks.map((l, n) => ({ ...l, date: `2027-01-${String(8 + n).padStart(2, '0')}` })) }); }, first);
  await at(page, '2027-01-07'); await page.click('.hero .top'); await shut(page).catch(() => {}); await tab(page, 'today'); await page.click('[data-do=wear]'); await page.waitForTimeout(200); await tab(page, 'trips'); await page.click('.trip:has-text("Seattle")'); assert.ok(await page.isVisible('text=Look in your Denver suitcase')); await page.click('[data-do=all-in]'); await page.waitForSelector('#toast:has-text("Some of these are in your Denver suitcase")');
  assert.ok(!(await read(page, 'trips')).find(([id]) => id === 't-next')[1].in); await page.click('#toast button'); await page.waitForTimeout(300); const all = Object.fromEntries(await read(page, 'trips')); assert.ok(all['t-next'].in); assert.equal(Object.values(all).filter(t => t.in && !t.home).length, 1); assert.deepEqual((await read(page, 'items')).filter(([, i]) => i.laundry), [], 'what goes on to the next city isn’t in the wash'); assert.deepEqual(errors, []); await context.close();
});
test('An evening outfit adds to the day, and both tops are done for this trip', async () => {
  const { page, context } = await open(app, phone, { now: NOW }); await plan(page, { type: 'leisure' }); await page.click('[data-do=all-in]'); await at(page, '2027-01-05'); const day = await page.getAttribute('.hero .top', 'data-item'); await page.click('[data-do=wear]'); await page.waitForTimeout(100); await page.click('[data-seg=plan][data-value=evening]'); let night;
  for (let i = 0; i < 10 && (night = await page.getAttribute('.hero .top', 'data-item')) === day; i++) await page.click('[data-do=shuffle]'); assert.notEqual(night, day); await page.click('[data-do=wear]'); await page.waitForTimeout(200); await at(page, '2027-01-06'); const seen = await all(page); assert.ok(!seen.has(day) && !seen.has(night)); await context.close();
});
test('Staying longer dresses the new day for its own weather once the forecast is there', async () => {
  const sky = { ...mild(), on: d => ({ temp: d === '2027-01-08' ? 85 : 40, rain: 0 }) }, { page, context } = await open(app, phone, { now: NOW, sky }); await plan(page); await page.click('[data-do=all-in]'); await at(page, '2027-01-07'); await tab(page, 'trips'); await page.click('.trip'); await page.click('[data-do=stay]'); await page.waitForFunction(() => /85°/.test(document.querySelector('.days').textContent)); const t = await trip(page);
  assert.ok(!t.looks.at(-1).ids.some(i => ['s-camel', 's-blazer', 's-check', 's-chore'].includes(i)), t.looks.at(-1).ids.join()); assert.ok(t.ids.length >= 5); await context.close();
});
test('What is worn when the suitcase is closed on the day itself comes along', async () => {
  const { page, context } = await open(app, phone, { now: NOW }); await plan(page, { leave: '2027-01-04' }); const planned = await bag(page); await page.click('[data-do=back]'); await page.evaluate(async ids => { const { openStore } = await import('./js/store.js'), { SAMPLES } = await import('./js/samples.js'), s = await openStore(() => {}), pick = c => SAMPLES.find(i => i.category === c && !ids.includes(i.id)).id; await s.set('wears', '2027-01-04', { ids: [pick('top'), pick('bottom')] }); }, planned);
  await at(page, '2027-01-04'); await page.click('[data-do=all-in]'); const on = await hero(page), t = await trip(page); assert.ok(on.every(i => t.ids.includes(i) && t.packed[i])); assert.ok(on.some(i => !planned.includes(i))); await context.close();
});
test('On a trip, home isn’t learned, and what is set for the trip ends with it', async () => {
  const { page, context } = await open(app, phone, { now: NOW, permissions: ['geolocation'], geolocation: { latitude: 39.74, longitude: -104.98 } }); await plan(page, { leave: '2027-01-04' }); await page.click('[data-do=all-in]'); await page.evaluate(async () => { const { openStore } = await import('./js/store.js'); let was; const s = await openStore((n, m) => { if (n === 'settings') was = m.get('main'); }); await s.set('settings', 'main', { ...was, geo: true, temp: 38 }); });
  await at(page, '2027-01-04', '12'); await page.waitForTimeout(300); assert.equal(await page.evaluate(() => localStorage.getItem('valet-home')), null); await page.click('.deg'); await page.click('[data-seg=layer][data-value=off]'); await shut(page);
  await tab(page, 'trips'); await page.click('.trip'); await page.click('[data-do=unpack]'); await tab(page, 'today'); await page.click('.deg'); assert.equal(await page.getAttribute('[data-seg=layer][data-value=auto]', 'aria-pressed'), 'true'); await context.close();
});
test('Undo puts back exactly what was ticked, and leaves in the wash what was there', async () => {
  const { page, context } = await open(app, phone, { now: NOW }); await plan(page); const [one] = await bag(page); await page.click(`.bag [data-pack="${one}"]`); await page.click('[data-do=all-in]'); await page.click('#toast button'); await page.waitForTimeout(150); const t = await trip(page); assert.ok(!t.in); assert.deepEqual(Object.entries(t.packed).filter(([, v]) => v).map(([k]) => k), [one]); await context.close();
});
test('A piece removed from the closet doesn’t keep the suitcase open', async () => {
  const { page, context } = await open(app, phone, { now: NOW }); await plan(page); const [gone] = await bag(page); await tab(page, 'closet'); await page.click(`.piece[data-item="${gone}"]`); await page.click('dialog [data-do=delete]'); await page.waitForTimeout(300); await tab(page, 'trips'); await page.click('.trip'); for (const id of await bag(page)) await page.click(`.bag [data-pack="${id}"]`); assert.ok((await trip(page)).in); await context.close();
});
test('A forecast that lands leaves the chosen plan alone', async () => {
  const { page, context } = await open(app, phone, { now: NOW }); await plan(page, { leave: '2027-01-04' }); await page.click('[data-do=all-in]'); let go; const wait = new Promise(r => { go = r; }); await context.route(/api\.open-meteo\.com\/v1\/forecast/, async r => { await wait; await r.fallback(); }); await at(page, '2027-01-04', '23'); await page.click('[data-seg=plan][data-value=casual]'); await page.click('[data-do=shuffle]'); const on = await hero(page); go(); await page.waitForTimeout(700);
  assert.equal(await page.getAttribute('[data-seg=plan][data-value=casual]', 'aria-pressed'), 'true'); assert.deepEqual(await hero(page), on); await context.close();
});
test('Two cities with one name can both be repeated, and days that have passed can’t be packed', async () => {
  const { page, context } = await open(app, phone, { now: NOW }); await page.evaluate(async () => { const { openStore } = await import('./js/store.js'), s = await openStore(() => {}); for (const [id, region, lat, start] of [['a', 'Oregon', 45.5, '2026-11-01'], ['b', 'Maine', 43.7, '2026-12-01']]) await s.set('trips', id, { place: 'Portland', city: { name: 'Portland', region, lat, lon: -100 }, start, days: 2, type: 'business', looks: [], ids: [], home: '2026-12-05T00:00:00Z' }); });
  await at(page, '2027-01-04'); await tab(page, 'trips'); await page.click('[data-do=new-trip]'); assert.deepEqual(await page.$$eval('[data-repeat]', e => e.map(x => x.textContent)), ['Repeat Portland, Maine', 'Portland, Oregon']); await page.click('[data-repeat="1"]'); assert.equal(await page.inputValue('#t-place'), 'Portland, Oregon');
  await page.evaluate(() => { const e = document.querySelector('#t-start'); e.value = '2026-12-20'; e.dispatchEvent(new Event('change', { bubbles: true })); }); await page.click('[data-do=pack]'); await page.waitForSelector('#toast:has-text("Those days have passed")'); await context.close();
});
test('A second phone doesn’t open a suitcase that the first one closed', async () => {
  const cloud = makeCloud(); cloud.addOwner('sam@example.com', 'long enough 1'); const member = async () => { const o = await open(app, phone, { now: NOW }); await cloud.attach(o.context); const { page } = o; await tab(page, 'settings'); await page.click('.settings [data-do=sign-in]'); await page.fill('#s-email', 'sam@example.com'); await page.fill('#s-pass', 'long enough 1'); await page.click('[data-do=sign-go]'); await page.waitForFunction(() => !document.querySelector('#sheet').innerHTML); return o; };
  const a = await member(); await plan(a.page); await a.page.waitForTimeout(3000); const b = await member(); await b.page.waitForTimeout(2500); await tab(b.page, 'trips'); await b.page.waitForSelector('.trip'); await b.context.setOffline(true);
  await a.page.click('[data-do=all-in]'); await a.page.waitForTimeout(3500); const saved = () => { const r = [...cloud.live('trips').values()][0]; return (r.data || r); }; assert.ok(saved().in); await b.context.setOffline(false); await b.context.route(/rest\/v1\/records/, async r => { await new Promise(ok => setTimeout(ok, 1500)); await r.fallback(); });
  await at(b.page, '2027-01-05'); await b.page.waitForTimeout(6000); assert.ok(saved().in, 'still closed'); assert.ok(await b.page.isVisible('.case:has-text("Denver suitcase")')); await a.context.close(); await b.context.close();
});

/* Found by the second review */
test('Two planned trips share the coat and shoes, but not the tops', async () => {
  const { page, context } = await open(app, phone, { now: NOW, sky: { ...mild(), on: () => ({ temp: 25, rain: 0 }) } }); await page.evaluate(async () => { const { openStore } = await import('./js/store.js'), s = await openStore(() => {}); await s.set('settings', 'main', { samples: false }); const put = (n, category, kind, warmth, formality) => s.set('items', 'i-' + n, { name: n, category, kind, color: '#333', warmth, formality, added: '2026-01-01' }); for (let n = 0; n < 7; n++) await put('top' + n, 'top', 'shirt', 2, 4); for (let n = 0; n < 3; n++) await put('leg' + n, 'bottom', 'trousers', 2, 4); await put('coat', 'layer', 'coat', 5, 4); await put('shoe', 'shoes', 'loafers', 2, 4); });
  await at(page, '2027-01-04'); await plan(page); const a = await bag(page); await page.click('[data-do=back]'); await plan(page, { city: 'Seattle', leave: '2027-01-08' }); const b = await bag(page); for (const l of [a, b]) assert.ok(l.includes('i-coat') && l.includes('i-shoe'), l.join()); assert.deepEqual(a.filter(i => /top/.test(i) && b.includes(i)), []); await context.close();
});
test('A second business trip repeats the shirts rather than bringing a T-shirt', async () => {
  const { page, context } = await open(app, phone, { now: NOW }); await plan(page); const a = await bag(page); await page.click('[data-do=back]'); await plan(page, { city: 'Seattle', leave: '2027-01-08' }); const t = (await read(page, 'trips')).map(x => x[1]).find(x => x.place === 'Seattle'); assert.ok(!t.ids.includes('s-tee'), t.ids.join()); assert.ok(t.ids.some(i => a.includes(i))); await context.close();
});
test('On a trip, the weather settings change what is shown, and stay with the trip', async () => {
  const { page, context } = await open(app, phone, { now: NOW, sky: { ...mild(), on: () => ({ temp: 45, rain: 0 }) } }); await plan(page, { leave: '2027-01-04' }); await page.click('[data-do=all-in]'); await tab(page, 'today'); const n = c => page.locator(`.hero .${c}`).count(); assert.equal(await n('layer'), 1);
  await page.click('.deg'); await page.click('[data-seg=layer][data-value=off]'); await shut(page); assert.equal(await n('layer'), 0); await at(page, '2027-01-04', '10'); assert.equal(await n('layer'), 0, 'also after reopening'); await page.click('.deg'); await page.click('[data-seg=layer][data-value=auto]'); await page.click('[data-seg=shoes][data-value=off]'); await shut(page); assert.deepEqual([await n('layer'), await n('shoes')], [1, 0]);
  await page.click('.deg'); await page.fill('#temp', '95'); await shut(page); assert.equal(await n('layer'), 0); await tab(page, 'trips'); await page.click('.trip'); await page.click('[data-do=unpack]'); await tab(page, 'today'); assert.equal(await n('shoes'), 1, 'at home as before'); await context.close();
});
test('A closed bag for a later trip is opened again, not ended, when an earlier one needs its pieces', async () => {
  const { page, context } = await open(app, phone, { now: NOW }); await plan(page); const [, t] = (await read(page, 'trips'))[0]; await page.evaluate(async t => { const { openStore } = await import('./js/store.js'), s = await openStore(() => {}); await s.set('trips', 't-later', { ...t, place: 'Seattle', start: '2027-01-12', looks: [], in: 'x', packed: Object.fromEntries(t.ids.map(i => [i, true])) }); }, t);
  await at(page, '2027-01-04'); await tab(page, 'trips'); await page.click('.trip:has-text("Denver")'); await page.click('[data-do=all-in]'); await page.click('#toast button:has-text("Open Seattle")'); await page.waitForTimeout(200); const all = Object.fromEntries(await read(page, 'trips')); assert.ok(!all['t-later'].in && !all['t-later'].home); assert.equal(Object.values(all).filter(x => x.in).length, 1); await context.close();
});
test('Leaving again on the day of return never puts what is worn in two bags', async () => {
  const { page, context } = await open(app, phone, { now: NOW }); await plan(page, { days: 1 }); await page.click('[data-do=all-in]'); await at(page, '2027-01-05'); await page.click('[data-do=wear]'); await page.waitForTimeout(150); await tab(page, 'trips'); await plan(page, { city: 'Seattle', leave: '2027-01-05' }); await page.click('[data-do=all-in]'); await page.click('#toast button:has-text("Unpack Denver")'); await page.waitForTimeout(300);
  const all = (await read(page, 'trips')).map(x => x[1]).filter(x => x.in && !x.home); assert.equal(all.length, 1); assert.deepEqual((await read(page, 'items')).filter(([id, i]) => i.laundry && all[0].ids.includes(id)), []); await context.close();
});
test('Taking a piece out of a closed bag brings in nothing from home', async () => {
  const { page, context } = await open(app, phone, { now: NOW }); await plan(page); await page.click('[data-do=all-in]'); const ids = await bag(page); await page.click('[data-do=fill-bag]'); await page.click(`dialog [data-bag="${ids[0]}"]`); assert.equal(await page.getAttribute(`dialog [data-bag="${ids[0]}"]`, 'aria-pressed'), 'false'); await shut(page); assert.deepEqual(await bag(page), ids); assert.equal((await trip(page)).packed[ids[0]], false); await context.close();
});
test('A day keeps one outfit for the day and one for the evening, whichever is corrected', async () => {
  const { page, context } = await open(app, phone, { now: NOW }); const log = async p => { await page.click(`[data-seg=plan][data-value=${p}]`); await page.click('[data-do=shuffle]'); await page.click('[data-do=wear]'); await page.waitForTimeout(120); return hero(page); }, saved = async () => (await read(page, 'wears'))[0]?.[1];
  await log('work'); const night = await log('evening'), day = await log('work'); let w = await saved(); assert.deepEqual([w.ids, w.also], [day, night]); await page.click('[data-do=wear]'); await page.waitForTimeout(120); w = await saved(); assert.deepEqual([w.ids, w.plan, w.also], [night, 'evening', undefined]); await context.close();
});
test('Two letters are never enough to choose a city unseen', async () => { const { page, context } = await open(app, phone, { now: NOW }); await tab(page, 'trips'); await page.click('[data-do=new-trip]'); await page.fill('#t-place', 'De'); await page.click('[data-do=pack]'); await page.waitForSelector('#toast:has-text("Two letters")'); await page.click('[data-city]'); await page.click('[data-do=pack]'); await page.waitForSelector('.bag'); assert.equal((await trip(page)).place, 'Denver'); await context.close(); });

/* Found by the third review */
test('With the first bag closed, the next trip still gets the only coat and shoes', async () => {
  const { page, context } = await open(app, phone, { now: NOW, sky: { ...mild(), on: () => ({ temp: 25, rain: 0 }) } }); await page.evaluate(async () => { const { openStore } = await import('./js/store.js'), s = await openStore(() => {}); await s.set('settings', 'main', { samples: false }); const put = (n, category, kind, warmth) => s.set('items', 'i-' + n, { name: n, category, kind, color: '#333', warmth, formality: 4, added: '2026-01-01' }); for (let n = 0; n < 7; n++) await put('top' + n, 'top', 'shirt', 2); for (let n = 0; n < 3; n++) await put('leg' + n, 'bottom', 'trousers', 2); await put('coat', 'layer', 'coat', 5); await put('shoe', 'shoes', 'loafers', 2); });
  await at(page, '2027-01-04'); await plan(page); await page.click('[data-do=all-in]'); await page.click('[data-do=back]'); await plan(page, { city: 'Seattle', leave: '2027-01-08' }); for (let k = 0; k < 2; k++) { const b = await bag(page); assert.ok(b.includes('i-coat') && b.includes('i-shoe'), b.join()); assert.equal(await page.locator('text=be here for this trip').count(), 0); await page.click('[data-do=repack]'); } await context.close();
});
test('Correcting the evening outfit after reopening leaves the day’s outfit alone', async () => {
  const { page, context } = await open(app, phone, { now: NOW }); await plan(page, { type: 'leisure', leave: '2027-01-04' }); await page.click('[data-do=all-in]'); await tab(page, 'today'); await page.click('[data-do=wear]'); await page.waitForTimeout(120); const day = await hero(page); await page.click('[data-seg=plan][data-value=evening]'); await page.click('[data-do=shuffle]'); await page.click('[data-do=wear]'); await page.waitForTimeout(150);
  await at(page, '2027-01-04', '21'); assert.equal(await page.getAttribute('[data-seg=plan][data-value=evening]', 'aria-pressed'), 'true'); await page.click('[data-do=shuffle]'); await page.click('[data-do=wear]'); await page.waitForTimeout(150); const w = (await read(page, 'wears'))[0][1]; assert.deepEqual(w.also, day); assert.equal(w.plan, 'evening'); await context.close();
});

/* Changing a trip after it was made */
const days = async (page, n) => { while (+await page.textContent('#s-days') !== n) await page.click(`[data-step=days][data-by="${+await page.textContent('#s-days') < n ? 1 : -1}"]`); }, gone = page => page.waitForFunction(() => !document.querySelector('#sheet').innerHTML);
test('A trip’s city, dates and length can be changed, with Undo, and what was ticked stays', async () => {
  const sky = mild(); sky.on = () => ({ temp: 40, rain: 0 }); const { page, context, errors } = await open(app, phone, { now: NOW, sky }); await plan(page); const was = await trip(page), one = (await bag(page))[0]; await page.click(`.bag [data-pack="${one}"]`);
  await page.click('[data-do=change-trip]'); assert.equal(await page.textContent('#sheet-title'), 'Change Trip'); assert.deepEqual([await page.inputValue('#t-place'), await page.inputValue('#t-start'), await page.textContent('#s-days')], ['Denver, Colorado', '2027-01-05', '3']); assert.equal(await page.locator('[data-repeat]').count(), 0);
  await page.fill('#t-start', '2027-01-07'); await days(page, 5); await page.click('[data-do=pack]'); await gone(page); await page.waitForSelector('#toast:has-text("Trip changed")'); let t = await trip(page);
  assert.deepEqual([t.start, t.days, t.place, t.looks.length, Object.keys(t.weather.days)[0]], ['2027-01-07', 5, 'Denver', 5, '2027-01-07']); assert.deepEqual(t.looks.slice(0, 3).map(l => l.ids), was.looks.map(l => l.ids), 'the outfits moved along'); assert.equal(t.packed[one], true); assert.equal(await page.getAttribute(`.bag [data-pack="${one}"]`, 'aria-pressed'), 'true');
  await page.click('#toast button'); await page.waitForTimeout(200); t = await trip(page); assert.deepEqual([t.start, t.days, t.looks.map(l => l.ids)], ['2027-01-05', 3, was.looks.map(l => l.ids)]); assert.equal((await read(page, 'trips')).length, 1);
  await page.click('[data-do=change-trip]'); await page.click('[data-do=pack]'); await gone(page); assert.deepEqual((await trip(page)).looks, t.looks, 'nothing changed, nothing happens'); assert.deepEqual(errors, []); await context.close();
});
test('Another city brings its own weather, and an outfit of the user’s that makes no sense there is named', async () => {
  const sky = mild(); let temp = 25; sky.on = () => ({ temp, rain: 0 }); const { page, context } = await open(app, phone, { now: NOW, sky }); await plan(page); await page.click('.days [data-day="0"]'); await page.locator('dialog [data-do=swap-day]').first().click(); await page.waitForTimeout(150); await shut(page); assert.ok((await trip(page)).looks[0].mine);
  temp = 88; await page.click('[data-do=change-trip]'); await page.fill('#t-place', 'Lisbon'); await page.waitForSelector('[data-city]'); await page.click('[data-city]'); await page.click('[data-do=pack]'); await gone(page); await page.waitForSelector('#toast:has-text("Your outfit for Jan 5 didn’t fit any more")').catch(async () => assert.fail(await page.textContent('#toast')));
  const t = await trip(page); assert.deepEqual([t.place, t.city.name, t.weather.days['2027-01-06'].temp], ['Lisbon', 'Lisbon', 88]); assert.equal(await page.textContent('.page h1'), 'Lisbon'); const { SAMPLES } = await import('../js/samples.js'); assert.ok(!t.ids.some(i => SAMPLES.find(s => s.id === i).category === 'layer')); await context.close();
});
test('A trip under way keeps the days that were worn, and Today follows the change', async () => {
  const { page, context, errors } = await open(app, phone, { now: NOW }); await plan(page); await page.click('[data-do=all-in]'); await at(page, '2027-01-05'); await page.click('[data-do=wear]'); await page.waitForTimeout(200); await at(page, '2027-01-06'); await tab(page, 'trips'); await page.click('.trip'); await page.click('[data-do=change-trip]');
  assert.match(await page.textContent('dialog'), /You wore something from this suitcase on .*5, so the trip keeps that day/); assert.equal(await page.getAttribute('#t-start', 'max'), '2027-01-05'); await page.fill('#t-start', '2027-01-06'); await page.click('[data-do=pack]'); await page.waitForSelector('#toast:has-text("has to keep the days you wore")'); assert.ok(await page.locator('dialog[open]').count());
  await page.fill('#t-start', '2027-01-05'); await days(page, 5); await page.click('[data-do=pack]'); await gone(page); const t = await trip(page); assert.equal(t.days, 5); assert.ok(t.in); await at(page, '2027-01-08'); assert.ok((await hero(page)).every(i => t.ids.includes(i)), 'the added day is dressed from the suitcase'); assert.deepEqual(errors, []); await context.close();
});
for (const [name, pose] of Object.entries(POSES)) test(`Change Trip fits: ${name}`, async () => {
  const { page, context } = await open(app, pose, { now: NOW }), side = pose.w - (pose.right || 0); await plan(page); for (const size of ['100%', '150%']) { await page.evaluate(s => { document.documentElement.style.fontSize = s; }, size); for (const r of await page.evaluate(() => [...document.querySelectorAll('.head button')].map(e => { const r = e.getBoundingClientRect(); return [r.left, r.right, r.height, e.scrollWidth - e.clientWidth]; }))) assert.ok(r[0] >= 0 && r[1] <= side + 0.5 && r[2] >= 43.5 && r[3] <= 1, `${name}, ${size}: ${r}`); assert.equal(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth), 0); }
  await page.evaluate(() => { document.documentElement.style.fontSize = ''; }); await page.click('[data-do=change-trip]'); const [b, d] = await page.evaluate(() => ['dialog [data-do=pack]', 'dialog'].map(q => { const r = document.querySelector(q).getBoundingClientRect(); return [r.top, r.bottom, r.left, r.right]; })); assert.ok(b[1] <= pose.h && b[0] >= d[0] && d[3] <= side + 0.5, name); await context.close();
});
