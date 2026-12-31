import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { start, open, POSES, mild } from './helpers.mjs';

let app;
before(async () => { app = await start(); });
after(() => app.stop());

// Everything a person can tap or must read, with where it is on screen.
const boxes = (page, selector) => page.$$eval(selector, els => els.filter(e => e.checkVisibility() && !e.closest('[hidden]')).map(e => { const r = e.getBoundingClientRect(); return { name: (e.getAttribute('aria-label') || e.textContent || e.className).trim().slice(0, 40), x: r.left, y: r.top, r: r.right, b: r.bottom, w: r.width, h: r.height }; }));
const hits = (a, b) => a.x < b.r - 1 && a.r > b.x + 1 && a.y < b.b - 1 && a.b > b.y + 1;

function check(list, pose, where) {
  const strip = pose.strip && { x: pose.w - 84, y: 0, r: pose.w, b: pose.strip };
  for (const b of list) {
    assert.ok(b.x >= -1 && b.r <= pose.w + 1, `${where}: "${b.name}" runs off the side (${b.x | 0} to ${b.r | 0} of ${pose.w})`);
    if (strip) assert.ok(!hits(b, strip), `${where}: "${b.name}" is under the clock and camera`);
  }
}

// The main button of a sheet is in view and really on top, without scrolling.
async function onScreen(page, pose, name, where, root = 'dialog') {
  const [b] = await boxes(page, `${root} [data-do=${name}]`);
  assert.ok(b.y >= 0 && b.b <= pose.h - (pose.bottom || 0) + 1, `${where}: "${b.name}" needs scrolling to reach (${b.y | 0} to ${b.b | 0} of ${pose.h})`);
  assert.ok(await page.evaluate(([x, y, n]) => document.elementFromPoint(x, y)?.closest(`[data-do=${n}]`), [(b.x + b.r) / 2, (b.y + b.b) / 2, name]), `${where}: something covers "${b.name}"`);
}

