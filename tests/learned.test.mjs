// What was learned, on screen (items 31 and 32): the suggestions follow it and say so, the user reads, corrects and clears it, and it never tells whose outfit is whose.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { start, open, POSES, mild } from './helpers.mjs';
import { makeCloud } from './cloud.mjs';
import { live } from './histories.mjs';
import * as days from '../js/days.js';

const phone = POSES['closed, app'], WET = { ...mild(), on: () => ({ temp: 66, rain: 0 }) }, KIND = { loafers: 'loafers', sneakers: 'sneakers' };
const CLOSET = [['shirt', 'top', 'shirt', 2, 4], ['knit', 'top', 'knit', 3, 3], ['tee', 'top', 'tee', 1, 2], ['polo', 'top', 'polo', 2, 3], ['trousers', 'bottom', 'trousers', 3, 4], ['jeans', 'bottom', 'jeans', 3, 2], ['jacket', 'layer', 'jacket', 3, 3], ['blazer', 'layer', 'blazer', 3, 5], ['loafers', 'shoes', 'loafers', 2, 3], ['sneakers', 'shoes', 'sneakers', 2, 3]]
  .flatMap(([id, category, kind, warmth, formality]) => ['#22304f', '#3b3d42', '#f4f4f1'].slice(0, category === 'top' ? 3 : 2).map((color, n) => ({ id: `${id}${n}`, name: `${id} ${n}`, category, kind, color, pattern: '', warmth, formality, typed: true, added: '2027-01-01' })));
const lived = n => live(CLOSET, 4, n, { taste: i => i.kind === 'sneakers', cats: ['shoes'], keen: 1, reasons: 0, log: 1, only: 'work' }), NOW = '2027-03-01T13:00:00'; // four weeks after the first day
let app; before(async () => { app = await start(); }); after(() => app.stop());

// A phone with some weeks behind it. Opened once to learn, and once more as on the next day.
async function lately(n, { pose = phone, habits, ...o } = {}) {
  const x = await open(app, pose, { now: NOW, sky: WET, ...o }), l = lived(n);
  await x.page.evaluate(async ([items, records, wears, habits]) => {
    const { openStore } = await import('./js/store.js'), s = await openStore(() => {}); for (const { id, ...i } of items) await s.set('items', id, i); for (const [id, w] of wears) await s.set('wears', id, w); for (const [id, d] of records) await s.set('days', id, d);
    await s.set('settings', 'main', { samples: false, temp: 66, plan: 'work', hand: '2027-03-01' }); await s.set('settings', 'homeAsked', { value: true }); if (habits) await s.set('settings', 'habits', { value: habits });
  }, [CLOSET, l.records, l.wears, habits]);
  await again(x.page); await learnt(x.page); return x;
}
const again = async page => { await page.reload(); await page.waitForSelector('body[data-ready] .hero img'); await page.waitForTimeout(200); }, learnt = page => page.waitForFunction(() => !!localStorage.getItem('valet-habits'), null, { timeout: 8000 });
const worn = page => page.$$eval('.hero .cloth', e => e.map(x => x.dataset.item)), why = page => page.innerText('.why'), shoes = async page => (await worn(page)).at(-1).replace(/\d/, ''), to = (page, t) => page.click(`[data-tab-to=${t}]`), shut = page => page.waitForFunction(() => !document.querySelector('#sheet').innerHTML);
const saved = page => page.evaluate(async () => { const { openStore } = await import('./js/store.js'); let v; await openStore((n, m) => { if (n === 'settings') v = m.get('habits')?.value; }); return v; }), row = page => page.locator('[data-do=learned]');

