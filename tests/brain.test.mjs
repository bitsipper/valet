// The phone's side of the server calls: links, and answers that can't be trusted.
import { test, before, beforeEach } from 'node:test';
import assert from 'node:assert/strict';

let brain, answer, sent;
before(async () => {
  globalThis.localStorage = { getItem: () => 'test-only', setItem() {}, removeItem() {} };
  globalThis.fetch = async (_, init) => { sent = JSON.parse(init.body); return answer(); };
  brain = await import('../js/brain.js');
});
beforeEach(() => { sent = null; });
const says = v => { answer = () => Response.json(v); };
const HOSTILE = [null, 7, 'text', [], {}, { products: 'x' }, { products: [null, 7, 'x', []] }, { kind: 'list', products: [{ name: {}, images: {} }] }];

test('isLink finds a link and leaves names and style numbers alone', () => {
  const { isLink } = brain;
  for (const [text, want] of [
    ['https://store.com/x', 'https://store.com/x'], ['  http://store.com/x?a=1&b=2#c ', 'https://store.com/x?a=1&b=2#c'], ['www.store.com/x', 'https://www.store.com/x'], ['store.com/x', 'https://store.com/x'], ['WWW.Store.co.uk', 'https://www.store.co.uk/'],
    ['Look at this https://store.com/x', 'https://store.com/x'], ['Look (https://store.com/x), nice!', 'https://store.com/x'], ['Harbor Shirt\nhttps://store.com/a_(b).', 'https://store.com/a_(b)'], ['see:https://store.com/x', 'https://store.com/x'], ['Found on www.store.com/x today', 'https://www.store.com/x'],
  ]) assert.equal(isLink(text), want, text);
  for (const text of ['455957', 'Levi\'s 511', 'J.Crew 484', 'J.Crew', 'A.P.C. Petit New Standard', 'DZ5485-612', '501/505', 'S/M', 'store.com', 'me@store.com', '', '   ', null, undefined, 7, 'javascript:alert(1)', 'data:text/html,x', 'ftp://store.com/x', 'https://', 'http://localhost:8123/', 'https://127.0.0.1/x', 'https://[::1]/', 'https://me:pw@store.com/', 'https://store.com:8443/x']) assert.equal(isLink(text), null, String(text));
});
test('lookUp keeps checked details and safe picture links only', async () => {
  says({ name: '<img src=x onerror=alert(1)>', brand: 'Fernhill', category: 'top', kind: 'shirt', color: '#1F2A44', warmth: 99, url: 'javascript:alert(1)', images: ['javascript:alert(1)', 'http://a.store.com/1.jpg', 'https://a.store.com/1.jpg', 'data:image/png;base64,x', 7, null, { a: 1 }, 'https://u:p@a.store.com/', 'https://10.0.0.1/a.jpg', ...Array.from({ length: 9 }, (_, i) => `https://a.store.com/n${i}.jpg`)] });
  const got = await brain.lookUp('Fernhill FH20418');
  assert.deepEqual(sent, { action: 'lookup', query: 'Fernhill FH20418' });
  assert.equal(got.name, '<img src=x onerror=alert(1)>', 'stays plain text for esc()'); assert.equal(got.warmth, 5); assert.equal(got.url, ''); assert.equal(got.images.length, 6); assert.deepEqual(got.images.slice(0, 2), ['https://a.store.com/1.jpg', 'https://a.store.com/n0.jpg']);
  for (const bad of HOSTILE) { says(bad); const r = await brain.lookUp('x'); assert.equal(r.name, ''); assert.deepEqual(r.images, []); }
});
test('readPage: one product has details, a list has none, and nonsense is empty', async () => {
  const p = { name: 'Harbor\n Shirt', brand: 7, url: 'http://store.com/p/1', images: ['https://a.store.com/1.jpg'], details: { name: 'Navy Shirt', brand: 'Fernhill', category: 'hat', kind: 'x', color: 'red;}' }, extra: 1 };
  says({ kind: 'product', products: [p, p] }); const one = await brain.readPage('https://store.com/p/1'); assert.deepEqual(sent, { action: 'page', url: 'https://store.com/p/1' });
  assert.deepEqual(one, { kind: 'product', products: [{ name: 'Harbor Shirt', brand: 'Fernhill', url: 'https://store.com/p/1', images: ['https://a.store.com/1.jpg'], details: { name: 'Navy Shirt', brand: 'Fernhill', category: null, kind: null, color: null, pattern: '', warmth: 2, formality: 3 } }] });
  says({ kind: 'list', products: [p, p, { ...p, name: '' }, { ...p, name: 'No Picture', images: [] }, ...Array.from({ length: 80 }, (_, i) => ({ ...p, name: `Tee ${i}`, url: `https://store.com/${i}` }))] });
  const list = await brain.readPage('https://store.com/all'); assert.equal(list.kind, 'list'); assert.ok(list.products.length <= 60); assert.ok(list.products.every(x => x.details === null && x.name)); assert.equal(list.products.filter(x => x.name === 'Harbor Shirt').length, 1);
  for (const bad of HOSTILE) { says(bad); await assert.rejects(brain.readPage('https://store.com/'), { code: 'empty' }, JSON.stringify(bad)); }
});
test('Server errors keep their code and message', async () => {
  answer = () => Response.json({ code: 'blocked', message: 'That store says no.' }, { status: 422 }); await assert.rejects(brain.readPage('https://store.com/'), { code: 'blocked', message: 'That store says no.' });
});
test('productPhoto returns pictures only', async () => {
  answer = () => new Response(new Uint8Array(9), { headers: { 'content-type': 'image/webp' } }); assert.equal((await brain.productPhoto('https://a.store.com/1')).size, 9);
  for (const [body, type] of [['<svg/>', 'image/svg+xml'], ['<html>', 'text/html'], ['', 'image/png']]) { answer = () => new Response(body, { headers: { 'content-type': type } }); await assert.rejects(brain.productPhoto('https://a.store.com/1'), { code: 'image' }); }
});
test('morningPick and draftStyle: only what can be used, whatever comes back', async () => {
  const good = { day: '2027-01-04', at: 5, key: 'home 1,2', style: 'Dark', temp: 38.4, rain: 10, picks: { work: [{ ids: ['a', 'b', 7], why: ' Navy\n over white. ', styled: true }, { ids: ['a'] }, null, { ids: 'x' }], casual: 'x' } };
  says(good); assert.deepEqual(await brain.morningPick('2027-01-04', { temp: 38 }), { day: '2027-01-04', at: 5, key: 'home 1,2', style: 'Dark', temp: 38, rain: 10, picks: { work: [{ ids: ['a', 'b'], why: 'Navy over white.', styled: true }], casual: [], evening: [] } }); assert.deepEqual(sent, { action: 'pick', day: '2027-01-04', weather: { temp: 38 } });
  for (const bad of HOSTILE) { says(bad); assert.equal(await brain.morningPick('2027-01-04'), null); await assert.rejects(brain.draftStyle(), { code: 'unreadable' }); }
  says({ style: ' Simple\n and dark. ' }); assert.equal(await brain.draftStyle(), 'Simple and dark.'); assert.equal('styleMe' in brain, false);
});
test('A list entry keeps only a real category as its guess', async () => {
  const p = { name: 'Tee', url: 'https://store.com/1', images: ['https://a.store.com/1.jpg'] }; says({ kind: 'list', products: [{ ...p, guess: { category: 'top', kind: 'tee' } }, { ...p, name: 'Hat', guess: { category: 'hat', kind: '<b>' } }] });
  assert.deepEqual((await brain.readPage('https://store.com/')).products.map(x => x.guess), [{ category: 'top', kind: 'tee' }, {}]);
});
