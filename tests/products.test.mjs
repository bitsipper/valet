// The server's page reader, with stand-ins for the network, DNS and Gemini. Every store and brand here is invented.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { checkUrl, fromSrcset, imageType, imageUrl, isPublicIp, lookUp, matches, readHtml, readPage, readPhoto, safeFetch, tagsIn } from '../supabase/functions/valet/products.ts';

const file = name => readFile(new URL(`./fixtures/${name}`, import.meta.url), 'utf8');
const bytes = (head, size = 3000) => { const b = new Uint8Array(size); b.set(head); return b; };
const JPEG = bytes([0xff, 0xd8, 0xff, 0xe0]), PNG = bytes([0x89, 0x50, 0x4e, 0x47, 13, 10, 26, 10]), AVIF = bytes([0, 0, 0, 32, ...Buffer.from('ftypavif')]), WEBP = bytes(Buffer.from('RIFF0000WEBP'));
const html = (body, init = {}) => new Response(body, { headers: { 'content-type': 'text/html; charset=utf-8' }, ...init });
const picture = (b = JPEG, type = 'image/jpeg') => new Response(b, { headers: { 'content-type': type } });
const move = (to, status = 302) => new Response(null, { status, headers: { location: to } });
// pages: address without query, or a function. Anything ending in a picture extension is a JPEG unless listed.
function world(pages = {}, dns = {}) {
  const asked = [];
  return { asked, resolve: async host => dns[host] ?? ['93.184.216.34'], fetch: async (url, init) => {
    asked.push(url); assert.equal(init.redirect, 'manual');
    const hit = pages[url] ?? pages[url.split('?')[0]];
    if (hit) return typeof hit === 'function' ? hit(url, init) : html(hit);
    return /\.(jpe?g|png|webp)$/.test(new URL(url).pathname) ? picture() : new Response('no', { status: 404 });
  } };
}
const TOLD = { name: 'Navy Linen Shirt', brand: 'Fernhill', category: 'top', kind: 'shirt', color: '#1f2a44', pattern: '', warmth: 1, formality: 3 };
const brain = (over = {}) => {
  const calls = [];
  const wrap = (name, f) => async (...a) => { calls.push([name, ...a]); return f(...a); };
  return { calls, search: wrap('search', over.search ?? (async () => ({ raw: { name: '' }, links: [] }))), study: wrap('study', over.study ?? (async () => ({ ...TOLD, order: [0, 1, 2, 3] }))), scan: wrap('scan', over.scan ?? (async () => ({ kind: 'none' }))), visit: wrap('visit', over.visit ?? (async () => null)) };
};
const code = c => e => { assert.equal(e.code, c, e.message); assert.ok(e.message.length > 10 && !/[\u2013\u2014]/.test(e.message)); return true; };

