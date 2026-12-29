// Runs the real migrations in a real Postgres (PGlite) with small copies of Supabase's auth and storage schemas,
// then tries every table and the photos bucket as nobody, as a stranger who used public sign-up, and as the owner.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { openAccount } from '../supabase/functions/valet/accounts.ts';

let PGlite;
try { ({ PGlite } = await import('@electric-sql/pglite')); } catch { /* skipped below */ }
const options = { skip: PGlite ? false : 'needs @electric-sql/pglite 0.6.4, run: npm install --no-save @electric-sql/pglite@0.6.4' };
const OWNER = '00000000-0000-4000-8000-000000000001', STRANGER = '00000000-0000-4000-8000-000000000002';
const DENIED = /permission denied|row-level security/;
let pg;

// What a new Supabase project has before our migrations, open default grants included.
const PLATFORM = `
create role anon nologin noinherit; create role authenticated nologin noinherit; create role service_role nologin noinherit bypassrls;
grant usage on schema public to anon, authenticated, service_role;
alter default privileges in schema public grant all on tables to anon, authenticated, service_role;
alter default privileges in schema public grant all on functions to anon, authenticated, service_role;
alter default privileges in schema public grant all on sequences to anon, authenticated, service_role;
create schema auth; grant usage on schema auth to anon, authenticated, service_role;
create table auth.users (id uuid primary key default gen_random_uuid(), email text unique, raw_app_meta_data jsonb default '{}');
create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid $$;
create schema storage; grant usage on schema storage to anon, authenticated, service_role;
create table storage.buckets (id text primary key, name text unique, public boolean default false, file_size_limit bigint, allowed_mime_types text[]);
create table storage.objects (id uuid primary key default gen_random_uuid(), bucket_id text references storage.buckets, name text, unique (bucket_id, name));
create function storage.foldername(name text) returns text[] language plpgsql immutable as $$ declare p text[] := string_to_array(name, '/'); begin return p[1:array_length(p, 1) - 1]; end $$;
alter table storage.buckets enable row level security; alter table storage.objects enable row level security;
grant all on storage.buckets, storage.objects to anon, authenticated, service_role;`;

const as = (role, sub, sql, params) => pg.transaction(async t => {
  await t.query(`select set_config('request.jwt.claim.sub', $1, true)`, [sub || '']);
  await t.exec(`set local role ${role}`);
  return t.query(sql, params);
});
const denied = (role, sub, sql, params) => assert.rejects(as(role, sub, sql, params), e => DENIED.test(e.message), `${role} ${sub || ''}: ${sql}`);
const RECORD = `insert into public.records (user_id, kind, id, data, deleted) values ($1, 'items', $2, '{"name":"Tee"}', false) on conflict (user_id, kind, id) do update set user_id = excluded.user_id, kind = excluded.kind, id = excluded.id, data = excluded.data, deleted = excluded.deleted`;
const PHOTO = `insert into storage.objects (bucket_id, name) values ($1, $2) on conflict (bucket_id, name) do update set name = excluded.name`;

before(async () => {
  if (!PGlite) return;
  pg = new PGlite(); await pg.exec(PLATFORM);
  for (const f of ['0001_access_and_daily_caps', '0002_accounts_and_cloud_copy']) await pg.exec(await readFile(new URL(`../supabase/migrations/${f}.sql`, import.meta.url), 'utf8'));
  await pg.query(`insert into auth.users (id, email) values ($1, 'owner@example.com'), ($2, 'stranger@example.com')`, [OWNER, STRANGER]);
  await as('service_role', '', 'insert into public.members (user_id) values ($1)', [OWNER]);
});
after(() => pg?.close());

