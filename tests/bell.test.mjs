// The morning notification: what is said and when, the encryption and signature, and the phone's side. No push service is ever asked, a stand-in answers.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, mkdtempSync, readFileSync, rmSync, statSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { start } from './helpers.mjs';
import { makeCloud } from './cloud.mjs';
import { from64, readKey, seal, send, service, sound, to64 } from '../supabase/functions/valet/push.ts';
import { notify } from '../supabase/functions/valet/notify.ts';
import { ring } from '../supabase/functions/valet/habits.ts';
import { outfits } from '../js/engine.js';
import { planSlot } from '../js/pick.js';

globalThis.addEventListener ||= () => {}; globalThis.document ||= { addEventListener() {} }; // js/bell.js knows the phone by way of js/batch.js, which expects a page
const { HOURS, rang } = await import('../js/bell.js');
const S = crypto.subtle, P = { name: 'ECDH', namedCurve: 'P-256' }, words = s => new TextEncoder().encode(s), bytes = (...l) => Buffer.concat(l.map(b => Buffer.from(b)));
const jwk = (shown, d) => { const b = from64(shown); return { kty: 'EC', crv: 'P-256', x: to64(b.slice(1, 33)), y: to64(b.slice(33)), d }; };
const newKey = async () => { const k = await S.generateKey({ name: 'ECDSA', namedCurve: 'P-256' }, true, ['sign', 'verify']); return `${to64(await S.exportKey('raw', k.publicKey))}.${(await S.exportKey('jwk', k.privateKey)).d}`; };
async function phone(endpoint = 'https://web.push.apple.com/abc') { // a receiver, which can open what was sealed for it
  const pair = await S.generateKey(P, true, ['deriveBits']), mine = await S.exportKey('raw', pair.publicKey), auth = crypto.getRandomValues(new Uint8Array(16)), hk = async (salt, key, info, n) => S.deriveBits({ name: 'HKDF', hash: 'SHA-256', salt, info }, await S.importKey('raw', key, 'HKDF', false, ['deriveBits']), n * 8);
  return { endpoint, p256dh: to64(mine), auth: to64(auth), async read(body) {
    const b = Buffer.from(body), salt = b.subarray(0, 16), theirs = b.subarray(21, 86); assert.equal(b.readUInt32BE(16), 4096); assert.equal(b[20], 65); assert.ok(b.length < 4096);
    const shared = await S.deriveBits({ name: 'ECDH', public: await S.importKey('raw', theirs, P, false, []) }, pair.privateKey, 256), first = await hk(auth, shared, bytes(words('WebPush: info\0'), mine, theirs), 32);
    const text = Buffer.from(await S.decrypt({ name: 'AES-GCM', iv: await hk(salt, first, words('Content-Encoding: nonce\0'), 12) }, await S.importKey('raw', await hk(salt, first, words('Content-Encoding: aes128gcm\0'), 16), 'AES-GCM', false, ['decrypt']), b.subarray(86))); assert.equal(text.at(-1), 2); return text.subarray(0, -1).toString();
  } };
}

