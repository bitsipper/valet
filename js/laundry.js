// Laundry by itself: which pieces are in the wash because they were worn often enough. Pure functions, shared by the phone and the server function, so the
// morning pick knows at 4 AM what the phone will show at 7.
//
// Nothing is stored for it. It follows from what was logged as worn, so Undo, a late "Worn yesterday?" and a second phone all come out right without anybody
// putting them right. What is stored, on the piece: `laundry`, which the user or an unpacked suitcase set and which holds until someone brings it back, and
// `clean`, the moment it last came back. Wears before that moment no longer count.
//
// The user's settings are the record `laundry`: { since, off, after }. `since` is the day the counting began: without it nothing goes by itself, or the first
// start of this version would send half the closet to the wash. `after` holds the numbers the user changed, by type. 0 is never. `fresh`: this phone began by
// itself, maybe before it had read the account, so what the account holds comes first, see joined().
import { onTheRoad, wornIds } from './suitcase.js';
import { addDays } from './weather.js';

// Wears after which a type goes. What isn't here never does: coats, jackets, blazers and shoes.
export const AFTER = { tee: 1, polo: 1, shirt: 1, knit: 3, hoodie: 3, trousers: 5, jeans: 5, shorts: 5 }, MOST = 10;
export const LOOK = 180; // days back that count, on the phone as on the server, which reads no more of them
const DAY = /^\d{4}-\d\d-\d\d$/;

export function saneLaundry(v) {
  const after = Object.fromEntries(Object.keys(AFTER).flatMap(k => Number.isInteger(v?.after?.[k]) && v.after[k] >= 0 && v.after[k] <= MOST ? [[k, v.after[k]]] : []));
  return { since: DAY.test(v?.since) ? v.since : '', off: v?.off === true, after };
}
/** This phone's settings, still to be sent, and the account's. What the user changed here holds, and the rest is the account's when this phone had only just begun. */
export const joined = (mine, other) => !mine?.fresh || !DAY.test(other?.since) ? mine : { ...other, ...('off' in mine && { off: mine.off }), ...((mine.after || other.after) && { after: { ...other.after, ...mine.after } }) };
/** After how many wears a piece goes by itself. 0 when it never does. */
export const limit = (item, rule) => rule.since && !rule.off && Object.hasOwn(AFTER, item.kind) ? rule.after[item.kind] ?? AFTER[item.kind] : 0;

/** How often each piece was worn since it was last clean, on how many days, up to and including `day`: Map of id to { n, last }. */
export function worn(items, wears, rule, day) {
  const by = new Map([...items].map(i => [i.id, i])), from = [rule.since, addDays(day, -LOOK)].sort().at(-1), out = new Map();
  for (const [d, w] of wears) if (d >= from && d <= day) for (const id of wornIds(w)) { // twice on one day is one wear
    const i = by.get(id), back = Date.parse(i?.clean), at = Date.parse(w.at); if (!i || back && (at ? at <= back : d <= String(i.clean).slice(0, 10))) continue;
    const was = out.get(id); out.set(id, { n: (was?.n || 0) + 1, last: was && was.last > d ? was.last : d });
  }
  return out;
}
/** What is in the wash by itself on a day: Map of id to { n, last }. It goes the day after its last wear, so an outfit that was logged today stays. A suitcase has rules of its own. */
export function soiled(items, trips, wears, rule, day) {
  if (!rule.since || rule.off) return new Map(); const all = [...items], away = onTheRoad(trips), count = worn(all, wears, rule, day), out = new Map();
  for (const i of all) { const c = count.get(i.id), most = limit(i, rule); if (c && most && c.n >= most && c.last < day && !away.has(i.id)) out.set(i.id, c); }
  return out;
}
/** The pieces as they are on a day: `laundry` is also true for what went by itself. */
export const laundered = (items, trips, wears, rule, day) => { const by = soiled(items, trips, wears, rule, day); return by.size ? items.map(i => by.has(i.id) && !i.laundry ? { ...i, laundry: true } : i) : items; };
/** A piece that comes back, for whatever reason. The count starts again. */
export const back = (item, now) => ({ ...item, laundry: false, clean: new Date(now).toISOString() });