test('The owner reads, adds, changes and marks as removed, but cannot erase', options, async () => {
  await as('authenticated', OWNER, RECORD, [OWNER, 'a']); await as('authenticated', OWNER, RECORD, [OWNER, 'b']); await as('authenticated', OWNER, RECORD, [OWNER, 'a']);
  const { rows } = await as('authenticated', OWNER, 'select id, seq from public.records order by seq');
  assert.deepEqual(rows.map(r => r.id), ['b', 'a'], 'a change moves the record to the end of the line'); assert.ok(rows[0].seq < rows[1].seq);
  await as('authenticated', OWNER, `update public.records set seq = 1, data = null, deleted = true where id = 'b'`);
  const b = (await as('authenticated', OWNER, `select seq, deleted from public.records where id = 'b'`)).rows[0];
  assert.ok(b.deleted && b.seq > rows[1].seq, 'the server decides seq');
  await denied('authenticated', OWNER, 'delete from public.records');
});
test('The owner cannot write for someone else', options, async () => {
  await denied('authenticated', OWNER, RECORD, [STRANGER, 'x']);
  await denied('authenticated', OWNER, 'update public.records set user_id = $1', [STRANGER]);
});
test('A signed-in stranger sees and writes nothing', options, async () => {
  assert.equal((await as('authenticated', STRANGER, 'select * from public.records')).rows.length, 0);
  assert.equal((await as('authenticated', STRANGER, `update public.records set data = '{}' returning id`)).rows.length, 0);
  for (const who of [OWNER, STRANGER]) await denied('authenticated', STRANGER, RECORD, [who, 'x']);
  await denied('authenticated', STRANGER, 'delete from public.records');
});
test('Nobody signed out reaches anything', options, async () => {
  for (const t of ['records', 'members', 'access_codes', 'daily_usage']) await denied('anon', '', `select * from public.${t}`);
  await denied('anon', '', RECORD, [OWNER, 'x']); await denied('anon', '', 'insert into public.members (user_id) values ($1)', [STRANGER]);
});
test('Nobody signed in reaches members, codes, caps or the helpers', options, async () => {
  for (const who of [OWNER, STRANGER]) {
    for (const t of ['members', 'access_codes', 'daily_usage']) await denied('authenticated', who, `select * from public.${t}`);
    await denied('authenticated', who, 'insert into public.members (user_id) values ($1)', [STRANGER]);
    await denied('authenticated', who, 'update public.members set user_id = $1', [STRANGER]);
    await denied('authenticated', who, 'delete from public.members');
    await denied('authenticated', who, `select * from public.find_account('owner@example.com')`);
    await denied('authenticated', who, `select nextval('private.records_seq')`);
  }
  await denied('anon', '', `select * from public.find_account('owner@example.com')`);
});
test('Photos: only the owner, only in their own folder of this bucket', options, async () => {
  await pg.query(`insert into storage.buckets (id, name) values ('other', 'other')`);
  const mine = `${OWNER}/p1`;
  await as('authenticated', OWNER, PHOTO, ['photos', mine]); await as('authenticated', OWNER, PHOTO, ['photos', mine]);
  assert.equal((await as('authenticated', OWNER, 'select * from storage.objects')).rows.length, 1);
  for (const [bucket, name] of [['photos', `${STRANGER}/p`], ['photos', 'p'], ['other', mine]]) await denied('authenticated', OWNER, PHOTO, [bucket, name]);
  await denied('authenticated', OWNER, 'update storage.objects set name = $1', [`${STRANGER}/p1`]);
  for (const [role, sub] of [['authenticated', STRANGER], ['anon', '']]) {
    assert.equal((await as(role, sub, 'select * from storage.objects')).rows.length, 0);
    assert.equal((await as(role, sub, 'delete from storage.objects returning id')).rows.length, 0);
    assert.equal((await as(role, sub, `update storage.objects set name = 'x' returning id`)).rows.length, 0);
    for (const who of [OWNER, STRANGER]) await denied(role, sub, PHOTO, ['photos', `${who}/p2`]);
  }
  assert.equal((await as('authenticated', OWNER, 'delete from storage.objects returning id')).rows.length, 1);
  const b = (await pg.query(`select public, file_size_limit, allowed_mime_types from storage.buckets where id = 'photos'`)).rows[0];
  assert.equal(b.public, false); assert.ok(b.file_size_limit > 0 && !b.allowed_mime_types.includes('image/svg+xml'));
});
test('Sizes and shapes are limited', options, async () => {
  const add = (kind, id, data, deleted) => as('authenticated', OWNER, 'insert into public.records (user_id, kind, id, data, deleted) values ($1, $2, $3, $4, $5)', [OWNER, kind, id, data, deleted]);
  for (const row of [['shoes', 'x', '{}', false], ['items', '', '{}', false], ['items', 'x'.repeat(101), '{}', false], ['items', 'x', null, false], ['items', 'x', '{}', true], ['items', 'x', JSON.stringify({ a: 'x'.repeat(100001) }), false]])
    await assert.rejects(add(...row), /check constraint/, JSON.stringify(row).slice(0, 60));
});
test('There can only be one owner, and an account with clothes in it cannot be deleted by accident', options, async () => {
  await assert.rejects(as('service_role', '', 'insert into public.members (user_id) values ($1)', [STRANGER]), /members_only_one/);
  await assert.rejects(pg.query('delete from auth.users where id = $1', [OWNER]), /foreign key/);
  await pg.query('begin'); await pg.query('delete from public.records'); await pg.query('delete from auth.users where id = $1', [OWNER]);
  assert.equal((await pg.query('select * from public.members')).rows.length, 0); await pg.query('rollback');
});