/* The envelope */
test('The example of RFC 8291 comes out letter by letter', async () => {
  const shown = 'BP4z9KsN6nGRTbVYI_c7VJSPQTBtkgcy27mlmlMoZIIgDll6e3vCYLocInmYWAmS6TlzAC8wEqKK6PBru3jl7A8', pair = { privateKey: await S.importKey('jwk', jwk(shown, 'yfWPiYE-n46HLnH0KqZOF1fJJU3MYrct3AELtAQ-oRw'), P, false, ['deriveBits']), publicKey: await S.importKey('raw', from64(shown), P, true, []) };
  const got = await seal('When I grow up, I want to be a watermelon', { endpoint: '', p256dh: 'BCVxsr7N_eNgVRqvHtD0zTZsEc6-VV-JvLexhqUzORcxaOzi6-AYWXvTBHm4bjyPjs7Vd8pZGH6SRpkNtoIAiw4', auth: 'BTBZMqHH6r4Tts7J_aSIgg' }, { pair, salt: from64('DGv6ra1nlYgDCS1FRnbzlw') });
  assert.equal(to64(got), 'DGv6ra1nlYgDCS1FRnbzlwAAEABBBP4z9KsN6nGRTbVYI_c7VJSPQTBtkgcy27mlmlMoZIIgDll6e3vCYLocInmYWAmS6TlzAC8wEqKK6PBru3jl7A_yl95bQpu6cVPTpK4Mqgkf1CXztLVBSt2Ks3oZwbuwXPXLWyouBWLVWGNWQexSgSxsj_Qulcy4a-fN');
});
test('A message can be read by its phone only, and is signed for its push service', async () => {
  const secret = await newKey(), key = await readKey(` ${secret}\n`), to = await phone(), calls = [], now = Date.parse('2027-01-04T14:07:00Z'), net = async (url, init) => { calls.push([String(url), init]); return new Response(null, { status: 201 }); };
  assert.equal(await send(to, 'Grüße, 38°', key, now, net), 201); const [url, { headers: h, body, method, redirect }] = calls[0]; assert.deepEqual([url, method, redirect], [to.endpoint, 'POST', 'manual']); assert.equal(await to.read(body), 'Grüße, 38°'); await assert.rejects((await phone()).read(body));
  assert.deepEqual([h['content-encoding'], h.ttl, h.urgency, h.topic], ['aes128gcm', '10800', 'high', 'morning']); const [, t, k] = /^vapid t=([\w.-]+), k=([\w-]+)$/.exec(h.authorization), [head, claims, sign] = t.split('.'); assert.equal(k, secret.split('.')[0]);
  assert.deepEqual(JSON.parse(Buffer.from(head, 'base64url')), { typ: 'JWT', alg: 'ES256' }); const c = JSON.parse(Buffer.from(claims, 'base64url')); assert.equal(c.aud, 'https://web.push.apple.com'); assert.ok(c.exp * 1000 > now && c.exp * 1000 < now + 864e5); assert.match(c.sub, /^https:/);
  assert.ok(await S.verify({ name: 'ECDSA', hash: 'SHA-256' }, await S.importKey('raw', from64(k), { name: 'ECDSA', namedCurve: 'P-256' }, false, ['verify']), from64(sign), words(`${head}.${claims}`))); assert.ok(!JSON.stringify(calls).includes(secret.split('.')[1]));
  await send(to, 'Grüße, 38°', key, now, net); assert.notDeepEqual(calls[1][1].body, body, 'a new key and salt each time');
});
test('Messages go to push services and nowhere else', async () => {
  for (const ok of ['https://web.push.apple.com/x', 'https://fcm.googleapis.com/fcm/send/x', 'https://updates.push.services.mozilla.com/wpush/v2/x', 'https://wns2-by3p.notify.windows.com/w/?token=x']) assert.ok(service(ok), ok);
  for (const no of ['http://web.push.apple.com/x', 'https://web.push.apple.com:8443/x', 'https://a@web.push.apple.com/x', 'https://web.push.apple.com.example.com/x', 'https://evilpush.apple.com/x', 'https://fcm.googleapis.com.evil.test/', 'https://x.fcm.googleapis.com/', 'https://127.0.0.1/', 'https://notify.windows.com/', 'file:///etc/passwd', '', null, {}]) assert.equal(service(no), null, String(no));
  let asked = 0; assert.equal(await send({ ...await phone(), endpoint: 'https://example.com/' }, 'x', await readKey(await newKey()), 0, async () => { asked++; }), 0); assert.equal(asked, 0); const p = await phone(); assert.ok(sound(p)); for (const bad of [null, {}, { ...p, auth: 'AA' }, { ...p, p256dh: 'AA' }, { ...p, endpoint: 'https://example.com/' }]) assert.ok(!sound(bad));
});
test('A busy service is asked once more, one that doesn’t answer isn’t, and a secret that isn’t a key is none', async t => {
  t.mock.method(console, 'error', () => {}); const key = await readKey(await newKey()), to = await phone(), run = async (...plan) => { let n = 0; const got = await send(to, 'x', key, 0, async () => { const s = plan[n++]; if (!s) throw new DOMException('', 'TimeoutError'); return new Response(null, { status: s }); }, 0); return [got, n]; };
  assert.deepEqual(await run(503, 201), [201, 2]); assert.deepEqual(await run(429, 429, 201), [429, 2]); assert.deepEqual(await run(0, 201), [0, 1]); for (const s of [201, 400, 403, 404, 410]) assert.deepEqual(await run(s, 201), [s, 1]);
  for (const bad of ['', 'x', 'a.b', '.', (await newKey()).split('.')[0], `${(await newKey()).split('.')[0]}.AA`]) assert.equal(await readKey(bad), null, bad);
});
test('The script writes the secret outside the repo only, never over another one, and shows only the public half', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'valet-')), script = fileURLToPath(new URL('../supabase/push-key.mjs', import.meta.url)), run = to => spawnSync(process.execPath, [script, ...(to ? [to] : [])], { encoding: 'utf8' }), to = join(dir, 'key.env'), inside = fileURLToPath(new URL('../key.env', import.meta.url));
  const r = run(to), text = readFileSync(to, 'utf8'), [, shown, d] = /^VALET_PUSH_KEY=([\w-]{87})\.([\w-]{43})\n$/.exec(text); assert.equal(r.status, 0); assert.ok(r.stdout.includes(shown)); assert.ok(!(r.stdout + r.stderr).includes(d)); assert.equal(statSync(to).mode & 0o77, 0); assert.ok(await readKey(text.split('=')[1]));
  assert.equal(run(to).status, 1); assert.equal(readFileSync(to, 'utf8'), text); assert.equal(run(inside).status, 1); assert.ok(!existsSync(inside)); assert.equal(run().status, 1); rmSync(dir, { recursive: true });
});