for (const [name, pose] of Object.entries(POSES)) {
  test(`Today fits: ${name}`, async () => {
    const { page, context, errors } = await open(app, pose);
    const controls = await boxes(page, '.lead h1, .deg, .card, .card button, .dock button'), clothes = await boxes(page, '.hero .cloth');
    check(controls, pose, name); check(clothes, pose, name);
    for (const b of controls) assert.ok(b.y >= 0 && b.b <= pose.h + 1, `${name}: "${b.name}" is off screen`);
    const [card] = await boxes(page, '.card'), dock = await boxes(page, '.dock > *');
    for (const d of dock) { assert.ok(!hits(card, d), `${name}: the tabs cover the card`); for (const c of clothes) assert.ok(!hits(c, d), `${name}: the tabs cover ${c.name}`); }
    for (const b of await boxes(page, '.card button:not(.text), .dock button, .deg')) assert.ok(b.w >= 43.5 && b.h >= 43.5, `${name}: "${b.name}" is ${b.w | 0}x${b.h | 0}, too small to tap`);
    const [deg] = await boxes(page, '.deg');
    for (const c of clothes) assert.ok(!hits(c, deg), `${name}: ${c.name} covers the temperature`);
    assert.deepEqual(errors, []);
    await context.close();
  });
  test(`Labels fit their buttons with Gemini on: ${name}`, async () => {
    const { page, context } = await open(app, pose, { connected: true });
    // A label that is wider than its button spills over whatever is beside it.
    const spills = () => page.$$eval('.card button, .bar button, .body button', els => els.filter(e => e.checkVisibility() && !e.closest('[hidden]')).flatMap(e => { const r = document.createRange(); r.selectNodeContents(e); const t = r.getBoundingClientRect(), b = e.getBoundingClientRect(); return t.left < b.left - 1 || t.right > b.right + 1 ? [`${e.textContent.trim()} (${t.width | 0} in ${b.width | 0})`] : []; }));
    const whole = async where => { assert.deepEqual(await spills(), [], where); const [card] = await boxes(page, '.card'), list = await boxes(page, '.card, .card button'); check(list, pose, where); for (const b of list) assert.ok(b.b <= pose.h + 1 && b.y >= 0, `${where}: "${b.name}" is off screen`); for (const d of [...await boxes(page, '.dock > *'), ...await boxes(page, '.deg')]) assert.ok(!hits(card, d), `${where}: the card covers "${d.name}"`); };
    await whole(`${name}, Wear Today`);
    await page.click('[data-do=wear]'); await whole(`${name}, Wearing This`);
    await page.click('[data-tab-to=settings]'); await page.click('[data-do=my-style]'); await onScreen(page, pose, 'style-go', `${name}, My Style`); assert.deepEqual(await spills(), []);
    await context.close();
  });
  test(`Today still fits with a pinned piece and a long reason: ${name}`, async () => {
    const { page, context } = await open(app, pose, { connected: true });
    await page.route('**/functions/v1/**', r => r.abort());
    await page.click('[data-tab-to=closet]'); await page.click('.piece:has-text("Chore")'); await page.click('dialog [data-do=around]'); await page.waitForSelector('.around:not([hidden])');
    for (const length of [100, 180]) {
      await page.$eval('.why', (e, n) => { e.innerHTML = '<b>Picked for your style</b>' + 'Navy over white looks sharp and calm. '.repeat(9).slice(0, n); }, length);
      const [card] = await boxes(page, '.card'), [deg] = await boxes(page, '.deg'), [day] = await boxes(page, '.lead h1'), where = `${name}, ${length} letters`;
      for (const b of [card, deg, day, ...await boxes(page, '.card button')]) assert.ok(b.y >= 0 && b.b <= pose.h + 1, `${where}: "${b.name}" is off screen (${b.y | 0} to ${b.b | 0})`);
      assert.ok(!hits(card, deg) && !hits(card, day), `${where}: the card covers the temperature or day`);
      assert.ok(await page.$eval('.why', e => { e.scrollTop = 1e4; return e.scrollHeight - e.clientHeight - e.scrollTop < 2; }), `${where}: the end of the reason can't be reached`);
    }
    await page.click('[data-tab-to=trips]'); await page.click('[data-do=new-trip]'); await page.click('dialog [data-do=pack]'); await page.waitForSelector('dialog #toast.on'); await page.waitForTimeout(400);
    await onScreen(page, pose, 'pack', `${name}, New Trip after an error`); check(await boxes(page, 'dialog #toast'), pose, `${name}, error message`);
    await context.close();
  });
  test(`Closet, Trips and sheets fit: ${name}`, async () => {
    const { page, context, errors } = await open(app, pose);
    const wide = () => page.evaluate(() => document.documentElement.scrollWidth - innerWidth);
    await page.click('[data-tab-to=closet]'); check(await boxes(page, '.page .head > *, .note, .seg button, .piece'), pose, `${name}, Closet`); assert.equal(await wide(), 0);
    await page.click('[data-tab-to=settings]'); check(await boxes(page, '.settings > *, .settings button'), pose, `${name}, Settings`); assert.equal(await wide(), 0); await page.click('[data-tab-to=closet]');
    await page.click('#add'); check(await boxes(page, 'dialog, dialog button'), pose, `${name}, Add Clothes`); await page.click('dialog [data-do=close]');
    await page.click('[data-tab-to=trips]'); await page.click('[data-do=new-trip]'); await page.fill('#t-place', 'Seattle');
    check(await boxes(page, 'dialog, dialog button, dialog input'), pose, `${name}, New Trip`); await onScreen(page, pose, 'pack', `${name}, New Trip`);
    const [list] = await boxes(page, 'dialog .list'); for (const b of await boxes(page, 'dialog .list button')) assert.ok(b.r <= list.r && b.x >= list.x, `${name}, New Trip: "${b.name}" is cut off`);
    await page.waitForSelector('[data-city]'); check(await boxes(page, 'dialog button, dialog input'), pose, `${name}, New Trip with a city`); await onScreen(page, pose, 'pack', `${name}, New Trip with a city`);
    await page.click('[data-do=pack]'); await page.waitForSelector('.bag'); check(await boxes(page, '.page .head > *, .offer, .offer button, .bag, .bag button, .list'), pose, `${name}, Trip`); assert.equal(await wide(), 0);
    for (const [open, sel] of [['.days [data-day="0"]', 'a day'], ['[data-do=fill-bag]', 'the bag']]) { await page.click(open); check(await boxes(page, 'dialog, dialog .bar button, dialog .list button, dialog input, dialog .seg button'), pose, `${name}, ${sel}`); await page.click('dialog [data-do=close]'); await page.waitForFunction(() => !document.querySelector('#sheet').innerHTML); }
    await page.click('[data-do=delete-trip]'); await page.click('[data-do=new-trip]'); await page.fill('#t-place', 'Seattle'); await page.fill('#t-start', await page.evaluate(() => new Date().toLocaleDateString('en-CA'))); await page.click('[data-do=pack]'); await page.waitForSelector('.bag');
    await page.click('[data-tab-to=today]'); check(await boxes(page, '.lead, .empty h2, .empty button'), pose, `${name}, an open suitcase`); await onScreen(page, pose, 'all-in', `${name}, an open suitcase`, '#view');
    await page.click('[data-do=all-in]'); await page.waitForSelector('.hero'); check(await boxes(page, '.card, .card button'), pose, `${name}, Today on a trip`); await onScreen(page, pose, 'wear', `${name}, Today on a trip`, '#view'); assert.equal(await wide(), 0);
    assert.deepEqual(errors, []);
    await context.close();
  });
}

