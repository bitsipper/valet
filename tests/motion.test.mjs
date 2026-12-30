// Motion, shapes and the Settings tab. Most other tests run with reduced motion, these run with animation on.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { start, open, POSES } from './helpers.mjs';
import { path, knock, tracker } from '../js/motion.js';

let app;
before(async () => { app = await start(); });
after(() => app.stop());
const phone = POSES['closed, app'], moving = { reducedMotion: 'no-preference' };
const rect = (page, q) => page.$eval(q, e => { const r = e.getBoundingClientRect(); return { x: r.x, y: r.y, w: r.width, h: r.height }; });
const quiet = page => page.waitForFunction(() => document.getAnimations().every(a => a.playState !== 'running'));

test('A spring starts where it is, ends where it should, and carries on at the speed it was given', () => {
  for (const o of [{}, { damping: 1 }, { damping: 0.5 }, { response: 0.5, v: 8 }, { v: -4 }, { v: Infinity }, { v: NaN }]) {
    const p = path(o); assert.ok(Math.abs(p[0]) < 1e-9 && p.at(-1) === 1, JSON.stringify(o)); assert.ok(p.every(Number.isFinite)); assert.ok(p.length > 8 && p.length < 80, `${p.length} frames`);
  }
  assert.ok(Math.max(...path({ damping: 1 })) <= 1, 'no overshoot when fully damped');
  const calm = path()[1], fast = path({ v: 8 })[1], back = path({ v: -4 })[1]; assert.ok(calm < 0.05, 'from rest it starts gently'); assert.ok(Math.abs(fast - 8 / 60) < 0.04, 'the first frame matches the finger'); assert.ok(back < 0);
  const p = path({ damping: 1 }), fifth = p[Math.round(p.length / 5)]; assert.ok(fifth < 0.55, `it must not be two thirds there after a fifth of the time (${fifth})`);
  const k = knock(); assert.equal(k[0], 0); assert.equal(k.at(-1), 0); assert.ok(Math.abs(Math.max(...k) - 1) < 1e-9);
});
test('Finger speed comes from the last moments only, and is gone after a stop', () => {
  const t = tracker(); assert.equal(t.speed(0), 0);
  for (let i = 0; i <= 10; i++) t.add(i, i * 50); for (let i = 1; i <= 6; i++) t.add(10 + i * 10, 500 + i * 16);
  assert.ok(t.speed(596) > 500 && t.speed(596) < 700, `${t.speed(596)}`); assert.equal(t.speed(900), 0);
});
test('A quick flick changes a piece, a slow short drag doesn’t', async () => {
  const { page, context, errors } = await open(app, phone, moving), pants = () => page.getAttribute('.hero .bottom', 'data-item'); await quiet(page);
  const b = await rect(page, '.hero .bottom'), x = b.x + b.w / 2, y = b.y + b.h * 0.6, first = await pants();
  const pull = async (to, wait) => { await page.mouse.move(x, y); await page.mouse.down(); for (let i = 1; i <= 4; i++) { await page.mouse.move(x + to * i / 4, y); if (wait) await page.waitForTimeout(wait); } await page.mouse.up(); };
  await pull(-44, 90); assert.equal(await pants(), first, 'a slow short drag goes back'); await quiet(page);
  let tries = 0; do { await pull(-44, 0); await quiet(page); } while (await pants() === first && ++tries < 5); // a busy test machine can stretch a flick into a slow drag
  assert.notEqual(await pants(), first, 'a flick of the same length goes on');
  assert.equal(await page.locator('.hero .bottom img').count(), 1); assert.deepEqual(errors, []); await context.close();
});
test('A piece can be caught while it is still moving', async () => {
  const { page, context, errors } = await open(app, phone, moving); await quiet(page);
  const b = await rect(page, '.hero .bottom'), x = b.x + b.w / 2, y = b.y + b.h * 0.6;
  await page.mouse.move(x, y); await page.mouse.down(); await page.mouse.move(x - 90, y, { steps: 3 }); await page.mouse.up();
  await page.mouse.move(x, y); await page.mouse.down(); await page.mouse.move(x - 40, y, { steps: 2 });
  assert.equal(await page.$eval('.hero .bottom img:last-of-type', e => e.getAnimations().length), 0, 'the finger is in charge'); await page.mouse.up(); await quiet(page);
  assert.equal(await page.locator('.hero .bottom img').count(), 1); assert.deepEqual(errors, []); await context.close();
});
for (const name of ['closed, app', 'open sideways, app', 'ordinary iPhone', 'open upright, app']) test(`A closing sheet slides out from where it stood, and the page works meanwhile: ${name}`, async () => {
  const { page, context, errors } = await open(app, POSES[name], moving); await quiet(page);
  await page.click('.deg'); await quiet(page); const stood = await rect(page, '#sheet');
  // Closes and measures in the same moment, before anything has had time to move.
  const left = await page.evaluate(() => { document.querySelector('dialog [data-do=close]').click(); const e = document.querySelector('#sheet'), r = e.getBoundingClientRect(); return { x: r.x, y: r.y, w: r.width, h: r.height, open: e.open, on: e.classList.contains('leaving') }; });
  assert.ok(left.on && !left.open, 'closed for the app, still on its way out for the eye');
  for (const k of ['x', 'y', 'w', 'h']) assert.ok(Math.abs(left[k] - stood[k]) < 2, `it jumped: ${k} ${stood[k]} to ${left[k]}`);
  await page.click('[data-tab-to=closet]'); assert.equal(await page.textContent('.page h1'), 'Closet');
  await quiet(page); await page.waitForFunction(() => !document.querySelector('#sheet').innerHTML && !document.querySelector('.shade, .leaving, .fly'));
  assert.deepEqual(errors, []); await context.close();
});
test('A sheet opened while the last one is leaving stays', async () => {
  const { page, context, errors } = await open(app, phone, moving); await quiet(page);
  await page.click('.deg'); await quiet(page); await page.evaluate(() => { document.querySelector('dialog [data-do=close]').click(); }); await page.waitForTimeout(60); await page.evaluate(() => document.querySelector('#add').click());
  await quiet(page); await page.waitForTimeout(100); assert.equal(await page.textContent('#sheet-title'), 'Add Clothes'); assert.equal(await page.$eval('#sheet', e => e.open && !e.inert && !e.classList.contains('leaving')), true); assert.equal(await page.locator('.shade').count(), 0);
  await page.keyboard.press('Escape'); await quiet(page); await page.waitForFunction(() => !document.querySelector('#sheet').innerHTML); assert.deepEqual(errors, []); await context.close();
});
test('A sheet pulled down a little comes back, one thrown down goes', async () => {
  const { page, context } = await open(app, phone, moving); await quiet(page); await page.click('#add'); await quiet(page);
  const bar = await rect(page, '.bar'), x = bar.x + bar.w / 2, y = bar.y + 12, stood = await rect(page, '#sheet');
  await page.mouse.move(x, y); await page.mouse.down(); await page.mouse.move(x, y + 50, { steps: 3 }); await page.waitForTimeout(100); await page.mouse.up(); await quiet(page);
  assert.ok(Math.abs((await rect(page, '#sheet')).y - stood.y) < 1); assert.equal(await page.$eval('#sheet', e => e.open), true);
  await page.mouse.move(x, y); await page.mouse.down(); await page.mouse.move(x, y + 70, { steps: 3 }); await page.mouse.up(); assert.equal(await page.$eval('#sheet', e => e.open), false); await quiet(page);
  await page.click('#add'); await quiet(page); await page.mouse.click(x, stood.y - 40); assert.equal(await page.$eval('#sheet', e => e.open), false, 'a tap on the page behind still closes it');
  await context.close();
});
test('A tapped piece travels into its sheet and lands exactly on the picture there', async () => {
  const { page, context, errors } = await open(app, phone, moving); await quiet(page); await page.click('[data-tab-to=closet]'); await quiet(page);
  const at = await page.evaluate(() => { const g = document.querySelector('.piece img'); document.querySelector('.piece').click(); const f = document.querySelector('.fly'), a = g.getBoundingClientRect(), b = f.getBoundingClientRect(); return { start: [b.x + b.width / 2 - a.x - a.width / 2, b.y + b.height / 2 - a.y - a.height / 2], end: [f.offsetLeft + f.offsetWidth / 2, f.offsetTop + f.offsetHeight / 2] }; });
  assert.ok(at.start.every(d => Math.abs(d) < 2), `starts on the piece: ${at.start}`);
  await quiet(page); await page.waitForFunction(() => !document.querySelector('.fly')); const to = await rect(page, '.mat img');
  assert.ok(Math.abs(to.x + to.w / 2 - at.end[0]) < 2 && Math.abs(to.y + to.h / 2 - at.end[1]) < 2, `ends on the picture: ${at.end}`);
  assert.deepEqual(await page.$$eval('.mat img, .piece img', e => e.filter(i => i.style.opacity).length), 0, 'both pictures are visible again'); assert.deepEqual(errors, []); await context.close();
});
test('With reduced motion nothing moves', async () => {
  const { page, context } = await open(app, phone), running = () => page.evaluate(() => document.getAnimations().filter(a => a.playState === 'running').length);
  for (const q of ['[data-do=shuffle]', '[data-do=wear]', '[data-value=casual]', '[data-tab-to=closet]', '[data-value=top]', '.piece']) { await page.click(q); assert.equal(await running(), 0, q); }
  await page.click('dialog [data-do=close]'); assert.equal(await running(), 0); assert.equal(await page.locator('.shade, .leaving, .fly').count(), 0); await context.close();
});
test('Settings is a tab on every screen, and a switch there finishes its move', async () => {
  const { page, context, errors } = await open(app, phone, { ...moving, connected: true }); await quiet(page);
  assert.deepEqual(await page.$$eval('#tabs button', e => e.map(b => b.textContent)), ['Today', 'Closet', 'Trips', 'Settings']);
  for (const tab of ['closet', 'trips', 'today']) { await page.click(`[data-tab-to=${tab}]`); await page.click('[data-tab-to=settings]'); assert.equal(await page.textContent('.page h1'), 'Settings'); assert.equal(await page.getAttribute('[aria-current=page]', 'data-tab-to'), 'settings'); }
  await page.$eval('[data-do=samples]', e => { e.dataset.mark = 'same'; }); await page.evaluate(() => { document.querySelector('[data-do=samples]').click(); }); await page.waitForTimeout(150);
  assert.equal(await page.getAttribute('[data-do=samples]', 'aria-checked'), 'false'); assert.equal(await page.locator('[data-do=samples] .switch').count(), 1);
  assert.deepEqual(errors, []); await context.close();
});
test('Every control is a pill', async () => {
  const { page, context } = await open(app, phone, { connected: true });
  const boxy = () => page.evaluate(() => [...document.querySelectorAll('.btn, .round, .add, .text, .pill, .pick, .seg, .seg button, .chips button, .tabs button, input.in, select.in')].filter(e => e.checkVisibility() && !e.closest('[hidden]')).flatMap(e => { const h = e.getBoundingClientRect().height, r = parseFloat(getComputedStyle(e).borderTopLeftRadius); return r >= Math.min(h, 56) / 2 - 1 ? [] : [`${e.className || e.id} ${e.textContent.trim().slice(0, 20)}: ${r} of ${h}`]; }));
  assert.deepEqual(await boxy(), [], 'Today');
  for (const [tab, buttons] of [['today', ['.deg', '[data-do=ask]']], ['closet', ['.piece', '[data-list=colors]']], ['trips', ['[data-do=new-trip]']], ['settings', ['[data-do=sign-in]']]]) for (const q of buttons) {
    await page.click(`[data-tab-to=${tab}]`); assert.deepEqual(await boxy(), [], tab); await page.click(q); assert.deepEqual(await boxy(), [], q); await page.click('dialog [data-do=close]'); await page.waitForFunction(() => !document.querySelector('#sheet').innerHTML);
  }
  await page.click('#add'); await page.click('[data-do=manual]'); assert.deepEqual(await boxy(), [], 'the form'); await context.close();
});