/* What is said, and when. January 4, 2027 is a Monday, and 14:07 UTC is 7:07 in Denver. */
const DAY = '2027-01-04', DENVER = { name: 'Denver', lat: 39.74, lon: -104.98, zone: 'America/Denver' }, LISBON = { name: 'Lisbon', lat: 38.72, lon: -9.14, zone: 'Europe/Lisbon' }, HERE = 'home 39.74,-104.98';
const CLOSET = Object.fromEntries([['shirt', 'White Oxford Shirt', 'top', 'shirt', '#f4f4f1', 2, 4], ['knit', 'Navy Merino Sweater', 'top', 'knit', '#22304f', 3, 3], ['tee', 'Black Tee', 'top', 'tee', '#232326', 1, 2], ['jeans', 'Indigo Jeans', 'bottom', 'jeans', '#2c3e63', 3, 2], ['trousers', 'Charcoal Trousers', 'bottom', 'trousers', '#3b3d42', 3, 4], ['shorts', 'Khaki Shorts', 'bottom', 'shorts', '#cfc3a9', 1, 2], ['coat', 'Camel Coat', 'layer', 'coat', '#b98d5a', 5, 4], ['jacket', 'Olive Jacket', 'layer', 'jacket', '#64683f', 3, 2], ['loafers', 'Brown Loafers', 'shoes', 'loafers', '#6d4128', 2, 4], ['sneakers', 'White Sneakers', 'shoes', 'sneakers', '#f0f0ee', 2, 2]].map(([id, name, category, kind, color, warmth, formality], n) => [id, { name, brand: '', category, kind, color, warmth, formality, typed: false, added: `2026-12-${10 + n}` }]));
const pick = (work = [['coat', 'shirt', 'trousers', 'loafers']], more = {}) => ({ value: { day: DAY, at: 1, key: HERE, style: '', temp: 38, rain: 0, picks: { work: work.map(ids => ({ ids, why: 'x' })), casual: [{ ids: ['jacket', 'knit', 'jeans', 'sneakers'], why: 'x' }], evening: [] }, ...more } });
async function town({ record = pick(), hour = 7, now = '2027-01-04T14:07:00Z', settings = {}, wears = {}, trips = {}, days = [], items = CLOSET, sky = { temp: 38, rain: 0, before: 40 }, bells, status = () => 201 } = {}) {
  const to = await phone(), t = { now, sent: [], removed: [], record, had: new Set(), sky, asks: 0, answer: null, to }, rows = (kind, l) => Object.entries(l).map(([id, data]) => ({ kind, id, data }));
  t.bells = bells ?? [{ id: 'bell-aaaa1111', seq: 5, data: { value: { endpoint: to.endpoint, p256dh: to.p256dh, auth: to.auth, hour, at: 1 } } }];
  t.deps = () => ({
    now: new Date(t.now), rows: async () => [...rows('items', items), ...rows('settings', { home: { value: DENVER }, blind: { value: false }, ...Object.fromEntries(Object.entries(settings).map(([k, v]) => [k, k === 'main' ? v : { value: v }])), ...(t.record && { pick: t.record }) }), ...rows('wears', wears), ...rows('trips', trips)],
    weather: async () => { if (!t.sky) throw new Error('down'); return t.sky; }, picture: async () => null, claim: async () => 'yes', done: async () => {}, ask: async () => { t.asks++; if (!t.answer) throw Object.assign(new Error('x'), { name: 'Fail', code: 'gemini' }); return t.answer; }, save: async r => { t.record = r; },
    known: async () => ({ record: null, seq: null, off: false, days: [] }), days: async () => [...days.map(([id, data]) => ({ kind: 'days', id, data })), ...rows('wears', wears)], weekly: async () => false, keep: async () => true,
    bells: async () => t.bells.filter(b => !t.removed.includes(b.id)), once: async (day, id) => !t.had.has(day + id) && !!t.had.add(day + id), tell: async (to, m) => { t.sent.push({ to: to.endpoint, ...JSON.parse(m) }); return status(); }, gone: async id => { t.removed.push(id); },
  });
  t.go = () => notify(t.deps()); t.ring = () => ring(t.deps()); t.said = () => t.sent.at(-1)?.notification; return t;
}
const body = async options => { const t = await town(options); await t.go(); return t.said()?.body; };
test('At the chosen hour it tells the weather and the outfit, once', async () => {
  const t = await town(); assert.deepEqual(await t.go(), { told: 1, gone: 0, failed: [] }); assert.deepEqual(t.sent[0], { to: t.to.endpoint, web_push: 8030, notification: { title: 'A chilly day, 38°', body: 'Work: White Oxford Shirt, Charcoal Trousers, Camel Coat and Brown Loafers.', navigate: `https://bitsipper.github.io/valet/?day=${DAY}&plan=work`, lang: 'en', dir: 'ltr', tag: 'morning' } });
  await t.go(); await Promise.all([t.go(), t.go()]); assert.equal(t.sent.length, 1, 'a ring that is repeated says nothing more'); assert.equal(rang(new URL(t.said().navigate).search, DAY), 'work'); assert.equal(rang(new URL(t.said().navigate).search, '2027-01-05'), '', 'an old one only opens Today'); assert.equal(rang('?day=2027-01-04&plan=constructor', DAY), '');
  t.now = '2027-01-05T14:07:00Z'; await t.go(); assert.equal(t.sent.length, 2); assert.equal(t.said().body, 'Open Valet to see what to wear.', 'yesterday’s pick is not today’s');
  for (const [now, hour, n] of [['2027-01-04T13:07:00Z', 7, 0], ['2027-01-04T15:07:00Z', 7, 0], ['2027-01-04T12:07:00Z', 5, 1], ['2027-01-04T17:07:00Z', 10, 1], ['2027-07-05T13:07:00Z', 7, 1], ['2027-01-04T14:07:00Z', '7', 0]]) { const o = await town({ now, hour }); await o.go(); assert.equal(o.sent.length, n, `${now} ${hour}`); } assert.deepEqual(HOURS, [5, 6, 7, 8, 9, 10]);
});
test('The occasion is the day’s: work in the week, casual on the weekend, and the plan of a day on a trip, on that city’s clock', async () => {
  assert.equal(await body({ now: '2027-01-09T14:07:00Z', record: pick(undefined, { day: '2027-01-09' }) }), 'Casual: Navy Merino Sweater, Indigo Jeans, Olive Jacket and White Sneakers.');
  const trip = { place: 'Lisbon', city: LISBON, start: '2027-01-03', days: 3, plans: [{ plan: 'work' }, { plan: 'casual' }, { plan: 'work' }], type: 'business', temp: 55, looks: [], ids: ['knit', 'jeans', 'jacket', 'sneakers'], packed: { knit: true, jeans: true, jacket: true, sneakers: true }, in: '2027-01-02T20:00:00Z', weather: { at: 1, days: {} } }, record = pick(undefined, { key: 'trip t' });
  const t = await town({ trips: { t: trip }, record }); await t.go(); assert.equal(t.sent.length, 0, 'it is afternoon in Lisbon'); t.now = '2027-01-04T07:07:00Z'; await t.go(); assert.equal(t.said().body, 'Casual: Navy Merino Sweater, Indigo Jeans, Olive Jacket and White Sneakers.'); assert.match(t.said().navigate, /plan=casual$/);
  assert.equal(await body({ trips: { t: { ...trip, looks: [{ date: DAY, plan: 'casual', ids: ['knit', 'jeans'], mine: true }] } }, record, now: '2027-01-04T07:07:00Z' }), 'You packed: Navy Merino Sweater and Indigo Jeans.'); assert.equal(await body({ trips: { t: { ...trip, in: null } } }), 'Open Valet and say what’s in your suitcase.');
  const none = await town({ settings: { home: null } }); assert.equal(await none.go(), null); assert.equal(none.sent.length, 0, 'nobody knows when it is morning');
});
test('What they chose the evening before goes first, as long as it can still be worn', async () => {
  const planned = { day: DAY, plan: 'casual', ids: ['knit', 'jeans', 'coat'], temp: 40, at: 1 }, t = await town({ settings: { [planSlot(DAY)]: planned } }); await t.go(); assert.equal(t.said().body, 'You chose: Navy Merino Sweater, Indigo Jeans and Camel Coat.'); assert.match(t.said().navigate, /plan=casual$/);
  assert.match(await body({ settings: { planned } }), /^You chose/, 'also from the single record there was at first'); const other = planSlot('2027-01-05'); assert.notEqual(other, planSlot(DAY)); assert.match(await body({ settings: { [other]: { ...planned, day: '2027-01-05' }, [planSlot(DAY)]: planned } }), /^You chose/, 'what is chosen for the day after doesn’t take its place'); assert.match(await body({ settings: { [other]: { ...planned, day: '2027-01-05' } } }), /^Work: White/);
  assert.match(await body({ settings: { planned, gemini: false }, record: null }), /^You chose/, 'also without Gemini'); assert.match(await body({ settings: { planned: { ...planned, day: '2027-01-03' } } }), /^Work: White/); assert.match(await body({ settings: { planned }, items: { ...CLOSET, knit: { ...CLOSET.knit, laundry: true } } }), /^Open Valet/);
  assert.doesNotMatch(await body({ settings: { planned: { ...planned, ids: ['tee', 'shorts'], temp: 85 } } }), /Tee/, 'the weather turned'); assert.doesNotMatch(await body({ settings: { planned, main: { layer: 'off' } } }), /You chose/);
});
test('A pick that can’t be worn gives way to the next, and without one it still says good morning', async () => {
  const two = pick([['coat', 'shirt', 'trousers', 'loafers'], ['coat', 'knit', 'trousers', 'loafers']]), washed = { ...CLOSET, shirt: { ...CLOSET.shirt, laundry: true } }; assert.match(await body({ record: two, items: washed }), /^Work: Navy Merino Sweater/); assert.doesNotMatch(await body({ settings: { main: { shoes: 'off' } } }), /Loafers/);
  const yesterday = { '2027-01-03': { ids: ['shirt', 'jeans'], at: '2027-01-03T15:00:00Z', plan: 'work' } }; assert.match(await body({ record: two, wears: yesterday, settings: { laundry: { since: '2026-12-01' } } }), /^Work: Navy Merino Sweater/, 'the shirt went to the wash by itself'); assert.match(await body({ record: two, wears: yesterday, settings: { laundry: { since: '2026-12-01', off: true } } }), /^Work: White Oxford/);
  for (const o of [{ record: null }, { items: washed }, { record: pick(undefined, { key: 'home 1,1' }) }, { settings: { gemini: false } }, { items: {} }]) { const t = await town(o); await t.go(); assert.deepEqual([t.said().title, t.said().body], ['A chilly day, 38°', 'Open Valet to see what to wear.']); }
  const dark = await town({ sky: null }); await dark.go(); assert.equal(dark.said().title, 'Good morning'); assert.match(dark.said().body, /^Work: /, 'the pick knows the weather it was made for');
  const worn = await town({ wears: { [DAY]: { ids: ['knit', 'jeans'], plan: 'work' } } }); assert.deepEqual(await worn.go(), { skipped: 'dressed' }); assert.equal(worn.sent.length, 0);
});
const READY = 'What to wear today is ready. Tap to see it.';
test('A deliberate stretch is never what the morning begins with', async () => {
  const stretch = (list, n) => { const p = pick(list); p.value.picks.work[n].stretch = true; return p; }, plain = ['jacket', 'knit', 'trousers', 'loafers'], bold = ['coat', 'shirt', 'trousers', 'loafers'];
  assert.match(await body({ record: stretch([bold, plain], 0) }), /^Work: Navy Merino Sweater/); assert.match(await body({ record: stretch([plain, bold], 1), items: { ...CLOSET, knit: { ...CLOSET.knit, laundry: true } } }), /^Open Valet/, 'only the stretch is left, and Today then begins with the rules');
});
test('After 20 mornings that counted the outfit is named again, also when the coat or the shoes were changed', async () => {
  const day = n => `2026-12-${String(n).padStart(2, '0')}`, at = n => Date.parse(`${day(n)}T14:00:00Z`), look = ['coat', 'shirt', 'trousers', 'loafers'], worn = ['jacket', 'shirt', 'trousers', 'loafers'];
  const days = Array.from({ length: 20 }, (_, i) => [`${day(i + 1)}.aaaa1111`, { day: day(i + 1), test: { left: { by: 'agent', ids: look }, right: { by: 'rules', ids: ['coat', 'knit', 'jeans', 'sneakers'] }, chosen: 'left', at: at(i + 1), plan: 'work' } }]), wears = Object.fromEntries(days.map(([, d]) => [d.day, { ids: worn, plan: 'work', at: new Date(at(1)).toISOString() }]));
  assert.match(await body({ settings: { blind: undefined }, days, wears }), /^Work: /); assert.equal(await body({ settings: { blind: undefined }, days: days.slice(1), wears }), READY);
});
test('While two outfits are compared, nothing gives away whose is whose', async () => {
  const other = pick([['jacket', 'knit', 'trousers', 'sneakers'], ['coat', 'shirt', 'trousers', 'loafers']]); for (const settings of [{ blind: undefined }, { blind: true }]) { const t = await town({ settings, record: other }); await t.go(); assert.equal(t.said().body, READY); assert.doesNotMatch(JSON.stringify(t.sent), /Shirt|Gemini|rules|pick/i); }
  const best = outfits(Object.entries(CLOSET).map(([id, i]) => ({ id, ...i })), { temp: 38, plan: 'work', today: DAY, lastWorn: {} })[0].map(i => i.id); assert.equal(await body({ settings: { blind: undefined }, record: pick([best]) }), READY, 'the same words when both chose the same, or their number would tell');
  const answered = [[`${DAY}.aaaa1111`, { test: { left: { by: 'agent', ids: ['shirt', 'trousers'] }, right: { by: 'rules', ids: ['knit', 'trousers'] }, chosen: 'right', at: 5, plan: 'work' } }]]; assert.equal(await body({ settings: { blind: undefined }, days: answered }), undefined, 'they were here already'); assert.match(await body({ settings: { blind: 'seen' } }), /^Work: White/, 'the test is over'); assert.match(await body({ settings: { blind: undefined, planned: { day: DAY, plan: 'work', ids: ['knit', 'jeans', 'coat'], temp: 38 } } }), /^You chose/, 'no comparison on such a morning');
  const t = await town({ settings: { blind: undefined }, record: other }), d = t.deps(); d.days = async () => { throw new Error('down'); }; const err = console.error; console.error = () => {}; await notify(d); console.error = err; assert.equal(t.said().body, READY, 'when in doubt, nothing is named');
});
test('Dead addresses are removed, one bad phone doesn’t stop the others, and an address is told once', async t => {
  t.mock.method(console, 'error', () => {}); for (const s of [404, 410]) { const o = await town({ status: () => s }); assert.deepEqual(await o.go(), { told: 0, gone: 1, failed: [] }); assert.deepEqual(o.removed, ['bell-aaaa1111']); } const busy = await town({ status: () => 503 }); assert.deepEqual(await busy.go(), { told: 0, gone: 0, failed: [503] }); assert.deepEqual(busy.removed, []); await busy.go(); assert.equal(busy.sent.length, 1);
  const [a, b] = [await phone('https://web.push.apple.com/a'), await phone('https://fcm.googleapis.com/b')], bell = (id, p, more) => ({ id: `bell-${id}`, seq: 1, data: { value: { endpoint: p.endpoint, p256dh: p.p256dh, auth: p.auth, hour: 7, at: 1, ...more } } }); let n = 0;
  const all = await town({ bells: [bell('1', a, { hour: 9 }), bell('2', a, { at: 9 }), bell('3', b), bell('4', a, { endpoint: 'https://example.com/' }), { id: 'bell-5', seq: 1, data: null }], status: () => { if (!n++) throw new Error('no'); return 201; } }); assert.deepEqual(await all.go(), { told: 1, gone: 0, failed: [0] }); assert.deepEqual(all.sent.map(s => s.to), [a.endpoint, b.endpoint]);
});
test('In one ring the pick is made first and then told, a failed pick doesn’t hold back the morning, and without a key all is as before', async t => {
  t.mock.method(console, 'error', () => {}); t.mock.method(console, 'log', () => {}); const o = await town({ record: null }); o.answer = { work: [{ pieces: [3, 7, 1], why: 'x' }] }; assert.equal((await o.ring()).made, DAY); assert.equal(o.asks, 1); assert.match(o.said().body, /^Work: White Oxford Shirt/);
  const f = await town({ record: null }); await assert.rejects(f.ring(), { code: 'gemini' }); assert.equal(f.said().body, 'Open Valet to see what to wear.'); const none = await town({ bells: [] }); assert.deepEqual(await none.ring(), { skipped: 'made', habits: { skipped: 'nothing new' } }); assert.equal(none.sent.length, 0);
  const down = await town(), d = down.deps(); d.once = async () => { throw new Error('down'); }; assert.equal((await ring(d)).skipped, 'made'); assert.equal(down.sent.length, 0); const old = await town(), before = old.deps(); delete before.bells; assert.equal((await ring(before)).skipped, 'made');
});