// openAccount against the real tables. Only the admin API is a stand-in.
function server(emails = new Map()) {
  const calls = [], one = r => ({ data: r.rows[0] ?? null, error: null }), wrong = e => ({ data: null, error: { code: e.code, message: e.message } });
  const db = {
    from: () => ({
      select: () => ({ maybeSingle: () => as('service_role', '', 'select user_id from public.members').then(one, wrong) }),
      insert: r => db.insertFails ? Promise.resolve({ error: { code: '08006', message: 'gone' } }) : as('service_role', '', 'insert into public.members (user_id) values ($1)', [r.user_id]).then(one, wrong),
    }),
    rpc: (n, a) => ({ maybeSingle: () => as('service_role', '', 'select * from public.find_account($1)', [a.p_email]).then(one, wrong) }),
    auth: { admin: {
      createUser: async a => { calls.push('create'); if (a.password === 'password') return { data: { user: null }, error: { code: 'weak_password', status: 422 } }; try { const r = await pg.query('insert into auth.users (email, raw_app_meta_data) values ($1, $2) returning id', [a.email, a.app_metadata]); emails.set(r.rows[0].id, a.password); return { data: { user: r.rows[0] }, error: null }; } catch { return { data: { user: null }, error: { code: 'email_exists', status: 422 } }; } },
      getUserById: async id => ({ data: { user: (await pg.query('select id, email from auth.users where id = $1', [id])).rows[0] }, error: null }),
      updateUserById: async (id, a) => { calls.push('update'); emails.set(id, a.password); return { data: {}, error: null }; },
      deleteUser: async id => { calls.push('delete'); await pg.query('delete from auth.users where id = $1', [id]); return { data: {}, error: null }; },
    } },
  };
  return Object.assign(db, { calls, passwords: emails });
}
const wipe = () => pg.exec('delete from public.records; delete from auth.users;');
const refuses = (p, code) => assert.rejects(p, e => e.code === code && e.status >= 400 && e.message.length > 10);

test('openAccount: first time, new password, another email', options, async () => {
  await wipe(); const db = server();
  await refuses(openAccount(db, { email: 'nope', password: 'long enough' }), 'email'); await refuses(openAccount(db, { email: 'me@example.com', password: 'short' }), 'weak');
  await refuses(openAccount(db, { email: 'me@example.com', password: 'password' }), 'weak'); await refuses(openAccount(db, {}), 'email');
  assert.deepEqual(await openAccount(db, { email: ' Me@Example.com ', password: 'first password' }), { email: 'me@example.com', created: true });
  assert.deepEqual(await openAccount(db, { email: 'me@example.com', password: 'second password' }), { email: 'me@example.com', created: false });
  assert.deepEqual([...db.passwords.values()], ['second password']);
  await refuses(openAccount(db, { email: 'other@example.com', password: 'long enough' }), 'taken');
  assert.equal((await pg.query('select * from auth.users')).rows.length, 1);
});
test('openAccount: finishes a try that stopped half way', options, async () => {
  await wipe(); const db = server(); db.insertFails = true;
  await assert.rejects(openAccount(db, { email: 'me@example.com', password: 'first password' }));
  db.insertFails = false; db.calls.length = 0;
  assert.equal((await openAccount(db, { email: 'me@example.com', password: 'second password' })).created, true);
  assert.deepEqual(db.calls, ['create', 'update']); assert.equal((await pg.query('select * from public.members')).rows.length, 1);
});
test('openAccount: a stranger who took the email through public sign-up is cleared out first', options, async () => {
  await wipe(); await pg.query(`insert into auth.users (id, email) values ($1, 'me@example.com')`, [STRANGER]); const db = server();
  await openAccount(db, { email: 'me@example.com', password: 'my own password' });
  const { rows } = await pg.query('select u.id from auth.users u join public.members m on m.user_id = u.id'); assert.equal(rows.length, 1); assert.notEqual(rows[0].id, STRANGER);
  assert.equal((await pg.query('select * from auth.users')).rows.length, 1);
});
test('openAccount: two calls at once make one owner', options, async () => {
  for (const emails of [['a@example.com', 'b@example.com'], ['a@example.com', 'a@example.com']]) {
    await wipe(); const db = server();
    const r = await Promise.allSettled(emails.map(email => openAccount(db, { email, password: 'long enough' })));
    assert.equal(r.filter(x => x.status === 'fulfilled').length, new Set(emails).size === 1 ? 2 : 1); if (new Set(emails).size > 1) assert.equal(r.find(x => x.status === 'rejected').reason.code, 'taken');
    assert.equal((await pg.query('select * from public.members')).rows.length, 1); assert.equal((await pg.query('select * from auth.users')).rows.length, 1, 'no leftover account');
  }
});
