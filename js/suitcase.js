// The suitcase: which pieces are at home, on the road or in the wash. Pure functions.
//
// A trip: place, city (name, region, lat, lon) or none, start, days, type, plans (one per day: { plan, evening }), weather ({ at, days }),
// looks ({ date, plan, ids, mine }), ids (all that goes in the bag), extra and out (added and refused by the user), packed (what is ticked),
// in (when the bag was confirmed), again (worn tops may repeat), set (layer and shoes while away), home (when it was unpacked) and off (never went).
import { fits, packTrip, score, wantsLayer } from './engine.js';
import { addDays, daysBetween, saneCity } from './weather.js';

export const TYPES = { business: { days: 3, plan: 'work', evenings: 0 }, leisure: { days: 4, plan: 'casual', evenings: 1 } };
export const plansFor = (type, days) => Array.from({ length: days }, (_, n) => ({ plan: TYPES[type]?.plan || 'casual', evening: n < (TYPES[type]?.evenings || 0) }));
const ids = v => Array.isArray(v) ? v.filter(x => typeof x === 'string') : [], num = (v, d) => Number.isFinite(+v) && v !== null && v !== '' ? +v : d;
const DAY = /^\d{4}-\d\d-\d\d$/;

// Trips can come from a backup file, another phone, or a time before there were suitcases.
export function saneTrip(t) {
  const days = Math.max(1, Math.min(30, Math.round(num(t?.days, 1)))), start = DAY.test(t?.start) ? t.start : '2026-01-01', plan = p => ['work', 'casual'].includes(p) ? p : 'casual';
  const given = Array.isArray(t?.plans) ? t.plans : Array.from({ length: days }, (_, n) => ({ plan: n < num(t?.work, 0) ? 'work' : 'casual', evening: n < num(t?.evenings, 0) }));
  const w = {}; for (const [k, d] of Object.entries(t?.weather?.days && typeof t.weather.days === 'object' ? t.weather.days : {})) if (DAY.test(k) && Number.isFinite(d?.temp)) w[k] = { temp: Math.round(d.temp), rain: Math.max(0, Math.min(100, num(d.rain, 0))), ...(d.usual && { usual: true }), ...(d.hand && { hand: true }) };
  return {
    ...t, place: String(t?.place ?? 'Trip'), start, days, temp: Math.round(num(t?.temp, 55)), shoes: Math.max(0, Math.min(3, num(t?.shoes, 2))), type: Object.hasOwn(TYPES, t?.type) ? t.type : num(t?.work, 0) ? 'business' : 'leisure',
    city: saneCity(t?.city),
    plans: Array.from({ length: days }, (_, n) => ({ plan: plan(given[n]?.plan ?? given.at(-1)?.plan), evening: !!given[n]?.evening })), weather: { at: num(t?.weather?.at, 0), days: w },
    looks: (Array.isArray(t?.looks) ? t.looks : []).filter(l => l && DAY.test(l.date) && daysBetween(start, l.date) >= 0 && daysBetween(start, l.date) < days).map(l => ({ ...l, plan: ['work', 'casual', 'evening'].includes(l.plan) ? l.plan : 'casual', ids: ids(l.ids) })), ids: ids(t?.ids), set: { ...(['auto', 'on', 'off'].includes(t?.set?.layer) && { layer: t.set.layer }), ...(['on', 'off'].includes(t?.set?.shoes) && { shoes: t.set.shoes }) }, extra: ids(t?.extra), out: ids(t?.out), packed: t?.packed && typeof t.packed === 'object' ? t.packed : {}, seed: Math.round(num(t?.seed, 0)), moved: ids(t?.moved).filter(d => DAY.test(d)),
  };
}
export const lastDay = t => addDays(t.start, t.days - 1);
export const tempOn = (t, day) => t.weather.days[day]?.temp ?? t.temp;
export const inside = t => t.in ? t.ids.filter(id => t.packed[id]) : [];
// The trip that a day belongs to. When two overlap, the one that began last.
export const underway = (trips, day) => [...trips].filter(([, t]) => !t.home && !t.off && t.start <= day && day <= lastDay(t)).sort(([, a], [, b]) => b.start.localeCompare(a.start))[0] || null;
export const backFrom = (trips, day) => [...trips].find(([, t]) => t.in && !t.home && !t.off && lastDay(t) < day) || null;
// Every piece in a confirmed suitcase that wasn't unpacked yet. It isn't at home, also on the evening before leaving.
export const onTheRoad = trips => new Set([...trips].flatMap(([, t]) => t.home || t.off ? [] : inside(t)));
export const wornIds = w => [...new Set([...ids(w?.ids), ...ids(w?.also)])]; // `also` is what was worn earlier that day, before changing for the evening
export const wornOn = (t, wears, until) => new Set([...wears].flatMap(([day, w]) => day >= t.start && day <= lastDay(t) && (!until || day < until) ? wornIds(w) : []));

