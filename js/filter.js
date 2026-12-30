// Closet filters by category, brand and color. Pure functions.
import { FAMILIES, colorFamily } from './color.js';

// One key per brand however it was typed: "J. Crew" and "j crew", "Hermès" and "Hermes". Other scripts keep their marks.
export function brandKey(name) {
  const text = String(name ?? '').trim().toLowerCase();
  return text.replace(/[™℠]/g, '').normalize('NFKD').replace(/[\u0300-\u036f]/g, '').normalize('NFC').replace(/[^\p{L}\p{M}\p{N}]/gu, '') || text;
}

export function filterCloset(items, { category = 'all', brands = [], colors = [] } = {}) {
  return items.filter(i => (category === 'all' || i.category === category)
    && (!brands.length || brands.includes(brandKey(i.brand)))
    && (!colors.length || colors.includes(colorFamily(i.color))));
}

const tally = (list, key) => list.reduce((m, i) => m.set(key(i), (m.get(key(i)) || 0) + 1), new Map());

// The usual spelling of a brand. When two are as common, the one with its accents, because people leave them out more often than they add them.
const marks = n => n.normalize('NFD').replace(/[^\u0300-\u036f]/g, '').length;
export const spelling = list => [...tally(list, n => n)].reduce((a, b) => b[1] > a[1] || b[1] === a[1] && marks(b[0]) > marks(a[0]) ? b : a)[0];

// Counts follow the other filters, not this list, so each one says what adding that choice would show.
export function brandOptions(items, { category, brands = [], colors } = {}) {
  const counts = tally(filterCloset(items, { category, colors }), i => brandKey(i.brand)), spellings = new Map();
  for (const i of items) { const k = brandKey(i.brand); spellings.set(k, [...(spellings.get(k) || []), String(i.brand ?? '').trim()]); }
  for (const k of brands) if (!spellings.has(k)) spellings.set(k, [k]);
  const named = [...spellings].filter(([k]) => k).map(([key, list]) => ({ key, name: spelling(list), count: counts.get(key) || 0 }))
    .sort((a, b) => a.name.localeCompare(b.name));
  const none = spellings.has('') && (named.length || brands.includes(''));
  return none ? [...named, { key: '', name: 'No brand', count: counts.get('') || 0 }] : named;
}

export function colorOptions(items, { category, brands, colors = [] } = {}) {
  const counts = tally(filterCloset(items, { category, brands }), i => colorFamily(i.color)), have = new Set([...items.map(i => colorFamily(i.color)), ...colors]);
  return FAMILIES.filter(f => have.has(f.id)).map(f => ({ ...f, count: counts.get(f.id) || 0 }));
}
