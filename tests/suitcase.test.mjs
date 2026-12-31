// The suitcase without a screen: weather by city, packing for each day's weather, and where every piece is.
import test from 'node:test';
import assert from 'node:assert/strict';
import { SAMPLES } from '../js/samples.js';
import * as bag from '../js/suitcase.js';
import { byDay, cityWeather, findCity, addDays, daysBetween, apartKm } from '../js/weather.js';

const items = SAMPLES, cat = id => items.find(i => i.id === id).category, tops = t => t.looks.map(l => l.ids.find(i => cat(i) === 'top'));
const base = (over = {}) => bag.saneTrip({ place: 'Denver', start: '2027-01-05', days: 3, type: 'business', plans: bag.plansFor('business', over.days || 3), temp: 55, shoes: 2, ...over });
const days = (start, temps) => ({ at: 1, days: Object.fromEntries(temps.map((temp, n) => [addDays(start, n), { temp, rain: 0 }])) });
const packed = (t, more = {}) => ({ ...t, in: '2027-01-04T20:00:00Z', packed: Object.fromEntries(t.ids.map(i => [i, true])), ...more });
const net = answer => { const real = globalThis.fetch, seen = []; globalThis.fetch = async url => { const u = new URL(url); seen.push(u); const a = answer(u); if (a instanceof Error) throw a; return { ok: true, json: async () => a }; }; return { seen, done: () => { globalThis.fetch = real; } }; };
const hours = (from, to, temp) => { const time = [], apparent_temperature = [], precipitation_probability = []; for (let d = from; d <= to; d = addDays(d, 1)) for (let h = 0; h < 24; h++) { time.push(`${d}T${String(h).padStart(2, '0')}:00`); apparent_temperature.push(h < 8 || h > 20 ? -40 : temp(d)); precipitation_probability.push(h === 3 ? 100 : h === 15 ? 60 : 0); } return { hourly: { time, apparent_temperature, precipitation_probability } }; };