// What Today may choose from on a day. A top is worn once per trip, unless the user says it can go again.
export function pool(items, trips, wears, day) {
  const u = underway(trips, day);
  if (!u?.[1].in) { const gone = onTheRoad(trips); return items.filter(i => !gone.has(i.id)); }
  const t = u[1], have = new Set(inside(t)), worn = t.again === day ? new Set() : wornOn(t, wears, day);
  return items.filter(i => have.has(i.id) && !(i.category === 'top' && worn.has(i.id)));
}
// What can go on a trip that starts on a day. A top or bottom has to come home and be washed first. A coat and shoes only have to come home.
const WASH = 2;
export function packable(items, trips, start, today, self) {
  const time = daysBetween(today, start) >= WASH, gone = new Map(); // piece: days between the end of its last trip and this one
  for (const [id, t] of trips) if (id !== self && !t.home && !t.off) for (const i of inside(t)) gone.set(i, Math.min(gone.get(i) ?? Infinity, daysBetween(lastDay(t), start)));
  return items.filter(i => !(gone.get(i.id) <= (['top', 'bottom'].includes(i.category) ? WASH : 0)) && (!i.laundry || time)).map(i => i.laundry ? { ...i, laundry: false } : i);
}

// Pieces in a trip's bag that won't be there for it: still in another suitcase, in the wash, or removed from the closet.
export const lacking = (items, trips, id, today) => { const t = trips.get(id), can = new Set(packable(items, trips, t.start, today, id).map(i => i.id)); return t.in ? [] : t.ids.filter(i => !can.has(i)); };
// The closed suitcase that some of these pieces are in, other than this trip's.
export const elsewhere = (trips, id, list) => [...trips].find(([k, o]) => k !== id && !o.home && !o.off && inside(o).some(i => list.includes(i))) || null;
// What other open bags will use around that time. Better left to them, if there is enough without it.
export const spoken = (trips, id, t) => new Set([...trips].flatMap(([k, o]) => k === id || o.home || o.off || o.in || daysBetween(lastDay(o), t.start) > WASH || daysBetween(lastDay(t), o.start) > WASH ? [] : o.ids));

