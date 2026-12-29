// js/account.js in a real browser, against the stand-in cloud.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { start } from './helpers.mjs';
import { makeCloud } from './cloud.mjs';

let app;
before(async () => { app = await start(); });
after(() => app.stop());
const ME = 'me@example.com', PASS = 'correct horse';
const site = () => app.url.replace('index.html', 'js/samples.js'); // same origin, without the app running
async function phone(cloud, { owner = true } = {}) {
  if (owner && !cloud.owner) cloud.addOwner(ME, PASS);
  const context = await app.browser.newContext(); await cloud.attach(context);
  const page = await context.newPage(); await page.goto(site());
  const run = (fn, arg, p = page) => p.evaluate(`(async () => { const A = await import('/js/account.js'); return (${fn})(A, ${JSON.stringify(arg ?? null)}); })()`);
  const code = (fn, arg) => run(`async (A, x) => { try { await (${fn})(A, x); return 'worked'; } catch (e) { return e.code + '|' + e.message; } }`, arg);
  return { context, page, run, code, signIn: () => run((A, x) => A.signIn(...x), [ME, PASS]), stored: () => page.evaluate(() => localStorage.getItem('valet-account')) };
}

test('Signing in, staying signed in, and signing out', async () => {
  const cloud = makeCloud(), p = await phone(cloud);
  assert.equal(await p.run(A => A.account()), null); assert.equal(await p.run(A => A.token()), null);
  assert.deepEqual(await p.run((A, x) => A.signIn(...x), [' Me@Example.com ', PASS]), { email: ME, expired: false });
  await p.page.reload();
  assert.deepEqual(await p.run(A => A.account()), { email: ME, expired: false }); assert.match(await p.run(A => A.token()), /^aa\./);
  assert.ok(!(await p.stored()).includes(PASS), 'the password is not stored');
  assert.equal(await p.run(async A => { const seen = []; A.onAccount(a => seen.push(a)); await A.signOut(); return JSON.stringify([seen, A.account(), await A.token()]); }), '[[null],null,null]');
  assert.equal(cloud.sessions.size, 0); assert.equal(await p.stored(), null);
  await p.context.close();
});
test('Problems with signing in are told apart, in plain words', async () => {
  const cloud = makeCloud(), p = await phone(cloud), signIn = pass => p.code((A, x) => A.signIn(...x), [ME, pass]);
  assert.match(await signIn('nope nope'), /^wrong\|That email and password/);
  for (const [mode, code] of [['offline', 'offline'], [500, 'busy'], [429, 'busy'], ['page', 'busy']]) { cloud.fail(mode); assert.match(await signIn(PASS), new RegExp(`^${code}\\|`), String(mode)); cloud.fix(); }
  assert.equal(await p.run(A => A.account()), null);
  await p.context.close();
});
test('Making the account needs the code, and doing it again sets a new password', async () => {
  const cloud = makeCloud({ code: 'ABCD-1234' }), p = await phone(cloud, { owner: false }), make = (...x) => p.code((A, x) => A.createAccount(...x), x);
  assert.match(await make(ME, PASS, 'WRONG'), /^code\|/); assert.match(await make(ME, 'short', 'ABCD1234'), /^weak\|/); assert.match(await make('me', PASS, 'ABCD1234'), /^email\|/); assert.equal(cloud.users.size, 0);
  cloud.fail('lost', { match: /functions/, times: 1 }); assert.match(await make(ME, PASS, 'abcd-1234'), /^offline\|/);
  assert.equal(await make(ME, PASS, 'abcd-1234'), 'worked', 'trying again after a lost answer works'); assert.deepEqual(await p.run(A => A.account()), { email: ME, expired: false });
  const other = await phone(cloud); await other.signIn();
  assert.match(await make('someone@example.com', PASS, 'ABCD1234'), /^taken\|/);
  assert.equal(await make(ME, 'a new password', 'ABCD1234'), 'worked'); assert.match(await p.code((A, x) => A.signIn(...x), [ME, PASS]), /^wrong/);
  assert.equal(cloud.sessions.size, 1, 'the old sign-ins ended'); assert.equal(cloud.users.size, 1);
  await p.context.close(); await other.context.close();
});
test('A token near its end is renewed once, even when many ask, in two tabs', async () => {
  const cloud = makeCloud({ life: 30 }), p = await phone(cloud); await p.signIn(); cloud.life = 3600;
  const tab = await p.context.newPage(); await tab.goto(site());
  const many = A => Promise.all([A.token(), A.token(), A.token()]);
  const got = (await Promise.all([p.run(many), p.run(many, null, tab)])).flat();
  assert.equal(new Set(got).size, 1); assert.equal(cloud.log.filter(l => l.includes('refresh_token')).length, 1);
  await p.context.close();
});
test('No connection, a broken server or a Wi-Fi page never signs you out', async () => {
  const cloud = makeCloud({ life: 0.001 }), p = await phone(cloud); await p.signIn(); await p.page.waitForTimeout(20);
  const before = await p.stored();
  await p.run(A => { A.onAccount(() => { window.told = true; }); });
  for (const mode of ['offline', 500, 503, 429, 401, 'page']) { cloud.fail(mode); assert.equal(await p.run(A => A.token()), null, String(mode)); assert.equal(await p.stored(), before, String(mode)); cloud.fix(); }
  assert.equal(await p.page.evaluate(() => window.told), undefined);
  cloud.life = 3600; assert.match(await p.run(A => A.token()), /^aa\./);
  await p.context.close();
});
test('A renewal whose answer was lost still works the next time', async () => {
  const cloud = makeCloud({ life: 0.001 }), p = await phone(cloud); await p.signIn(); cloud.life = 3600;
  cloud.fail('lost', { match: /refresh_token/, times: 1 }); assert.equal(await p.run(A => A.token()), null);
  assert.match(await p.run(A => A.token()), /^aa\./);
  await p.context.close();
});
test('A real refusal asks to sign in again and keeps the email', async () => {
  const cloud = makeCloud({ life: 0.001 }), p = await phone(cloud); await p.signIn(); cloud.endSessions();
  assert.equal(await p.run(async A => { const seen = []; A.onAccount(a => seen.push(a)); const t = await A.token(); return JSON.stringify([t, seen, A.account()]); }), JSON.stringify([null, [{ email: ME, expired: true }], { email: ME, expired: true }]));
  assert.doesNotMatch(await p.stored(), /refresh/);
  cloud.life = 3600; assert.deepEqual(await p.signIn(), { email: ME, expired: false });
  await p.context.close();
});
test('Signing out while a renewal is on its way stays signed out, and other tabs hear about it', async () => {
  const cloud = makeCloud({ life: 0.001 }), p = await phone(cloud); await p.signIn();
  const tab = await p.context.newPage(); await tab.goto(site()); await p.run(A => { A.onAccount(a => { window.told = a; }); window.told = 'nothing'; }, null, tab);
  cloud.fail('slow', { match: /refresh_token/, ms: 400 });
  assert.equal(await p.run(async A => { const t = A.token(); await new Promise(r => setTimeout(r, 100)); await A.signOut(); return JSON.stringify([await t, A.account()]); }), '[null,null]');
  assert.equal(await p.stored(), null); await tab.waitForFunction(() => window.told === null);
  await p.context.close();
});
test('It works for the visit when the browser won’t store anything', async () => {
  const cloud = makeCloud(), p = await phone(cloud);
  await p.page.evaluate(() => { for (const f of ['getItem', 'setItem', 'removeItem']) Storage.prototype[f] = () => { throw new Error('no'); }; });
  assert.deepEqual(await p.signIn(), { email: ME, expired: false }); assert.match(await p.run(A => A.token()), /^aa\./);
  await p.context.close();
});
