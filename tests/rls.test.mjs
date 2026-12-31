// Runs the real migrations in a real Postgres (PGlite) with small copies of Supabase's auth and storage schemas,
// then tries every table and the photos bucket as nobody, as a stranger who used public sign-up, and as the owner.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { admit, checkCode, openAccount } from '../supabase/functions/valet/accounts.ts';

let PGlite;
try { ({ PGlite } = await import('@electric-sql/pglite')); } catch { /* skipped below */ }
const options = { skip: PGlite ? false : 'needs @electric-sql/pglite 0.6.4, run: npm install --no-save @electric-sql/pglite@0.6.4' };
const OWNER = '00000000-0000-4000-8000-000000000001', STRANGER = '00000000-0000-4000-8000-000000000002';
const DENIED = /permission denied|row-level security/;
let pg, before4, after4, checks;

// What a new Supabase project has before our migrations, open default grants included.
const PLATFORM = `
create role anon nologin noinherit; create role authenticated nologin noinherit; create role service_role nologin noinherit bypassrls;
grant usage on schema public to anon, authenticated, service_role;
alter default privileges in schema public grant all on tables to anon, authenticated, service_role;
alter default privileges in schema public grant all on functions to anon, authenticated, service_role;
alter default privileges in schema public grant all on sequences to anon, authenticated, service_role;
create schema auth; grant usage on schema auth to anon, authenticated, service_role;
create table auth.users (id uuid primary key default gen_random_uuid(), email text unique, raw_app_meta_data jsonb default '{}');
create table auth.sessions (user_id uuid, created_at timestamptz default now(), updated_at timestamptz, refreshed_at timestamp);
create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid $$;
create schema storage; grant usage on schema storage to anon, authenticated, service_role;
create table storage.buckets (id text primary key, name text unique, public boolean default false, file_size_limit bigint, allowed_mime_types text[]);
create table storage.objects (id uuid primary key default gen_random_uuid(), bucket_id text references storage.buckets, name text, unique (bucket_id, name));
create function storage.foldername(name text) returns text[] language plpgsql immutable as $$ declare p text[] := string_to_array(name, '/'); begin return p[1:array_length(p, 1) - 1]; end $$;
alter table storage.buckets enable row level security; alter table storage.objects enable row level security;
grant all on storage.buckets, storage.objects to anon, authenticated, service_role;
create schema extensions; create schema cron; create schema net; -- small copies of pg_cron and pg_net, which PGlite doesn't have
create table cron.jobs (name text, at text, command text); create table cron.job_run_details (end_time timestamptz);
create function cron.schedule(name text, at text, command text) returns bigint language sql as $$ insert into cron.jobs values (name, at, command); select 1::bigint $$;
create table net.calls (url text, body jsonb, headers jsonb, wait int);
create function net.http_post(url text, body jsonb default '{}', params jsonb default '{}', headers jsonb default '{}', timeout_milliseconds int default 2000) returns bigint language sql as $$ insert into net.calls values (url, body, headers, timeout_milliseconds); select 1::bigint $$;`;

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
  for (const f of ['0001_access_and_daily_caps', '0002_accounts_and_cloud_copy', '0003_morning_pick', '0005_wrong_codes']) await pg.exec((await readFile(new URL(`../supabase/migrations/${f}.sql`, import.meta.url), 'utf8')).replace(/^create extension .*$/gm, ''));
  await pg.query(`insert into auth.users (id, email) values ($1, 'owner@example.com'), ($2, 'stranger@example.com')`, [OWNER, STRANGER]);
  await as('service_role', '', 'insert into public.members (user_id) values ($1)', [OWNER]);
  // The kind `days` comes to a database that is in use. Twice, because running it again must change nothing.
  if (!PGlite) return; const days = await readFile(new URL('../supabase/migrations/0004_days.sql', import.meta.url), 'utf8'), rows = async () => (await pg.query('select * from public.records order by seq')).rows, put = kind => as('authenticated', OWNER, `insert into public.records (user_id, kind, id, data, deleted) values ($1, $2, 'old', '{"a":1}', false)`, [OWNER, kind]);
  for (const kind of ['items', 'wears', 'trips', 'settings']) await put(kind); await assert.rejects(put('days'), /records_kind_check/); before4 = await rows(); await pg.exec(days); await pg.exec(days); after4 = await rows();
  checks = (await pg.query(`select conname, convalidated from pg_constraint where conrelid = 'public.records'::regclass and contype = 'c' order by 1`)).rows; await pg.exec('delete from public.records');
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
test('Three picks a day at most, never two at once, and only the server function may ask', options, async () => {
  const claim = async (day, most) => (await as('service_role', '', 'select public.claim_pick($1, $2) as v', [day, most])).rows[0].v, later = () => pg.exec(`update public.daily_usage set at = at - interval '3 minutes' where kind = 'pick'`);
  assert.equal(await claim('2027-01-04', 2), 'yes'); assert.equal(await claim('2027-01-04', 2), 'busy'); await later(); assert.equal(await claim('2027-01-04', 2), 'yes'); await later();
  assert.equal(await claim('2027-01-04', 2), 'spent', 'the schedule has had its two'); assert.equal(await claim('2027-01-04', 3), 'yes', 'the last is for the phone'); assert.equal(await claim('2027-01-04', 3), 'spent'); assert.equal(await claim('2027-01-05', 3), 'yes', 'another day');
  assert.equal((await as('service_role', '', `select public.use_quota('text', 1) as v`)).rows[0].v, true, 'the other limits still work'); assert.equal((await as('service_role', '', `select public.use_quota('text', 1) as v`)).rows[0].v, false);
  for (const [role, sub] of [['authenticated', OWNER], ['authenticated', STRANGER], ['anon', '']]) { await denied(role, sub, `select public.claim_pick('2027-01-04', 9)`); await denied(role, sub, `select public.use_ticket(gen_random_uuid())`); await denied(role, sub, 'select private.ring()'); await denied(role, sub, 'select * from private.tickets'); }
});
test('A call that ends frees its claim at once, one that was cut off after 150 seconds, long before the next ring', options, async () => {
  const claim = async (day, most) => (await as('service_role', '', 'select public.claim_pick($1, $2) as v', [day, most])).rows[0].v, over = day => as('service_role', '', `update public.daily_usage set at = null where day = $1 and kind = 'pick'`, [day]), ago = (day, s) => pg.query(`update public.daily_usage set at = now() - $2 * interval '1 second' where day = $1 and kind = 'pick'`, [day, s]);
  assert.equal(await claim('2027-02-01', 2), 'yes'); await over('2027-02-01'); assert.equal(await claim('2027-02-01', 2), 'yes', 'the next ring'); await over('2027-02-01'); assert.equal(await claim('2027-02-01', 2), 'spent'); assert.equal(await claim('2027-02-01', 3), 'yes');
  assert.equal(await claim('2027-02-02', 2), 'yes'); await ago('2027-02-02', 140); assert.equal(await claim('2027-02-02', 2), 'busy'); await ago('2027-02-02', 155); assert.equal(await claim('2027-02-02', 2), 'yes', 'the function was stopped and never said it was over');
});
test('The alarm clock leaves a ticket that works once', options, async () => {
  const job = (await pg.query('select * from cron.jobs')).rows; assert.equal(job.length, 1); const rings = async () => { await pg.exec(job[0].command); const n = (await pg.query('select count(*)::int as n from net.calls')).rows[0].n; await pg.exec('delete from net.calls; delete from private.tickets'); return n; };
  assert.equal(await rings(), 0, 'no phone is signed in'); await pg.query('insert into auth.sessions (user_id) values ($1)', [STRANGER]); assert.equal(await rings(), 0, 'only a stranger is'); await pg.query(`insert into auth.sessions (user_id, created_at, updated_at, refreshed_at) values ($1, now() - interval '40 days', now() - interval '20 days', now() - interval '20 days')`, [OWNER]); assert.equal(await rings(), 0, 'nobody has opened Valet for weeks'); await pg.exec(`update auth.sessions set refreshed_at = now() at time zone 'utc'`); assert.equal(await rings(), 1);
  await pg.exec(job[0].command); const [call] = (await pg.query('select * from net.calls')).rows, use = async id => (await as('service_role', '', 'select public.use_ticket($1) as v', [id])).rows[0].v;
  assert.equal(call.body.action, 'tick'); assert.ok(call.wait >= 130000, 'long enough for the model'); assert.equal(await use(OWNER), false); assert.equal(await use(call.body.ticket), true); assert.equal(await use(call.body.ticket), false);
  await pg.exec(job[0].command); await pg.exec(`update private.tickets set at = at - interval '20 minutes'`); assert.equal(await use((await pg.query('select id from private.tickets')).rows[0].id), false, 'too old');
});
// The access code. The database is real, only the way to it is a stand-in, and `old` is a database without migration 0005.
const CODE = 'ABCD-EFGH-1234', sha = async s => Buffer.from(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(s))).toString('hex'), knock = code => new Request('https://x', { method: 'POST', headers: code == null ? {} : { 'x-valet-code': code } });
const gate = (old = false) => ({ asked: 0,
  rpc(name, args) { this.asked++; return old ? Promise.resolve({ data: null, error: { code: 'PGRST202', message: 'Could not find the function' } }) : as('service_role', '', `select public.${name}($1) as v`, Object.values(args)).then(r => ({ data: r.rows[0].v, error: null }), error => ({ data: null, error })); },
  from: () => ({ select: () => ({ eq: (_, hash) => ({ maybeSingle: async () => ({ data: (await as('service_role', '', 'select hash from public.access_codes where hash = $1', [hash])).rows[0] || null, error: null }) }) }) }) });
