import { test } from 'node:test';
import assert from 'node:assert/strict';
import { brandKey, filterCloset, brandOptions, colorOptions, warmthOptions, WARMTHS, groupByType, searchCloset } from '../js/filter.js';
import { KINDS } from '../js/art.js';
import { nameAll } from '../js/names.js';
import { FAMILIES, colorFamily } from '../js/color.js';
import { SAMPLES } from '../js/samples.js';

const piece = (id, category, brand, color) => Object.freeze({ id, category, brand, color });
const closet = Object.freeze([
  piece('a', 'top', 'J.Crew', '#f4f4f1'), piece('b', 'top', 'J. Crew', '#253253'), piece('c', 'bottom', 'j crew', '#253253'), piece('d', 'bottom', 'Levi’s', '#2f4368'),
  piece('e', 'top', '', '#6d2332'), piece('f', 'shoes', undefined, '#232326'), piece('g', 'layer', 'J. Crew', '#64683f'), piece('h', 'top', 'Arket', '#f6f5f2'),
]);
const ids = list => list.map(i => i.id).join('');
const counts = list => Object.fromEntries(list.map(o => [o.key ?? o.id, o.count]));

test('A brand has one key however it is typed', () => {
  for (const [key, ...names] of [['jcrew', 'J.Crew', 'J. Crew', 'j crew', ' J.CREW '], ['levis', 'Levi\'s', 'Levi’s', 'LEVIS', 'Levi\'s®', 'Levi’s™'], ['arcteryx', 'Arc\'teryx', 'Arc’teryx', 'ARCTERYX'], ['hermes', 'Hermès', 'Hermes', 'Herme\u0300s'], ['hm', 'H&M', 'H & M']])
    for (const n of names) assert.equal(brandKey(n), key, n);
  for (const n of ['', '  ', null, undefined]) assert.equal(brandKey(n), '');
});
test('Brands in other scripts, or all symbols, keep a key of their own', () => {
  const names = ['無印良品', 'ユニクロ', '젠틀몬스터', 'Спутник', 'ガ', 'カ', 'सब्यसाची', '+++', '&'], keys = names.map(brandKey);
  assert.ok(keys.every(Boolean)); assert.equal(new Set(keys).size, names.length);
  assert.equal(brandKey('무신사 스탠다드'), brandKey('무신사스탠다드'.normalize('NFD')));
});
test('Any of the brands, and any of the colors, in the order given', () => {
  assert.equal(ids(filterCloset(closet)), 'abcdefgh'); assert.equal(ids(filterCloset(closet, { category: 'top' })), 'abeh');
  assert.equal(ids(filterCloset(closet, { brands: ['levis', 'jcrew'] })), 'abcdg'); assert.equal(ids(filterCloset(closet, { brands: [''] })), 'ef');
  assert.equal(ids(filterCloset(closet, { brands: ['', 'arket'] })), 'efh'); assert.equal(ids(filterCloset(closet, { colors: ['white', 'navy'] })), 'abch');
  assert.equal(ids(filterCloset(closet, { category: 'top', brands: ['jcrew'], colors: ['navy'] })), 'b'); assert.equal(ids(filterCloset(closet, { brands: ['levis'], colors: ['red'] })), '');
});
test('Brand choices use the usual spelling and count the other filters', () => {
  assert.deepEqual(brandOptions(closet, {}), [{ key: 'arket', name: 'Arket', count: 1 }, { key: 'jcrew', name: 'J. Crew', count: 4 }, { key: 'levis', name: 'Levi’s', count: 1 }, { key: '', name: 'No brand', count: 2 }]);
  assert.deepEqual(counts(brandOptions(closet, { category: 'top', brands: ['levis'], colors: ['navy', 'red'] })), { arket: 0, jcrew: 1, levis: 0, '': 1 });
});
test('No brand is offered only beside a real brand, or while chosen', () => {
  assert.deepEqual(brandOptions(SAMPLES, {}), []); assert.deepEqual(brandOptions([], {}), []);
  assert.ok(!brandOptions(closet.filter(i => i.brand), {}).some(o => o.key === ''));
  assert.deepEqual(brandOptions(SAMPLES, { brands: [''] }), [{ key: '', name: 'No brand', count: 20 }]);
  assert.deepEqual(counts(brandOptions(closet, { brands: ['gone'] })), { arket: 1, gone: 0, jcrew: 4, levis: 1, '': 2 });
});
test('Color choices keep their order and count the other filters', () => {
  assert.deepEqual(counts(colorOptions(closet, {})), { black: 1, white: 2, navy: 2, blue: 1, green: 1, red: 1 });
  const got = colorOptions(closet, { category: 'bottom', brands: ['jcrew'], colors: ['navy', 'pink'] });
  assert.deepEqual(counts(got), { black: 0, white: 0, navy: 1, blue: 0, green: 0, red: 0, pink: 0 });
  assert.deepEqual(got.map(o => o.id), FAMILIES.map(f => f.id).filter(id => got.some(o => o.id === id))); assert.deepEqual(Object.keys(got[0]), ['id', 'name', 'swatch', 'count']);
});
test('Each count is what choosing it alone would show', () => {
  for (const category of ['all', 'top', 'bottom']) {
    for (const o of brandOptions(closet, { category, colors: ['navy', 'white'] })) assert.equal(o.count, filterCloset(closet, { category, colors: ['navy', 'white'], brands: [o.key] }).length);
    for (const o of colorOptions(closet, { category, brands: ['jcrew'] })) assert.equal(o.count, filterCloset(closet, { category, brands: ['jcrew'], colors: [o.id] }).length);
  }
});
test('Every sample sits under the color its name says', () => {
  const want = { white: 's-oxford s-tee s-breton s-court', blue: 's-stripe s-denim s-light', green: 's-merino s-chore', red: 's-burg', black: 's-polo s-boot', gray: 's-hoodie s-gray s-wool', brown: 's-camel s-loafer', navy: 's-navy s-shorts', beige: 's-chino' };
  for (const [family, list] of Object.entries(want)) assert.equal(SAMPLES.filter(i => colorFamily(i.color) === family).map(i => i.id).join(' '), list);
});
test('Colors people would name on sight land where they would look', () => {
  const want = { yellow: '#ffff00 #ffd700 #d4a017', orange: '#ffa500 #ff8c00 #b7410e', pink: '#ff69b4 #f4c2c2 #c08081', red: '#ff0000 #dc143c #800020', gray: '#708090 #36454f #808080', beige: '#f5f5dc #d2b48c', brown: '#8b4513 #3b2420', purple: '#800080 #5d2e4f', navy: '#000080', blue: '#0000ff #add8e6', green: '#808000 #008000 #008080', black: '#000000 #0a0a14', white: '#ffffff #fffff0' };
  for (const [family, list] of Object.entries(want)) for (const hex of list.split(' ')) assert.equal(colorFamily(hex), family, hex);
});
test('Every color has a family, and every swatch is in its own', () => {
  const known = new Set(FAMILIES.map(f => f.id)), two = n => n.toString(16).padStart(2, '0');
  for (let r = 0; r < 256; r += 15) for (let g = 0; g < 256; g += 15) for (let b = 0; b < 256; b += 15) { const hex = `#${two(r)}${two(g)}${two(b)}`; assert.ok(known.has(colorFamily(hex)), hex); }
  for (const f of FAMILIES) assert.equal(colorFamily(f.swatch), f.id);
  for (const odd of ['', 'fff', undefined, null, 'nonsense']) assert.ok(known.has(colorFamily(odd)));
});