/* On the phone */
let app; before(async () => { app = await start(); }); after(() => app.stop());
const SHOWN = 'B'.padEnd(87, 'A'), EMAIL = 'sam@example.com', PASS = 'long enough 1';
// Chromium without a push service: the page gets a small copy of one. `no` is what happens at the question.
const pushes = ({ gone, key = SHOWN } = {}) => { let sub = null, n = 0; window.asks = []; const reg = { active: {}, pushManager: { async getSubscription() { return sub; }, subscribe(o) { window.asks.push(performance.now()); const ask = window.no; if (ask) { window.permit = ask; return Promise.reject(new DOMException('', 'NotAllowedError')); } window.permit = 'granted'; const e = `https://web.push.apple.com/${++n}`; sub = { endpoint: e, options: { applicationServerKey: o.applicationServerKey.buffer }, toJSON: () => ({ endpoint: e, keys: { p256dh: 'p', auth: 'a' } }), async unsubscribe() { sub = null; window.left = (window.left || 0) + 1; } }; return Promise.resolve(sub); } } }; window.permit = 'default';
  Object.defineProperty(navigator, 'serviceWorker', { configurable: true, value: { getRegistration: async () => reg, addEventListener() {}, register: async () => reg } }); window.PushManager = gone ? undefined : class {}; if (gone) delete window.PushManager; window.Notification = class { static get permission() { return window.permit; } }; };
