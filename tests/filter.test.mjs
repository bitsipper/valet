import { test } from 'node:test';
import assert from 'node:assert/strict';
import { brandKey, filterCloset, brandOptions, colorOptions } from '../js/filter.js';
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