/* Reading pages */
test('A product page with JSON-LD gives one product, its own pictures and no neighbors', async () => {
  const url = 'https://fernhill.example/p/harbor-shirt-20418?utm_source=mail', net = world({ 'https://fernhill.example/p/harbor-shirt-20418': await file('product-jsonld.html') });
  const ai = brain({ study: async () => ({ ...TOLD, order: [3, 0] }) }), got = await readPage(url, net, ai), [p] = got.products;
  assert.equal(got.kind, 'product'); assert.equal(got.products.length, 1);
  assert.equal(p.name, 'Harbor Linen Shirt & Collar'); assert.equal(p.brand, 'Fernhill'); assert.equal(p.url, 'https://fernhill.example/p/harbor-shirt-20418');
  assert.deepEqual(p.images.map(u => u.split('/').pop()), ['FH20418_4.jpg', 'FH20418_1.jpg?wid=1200'], 'the order the model gave, close-ups left out');
  assert.ok(p.images.every(u => u.startsWith('https://') && !/other|logo/.test(u)));
  assert.deepEqual(p.details, TOLD); assert.deepEqual(Object.keys(p).sort(), ['brand', 'details', 'images', 'name', 'url']);
  assert.deepEqual(ai.calls.map(c => c[0]), ['study'], 'one model call'); assert.equal(ai.calls[0][1].pictures.length, 4);
});
test('A product group shows the variant in the link', async () => {
  const page = await file('product-group.html'), at = q => readHtml(page, 'https://oakmere.example/p/ridge-chino' + q).found.products[0];
  const olive = at('?color=dark-olive'); assert.equal(olive.name, 'Ridge Chino'); assert.equal(olive.brand, 'Oakmere'); assert.equal(olive.about.color, 'Dark Olive');
  assert.deepEqual(olive.images.map(u => u.split('/').pop()), ['ridge-olive-front.jpg', 'ridge-olive-back.jpg']);
  assert.match(at('').images[0], /ridge-main/);
});
test('Shopify: the store\'s JSON gives every picture, in a useful size, with the chosen variant first', async () => {
  const net = world({ 'https://tidewater.example/collections/all/products/mill-hoodie': await file('shopify-product.html'), 'https://tidewater.example/products/mill-hoodie.json': await file('shopify-product.json') });
  const { products: [p] } = await readPage('https://tidewater.example/collections/all/products/mill-hoodie?variant=12', net, brain({ study: async () => null }));
  assert.deepEqual(p.images, ['https://cdn.shopify.com/s/files/1/01/files/mill-moss.jpg?v=1&width=1200', 'https://cdn.shopify.com/s/files/1/01/files/mill-gray.jpg?v=1&width=1200']);
  assert.equal(p.brand, 'Tidewater'); assert.deepEqual(p.details, { name: 'Mill Hoodie', brand: 'Tidewater', category: 'top', kind: 'hoodie' }, 'plain details when Gemini fails');
});
test('Shopify collection: page order, no gift cards, no model call', async () => {
  const net = world({ 'https://tidewater.example/collections/fall': await file('shopify-product.html'), 'https://tidewater.example/collections/fall/products.json': await file('shopify-list.json') }), ai = brain();
  const got = await readPage('https://tidewater.example/collections/fall?page=2', net, ai);
  assert.equal(got.kind, 'list'); assert.deepEqual(got.products.map(p => [p.name, p.url, p.details]), [['Mill Hoodie', 'https://tidewater.example/products/mill-hoodie', null], ['Dune Jacket', 'https://tidewater.example/products/dune-jacket', null]]);
  assert.equal(ai.calls.length, 0); assert.ok(net.asked.some(u => u.endsWith('limit=60&page=2')));
});
test('OpenGraph tags alone are enough', async () => {
  const p = readHtml(await file('product-og.html'), 'https://corrin.example/shoes/ash').found.products[0];
  assert.deepEqual([p.name, p.brand, p.images], ['Ash Loafer', 'Corrin', ['https://static.corrin.example/i/ash-loafer.jpg?w=1200&q=80']]);
});
test('A listing with an ItemList: in order, no repeats, gaps filled from the cards', async () => {
  const net = world({ 'https://lowfield.example/shirts': await file('list-itemlist.html') }), ai = brain(), got = await readPage('http://lowfield.example/shirts', net, ai);
  assert.equal(got.kind, 'list'); assert.deepEqual(got.products.map(p => p.name), ['Alder Shirt', 'Brook Shirt', 'Cedar Shirt']);
  assert.equal(got.products[2].images[0], 'https://m.lowfield.example/a/cedar-1200.jpg'); assert.ok(got.products.every(p => p.details === null && !('about' in p))); assert.equal(ai.calls.length, 0);
});
test('A listing with only cards and lazy pictures', async () => {
  const got = readHtml(await file('list-cards.html'), 'https://pallister.example/new-in').found;
  assert.equal(got.kind, 'list'); assert.deepEqual(got.products.map(p => [p.name, p.url, p.images[0]]), [
    ['Fen Overshirt', 'https://pallister.example/p/fen-overshirt', 'https://pallister.example/i/w_1100,h_1375/fen.jpg'],
    ['Moss Straight Jean', 'https://pallister.example/p/moss-jean', 'https://cdn.pallister.example/i/moss@2x.webp'],
    ['Tarn <b>Boot</b>', 'https://pallister.example/p/tarn-boot', 'https://pallister.example/i/tarn.jpg'],
  ], 'no belt, story, ad, menu, swatch or repeat');
});
test('A listing kept in the page\'s own state, not the recommendations', async () => {
  const got = readHtml(await file('list-state.html'), 'https://hale.example/knitwear').found;
  assert.deepEqual(got.products.map(p => p.name), ['Wold Crewneck', 'Wold Cardigan', 'Fair Isle Vest']); assert.equal(got.products[0].images[0], 'https://cdn.hale.example/wold.jpg');
});
test('Nuxt and window state are read too', () => {
  const nuxt = [{ data: 1 }, ['Reactive', 2], { product: 3 }, { name: 4, slug: 5, price: 6, images: 7 }, 'Dale Parka', 'dale-parka', 200, [8], 'https://c.dale.example/dale.jpg'];
  const a = readHtml(`<script id="__NUXT_DATA__" type="application/json">${JSON.stringify(nuxt)}</script>`, 'https://dale.example/shop/dale-parka').found; assert.equal(a.products[0].name, 'Dale Parka');
  const b = readHtml('<script>window.__PRELOADED_STATE__ = {"p":{"title":"Dale {Parka}","sku":"DP7781","price":2,"image":{"url":"/i/d.jpg"}}}; go();</script>', 'https://dale.example/shop/dp7781').found; assert.equal(b.products[0].name, 'Dale {Parka}');
});
test('A listing never has more than 60 entries', () => {
  const rows = Array.from({ length: 90 }, (_, i) => `<li><a href="/p/tee-${i}"><img src="/i/t${i}.jpg"><h3>Tee ${i}</h3></a></li>`).join('');
  assert.equal(readHtml(`<main><ul>${rows}</ul></main>`, 'https://pallister.example/tees').found.products.length, 60);
});
test('A store that says no is respected: one request, then Google\'s reader for the details only', async () => {
  for (const [body, init] of [['no', { status: 403 }], ['slow down', { status: 429 }], [await file('blocked.html'), {}], [await file('blocked.html'), { status: 503 }]]) {
    const net = world({ 'https://shut.example/p/coat-1': () => html(body, init) }), ai = brain();
    await assert.rejects(readPage('https://shut.example/p/coat-1', net, ai), code('blocked')); assert.equal(net.asked.length, 1); assert.deepEqual(ai.calls.map(c => c[0]), ['visit']);
  }
  const net = world({ 'https://shut.example/p/coat-1': () => html('', { status: 403 }) }), got = await readPage('https://shut.example/p/coat-1', net, brain({ visit: async () => ({ ...TOLD, images: ['https://evil.example/x.jpg'] }) }));
  assert.deepEqual(got.products[0].images, []); assert.deepEqual(got.products[0].details, TOLD);
});
test('A page with no product, a missing page and a page that isn\'t clothes', async () => {
  const net = world({ 'https://lowfield.example/about': await file('empty.html'), 'https://corrin.example/p/mug': await file('product-og.html') });
  await assert.rejects(readPage('https://lowfield.example/about', net, brain()), code('empty'));
  await assert.rejects(readPage('https://lowfield.example/gone', net, brain()), code('empty'));
  await assert.rejects(readPage('https://corrin.example/p/mug', net, brain({ study: async () => ({ name: '' }) })), code('empty'));
});
test('When plain reading fails, the model can only pick pictures that are on the page', async () => {
  const net = world({ 'https://heath.example/jacket': await file('unlabeled.html') });
  const got = await readPage('https://heath.example/jacket', net, brain({ scan: async () => ({ kind: 'product', products: [{ name: 'Heath Field Jacket', link: 'https://evil.example', pictures: [1, 0, 99, 'https://evil.example/x.jpg', -1] }] }), study: async () => null }));
  assert.deepEqual(got.products[0].images, ['https://heath.example/photos/heath-back.jpg', 'https://heath.example/photos/heath-front.jpg']); assert.equal(got.products[0].details.kind, 'jacket');
  await assert.rejects(readPage('https://heath.example/jacket', net, brain({ scan: async () => ({ kind: 'list', products: [{ name: 'Made Up', pictures: [7] }] }) })), code('empty'));
});
test('Instructions written into a page can\'t add pictures, links or keys', async () => {
  const net = world({ 'https://fernhill.example/p/plain-tee': await file('injection.html') });
  const ai = brain({ study: async () => ({ ...TOLD, url: 'https://evil.example', images: ['https://evil.example/x.jpg'], order: ['https://evil.example/x.jpg', 5, 0], extra: 1, brand: { evil: 1 } }) });
  const { products: [p] } = await readPage('https://fernhill.example/p/plain-tee', net, ai);
  assert.deepEqual(p.images, ['https://img.fernhill.example/tee_front.jpg']); assert.ok(!JSON.stringify(p).includes('evil')); assert.ok(!('brand' in p.details));
  assert.ok(net.asked.every(u => !u.includes('evil')));
});
test('A link straight to a picture becomes a product with that picture', async () => {
  const { products: [p] } = await readPage('https://img.fernhill.example/a/b.jpg', world(), brain()); assert.deepEqual(p.images, ['https://img.fernhill.example/a/b.jpg']); assert.equal(p.name, TOLD.name);
});
test('Broken and hostile HTML is read once, in good time', () => {
  for (const part of ['<script>', '<a "', '<a ">"', '<a href="', '<!--', '<', '<img srcset="a ', '<a href="/p/a-1"><img src="/a.jpg">', '{"a":[']) {
    const s = part.repeat(300_000), from = performance.now(); readHtml(s, 'https://x.example/'); assert.ok(performance.now() - from < 4000, `${part} took ${Math.round(performance.now() - from)} ms`);
  }
  assert.deepEqual([...tagsIn('<a title="1 > 0" href=x>y</a>')].map(t => t.attrs), [' title="1 > 0" href=x', '']);
});
test('Picture links: srcset sizes, relative, protocol-relative, never scripts or drawings', () => {
  assert.equal(fromSrcset('/a.jpg 400w, /b.jpg 1400w, /c.jpg 2400w'), '/b.jpg'); assert.equal(fromSrcset('/a.jpg 400w, /b.jpg 800w'), '/b.jpg'); assert.equal(fromSrcset('/a.jpg'), '/a.jpg');
  assert.equal(imageUrl('../i/a.jpg?x=1&amp;y=2', 'https://a.example/p/q/'), 'https://a.example/p/i/a.jpg?x=1&y=2'); assert.equal(imageUrl('//c.example/a.webp', 'https://a.example/'), 'https://c.example/a.webp');
  for (const bad of ['javascript:alert(1)', 'data:image/png;base64,xx', '/a.svg', '/logo.png', 'https://10.0.0.1/a.jpg', 'https://localhost/a.jpg', 'https://c.example:8443/a.jpg', '/a{size}.jpg', '', null, 7, {}]) assert.equal(imageUrl(bad, 'https://a.example/'), null, String(bad));
});