test('A day’s weather is what it feels like from 8 AM to 8 PM, with the highest chance of rain in those hours', () => {
  assert.deepEqual(byDay(hours('2027-01-05', '2027-01-06', d => d.endsWith('5') ? 40 : 61).hourly), { '2027-01-05': { temp: 40, rain: 60 }, '2027-01-06': { temp: 61, rain: 60 } });
  assert.deepEqual(byDay(null), {}); assert.deepEqual(byDay({ time: ['2027-01-05T12:00'], apparent_temperature: [null] }), {});
});
test('Days within the forecast come from it, and days beyond it say that they are what is usual', async () => {
  const n = net(u => hours(u.searchParams.get('start_date'), u.searchParams.get('end_date'), () => u.hostname.startsWith('archive') ? 30 : 50));
  try {
    const w = await cityWeather({ lat: 39.74, lon: -104.98 }, '2027-01-12', 5, '2026-12-29');
    assert.deepEqual(Object.values(w).map(d => [d.temp, !!d.usual]), [[50, false], [50, false], [30, true], [30, true], [30, true]]);
    const f = n.seen.find(u => u.hostname === 'api.open-meteo.com').searchParams; assert.deepEqual([f.get('start_date'), f.get('end_date')], ['2027-01-12', '2027-01-13']); // today and 15 days
    assert.deepEqual(n.seen.filter(u => u.hostname.startsWith('archive')).map(u => u.searchParams.get('start_date')).sort(), ['2024-01-12', '2025-01-12', '2026-01-12']);
  } finally { n.done(); }
});
test('Leap days, clock changes and the turn of the year don’t shift a trip', () => {
  assert.equal(addDays('2026-12-30', 3), '2027-01-02'); assert.equal(addDays('2028-02-28', 1), '2028-02-29'); assert.equal(daysBetween('2027-03-13', '2027-03-15'), 2); assert.equal(daysBetween('2026-10-31', '2026-11-02'), 2); assert.equal(addDays('2026-11-01', 1), '2026-11-02');
});
test('City names are checked before use, and the service isn’t asked for one letter', async () => {
  const n = net(() => ({ results: [{ name: 'Denver', admin1: 'Colorado', country: 'United States', country_code: 'US', latitude: 39.7392, longitude: -104.9847 }, { name: 'No place' }, null] }));
  try { assert.deepEqual(await findCity('D'), []); assert.equal(n.seen.length, 0); assert.deepEqual(await findCity('Denver'), [{ name: 'Denver', region: 'Colorado', lat: 39.74, lon: -104.98 }]); } finally { n.done(); }
  assert.ok(Math.abs(apartKm({ lat: 41.98, lon: -87.8 }, { lat: 39.74, lon: -104.98 }) - 1460) < 30);
});
test('Each day is dressed for its own weather and plan', () => {
  const t = bag.plan(items, base({ weather: days('2027-01-05', [30, 80, 55]), plans: [{ plan: 'work', evening: false }, { plan: 'casual', evening: true }, { plan: 'work', evening: false }] }));
  assert.deepEqual(t.looks.map(l => l.plan), ['work', 'casual', 'evening', 'work']); assert.deepEqual(t.looks.map(l => l.ids.some(i => cat(i) === 'layer')), [true, false, false, true]);
  assert.deepEqual([...t.ids].sort(), [...new Set(t.looks.flatMap(l => l.ids))].sort());
});
test('A business trip fits a carry-on: two pairs of shoes at most, and no top twice', () => {
  for (const temp of [20, 45, 60, 85]) for (let seed = 0; seed < 4; seed++) for (const n of [1, 3, 5]) {
    const t = bag.plan(items, base({ days: n, temp }), seed), count = c => t.ids.filter(i => cat(i) === c).length;
    assert.ok(count('shoes') <= 2 && count('bottom') <= 2, `${temp} ${n}`); if (n <= 3) assert.equal(new Set(tops(t)).size, n);
  }
});
test('On the road only the suitcase counts, and a top that was worn doesn’t come back', () => {
  const t = packed(bag.plan(items, base())), trips = new Map([['a', t]]), worn = new Map([['2027-01-05', { ids: t.looks[0].ids }]]);
  const at = (day, w = new Map()) => bag.pool(items, trips, w, day).map(i => i.id);
  assert.deepEqual(at('2027-01-05').sort(), [...t.ids].sort());
  assert.deepEqual(at('2027-01-05', worn).sort(), [...t.ids].sort(), 'what was put on today stays on');
  const next = at('2027-01-06', worn); assert.ok(!next.includes(tops(t)[0])); assert.ok(t.looks[0].ids.filter(i => cat(i) !== 'top').every(i => next.includes(i)));
  assert.ok(bag.pool(items, new Map([['a', { ...t, again: '2027-01-06' }]]), worn, '2027-01-06').some(i => i.id === tops(t)[0]));
  assert.ok(!at('2027-01-04').some(i => t.ids.includes(i)), 'the evening before, what is packed is packed'); assert.ok(!at('2027-01-09').some(i => t.ids.includes(i)), 'back, but not unpacked');
  assert.equal(bag.pool(items, new Map([['a', { ...t, home: 'x' }]]), worn, '2027-01-09').length, items.length); assert.equal(bag.pool(items, new Map([['a', { ...t, off: 'x' }]]), worn, '2027-01-06').length, items.length);
});
test('A bag nobody confirmed changes nothing, and what was left at home isn’t suggested', () => {
  const t = bag.plan(items, base()); assert.equal(bag.pool(items, new Map([['a', t]]), new Map(), '2027-01-05').length, items.length); assert.equal(bag.underway(new Map([['a', t]]), '2027-01-07')[0], 'a'); assert.equal(bag.underway(new Map([['a', t]]), '2027-01-08'), null);
  const u = packed(t); u.packed[u.ids[0]] = false; assert.ok(!bag.pool(items, new Map([['a', u]]), new Map(), '2027-01-05').some(i => i.id === u.ids[0]));
});
test('A second trip doesn’t plan on what is still away or can’t be washed in time', () => {
  const t = packed(bag.plan(items, base())), trips = new Map([['a', t]]), can = (start, today, list = items) => bag.packable(list, trips, start, today).map(i => i.id);
  const wash = t.ids.filter(i => ['top', 'bottom'].includes(cat(i))), rest = t.ids.filter(i => !wash.includes(i)); assert.ok(rest.length > 1); assert.ok(!can('2027-01-07', '2027-01-05').some(i => t.ids.includes(i)), 'still away');
  for (const d of ['2027-01-08', '2027-01-09']) { const c = can(d, '2027-01-05'); assert.ok(!c.some(i => wash.includes(i))); assert.ok(rest.every(i => c.includes(i)), 'a coat and shoes only have to come home'); } assert.equal(can('2027-01-10', '2027-01-05').length, items.length);
  const dirty = items.map((i, n) => n ? i : { ...i, laundry: true }); assert.ok(!bag.packable(dirty, new Map(), '2027-01-06', '2027-01-05').some(i => i.id === dirty[0].id)); assert.equal(bag.packable(dirty, new Map(), '2027-01-07', '2027-01-05').find(i => i.id === dirty[0].id).laundry, false);
});
test('Swapping, adding and leaving out keep every outfit whole and the bag right', () => {
  let t = bag.plan(items, base()); const whole = x => { for (const l of x.looks) { const c = l.ids.map(cat); assert.equal(c.filter(k => k === 'top').length, 1); assert.equal(c.filter(k => k === 'bottom').length, 1); assert.equal(new Set(c).size, c.length); assert.ok(l.ids.every(i => x.ids.includes(i))); } };
  const top = tops(t)[0], next = bag.others(items, t, 0, top)[0]; let s = bag.swapIn(items, t, 0, top, next.id); whole(s); assert.ok(s.looks[0].ids.includes(next.id));
  const more = items.find(i => i.category === 'top' && !t.ids.includes(i.id)); s = bag.putIn(items, t, more.id); assert.ok(s.ids.includes(more.id)); whole(s);
  for (const id of t.ids) { s = bag.takeOut(items, t, id); assert.ok(s && !s.ids.includes(id), id); whole(s); assert.ok(!bag.plan(items, s, 3).ids.includes(id), 'Repack remembers what was refused'); }
  const few = items.filter(i => i.category !== 'bottom' || i.id === t.ids.find(x => cat(x) === 'bottom')), f = bag.plan(few, base()); assert.equal(bag.takeOut(few, f, f.ids.find(x => cat(x) === 'bottom')), null);
});
test('Changing a day leaves the other days alone', () => {
  const t = bag.plan(items, base()), s = bag.replan(items, t, 1, { evening: true }); assert.deepEqual(s.looks.map(l => [l.date, l.plan]), [['2027-01-05', 'work'], ['2027-01-06', 'work'], ['2027-01-06', 'evening'], ['2027-01-07', 'work']]);
  assert.deepEqual([s.looks[0].ids, s.looks[3].ids], [t.looks[0].ids, t.looks[2].ids]); assert.deepEqual(bag.replan(items, s, 1, { evening: false }).looks.length, 3);
});
test('Staying longer dresses the extra day from the suitcase', () => {
  const t = packed(bag.plan(items, base())), s = bag.stay(items, t); assert.equal(s.days, 4); assert.equal(s.plans.length, 4); assert.equal(s.looks.at(-1).date, '2027-01-08'); assert.ok(s.looks.at(-1).ids.every(i => t.ids.includes(i))); assert.deepEqual([...s.ids].sort(), [...t.ids].sort());
  assert.equal(bag.underway(new Map([['a', s]]), '2027-01-08')[0], 'a');
});
test('Unpacking sends worn tops and bottoms to the wash and nothing else', () => {
  const t = packed(bag.plan(items, base())), { wash, back } = bag.unpack(items, t, new Map([['2027-01-05', { ids: t.looks[0].ids }], ['2027-01-20', { ids: t.ids }]]));
  assert.deepEqual(wash.map(i => i.id).sort(), t.looks[0].ids.filter(i => ['top', 'bottom'].includes(cat(i))).sort()); assert.equal(wash.length + back.length, t.ids.length);
});
test('A trip from before suitcases still opens, and a broken one doesn’t break the app', () => {
  const old = bag.saneTrip({ place: 'Seattle', start: '2026-11-02', days: 4, work: 2, evenings: 1, shoes: 2, temp: 50, looks: [{ date: '2026-11-02', plan: 'work', ids: ['s-tee'] }], ids: ['s-tee'], seed: 0, packed: { 's-tee': true } });
  assert.deepEqual(old.plans, [{ plan: 'work', evening: true }, { plan: 'work', evening: false }, { plan: 'casual', evening: false }, { plan: 'casual', evening: false }]); assert.equal(old.city, null); assert.equal(bag.tempOn(old, '2026-11-02'), 50); assert.ok(!old.in);
  for (const bad of [null, {}, { start: 'x', days: 'x', plans: 'x', city: 'x', weather: { days: { x: 1, '2027-01-01': { temp: '9' } } }, looks: [null, { date: 1 }, { date: '2027-01-01', plan: '<b>', ids: [1, 'a'] }], ids: {}, packed: 3, extra: 1 }]) { const t = bag.saneTrip(bad); assert.ok(t.days >= 1 && t.plans.length === t.days); bag.underway(new Map([['a', t]]), '2027-01-01'); bag.pool(items, new Map([['a', t]]), new Map(), '2027-01-01'); }
});
test('A forecast that moves a lot marks those days', () => {
  const t = bag.plan(items, base({ weather: days('2027-01-05', [60, 60, 60]) })), next = { ...t, weather: days('2027-01-05', [62, 40, 70]) }; assert.deepEqual(bag.shifted(next, t.weather), ['2027-01-06', '2027-01-07']);
});

