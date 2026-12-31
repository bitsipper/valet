// The account screens, against a stand-in for the owner's Supabase project.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { start, open, POSES } from './helpers.mjs';
import { makeCloud } from './cloud.mjs';

let app;
before(async () => { app = await start(); });
after(() => app.stop());
const phone = POSES['closed, app'], EMAIL = 'sam@example.com', PASS = 'long enough 1';
async function browser(cloud, code) {
  const it = await open(app, phone); await cloud.attach(it.context);
  if (code) { await it.page.evaluate(c => localStorage.setItem('valet-code', c), code); await it.page.reload(); await it.page.waitForSelector('.hero img, .empty'); }
  return it;
}
const settings = page => page.click('[data-tab-to=settings]');
const fill = async (page, email, pass) => { await page.fill('#s-email', email); await page.fill('#s-pass', pass); await page.click('[data-do=sign-go]'); };
const closed = page => page.waitForFunction(() => !document.querySelector('#sheet').innerHTML);
const until = async (fn, what) => { for (let i = 0; i < 100; i++) { if (await fn()) return; await new Promise(r => setTimeout(r, 100)); } assert.fail(what); };
const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==', 'base64');
async function addDrawn(page, name) { await page.click('#add'); await page.click('[data-do=manual]'); await page.fill('#f-name', name); await page.click('dialog [data-do=save]'); await closed(page); }