/* Safe fetching */
const plain = { accept: '*/*', cap: () => ({ max: 1000, cut: false }) };
test('Only public https addresses are opened', async () => {
  const net = world();
  for (const bad of ['ftp://a.example/', 'file:///etc/passwd', 'javascript:alert(1)', 'data:text/html,x', 'https://a.example:8443/', 'http://a.example:8080/', 'https://me:pw@a.example/', 'https://me@a.example/', 'https://127.0.0.1/', 'https://2130706433/', 'https://0x7f.1/', 'https://0177.0.0.1/', 'https://169.254.169.254/latest/meta-data',
    'https://[::1]/', 'https://[::ffff:10.0.0.1]/', 'https://localhost/', 'https://localhost./', 'https://a.localhost/', 'https://printer.local/', 'https://metadata.google.internal/', 'https://METADATA.google.internal./', 'https://kubernetes/', 'https://a.lan/', '', 'not a link', null, {}]) await assert.rejects(safeFetch(bad, net, plain), code('url'), String(bad));
  assert.equal(net.asked.length, 0); assert.equal(checkUrl('http://a.example/x#y').href, 'https://a.example/x');
});
test('Names that lead to private addresses are refused, whatever mix they come in', async () => {
  const bad = ['127.0.0.1', '10.1.2.3', '172.16.0.1', '172.31.255.255', '192.168.1.1', '169.254.169.254', '100.64.0.1', '0.0.0.0', '224.0.0.1', '255.255.255.255', '198.18.0.1', '192.0.2.1', '::', '::1', 'fe80::1', 'fc00::1', 'fd00:ec2::254', 'ff02::1', '::ffff:127.0.0.1', '::ffff:a9fe:a9fe', '64:ff9b::a00:1', '64:ff9b::169.254.169.254', '2002:7f00:1::', '2001::1', '2001:db8::1', '', 'x', '1.2.3', '1:2:3', ':::1'];
  for (const ip of bad) {
    assert.equal(isPublicIp(ip), false, ip); const net = world({}, { 'shop.example': ['93.184.216.34', ip] });
    await assert.rejects(safeFetch('https://shop.example/', net, plain), code('url'), ip); assert.equal(net.asked.length, 0);
  }
  for (const ip of ['93.184.216.34', '172.32.0.1', '100.128.0.1', '2606:2800:220:1::1', '2a00:1450:4001::200e', '64:ff9b::5db8:d822']) assert.equal(isPublicIp(ip), true, ip);
  await assert.rejects(safeFetch('https://none.example/', world({}, { 'none.example': [] }), plain), code('url'));
  await assert.rejects(safeFetch('https://a.example/', { ...world(), resolve: async () => { throw new Error('dns'); } }, plain), code('site'));
});
test('Every redirect is checked again, and there is an end to them', async () => {
  const to = (where, dns) => world({ 'https://a.example/': () => move(where) }, dns);
  for (const [where, dns] of [['https://127.0.0.1/'], ['http://169.254.169.254/latest'], ['https://inside.example/', { 'inside.example': ['10.0.0.5'] }], ['file:///etc/passwd'], ['https://b.example:22/'], ['//localhost/x'], ['https://u:p@b.example/']]) {
    const net = to(where, dns); await assert.rejects(safeFetch('https://a.example/', net, plain), code('url'), where); assert.equal(net.asked.length, 1, where);
  }
  const net = world({ 'https://a.example/': () => move('/loop'), 'https://a.example/loop': () => move('/') }); await assert.rejects(safeFetch('https://a.example/', net, plain), code('blocked')); assert.equal(net.asked.length, 6);
  const fine = world({ 'https://a.example/': () => move('http://b.example/x'), 'https://b.example/x': 'hello' }); assert.equal((await safeFetch('https://a.example/', fine, plain)).url, 'https://b.example/x');
});
test('Size limits hold while the body arrives, and slow stores are cut off', async t => {
  const awake = setInterval(() => {}, 50); t.after(() => clearInterval(awake)); // Node lets go of timeouts that nothing else waits for
  let sent = 0; const endless = type => () => new Response(new ReadableStream({ pull(c) { sent += 65536; c.enqueue(new Uint8Array(65536).fill(65)); } }), { headers: { 'content-type': type } });
  const net = world({ 'https://a.example/': endless('text/html'), 'https://a.example/big.jpg': endless('image/jpeg'), 'https://a.example/said.jpg': () => new Response(JPEG, { headers: { 'content-length': '99999999' } }), 'https://a.example/slow': () => new Promise(() => {}), 'https://a.example/drip': () => new Response(new ReadableStream({ pull() { return new Promise(() => {}); } })) });
  await assert.rejects(readPhoto('https://a.example/big.jpg', net), code('image')); assert.ok(sent < 13 * 1024 * 1024);
  await assert.rejects(readPhoto('https://a.example/said.jpg', net), code('image'));
  assert.equal((await safeFetch('https://a.example/', net, { accept: '*/*', cap: () => ({ max: 100_000, cut: true }) })).bytes.length, 100_000);
  for (const u of ['https://a.example/slow', 'https://a.example/drip']) await assert.rejects(safeFetch(u, net, { ...plain, ms: 60 }), code('site'));
  await assert.rejects(safeFetch('https://a.example/', { ...world(), resolve: () => new Promise(() => {}) }, { ...plain, ms: 60 }), code('site'));
});
test('Only real pictures pass, told by their bytes', async () => {
  const as = (body, type, status = 200) => readPhoto('https://a.example/x', world({ 'https://a.example/x': () => new Response(body, { status, headers: { 'content-type': type } }) }));
  for (const [b, type] of [[JPEG, 'image/jpeg'], [PNG, 'image/png'], [WEBP, 'image/webp'], [AVIF, 'image/avif']]) { assert.equal(imageType(b), type); assert.equal((await as(b, 'application/octet-stream')).type, type); }
  for (const [b, type] of [['<svg xmlns="http://www.w3.org/2000/svg"/>', 'image/svg+xml'], ['<html>', 'image/jpeg'], ['GIF89a', 'image/gif'], ['', 'image/png'], [Buffer.from('%PDF-1.7'), 'image/png']]) await assert.rejects(as(b, type), code('image'));
  await assert.rejects(as(JPEG, 'image/jpeg', 403), code('image'));
});