/* Warmth */
const warm = (id, category, warmth, more = {}) => Object.freeze({ id, category, kind: Object.keys(KINDS[category])[0], brand: '', color: '#232326', warmth, ...more });
const wardrobe = Object.freeze([
  warm('a', 'top', 1, { brand: 'Arket' }), warm('b', 'top', 2), warm('c', 'top', 3, { brand: 'Arket', color: '#253253' }), warm('d', 'layer', 4, { brand: 'Arket' }), warm('e', 'layer', 5), warm('f', 'shoes', 2),
  warm('g', 'top', 2, { todo: ['details', 'cut'] }),
]);
test('Warmth narrows in three steps, alone and with the rest', () => {
  assert.deepEqual(WARMTHS.flatMap(w => w.has), [1, 2, 3, 4, 5], 'every level belongs to one step');
  assert.equal(ids(filterCloset(wardrobe, { warmths: ['hot'] })), 'abf', 'a piece that is still being read has no warmth yet'); assert.equal(ids(filterCloset(wardrobe, { warmths: ['hot', 'cold'] })), 'abdef');
  assert.equal(ids(filterCloset(wardrobe, { category: 'layer', brands: ['arket'], warmths: ['cold'] })), 'd'); assert.equal(ids(filterCloset(wardrobe, { colors: ['navy'], warmths: ['hot'] })), '');
  assert.equal(ids(filterCloset(wardrobe, { warmths: [] })), 'abcdefg');
});
test('Every mix of filters is counted as what choosing it would show', () => {
  assert.deepEqual(counts(warmthOptions(wardrobe)), { hot: 3, mild: 1, cold: 2 }); assert.deepEqual(warmthOptions(wardrobe)[0], { id: 'hot', name: 'Hot Days', count: 3 });
  for (const category of ['all', 'top', 'layer']) for (const brands of [[], ['arket']]) for (const colors of [[], ['black']]) for (const warmths of [[], ['hot'], ['mild', 'cold']]) {
    for (const o of warmthOptions(wardrobe, { category, brands, colors, warmths })) assert.equal(o.count, filterCloset(wardrobe, { category, brands, colors, warmths: [o.id] }).length);
    for (const o of brandOptions(wardrobe, { category, brands, colors, warmths })) assert.equal(o.count, filterCloset(wardrobe, { category, brands: [o.key], colors, warmths }).length);
    for (const o of colorOptions(wardrobe, { category, brands, colors, warmths })) assert.equal(o.count, filterCloset(wardrobe, { category, brands, colors: [o.id], warmths }).length);
  }
});