const turned = (p, status, code) => assert.rejects(p, e => e.name === 'Fail' && e.status === status && e.code === code);
const codes = async () => { await pg.exec('delete from private.wrong_codes; delete from public.access_codes'); await pg.query(`insert into public.access_codes (hash, label) values ($1, 'test')`, [await sha('ABCDEFGH1234')]); };
test('After ten wrong access codes in an hour every code waits, also the right one, and then it works again', options, async () => {
  await codes(); const db = gate(); for (let i = 0; i < 9; i++) await turned(checkCode(knock(`WRONG${i}`), db), 401, 'code'); await checkCode(knock(' abcd efgh-1234 '), db); await checkCode(knock(CODE), db, true); await turned(checkCode(knock('WRONG9'), db), 401, 'code');
  await assert.rejects(checkCode(knock(CODE), db, true), e => e.status === 429 && e.code === 'busy' && /Wait an hour/.test(e.message)); for (let i = 0; i < 5; i++) await turned(checkCode(knock('MORE'), db), 429, 'busy');
  assert.equal((await pg.query('select count(*)::int as n from private.wrong_codes')).rows[0].n, 10, 'tries during the wait don’t make it longer'); await pg.exec(`update private.wrong_codes set at = at - interval '61 minutes'`); await checkCode(knock(CODE), db);
  assert.equal((await pg.query('select count(*)::int as n from private.wrong_codes')).rows[0].n, 0, 'nothing is kept');
});
test('Many wrong codes at once don’t slip through, and no code is not a guess', options, async () => {
  await codes(); const db = gate(), r = await Promise.allSettled(Array.from({ length: 30 }, (_, i) => checkCode(knock(`GUESS${i}`), db))); assert.equal(r.filter(x => x.reason.code === 'code').length, 10); assert.equal(r.filter(x => x.reason.code === 'busy').length, 20);
  db.asked = 0; await turned(checkCode(knock(null), db), 401, 'account'); await turned(checkCode(knock('--'), db, true), 401, 'code'); assert.equal(db.asked, 0);
});
// A request whose body says how much of it was read, and who was asked before that.
function parcel(body, headers = {}, log = []) {
  const bytes = new TextEncoder().encode(typeof body === 'string' ? body : JSON.stringify(body)); let at = 0; log.read = 0; log.steps = [];
  const stream = new ReadableStream({ pull(c) { if (at >= bytes.length) return c.close(); if (!at) log.steps.push('body'); const part = bytes.slice(at, at += 65536); log.read += part.length; c.enqueue(part); }, cancel() { log.steps.push('cancel'); } }, { highWaterMark: 0 });
  return new Request('https://x', { method: 'POST', headers, body: stream, duplex: 'half' });
}
const door = (log, { member = OWNER, code = 'yes', down = false } = {}) => ({ auth: { getUser: async () => { log.steps.push('sign-in'); return down ? { data: null, error: { status: 500 } } : member ? { data: { user: { id: member } } } : { data: null, error: { status: 403 } }; } }, from: () => ({ select: () => ({ eq: () => ({ maybeSingle: async () => ({ data: { user_id: member } }) }) }) }), rpc: async () => { log.steps.push('code'); return { data: code, error: null }; } });
const IN = { authorization: 'Bearer a.b.c' }, WITH = { 'x-valet-code': CODE }, photo = n => ({ action: 'tag', image: 'A'.repeat(n) });
test('Being signed in never touches the access code, and is checked before the body is read', async () => {
  let log = [], got = await admit(parcel(photo(6_000_000), IN, log), door(log, { code: 'wait' })); assert.equal(got.user, OWNER); assert.equal(got.body.image.length, 6_000_000, 'the largest photo the function takes'); assert.deepEqual(log.steps, ['sign-in', 'body']);
  log = []; got = await admit(parcel(photo(900_000), WITH, log), door(log)); assert.equal(got.user, null); assert.equal(got.body.action, 'tag'); assert.deepEqual(log.steps, ['code', 'body']);
  for (const odd of ['', 'null', 'nonsense', '[']) { log = []; assert.deepEqual((await admit(parcel(odd, IN, log), door(log))).body, {}, odd); }
});
test('A stranger’s large body is never kept, and a phone whose sign-in ran out hears so after its photo is through', async () => {
  for (const [headers, options, status, code, asked] of [[{}, {}, 401, 'account', []], [IN, { member: null }, 401, 'account', ['sign-in']], [WITH, { code: 'no' }, 401, 'code', ['code']], [WITH, { code: 'wait' }, 429, 'busy', ['code']], [IN, { down: true }, 503, 'busy', ['sign-in']]]) {
    const log = [], blobs = globalThis.Blob; let kept = 0; globalThis.Blob = class extends blobs { constructor(p, o) { super(p, o); kept = Math.max(kept, this.size); } };
    try { await turned(admit(parcel(photo(1_000_000), headers, log), door(log, options)), status, code); } finally { globalThis.Blob = blobs; }
    assert.ok(log.read > 1_000_000, 'taken in'); assert.ok(kept <= 4000, `${kept} kept`); assert.deepEqual(log.steps, [...asked, 'body']);
  }
});
test('More than the largest photo is refused without reading on', async () => {
  let log = []; await turned(admit(parcel(photo(9_000_000), IN, log), door(log)), 413, 'image'); assert.ok(log.read < 6_300_000, `${log.read}`);
  log = []; await turned(admit(parcel(photo(9_000_000), { ...IN, 'content-length': '9000040' }, log), door(log)), 413, 'image'); assert.equal(log.read, 0, 'when it says so itself');
  log = []; await turned(admit(parcel(photo(9_000_000), {}, log), door(log)), 401, 'account'); assert.ok(log.read < 6_300_000);
});
test('A new account needs the code even when signed in, and the alarm clock needs neither', async () => {
  const make = { action: 'account', email: 'a@example.com', password: 'x'.repeat(72) }; let log = []; const got = await admit(parcel(make, WITH, log), door(log)); assert.equal(got.user, null); assert.equal(got.body.email, 'a@example.com'); assert.deepEqual(log.steps, ['code', 'body'], 'the code is asked once');
  for (const headers of [{}, IN]) { log = []; await turned(admit(parcel(make, headers, log), door(log)), 401, 'code'); } log = []; await turned(admit(parcel(make, { ...IN, ...WITH }, log), door(log, { code: 'no' })), 401, 'code');
  log = []; const ring = await admit(parcel({ action: 'tick', ticket: OWNER }, {}, log), door(log)); assert.deepEqual([ring.user, ring.body.ticket], [null, OWNER]); assert.deepEqual(log.steps, ['body']);
});
test('Without migration 0005 the access code works as before, any other trouble lets nobody in, and only the function may ask', options, async t => {
  await codes(); const said = t.mock.method(console, 'error', () => {}), old = gate(true); await checkCode(knock(CODE), old); await turned(checkCode(knock('WRONG'), old), 401, 'code'); assert.match(said.mock.calls[0].arguments[0], /check_code is missing/);
  await assert.rejects(checkCode(knock(CODE), { rpc: async () => ({ data: null, error: { code: '57014', message: 'timeout' } }) }), { code: '57014' });
  for (const [role, sub] of [['authenticated', OWNER], ['authenticated', STRANGER], ['anon', '']]) { await denied(role, sub, `select public.check_code('x')`); await denied(role, sub, 'select * from private.wrong_codes'); await denied(role, sub, 'delete from private.wrong_codes'); } await denied('service_role', '', 'select * from private.wrong_codes');
  await turned(checkCode(knock('WRONG'), gate()), 401, 'code'); await pg.exec(await readFile(new URL('../supabase/migrations/0005_wrong_codes.sql', import.meta.url), 'utf8')); assert.equal((await pg.query('select count(*)::int as n from private.wrong_codes')).rows[0].n, 1, 'running it twice loses nothing'); await denied('anon', '', `select public.check_code('x')`);
});
test('The server function reads the closet and saves the pick, and the owner gets it', options, async () => {
  await as('service_role', '', `insert into public.records (user_id, kind, id, data, deleted) values ($1, 'settings', 'pick', '{"value": 1}', false) on conflict (user_id, kind, id) do update set data = excluded.data`, [OWNER]);
  assert.equal((await as('authenticated', OWNER, `select data->>'value' as v from public.records where id = 'pick'`)).rows[0].v, '1'); await pg.exec(`delete from public.records where id = 'pick'`);
});
test('The database takes a day’s record after migration 0004, and what was there stays as it was', options, async () => {
  assert.equal(before4.length, 4); assert.deepEqual(after4, before4); assert.equal(checks.filter(c => c.conname === 'records_kind_check').length, 1); assert.ok(checks.every(c => c.convalidated)); assert.equal(checks.length, 4, 'the other checks are still there');
  const add = (who, kind, id = '2027-01-04.ab12cd34') => as('authenticated', who, `insert into public.records (user_id, kind, id, data, deleted) values ($1, $2, $3, '{"day":"2027-01-04"}', false)`, [OWNER, kind, id]);
  await add(OWNER, 'days'); assert.equal((await as('authenticated', OWNER, `select data->>'day' as d from public.records where kind = 'days'`)).rows[0].d, '2027-01-04'); await assert.rejects(add(OWNER, 'nights'), /check constraint/); await denied('authenticated', STRANGER, `insert into public.records (user_id, kind, id, data, deleted) values ($1, 'days', 'x', '{}', false)`, [OWNER]);
  assert.equal((await as('authenticated', STRANGER, `select * from public.records where kind = 'days'`)).rows.length, 0); await pg.exec(`delete from public.records where kind = 'days'`);
});
test('The weekly summary is counted apart from the picks, and never written over what the user changed meanwhile', options, async () => {
  const quota = async () => (await as('service_role', '', `select public.use_quota('habits', 1) as v`)).rows[0].v; assert.equal(await quota(), true); assert.equal(await quota(), false);
  assert.equal((await as('service_role', '', `select day from public.daily_usage where kind = 'habits' and day > (now() at time zone 'utc')::date - 7`)).rows.length, 1); assert.equal((await as('service_role', '', `select public.claim_pick('2027-03-01', 3) as v`)).rows[0].v, 'yes');
  const add = `insert into public.records (user_id, kind, id, data, deleted) values ($1, 'settings', 'habits', '{"value": {"text": "a"}}', false) returning seq`, save = (text, seq) => as('service_role', '', `update public.records set data = $2, deleted = false where user_id = $1 and kind = 'settings' and id = 'habits' and seq = $3 returning id`, [OWNER, JSON.stringify({ value: { text } }), seq]);
  const { seq } = (await as('service_role', '', add, [OWNER])).rows[0]; await assert.rejects(as('service_role', '', add, [OWNER]), /duplicate key/); await as('authenticated', OWNER, `update public.records set data = '{"value": {"text": "mine"}}' where id = 'habits'`); assert.equal((await save('b', seq)).rows.length, 0);
  const now = (await pg.query(`select seq, data from public.records where id = 'habits'`)).rows[0]; assert.equal(now.data.value.text, 'mine'); assert.equal((await save('b', now.seq)).rows.length, 1); await pg.exec(`delete from public.records where id = 'habits'`);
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