test('Two weeks of a habit change the suggestion, and the reason says so. Clearing puts it back', async () => {
  const early = await lately(8), was = await worn(early.page); await again(early.page); assert.deepEqual(await worn(early.page), was); assert.doesNotMatch(await why(early.page), /usually/); await to(early.page, 'settings'); assert.equal(await row(early.page).count(), 0); assert.match(await early.page.innerText('.settings'), /Valet has seen 8 days so far\. To learn your habits, it needs at least two weeks\. Only what you change counts/); await early.context.close();
  const { page, context, errors } = await lately(28), before = await worn(page); await again(page); const now = await worn(page); assert.equal(await shoes(page), KIND.sneakers); assert.match(await why(page), /You usually go for sneakers at work\.$/);
  await page.evaluate(() => localStorage.removeItem('valet-habits')); await again(page); const plain = await worn(page); assert.notDeepEqual(plain, now, 'without it the first outfit is another one'); assert.deepEqual(plain, before, 'and what is learned while Valet is open doesn’t change the outfit on screen'); await learnt(page); await again(page); assert.deepEqual(await worn(page), now);
  await page.click('[data-seg=plan][data-value=casual]'); assert.doesNotMatch(await why(page), /usually/, 'work and leisure apart'); await page.click('[data-seg=plan][data-value=work]');
  await to(page, 'settings'); assert.match(await row(page).innerText(), /What Valet Learned\s+1 habit$/); await row(page).click(); assert.match(await page.innerText('.habits li'), /You usually go for sneakers at work\.\s+\d+ of \d+ days\s+Not True/); await page.click('[data-do=habit-clear]'); await shut(page);
  assert.equal(await row(page).count(), 0); assert.match(await page.innerText('.settings'), /Valet learns your habits as you go/); await to(page, 'today'); assert.deepEqual(await worn(page), plain); assert.doesNotMatch(await why(page), /usually/); const v = await saved(page); assert.deepEqual([v.text, v.by, v.since], ['', 'user', '2027-03-01']);
  await page.click('#toast button'); await page.waitForTimeout(150); assert.deepEqual(await worn(page), now, 'Undo'); assert.equal(await saved(page), null); assert.deepEqual(errors, []); await context.close();
});
test('Clearing holds when Valet is opened again', async () => {
  const { page, context } = await lately(28); await to(page, 'settings'); await row(page).click(); await page.click('[data-do=habit-clear]'); await shut(page); await page.waitForTimeout(300); await again(page); assert.doesNotMatch(await why(page), /usually/); await page.waitForTimeout(2200); await again(page); assert.doesNotMatch(await why(page), /usually/); await to(page, 'settings'); assert.equal(await row(page).count(), 0); await context.close();
});
test('A habit that isn’t true is taken out, and words of one’s own count instead', async () => {
  const GEMINI = { text: 'At work you like sneakers most days.', by: 'gemini', at: Date.parse(NOW), until: '2027-02-28', ids: ['work kind shoes sneakers'] }, { page, context, errors } = await lately(28, { habits: GEMINI }); await to(page, 'settings'); await row(page).click(); assert.match(await page.innerText('dialog'), /At work you like sneakers most days\.[\s\S]*Written by Gemini, from the habits below/);
  await page.click('[data-do=habit-no]'); await page.waitForSelector('#toast.on:has-text("no longer counts")'); assert.equal(await page.locator('.habits').count(), 0); assert.doesNotMatch(await page.innerText('dialog .body'), /sneakers/); assert.deepEqual((await saved(page)).off, GEMINI.ids); await page.click('#toast button'); await page.waitForSelector('.habits'); assert.deepEqual(await saved(page), GEMINI);
  await page.click('[data-do=habit-edit]'); assert.equal(await page.inputValue('#m-habit'), GEMINI.text); await page.fill('#m-habit', 'Loafers when I meet clients. <b>'); await page.click('#habit [type=submit]'); await shut(page); assert.match(await row(page).innerText(), /Loafers when I meet clients\. <b>/); assert.equal((await saved(page)).by, 'user'); await to(page, 'today'); assert.doesNotMatch(await why(page), /usually/, 'their words don’t name sneakers');
  await to(page, 'settings'); await row(page).click(); assert.match(await page.innerText('dialog'), /Your own words/); assert.equal(await page.locator('.habits').count(), 0); await page.click('[data-do=habit-auto]'); await page.waitForSelector('.habits'); assert.equal((await saved(page)).by, 'rules'); assert.equal(await page.locator('[data-do=habit-auto]').count(), 0);
  await page.click('[data-do=habit-edit]'); await page.fill('#m-habit', '   '); await page.click('#habit [type=submit]'); await shut(page); assert.equal((await saved(page)).since, '2027-03-01', 'nothing left is a clearing'); assert.deepEqual(errors, []); await context.close();
});
test('One of the suggestions is a small stretch, never the first, and says so. Tomorrow follows the habits too', async () => {
  const { page, context, errors } = await lately(28); await again(page); const seen = []; for (let n = 0; n < 12; n++) { seen.push(await why(page)); await page.click('[data-do=shuffle]'); await page.waitForTimeout(60); } const at = seen.map((t, n) => /^A small stretch\n/.test(t) ? n : -1).filter(n => n >= 0); assert.equal(at.length, 1, seen.join('\n---\n')); assert.ok(at[0] === 1 || at[0] === 2); assert.match(seen[at[0]], /You usually go for sneakers at work\.$/); assert.equal(seen[at[0]].match(/stretch/g).length, 1);
  await page.click('[data-do=day]'); await page.waitForTimeout(400); if (await page.getAttribute('[data-seg=plan][data-value=work]', 'aria-pressed') === 'false') await page.click('[data-seg=plan][data-value=work]'); assert.equal(await shoes(page), KIND.sneakers); assert.match(await why(page), /You usually go for sneakers at work/); assert.deepEqual(errors, []); await context.close();
});