/* Groups */
test('The closet is grouped by type, in the order of the category filter', () => {
  const groups = groupByType([...SAMPLES].reverse());
  assert.deepEqual(groups.map(g => g.name), ['T-shirts', 'Polos', 'Shirts', 'Sweaters', 'Sweatshirts', 'Jackets', 'Blazers', 'Coats', 'Trousers', 'Jeans', 'Shorts', 'Sneakers', 'Loafers', 'Boots']);
  assert.deepEqual(groups.find(g => g.key === 'jeans').items.map(i => i.id), ['s-light', 's-denim'], 'pieces keep the order they came in');
  assert.equal(groups.flatMap(g => g.items).length, SAMPLES.length); assert.ok(groups.every(g => g.category && g.items.length));
});
test('Every type has a heading, and a piece without a type comes first instead of passing for a shirt', () => {
  const all = Object.entries(KINDS).flatMap(([category, kinds]) => Object.keys(kinds).map(kind => ({ id: kind, category, kind })));
  assert.ok(groupByType(all).every(g => g.name)); assert.equal(groupByType(all).length, all.length);
  const [first, second] = groupByType([{ id: 'a', category: 'top', kind: 'shirt' }, { id: 'b', category: 'top', kind: 'shirt', check: ['type'] }, { id: 'c', category: 'top', kind: 'shirt', todo: ['details'], mine: ['category'] }]);
  assert.deepEqual([first.key, ids(first.items), second.key, ids(second.items)], ['', 'b', 'shirt', 'ac'], 'a type the user chose counts at once');
});