/* Looking up a product by name */
const redirect = 'https://vertexaisearch.cloud.google.com/grounding-api-redirect/abc';
const found = (raw, links = []) => async () => ({ raw: { ...TOLD, ...raw }, links });
test('Look up: follows the search result to the store and returns its checked pictures', async () => {
  const net = world({ [redirect]: () => move('https://fernhill.example/p/harbor-shirt-20418'), 'https://fernhill.example/p/harbor-shirt-20418': await file('product-jsonld.html'), 'https://img.fernhill.example/shirts/FH20418_2.jpg': () => new Response('', { status: 404 }) });
  const ai = brain({ search: found({ url: 'https://fernhill.example/p/made-up' }, [redirect]), study: async a => { assert.equal(a.pictures.length, 3); return { ...TOLD, color: '#101a33', brand: '', match: true, order: [2, 0] }; } });
  const got = await lookUp('Fernhill FH20418', net, ai);
  assert.equal(got.url, 'https://fernhill.example/p/harbor-shirt-20418'); assert.deepEqual(got.images.map(u => u.split('/').pop()), ['FH20418_4.jpg', 'FH20418_1.jpg?wid=1200'], 'the missing picture is not offered');
  assert.equal(got.color, '#101a33'); assert.equal(got.brand, 'Fernhill'); assert.deepEqual(ai.calls.map(c => c[0]), ['search', 'study']);
});
test('Look up: a wrong product\'s picture is worse than none', async () => {
  const net = world({ 'https://fernhill.example/p/harbor-shirt-20418': await file('product-jsonld.html') }), url = 'https://fernhill.example/p/harbor-shirt-20418';
  const ai = brain({ search: found({ url }) }), other = await lookUp('Fernhill FH99999', net, ai); assert.deepEqual([other.images, other.url, other.name], [[], '', TOLD.name]); assert.equal(ai.calls.length, 1, 'no look paid for');
  for (const told of [{ match: false, order: [0] }, { match: 'true', order: [0] }, { order: [0] }, { match: true, order: [] }]) assert.deepEqual((await lookUp('Fernhill Harbor Linen Shirt', net, brain({ search: found({ url }), study: async () => ({ ...TOLD, ...told }) }))).images, [], JSON.stringify(told));
});
test('Look up: tries the next store when the first refuses, and invented picture links count for nothing', async () => {
  const net = world({ 'https://shut.example/p/1': () => html('', { status: 403 }), 'https://shop.example/p/harbor-linen-shirt': await file('product-jsonld.html') });
  const got = await lookUp('Fernhill Harbor Linen Shirt', net, brain({ search: found({ url: 'https://shut.example/p/1', images: ['https://evil.example/x.jpg'] }, ['https://www.pinterest.com/pin/1', 'http://10.0.0.1/', 'https://shop.example/p/harbor-linen-shirt']), study: async () => ({ ...TOLD, match: true, order: [0] }) }));
  assert.equal(got.url, 'https://shop.example/p/harbor-linen-shirt'); assert.equal(got.images.length, 1); assert.ok(net.asked.every(u => !/evil|pinterest|10\.0/.test(u)));
  assert.deepEqual(await lookUp('zzz', net, brain()), { name: '' });
});
test('Look up: what counts as the same product', () => {
  const p = { name: 'Harbor Linen Shirt', brand: 'Fernhill', url: 'https://fernhill.example/p/harbor-501', about: { color: 'Navy', sku: 'FH-204 18' } };
  for (const q of ['Fernhill FH20418', 'fernhill fh-20418', 'Harbor Linen Shirt', 'Fernhill harbor 501 navy', 'harbor linen shirts', 'Harbor Linen Shirt 32x30']) assert.ok(matches(q, p), q);
  for (const q of ['Fernhill FH20419', 'Fernhill 511', 'Fernhill Wool Coat', 'Harbor 502', '', '!!']) assert.ok(!matches(q, p), q);
  assert.ok(matches('Fernhill 455957', p, '<p>Style 455957</p>'));
});