test('No piece of clothing sits on the fold when open sideways', async () => {
  for (const name of ['open sideways, app', 'open sideways, Safari', 'open sideways, app on iOS 27.2']) {
    const pose = POSES[name], { page, context } = await open(app, pose), fold = pose.w / 2;
    for (const b of await boxes(page, '.hero .cloth, .card, .looks button')) assert.ok(b.r <= fold + 1 || b.x >= fold - 1, `${name}: "${b.name}" crosses the fold on Today`);
    await page.click('[data-tab-to=closet]');
    const clear = async (sel, where) => { for (const b of await boxes(page, sel)) assert.ok(b.r <= fold + 1 || b.x >= fold - 1, `${name}: "${b.name}" crosses the fold in ${where} (${b.x | 0} to ${b.r | 0})`); };
    await clear('.piece, .page button', 'Closet');
    await page.click('[data-tab-to=settings]'); await clear('.settings button, .settings .list', 'Settings');
    await page.click('[data-tab-to=trips]'); await page.click('[data-do=new-trip]'); await page.fill('#t-place', 'Seattle'); await page.click('[data-do=pack]'); await page.waitForSelector('.bag');
    await clear('.offer button, .bag button, .days figure, .list button, .page > .btn', 'a trip'); await page.click('[data-do=back]'); await clear('.trip', 'Trips');
    await page.click('[data-do=new-trip]'); await page.fill('#t-place', 'Seattle'); await page.fill('#t-start', await page.evaluate(() => new Date().toLocaleDateString('en-CA'))); await page.click('[data-do=pack]'); await page.waitForSelector('.bag'); await page.locator('.bag button').first().click(); await page.click('[data-tab-to=today]'); await page.waitForSelector('[data-do=ticked-in]'); await clear('.empty button', 'an open suitcase');
    await context.close();
  }
});

test('Opening and closing the phone keeps the outfit and typed text', async () => {
  const closed = POSES['closed, app'], opened = POSES['open sideways, app'];
  const { page, context, cdp } = await open(app, closed), ids = () => page.$$eval('.hero .cloth', e => e.map(x => x.dataset.item));
  const turn = async p => { await cdp.send('Emulation.setSafeAreaInsetsOverride', { insets: { top: p.top || 0, right: p.right || 0, bottom: p.bottom || 0, left: 0 } }); await page.setViewportSize({ width: p.w, height: p.h }); await page.waitForTimeout(400); };
  await page.click('[data-do=shuffle]'); const before = await ids();
  await turn(opened); assert.deepEqual(await ids(), before); check(await boxes(page, '.card, .deg, .dock > *'), opened, 'after opening');
  await page.click('#add'); await page.click('[data-do=manual]'); await page.fill('#f-name', 'Half typed');
  await turn(closed); assert.equal(await page.inputValue('#f-name'), 'Half typed'); check(await boxes(page, 'dialog, .bar button'), closed, 'after closing');
  await context.close();
});

