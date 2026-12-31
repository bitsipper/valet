// What happened on Today, one record per day, so the suggestions can learn from it. Pure functions. Kind `days` in the account.
//
// Each phone writes a record of its own, `<day>.<phone>`, and never touches another's. So two phones on one day can't overwrite each
// other, also not when both are offline, and nothing has to be merged on the way. `whole()` reads a day from all of them.
//
// A record:
//   day      'YYYY-MM-DD' on the phone's calendar, as Today counts it
//   place    'home', or { id, type } of the trip whose suitcase the clothes came from
//   temp, rain, hand    how the day was when an outfit was last shown. `hand`: the user set the temperature. `rain` is null when unknown
//   had      ids that were clean and at hand when the first outfit was shown there
//   shown    [{ at, by, n, plan, temp, ids, around }]: outfits that were on screen, no repeats in a row. `by` is 'agent' (the morning pick),
//            'rules', 'user' for one they put together, or 'planned' for one they had chosen the evening before. `n` is its rank among the agent's or the rules'. `around`: built around this piece
//   swaps    [{ at, plan, cat, from, to, why }]: swiping past six tops is one swap, from the first to the one that was kept. `why` is
//            'warm', 'cold', 'dressy' or 'plain', what the first one was too much of, when the user said so
//   shuffles { work: 2 }: taps on Shuffle, per plan
//   worn     [{ at, plan, ids, by, n }]: what was logged, and who had suggested it. `wornAt` is when that last changed, also by taking it back
//   asked    "Did you wear this?" was answered or closed. `notWorn`: the answer was no
//   test     the side-by-side test (item 29): { left, right, chosen, at, plan }. Each side is { by, ids } with by 'agent' or 'rules', and `chosen`
//            is 'left', 'right', 'neither' or 'skip'
// `at` is in milliseconds, never the same twice in a list, because it is also what an entry is found by.
//
// The database takes 100 KB per record. A busy day is about 5 KB. LIMIT is where the oldest swipes give way.
export const LIMIT = 60000;
const MOST = { shown: 60, swaps: 60, had: 400, worn: 4 };
const DAY = /^\d{4}-\d\d-\d\d$/, PLAN = ['work', 'casual', 'evening'], BY = ['rules', 'agent', 'user', 'planned'], CATS = ['layer', 'top', 'bottom', 'shoes'];
export const WHY = { warm: 'Too Warm', cold: 'Too Cold', dressy: 'Too Dressy', plain: 'Too Plain' };

export const partId = (day, phone) => `${day}.${phone}`;
export const dayOf = id => DAY.test(String(id).slice(0, 10)) ? String(id).slice(0, 10) : '';
export const alike = (a, b) => a.length === b.length && a.every(i => b.includes(i));

const list = v => Array.isArray(v) ? v : [], id = v => typeof v === 'string' && v.length > 0 && v.length <= 100, ids = (v, most) => [...new Set(list(v).filter(id))].slice(0, most);
const num = v => Number.isFinite(v) ? Math.round(v) : null, rank = v => num(v) > 0 && { n: num(v) };
const entries = (v, fn, most) => list(v).filter(x => Number.isFinite(x?.at) && PLAN.includes(x.plan)).map(fn).filter(Boolean).slice(-most);
// Records can come from a backup file or another phone, so nothing in them is trusted.
export function saneDay(d, day) {
  const outfit = o => { const on = ids(o.ids, 8); return on.length > 1 && { at: o.at, plan: o.plan, ids: on, ...(BY.includes(o.by) && { by: o.by }), ...rank(o.n) }; };
  return {
    day: DAY.test(d?.day) ? d.day : day, place: id(d?.place?.id) ? { id: d.place.id, type: String(d.place.type ?? '').slice(0, 20) } : 'home',
    temp: num(d?.temp), rain: num(d?.rain), hand: d?.hand === true, had: ids(d?.had, MOST.had),
    shown: entries(d?.shown, o => { const on = outfit(o); return on && { ...on, ...(num(o.temp) != null && { temp: num(o.temp) }), ...(id(o.around) && { around: o.around }) }; }, MOST.shown),
    swaps: entries(d?.swaps, s => id(s.from) && id(s.to) && CATS.includes(s.cat) && { at: s.at, plan: s.plan, cat: s.cat, from: s.from, to: s.to, ...(Object.hasOwn(WHY, s.why) && { why: s.why }) }, MOST.swaps),
    shuffles: Object.fromEntries(PLAN.flatMap(p => num(d?.shuffles?.[p]) > 0 ? [[p, num(d.shuffles[p])]] : [])),
    worn: entries(d?.worn, outfit, MOST.worn), wornAt: num(d?.wornAt) || 0,
    ...(d?.asked === true && { asked: true }), ...(d?.notWorn === true && { notWorn: true }), ...(d?.test != null && JSON.stringify(d.test).length < 4000 && { test: d.test }),
  };
}