const RANK = { layer: 0, top: 1, bottom: 2, shoes: 3 };
const union = (t, items) => { const by = new Map(items.map(i => [i.id, i])), all = [...new Set([...t.looks.flatMap(l => l.ids), ...t.extra, ...(t.in ? t.ids : [])])].filter(id => by.has(id)); return all.sort((a, b) => RANK[by.get(a).category] - RANK[by.get(b).category]); };
const withBag = (t, items) => ({ ...t, ids: union(t, items) });
// Plans the outfits and the smallest bag. Null when there is no top or no bottom to choose from.
export function plan(items, t, seed = 0) {
  const from = items.filter(i => !t.out.includes(i.id)), made = packTrip(from, { ...t, temps: t.plans.map((_, n) => tempOn(t, addDays(t.start, n))) }, seed);
  return made && withBag({ ...t, looks: made.looks, seed }, items);
}
const context = (t, l) => ({ temp: tempOn(t, l.date), plan: l.plan });
// The best other pieces for one place in one outfit, those already in the bag first when they are nearly as good.
export function others(items, t, n, id) {
  const look = t.looks[n], by = new Map(items.map(i => [i.id, i])), was = by.get(id), rest = look.ids.filter(x => x !== id).map(x => by.get(x)).filter(Boolean); if (!was) return [];
  const pairs = new Set(t.looks.flatMap((l, k) => l.ids.filter(x => !(k === n && x === id) && by.get(x)?.category === 'shoes'))), carry = i => i.category !== 'shoes' || pairs.has(i.id) || pairs.size < t.shoes;
  return items.filter(i => i.category === was.category && i.id !== id && !t.out.includes(i.id) && carry(i)).map(i => [i, score([...rest, i], context(t, look)) + (t.ids.includes(i.id) ? 0.8 : 0)]).sort((a, b) => b[1] - a[1]).map(([i]) => i);
}
export const swapIn = (items, t, n, id, next) => withBag({ ...t, edited: true, looks: t.looks.map((l, k) => k === n ? { ...l, mine: true, ids: l.ids.map(x => x === id ? next : x) } : l) }, items); // `mine`: the user put this outfit together
export const putIn = (items, t, id) => withBag({ ...t, edited: true, out: t.out.filter(x => x !== id), extra: [...new Set([...t.extra, id])], packed: t.in ? { ...t.packed, [id]: true } : t.packed }, items);
// Takes a piece out of the bag. Outfits that used it get the next best one. Null when one of them can't do without it.
export function takeOut(items, t, id) {
  let now = { ...t, edited: true, extra: t.extra.filter(x => x !== id), ids: t.ids.filter(x => x !== id), out: [...new Set([...t.out, id])], packed: { ...t.packed, [id]: false } }; const it = items.find(i => i.id === id);
  for (let n = 0; n < now.looks.length; n++) if (now.looks[n].ids.includes(id)) {
    const [next] = others(items, now, n, id); if (!next && ['top', 'bottom'].includes(it?.category)) return null;
    now = { ...now, looks: now.looks.map((l, k) => k === n ? { ...l, ids: next ? l.ids.map(x => x === id ? next.id : x) : l.ids.filter(x => x !== id) } : l) };
  }
  return withBag(now, items);
}
// A changed day gets new outfits. What the other days already bring is free, so the bag grows only when it has to. The other days stay as they were.
export function replan(items, t, n, change = {}) {
  const plans = t.plans.map((p, k) => k === n ? { ...p, ...change } : p), date = addDays(t.start, n), rest = t.looks.filter(l => l.date !== date), used = rest.flatMap(l => l.ids);
  const from = items.filter(i => !t.out.includes(i.id)), have = from.filter(i => t.in ? t.ids.includes(i.id) : used.includes(i.id) || t.extra.includes(i.id));
  const made = packTrip(from, { ...t, start: date, days: 1, plans: [plans[n]], temps: [tempOn(t, date)], have, used }); if (!made) return null;
  return withBag({ ...t, plans, looks: [...rest, ...made.looks].sort((a, b) => a.date.localeCompare(b.date) || (a.plan === 'evening') - (b.plan === 'evening')) }, items);
}
// One more day away, dressed from what is there.
export function stay(items, t) {
  const n = t.days, day = addDays(t.start, n), last = tempOn(t, lastDay(t)); // until its forecast is here, like the day before
  const longer = { ...t, days: n + 1, plans: [...t.plans, { plan: t.plans.at(-1).plan, evening: false }], weather: { ...t.weather, days: { ...t.weather.days, [day]: { temp: last, rain: 0 } } } }, have = new Set(inside(t));
  return replan(t.in ? items.filter(i => have.has(i.id)) : items, longer, n, {}) || longer;
}
// Tops and bottoms that were worn go to the wash. Shoes and coats come straight back, as they would at home.
export function unpack(items, t, wears) { const worn = wornOn(t, wears), all = inside(t).map(id => items.find(i => i.id === id)).filter(Boolean), wash = all.filter(i => worn.has(i.id) && ['top', 'bottom'].includes(i.category)); return { wash, back: all.filter(i => !wash.includes(i)) }; }
// Days whose weather moved so far since the outfits were chosen that they may be wrong.
const far = (a, b) => Math.abs(a - b) >= 12 || wantsLayer(a) !== wantsLayer(b) && Math.abs(a - b) >= 5;
export const shifted = (t, was) => t.looks.filter(l => far(was.days[l.date]?.temp ?? t.temp, tempOn(t, l.date))).map(l => l.date);

/* Changing a trip after it was made */
// The first and the last day that something from this suitcase was worn, or null. Those days happened, so the trip has to go on covering them.
export function wornDays(t, wears) {
  const have = new Set(inside(t)), days = [...wears].filter(([day, w]) => day >= t.start && day <= lastDay(t) && wornIds(w).some(i => have.has(i))).map(([day]) => day).sort();
  return days.length ? { first: days[0], last: days.at(-1) } : null;
}
/** Another city, leaving date, length or type for a trip. `to` holds what changes: { city, place, start, days, type, temp, weather }, with `weather` as js/weather.js gives it
 *  for the new city and days, or nothing when it couldn't be had. Returns { trip, lost, fresh }, or { why }: 'worn' when a day that was worn would fall out, 'past' when
 *  all of it would be over, 'clothes' when nothing can be packed.
 *    lost   days whose outfit the user had put together and that is gone, because the day is, or because it makes no sense there any more
 *    fresh  nobody had touched this bag, so it was packed anew from scratch, and the app may do the same with its own planBag */
