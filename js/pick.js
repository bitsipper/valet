// The morning pick: what the phone and the server function have to agree on. Both use this file. Pure functions.
//
// The pick is the settings record `pick`, written only by the server function: day, at (when it was made), key (where the clothes come
// from, see placeKey), style (what the user had written about theirs), temp and rain, and picks: { work, casual, evening }, each a list of
// { ids, why, styled, stretch }, the best first. `styled` means that the user's own style decided it, `stretch` that it is one step away from what they usually wear.
export const OCCASIONS = ['work', 'casual', 'evening'], FROM_HOUR = 4; // before that, it is still last night
export const STYLE_MAX = 400, ENOUGH = 10; // letters in a style text, and pieces before one can be guessed from the closet
const DAY = /^\d{4}-\d\d-\d\d$/, line = (v, max) => typeof v === 'string' ? v.replace(/\s+/g, ' ').trim().slice(0, max) : '';

// A small copy of a piece's picture, for the model to look at. It is stored beside the picture, under this name.
export const smallOf = photo => `${photo}-s`;
// A piece whose type isn't known yet. No outfit can use it.
export const waiting = i => !i.mine?.includes('category') && (!!i.todo?.includes('details') || !!i.check?.includes('type'));

// `trip` is [id, trip] as js/suitcase.js gives it, `home` a city or null.
export const placeKey = (trip, home) => trip?.[1].in ? `trip ${trip[0]}` : home ? `home ${home.lat},${home.lon}` : 'here';
// The outfit that was chosen for a day on the evening before: { day, plan, ids, temp (what was expected then), at }. There are two records, `planned0` and `planned1`,
// used in turns, so today's stays when tomorrow's is chosen, also on another phone, and nothing has to be cleaned up. `planned` is the single one there was at first.
// `said` gives the value of a settings record by its name.
export const planSlot = day => `planned${Math.round(Date.parse(`${day}T00:00:00Z`) / 864e5) % 2}`;
export function plannedOn(day, said) { const p = [said(planSlot(day)), said('planned')].find(p => p?.day === day); return p && OCCASIONS.includes(p.plan) && Array.isArray(p.ids) && p.ids.length > 1 && Number.isFinite(p.temp) ? p : null; }
// The style that counts. What the user wrote always wins, also when they cleared it. A guess from the closet is only a guess.
export function styleOf({ style, styleDraft } = {}) {
  return typeof style === 'string' ? { text: line(style, STYLE_MAX), own: true } : { text: line(styleDraft, STYLE_MAX), own: false };
}
// What the user said themselves. When this changes, the day's pick is made anew. A new guess can wait for tomorrow.
export const ownStyle = me => { const s = styleOf(me); return s.own ? s.text : ''; };
// Whether a pick is still the one for this day, this place and this style.
export const stands = (pick, now) => !!pick && pick.day === now.day && pick.key === now.key && pick.style === now.style;

// The record keeps the pick of the day before too. Far away, tomorrow's is made while it is still today on a phone that is on its way there.
export const pickOn = (record, day) => [record?.value, record?.before].map(sanePick).find(p => p?.day === day) || null;
export function sanePick(p) {
  if (!DAY.test(p?.day) || !Number.isFinite(p.temp) || !p.picks || typeof p.picks !== 'object') return null;
  const list = v => (Array.isArray(v) ? v : []).slice(0, 5).map(o => ({ ids: (Array.isArray(o?.ids) ? o.ids : []).filter(x => typeof x === 'string'), why: line(o?.why, 160), styled: o?.styled === true, ...(o?.stretch === true && { stretch: true }) })).filter(o => o.ids.length > 1);
  return { day: p.day, at: Number.isFinite(p.at) ? p.at : 0, key: String(p.key ?? ''), style: line(p.style, STYLE_MAX), temp: Math.round(p.temp), rain: Number.isFinite(p.rain) ? p.rain : 0, picks: Object.fromEntries(OCCASIONS.map(o => [o, list(p.picks[o])])) };
}
// One deliberate stretch at most, and never first, also when the outfits before it can't be worn any more. On its own it is left out, and the rules begin.
export function stretchLater(list) {
  const at = list.findIndex(o => o.stretch); if (at < 0) return list;
  const rest = list.filter((_, n) => n !== at).map(({ stretch, ...o }) => o); return rest.length ? [...rest.slice(0, Math.max(1, at)), list[at], ...rest.slice(Math.max(1, at))] : [];
}
