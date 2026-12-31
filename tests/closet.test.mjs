// Finding things in the closet (items 9 and 10): grouped by type, narrowed by brand, color and warmth, and searched while typing, in every pose.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { start, open, POSES } from './helpers.mjs';

let app; const phone = POSES['closed, app'];
before(async () => { app = await start(); }); after(() => app.stop());
const closet = async (pose = phone, o) => { const x = await open(app, pose, o); await x.page.click('[data-tab-to=closet]'); return x; };
const names = page => page.$$eval('.grid .piece > span', e => e.map(x => x.dataset.name)), shut = async (page, b = 'dialog [data-do=close]') => { await page.click(b); await page.waitForFunction(() => !document.querySelector('#sheet').innerHTML); };
const boxes = (page, sel) => page.$$eval(sel, l => l.filter(e => e.checkVisibility()).map(e => { let r = e.getBoundingClientRect(); const row = e.closest('.narrow')?.getBoundingClientRect(); if (row && e.matches('.narrow > *')) r = { left: Math.max(r.left, row.left), right: Math.max(row.left, Math.min(r.right, row.right)), top: r.top, bottom: r.bottom, width: r.width, height: r.height }; return { name: (e.getAttribute('aria-label') || e.textContent).trim().slice(0, 30), x: r.left, y: r.top, r: r.right, b: r.bottom, w: r.width, h: r.height }; }));
const seek = async (page, text) => { if (!await page.locator('#seek').count()) await page.click('[data-do=search]'); await page.fill('#seek', text); };
const turn = async (page, cdp, p) => { await cdp.send('Emulation.setSafeAreaInsetsOverride', { insets: { top: p.top || 0, right: p.right || 0, bottom: p.bottom || 0, left: 0 } }); await page.setViewportSize({ width: p.w, height: p.h }); await page.waitForTimeout(400); };
// More of everything, so there is something to scroll and to group.
const many = page => page.evaluate(async () => { const { openStore } = await import('./js/store.js'), { SAMPLES } = await import('./js/samples.js'), s = await openStore(() => {}); let n = 0; for (const k of [0, 1, 2]) for (const { id, sample, ...i } of SAMPLES) await s.set('items', `x${k}${id}`, { ...i, name: `${i.name} ${k + 1}`, typed: true, brand: ['Rhône', '', 'J.Crew'][k], added: `2026-12-01T00:00:${String(n++).padStart(2, '0')}` }); await s.set('settings', 'main', { samples: false }); });