async function pocket(options = {}, cloud = makeCloud()) {
  if (!cloud.owner) cloud.addOwner(EMAIL, PASS); if (options.key !== undefined) cloud.actions.bell = async () => ({ key: options.key }); const context = await app.browser.newContext({ viewport: { width: 461, height: 678 }, ...options.browser }); await context.addInitScript(pushes, options); await cloud.attach(context); const page = await context.newPage(); await page.goto(app.url); await page.waitForSelector('body[data-ready]');
  const run = (fn, arg) => page.evaluate(`(async arg => { const B = await import('./js/bell.js'), { openStore } = await import('./js/store.js'), store = window.kept ||= await openStore(() => {}); return (${fn})(B, store, arg); })(${JSON.stringify(arg ?? null)})`), bells = () => run((B, s) => s.all('settings').filter(([k]) => k.startsWith('bell-')));
  await page.evaluate(async ([e, p]) => { await (await import('./js/account.js')).signIn(e, p); }, [EMAIL, PASS]); return { page, context, cloud, run, bells };
}
test('It is turned on with one tap, has an hour, and leaves nothing behind when it is turned off', async () => {
  const { context, run, bells, page } = await pocket({ key: SHOWN }); assert.deepEqual(await run((B, s) => B.look(s)), { state: 'off', hour: 7 }); assert.deepEqual(await page.evaluate(() => window.asks.length), 0, 'looking asks nothing');
  assert.equal(await run((B, s) => { const p = B.turnOn(s, 6); if (window.asks.length !== 1) throw new Error('it waited before asking, and iOS would refuse'); return p; }), 'on'); const [[id, { value }]] = await bells(); assert.match(id, /^bell-[0-9a-f]{8}$/); assert.deepEqual({ ...value, at: 0 }, { endpoint: 'https://web.push.apple.com/1', p256dh: 'p', auth: 'a', hour: 6, at: 0 }); assert.deepEqual(await run((B, s) => B.look(s)), { state: 'on', hour: 6 });
  await run((B, s) => B.setHour(s, 9)); assert.equal((await bells())[0][1].value.hour, 9); assert.equal(await run((B, s) => B.hourNow(s)), 9); await run((B, s) => B.turnOff(s)); assert.deepEqual(await bells(), []); assert.equal(await page.evaluate(() => window.left), 1); await run((B, s) => B.tend(s)); assert.deepEqual(await bells(), [], 'and it stays off'); await context.close();
});
test('It says why it can’t: no key, an older server, a refusal, a browser tab on an iPhone, no connection', async () => {
  for (const [options, state] of [[{ key: '' }, 'absent'], [{ key: 'x' }, 'absent'], [{}, 'absent'], [{ key: SHOWN, gone: true }, 'never'], [{ key: SHOWN, gone: true, browser: { userAgent: 'Mozilla/5.0 (iPhone; CPU iPhone OS 27_1 like Mac OS X)' } }, 'install']]) { const { context, run } = await pocket(options); assert.equal((await run((B, s) => B.look(s))).state, state, JSON.stringify(options)); if (state === 'absent') assert.equal(await run((B, s) => B.turnOn(s, 7)), 'offline'); await context.close(); }
  const { context, run, bells, page, cloud } = await pocket({ key: SHOWN }); await run((B, s) => B.look(s)); await page.evaluate(() => { window.no = 'default'; }); assert.equal(await run((B, s) => B.turnOn(s, 7)), 'off', 'the question was closed'); await page.evaluate(() => { window.no = 'denied'; }); assert.equal(await run((B, s) => B.turnOn(s, 7)), 'blocked'); assert.equal((await run((B, s) => B.look(s))).state, 'blocked'); assert.deepEqual(await bells(), []);
  await page.evaluate(() => { window.no = ''; window.permit = 'default'; }); cloud.fail('offline'); assert.equal((await run((B, s) => B.look(s))).state, 'offline'); await context.close();
});
test('An address that died, or a new key on the server, mends itself without asking', async () => {
  const cloud = makeCloud(), { context, run, bells, page } = await pocket({ key: SHOWN }, cloud); await run((B, s) => B.look(s)); await run((B, s) => B.turnOn(s, 8)); await run((B, s) => B.tend(s)); assert.equal((await bells())[0][1].value.endpoint, 'https://web.push.apple.com/1', 'nothing to mend');
  await run(async (B, s) => { await s.remove('settings', s.all('settings').find(([k]) => k.startsWith('bell-'))[0]); await B.tend(s); }); let [[, { value }]] = await bells(); assert.deepEqual([value.endpoint, value.hour], ['https://web.push.apple.com/2', 8]); cloud.actions.bell = async () => ({ key: `B${'B'.repeat(85)}A` }); await run((B, s) => B.tend(s)); [[, { value }]] = await bells(); assert.equal(value.endpoint, 'https://web.push.apple.com/3');
  await page.evaluate(() => { window.permit = 'denied'; }); await run((B, s) => B.tend(s)); assert.deepEqual(await bells(), [], 'the user said no in the phone’s settings'); await context.close();
});
test('The service worker shows every message, also one it can’t read, and a tap leads only to Valet', async () => {
  const code = readFileSync(new URL('../sw.js', import.meta.url), 'utf8'), on = {}, shown = [], went = []; let windows = [];
  const self = { addEventListener: (k, fn) => { on[k] = fn; }, registration: { showNotification: async (title, o) => { shown.push([title, o]); } }, clients: { matchAll: async () => windows, openWindow: async u => { went.push(u); } } }; new Function('self', 'caches', 'location', code)(self, {}, new URL('https://x.test/')); const fire = async (k, e) => { let p; on[k]({ ...e, waitUntil: x => { p = x; } }); await p; };
  const t = await town(); await t.go(); const { to, ...m } = t.sent[0]; await fire('push', { data: { json: () => m } }); assert.equal(shown[0][0], 'A chilly day, 38°'); assert.equal(shown[0][1].body, m.notification.body); assert.equal(shown[0][1].tag, 'morning'); for (const data of [null, { json() { throw new Error('x'); } }, { json: () => null }, { json: () => ({}) }]) { await fire('push', { data }); assert.deepEqual([shown.at(-1)[0], shown.at(-1)[1].body], ['Good morning', 'Open Valet to see what to wear.']); }
  const tap = data => fire('notificationclick', { notification: { data, close() {} } }); await tap(m.notification.navigate); await tap('https://evil.test/x?day=1'); await tap(''); assert.deepEqual(went, [`./?day=${DAY}&plan=work`, './?day=1', './']); const said = []; windows = [{ postMessage: d => said.push(d), focus: async () => { throw new Error('no'); } }]; await tap(m.notification.navigate); assert.deepEqual(said, [{ rang: `?day=${DAY}&plan=work` }]); assert.equal(went.length, 3);
});