/* Found by the first review */
test('A forecast that ends a day early still covers the trip', async () => {
  const real = globalThis.fetch; globalThis.fetch = async url => { const q = new URL(url).searchParams; return q.get('end_date') === '2027-01-13' ? { ok: false, status: 400 } : { ok: true, json: async () => hours(q.get('start_date'), q.get('end_date'), () => 50) }; };
  try { const w = await cityWeather({ lat: 1, lon: 1 }, '2027-01-11', 3, '2026-12-29'); assert.deepEqual(Object.keys(w), ['2027-01-11', '2027-01-12', '2027-01-13']); assert.equal(w['2027-01-13'].temp, 50); } finally { globalThis.fetch = real; }
});
test('Changing day after day never needs a third pair of shoes, and what the other days bring is used first', () => {
  const plans = ['work', 'casual'];
  for (let seed = 0; seed < 40; seed++) { let t = bag.plan(items, base({ days: 4, temp: [25, 50, 65, 85][seed % 4] }), seed % 5); for (let k = 0; k < 6; k++) { const n = (seed * 7 + k * 3) % 4; t = bag.replan(items, t, n, { plan: plans[(seed + k) % 2], evening: (seed + k) % 3 === 0 }); const shoes = t.ids.filter(i => cat(i) === 'shoes').length; assert.ok(shoes <= 2, `${seed} ${k}: ${shoes}`); } for (let n = 0; n < t.looks.length; n++) for (const id of t.looks[n].ids) for (const o of bag.others(items, t, n, id)) assert.ok(bag.swapIn(items, t, n, id, o.id).ids.filter(i => cat(i) === 'shoes').length <= 2); }
  let t = bag.plan(items, base()); const pair = x => x.looks[0].ids.find(i => cat(i) === 'shoes'), second = bag.others(items, t, 0, pair(t))[0]; assert.ok(second); t = bag.swapIn(items, t, 0, pair(t), second.id); assert.equal(t.ids.filter(i => cat(i) === 'shoes').length, 2);
  assert.deepEqual(bag.others(items, t, 1, t.looks[1].ids.find(i => cat(i) === 'shoes')).map(i => i.id), [second.id], 'with two pairs in the bag, a third is not offered');
});
test('A closed bag keeps everything in it when its days change', () => {
  const t = packed(bag.plan(items, base({ weather: days('2027-01-05', [30, 30, 30]) }))); const s = bag.replan(items.filter(i => t.ids.includes(i.id)), { ...t, weather: days('2027-01-05', [85, 85, 85]) }, 0); assert.deepEqual([...s.ids].sort(), [...t.ids].sort()); assert.ok(!s.looks[0].ids.some(i => cat(i) === 'layer'));
});
test('The day before decides how warm an added day is, until its forecast is there', () => { const t = packed(bag.plan(items, base({ temp: 20, weather: days('2027-01-05', [45, 85, 85]) }))), s = bag.stay(items, t); assert.equal(bag.tempOn(s, '2027-01-08'), 85); assert.ok(!s.looks.at(-1).ids.some(i => cat(i) === 'layer')); });
test('Changing for the evening doesn’t make the shirt of the day clean again', () => { const t = packed(bag.plan(items, base())), [a, b] = tops(t), w = new Map([['2027-01-05', { ids: [b], also: [a] }]]); assert.ok(!bag.pool(items, new Map([['a', t]]), w, '2027-01-06').some(i => [a, b].includes(i.id))); assert.deepEqual(bag.unpack(items, t, w).wash.map(i => i.id).sort(), [a, b].sort()); });
test('Pieces that won’t be there for the next trip are known, and planned trips leave each other’s pieces alone', () => {
  const a = bag.plan(items, base()), b = { ...a, start: '2027-01-08', looks: [] }; let trips = new Map([['a', packed(a)], ['b', b]]); assert.deepEqual(bag.lacking(items, trips, 'b', '2027-01-05'), a.ids.filter(i => ['top', 'bottom'].includes(cat(i)))); assert.equal(bag.elsewhere(trips, 'b', a.ids)[0], 'a'); assert.deepEqual(bag.lacking(items.filter(i => i.id !== a.ids[0]), new Map([['b', b]]), 'b', '2027-01-05'), [a.ids[0]]);
  trips = new Map([['a', a], ['b', b]]); assert.deepEqual([...bag.spoken(trips, 'b', b)], a.ids); assert.equal(bag.spoken(trips, 'b', { ...b, start: '2027-01-11' }).size, 0); assert.equal(bag.elsewhere(trips, 'b', a.ids), null);
});
test('Odd values in a saved trip are cleaned', () => { for (const moved of ['x', 3, [1, '<b>', '2027-01-05']]) { const t = bag.saneTrip({ ...base(), moved, seed: 'x', looks: [{ date: '2030-01-01', plan: 'work', ids: [] }] }); assert.ok(Array.isArray(t.moved)); assert.ok(t.moved.every(d => d === '2027-01-05')); assert.equal(t.seed, 0); assert.equal(t.looks.length, 0); } });