test('The closet opens grouped by type, under real headings, and another order that was chosen stays', async () => {
  const { page, context, errors } = await closet(), heads = () => page.getByRole('heading', { level: 2 }).allTextContents(); assert.equal(await page.inputValue('#sort'), 'type');
  assert.deepEqual((await heads()).map(t => t.replace(/ \d+$/, '')), ['T-shirts', 'Polos', 'Shirts', 'Sweaters', 'Sweatshirts', 'Jackets', 'Blazers', 'Coats', 'Trousers', 'Jeans', 'Shorts', 'Sneakers', 'Loafers', 'Boots']); assert.equal((await names(page)).length, 20);
  await page.click('[data-seg=filter][data-value=bottom]'); assert.deepEqual(await heads(), ['Trousers 2', 'Jeans 2', 'Shorts 1']); await page.click('[data-seg=filter][data-value=all]');
  await page.selectOption('#sort', 'new'); assert.deepEqual(await heads(), []); await page.reload(); await page.waitForSelector('.hero img'); await page.click('[data-tab-to=closet]'); assert.equal(await page.inputValue('#sort'), 'new'); assert.deepEqual(await heads(), []); assert.deepEqual(errors, []); await context.close();
});
test('Warmth narrows alone and with color and category, says so, and is cleared', async () => {
  const { page, context } = await closet(); await page.click('[data-list=warmths]'); assert.deepEqual(await page.$$eval('dialog .chips span', e => e.map(x => x.textContent)), ['Hot Days', 'Mild Days', 'Cold Days']); await page.click('[data-narrow=cold]'); assert.match(await page.textContent('dialog .main'), /Show 4 Pieces/); await shut(page, 'dialog .main');
  assert.deepEqual((await names(page)).sort(), ['Black Leather Boots', 'Burgundy Crewneck', 'Camel Overcoat', 'Charcoal Check Coat']); assert.equal((await page.textContent('[data-list=warmths]')).trim(), 'Cold Days'); assert.match(await page.textContent('.head'), /4 of 20/);
  await page.click('[data-seg=filter][data-value=layer]'); assert.equal((await names(page)).length, 2); await page.click('[data-list=colors]'); await page.click('[data-narrow=brown]'); await shut(page, 'dialog .main'); assert.deepEqual(await names(page), ['Camel Overcoat']);
  await page.click('[data-seg=filter][data-value=shoes]'); assert.match(await page.textContent('.empty'), /Nothing matches/); await page.click('.empty [data-do=clear-filters]'); assert.equal((await names(page)).length, 3); await context.close();
});
test('Search finds pieces letter by letter, the best first, without headings, and never loses the field', async () => {
  const { page, context, errors } = await closet(); await page.click('[data-do=search]'); assert.equal(await page.evaluate(() => document.activeElement.id), 'seek', 'ready to type'); await page.evaluate(() => { document.querySelector('#seek').mine = 1; });
  await page.keyboard.type('nav'); assert.deepEqual((await names(page)).sort(), ['Navy Blazer', 'Navy Shorts']); await page.keyboard.type('y sh'); assert.deepEqual(await names(page), ['Navy Shorts']); assert.equal(await page.locator('.grid h2').count(), 0); assert.equal(await page.evaluate(() => document.activeElement.mine), 1, 'the same field all along, so the keyboard stays');
  assert.equal(await page.textContent('.head [role=status]'), '1 of 20 pieces'); for (const [q, first] of [['jumper', 'Burgundy Crewneck'], ['GREY', 'Gray Hoodie'], ['trainers', 'White Leather Sneakers']]) { await seek(page, q); assert.ok((await names(page)).includes(first), q); }
  await seek(page, '<b>x'); assert.match(await page.textContent('.empty'), /No piece fits “<b>x”/); assert.equal(await page.locator('.empty b').count(), 0); await page.click('[data-do=search-clear]'); assert.equal(await page.inputValue('#seek'), ''); assert.equal((await names(page)).length, 20); assert.equal(await page.evaluate(() => document.activeElement.id), 'seek');
  await seek(page, 'boots'); await page.keyboard.press('Enter'); assert.notEqual(await page.evaluate(() => document.activeElement.id), 'seek', 'Search puts the keyboard away'); await page.click('[data-do=search-end]'); assert.equal((await names(page)).length, 20); assert.ok(await page.locator('.grid h2').count()); assert.equal(await page.evaluate(() => document.activeElement.dataset.do), 'search'); assert.deepEqual(errors, []); await context.close();
});
test('Matches that a category or filter hides are offered', async () => {
  const { page, context } = await closet(); await page.click('[data-seg=filter][data-value=shoes]'); await seek(page, 'sweater'); assert.equal((await names(page)).length, 0); assert.match(await page.textContent('.empty'), /2 matches elsewhere/); await page.click('[data-do=search-all]'); assert.equal((await names(page)).length, 2); assert.equal(await page.inputValue('#seek'), 'sweater'); await context.close();
});
test('A search and the place in the closet survive a piece, another screen, and work that redraws the closet', async () => {
  const { page, context } = await closet(); await many(page); await page.reload(); await page.waitForSelector('.hero img'); await page.click('[data-tab-to=closet]');
  await seek(page, 'rhone'); assert.equal((await names(page)).length, 20); await page.evaluate(() => scrollTo(0, 500)); const y = await page.evaluate(() => scrollY); assert.ok(y > 400); const open = async () => { const at = await page.evaluate(() => { const e = [...document.querySelectorAll('.piece')].find(p => p.getBoundingClientRect().top > 150); return e.dataset.item; }); await page.click(`.piece[data-item="${at}"]`); };
  await open(); await page.click('dialog [data-do=laundry]'); await shut(page); assert.equal(await page.evaluate(() => scrollY), y); assert.equal(await page.inputValue('#seek'), 'rhone'); assert.equal((await names(page)).length, 20);
  await page.focus('#seek'); await page.evaluate(async () => { const { openStore } = await import('./js/store.js'), s = await openStore(() => {}); await s.edit('items', 'x1s-tee', i => ({ ...i, brand: 'Rhône' })); }); await page.waitForFunction(() => document.querySelectorAll('.piece').length === 21); assert.equal(await page.evaluate(() => document.activeElement.id), 'seek', 'a change from elsewhere leaves the field alone');
  await page.click('[data-tab-to=today]'); await page.click('[data-tab-to=closet]'); assert.equal(await page.inputValue('#seek'), 'rhone'); await context.close();
});
test('Opening and closing the phone keeps the search, and the piece that was at the top', async () => {
  const { page, context, cdp } = await closet(); await many(page); await page.reload(); await page.waitForSelector('.hero img'); await page.click('[data-tab-to=closet]'); await page.evaluate(() => scrollTo(0, 2600)); await page.waitForTimeout(400);
  const top = () => page.evaluate(() => { const e = [...document.querySelectorAll('.grid .piece')].find(x => x.getBoundingClientRect().bottom > 120); return [e.dataset.item, e.getBoundingClientRect().top]; }), where = id => page.$eval(`[data-item="${id}"]`, e => { const r = e.getBoundingClientRect(); return [r.top, r.bottom, innerHeight]; });
  const [id] = await top(); for (const p of ['open sideways, app', 'closed, app', 'closed sideways, app', 'closed, app']) { await turn(page, cdp, POSES[p]); const [t, b, h] = await where(id); assert.ok(b > 60 && t < h - 40, `${p}: ${id} is at ${t | 0} to ${b | 0} of ${h}`); await page.waitForTimeout(300); }
  await page.evaluate(() => scrollTo(0, 0)); await seek(page, 'jcr'); await turn(page, cdp, POSES['open sideways, app']); assert.equal(await page.inputValue('#seek'), 'jcr'); assert.equal((await names(page)).length, 20); await context.close();
});
test('A piece that was just added is never hidden by a search', async () => {
  const { page, context } = await closet(); await seek(page, 'boots'); await page.click('#add'); await page.click('[data-do=manual]'); await page.fill('#f-name', 'Plain Tee'); await shut(page, 'dialog [data-do=save]'); await page.click('[data-tab-to=closet]'); assert.ok((await names(page)).includes('Plain Tee')); assert.equal(await page.locator('#seek').count(), 0); await context.close();
});
for (const [name, pose] of Object.entries(POSES)) test(`The closet keeps its shape: ${name}`, async () => {
  const { page, context, errors } = await closet(pose, { colorScheme: 'dark' }), side = pose.w - (pose.right || 0), book = await page.evaluate(() => document.body.hasAttribute('data-book')), fold = pose.w / 2;
  const fine = async where => {
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth), 0, `${where} scrolls sideways`);
    for (const b of await boxes(page, '.head button, .head input, .stick button, .narrow > *, .empty button')) assert.ok(b.h >= 43.5 && b.w >= 43.5, `${where}: "${b.name}" is ${b.w | 0} by ${b.h | 0}`);
    for (const b of await boxes(page, '.head > :not(.unseen), .stick, .piece, .grid h2, .empty > *')) assert.ok(b.x >= 0 && b.r <= side + 0.5, `${where}: "${b.name}" is cut off`);
    if (book) for (const b of await boxes(page, '.piece, .grid h2, .stick, .narrow > *')) assert.ok(b.r <= fold + 1 || b.x >= fold - 1, `${where}: "${b.name}" is on the fold`);
  };
  await fine(`${name}, by type`); const [first] = await boxes(page, '.piece'); assert.ok(first.y < pose.h - 40, `${name}: clothes are on screen before any scrolling (${first.y | 0} of ${pose.h})`); const cols = await page.$eval('.grid', e => getComputedStyle(e).gridTemplateColumns.split(' ').length); assert.equal(cols % 2, 0);
  await page.locator('[data-list=warmths]').click(); await page.click('[data-narrow=hot]'); await page.click('[data-narrow=mild]'); await shut(page, 'dialog .main'); await fine(`${name}, narrowed`); await page.locator('#sort').scrollIntoViewIfNeeded(); await page.selectOption('#sort', 'color'); assert.ok(await page.$eval('.narrow', e => e.scrollLeft + e.clientWidth >= e.scrollWidth - 80 || e.scrollWidth <= e.clientWidth), 'the row stays where it was scrolled to');
  await seek(page, 'shirt'); await fine(`${name}, searching`); await seek(page, 'nonsense'); await fine(`${name}, nothing found`); assert.deepEqual(errors, []); await context.close();
});
test('With large text no label in the category control is clipped', async () => {
  for (const [name, pose] of Object.entries(POSES)) {
    const { page, context } = await closet(pose), size = () => page.$eval('.stick button', e => parseFloat(getComputedStyle(e).fontSize)), usual = await size(); assert.equal(usual, 13, name); await page.addStyleTag({ content: 'html { font-size: 150% }' });
    const tight = await page.$$eval('.stick button', l => l.flatMap(e => { const g = document.createRange(); g.selectNodeContents(e); const t = g.getBoundingClientRect(), r = e.getBoundingClientRect(); return t.width > r.width - 3 || t.height > r.height ? [`${e.textContent} ${t.width | 0} in ${r.width | 0}`] : []; })); assert.deepEqual(tight, [], name); assert.ok(await size() > usual * 1.15, `${name}: they still grow`); await context.close();
  }
});
