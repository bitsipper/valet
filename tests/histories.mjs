// Made-up people and their days, through the real engine and the real day records, to test what is learned from them (js/habits.js).
import { outfits, fits } from '../js/engine.js';
import * as days from '../js/days.js';
import { addDays } from '../js/weather.js';

export function dice(seed) { let a = seed * 2654435761 >>> 0; const next = () => { a = a + 0x6d2b79f5 | 0; let t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; return { next, chance: p => next() < p, of: l => l[Math.floor(next() * l.length)], int: (a, b) => a + Math.floor(next() * (b - a + 1)) }; }
const TYPES = { top: [['tee', 1, 1, 2], ['polo', 2, 3, 3], ['shirt', 2, 3, 4], ['knit', 3, 3, 3], ['hoodie', 3, 1, 1]], bottom: [['trousers', 2, 3, 4], ['jeans', 3, 2, 2], ['shorts', 1, 1, 2]], layer: [['jacket', 3, 2, 3], ['blazer', 3, 4, 5], ['coat', 5, 4, 4]], shoes: [['sneakers', 2, 2, 2], ['loafers', 2, 4, 4], ['boots', 4, 3, 3]] };
const COLORS = ['#f4f4f1', '#232326', '#22304f', '#3b3d42', '#9a9da1', '#b98d5a', '#64683f', '#6d2332', '#cfc3a9', '#4f7fbd', '#6d4128', '#2f5141'];
export function closet(seed, size = 28) {
  const r = dice(seed + 7919), share = { top: 0.42, bottom: 0.24, layer: 0.16, shoes: 0.18 };
  return Object.entries(share).flatMap(([category, s]) => Array.from({ length: Math.max(2, Math.round(size * s)) }, (_, n) => { const [kind, warmth, lo, hi] = n < 2 ? TYPES[category][n * 2 % 3] : r.of(TYPES[category]); return { id: `${category}${n}`, name: `${category} ${n}`, category, kind, color: r.of(COLORS), pattern: '', warmth: Math.max(1, Math.min(5, warmth + (r.chance(0.25) ? r.of([-1, 1]) : 0))), formality: r.int(lo, hi) }; }));
}

/**
 * Lives some days. `who`:
 *   accept    the share of days on which the suggestion is worn as it is
 *   shuffle   of the other days, the share where another outfit is shuffled to. The rest swap
 *   parts     how many places in the outfit are swapped on such a day
 *   next      swaps to the neighbor in the closet's order, as a lazy finger would, instead of to any piece
 *   wild      also to pieces that make no sense for the day
 *   taste     (piece, { group, temp }) => true for pieces they are after, and `keen` how often they get their way
 *   reasons   the share of swaps that get an honest reason, `log` the share of days that are logged, `trips` whether they travel, `habits` what Valet has learned by then
 */
export function live(items, seed, count, { accept = 0.5, shuffle = 0.3, parts = 1, next = false, wild = false, taste, keen = 0.75, cats, reasons = 0.3, log = 0.9, start = '2027-02-01', temp = 58, trips = false, only, habits } = {}) {
  const r = dice(seed), records = [], wears = [], last = {}, by = new Map(items.map(i => [i.id, i])); let bag = null, warm = temp;
  for (let n = 0; n < count; n++) {
    const day = addDays(start, n), week = new Date(`${day}T12:00:00Z`).getUTCDay(), plan = only || (week % 6 ? 'work' : r.chance(0.3) ? 'evening' : 'casual'), group = plan === 'work' ? 'work' : 'leisure'; warm += (temp - warm) * 0.15 + (r.next() - 0.5) * 14; const now = Math.round(warm);
    if (trips && n % 25 === 12) bag = { id: `t${n}`, until: n + 4, has: new Set(['top', 'bottom', 'layer', 'shoes'].flatMap(c => { const l = items.filter(i => i.category === c), out = []; while (out.length < Math.min(l.length, { top: 6, bottom: 3, layer: 2, shoes: 2 }[c])) { const i = r.of(l); if (!out.includes(i)) out.push(i); } return out.map(i => i.id); })), worn: new Set() }; if (bag && n >= bag.until) bag = null;
    const had = items.filter(i => bag ? bag.has.has(i.id) && !(i.category === 'top' && bag.worn.has(i.id)) : !(i.category === 'top' && last[i.id] && addDays(last[i.id], 3) > day)), ctx = { temp: now, plan, today: day, lastWorn: { ...last } }, queue = outfits(had, { ...ctx, ...(habits && { habits: habits(records, wears, day) }) }); if (!queue.length) continue;
    let at = Date.parse(`${day}T07:00:00Z`), d = days.saneDay({}, day), on = queue[0], from = { by: 'rules', n: 1 }; const see = { place: bag ? { id: bag.id, type: 'business' } : 'home', temp: now, rain: 0, hand: false, had: had.map(i => i.id) }, show = () => { d = days.saw(d, { at: ++at, ...from, plan, temp: now, ids: on.map(i => i.id) }, see); };
    show(); const after = p => taste?.(p, { group, temp: now }), want = !!taste && r.chance(keen), good = pieces => fits(pieces, ctx, queue[0]);
    if (taste) { // one choice a day: they get what they are after, or the other thing, whatever was suggested
      const cat = r.of(cats), was = on.find(i => i.category === cat), l = was && had.filter(i => i.category === cat && !!after(i) === want && good(on.map(p => p === was ? i : p)));
      if (was && !!after(was) !== want && l.length) swap(was, r.of(l));
    } else if (!r.chance(accept)) {
      if (r.chance(shuffle)) for (let k = 1 + Math.floor(-Math.log(r.next()) * 1.5), q = 1; q <= k && q < queue.length; q++) { on = queue[q]; from = { by: 'rules', n: q + 1 }; d = days.shuffled(d, plan); show(); }
      else for (const cat of ['layer', 'top', 'bottom', 'shoes'].sort(() => r.next() - 0.5).slice(0, parts)) { const was = on.find(i => i.category === cat), all = had.filter(i => i.category === cat), l = was && all.filter(i => i !== was && (wild || good(on.map(p => p === was ? i : p)))); if (l?.length) swap(was, next ? l.find(i => all.indexOf(i) > all.indexOf(was)) || l[0] : r.of(l)); }
    }
    function swap(was, to) { on = on.map(p => p === was ? to : p); from = { by: 'user' }; const s = { at: ++at, plan, cat: was.category, from: was.id, to: to.id }, why = days.doubts(was, to); d = days.swapped(d, s); if (why.length && r.chance(reasons)) d = days.because(d, s.at, r.of(why)); show(); }
    if (r.chance(log)) { const w = { ids: on.map(i => i.id), plan, at: day }; wears.push([day, w]); d = days.wore(d, w, { at: ++at, ...from }); for (const i of on) { last[i.id] = day; bag?.worn.add(i.id); } }
    records.push([days.partId(day, 'phone'), days.fitted(d)]);
  }
  return { records, wears, by, today: addDays(start, count) };
}
