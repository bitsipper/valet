// A trip from planning to unpacking, in the app. The weather service is a stand-in, and so is the date.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { start, open, mild, POSES } from './helpers.mjs';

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
  await at(page, '2027-01-05'); assert.equal((await page.textContent('.deg')).trim(), '71°'); assert.match(await page.textContent('.case'), /Denver suitcase, rain likely/); assert.equal(await page.getAttribute('[data-seg=plan][data-value=work]', 'aria-pressed'), 'true');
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
  await tab(page, 'trips'); await page.click('[data-do=new-trip]'); await page.click('[data-repeat=Denver]'); assert.equal(await page.inputValue('#t-place'), 'Denver, Colorado'); await page.fill('#t-start', '2027-01-08'); await page.click('[data-do=pack]'); await page.waitForSelector('.bag'); for (const id of await bag(page)) assert.ok(!inside.includes(id), `${id} is still away`); await context.close();
});
test('A forecast that changes repacks an untouched bag, and only warns about one being packed', async () => {
  const sky = mild(), { page, context } = await open(app, phone, { now: NOW, sky }); await plan(page, { leave: '2027-01-08' }); sky.on = () => ({ temp: 25, rain: 0 }); await at(page, '2027-01-05'); await tab(page, 'trips'); await page.click('.trip'); await page.waitForFunction(() => /25°/.test(document.querySelector('.days').textContent)); assert.equal(await page.locator('text=changed since this was planned').count(), 0);
  const ids = await bag(page); await page.click(`.bag [data-pack="${ids[0]}"]`); await page.waitForTimeout(200); sky.on = () => ({ temp: 80, rain: 0 }); await at(page, '2027-01-06'); await tab(page, 'trips'); await page.click('.trip'); await page.waitForSelector('text=changed since this was planned'); assert.deepEqual(await bag(page), ids); await context.close();
});
test('Far from home with no trip, it asks once', async () => {
  const { page, context } = await open(app, phone, { now: NOW, permissions: ['geolocation'], geolocation: { latitude: 41.98, longitude: -87.8 } }); await page.click('.deg'); await page.click('[data-do=locate]'); await page.waitForFunction(() => document.querySelector('#temp')?.value === '50'); await shut(page);
  assert.deepEqual(JSON.parse(await page.evaluate(() => localStorage.getItem('valet-home'))), { lat: 42, lon: -88 }, 'only a rough position is kept, on the phone'); assert.doesNotMatch(JSON.stringify(await read(page, 'settings')), /lat|41\.9|87\.8/);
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
