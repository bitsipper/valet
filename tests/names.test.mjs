// What clothes are called: brand, color or wash, type, and no two alike.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { nameAll, isTyped, corrected, saysBrand, shorter } from '../js/names.js';
import { SAMPLES } from '../js/samples.js';

let n = 0;
const piece = (name, brand = '', extra = {}) => ({ id: `p${++n}`, name, brand, category: 'bottom', kind: 'jeans', color: '#22304f', pattern: '', added: `2026-12-01T00:00:${String(n % 60).padStart(2, '0')}`, warmth: 2, formality: 2, ...extra });
const names = (...list) => [...nameAll(list.map(Object.freeze)).values()], fit = fit => ({ profile: { fit } });
const shirt = { category: 'top', kind: 'shirt' };

test('A known brand comes first, then color, then type', () => assert.deepEqual(names(piece('Dark Navy Jeans', 'Levi’s')), ['Levi’s Dark Navy Jeans']));
test('Without a brand, the rest', () => assert.deepEqual(names(piece('Dark Navy Jeans')), ['Dark Navy Jeans']));
test('A brand that is already in the name isn’t repeated, wherever it stands and however it is spelled', () => {
  for (const [name, brand] of [['Levi’s Dark Navy Jeans', 'Levi’s'], ['Levis Dark Navy Jeans', 'Levi’s'], ['Dark Navy LEVI\'S Jeans', 'Levi’s'], ['Levi’s® Dark Navy Jeans', 'Levi’s']]) assert.deepEqual(names(piece(name, brand, { typed: false })), ['Levi’s Dark Navy Jeans'], name);
  assert.deepEqual(names(piece('Hermes Black Loafers', 'Hermès', { typed: false, category: 'shoes', kind: 'loafers' })), ['Hermès Black Loafers']);
  assert.deepEqual(names(piece('J. Crew White Oxford Shirt', 'J.Crew', { typed: false, ...shirt })), ['J.Crew White Oxford Shirt']);
});
test('One brand is written one way: the usual one, or with its accent when both are as common', () => {
  const shoe = { category: 'shoes', kind: 'loafers' };
  assert.deepEqual(names(piece('Black Loafers', 'Hermes', shoe), piece('Brown Loafers', 'Hermès', shoe)), ['Hermès Black Loafers', 'Hermès Brown Loafers']);
  assert.deepEqual(names(piece('Black Loafers', 'Loewe', shoe), piece('Brown Loafers', 'Loewe', shoe), piece('Tan Loafers', 'LOEWE', shoe)).map(x => x.split(' ')[0]), ['Loewe', 'Loewe', 'Loewe']);
});
test('What a store leaves out is added: the color, and what it is', () => {
  assert.deepEqual(names(piece('505™ Regular Fit Jeans', 'Levi’s', { typed: false, color: '#8ba6c6' })), ['Levi’s Mid Blue 505 Regular Fit Jeans']);
  assert.deepEqual(names(piece('Air Force 1 ’07', 'Nike', { typed: false, category: 'shoes', kind: 'sneakers', color: '#ffffff' })), ['Nike White Air Force 1 ’07 Sneakers']);
  assert.deepEqual(names(piece('Men’s Harbor Shirt', 'Fernhill', { typed: false, ...shirt, color: '#ffffff' })), ['Fernhill White Harbor Shirt']);
  assert.deepEqual(names(piece('Dark Jeans')), ['Dark Jeans'], 'a wash says enough about jeans');
});
test('Two pieces with one name are told apart by what a person would say', () => {
  assert.deepEqual(names(piece('Dark Navy Jeans', 'Levi’s', fit('slim through the leg')), piece('Dark Navy Jeans', 'Levi’s', fit('straight leg'))), ['Levi’s Dark Navy Slim Jeans', 'Levi’s Dark Navy Straight Jeans']);
  assert.deepEqual(names(piece('Blue Shirt', '', { ...shirt, pattern: 'striped' }), piece('Blue Shirt', '', shirt)), ['Blue Striped Shirt', 'Blue Shirt']);
  assert.deepEqual(names(piece('Blue Jeans', '', { color: '#8ba6c6' }), piece('Blue Jeans', '', { color: '#2f4368' })), ['Lighter Blue Jeans', 'Darker Blue Jeans']);
  assert.deepEqual(names(piece('White Shirt', '', { ...shirt, color: '#ffffff', profile: { fabric: 'cotton with some linen' } }), piece('White Shirt', '', { ...shirt, color: '#ffffff', profile: { fabric: 'crisp cotton poplin' } })), ['White Linen Shirt', 'White Poplin Shirt'], 'what both have says nothing');
  assert.equal(names(piece('Dark Navy Jeans', '', fit('not slim, relaxed')), piece('Dark Navy Jeans', '', fit('slim')))[0], 'Dark Navy Relaxed Jeans');
});
test('With nothing to tell them apart, the later one gets a number, and keeps it', () => {
  const a = piece('White T-Shirt', '', { category: 'top', kind: 'tee' }), b = { ...a, id: 'later', added: '2026-12-09' };
  assert.deepEqual([...nameAll([a, b])], [[a.id, 'White T-Shirt'], ['later', 'White T-Shirt 2']]); assert.equal(nameAll([b, a]).get('later'), 'White T-Shirt 2');
});
test('No two are alike in a full closet, whatever is in it', () => {
  const kinds = [['top', 'tee', 'T-Shirt'], ['top', 'shirt', 'Shirt'], ['bottom', 'jeans', 'Jeans']], list = [];
  for (let k = 0; k < 300; k++) { const [category, kind, noun] = kinds[k % 3]; list.push(piece(`${['Navy', 'White', 'Navy Slim'][k % 4] || 'Blue'} ${noun}`, ['', 'Acme', 'Acmé', 'Levi’s'][k % 5] || '', { category, kind, id: `c${k}`, pattern: ['', 'striped'][k % 7] || '', ...fit(['slim', 'relaxed', ''][k % 11] || '') })); }
  const got = names(...list); assert.equal(got.length, 300); assert.equal(new Set(got.map(x => x.toLowerCase())).size, 300);
});
test('A name the user typed is shown exactly as it is, and other pieces make way for it', () => {
  assert.deepEqual(names(piece('dad’s old jacket', 'Carhartt')), ['dad’s old jacket']); assert.deepEqual(names(piece('Dark Navy Jeans', 'Levi’s', { typed: true })), ['Dark Navy Jeans']);
  assert.deepEqual(names(piece('Dark Navy Jeans', 'Levi’s', { mine: ['name'] })), ['Dark Navy Jeans']);
  assert.deepEqual(names(piece('Dark Navy Jeans', 'Levi’s'), piece('Levi’s Dark Navy Jeans', '', { typed: true })), ['Levi’s Dark Navy Jeans 2', 'Levi’s Dark Navy Jeans']);
});
test('From before names were marked, only one that reads like Gemini’s is changed', () => {
  for (const name of ['My Navy Jeans', 'Navy jeans', 'Date Night', 'Jeans', 'Mum’s Blue Jeans', 'Blue Jeans From Rome']) assert.ok(isTyped(piece(name)), name);
  for (const name of ['Dark Navy Jeans', 'White Oxford Shirt', 'Light Wash Jeans', 'Slim Indigo Jeans', 'Gray Knit', 'Navy Half-Zip', 'Pale Pink Oxford', 'Brown Suede Chukkas', 'Denim Shirt', 'Dark-Wash Jeans', 'Greige Coat']) assert.ok(!isTyped(piece(name)), name);
  assert.ok(SAMPLES.every(isTyped)); assert.deepEqual([...nameAll(SAMPLES).values()], SAMPLES.map(s => s.name));
});
test('Odd records don’t stop it', () => {
  const got = names(piece('', '', { typed: false }), piece('🧥', '+++', { typed: false }), piece('リネンシャツ', '無印良品', { typed: false, ...shirt, color: '#ffffff' }), piece('Navy Jeans', '   '), piece('Blue Jeans', '', { profile: 'x' }), piece('Blue Jeans', '', { profile: { fit: 7 } }));
  assert.equal(new Set(got).size, got.length); assert.ok(got.every(Boolean)); assert.equal(got[2], '無印良品 White リネンシャツ Shirt');
});
test('Correcting the color or the type corrects the name', () => {
  assert.equal(corrected(piece('White Oxford Shirt', '', { ...shirt, color: '#253253' }), { color: '#f4f4f1' }), 'Navy Oxford Shirt'); assert.equal(corrected(piece('Dark Navy Jeans', '', { kind: 'trousers' }), { kind: true }), 'Dark Navy Trousers');
  assert.equal(corrected(piece('Dark Navy Jeans', '', { color: '#25335a' }), { color: '#22304f' }), 'Dark Navy Jeans', 'still navy'); for (const name of ['Blue and White Striped Shirt', 'Black/White Check Shirt', 'Blue White Striped Shirt']) assert.equal(corrected(piece(name, '', { ...shirt, color: '#6d2332' }), { color: '#9bb8dc' }), name);
  assert.equal(corrected(piece('Light Blue Shirt', '', { ...shirt, color: '#2050c0' }), { color: '#a9c8f0' }), 'Blue Shirt'); assert.equal(corrected(piece('Navy Crew Neck Sweater', '', { category: 'top', kind: 'hoodie' }), { kind: true }), 'Navy Crew Neck Hoodie');
});
test('A brand that is also a kind of clothing, and a name that begins with part of its brand', () => {
  assert.deepEqual(names(piece('Navy Polo Shirt', 'Polo', shirt)), ['Polo Navy Polo Shirt']); assert.deepEqual(names(piece('Ralph Lauren Mesh Polo', 'Polo Ralph Lauren', { typed: false, category: 'top', kind: 'polo', color: '#253253' })), ['Polo Ralph Lauren Navy Mesh Polo']);
  assert.deepEqual(names(piece('Brown Suede Chukkas', 'Clarks', { typed: false, category: 'shoes', kind: 'boots' })), ['Clarks Brown Suede Chukkas']);
});
test('The sheet knows when the brand was already said', () => { assert.ok(saysBrand('Levis Dark Navy Jeans', 'Levi’s')); assert.ok(!saysBrand('Dark Navy Jeans', 'Levi’s')); assert.ok(!saysBrand('Jeans', '')); });
test('A name that is too long loses its middle, never its type', () => {
  const l = shorter('Abercrombie & Fitch Dark Navy Slim Jeans'); assert.equal(l[1], 'Abercrombie… Dark Navy Slim Jeans'); assert.ok(l.every(t => t.endsWith('Jeans'))); assert.equal(l.at(-1), 'Jeans');
  assert.ok(shorter('Slim Chino in Stone Heather').every(t => /Chino/.test(t))); assert.deepEqual(shorter('Jeans'), []);
});