/* With the morning pick */
const EMAIL = 'sam@example.com', PASS = 'long enough 1', DENVER = { name: 'Denver', region: 'Colorado', lat: 39.74, lon: -104.98 }, DAY = '2027-03-01', TWO = ['jacket0', 'knit2', 'trousers1', 'loafers0'], ODD = ['jacket0', 'polo2', 'jeans0', 'loafers1'];
async function morning(blind) {
  const cloud = makeCloud(), l = lived(28); cloud.addOwner(EMAIL, PASS); for (const { id, ...i } of CLOSET) cloud.put('items', id, i); for (const [id, w] of l.wears) cloud.put('wears', id, w); for (const [id, d] of l.records) cloud.put('days', id, d); cloud.put('settings', 'main', { samples: false, temp: 52, plan: 'work' });
  for (const [k, value] of Object.entries({ home: DENVER, styleDraft: 'x', blind, pick: { day: DAY, at: 1, key: 'home 39.74,-104.98', style: '', temp: 52, rain: 0, picks: { work: [{ ids: TWO, why: 'Words of the model.' }, { ids: ODD, why: 'Something else for once.', stretch: true }], casual: [{ ids: ODD, why: 'Alone.', stretch: true }], evening: [] } } })) cloud.put('settings', k, { value });
  const x = await open(app, phone, { now: '2027-02-28T20:00:00', sky: { ...mild(), on: () => ({ temp: 52, rain: 0 }) } }), { page } = x; await cloud.attach(x.context); await to(page, 'settings'); await page.click('.settings [data-do=sign-in]'); await page.fill('#s-email', EMAIL); await page.fill('#s-pass', PASS); await page.click('[data-do=sign-go]'); await page.waitForFunction(() => /Everything is saved/.test(document.querySelector('#sync-line')?.textContent), null, { timeout: 15000 });
  await page.reload(); await page.waitForFunction(() => JSON.parse(localStorage.getItem('valet-habits') || '{}').found?.length, null, { timeout: 9000 }); await x.context.clock.setFixedTime(new Date(`${DAY}T07:30:00`)); await page.reload(); await page.waitForSelector('body[data-ready] :is(.hero, .pair) img', { timeout: 9000 }); await page.waitForTimeout(400); return x;
}
test('The pick’s stretch is labelled, once, and never leads', async () => {
  const { page, context, errors } = await morning(false), seen = []; for (let n = 0; n < 10; n++) { seen.push(await why(page)); await page.click('[data-do=shuffle]'); await page.waitForTimeout(60); } assert.match(seen[0], /^Today’s pick\nWords of the model/); assert.match(seen[1], /^A small stretch\nSomething else for once\./); assert.equal(seen.filter(t => /small stretch/i.test(t)).length, 1);
  await page.click('[data-seg=plan][data-value=casual]'); assert.doesNotMatch(await why(page), /stretch|Alone/, 'on its own it isn’t offered'); assert.deepEqual(errors, []); await context.close();
});
test('The side-by-side test stays blind: both sides know the habits, and nothing about them tells whose outfit is whose', async () => {
  const { page, context, errors } = await morning(); assert.equal(await page.locator('.pair').count(), 1); const [a, b] = await page.$$eval('.pair .look', e => e.map(x => x.getAttribute('aria-label'))), rules = days.agentLeft(DAY, 'work') ? b : a; assert.match(rules, /sneakers/, 'the rules’ outfit follows the habit, as the model’s may'); assert.doesNotMatch(await page.innerHTML('#view'), /usually|stretch|habit/i);
  await page.locator('.pair .look').nth(days.agentLeft(DAY, 'work') ? 1 : 0).click(); await page.waitForSelector('.hero'); for (let n = 0; n < 12; n++) { assert.doesNotMatch(await why(page), /usually|stretch|Words|pick/i); await page.click('[data-do=shuffle]'); await page.waitForTimeout(50); } assert.deepEqual(errors, []); await context.close();
});