export function change(owned, trips, id, to, { wears = new Map(), today }) {
  const was = trips.get(id), start = to.start || was.start, days = Math.max(1, Math.min(30, to.days || was.days)), type = to.type || was.type, city = 'city' in to ? to.city : was.city, end = addDays(start, days - 1), worn = wornDays(was, wears);
  if (worn && (start > worn.first || end < worn.last)) return { why: 'worn' };
  if (!was.in && end < today) return { why: 'past' };
  // A trip that moves takes its days along, the first stays the first. When it only grew or shrank, or something was worn, each date keeps what it had.
  const dated = !!worn || start <= was.start && end >= lastDay(was) || start >= was.start && end <= lastDay(was), old = n => { const m = dated ? daysBetween(was.start, addDays(start, n)) : n; return m >= 0 && m < was.days ? m : -1; };
  // What the user chose for a day stays. A day that was just what this type of trip begins with becomes what the new type begins with.
  const usual = plansFor(was.type, was.days), next = plansFor(type, days), wasWorn = d => !!worn && d >= worn.first && d <= worn.last && wears.has(d);
  const plans = next.map((p, n) => { const m = old(n), had = was.plans[m]; return !had ? { ...p, evening: false } : type === was.type || wasWorn(addDays(start, n)) || had.plan !== usual[m].plan || had.evening !== usual[m].evening ? had : p; });
  const moved = 'city' in to && (city?.lat !== was.city?.lat || city?.lon !== was.city?.lon) || !city && 'place' in to && to.place !== was.place, sky = {};
  for (let n = 0; n < days; n++) { const d = addDays(start, n), had = !moved && was.weather.days[d], w = had?.hand ? had : to.weather?.[d] || had; if (w) sky[d] = w; } // what was set by hand counts for that place and day
  const t = { ...was, place: to.place || (moved && city?.name) || was.place, city, start, days, type, plans, temp: Math.round(num(to.temp, was.temp)), weather: { at: to.weather ? Date.now() : moved ? 0 : was.weather.at, days: sky }, moved: [] };

  const here = new Set(inside(was)), can = new Map((was.in ? owned.filter(i => here.has(i.id)) : packable(owned, trips, start, today, id)).filter(i => !was.out.includes(i.id)).map(i => [i.id, i])), from = [...can.values()];
  const ticked = from.filter(i => was.packed[i.id]).map(i => i.id), taken = spoken(trips, id, t), free = from.filter(i => !taken.has(i.id) || was.ids.includes(i.id)), all = l => l.map(i => can.get(i)).filter(Boolean);
  const slots = plans.flatMap((p, n) => { const date = addDays(start, n), m = old(n), then = m < 0 ? '' : addDays(was.start, m); return [p.plan, ...(p.evening ? ['evening'] : [])].map(plan => ({ date, plan, then, had: then && was.looks.find(l => l.date === then && (l.plan === 'evening') === (plan === 'evening')) })); });
  const holds = s => s.had && (wasWorn(s.date) || !s.had.mine && s.had.plan === s.plan && s.had.ids.every(i => can.has(i)) && !was.moved.includes(s.then) && !far(tempOn(was, s.then), tempOn(t, s.date)));
  for (const s of slots) if (holds(s)) s.look = { ...s.had, date: s.date };
  const fresh = !was.in && !was.edited && !ticked.length && !was.looks.some(l => l.mine) && slots.some(s => !s.look), bag = fresh && plan(free, t, was.seed) || fresh && plan(from, t, was.seed); if (bag) return { trip: bag, lost: [], fresh };

  // The rest gets an outfit each, the dressiest first. What is in the bag for the other days is free, so it grows only when it has to. An outfit of the user's stays unless it is absurd there.
  const rank = ['evening', 'work', 'casual'], used = () => [...slots.flatMap(s => s.look?.ids || []), ...wornOn(was, wears)], lost = [];
  for (const s of slots.filter(s => !s.look).sort((a, b) => rank.indexOf(a.plan) - rank.indexOf(b.plan))) {
    const at = { temp: tempOn(t, s.date), plan: s.plan }, busy = used(), have = was.in ? from : all([...new Set([...busy, ...was.extra, ...ticked])]);
    const make = list => packTrip(list, { ...t, start: s.date, days: 1, plans: [{ plan: s.plan, evening: false }], temps: [at.temp], have, used: busy })?.looks[0], any = make(from), kind = free.length < from.length && make(free), best = kind && any && fits(all(kind.ids), at, all(any.ids)) ? kind : any;
    const own = s.had?.mine && s.had.ids.every(i => can.has(i)) && (!best || fits(all(s.had.ids), at, all(best.ids)));
    if (!own && !best && !was.in) return { why: 'clothes' };
    s.look = own ? { ...s.had, date: s.date, plan: s.plan } : best; if (s.had?.mine && !own) lost.push(s.then);
  }
  for (const l of was.looks) if (l.mine && !lost.includes(l.date) && !slots.some(s => s.had === l)) lost.push(l.date);
  const looks = slots.map(s => s.look).filter(Boolean), on = new Set(looks.flatMap(l => l.ids));
  return { trip: withBag({ ...t, looks, extra: [...new Set([...was.extra, ...(was.in ? [] : ticked.filter(i => !on.has(i)))])] }, owned), lost: lost.sort(), fresh: false }; // what is ticked is in the suitcase already, so it stays on the list
}
