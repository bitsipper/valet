// Finding things in the closet: groups by type, filters by category, brand, color and warmth, and search. Pure functions.
import { FAMILIES, colorFamily, colorName } from './color.js';
import { KINDS } from './art.js';
import { waiting } from './pick.js';

// One key per brand however it was typed: "J. Crew" and "j crew", "Hermès" and "Hermes". Other scripts keep their marks.
export function brandKey(name) {
  const text = String(name ?? '').trim().toLowerCase();
  return text.replace(/[™℠]/g, '').normalize('NFKD').replace(/[\u0300-\u036f]/g, '').normalize('NFC').replace(/[^\p{L}\p{M}\p{N}]/gu, '') || text;
}

// Warmth as a person would ask for it. On a piece it runs from 1 (airy) to 5 (heavy). Above 75 degrees the outfits stop at 2 as well.
export const WARMTHS = [{ id: 'hot', name: 'Hot Days', has: [1, 2] }, { id: 'mild', name: 'Mild Days', has: [3] }, { id: 'cold', name: 'Cold Days', has: [4, 5] }];
const warmthOf = i => waiting(i) ? '' : WARMTHS.find(w => w.has.includes(+i.warmth))?.id || ''; // until its type is known, a piece has a made-up warmth

export function filterCloset(items, { category = 'all', brands = [], colors = [], warmths = [] } = {}) {
  return items.filter(i => (category === 'all' || i.category === category)
    && (!brands.length || brands.includes(brandKey(i.brand)))
    && (!colors.length || colors.includes(colorFamily(i.color)))
    && (!warmths.length || warmths.includes(warmthOf(i))));
}

const tally = (list, key) => list.reduce((m, i) => m.set(key(i), (m.get(key(i)) || 0) + 1), new Map());

// The usual spelling of a brand. When two are as common, the one with its accents, because people leave them out more often than they add them.
const marks = n => n.normalize('NFD').replace(/[^\u0300-\u036f]/g, '').length;
export const spelling = list => [...tally(list, n => n)].reduce((a, b) => b[1] > a[1] || b[1] === a[1] && marks(b[0]) > marks(a[0]) ? b : a)[0];

// Counts follow the other filters, not this list, so each one says what adding that choice would show.
export function brandOptions(items, { category, brands = [], colors, warmths } = {}) {
  const counts = tally(filterCloset(items, { category, colors, warmths }), i => brandKey(i.brand)), spellings = new Map();
  for (const i of items) { const k = brandKey(i.brand); spellings.set(k, [...(spellings.get(k) || []), String(i.brand ?? '').trim()]); }
  for (const k of brands) if (!spellings.has(k)) spellings.set(k, [k]);
  const named = [...spellings].filter(([k]) => k).map(([key, list]) => ({ key, name: spelling(list), count: counts.get(key) || 0 }))
    .sort((a, b) => a.name.localeCompare(b.name));
  const none = spellings.has('') && (named.length || brands.includes(''));
  return none ? [...named, { key: '', name: 'No brand', count: counts.get('') || 0 }] : named;
}

export function colorOptions(items, { category, brands, colors = [], warmths } = {}) {
  const counts = tally(filterCloset(items, { category, brands, warmths }), i => colorFamily(i.color)), have = new Set([...items.map(i => colorFamily(i.color)), ...colors]);
  return FAMILIES.filter(f => have.has(f.id)).map(f => ({ ...f, count: counts.get(f.id) || 0 }));
}

export function warmthOptions(items, { category, brands, colors } = {}) {
  const counts = tally(filterCloset(items, { category, brands, colors }), warmthOf);
  return WARMTHS.map(({ id, name }) => ({ id, name, count: counts.get(id) || 0 }));
}

// The heading over each type. "Sweatshirts" because the type `hoodie` holds the ones without a hood too.
const HEADINGS = { tee: 'T-shirts', polo: 'Polos', shirt: 'Shirts', knit: 'Sweaters', hoodie: 'Sweatshirts', jacket: 'Jackets', blazer: 'Blazers', coat: 'Coats', trousers: 'Trousers', jeans: 'Jeans', shorts: 'Shorts', sneakers: 'Sneakers', loafers: 'Loafers', boots: 'Boots' };
// The closet by type, from tops down to shoes like the category filter, light before warm. Pieces keep the order they came in, and types
// with none are left out. Pieces whose type isn't known yet come first, because they are new or need a look.
export function groupByType(items) {
  const groups = [{ key: '', category: '', name: 'No type yet', items: items.filter(waiting) }], known = items.filter(i => !waiting(i));
  for (const category in KINDS) for (const key in KINDS[category]) groups.push({ key, category, name: HEADINGS[key], items: known.filter(i => i.category === category && i.kind === key) });
  return groups.filter(g => g.items.length);
}

