// The dev copy can never reach the real closet, and the real app never the dev one.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { place } from '../js/place.js';
import { devSql } from '../supabase/dev-copy.mjs';
import { DEV } from '../supabase/functions/valet/place.ts';
import { openAccount } from '../supabase/functions/valet/accounts.ts';
import { start, open, POSES } from './helpers.mjs';
import { makeCloud } from './cloud.mjs';

const at = path => fileURLToPath(new URL(`../${path}`, import.meta.url)), read = path => readFileSync(at(path), 'utf8');
const migrations = () => readdirSync(at('supabase/migrations')).sort().map(f => read(`supabase/migrations/${f}`));
let app;
before(async () => { app = await start(); });
after(() => app.stop());

test('Only the live address uses the real closet', () => {
  assert.deepEqual(place('bitsipper.github.io'), { DEV: false, TABLE: 'records', BUCKET: 'photos', FUNCTION: 'valet' });
  for (const host of ['valet-dev.vercel.app', 'localhost', '127.0.0.1', 'bitsipper.github.io.example.com', 'x.bitsipper.github.io', 'other.github.io', '', undefined]) assert.deepEqual(place(host), { DEV: true, TABLE: 'dev_records', BUCKET: 'photos-dev', FUNCTION: 'valet-dev' }, String(host));
  assert.equal(DEV, false, 'the committed function is the real one');
});
test('Migrations turn into dev ones that touch nothing real, or refuse', () => {
  for (const sql of migrations()) { const dev = devSql(sql); assert.doesNotMatch(dev, /\b(public|private)\.(?!dev_)\w/); assert.doesNotMatch(dev, /'photos'|'owner'/); }
  for (const bad of ['drop table public.records;', 'delete from public.records;', 'truncate public.records;']) assert.throws(() => devSql(bad), /real closet/);
});
test('Side by side in one database, neither owner reaches the other closet', async t => {
  let PGlite; try { ({ PGlite } = await import('@electric-sql/pglite')); } catch { return t.skip('needs @electric-sql/pglite'); }
  const pg = new PGlite(), platform = /const PLATFORM = `([\s\S]*?)`;/.exec(read('tests/rls.test.mjs'))[1], REAL = '00000000-0000-4000-8000-000000000001', TRY = '00000000-0000-4000-8000-000000000002';
  await pg.exec(platform.replaceAll('\\$', '$')); for (const sql of migrations()) await pg.exec(sql); for (const sql of migrations()) await pg.exec(devSql(sql));
  await pg.query(`insert into auth.users (id, email) values ($1, 'real@example.com'), ($2, 'dev@example.com')`, [REAL, TRY]);
  const as = (role, sub, sql, params) => pg.transaction(async x => { await x.query(`select set_config('request.jwt.claim.sub', $1, true)`, [sub]); await x.exec(`set local role ${role}`); return x.query(sql, params); });
  await as('service_role', '', 'insert into public.members (user_id) values ($1)', [REAL]); await as('service_role', '', 'insert into public.dev_members (user_id) values ($1)', [TRY]);
  const row = table => `insert into public.${table} (user_id, kind, id, data) values ($1, 'items', 'a', '{}')`, photo = 'insert into storage.objects (bucket_id, name) values ($1, $2)', NO = /permission denied|row-level security/;
  for (const [who, own, other, bucket, wrong] of [[REAL, 'records', 'dev_records', 'photos', 'photos-dev'], [TRY, 'dev_records', 'records', 'photos-dev', 'photos']]) {
    await as('authenticated', who, row(own), [who]); await as('authenticated', who, photo, [bucket, `${who}/p`]);
    await assert.rejects(as('authenticated', who, row(other), [who]), NO); await assert.rejects(as('authenticated', who, photo, [wrong, `${who}/p`]), NO);
    assert.equal((await as('authenticated', who, `select * from public.${other}`)).rows.length, 0); assert.equal((await as('authenticated', who, 'select * from storage.objects')).rows.length, 1);
    assert.equal((await as('authenticated', who, `update public.${other} set data = '{}' returning id`)).rows.length, 0); assert.equal((await as('authenticated', who, 'delete from storage.objects returning id')).rows.length, 1);
  }
  for (const f of ['records', 'members', 'access_codes', 'daily_usage']) await assert.rejects(as('anon', '', `select * from public.dev_${f}`), NO);
  await pg.close();
});
test('The dev account can’t take over or remove the real one', async () => {
  const done = [], real = { id: 'real', email: 'me@example.com' };
  const db = { from: () => ({ select: () => ({ maybeSingle: async () => ({ data: null, error: null }) }), insert: async r => { done.push(['member', r.user_id]); return { error: null }; } }), rpc: (f, a) => ({ maybeSingle: async () => ({ data: a.p_email === real.email ? { id: real.id, ours: false } : null, error: null }) }),
    auth: { admin: { createUser: async a => a.email === real.email ? { data: { user: null }, error: { code: 'email_exists' } } : (done.push(['made', a.app_metadata.valet]), { data: { user: { id: 'dev' } }, error: null }), deleteUser: async id => { done.push(['deleted', id]); return { error: null }; }, updateUserById: async id => { done.push(['changed', id]); return { error: null }; } } } };
  await assert.rejects(openAccount(db, { email: real.email, password: 'long enough 1' }, true), { code: 'taken' }); assert.deepEqual(done, []);
  await openAccount(db, { email: 'me+dev@example.com', password: 'long enough 1' }, true); assert.deepEqual(done, [['made', 'dev-owner'], ['member', 'dev']]);
});
for (const live of [false, true]) test(`Every request from ${live ? 'the live address stays in the real closet' : 'any other address stays in the dev copy'}`, async () => {
  const cloud = makeCloud({ code: 'CODE' }), { page, context, errors } = await open(app, POSES['closed, app']); await cloud.attach(context); cloud.addOwner('me@example.com', 'long enough 1');
  if (live) { await context.route('**/js/place.js', r => r.fulfill({ body: read('js/place.js').replace('globalThis.location?.hostname', "'bitsipper.github.io'"), contentType: 'text/javascript' })); await page.reload(); await page.waitForSelector('.hero img'); }
  assert.equal(await page.evaluate(() => document.body.hasAttribute('data-dev')), !live); assert.equal(/Dev/.test(await page.textContent('.lead h1')), !live);
  cloud.actions.lookup = async () => ({ name: '' });
  await page.evaluate(async () => { const { signIn } = await import('./js/account.js'), { lookUp } = await import('./js/brain.js'), { openStore } = await import('./js/store.js'); await signIn('me@example.com', 'long enough 1'); await lookUp('x'); const s = await openStore(() => {}), photo = await s.savePhoto(new Blob([new Uint8Array(900)], { type: 'image/png' })); await s.set('items', 'a', { name: 'Tee', category: 'top', kind: 'tee', color: '#ffffff', photo }); });
  await page.reload(); await page.waitForSelector('.hero img'); for (let i = 0; i < 100 && !cloud.photos.size; i++) await page.waitForTimeout(100);
  await page.waitForTimeout(300); const [used, never] = live ? [cloud.real, cloud.dev] : [cloud.dev, cloud.real];
  assert.deepEqual(never, []); for (const part of [/functions/, /rest/, /storage/]) assert.ok(used.some(l => part.test(l)), `${part} was used`);
  await page.click('[data-tab-to=closet]'); await page.click('[data-do=settings]'); assert.equal(await page.locator('#dev-note').count(), live ? 0 : 1);
  assert.deepEqual(errors, []); await context.close();
});
