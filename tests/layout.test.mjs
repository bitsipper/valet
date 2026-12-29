import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { start, open, POSES } from './helpers.mjs';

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

for (const [name, pose] of Object.entries(POSES)) {
  test(`Today fits: ${name}`, async () => {
    const { page, context, errors } = await open(app, pose);
    const controls = await boxes(page, '.lead h1, .deg, .card, .card button, .dock button'), clothes = await boxes(page, '.hero .cloth');
    check(controls, pose, name); check(clothes, pose, name);
    for (const b of controls) assert.ok(b.y >= 0 && b.b <= pose.h + 1, `${name}: "${b.name}" is off screen`);
    const [card] = await boxes(page, '.card'), dock = await boxes(page, '.dock > *');
    for (const d of dock) { assert.ok(!hits(card, d), `${name}: the tabs cover the card`); for (const c of clothes) assert.ok(!hits(c, d), `${name}: the tabs cover ${c.name}`); }
    for (const b of await boxes(page, '.card button:not(.text), .dock button, .deg')) assert.ok(b.w >= 43.5 && b.h >= 43.5, `${name}: "${b.name}" is ${b.w | 0}x${b.h | 0}, too small to tap`);
    assert.deepEqual(errors, []);
    await context.close();
  });
  test(`Closet, Trips and sheets fit: ${name}`, async () => {
    const { page, context, errors } = await open(app, pose);
    const wide = () => page.evaluate(() => document.documentElement.scrollWidth - innerWidth);
    await page.click('[data-tab-to=closet]'); check(await boxes(page, '.page .head > *, .note, .seg button, .piece'), pose, `${name}, Closet`); assert.equal(await wide(), 0);
    await page.click('[data-do=settings]'); check(await boxes(page, 'dialog, dialog button, dialog input'), pose, `${name}, Settings`); await page.click('dialog [data-do=close]');
    await page.click('#add'); check(await boxes(page, 'dialog, dialog button'), pose, `${name}, Add Clothes`); await page.click('dialog [data-do=close]');
    await page.click('[data-tab-to=trips]'); await page.click('[data-do=new-trip]'); await page.fill('#t-place', 'Seattle');
    check(await boxes(page, 'dialog, dialog button, dialog input'), pose, `${name}, New Trip`);
    await page.click('[data-do=pack]'); await page.waitForSelector('.bag'); check(await boxes(page, '.page .head > *, .bag, .bag button, .list'), pose, `${name}, Trip`); assert.equal(await wide(), 0);
    assert.deepEqual(errors, []);
    await context.close();
  });
}

test('No piece of clothing sits on the fold when open sideways', async () => {
  for (const name of ['open sideways, app', 'open sideways, Safari']) {
    const pose = POSES[name], { page, context } = await open(app, pose), fold = pose.w / 2;
    for (const b of await boxes(page, '.hero .cloth, .card, .looks button')) assert.ok(b.r <= fold + 1 || b.x >= fold - 1, `${name}: "${b.name}" crosses the fold on Today`);
    await page.click('[data-tab-to=closet]');
    for (const b of await boxes(page, '.piece')) assert.ok(b.r <= fold + 1 || b.x >= fold - 1, `${name}: "${b.name}" crosses the fold in Closet`);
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