// Seen on the user's iPhone Duo: the tabs sometimes stayed at the bottom, beside a strip that the rest of the page kept clear of, and sometimes the greeting was gone.
test('The strip and the real size count whenever they become known, also when no resize is sent', async () => {
  const pose = POSES['closed, app'], insets = p => ({ insets: { top: p.top || 0, right: p.right || 0, bottom: p.bottom || 0, left: 0 } }), side = page => page.evaluate(() => [document.body.hasAttribute('data-side'), document.body.hasAttribute('data-strip')]);
  const { page, context, cdp } = await open(app, pose); await context.addInitScript(() => addEventListener('resize', e => e.stopImmediatePropagation(), true)); // as if the phone never said so
  const set = p => cdp.send('Emulation.setSafeAreaInsetsOverride', insets(p)), settle = () => page.waitForTimeout(250);
  await set({}); await page.reload(); await page.waitForSelector('body[data-ready] .hero img'); await settle(); assert.deepEqual(await side(page), [false, false]);
  await set(pose); await settle(); assert.deepEqual(await side(page), [true, true], 'the strip came late'); check(await boxes(page, '.card, .deg, .dock > *'), pose, 'a late strip');
  await page.click('#add'); await page.waitForTimeout(100); await set({}); await settle(); assert.deepEqual(await side(page), [false, false], 'and it can go again'); await set(pose); await settle(); check(await boxes(page, 'dialog, .bar button'), pose, 'with a sheet open'); await page.click('dialog [data-do=close]');
  await page.setViewportSize({ width: 200, height: pose.h }); await page.reload(); await page.waitForSelector('body[data-ready] .hero img'); await settle(); await page.setViewportSize({ width: pose.w, height: pose.h }); await settle(); assert.equal(await page.isVisible('.hello'), true, 'the greeting is back once there is room');
  const wide = POSES['closed sideways, app']; await set(wide); await page.setViewportSize({ width: wide.w, height: wide.h }); await settle(); assert.deepEqual(await side(page), [true, true]); check(await boxes(page, '.card, .deg, .dock > *'), wide, 'turned'); await context.close();
});

// The suitcase line makes the card on Today taller. With the longest city, rain and larger text, the temperature and the main button must stay in reach.
for (const [name, pose] of Object.entries(POSES)) test(`Today on a trip with a long city, rain and large text: ${name}`, async () => {
  const rainy = { ...mild(), on: () => ({ temp: 48, rain: 90 }) }, { page, context } = await open(app, pose, { sky: rainy, connected: true }), day = await page.evaluate(() => new Date().toLocaleDateString('en-CA'));
  await page.evaluate(async day => { const { openStore } = await import('./js/store.js'), s = await openStore(() => {}), ids = ['s-camel', 's-oxford', 's-stripe', 's-chino', 's-loafer']; await s.set('trips', 'long', { place: 'San Francisco', city: { name: 'San Francisco', region: 'California', lat: 37.8, lon: -122.4 }, start: day, days: 2, type: 'business', looks: [{ date: day, plan: 'work', ids: ['s-camel', 's-oxford', 's-chino', 's-loafer'] }], ids, packed: Object.fromEntries(ids.map(i => [i, true])), in: 'x', weather: { at: Date.now(), days: { [day]: { temp: 48, rain: 90 } } } }); }, day);
  await page.reload(); await page.waitForSelector('.case'); await page.waitForTimeout(200);
  for (const size of ['100%', '150%']) {
    await page.evaluate(s => { document.documentElement.style.fontSize = s; }, size); await page.waitForTimeout(100); await page.evaluate(() => scrollTo(0, 0)); const where = `${name}, ${size}`;
    const [card] = await boxes(page, '.card'), [deg] = await boxes(page, '.deg'); assert.ok(!hits(card, deg), `${where}: the card covers the temperature`);
    await onScreen(page, pose, 'wear', where, '#view'); await onScreen(page, pose, 'open-trip', where, '#view');
    await page.click('.deg'); const spills = await page.$$eval('dialog .btn', e => e.filter(b => b.scrollWidth > b.clientWidth + 1).map(b => b.textContent)); assert.deepEqual(spills, [], where); await page.click('dialog [data-do=close]'); await page.waitForFunction(() => !document.querySelector('#sheet').innerHTML);
  }
  await context.close();
});
test('Without a forecast, the slider is in sight before the next tap packs', async () => {
  for (const [name, pose] of Object.entries(POSES)) {
    const { page, context } = await open(app, pose, { sky: { ...mild(), down: true } }); await page.click('[data-tab-to=trips]'); await page.click('[data-do=new-trip]'); await page.fill('#t-place', 'Denver'); await page.click('[data-do=pack]'); await page.waitForSelector('#t-hand:not([hidden])'); await page.waitForTimeout(150);
    const [r] = await boxes(page, '#t-temp'), [b] = await boxes(page, 'dialog [data-do=pack]'), [d] = await boxes(page, 'dialog .body'); assert.ok(!hits(r, b) && r.y >= d.y && r.b <= Math.min(d.b, pose.h), `${name}: the slider is out of sight`); await context.close();
  }
});