/* Search */
const SAME = ['gray grey', 'sweater jumper pullover', 'trousers pants slacks', 'sneakers trainers', 'tee tshirt', 'blazer sportcoat', 'checked check checks plaid', 'striped stripe stripes'].map(g => g.split(' '));
const ALSO = { jeans: 'denim pants', navy: 'blue dark', top: 'tops', layer: 'layers outerwear', bottom: 'bottoms', shoes: 'shoes' }; // true as well, but not what someone typing it means first
const fold = text => brandKey(text.replace(/ß/g, 'ss').replace(/[øØ]/g, 'o').replace(/[æÆ]/g, 'ae').replace(/[łŁ]/g, 'l')); // letters that don't come apart into a letter and its mark
const bits = text => String(text ?? '').split(/\s+/).filter(t => /[\p{L}\p{N}]/u.test(t));
const parts = text => bits(text.replace(/['’‘`]/g, '').replace(/[^\p{L}\p{M}\p{N}]+/gu, ' ')).map(fold);
const known = text => bits(String(text ?? '').replace(/\b(not?|never|without)\s+\S+/gi, '')).filter(w => w.length > 2 && !/^(and|with|the|for)$/i.test(w)).join(' '); // "Cotton, no stretch" isn't stretchy

// Every word a piece can be found by, and how much it says about it. Kept until the piece or its name changes, so typing stays fast.
const read = new WeakMap();
function wordsOf(i, name) {
  const was = read.get(i); if (was && was.name === name) return was.words;
  const words = collect(i, name); read.set(i, { name, words }); return words;
}
function collect(i, name) {
  const out = new Map(), add = (weight, list) => { for (const w of list) for (const same of SAME.find(g => g.includes(w)) || [w]) if (!(out.get(same) >= weight)) out.set(same, weight); };
  const text = t => [...bits(t).map(fold), ...parts(String(t ?? ''))]; // "T-Shirt" is found by "tshirt", "t" and "shirt"
  add(3, [...text(name), ...text(i.brand), brandKey(i.brand)].filter(Boolean));
  if (waiting(i)) return out; // the rest is made up until it was looked at
  const family = colorFamily(i.color);
  add(4, bits(`${i.kind} ${KINDS[i.category]?.[i.kind] || ''} ${HEADINGS[i.kind] || ''}`).map(fold));
  add(2, bits(`${family} ${colorName(i.color)} ${i.pattern && i.pattern !== 'other' ? i.pattern : ''}`));
  for (const w of bits(`${ALSO[i.kind] || ''} ${ALSO[family] || ''} ${ALSO[i.category] || ''}`)) if (!out.has(w)) out.set(w, 1); // as they are: jeans are pants, but nobody calls them trousers
  add(1, [...text(known(i.profile?.fabric)), ...text(known(i.profile?.fit))]);
  return out;
}
// 0 when nothing fits. A whole word counts more than the beginning of one, and "sweaters" finds "sweater".
function hit(words, token) {
  let best = 0; const one = token.length > 3 && token.endsWith('s') ? token.slice(0, -1) : token;
  for (const [w, weight] of words) if (w.startsWith(token) || w === one) best = Math.max(best, weight + (w === token || w === one ? 0.5 : 0));
  return best;
}
// Pieces that fit every word typed, the best first, and otherwise in the order given. `nameOf` is what a piece is called on screen.
export function searchCloset(items, query, nameOf = i => i.name) {
  const tokens = bits(String(query ?? '').replace(/\bt[\s-]+shirt/gi, 'tshirt')).map(t => [fold(t), parts(t)]);
  if (!tokens.length) return [...items];
  const scored = items.map(i => { const words = wordsOf(i, nameOf(i)); return { i, score: tokens.reduce((sum, [whole, split]) => { const s = hit(words, whole) || Math.min(...split.map(p => hit(words, p))); return sum && s && sum + s; }, 1) }; });
  return scored.filter(s => s.score).sort((a, b) => b.score - a.score).map(s => s.i);
}