/* What can happen. Each returns the record as it is after that. */
// An outfit is on screen. `now`: { place, temp, rain, hand, had }. A swiped outfit has its swap's `at`, so the next swipe replaces it.
export function saw(d, look, now) {
  const { had, ...how } = now, moved = JSON.stringify(d.place) !== JSON.stringify(now.place), last = d.shown.at(-1);
  return { ...d, ...how, had: moved || !d.had.length ? had : d.had, shown: last && last.plan === look.plan && alike(last.ids, look.ids) ? d.shown : [...d.shown, look] };
}
// A swap that began or went on. Back where it started, there was none. `seen` is what the outfit of the last swipe was shown as.
export const swapped = (d, s, seen = s.at) => ({ ...d, shown: d.shown.filter(o => o.at !== seen), swaps: [...d.swaps.filter(o => o.at !== s.at), ...(s.from === s.to ? [] : [s])] });
export const because = (d, at, why) => ({ ...d, swaps: d.swaps.map(s => s.at === at ? { ...s, why } : s) });
export const shuffled = (d, plan) => ({ ...d, shuffles: { ...d.shuffles, [plan]: (d.shuffles[plan] || 0) + 1 } });
// `w` is the day's record in `wears` as it is now, or nothing when it was taken back. `now`: { at, by, n } of the outfit just logged.
export function wore(d, w, now) {
  const one = (on, plan, sure) => {
    const was = d.worn.find(o => alike(o.ids, on)); if (was) return { ...was, ...(sure && { plan }) }; // the other part of the day keeps what is known about it
    const who = sure && now.by ? now : d.shown.find(o => o.plan === plan && alike(o.ids, on)); return { at: sure && Date.parse(w.at) || now.at, plan, ids: on, ...(who?.by && { by: who.by, ...(who.n && { n: who.n }) }) }; // brought back by Undo: whoever showed it
  };
  return { ...d, wornAt: now.at, worn: w ? [...(w.also?.length ? [one(w.also, w.plan === 'evening' ? 'work' : 'evening')] : []), one(w.ids, w.plan, true)] : [] };
}
// What was worn, going by the record in `wears`. That one has the last word, because it can come from another phone or a backup that this one knows nothing of.
export const wornOf = (d, w) => list(w?.ids).length ? wore(d, w, { at: d.wornAt }).worn : d.worn;
export function answered(d, on = true, no = false) { const { asked, notWorn, ...rest } = d; return { ...rest, ...(on && { asked: true }), ...(on && no && { notWorn: true }) }; }

// Never more than the database takes. The first outfit stays, because it is the suggestion the day began with.
export function fitted(d) {
  const size = x => new TextEncoder().encode(JSON.stringify(x)).length, cut = (l, most) => l.length > most ? [l[0], ...l.slice(1 - most)] : l;
  let out = { ...d, had: d.had.slice(0, MOST.had), shown: cut(d.shown, MOST.shown), swaps: d.swaps.slice(-MOST.swaps) };
  while (size(out) > LIMIT && out.shown.length + out.swaps.length > 3) out = { ...out, shown: cut(out.shown, Math.max(2, out.shown.length >> 1)), swaps: out.swaps.slice(-(out.swaps.length >> 1) || out.swaps.length) };
  return size(out) > LIMIT ? { ...out, had: [] } : out;
}