/* Changing a trip after it was made */
const NOW = '2026-12-30', edit = (t, to, more = {}) => bag.change(items, new Map([['a', t], ...(more.trips || [])]), 'a', to, { today: NOW, ...more }), dates = t => t.looks.map(l => l.date.slice(-2)).join(' '), own = (t, n) => { const top = tops(t)[n]; return bag.swapIn(items, t, n, top, bag.others(items, t, n, top)[0].id); };
const sound = t => { const c = bag.saneTrip(t); assert.deepEqual(c.looks.length, t.looks.length); assert.equal(t.plans.length, t.days); for (const l of t.looks) { assert.ok(l.ids.every(i => t.ids.includes(i))); assert.equal(l.ids.filter(i => cat(i) === 'top').length, 1); } assert.equal(t.looks.length, t.plans.reduce((n, p) => n + 1 + p.evening, 0)); assert.ok(t.ids.filter(i => cat(i) === 'shoes').length <= 2); };
test('Changing nothing changes nothing, and another name for the place only that', () => {
  for (const t of [bag.plan(items, base()), own(bag.plan(items, base()), 1), packed(bag.plan(items, base()))]) { const r = edit(t, {}); assert.deepEqual([r.lost, r.trip.looks, r.trip.ids, r.trip.packed], [[], t.looks, t.ids, t.packed]); const n = edit(t, { place: 'Golden' }); assert.deepEqual([n.trip.place, n.trip.looks], ['Golden', t.looks]); }
});
test('A trip that moves takes its outfits along, also the ones the user put together', () => {
  const t = own(bag.plan(items, base()), 1), r = edit(t, { start: '2027-01-12' }).trip; sound(r); assert.equal(dates(r), '12 13 14'); assert.deepEqual(r.looks.map(l => l.ids), t.looks.map(l => l.ids)); assert.ok(r.looks[1].mine);
});
test('When a trip only grows or shrinks, each date keeps what it had', () => {
  const t = own(bag.plan(items, base({ days: 4 })), 2); let r = edit(t, { start: '2027-01-06', days: 3 }); sound(r.trip); assert.equal(dates(r.trip), '06 07 08'); assert.deepEqual(r.trip.looks.map(l => l.ids), t.looks.slice(1).map(l => l.ids)); assert.deepEqual(r.lost, []);
  r = edit(t, { days: 2 }); sound(r.trip); assert.equal(dates(r.trip), '05 06'); assert.deepEqual(r.lost, ['2027-01-07'], 'an outfit of the user’s went with its day, and that is said'); assert.ok(r.trip.ids.length < t.ids.length);
  r = edit(t, { start: '2027-01-04', days: 6 }); sound(r.trip); assert.equal(dates(r.trip), '04 05 06 07 08 09'); assert.deepEqual(r.trip.looks.slice(1, 5).map(l => l.ids), t.looks.map(l => l.ids)); assert.ok(r.trip.plans.every(p => p.plan === 'work' && !p.evening));
});
test('What is ticked, added and refused stays, and a ticked piece never leaves the list unseen', () => {
  let t = bag.plan(items, base({ days: 4 })); const more = items.find(i => i.category === 'top' && !t.ids.includes(i.id)).id, refused = t.ids.find(i => cat(i) === 'top'); t = bag.takeOut(items, bag.putIn(items, t, more), refused); const last = tops(t).at(-1); t = { ...t, packed: { [last]: true, Toothbrush: true } };
  const r = edit(t, { days: 2 }).trip; sound(r); assert.ok(r.ids.includes(more) && r.ids.includes(last)); assert.ok(!r.ids.includes(refused)); assert.deepEqual(r.packed, t.packed); const longer = edit(t, { days: 7 }).trip; sound(longer); assert.ok(!longer.ids.includes(refused));
});
test('Another city drops the weather of the old one, and dresses for its own', () => {
  const LISBON = { name: 'Lisbon', region: '', lat: 38.72, lon: -9.14 }, t = own(bag.plan(items, base({ city: { name: 'Denver', region: 'Colorado', lat: 39.74, lon: -104.98 }, temp: 28, weather: { at: 1, days: { ...days('2027-01-05', [28, 28, 28]).days, '2027-01-06': { temp: 20, rain: 0, hand: true } } } })), 0);
  const blind = edit(t, { city: LISBON }); assert.deepEqual([blind.trip.place, blind.trip.city.name, blind.trip.weather], ['Lisbon', 'Lisbon', { at: 0, days: {} }], 'nothing of Denver is left, also not what was set by hand'); assert.deepEqual(blind.trip.looks.map(l => l.ids), [t.looks[0], ...blind.trip.looks.slice(1)].map(l => l.ids));
  const warm = edit(t, { city: LISBON, weather: days('2027-01-05', [82, 82, 82]).days }); sound(warm.trip); assert.ok(!warm.trip.looks.some(l => l.ids.some(i => cat(i) === 'layer')), 'no coat in the heat'); assert.deepEqual(warm.lost, ['2027-01-05'], 'the user’s own outfit had one'); assert.equal(bag.tempOn(warm.trip, '2027-01-06'), 82);
  const same = edit(t, { days: 4, weather: days('2027-01-05', [30, 30, 30, 30]).days }).trip; assert.deepEqual(['05', '06', '08'].map(d => bag.tempOn(same, `2027-01-${d}`)), [30, 20, 30], 'in the same city, a temperature set by hand stays');
  assert.equal(edit(t, { city: null, place: 'Grandma', temp: 60 }).trip.city, null); assert.equal(bag.tempOn(edit(t, { city: null, place: 'Grandma', temp: 60 }).trip, '2027-01-06'), 60);
});
test('Another type changes the days that nobody touched', () => {
  const t = bag.replan(items, bag.plan(items, base()), 1, { plan: 'casual', evening: true }), r = edit({ ...t, edited: true }, { type: 'leisure' }).trip; sound(r); assert.deepEqual(r.plans, [{ plan: 'casual', evening: true }, { plan: 'casual', evening: true }, { plan: 'casual', evening: false }]); assert.deepEqual(r.looks.filter(l => l.date === '2027-01-06').map(l => l.ids), t.looks.filter(l => l.date === '2027-01-06').map(l => l.ids));
  assert.deepEqual(edit(r, { type: 'business' }).trip.plans, [{ plan: 'work', evening: false }, { plan: 'casual', evening: true }, { plan: 'work', evening: false }]);
});
test('A day that was worn happened: the trip has to cover it, and it stays as it was', () => {
  const t = packed(bag.plan(items, base({ days: 4 }))), wears = new Map([['2027-01-04', { ids: ['x'] }], ['2027-01-05', { ids: t.looks[1].ids }], ['2027-01-06', { ids: t.looks[0].ids }]]), at = { wears, today: '2027-01-06' };
  assert.deepEqual(bag.wornDays(t, wears), { first: '2027-01-05', last: '2027-01-06' }); for (const to of [{ start: '2027-01-06' }, { start: '2027-02-01' }, { days: 1 }]) assert.deepEqual(edit(t, to, at), { why: 'worn' });
  const r = edit(t, { start: '2027-01-04', days: 6, type: 'leisure' }, at).trip; assert.equal(dates(r), '04 05 06 07 08 09'); assert.deepEqual(r.plans.map(p => p.plan), ['casual', 'work', 'work', 'casual', 'casual', 'casual']); assert.deepEqual(r.looks.filter(l => ['05', '06'].includes(l.date.slice(-2))).map(l => l.ids), t.looks.slice(0, 2).map(l => l.ids));
  assert.ok(r.looks.every(l => l.ids.every(i => t.ids.includes(i))), 'on the road only the suitcase counts'); assert.deepEqual([...r.ids].sort(), [...t.ids].sort()); assert.equal(r.in, t.in);
  assert.equal(edit(t, { days: 2 }, at).trip.days, 2, 'coming home early'); assert.ok(edit(t, { start: '2027-02-01' }, { ...at, wears: new Map([['2027-01-05', { ids: ['x'] }]]) }).trip, 'worn at home says nothing');
});
test('A trip can’t be moved into the past, or packed without clothes', () => {
  const t = bag.plan(items, base()); assert.deepEqual(edit(t, { start: '2026-12-01' }), { why: 'past' }); assert.ok(edit(t, { start: '2026-12-29' }).trip); assert.deepEqual(bag.change(items.filter(i => i.category !== 'top'), new Map([['a', t]]), 'a', { days: 5 }, { today: NOW }), { why: 'clothes' });
});
test('New days leave alone what is in another suitcase, or promised to another trip when there is enough', () => {
  const t = bag.plan(items, base()), b = packed(bag.plan(items.filter(i => !t.ids.includes(i.id) || cat(i.id) === 'shoes'), base({ start: '2027-01-11' }))), r = edit(own(t, 0), { days: 5 }, { trips: [['b', b]] }).trip; sound(r); assert.ok(!r.looks.slice(3).some(l => l.ids.some(i => b.ids.includes(i) && cat(i) === 'top')));
  const near = edit(own(t, 0), { start: '2027-01-11' }, { trips: [['b', b]] }).trip; sound(near); assert.ok(!near.ids.some(i => b.ids.includes(i)));
});
test('An untouched bag is packed anew from scratch, a touched one is not', () => {
  const t = bag.plan(items, base()); let r = edit(t, { days: 6 }); assert.ok(r.fresh); assert.deepEqual(r.trip.ids, bag.plan(items, base({ days: 6 })).ids); assert.equal(edit(t, { start: '2027-01-12' }).fresh, false); r = edit(own(t, 0), { days: 6 }); assert.equal(r.fresh, false); assert.deepEqual(r.trip.looks[0].ids, own(t, 0).looks[0].ids);
});
test('Any change to any trip gives a whole one', () => {
  let seed = 5; const r = n => (seed = seed * 16807 % 2147483647) % n;
  for (let k = 0; k < 250; k++) {
    let t = bag.plan(items, base({ days: 1 + r(6), temp: 20 + r(70) }), r(3)); if (r(2)) t = own(t, r(t.looks.length)); if (r(3) === 0) t = { ...t, packed: { [t.ids[r(t.ids.length)]]: true } }; const shut = r(3) === 0; if (shut) t = packed(t);
    const to = { ...(r(2) && { start: addDays('2027-01-01', r(14)) }), ...(r(2) && { days: 1 + r(9) }), ...(r(2) && { type: ['business', 'leisure'][r(2)] }), ...(r(3) === 0 && { city: { name: 'X', region: '', lat: r(60), lon: r(60) }, weather: days('2027-01-01', Array.from({ length: 30 }, () => 15 + r(80))).days }) }, got = edit(t, to); assert.ok(got.trip, `${k} ${got.why}`); sound(got.trip);
    assert.deepEqual(got.trip.looks.map(l => l.date), [...got.trip.looks.map(l => l.date)].sort()); assert.ok(Object.keys(got.trip.weather.days).every(d => d >= got.trip.start && d <= bag.lastDay(got.trip))); if (shut) assert.deepEqual([...got.trip.ids].sort(), [...t.ids].sort());
  }
});