test('A phone with Gemini on makes the account without typing a code, and a new phone gets the closet back', async () => {
  const cloud = makeCloud({ code: 'OLD-CODE' }), a = await browser(cloud, 'OLD-CODE');
  await addDrawn(a.page, 'Kept Shirt'); await a.page.evaluate(async bytes => { // give it a photo, as if it had been cut out
    const { openStore } = await import('./js/store.js'); let items; const s = await openStore((n, m) => { if (n === 'items') items = m; }), [id, it] = [...items][0];
    const photo = await s.savePhoto(new Blob([new Uint8Array(bytes)], { type: 'image/png' })); await s.set('items', id, { ...it, photo });
  }, [...PNG]);
  await a.page.click('[data-tab-to=today]'); await a.page.click('[data-do=wear]');
  await a.page.click('[data-tab-to=closet]'); assert.match(await a.page.textContent('.note'), /only on this phone/);
  await a.page.click('.note [data-do=sign-in]'); assert.equal(await a.page.textContent('#sheet-title'), 'New Account'); assert.equal(await a.page.locator('#s-code').count(), 0);
  await fill(a.page, EMAIL, PASS); await closed(a.page);
  await until(() => cloud.live('items').size === 1 && cloud.photos.size === 1 && cloud.live('wears').size === 1, 'the closet did not reach the account');
  assert.equal(await a.page.evaluate(() => localStorage.getItem('valet-code')), null, 'the code is not needed any more'); assert.equal(await a.page.locator('.note:has-text("only on this phone")').count(), 0);
  await settings(a.page); await a.page.waitForFunction(() => /Everything is saved/.test(document.querySelector('#sync-line')?.textContent)); assert.match(await a.page.textContent('.settings'), new RegExp(EMAIL));

  const b = await browser(cloud); await settings(b.page); await b.page.click('.settings [data-do=sign-in]'); assert.equal(await b.page.textContent('#sheet-title'), 'Sign In');
  await fill(b.page, EMAIL, PASS); await closed(b.page); await b.page.click('[data-tab-to=closet]'); await b.page.waitForSelector('.piece:has-text("Kept Shirt") img[src^="blob:"]', { timeout: 15000 });
  await b.page.click('[data-tab-to=today]'); await b.page.reload(); await b.page.waitForSelector('.hero img'); await b.page.waitForTimeout(500); assert.match(await b.page.textContent('[data-do=wear]'), /Wearing This/);
  assert.deepEqual([...a.errors, ...b.errors], []); await a.context.close(); await b.context.close();
});
test('Mistakes are explained and what was typed stays', async () => {
  const cloud = makeCloud({ code: 'OLD-CODE' }); cloud.addOwner(EMAIL, PASS); const { page, context } = await browser(cloud); await settings(page); await page.click('.settings [data-do=sign-in]');
  const note = async () => { await page.waitForSelector('#sign-note:not([hidden])'); return page.textContent('#sign-note'); };
  await fill(page, 'sam', PASS); assert.match(await note(), /email/); await fill(page, EMAIL, 'not the one'); await page.waitForFunction(() => /match/.test(document.querySelector('#sign-note').textContent)); assert.equal(await page.inputValue('#s-email'), EMAIL);
  cloud.fail('offline'); await fill(page, EMAIL, PASS); await page.waitForFunction(() => /connection/.test(document.querySelector('#sign-note').textContent)); cloud.fix();
  await page.click('[data-sign=reset]'); assert.equal(await page.inputValue('#s-email'), EMAIL); await page.fill('#s-pass', 'short'); await page.click('[data-do=sign-go]'); assert.match(await note(), /10 characters/);
  await page.fill('#s-pass', 'another long one'); await page.click('[data-do=sign-go]'); assert.match(await note(), /access code/); await page.fill('#s-code', 'OLD-CODE'); await page.click('[data-do=sign-go]'); await closed(page);
  await context.close();
});
test('The field with the mistake is in view on the shortest screens', async () => {
  for (const name of ['closed sideways, Safari', 'closed sideways, app', 'small iPhone']) {
    const { page, context } = await open(app, POSES[name]); await settings(page); await page.click('.settings [data-do=sign-in]'); await page.click('[data-sign=new]'); await fill(page, EMAIL, PASS); await page.waitForSelector('#sign-note:not([hidden])');
    const [field, button] = await page.evaluate(() => ['#s-code', '[data-do=sign-go]'].map(q => document.querySelector(q).getBoundingClientRect().toJSON())); assert.ok(field.bottom <= button.top + 1 && field.top >= 0, `${name}: the access code field is hidden (${field.top | 0} to ${field.bottom | 0}, button at ${button.top | 0})`);
    await context.close();
  }
});
test('Gemini answers a signed-in phone, can be turned off, and stops at sign-out', async () => {
  const cloud = makeCloud(); cloud.addOwner(EMAIL, PASS); cloud.actions.lookup = async () => ({ name: 'Found Jeans', brand: 'Example', category: 'bottom', kind: 'jeans', color: '#30456b', warmth: 3, formality: 2, url: '', images: [] });
  const { page, context, errors } = await browser(cloud), store = async () => { await page.click('#add'); const n = await page.locator('dialog [data-do=find]').count(); await page.click('dialog [data-do=close]'); await closed(page); return n; }; assert.equal(await store(), 0);
  await settings(page); await page.click('.settings [data-do=sign-in]'); await fill(page, EMAIL, PASS); await closed(page); await page.click('[data-tab-to=today]'); assert.equal(await store(), 1);
  cloud.expireTokens(); // the token ran out while the app was open
  await page.click('#add'); await page.click('[data-do=find]'); await page.fill('#find', 'Example 1'); await page.click('[data-do=find-go]'); await page.waitForFunction(() => document.querySelector('#f-name')?.value === 'Example Indigo Found Jeans'); await page.click('dialog [data-do=close]'); await closed(page);
  await settings(page); await page.click('.settings [data-do=gemini]'); assert.equal(await page.getAttribute('.settings [data-do=gemini]', 'aria-checked'), 'false'); await page.click('[data-tab-to=today]'); assert.equal(await store(), 0);
  await settings(page); await page.click('.settings [data-do=gemini]'); await page.click('.settings [data-do=sign-out]'); await page.waitForSelector('.settings [data-do=sign-in]'); assert.equal(await page.locator('.settings [data-do=gemini]').count(), 0);
  assert.deepEqual(errors, []); await context.close();
});
test('A session that ended says so and keeps everything', async () => {
  const cloud = makeCloud(); cloud.addOwner(EMAIL, PASS); const { page, context } = await browser(cloud); await settings(page); await page.click('.settings [data-do=sign-in]'); await fill(page, EMAIL, PASS); await closed(page);
  await until(() => cloud.log.some(l => /records/.test(l)), 'no sync'); cloud.endSessions(); await addDrawn(page, 'Later Shirt');
  await page.click('[data-tab-to=closet]'); await page.waitForSelector('.note:has-text("signed out")', { timeout: 15000 }); assert.equal(await page.locator('.piece:has-text("Later Shirt")').count(), 1);
  await page.click('.note [data-do=sign-in]'); assert.equal(await page.inputValue('#s-email'), EMAIL); await page.fill('#s-pass', PASS); await page.click('[data-do=sign-go]'); await closed(page); await until(() => [...cloud.live('items').values()].some(i => i.name === 'Later Shirt'), 'the change made meanwhile was not sent');
  await context.close();
});
test('Only the owner’s sign-in opens the server function', async () => {
  const { memberFrom } = await import('../supabase/functions/valet/accounts.ts'), cloud = makeCloud(); cloud.addOwner(EMAIL, PASS); cloud.addStranger('stranger@example.com', PASS); cloud.actions.lookup = async () => ({ name: 'Secret' });
  const enter = async email => { const { page, context } = await browser(cloud); const got = await page.evaluate(async ([e, p]) => { const a = await import('./js/account.js'), b = await import('./js/brain.js'); await a.signIn(e, p); return [await a.token(), await b.lookUp('x').then(r => r.name, x => x.code)]; }, [email, PASS]); await context.close(); return got; };
  const from = token => memberFrom(new Request('https://x.example/', { headers: { authorization: `Bearer ${token}` } }), cloud.db), [stranger, no] = await enter('stranger@example.com'), [owner, yes] = await enter(EMAIL);
  assert.equal(await from(stranger), null); assert.equal(no, 'code'); assert.equal(await from(owner), cloud.owner); assert.equal(yes, 'Secret'); assert.equal(await from('not.a.token'), null);
});
test('It never claims a closet is saved when it is not', async () => {
  const cloud = makeCloud(); cloud.addOwner(EMAIL, PASS); cloud.addStranger('stranger@example.com', PASS); const { page, context } = await browser(cloud); await addDrawn(page, 'My Shirt');
  await settings(page); await page.click('.settings [data-do=sign-in]'); await fill(page, 'stranger@example.com', PASS); await closed(page); await page.waitForFunction(() => /owner’s account/.test(document.querySelector('#toast').textContent)); assert.equal(cloud.live('items').size, 0);
  await page.click('[data-tab-to=closet]'); await page.waitForSelector('.note:has-text("owner’s account")', { timeout: 20000 }); await context.close();
});