/* Reading */
// One day, from every phone that saw it. Null when none did.
export function whole(records, day) {
  const parts = [...records].filter(([k]) => dayOf(k) === day).map(([, d]) => saneDay(d, day)); if (!parts.length) return null;
  const until = p => p.shown.at(-1)?.at || 0, last = parts.reduce((a, b) => until(b) > until(a) ? b : a), by = (a, b) => a.at - b.at;
  return {
    ...last, shown: parts.flatMap(p => p.shown).sort(by), swaps: parts.flatMap(p => p.swaps).sort(by), shuffles: Object.fromEntries(PLAN.flatMap(p => { const n = parts.reduce((s, x) => s + (x.shuffles[p] || 0), 0); return n ? [[p, n]] : []; })),
    ...(({ worn, wornAt }) => ({ worn, wornAt }))(parts.reduce((a, b) => b.wornAt > a.wornAt ? b : a)), // the last word on what was worn
    ...(parts.some(p => p.asked) && { asked: true }), ...(parts.some(p => p.notWorn) && { notWorn: true }),
    ...(({ test }) => test && { test })(parts.filter(tested).sort((a, b) => (a.test.chosen === 'skip') - (b.test.chosen === 'skip') || a.test.at - b.test.at)[0] || {}), // the first real answer
  };
}
// What could be wrong with a piece that was swapped for another. Only what the two of them make plausible, so there are two answers at most, and often none.
export const doubts = (from, to) => [from.warmth > to.warmth ? 'warm' : from.warmth < to.warmth ? 'cold' : '', from.formality > to.formality ? 'dressy' : from.formality < to.formality ? 'plain' : ''].filter(Boolean);

/* The side-by-side test (item 29) */
export const MORNINGS = 20, WINS = 15; // mornings that count, and on how many of them the agent has to be chosen to stay
// Whether the agent's outfit is on the left. As good as a coin, but the same all day and on every phone, with nothing stored that would give it away.
export function agentLeft(day, plan) {
  let h = 2166136261; for (const c of `${day} ${plan}`) h = Math.imul(h ^ c.charCodeAt(0), 16777619);
  h = Math.imul(h ^ h >>> 16, 0x85ebca6b); h = Math.imul(h ^ h >>> 13, 0xc2b2ae35); return ((h ^ h >>> 16) & 1) === 1;
}
// The test of a day, or null when there was none that makes sense.
export function tested(d) {
  const t = d?.test, side = s => ({ by: s?.by, ids: ids(s?.ids, 8) }), left = side(t?.left), right = side(t?.right);
  return PLAN.includes(t?.plan) && ['left', 'right', 'neither', 'skip'].includes(t.chosen) && Number.isFinite(t.at) && [left.by, right.by].sort().join() === 'agent,rules' && left.ids.length > 1 && right.ids.length > 1 ? { left, right, chosen: t.chosen, at: t.at, plan: t.plan } : null;
}
// Whose outfit won the day: the one that was chosen, if it was worn too. The layer or the shoes may have been changed, not both, and it has to be more like that one
// than the other. `category` says what a piece is. One that nobody knows any more must have been worn.
export function winner(d, category = () => '') {
  const t = tested(d), mine = t?.[t.chosen]; if (!mine) return null; const other = t[t.chosen === 'left' ? 'right' : 'left'], kept = (w, o) => o.ids.filter(i => w.ids.includes(i)).length;
  return list(d.worn).some(w => mine.ids.every(i => w.ids.includes(i) || ['layer', 'shoes'].includes(category(i))) && kept(w, mine) >= Math.max(2, mine.ids.length - 1) && kept(w, mine) > kept(w, other)) ? mine.by : null;
}
// How far the test is: the first 20 mornings that count, and how many of them the agent won.
export function verdict(records, wears = new Map(), category) {
  const by = Map.groupBy([...records].filter(([k, d]) => dayOf(k) && d?.test || d?.worn?.length), ([k]) => dayOf(k)), wins = [...by].sort(([a], [b]) => a.localeCompare(b)).map(([day, l]) => { const d = whole(l, day); return winner({ ...d, worn: wornOf(d, wears.get(day)) }, category); }).filter(Boolean).slice(0, MORNINGS);
  return { mornings: wins.length, agent: wins.filter(w => w === 'agent').length };
}