/* Every pose */
const LONG = { text: 'At work you usually go for sneakers, and you keep to that on most days.', by: 'gemini', at: Date.parse(NOW), until: '2027-02-28', ids: ['work kind shoes sneakers'] };
for (const [name, pose] of Object.entries(POSES)) test(`It can be read and changed: ${name}`, async () => {
  const { page, context, errors } = await lately(28, { pose, habits: LONG }); await to(page, 'settings');
  const look = async (sel, where) /* a main button at the end carries a wider strip, which hides what scrolls under it */ => { for (const b of await page.$$eval(sel, l => l.filter(e => e.checkVisibility()).map(e => { const r = e.getBoundingClientRect(); return { n: e.textContent.trim().slice(0, 30), x: r.left, r: r.right, w: r.width, h: r.height, spill: !e.matches(".main") && e.scrollWidth > e.clientWidth + 1 }; }))) assert.ok(b.w >= 43.5 && b.h >= 43.5 && b.x >= 0 && b.r <= pose.w - (pose.right || 0) + 1 && !b.spill, `${where}: ${JSON.stringify(b)}`); };
  for (const size of ['', '150%']) {
    await page.evaluate(s => { document.documentElement.style.fontSize = s; dispatchEvent(new Event('resize')); }, size); await page.waitForTimeout(120); assert.equal(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth), 0); if (!size) await look('[data-do=learned]', name); await row(page).click(); await page.waitForTimeout(150); await look('dialog button', `${name} ${size}`);
    await page.locator('[data-do=habit-clear]').scrollIntoViewIfNeeded(); assert.equal(await page.$eval('dialog', e => e.scrollWidth - e.clientWidth), 0); await page.click('[data-do=habit-edit]'); await look('dialog button, dialog textarea', `${name} ${size}, writing`); await page.click('dialog [data-do=learned]'); await page.click('dialog [data-do=close]'); await shut(page);
  }
  assert.deepEqual(errors, []); await context.close();
});
test('A screen reader hears which habit isn’t true, and the list as a list', async () => {
  const { page, context } = await lately(28, { habits: LONG }); await to(page, 'settings'); await row(page).focus(); await page.keyboard.press('Enter'); await page.waitForSelector('dialog .habits'); await page.getByRole('dialog', { name: 'What Valet Learned' }).waitFor(); assert.equal(await page.getByRole('dialog').getByRole('listitem').count(), 1); await page.getByRole('button', { name: 'Not true: You usually go for sneakers at work.' }).waitFor();
  await page.click('[data-do=habit-edit]'); await page.getByRole('textbox', { name: 'What should Valet know about your habits?' }).waitFor(); await context.close();
});

test('A Clear holds when another phone refuses a habit before it has heard, and Undo of a Clear still works', async () => {
  const l = lived(28), cloud = makeCloud(), value = () => cloud.live('settings').get('habits')?.value, online = p => p.evaluate(() => dispatchEvent(new Event('online'))); cloud.addOwner('sam@example.com', 'long enough 1'); for (const { id, ...i } of CLOSET) cloud.put('items', id, i); for (const [id, w] of l.wears) cloud.put('wears', id, w); for (const [id, d] of l.records) cloud.put('days', id, d); cloud.put('settings', 'main', { samples: false, temp: 66, plan: 'work' }); for (const [k, v] of Object.entries({ homeAsked: true, styleDraft: 'x', blind: false })) cloud.put('settings', k, { value: v });
  const phones = []; for (let n = 0; n < 2; n++) { const x = await open(app, phone, { now: NOW, sky: WET }), { page } = x; await cloud.attach(x.context); await to(page, 'settings'); await page.click('.settings [data-do=sign-in]'); await page.fill('#s-email', 'sam@example.com'); await page.fill('#s-pass', 'long enough 1'); await page.click('[data-do=sign-go]'); await page.waitForFunction(() => /Everything is saved/.test(document.querySelector('#sync-line')?.textContent), null, { timeout: 15000 }); await page.waitForFunction(() => JSON.parse(localStorage.getItem('valet-habits') || '{}').found?.length, null, { timeout: 15000 }); await again(page); await to(page, 'settings'); phones.push(x); }
  const [{ page: a, context }, { page: b, context: other }] = phones, till = async (fn, what) => { for (let i = 0; i < 80; i++) { if (await fn()) return; await a.waitForTimeout(100); } assert.fail(what); }; await other.setOffline(true); await b.click('[data-do=learned]'); await b.click('[data-do=habit-no]'); await b.click('dialog [data-do=close]'); await a.click('[data-do=learned]'); await a.click('[data-do=habit-clear]'); await till(() => value()?.since === '2027-03-01', 'cleared');
  await other.setOffline(false); await online(b); await till(async () => (await saved(b))?.since === '2027-03-01', 'the other phone takes the Clear over'); await b.waitForTimeout(1000); await online(a); await a.waitForTimeout(1000); assert.equal(value().since, '2027-03-01'); assert.equal((await saved(a)).since, '2027-03-01');
  await a.click('#toast button:has-text("Undo")').catch(() => {}); await context.close(); await other.close();
  const c = await lately(28, { habits: { text: '', by: 'rules', at: 1, off: ['work dress'] } }); await to(c.page, 'settings'); await c.page.click('[data-do=learned]'); await c.page.click('[data-do=habit-clear]'); await c.page.click('#toast button'); await c.page.waitForTimeout(200); const v = await saved(c.page); assert.deepEqual([v.since, v.back], ['', '2027-03-01']); await c.context.close();
});
