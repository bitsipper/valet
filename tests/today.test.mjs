import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { start, open, POSES } from './helpers.mjs';

let app;
before(async () => { app = await start(); });
after(() => app.stop());
const phone = POSES['closed, app'];
const worn = (page, cat) => page.getAttribute(`.hero .${cat}`, 'data-item');
async function swipe(page, cat, dx) {
  const b = await page.locator(`.hero .${cat}`).boundingBox(), x = b.x + b.width / 2, y = b.y + b.height * (cat === 'bottom' ? 0.6 : 0.3);
  await page.mouse.move(x, y); await page.mouse.down(); await page.mouse.move(x + dx, y + 4, { steps: 6 }); await page.mouse.up(); await page.waitForTimeout(100);
}

test('Swiping a piece changes that piece only, and back again', async () => {
  const { page, context } = await open(app, phone), coat = await worn(page, 'layer'), pants = await worn(page, 'bottom');
  await swipe(page, 'bottom', -90); const next = await worn(page, 'bottom');
  assert.notEqual(next, pants); assert.equal(await worn(page, 'layer'), coat); assert.equal(await page.locator('dialog[open]').count(), 0, 'a swipe must not open the piece');
  await swipe(page, 'bottom', 90); assert.equal(await worn(page, 'bottom'), pants);
  assert.equal(await page.locator('.hero .bottom img').count(), 1);
  await context.close();
});
test('A small drag does nothing, a tap opens the piece', async () => {
  const { page, context } = await open(app, phone), pants = await worn(page, 'bottom');
  await swipe(page, 'bottom', -20); assert.equal(await worn(page, 'bottom'), pants);
  await page.locator('.hero .shoes').click(); assert.equal(await page.textContent('#sheet-title'), 'Brown Loafers');
  await page.click('[data-do=swap]'); assert.notEqual(await worn(page, 'shoes'), 's-loafer');
  await context.close();
});
test('Arrow keys change a piece', async () => {
  const { page, context } = await open(app, phone), top = await worn(page, 'top');
  await page.focus('.hero .top'); await page.keyboard.press('ArrowRight'); assert.notEqual(await worn(page, 'top'), top);
  await page.keyboard.press('ArrowLeft'); assert.equal(await worn(page, 'top'), top);
  await context.close();
});
test('With animation on, fast swipes still leave one picture per piece', async () => {
  const { page, context, errors } = await open(app, phone, { reducedMotion: 'no-preference' });
  for (let i = 0; i < 5; i++) await swipe(page, 'top', i % 2 ? 90 : -90);
  await page.click('[data-do=shuffle]'); await page.click('[data-do=shuffle]'); await page.waitForTimeout(1200);
  assert.deepEqual(await page.$$eval('.hero .cloth', e => e.map(x => x.querySelectorAll('img').length)), [1, 1, 1, 1]); assert.deepEqual(errors, []);
  await context.close();
});
test('Shuffle, wear, undo and plan', async () => {
  const { page, context } = await open(app, phone), ids = () => page.$$eval('.hero .cloth', e => e.map(x => x.dataset.item).join());
  const first = await ids(); await page.click('[data-do=shuffle]'); assert.notEqual(await ids(), first);
  await page.click('[data-do=wear]'); assert.match(await page.textContent('[data-do=wear]'), /Wearing This/);
  const kept = await ids(); await page.waitForTimeout(300); await page.reload(); await page.waitForSelector('.hero img'); await page.waitForTimeout(400);
  assert.equal(await ids(), kept, 'the outfit you logged comes back'); assert.match(await page.textContent('[data-do=wear]'), /Wearing This/);
  await page.click('[data-do=wear]'); assert.match(await page.textContent('[data-do=wear]'), /Wear Today/);
  await page.click('[data-value=casual]'); assert.notEqual(await ids(), kept);
  await context.close();
});
test('A warm day drops the coat, and choosing another look when open works', async () => {
  const { page, context } = await open(app, POSES['open sideways, app']), ids = () => page.$$eval('.hero .cloth', e => e.map(x => x.dataset.item).join());
  const first = await ids(); await page.locator('.looks button').nth(1).click(); assert.notEqual(await ids(), first);
  await page.click('.deg'); await page.$eval('#temp', t => { t.value = 84; t.dispatchEvent(new Event('input', { bubbles: true })); }); await page.click('dialog [data-do=close]'); await page.waitForTimeout(200);
  assert.equal(await page.locator('.hero .layer').count(), 0); assert.equal(await page.locator('.hero .cloth').count(), 3);
  await context.close();
});
