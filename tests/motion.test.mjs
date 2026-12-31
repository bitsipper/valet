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
  const { page, context, cdp, errors } = await open(app, phone, moving), pants = () => page.getAttribute('.hero .bottom', 'data-item'); await quiet(page);
  const b = await rect(page, '.hero .bottom'), x = b.x + b.w / 2, y = b.y + b.h * 0.6, first = await pants();
  // Each event says itself when it happened, `gap` ms after the one before, so a busy machine can't stretch a flick into a slow drag.
  const pull = async (to, gap) => { let at = Date.now(); const send = (type, dx, more) => cdp.send('Input.dispatchMouseEvent', { type, x: x + dx, y, button: 'left', timestamp: (at += gap) / 1000, ...more }); await page.mouse.move(x, y); await send('mousePressed', 0, { buttons: 1, clickCount: 1 }); for (let i = 1; i <= 4; i++) await send('mouseMoved', to * i / 4, { buttons: 1 }); await send('mouseReleased', to, { clickCount: 1 }); await quiet(page); };
  await pull(-44, 90); assert.equal(await pants(), first, 'a slow short drag goes back');
  await pull(-44, 12); assert.notEqual(await pants(), first, 'a flick of the same length goes on');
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
test('A sheet can be caught while it is still rising, without a jump', async () => {
  const { page, context, errors } = await open(app, phone, moving); await quiet(page);
  const jump = await page.evaluate(() => { // stops the rise partway, then presses the bar the way a finger does
    document.querySelector('#add').click(); const s = document.querySelector('#sheet'), top = () => s.getBoundingClientRect().y; s.setPointerCapture = () => {};
    s.getAnimations().forEach(a => { a.pause(); a.currentTime = 90; }); const before = top(), bar = document.querySelector('.bar'), fire = (type, y) => bar.dispatchEvent(new PointerEvent(type, { bubbles: true, clientY: y, clientX: 200, pointerId: 1, isPrimary: true }));
    fire('pointerdown', 300); const caught = top(); fire('pointermove', 280); const pulled = top(); fire('pointerup', 280); return { before, caught, pulled, open: s.open };
  });
  assert.ok(jump.before > 300, `it was still rising: ${jump.before}`); assert.ok(Math.abs(jump.caught - jump.before) < 1.5, `jumped from ${jump.before} to ${jump.caught}`); assert.ok(Math.abs(jump.before - jump.pulled - 20) < 1.5, 'follows the finger'); assert.equal(jump.open, true);
  await quiet(page); const r = await rect(page, '#sheet'); assert.ok(Math.abs(r.y + r.h - phone.h) < 1, 'and comes to rest open'); assert.deepEqual(errors, []); await context.close();
});
test('A dismissed piece goes back to its place in the grid', async () => {
  const { page, context, errors } = await open(app, phone, moving); await quiet(page); await page.click('[data-tab-to=closet]'); await quiet(page); await page.click('.piece'); await quiet(page);
  const end = await page.evaluate(() => { document.querySelector('dialog [data-do=close]').click(); const f = document.querySelector('.fly'), g = document.querySelector('.piece img').getBoundingClientRect(); return f && [f.offsetLeft + f.offsetWidth / 2 - g.x - g.width / 2, f.offsetTop + f.offsetHeight / 2 - g.y - g.height / 2]; });
  assert.ok(end?.every(d => Math.abs(d) < 2), `${end}`); await page.waitForTimeout(80); assert.equal(await page.locator('.fly').count(), 1, 'still on its way'); await quiet(page); await page.waitForFunction(() => !document.querySelector('.fly, .leaving, .shade'));
  assert.equal(await page.$$eval('.piece img', e => e.filter(i => i.style.opacity).length), 0); assert.deepEqual(errors, []); await context.close();
});
test('A piece on its way back does not float over the next screen', async () => {
  const { page, context, errors } = await open(app, phone, moving); await quiet(page);
  for (const q of ['[data-tab-to=trips]', '[data-value=shoes]']) {
    await page.click('[data-tab-to=closet]'); await quiet(page); await page.click('.piece'); await quiet(page);
    assert.deepEqual(await page.evaluate(q => { document.querySelector('dialog [data-do=close]').click(); const n = document.querySelectorAll('.fly').length; document.querySelector(q).click(); return [n, document.querySelectorAll('.fly').length]; }, q), [1, 0], q); await quiet(page);
  }
  assert.deepEqual(errors, []); await context.close();
});
test('A closet that never opens still shows an outfit, with reduced motion too', async () => {
  for (const reducedMotion of ['reduce', 'no-preference']) {
    const { page, context } = await open(app, phone, { reducedMotion }); await page.addInitScript(() => { indexedDB.open = () => ({}); }); await page.reload();
    await page.waitForSelector('.hero img'); await page.waitForTimeout(2000); assert.equal(await page.$eval('.hero', e => getComputedStyle(e).opacity), '1', reducedMotion); await context.close();
  }
});
test('With large text, the filters, the sort menu and the tab labels stay apart', async () => {
  for (const width of [320, 360, 390]) {
    const { page, context } = await open(app, { ...POSES['small iPhone'], w: width }); await page.addStyleTag({ content: 'html { font-size: 150% }' });
    await page.click('[data-tab-to=closet]'); await page.click('[data-list=colors]'); await page.locator('dialog [data-narrow]').first().click(); await page.click('dialog .main'); await page.waitForTimeout(150);
    const b = await page.$$eval('.narrow .pill, .pick', e => e.map(x => { const r = x.getBoundingClientRect(); return [r.left, r.top, r.right, r.bottom]; }));
    for (let i = 0; i < b.length; i++) for (let j = i + 1; j < b.length; j++) assert.ok(b[i][2] <= b[j][0] + 1 || b[j][2] <= b[i][0] + 1 || b[i][3] <= b[j][1] + 1 || b[j][3] <= b[i][1] + 1, `${width}: ${i} and ${j} overlap`);
    const wide = await page.$$eval('#tabs button', e => e.flatMap(x => { const g = document.createRange(); g.selectNodeContents(x); const t = g.getBoundingClientRect().width, w = x.getBoundingClientRect().width; return t > w + 1 ? [`${x.textContent} ${t | 0} in ${w | 0}`] : []; })); assert.deepEqual(wide, [], `${width}`);
    await context.close();
  }
});
test('The current tab stays marked with reduced transparency', async () => {
  const { page, context, cdp } = await open(app, phone); await cdp.send('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-reduced-transparency', value: 'reduce' }] });
  assert.equal(await page.$eval('.tabs', e => getComputedStyle(e).isolation), 'isolate'); await context.close();
});
test('Settings fills in when the closet opens behind a sheet', async () => {
  const { page, context } = await open(app, phone); await page.addInitScript(() => { const real = indexedDB.open.bind(indexedDB); indexedDB.open = (...a) => { const mine = {}; setTimeout(() => { const r = real(...a); for (const k of ['onsuccess', 'onerror', 'onblocked', 'onupgradeneeded']) r[k] = e => { mine.result = r.result; mine.transaction = r.transaction; mine[k]?.(e); }; }, 1500); return mine; }; });
  await page.reload(); await page.click('[data-tab-to=settings]'); assert.match(await page.textContent('.settings'), /Opening your closet/); await page.click('.settings [data-do=sign-in]'); await page.waitForTimeout(2200); await page.click('dialog [data-do=close]');
  await page.waitForSelector('[data-do=export]', { timeout: 3000 }); await context.close();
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
  for (const [tab, buttons] of [['today', ['.deg']], ['closet', ['.piece', '[data-list=colors]']], ['trips', ['[data-do=new-trip]']], ['settings', ['[data-do=sign-in]', '[data-do=my-style]']]]) for (const q of buttons) {
    await page.click(`[data-tab-to=${tab}]`); assert.deepEqual(await boxy(), [], tab); await page.click(q); assert.deepEqual(await boxy(), [], q); await page.click('dialog [data-do=close]'); await page.waitForFunction(() => !document.querySelector('#sheet').innerHTML);
  }
  await page.click('#add'); await page.click('[data-do=manual]'); assert.deepEqual(await boxy(), [], 'the form'); await context.close();
});