/* Search */
const clothes = [
  ['tee', 'White Pocket Tee', 'Arket', 'top', 'tee', '#f6f5f2'], ['oxford', 'Pale Blue Oxford', 'J.Crew', 'top', 'shirt', '#bcd0e8'], ['knit', 'Gray Crewneck', 'Rhône', 'top', 'knit', '#8b8d92', { fabric: 'Merino wool, never itchy', fit: 'Relaxed through the body' }],
  ['hood', 'Navy Zip-Up', 'Polo Ralph Lauren', 'top', 'hoodie', '#253253'], ['polo', 'Black Mesh', 'Samsøe Samsøe', 'top', 'polo', '#232326'], ['jeans', 'Dark Wash', 'Levi’s', 'bottom', 'jeans', '#253253', { fit: 'Slim, not stretchy' }],
  ['wool', 'Charcoal Flannels', 'H&M', 'bottom', 'trousers', '#46484f', { fabric: 'Wool flannel' }], ['runner', 'White Runners', 'Arc’teryx', 'shoes', 'sneakers', '#f4f4f1'], ['coat', 'Camel Topcoat', '', 'layer', 'coat', '#b98a58', { fabric: 'Heavy wool' }],
  ['check', 'Olive Overshirt', '無印良品', 'layer', 'jacket', '#64683f', undefined, 'checked'],
].map(([id, name, brand, category, kind, color, profile, pattern = '']) => Object.freeze({ id, name, brand, category, kind, color, profile, pattern, warmth: 3, added: id }));
const find = query => searchCloset(clothes, query).map(i => i.id).join(' ');
test('Search finds a piece by name, brand, type, color, fabric and fit', () => {
  const want = { pocket: 'tee', arket: 'tee', sweater: 'knit', coat: 'coat', green: 'check', beige: '', brown: 'coat', merino: 'knit', slim: 'jeans', relaxed: 'knit', checked: 'check', '無印': 'check' };
  for (const [query, ids] of Object.entries(want)) assert.equal(find(query), ids, query);
});
test('Capitals, accents, apostrophes and punctuation don’t matter', () => {
  const want = { rhone: 'knit', 'RHÔNE': 'knit', levis: 'jeans', "levi's": 'jeans', 'Levi’s': 'jeans', levi: 'jeans', arcteryx: 'runner', "arc'teryx": 'runner', arc: 'runner', 'h&m': 'wool', hm: 'wool', 'h & m': 'wool', jcrew: 'oxford', 'j crew': 'oxford', 'j. crew': 'oxford', samsoe: 'polo', 'samsøe': 'polo', zipup: 'hood', 'zip up': 'hood', 'ralph lauren': 'hood', poloralph: 'hood' };
  for (const [query, ids] of Object.entries(want)) assert.equal(find(query).split(' ')[0], ids, query);
  assert.equal(find('levis'), 'jeans'); assert.equal(find('h&m'), 'wool');
});
test('Other words for the same thing find it, one or many', () => {
  const want = { trousers: 'wool', pants: 'wool jeans', slacks: 'wool', tee: 'tee', tees: 'tee', 't-shirt': 'tee', 'T shirts': 'tee', tshirt: 'tee', sneakers: 'runner', sneaker: 'runner', trainers: 'runner', trainer: 'runner', grey: 'knit wool', gray: 'knit wool', gre: 'knit check wool', jumper: 'knit', jumpers: 'knit', sweaters: 'knit', sweatshirt: 'hood', hoodie: 'hood', coats: 'coat', denim: 'jeans', plaid: 'check', shoes: 'runner' };
  for (const [query, ids] of Object.entries(want)) assert.equal(find(query).split(' ').sort().join(' '), ids.split(' ').sort().join(' '), query);
});
test('The beginning of a word is enough, and more words narrow it down', () => {
  assert.equal(find('sne'), 'runner'); assert.equal(find('whi'), 'tee runner'); assert.equal(find('whi ru'), 'runner'); assert.equal(find('navy hoodie'), 'hood'); assert.equal(find('hoodie  navy '), 'hood'); assert.equal(find('navy arket'), '');
  assert.equal(find('leeves'), '', 'the middle of a word isn’t');
});
test('The best match comes first: type, then name and brand, then color, then the rest', () => {
  assert.equal(find('polo'), 'polo hood', 'polos before the brand Polo'); assert.equal(find('blue'), 'oxford hood jeans', 'navy counts as blue, after what is blue'); assert.equal(find('pants'), 'wool jeans'); assert.equal(find('shirt').split(' ')[0], 'oxford');
  assert.equal(find(''), clothes.map(i => i.id).join(' ')); assert.equal(find(' '), find('')); assert.equal(searchCloset([...clothes].reverse(), 'wool').map(i => i.id).join(' '), 'coat wool knit', 'as good as each other: the order given');
});
test('What a profile says a piece isn’t, and what nobody has read yet, find nothing', () => {
  assert.equal(find('stretchy'), ''); assert.equal(find('itchy'), ''); assert.equal(find('through'), 'knit');
  const fresh = [{ id: 'n', name: 'New Piece', brand: '', category: 'top', kind: 'shirt', color: '#8a8f98', todo: ['details'] }];
  assert.equal(searchCloset(fresh, 'shirt').length, 0); assert.equal(searchCloset(fresh, 'gray').length, 0); assert.equal(searchCloset(fresh, 'new').length, 1);
});
test('It searches the name on screen, and follows it when it changes', () => {
  const screen = nameAll(clothes.map(i => ({ ...i, typed: false }))), by = names => searchCloset(clothes, 'indigo', i => names.get(i.id)).map(i => i.id);
  assert.match(screen.get('jeans'), /^Levi’s/); assert.deepEqual(by(screen), []); assert.deepEqual(by(new Map([...screen, ['jeans', 'Indigo Favorites']])), ['jeans']); assert.deepEqual(by(screen), []);
});
test('Odd records and odd typing don’t stop it', () => {
  const odd = [{ id: 'x' }, { id: 'y', name: null, brand: undefined, category: 'hat', kind: 'cap', color: 'red', profile: { fit: 4, fabric: null }, pattern: 7 }];
  for (const query of ['a', '.*(', '%%%', '\\', '🙂', 'x'.repeat(5000), null, undefined, 12]) assert.doesNotThrow(() => searchCloset([...odd, ...clothes], query), String(query));
});
test('Typing stays fast in a closet of 300', () => {
  const many = Array.from({ length: 300 }, (_, n) => ({ ...clothes[n % clothes.length], id: `p${n}` })), took = [];
  for (const query of ['g', 'gr', 'gra', 'gray', 'gray w', 'gray wo', 'gray woo', 'gray wool']) { const at = performance.now(); assert.ok(searchCloset(many, query).length); took.push(performance.now() - at); }
  assert.ok(took.sort((a, b) => a - b)[4] < 16, `a letter took ${took[4].toFixed(1)} ms`);
});
