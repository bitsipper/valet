import { icon } from './icons.js';
import { draw, KINDS } from './art.js';
import { SAMPLES } from './samples.js';
import { paperFor, toLch, colorName } from './color.js';
import { filterCloset, brandOptions, colorOptions, warmthOptions, groupByType, searchCloset } from './filter.js';
import { nameAll, saysBrand, isTyped, corrected, shorter } from './names.js';
import { outfits, fits, reason, PLANS, dayKey, fromKey } from './engine.js';
import * as bell from './bell.js';
import { findCity, saneCity, cityWeather, dayAhead, dayWords, addDays, daysBetween, apartKm } from './weather.js';
import * as bag from './suitcase.js';
import * as days from './days.js';
import { openStore } from './store.js';
import { startSync } from './sync.js';
import { openBatch, waiting, toCheck, sane, named, fingerprint, phone, NEW } from './batch.js';
import { account, signIn, createAccount, signOut, onAccount } from './account.js';
import { connected, geminiOff, setGemini, savedCode, forgetCode, tagPhoto, lookUp, isLink, readPage, productPhoto, morningPick, draftStyle, studioShot } from './brain.js';
import { pickOn, placeKey, planSlot, plannedOn as plannedFrom, styleOf, ownStyle, stands, stretchLater, STYLE_MAX, ENOUGH, FROM_HOUR } from './pick.js';
import * as habits from './habits.js';
import * as wash from './laundry.js';
import { still, knock, play, spring, tracker, shiftX } from './motion.js';
import { readPhoto, findGarment, alphaFrom, compose, mainColor, toBlob, smallJpeg, trimStudio, warmUp } from './cutout.js';

const $ = (q, root = document) => root.querySelector(q);
const $$ = (q, root = document) => [...root.querySelectorAll(q)];
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => `&#${c.charCodeAt(0)};`);
const root = document.documentElement, view = $('#view'), sheet = $('#sheet'), toastEl = $('#toast');
const CATS = { layer: 'Layers', top: 'Tops', bottom: 'Bottoms', shoes: 'Shoes' }, ORDER = ['layer', 'top', 'bottom', 'shoes'];
const today = () => dayKey(new Date());

const S = {
  tab: 'today', loaded: false, own: new Map(), wears: new Map(), trips: new Map(), days: new Map(), settings: {}, me: {}, slides: 0,
  temp: 38, plan: 'work', layer: 'auto', shoes: 'on', queue: [], at: 0, outfit: null, around: null, picks: 0, pick: null, asking: '', ahead: false, other: null, fell: '', pair: null, two: [], best: null, test: null,
  filter: 'all', brands: [], colors: [], warmths: [], sort: 'type', query: null, trip: null, sync: { state: 'off', waiting: 0 }, batch: { left: 0, check: 0, bad: [] },
};
let store, sync, batch, trouble = 0, urls = new Map();

/* Data */
// Records can come from a backup file or another phone, so nothing in them is trusted to be the right kind of value.
const num = (v, d) => Number.isFinite(+v) && v !== null && v !== '' ? +v : d, level = (v, d) => Math.max(1, Math.min(5, Math.round(num(v, d))));
function safeItem(i) {
  const category = Object.hasOwn(KINDS, i?.category) ? i.category : 'top';
  return { ...sane(i), category, kind: Object.hasOwn(KINDS[category], i?.kind) ? i.kind : Object.keys(KINDS[category])[0], color: /^#[0-9a-f]{6}$/i.test(i?.color) ? i.color : '#8a8f98', warmth: level(i?.warmth, 2), formality: level(i?.formality, 3), name: String(i?.name ?? ''), brand: String(i?.brand ?? ''), added: String(i?.added ?? '') };
}
const each = (map, fn) => new Map([...map].map(([k, v]) => [k, fn(v)]));
const samplesOn = () => S.settings.samples !== false;
let itemCache, nameCache, itemDay, soiledOn = new Map();
function items() {
  if (itemCache && itemDay === today()) return itemCache;
  const all = new Map(); nameCache = null;
  if (samplesOn()) SAMPLES.forEach(s => all.set(s.id, s));
  for (const [id, it] of S.own) if (!it.sample || samplesOn()) it.hidden ? all.delete(id) : all.set(id, { ...it, id });
  soiledOn = new Map(); itemDay = today(); itemCache = [...all.values()]; const by = soiled(itemDay);
  return itemCache = by.size ? itemCache.map(i => by.has(i.id) && !i.laundry ? { ...i, laundry: true } : i) : itemCache;
}
// What went to the wash by itself (js/laundry.js), as of a day: Map of id to { n, last }. `laundry` on a piece says that it is in the wash today, whoever put it there.
const laundry = () => wash.saneLaundry(S.me.laundry);
function soiled(day) { const all = items(); if (!soiledOn.has(day)) soiledOn.set(day, wash.soiled(all, S.trips, S.wears, laundry(), day)); return soiledOn.get(day); }
// What a piece is called on screen. `name` on the piece is only what was saved, see js/names.js.
const called = it => { const all = items(); return (nameCache ||= nameAll(all, i => i.name === NEW)).get(it?.id) || it?.name || ''; };
const byId = id => items().find(i => i.id === id) || SAMPLES.find(i => i.id === id) || null;
const NONE = 'data:image/svg+xml,' + encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg"/>'); // while a photo comes down from the cloud
const face = it => it.photo || it.original; // a photo that is still being worked on shows as it was taken
const owned = () => items().filter(i => !waiting(i));
const viewDay = () => S.ahead ? addDays(shown, 1) : today(); // the day that the Today screen is dressing for: today, or tomorrow
const trip = (day = today()) => bag.underway(S.trips, day); // [id, trip] while a trip is under way
const wearable = (day = today()) => bag.pool(day === today() ? owned() : owned().map(i => soiled(day).has(i.id) ? { ...i, laundry: true } : i), S.trips, S.wears, day); // what the user can put on that day: the suitcase on a trip, what is at home otherwise
const src = it => face(it) ? urls.get(face(it)) || NONE : draw(it.kind, it.color, it.pattern);
const pic = (it, extra = '', from = src(it)) => `<img src="${esc(from)}" alt="${esc(called(it))}" draggable="false" ${extra}>`;
const small = (it, extra) => pic(it, extra, it.photo && store?.grid(it.photo) || src(it)); // for screens with many pictures: a smaller copy, once the phone has made one
function wearStats() {
  const count = {}, last = {};
  for (const [day, w] of S.wears) for (const id of bag.wornIds(w)) { count[id] = (count[id] || 0) + 1; if (!last[id] || day > last[id]) last[id] = day; }
  return { count, last };
}
const ctx = () => {
  const { last } = wearStats(), prior = {}, day = viewDay();
  for (const id in last) if (last[id] !== day) prior[id] = last[id];
  return { temp: S.temp, plan: S.plan, today: day, lastWorn: prior, around: S.around, layer: S.layer === 'auto' ? undefined : S.layer === 'on', shoes: S.shoes === 'off' ? false : undefined, habits: usual() };
};
const mat = list => { const p = paperFor(list.map(i => i.color)); return `--mat:light-dark(oklch(${p.l} ${p.c.toFixed(3)} ${p.h.toFixed(0)}),oklch(.4 ${(p.c * .75).toFixed(3)} ${p.h.toFixed(0)}))`; };
// Who the user is, where they live and how they like to dress. Each is a record of its own, because a record is sent to the account whole. In one record, a phone
// that hasn't read the account yet would put an old home back along with a new temperature, or a new name.
const ME = ['name', 'home', 'homeAsked', 'style', 'styleDraft', 'gemini', 'planned', 'planned0', 'planned1', 'blind', 'habits', 'laundry'];
const saveMe = patch => { S.me = { ...S.me, ...patch }; return write(async () => { for (const k of ME) if (k in patch) await store.set('settings', k, { value: patch[k] }); }); };
const saveSettings = patch => { S.settings = { ...S.settings, ...patch }; itemCache = null; return write(() => store.set('settings', 'main', S.settings)); };
async function write(fn) {
  try { await ready; return await fn(); } catch (e) { console.error(e); toast('That didn’t save. Check your connection and try again.'); return false; }
}

/* Small pieces */
// `gone` runs once the message can no longer be undone.
let toastTimer, toastGone = null;
function toast(text, action, run, gone) {
  clearTimeout(toastTimer); const last = toastGone; toastGone = gone || null; last?.();
  toastEl.innerHTML = `<span></span>${action ? `<button type="button">${esc(action)}</button>` : ''}`;
  toastEl.firstChild.textContent = text;
  if (action) toastEl.lastChild.onclick = () => { toastGone = null; toastEl.lastChild.onclick = null; toastEl.classList.remove('on'); run(); };
  (sheet.open ? sheet : document.body).append(toastEl);
  requestAnimationFrame(() => toastEl.classList.add('on'));
  toastTimer = setTimeout(() => { toastEl.classList.remove('on'); if (action) toastEl.lastChild.onclick = null; const g = toastGone; toastGone = null; g?.(); }, action ? 6000 : 3200);
}
const seg = (name, options, value, label) => `<div class="seg" role="group" aria-label="${label}">${Object.entries(options).map(([k, v]) => `<button type="button" data-seg="${name}" data-value="${k}" aria-pressed="${String(k) === String(value)}">${v}</button>`).join('')}</div>`;
const longDate = k => fromKey(k).toLocaleDateString('en-US', { month: 'short', day: 'numeric' });

// The greeting gets two lines, or one where the screen is short. A first name that needs more is left out. The clothes begin below it.
function fitHello() {
  const p = $('.hello'), who = p?.lastElementChild; if (!p) return;
  p.hidden = who.hidden = false; who.hidden = p.scrollWidth > p.clientWidth + 1 || p.offsetHeight > parseFloat(getComputedStyle(p).lineHeight) * (innerHeight > 640 ? 2.5 : 1.5);
  const lead = $('.lead'), hero = $('.hero, .pair'); p.hidden = !document.body.hasAttribute('data-book') ? lead.offsetHeight > hero.offsetHeight * 0.48 : lead.offsetTop < 0; // with very large letters it would take the room of the clothes
  view.style.setProperty('--lead', `${$('.lead').offsetHeight}px`);
}
// A name gets two lines at most. One that needs more loses its middle, never its type. Reads everything first, so a full closet is measured once.
function fitNames(where) {
  if (where === view) fitHello();
  const all = $$('[data-name]', where), over = e => e.scrollHeight > e.clientHeight * 1.3 || e.scrollWidth > e.clientWidth + 1; // letters can be a little taller than their line, which isn't another line
  for (const e of all) { const full = (e.dataset.lead || '') + e.dataset.name; if (e.textContent !== full) { e.textContent = full; e.closest('button')?.removeAttribute('aria-label'); } }
  let long = all.filter(over).map(e => ({ e, tries: shorter(e.dataset.name) }));
  for (const { e } of long) { const b = e.closest('button'); b?.setAttribute('aria-label', [e.dataset.name, $('small', b)?.textContent].filter(Boolean).join(', ')); }
  while (long.length) { long = long.filter(l => l.tries.length); for (const l of long) l.e.textContent = (l.e.dataset.lead || '') + l.tries.shift(); long = long.filter(l => over(l.e)); } // all of them one step at a time, so the page is measured a few times, not once per name
}
const fitAll = () => { fitNames(view); if (sheet.open) fitNames(sheet); };

/* Tabs */
const TABS = [['today', 'shirt', 'Today'], ['closet', 'hanger', 'Closet'], ['trips', 'bag', 'Trips'], ['settings', 'gear', 'Settings']];
function drawDock() {
  const tabs = $('#tabs'), was = $('[aria-current]', tabs), from = was?.getBoundingClientRect();
  if (!tabs.children.length) {
    tabs.innerHTML = TABS.map(([id, i, t]) => `<button type="button" data-tab-to="${id}">${icon(i, 24)}${t}</button>`).join('');
    $('#add').innerHTML = icon('plus', 24);
  }
  $$('button', tabs).forEach(b => b.dataset.tabTo === S.tab ? b.setAttribute('aria-current', 'page') : b.removeAttribute('aria-current'));
  slide(from, $('[aria-current]', tabs));
}
// The highlight behind a chosen tab or option travels there from the one before.
function slide(from, to) {
  if (!from || !to || still()) return;
  const r = to.getBoundingClientRect(), d = [from.top - r.top, r.right - from.right, r.bottom - from.bottom, from.left - r.left];
  if (d.some(x => Math.abs(x) > 1)) spring(to, p => ({ inset: d.map(x => `${x * (1 - p)}px`).join(' ') }), { response: 0.32, damping: 0.84, pseudo: '::before' });
}
const appear = el => el && !still() && el.animate([{ opacity: 0, transform: 'translateY(8px)' }, { opacity: 1, transform: 'none' }], { duration: 240, easing: 'cubic-bezier(0.25, 0.05, 0.1, 1)' });
function go(tab, keep) {
  const same = S.tab === tab; if (!same) { chain = null; quiet(); glimpse = null; drawnKey = ''; }
  if (tab === 'trips' && !keep) S.trip = null; if (tab === 'settings' && store) count();
  S.tab = tab; document.body.dataset.tab = tab; drawDock(); render(); scrollTo(0, 0);
  if (!same) appear(view);
}
function render() {
  flight?.(); // a piece on its way back to a screen that is about to change
  ({ today: drawToday, closet: drawCloset, trips: drawTrips, settings: drawSettings })[S.tab]();
  tint();
}
function tint() {
  const p = paperFor(($('.pair') ? S.two.toSorted((a, b) => a.id < b.id ? -1 : 1) : S.outfit || []).map(i => i?.color)); // two outfits to choose from share the light
  root.style.setProperty('--ph', p.h.toFixed(1)); root.style.setProperty('--pc', p.c.toFixed(3)); root.style.setProperty('--pl', p.l);
  requestAnimationFrame(() => setTimeout(() => $('meta[name=theme-color]').setAttribute('content', getComputedStyle(document.body).backgroundColor), 600));
}

/* Today */
const sameSet = (a, b) => a.length === b.length && a.every(i => b.some(o => o.id === i.id));
// The outfits of the morning pick that still work: every piece clean and at hand, and nothing the rules call absurd for how the day is now.
function morning(best) {
  const p = connected() && !S.ahead && S.pick, now = pickFor(); if (!p || p.day !== now.day || p.key !== now.key) return [];
  const have = new Map(wearable().filter(i => !i.laundry).map(i => [i.id, i])), out = [];
  for (const { ids, why, styled, stretch } of p.picks[S.plan]) {
    const all = ids.map(id => have.get(id)); if (!all.every(Boolean)) continue;
    const pieces = ORDER.flatMap(c => all.filter(i => i.category === c)).filter(i => i.id === S.around || !(i.category === 'shoes' && S.shoes === 'off' || i.category === 'layer' && S.layer === 'off'));
    if (S.around && !pieces.some(i => i.id === S.around) || S.layer === 'on' && !pieces.some(i => i.category === 'layer') && best?.some(i => i.category === 'layer')) continue;
    if (fits(pieces, ctx(), best) && !out.some(o => sameSet(o.pieces, pieces))) out.push({ pieces, why: pieces.length === ids.length ? why : '', styled, ...(stretch && { stretch }) });
  }
  return stretchLater(out).map((o, n) => ({ ...o, n: n + 1 }));
}
function refill(keep = false) {
  const day = viewDay(), had = wearable(day), clean = had.filter(i => !i.laundry), off = S.ahead && onNow();
  const rules = [off && had.filter(i => !off.has(i.id) || i.id === S.around), had].reduce((l, from) => l.length || !from ? l : outfits(from, ctx()), []), picks = morning(rules[0]); // a top that is worn today is suggested for tomorrow only when there is no other
  S.queue = [...picks, ...rules.filter(o => !picks.some(p => sameSet(p.pieces, o))).map(pieces => ({ pieces, r: rules.indexOf(pieces) + 1, ...(pieces.stretch && !picks.some(p => p.stretch) && { stretch: pieces.stretch }) }))]; S.picks = picks.length;
  const t = trip(day)?.[1], plan = t?.in && !S.around && t.looks.find(l => l.date === day && l.plan === S.plan), look = plan && (plan.mine || !picks.length) && plan.ids; // on a trip, what the user put together for the day comes first, and what Valet planned when nothing better came
  const allowed = ids => (S.layer === 'auto' || (S.layer === 'on') === ids.some(i => byId(i)?.category === 'layer')) && (S.shoes === 'on' || !ids.some(i => byId(i)?.category === 'shoes')), first = (list, more) => { S.queue = [{ ...S.queue.find(q => sameSet(q.pieces, list)), pieces: list, ...more }, ...S.queue.filter(q => !sameSet(q.pieces, list))]; };
  if (look && allowed(look) && Math.abs(S.temp - bag.tempOn(t, day)) < 5) { const list = look.map(id => clean.find(i => i.id === id)); if (list.length > 1 && list.every(Boolean)) first(list, plan.mine && { mine: true }); }
  const own = plannedOn(day); S.fell = ''; // what the user chose the day before comes ahead of everything
  if (own?.plan === S.plan && !S.around && allowed(own.ids)) { S.fell = lost(own, clean, rules[0], t); if (!S.fell) first(ORDER.flatMap(c => clean.filter(i => i.category === c && own.ids.includes(i.id))), { planned: true }); }
  S.best = rules[0]; const told = !S.ahead && !own && testNow(); // the answer of the side-by-side test stands for the day
  if (told && told.plan === S.plan && !S.around) { // the chosen one, the other one, then the rest: the same order whoever was chosen, so what comes next or beside it tells nothing
    const two = ['left', 'right'].map(k => S.queue.find(q => days.alike(q.pieces.map(i => i.id), told[k].ids)) || (list => list.length === told[k].ids.length && allowed(told[k].ids) && fits(list, ctx(), rules[0]) && { pieces: list, [told[k].by === 'agent' ? 'n' : 'r']: 1 })(ORDER.flatMap(c => clean.filter(i => i.category === c && told[k].ids.includes(i.id))))), rest = S.queue.filter(q => !two.includes(q)), pair = (told.chosen === 'right' ? two.toReversed() : two).filter(Boolean);
    S.queue = told.chosen === 'neither' ? [...rest, ...pair] : [...pair, ...rest];
  }
  S.pair = picks.length && rules.length && !own && !plan?.mine && !sameSet(picks[0].pieces, rules[0]) ? { agent: picks[0].pieces, rules: rules[0] } : null;
  S.at = 0; if (!keep) trail = {};
  if (!keep) S.outfit = S.queue[0]?.pieces || null;
}
// The outfit chosen for a day on the evening before, see js/pick.js.
const plannedOn = day => plannedFrom(day, k => S.me[k]), plans = () => JSON.stringify([S.me.planned0 ?? null, S.me.planned1 ?? null, S.me.planned ?? null]);
// Why that outfit can't be shown any more, or nothing. The user may choose what the rules call absurd, so only weather that moved counts against it.
function lost({ ids, temp }, clean, best, t) {
  for (const id of ids) if (!clean.some(i => i.id === id)) {
    const it = items().find(i => i.id === id); if (!it) return 'One of its pieces has left your closet.';
    const place = [...S.trips.values()].find(x => x.in && !x.home && !x.off && bag.inside(x).includes(id))?.place;
    return `${it.laundry || soiled(viewDay()).has(id) ? 'In the wash' : t?.in ? (place === t.place ? 'Worn on this trip already' : 'Not in your suitcase') : place ? `In your ${place} suitcase` : 'Not at hand'}: ${called(it)}.`;
  }
  const list = clean.filter(i => ids.includes(i.id)), then = { ...ctx(), temp };
  return temp === S.temp || fits(list, ctx(), best) || !fits(list, then, outfits(clean, then)[0]) ? '' : `The weather went from ${temp}° to ${S.temp}°.`;
}
const chosen = () => { const p = plannedOn(viewDay()); return !!p && !!S.outfit && p.plan === S.plan && days.alike(p.ids, S.outfit.map(i => i.id)); };
const onNow = () => new Set(bag.wornIds(S.wears.get(addDays(viewDay(), -1))).filter(id => byId(id)?.category === 'top')); // in the view of tomorrow: the tops worn today
function missing() {
  const have = new Set(wearable(viewDay()).filter(i => !i.laundry).map(i => i.category));
  return ['top', 'bottom'].filter(c => !have.has(c));
}
const slot = cat => S.outfit?.find(i => i.category === cat);
const choices = cat => wearable(viewDay()).filter(i => i.category === cat && !i.laundry);
// The reason, and where the outfit comes from. The model's own words are about the weather it was told, so after a real change the rules speak.
const why = () => {
  const q = S.queue[S.at], same = q && S.outfit && sameSet(q.pieces, S.outfit), pick = same && q.n, worn = S.ahead && S.outfit.find(i => onNow().has(i.id)), told = testNow(), blind = told?.plan === S.plan, odd = same && !blind && q.stretch, plain = esc(reason([...S.outfit], { temp: S.temp, plan: S.plan, habits: blind || odd ? [] : usual() }) + (odd?.line ? ` ${odd.line}` : '') + (worn ? ` You’re wearing the ${called(worn)} today.` : ''));
  if (S.fell && !touched()) return `<b>Not the one you chose</b>${esc(S.fell)} ${plain}`;
  if (same && q.planned) return `${S.ahead ? '' : '<b>You chose this yesterday</b>'}${plain}`;
  if (blind) return told[told.chosen] && days.alike(told[told.chosen].ids, S.outfit.map(i => i.id)) ? '<b>Your choice this morning</b>' : plain; // after the side-by-side test nothing gives away whose outfit was whose, not today and so not on the mornings to come. The rules always praise their own, so habits and stretches are left out too
  const lead = odd ? 'A small stretch' : pick ? (q.styled ? 'Picked for your style' : q.n > 1 ? `Pick ${q.n} of ${S.picks}` : 'Today’s pick') : S.asking && !S.ahead && !touched() ? 'Today’s pick is on its way' : '';
  return `${lead ? `<b>${lead}</b>` : ''}${pick && q.why && Math.abs(S.temp - S.pick.temp) < 8 ? esc(q.why) : plain}`;
};
const wornNow = () => { const w = !S.ahead && S.wears.get(today()); return !!w && !!S.outfit && w.ids.length === S.outfit.length && S.outfit.every(i => w.ids.includes(i.id)); };

const LABEL = { layer: 'Layer', top: 'Top', bottom: 'Bottom', shoes: 'Shoes' };
const clothLabel = (cat, it) => { const list = choices(cat); return `${LABEL[cat]}: ${called(it)}, ${list.findIndex(x => x.id === it.id) + 1} of ${list.length}. Swipe or use the arrow keys to change.`; };
// One outfit laid out as a single picture. The big one on Today can be swiped, the small ones are previews.
const shape = list => `${list.some(i => i.category === 'layer') ? '' : 'bare'} ${list.some(i => i.category === 'shoes') ? '' : 'barefoot'}`;
const flat = (list, cls = '') => `<span class="flat ${cls} ${shape(list)}">${list.map(i => `<span class="cloth ${i.category}">${small(i, 'loading="lazy"').replace(/alt="[^"]*"/, 'alt=""')}</span>`).join('')}</span>`;
const more = () => S.queue.map((q, i) => [q, i]).filter(([q]) => !q.pieces.every(p => S.outfit.some(o => o.id === p.id))).slice(0, 3).map(([q, i]) => `<button type="button" class="look" data-look="${i}" style="${mat(q.pieces)}" aria-label="${esc(q.pieces.map(called).join(', '))}">${flat(q.pieces)}</button>`).join('');
// Today's forecast where the user is. It stays on this phone, because every phone can ask for it, and it holds no place.
let sky = null; try { sky = JSON.parse(localStorage.getItem('valet-sky')); } catch { /* private mode */ }
const skyNow = () => sky?.day === today() && Number.isFinite(sky.temp) ? sky : null, handNow = () => S.settings.hand === today();
// Tomorrow's, asked for when tomorrow is looked at: { day, at, temp, rain, before }, or only { day, at } when there is none to be had. `S.settings.next` is one set by hand.
let next = null; const nextNow = () => next?.day === viewDay() && Number.isFinite(next.temp) ? next : null, handNext = () => S.settings.next?.day === viewDay() && Number.isFinite(S.settings.next.temp);
// The temperature at home: set by hand today, else today's forecast, else what was expected when the outfit was chosen, else the last one there was.
const tempNow = () => Math.round(S.ahead ? handNext() ? S.settings.next.temp : nextNow()?.temp ?? plannedOn(viewDay())?.temp ?? S.other?.temp ?? S.temp : num(handNow() ? S.settings.temp : skyNow()?.temp ?? plannedOn(today())?.temp ?? null, tempLast()));
const tempLast = () => Math.round(num(sky && sky.day > (S.settings.hand || '') ? sky.temp : S.settings.temp, S.temp));
// Said once, when Valet is opened after four days or more.
const returned = () => { try { const last = localStorage.getItem('valet-seen'); localStorage.setItem('valet-seen', today()); return !!last && daysBetween(last, today()) >= 4; } catch { return false; } };
let back = returned();
// Only what is known: the words follow the number beside them, and without a number from today they say nothing about the weather.
function hello() {
  if (S.ahead) {
    const t = trip(viewDay())?.[1], w = t?.in ? t.weather.days[viewDay()] : handNext() ? nextNow() || {} : nextNow();
    return w && !w.usual ? dayWords({ ...w, temp: S.temp }).replace(' today', '') : t?.in ? 'No forecast yet' : next?.day === viewDay() ? 'If it’s like today' : 'Checking the forecast';
  }
  const t = trip()?.[1], home = bag.backFrom(S.trips, today()), on = t?.in && t.weather.days[today()], h = new Date().getHours();
  const w = t?.in ? on && (dayKey(new Date(t.weather.at)) === today() ? on : on.hand && {}) : handNow() ? skyNow() || {} : S.temp === Math.round(skyNow()?.temp) && sky;
  if (back || !t?.in && home && daysBetween(bag.lastDay(home[1]), today()) === 1) return 'Welcome back';
  return w && !w.usual ? dayWords({ ...w, temp: S.temp }) : h < 12 ? 'Good morning' : h < 18 ? 'Good afternoon' : 'Good evening';
}
const helloLine = () => `${hello()}<span>${you()}</span>`, degLabel = () => `${S.temp} degrees${S.ahead ? ' tomorrow' : ''}. Change the weather, layer and shoes.`;
// Today dresses from home or from a suitcase. When that changes (leaving, coming back, packing), it starts over with the right weather and plan.
function whereabouts() {
  const day = viewDay(), u = trip(day), t = u?.[1], ahead = plannedOn(day), key = `${day} ${S.ahead ? [...onNow()].sort() : ''} ${t?.in ? u[0] + (t.again || '') + bag.inside(t).sort() : 'home ' + [...bag.onTheRoad(S.trips)].sort()}`;
  if (S.where === key) return; S.where = key; S.around = null;
  const s = S.settings; const own = t?.in ? t.set : {}; S.layer = own.layer || (['auto', 'on', 'off'].includes(s.layer) ? s.layer : 'auto'); S.shoes = own.shoes || (s.shoes === 'off' ? 'off' : 'on'); // what is set on a trip stays with the trip
  if (t?.in) { S.temp = bag.tempOn(t, day); S.plan = t.plans[daysBetween(t.start, day)]?.plan || S.plan; }
  else { S.temp = tempNow(); if (PLANS[S.settings.plan]) S.plan = S.settings.plan; }
  if (ahead) S.plan = ahead.plan; if (S.ahead) skyAhead(); else if (!t?.in && S.loaded && !skyNow()) weatherToday(); // unpacked, or stayed home after all
  refill(); if (S.ahead) return; const w = S.wears.get(today()), on = w?.ids?.map(byId).filter(Boolean), ok = !t?.in || on?.every(i => bag.inside(t).includes(i.id));
  if (ok && ['top', 'bottom'].every(c => on?.some(i => i.category === c))) { S.outfit = on; if (PLANS[w.plan]) S.plan = w.plan; } // so that a correction goes to the right part of the day
}
// The user's first name, for a line that is already there, once per screen. Every sentence also reads well without it.
const myName = () => typeof S.me.name === 'string' ? S.me.name.trim().slice(0, 30) : '', you = () => myName() && `, ${esc(myName())}`;
const upTo = day => day === today() ? 'today' : daysBetween(today(), day) === 1 ? 'tomorrow' : fromKey(day).toLocaleDateString('en-US', { weekday: 'long' });
const wet = (t, day) => (t.weather.days[day]?.rain || 0) >= 50;
// One line in the card that says where the clothes come from, or what to do about a suitcase.
function caseLine() {
  const u = trip(viewDay()), back = bag.backFrom(S.trips, today()), soon = [...S.trips].find(([, t]) => !t.in && !t.home && !t.off && t.start === addDays(today(), 1));
  const line = (text, what, label, id, sign = 'bag') => `<div class="around case" ${S.around ? 'hidden' : ''}><span>${icon(sign, 16)}${esc(text)}</span><button type="button" class="text small" data-do="${what}" data-id="${esc(id)}">${label}</button></div>`;
  if (u?.[1].in) return !S.ahead && wornLine() || line(`${wet(u[1], viewDay()) ? 'Rain likely, ' : ''}${u[1].place} suitcase`, 'open-trip', 'Open', u[0]); // on the road the suitcase always has a line, and what was worn there matters most
  if (S.ahead) return handNext() || next?.day !== viewDay() || nextNow() ? '' : `<div class="around case" ${S.around ? 'hidden' : ''}><span>No forecast for tomorrow</span><button type="button" class="text small" data-do="weather" aria-label="Set the temperature">Set</button></div>`;
  if (back) return line(`Back from ${back[1].place}?`, 'unpack', 'Unpack', back[0]);
  if (soon) return line(`${soon[1].place} tomorrow`, 'open-trip', 'Pack', soon[0]);
  // Asked once, with the user's own clothes, and only when the account can't already know the answer.
  const ask = !homeCity() && !S.me.homeAsked && (!account() || S.heard) && [...S.own.values()].some(i => !i.sample && !i.hidden);
  const went = !S.wears.has(today()) && [...soiled(today())].find(([id, w]) => w.last === addDays(today(), -1) && !S.own.get(id)?.laundry && wash.limit(byId(id), laundry()) > 1); // a shirt goes after every wear, and that needs no line
  return ask ? `<div class="around case" ${S.around ? 'hidden' : ''}><span>Where is home?</span><button type="button" class="text small" data-do="home-city">Set</button></div>` : wornLine() || (score?.mornings >= days.MORNINGS && ![false, 'seen'].includes(S.me.blind) ? line('20 mornings compared', 'blind-end', 'See', '', 'check') : went ? line(`In the wash: ${called(byId(went[0]))}`, 'still', 'Still Clean', went[0], 'hanger') : '');
}
function drawAway(lead, [id, t]) { // a trip has begun, and nobody has said what is in the suitcase
  const n = t.ids.filter(i => t.packed[i]).length, p = pieces(t.ids), b = (what, text, cls = '') => `<button type="button" class="btn ${cls}" data-do="${what}" data-id="${esc(id)}">${text}</button>`;
  view.innerHTML = `<section class="today none">${lead}<div class="empty"><div class="ghost">${p.slice(0, 4).map(i => pic(i)).join('')}</div><h2>What’s in your ${esc(t.place)} suitcase${you()}?</h2><p class="quiet">${S.ahead ? `${t.start === viewDay() ? 'You leave tomorrow. ' : ''}Say what’s in it, then choose what to wear.` : `Until ${upTo(bag.lastDay(t))}, Today suggests only what you brought.`} ${n && n < p.length ? `You ticked ${n} of ${p.length} pieces.` : ''}</p><div class="tools">${b('all-in', 'Everything’s In', 'main')}${n && n < p.length ? b('ticked-in', 'Only What I Ticked') : ''}${b('open-trip', 'Check the List')}${S.ahead ? '' : b('not-gone', 'I Didn’t Go')}</div></div></section>`;
}
function drawToday() {
  whereabouts(); S.drawn = S.where;
  const say = o => fromKey(viewDay()).toLocaleDateString('en-US', o), day = S.ahead ? 'Tomorrow' : say({ weekday: 'short' }), date = say({ month: 'short', day: 'numeric' });
  const lead = (greet, turns = true) => `<header class="lead"><h1>${turns || S.ahead ? `<button type="button" class="day" data-do="day" aria-label="${S.ahead ? 'Tomorrow, ' : ''}${say({ weekday: 'long', month: 'long', day: 'numeric' })}. ${S.ahead ? 'Back to today' : 'Choose for tomorrow'}">` : ''}<span>${day},</span> <span>${date}${turns || S.ahead ? `<i>${icon(S.ahead ? 'left' : 'right', 12)}</i></span></button>` : '</span>'}</h1><button type="button" class="deg" data-do="weather" aria-label="${degLabel()}">${S.temp}<span>°</span></button>${greet ? `<p class="hello">${helloLine()}</p>` : ''}</header>`;
  const u = trip(viewDay()); if (u && !u[1].in) return drawAway(lead(), u);
  const need = missing();
  if ((need.length || !S.outfit) && u) { // in a suitcase, something can run out
    const t = u[1], had = need.includes('top') && owned().some(i => i.category === 'top' && !i.laundry && bag.inside(t).includes(i.id));
    view.innerHTML = `<section class="today none">${lead()}<div class="empty"><h2>${had ? 'Every top has been worn' : `No ${need[0] || 'outfit'} in your suitcase`}${you()}</h2><p class="quiet">${had ? `All the tops in your ${esc(t.place)} suitcase have had their day.` : 'An outfit needs a top and a bottom.'}</p><div class="tools">${had ? '<button type="button" class="btn main" data-do="again">Wear One Again</button>' : ''}<button type="button" class="btn" data-do="open-trip" data-id="${esc(u[0])}">Open the Suitcase</button></div></div></section>`;
    return;
  }
  const at = viewDay(), dirty = need.length ? bag.pool(owned(), S.trips, S.wears, at).filter(i => need.includes(i.category) && (i.laundry || soiled(at).has(i.id))) : []; // what is missing at home may be in the wash
  const away = need.length && ([...S.trips].find(([, t]) => t.in && !t.home && !t.off)); // what is missing may still be in a suitcase
  if (away) {
    const done = bag.lastDay(away[1]) < viewDay();
    view.innerHTML = `<section class="today none">${lead()}<div class="empty"><h2>${need.includes('top') ? 'No tops at home' : 'No pants at home'}${you()}</h2><p class="quiet">${done ? `Unpack your ${esc(away[1].place)} suitcase to dress from everything again.` : `They’re in your ${esc(away[1].place)} suitcase, or in the wash.`}</p><div class="tools"><button type="button" class="btn main" data-do="${done ? 'unpack' : 'open-trip'}" data-id="${esc(away[0])}">${done ? 'Unpack' : 'Open the Suitcase'}</button>${!done && dirty.length ? '<button type="button" class="btn" data-do="clean">All Clean</button>' : ''}</div></div></section>`;
    return;
  }
  if (dirty.length && need.every(c => dirty.some(i => i.category === c))) {
    const now = dirty.some(i => i.laundry), what = need.length === 2 ? 'Everything' : need[0] === 'top' ? 'Every top' : 'Every pair of pants';
    view.innerHTML = `<section class="today none">${lead()}<div class="empty"><div class="ghost">${dirty.slice(0, 4).map(i => pic(i)).join('')}</div><h2>${what} is in the wash${you()}</h2><p class="quiet">${now ? `Tap All Clean when it’s done, and ${S.ahead ? 'Valet' : 'Today'} dresses you again.` : 'What you wear today goes there tonight.'} If something is still fine to wear, open it in the closet and say so.</p><div class="tools">${now ? '<button type="button" class="btn main" data-do="clean">All Clean</button>' : ''}<button type="button" class="btn" data-tab-to="closet">Open the Closet</button></div></div></section>`;
    return;
  }
  if (need.length || !S.outfit) {
    view.innerHTML = `<section class="today none">${lead(false, false)}<div class="empty"><div class="ghost">${[['shirt', '#f4f4f1'], ['trousers', '#cfc3a9'], ['loafers', '#6d4128']].map(a => `<img alt="" src="${draw(...a)}">`).join('')}</div><h2>${need.length === 2 ? 'Your closet is empty' : 'Almost enough for an outfit'}${you()}</h2><p class="quiet">An outfit needs a top and a bottom. Shoes and layers are welcome, not required. ${need.length === 1 ? `Still missing: a ${need[0]}.` : ''}</p><button type="button" class="btn main" data-do="add">Add Clothes</button></div></section>`;
    return;
  }
  const two = duel(); if (two) return drawPair(lead(true), two);
  view.innerHTML = `<section class="today"><div class="flat hero ${shape(S.outfit)}">${S.outfit.map(i => `<button type="button" class="cloth ${i.category}" data-swipe="${i.category}" data-item="${esc(i.id)}" aria-label="${esc(clothLabel(i.category, i))}">${pic(i).replace(/alt="[^"]*"/, 'alt=""')}</button>`).join('')}</div>${lead(true)}
  <div class="card glass">${seg('plan', PLANS, S.plan, 'Plan')}
  <div class="around" ${S.around ? '' : 'hidden'}><span data-name="${esc(called(byId(S.around)))}" data-lead="Built around "></span><button type="button" class="text" data-do="unpin" aria-label="Stop building around this piece">${icon('x', 16)}</button></div>${S.line = caseLine()}
  <div class="say"><p class="why" aria-live="polite">${why()}</p><div class="doubts" role="group" aria-label="Why did you swap it?" hidden></div></div>
  <div class="acts"><button type="button" class="btn main" data-do="wear">${wearLabel()}</button><button type="button" class="round" data-do="shuffle" aria-label="Show Another Outfit">${icon('shuffle')}</button></div></div>
  <div class="more"><h2>Also good ${S.ahead ? 'tomorrow' : 'today'}</h2><div class="looks">${more()}</div></div></section>`;
  fitNames(view); note();
}

/* What was learned (items 31 and 32) */
// Worked out from all days on this phone, at a quiet moment, and kept for the next start, so the first outfit is the right one at once. What is
// found meanwhile counts from the next time outfits are chosen, and never changes the one on screen.
let known = null, teaching; try { known = JSON.parse(localStorage.getItem('valet-habits')); } catch { /* private mode */ }
const sinceNow = () => habits.saneHabits(S.me.habits).since, found = () => known?.since === sinceNow() && Array.isArray(known.found) ? known.found : [];
const usual = () => habits.counts(found(), S.me.habits);
function teach(wait = 1500) { clearTimeout(teaching); teaching = setTimeout(learnNow, wait); }
async function learnNow() {
  if (!S.loaded || pressing) return teach(500); const since = sinceNow(), all = (await store.every('days').catch(() => [])).filter(([id]) => days.dayOf(id) > since), key = [today(), since, all.length, S.wears.size, S.own.size].join(); if (known?.key === key) return;
  known = { key, since, days: new Set(all.map(([id]) => days.dayOf(id))).size, found: habits.learn(all, [...S.own].map(([id, i]) => ({ ...i, id })), S.wears, today(), since) };
  try { localStorage.setItem('valet-habits', JSON.stringify(known)); } catch { /* private mode */ } if (S.tab === 'settings' && !sheet.open) render();
}
function setHabits(v) { const was = S.me.habits ?? null; saveMe({ habits: v }); teach(100); refill(touched()); render(); return () => { const at = habits.saneHabits(v).since; setHabits(!was || at === habits.saneHabits(was).since ? was : { ...habits.saneHabits(was), back: at }); if (sheet.open) learnedSheet(); }; }
// How far it is, as long as there is nothing to show.
const learning = () => { const n = known?.since === sinceNow() ? known.days || 0 : 0; return `${n < habits.SPAN ? `${n ? `Valet has seen ${n} ${n === 1 ? 'day' : 'days'} so far. To learn your habits, it` : 'Valet learns your habits as you go. It'} needs at least two weeks` : `Valet has seen ${n} days, and found no clear habit yet`}. Only what you change counts, like a swap or a shuffle.`; };
const learned = () => ({ ...habits.shown(found(), S.me.habits), off: habits.saneHabits(S.me.habits).off.length });
function learnedRow() {
  const { habits: list, text, by, off } = learned(); if (!text && !off) return ownPieces() ? `<p class="quiet small">${learning()}</p>` : '';
  return `<div class="list">${row('learned', 'What Valet Learned', by === 'user' ? text : list.length ? `${list.length} ${list.length === 1 ? 'habit' : 'habits'}` : text || 'Nothing Yet')}</div>`;
}
function learnedSheet() {
  const { habits: list, text, by } = learned(), own = by === 'user';
  openSheet('What Valet Learned', `${text && by !== 'rules' ? `<p>${esc(text)}</p><p class="quiet small">${own ? 'Your own words. The morning pick reads them, and only the habits they name count.' : 'Written by Gemini, from the habits below. The morning pick reads it too.'}</p>` : ''}
  ${list.length ? `<ul class="list habits">${list.map(h => `<li><span class="who"><span>${esc(h.line)}</span><span class="small quiet">${h.days} of ${h.of} days</span></span><button type="button" class="text" data-do="habit-no" data-id="${esc(h.id)}" aria-label="Not true: ${esc(h.line)}">Not True</button></li>`).join('')}</ul><p class="quiet small">The days that showed it, out of those that could tell. Habits move the suggestions a little, never against the weather or the occasion.</p>` : text ? '' : `<p class="quiet">${learning()}</p>`}
  ${text ? '<button type="button" class="btn wide" data-do="habit-edit">Edit</button>' : ''}${own ? '<button type="button" class="btn wide" data-do="habit-auto">Use What Valet Sees</button>' : ''}<button type="button" class="btn wide" data-do="habit-clear">Clear and Start Over</button>`);
}
function habitForm() {
  openSheet('In Your Words', `<form id="habit" novalidate><div class="field"><label for="m-habit">What should Valet know about your habits?</label><textarea class="in" id="m-habit" maxlength="600" rows="6">${esc(learned().text)}</textarea></div>
  <p class="quiet small">Valet won’t change your words. A habit you leave out no longer counts.</p><button type="submit" class="btn main wide">Save</button></form>`, { left: '<button type="button" class="text" data-do="learned">Back</button>' });
}

/* The side-by-side test (item 29) */
// For 20 mornings Today first shows the agent's first pick and the rules' first pick, and doesn't say which is which. `score` is how far that is: null until it was counted.
let score = null;
const testNow = () => S.test?.day === today() ? S.test : days.tested(days.whole(S.days, today()));
async function count() { teach(); const was = JSON.stringify(score); try { score = days.verdict(await store.every('days'), S.wears, id => S.own.get(id)?.category); } catch (e) { console.warn('days', e); } if (JSON.stringify(score) !== was) { if (S.tab === 'settings' && !sheet.open) render(); else if (S.tab === 'today') captions(); } }
// Whether this is a morning for it: early in the day, before anything was logged, chosen the evening before, or changed on any phone.
function comparing() {
  const h = new Date().getHours(), d = days.whole(S.days, today());
  return S.me.blind !== false && !!score && score.mornings < days.MORNINGS && !S.ahead && h >= FROM_HOUR && h < 12 && connected() && !S.wears.has(today()) && !plannedOn(today()) && !testNow() && !d?.swaps.length && !Object.keys(d?.shuffles || {}).length && !wearable().some(i => i.sample);
}
// The two outfits, or null. That is decided once a morning for each occasion, and `pairs` keeps the answer: the same two until one is tapped, or null for good. There
// is none when an outfit was on screen alone before, that morning or the evening before (`peeked`), because whoever saw it knows that it isn't the new pick.
const pairs = new Map(); let peeked = null; try { peeked = JSON.parse(localStorage.getItem('valet-peeked')); } catch { /* private mode */ }
const alone = () => !!peeked?.[today()]?.includes?.(S.plan) || !!days.whole(S.days, today())?.shown.some(o => o.plan === S.plan);
function peek(day) { const had = peeked?.[day] || []; if (had.includes(S.plan)) return; peeked = { ...Object.fromEntries(Object.entries(peeked || {}).filter(([d]) => d >= today())), [day]: [...had, S.plan] }; try { localStorage.setItem('valet-peeked', JSON.stringify(peeked)); } catch { /* private mode */ } } // on this phone only
function duel() {
  if (!revealed || S.around || !comparing()) return null; const key = `${today()},${S.plan}`, kept = pairs.get(key);
  if (kept) { const have = new Map(wearable().filter(i => !i.laundry).map(i => [i.id, i])); for (const k of ['left', 'right']) kept[k].pieces = kept[k].pieces.map(i => have.get(i.id)); if (['left', 'right'].every(k => kept[k].pieces.every(Boolean) && fits(kept[k].pieces, ctx(), S.best))) return kept; pairs.set(key, null); return null; } // a piece went to the wash, or the weather moved
  if (pairs.has(key) || !S.pair || touched() || alone()) return null;
  const [a, b] = ['agent', 'rules'].map(by => ({ by, pieces: ORDER.flatMap(c => S.pair[by].filter(i => i.category === c)) })); const two = days.agentLeft(today(), S.plan) ? { left: a, right: b } : { left: b, right: a }; pairs.set(key, two); return two;
}
function drawPair(lead, two) { // nothing in here may tell the two apart, for the eye, the ear or a look at the page
  S.two = [...two.left.pieces, ...two.right.pieces]; view.innerHTML = `<section class="today duel"><div class="pair" role="group" aria-label="Two outfits">${[['left', 'First'], ['right', 'Second']].map(([k, nth]) => `<button type="button" class="look" data-do="prefer" data-choice="${k}" aria-label="${nth} outfit: ${esc(two[k].pieces.map(called).join(', '))}">${flat(two[k].pieces)}</button>`).join('')}</div>${lead}
  <div class="card glass">${seg('plan', PLANS, S.plan, 'Plan')}<h2>Which would you wear?</h2><div class="acts"><button type="button" class="btn" data-do="prefer" data-choice="neither">Neither</button><button type="button" class="btn" data-do="prefer" data-choice="skip">Skip</button></div></div></section>`;
  fitNames(view);
}
function prefer(b) {
  const two = duel(), side = k => ({ by: two[k].by, ids: two[k].pieces.map(i => i.id) }); if (!two) return render();
  const it = { left: side('left'), right: side('right'), chosen: b.dataset.choice, at: stamp(), plan: S.plan }; S.test = { day: today(), ...it }; record(d => ({ ...d, test: it })); flush();
  refill(); render(); arrive(); $('[data-do=wear]')?.focus({ preventScroll: true });
}
const wearLabel = () => S.ahead ? chosen() ? icon('check', 18) + 'Planned' : 'Wear Tomorrow' : wornNow() ? icon('check', 18) + 'Wearing This' : 'Wear Today';
function captions() {
  if (S.tab !== 'today' || !S.outfit || !$('.why')) return;
  $('.why').innerHTML = why(); $('.why').scrollTop = 0;
  if ($('.deg').firstChild.data !== String(S.temp)) { $('.deg').firstChild.data = S.temp; $('.deg').ariaLabel = degLabel(); }
  if ($('.hello').innerHTML !== helloLine()) { $('.hello').innerHTML = helloLine(); fitHello(); }
  $('[data-do=wear]').innerHTML = wearLabel();
  $('.looks').innerHTML = more();
  const line = caseLine(); if (line !== S.line) { $('.case')?.remove(); $('.say').insertAdjacentHTML('beforebegin', S.line = line); }
  tint(); note();
}
// Puts a different piece in one place of the outfit. It follows the finger: the old one leaves at the speed it was let go, and the new one comes along behind it.
const drag = x => `translateX(${x}px) rotate(${x * 0.03}deg)`;
function place(it) { // the new picture on top of the old one, which is returned
  const el = $(`.hero .${it.category}`), old = $('img:last-of-type', el), next = Object.assign(new Image(), { src: src(it), alt: '', draggable: false });
  el.dataset.item = it.id; el.setAttribute('aria-label', clothLabel(it.category, it));
  if (still()) el.replaceChildren(next); else el.append(next);
  return { el, old, next };
}
const drop = (img, move) => move.finished.then(() => img.remove(), () => img.remove());
function swap(it, dir = 1, { x, v = 0 } = {}) {
  const { el, old, next } = place(it);
  if (!dir) return el.replaceChildren(next);
  if (still()) return;
  const w = el.clientWidth * 0.95, from = x ?? shiftX(old), out = -dir * w - from, how = { response: 0.42, damping: 0.88 };
  drop(old, spring(old, p => ({ transform: drag(from + out * p), opacity: Math.max(0, 1 - p * 1.25) }), { ...how, v: v / out }));
  spring(next, p => ({ transform: drag(dir * w * (1 - p)), opacity: Math.min(1, p * 1.6) }), { ...how, v: v / (-dir * w) });
}
// Lays a piece down: it comes in a little above its place, turned, and settles.
const LAID = ['bottom', 'top', 'layer', 'shoes'];
const land = (img, n) => spring(img, p => ({ transform: `translateY(${-28 * (1 - p)}px) rotate(${(n % 2 ? 4 : -4) * (1 - p)}deg) scale(${1 + 0.07 * (1 - p)})`, opacity: Math.min(1, p * 2) }), { response: 0.46, damping: 0.76, delay: n * 60 });
function lay(it, n) {
  const { old, next } = place(it);
  if (still()) return;
  const now = getComputedStyle(old), at = now.transform === 'none' ? '' : now.transform;
  drop(old, old.animate([{ opacity: now.opacity, transform: `${at} scale(1)` }, { opacity: 0, transform: `${at} scale(0.96)` }], { duration: 140, delay: n * 60, easing: 'ease-out', fill: 'both' }));
  land(next, n + 1);
}
const arrive = () => { if (!still()) LAID.forEach((cat, n) => { const img = $(`.hero .${cat} img`); if (img) land(img, n); }); };
function show(pieces, dir = 1) {
  if (dir) { flight?.(); settled(); }
  const same = $$('.hero .cloth').map(e => e.dataset.swipe).join() === pieces.map(i => i.category).join(); // what is drawn, because S.outfit may already be the new one
  S.outfit = pieces;
  if (S.tab !== 'today' || !same || !$('.hero') || duel()) { render(); if (dir && S.tab === 'today') arrive(); return; }
  let n = 0;
  for (const it of LAID.flatMap(c => pieces.filter(p => p.category === c))) { const el = $(`.hero .${it.category}`); if (el.dataset.item !== it.id || $('img:last-of-type', el).getAttribute('src') !== src(it)) dir ? lay(it, n++) : swap(it, 0); }
  captions();
}
function change(cat, dir, how) {
  const list = choices(cat), was = slot(cat), i = list.findIndex(x => x.id === was?.id), it = list[(i + dir + list.length) % list.length];
  if (!it || list.length < 2) return false;
  S.outfit = S.outfit.map(p => p.category === cat ? it : p);
  if (S.around && byId(S.around)?.category === cat) { S.around = null; $('.around').hidden = true; $('.case')?.removeAttribute('hidden'); }
  exchanged(cat, was, it); swap(it, dir, how); captions();
  return true;
}
{ // swiping a piece
  let g = null, moved = false;
  view.addEventListener('pointerdown', e => { const el = e.target.closest('[data-swipe]'); moved = false; if (el && e.isPrimary && !e.button) { g = { el, x: e.clientX, y: e.clientY, dx: 0, pace: tracker() }; g.pace.add(e.clientX, e.timeStamp); } });
  view.addEventListener('pointermove', e => {
    if (!g) return;
    const dx = e.clientX - g.x, dy = e.clientY - g.y;
    if (!moved) {
      if (Math.abs(dy) > 12 && Math.abs(dy) > Math.abs(dx)) { g = null; return; }
      if (Math.abs(dx) < 8) return;
      moved = true; g.el.setPointerCapture(e.pointerId);
      g.img = $('img:last-of-type', g.el); g.base = shiftX(g.img) - dx; g.img.getAnimations().forEach(a => a.cancel()); // picks up a piece that is still moving, where it is
    }
    g.dx = g.base + dx; g.pace.add(e.clientX, e.timeStamp); g.img.style.transform = drag(g.dx);
  });
  const end = e => {
    if (!g) return;
    const { el, img, dx, pace } = g, v = pace.speed(e.timeStamp); g = null;
    if (!moved) return;
    img.style.transform = '';
    const to = dx + v * 0.12, far = Math.abs(to) > 64 && to * dx > 0; // where the finger was heading
    if (e.type === 'pointerup' && far && change(el.dataset.swipe, dx < 0 ? 1 : -1, { x: dx, v })) return;
    if (dx && !still()) spring(img, p => ({ transform: drag(dx * (1 - p)) }), { response: 0.36, damping: 0.72, v: v / -dx });
  };
  view.addEventListener('pointerup', end); view.addEventListener('pointercancel', end);
  view.addEventListener('click', e => { if (moved) { moved = false; e.stopPropagation(); e.preventDefault(); } }, true);
  view.addEventListener('keydown', e => { const el = e.target.closest('[data-swipe]'), d = { ArrowRight: 1, ArrowLeft: -1 }[e.key]; if (el && d) { e.preventDefault(); change(el.dataset.swipe, d); } });
}
// Looks at tomorrow, or comes back to today. The other day waits in `S.other` as it was left, so nothing the user put together there is lost.
function turn(ahead) {
  if (!S.loaded || ahead === S.ahead) return; settled(); flight?.();
  const other = S.other; S.other = Object.fromEntries(['where', 'outfit', 'queue', 'at', 'picks', 'plan', 'temp', 'layer', 'shoes', 'around', 'fell'].map(k => [k, S[k]])); S.ahead = ahead;
  if (!other || ahead && plannedOn(viewDay())) S.where = null; // what was chosen for tomorrow is what tomorrow opens with
  else { // what came in meanwhile counts: a forecast, a pick, a piece that went to the wash
    Object.assign(S, other); const t = trip(viewDay())?.[1], have = new Set(wearable(viewDay()).filter(i => !i.laundry).map(i => i.id)), mine = touched() && S.outfit?.every(i => have.has(i.id));
    if (mine) S.outfit = S.outfit.map(i => byId(i.id)); S.temp = t?.in ? bag.tempOn(t, viewDay()) : tempNow(); refill(mine); if (mine) S.at = S.queue.findIndex(q => sameSet(q.pieces, S.outfit));
  }
  if (ahead) skyAhead(); render(); arrive(); $('.day')?.focus({ preventScroll: true });
}
// Chooses the outfit on screen for tomorrow, or takes that back.
async function choose() {
  const day = viewDay(), p = plannedOn(day), put = v => { const done = saveMe({ [planSlot(day)]: v, ...(S.me.planned?.day === day && { planned: null }) }); rethink(); return done; }; settled();
  if (chosen()) return put(null);
  const done = put({ day, plan: S.plan, ids: S.outfit.map(i => i.id), temp: S.temp, at: Date.now() }); worn();
  if (await done !== false) toast(p ? 'Changed for tomorrow' : 'Saved for tomorrow', 'Undo', () => put(p));
}
function shuffle() {
  if (S.queue.length < 2) return toast('That’s the only outfit your closet makes for this. Add a few pieces for more.');
  const plan = S.plan; stood(); if (live()) record(d => days.shuffled(d, plan)); S.at = (S.at + 1) % S.queue.length; show(S.queue[S.at].pieces);
}
// Logging an outfit: the pieces take a small knock one after another, and the check lands on the button.
function worn() {
  if (still()) return;
  const hit = knock();
  LAID.forEach((cat, n) => { const img = $(`.hero .${cat} img:last-of-type`); if (img) play(img, hit, k => ({ transform: `scale(${1 - 0.045 * k})` }), { delay: n * 45 }); });
  const check = $('[data-do=wear] .i'); if (check) spring(check, p => ({ transform: `scale(${p}) rotate(${-40 * (1 - p)}deg)` }), { response: 0.38, damping: 0.52 });
}
const eveningOf = w => w?.plan === 'evening';
async function wear() {
  if (S.ahead) return choose();
  stood(); const day = today(), before = S.wears.get(day), from = source(), tell = who => logged(day, who); settled();
  if (wornNow()) {
    if (before.also?.length) { const back = { ids: before.also, at: before.at, plan: eveningOf(before) ? 'work' : 'evening' }; S.wears.set(day, back); tell(); captions(); return write(() => store.set('wears', day, back)); }
    S.wears.delete(day); tell(); captions(); return write(() => store.remove('wears', day));
  }
  // A day has room for two outfits, one of them for the evening. Choosing again for the same part of the day corrects it.
  const also = before && eveningOf(before) !== (S.plan === 'evening') ? before.ids : before?.also, log = { ids: S.outfit.map(i => i.id), at: new Date().toISOString(), plan: S.plan, ...(also?.length && { also }) };
  S.wears.set(day, log); tell(from); captions(); worn();
  if (await write(() => store.set('wears', day, log)) === false) return;
  toast('Logged for today', 'Undo', () => { before ? S.wears.set(day, before) : S.wears.delete(day); tell(); captions(); write(() => before ? store.set('wears', day, before) : store.remove('wears', day)); });
}

/* What happened today, for the suggestions to learn from (js/days.js) */
// What is on screen belongs to `shown`, the day that was drawn. Just after midnight that is still the day before.
// Changes wait here for a moment and are saved together, a few seconds later or when Valet is left. Each is applied to the record as it is saved then.
const notes = []; let noteTimer = 0, lastAt = 0, drawnKey = '';
const stamp = () => lastAt = Math.max(Date.now(), lastAt + 1);
const record = (step, day = shown) => { notes.push([day, step]); noteTimer ||= setTimeout(flush, 4000); };
async function flush() {
  clearTimeout(noteTimer); noteTimer = 0; if (!store || !notes.length) return; const all = notes.splice(0);
  for (const day of new Set(all.map(n => n[0]))) {
    const mine = all.filter(n => n[0] === day);
    try { await store.edit('days', days.partId(day, phone()), was => { const now = days.saneDay(was, day), next = days.fitted(mine.reduce((d, [, step]) => step(d), now)); return was && JSON.stringify(next) === JSON.stringify(now) ? undefined : next; }); }
    catch (e) { console.warn('days', e); notes.unshift(...mine); if (notes.length > 500) notes.length = 0; else noteTimer ||= setTimeout(flush, 6e4); } // the clothes come first, so no message
  }
}
// Days with sample clothes are left out. What someone does with those says nothing about them.
const real = () => S.loaded && revealed && !wearable().some(i => i.sample), live = () => real() && !S.ahead; // choosing for tomorrow is no part of what happened today
// Who put the outfit on screen together, and its rank among theirs. The queue can change behind it, when a pick arrives late, so what it was first shown as counts.
const firstSeen = new Map();
function source() {
  const q = S.queue[S.at], ids = (S.outfit || []).map(i => i.id), key = [shown, S.plan, ...ids].join();
  const was = q && S.outfit && (q.planned || !q.mine) && sameSet(q.pieces, S.outfit) ? q.planned ? { by: 'planned' } : q.n ? { by: 'agent', n: q.n } : { by: 'rules', n: q.r } : firstSeen.get(key) || S.days.get(days.partId(shown, phone()))?.shown?.find(o => o.plan === S.plan && days.alike(o.ids, ids)); // that is from before Valet was opened again
  return was?.by ? { by: was.by, ...(was.n && { n: was.n }) } : { by: 'user' };
}
// Notes the outfit on screen, if it is another than before, once it has stood for a few seconds, was touched, or Valet is left with it. One that only
// flashed, until a forecast or a pick came in, was no suggestion.
const STAND = 3000; let glimpse = null, standTimer;
function note() {
  if (!real() || S.tab !== 'today' || document.hidden || !S.outfit || !$('.hero')) return; peek(viewDay()); if (S.ahead) return;
  const key = [shown, S.plan, S.temp, S.where, ...S.outfit.map(i => i.id)].join(); if (key === drawnKey) return; drawnKey = key;
  const [id, t] = trip(shown) || [], w = t?.in ? t.weather.days[shown] : skyNow(), from = source();
  const how = { place: t?.in ? { id, type: t.type } : 'home', temp: S.temp, ...(shown === today() && { rain: w?.rain ?? null, hand: t?.in ? !!w?.hand : handNow() }), had: wearable().filter(i => !i.laundry).map(i => i.id) };
  const look = { at: from.by === 'user' && chain ? chain.seen : stamp(), ...from, plan: S.plan, temp: S.temp, ids: S.outfit.map(i => i.id), ...(S.around && { around: S.around }) };
  glimpse = { day: shown, key: [shown, S.plan, ...look.ids].join(), from, step: d => days.saw(d, look, how) }; clearTimeout(standTimer); if (chain) stood(); else standTimer = setTimeout(stood, STAND);
}
function stood() { const g = glimpse; glimpse = null; clearTimeout(standTimer); if (!g) return; if (g.from.by !== 'user') firstSeen.set(g.key, g.from); record(g.step, g.day); }
for (const t of ['pointerdown', 'keydown']) view.addEventListener(t, stood, true);
// Swiping on through six tops is one swap, from the first to the one that is kept, also when the shoes were changed in between. `trail` holds the last
// swap of each kind of piece in this outfit, and `chain` the run of swipes under way: `seen` is what its outfits are noted as, one in place of the other.
let chain = null, trail = {}, asking = null, doubtTimer;
function exchanged(cat, was, it) {
  quiet(); if (!live()) return; stood();
  const last = trail[cat]?.s.to === was.id ? trail[cat] : null, more = last && !last.s.why, over = more ? last.over : last?.s, back = over?.from === it.id; // `over`: the swap before this one, which ended with an answer
  const s = { ...(more ? last.s : { at: stamp(), plan: S.plan, cat, from: was.id }), to: it.id }, seen = chain?.cat === cat && last ? chain.seen : more ? stamp() : s.at;
  record(d => { const next = days.swapped(d, back ? { ...s, to: s.from } : s, seen); return back ? days.swapped(next, { ...over, to: over.from }, seen) : next; });
  if (back || s.from === s.to) { delete trail[cat]; return void (chain = null); } // back where it was
  trail[cat] = { s, over }; chain = { cat, seen, s }; const first = byId(s.from), why = first ? days.doubts(first, it) : []; if (why.length) doubtTimer = setTimeout(ask, 900, s, why);
}
// Asks why, where the reason stands, for as long as Undo would show. Nothing moves, and nothing has to be answered.
function ask(s, why) {
  if (pressing) return void (doubtTimer = setTimeout(ask, 300, s, why));
  const row = $('.doubts'); if (s !== chain?.s || !row || sheet.open || document.hidden) return; asking = s;
  row.innerHTML = `<span aria-hidden="true">Why?</span>${why.map(w => `<button type="button" class="pill" data-do="doubt" data-why="${w}">${days.WHY[w]}</button>`).join('')}`; row.hidden = false; appear(row);
  doubtTimer = setTimeout(quiet, 6000);
}
function quiet() { clearTimeout(doubtTimer); asking = null; const row = $('.doubts'); if (row) row.hidden = true; }
function because(w) { const s = asking; chain = null; quiet(); if (!s) return; if (trail[s.cat]?.s === s) s.why = w; record(d => days.because(d, s.at, w)); }
function settled() { chain = null; trail = {}; quiet(); } // the user went on to something else
// The day's log changed. `from` is who had suggested the outfit.
function logged(day, from) { itemCache = null; const w = S.wears.get(day), now = { at: stamp(), ...from }; if (real()) record(d => days.wore(d, w, now), day); }

/* Did you wear this? */
const heardToday = () => !!S.heard && dayKey(new Date(S.heard)) === today(); // read from the account since this day began
// The last day Valet was open with the user's own clothes, when nothing was logged. Asked once, about the last outfit on screen.
function unlogged() {
  if (!S.loaded || new Date().getHours() < FROM_HOUR || account() && !heardToday()) return null; // another phone may know
  const day = [...S.days.keys()].map(days.dayOf).filter(d => d && d < today()).sort().at(-1); if (!day || daysBetween(day, today()) > 7 || S.wears.has(day)) return null;
  const d = days.whole(S.days, day), look = d.shown.at(-1), on = !d.asked && S.answered !== day && look?.ids.map(byId);
  return on && on.every(i => i && !i.sample) && ['top', 'bottom'].every(c => on.some(i => i.category === c)) ? { day, look, on, place: d.place } : null;
}
const wornWhen = day => daysBetween(day, today()) === 1 ? 'yesterday' : `on ${fromKey(day).toLocaleDateString('en-US', { weekday: 'long' })}`;
function wornLine() {
  const q = unlogged(); if (!q) return '';
  return `<div class="around case wore" ${S.around ? 'hidden' : ''}><button type="button" class="look-back" data-do="wore-look" aria-label="Did you wear this ${wornWhen(q.day)}? See the outfit"><i style="${mat(q.on)}">${flat(q.on)}</i><span>Worn ${wornWhen(q.day)}?</span></button><button type="button" class="text small" data-do="wore-yes">Yes</button><button type="button" class="text small" data-do="wore-no">No</button></div>`;
}
function wornSheet() {
  const q = unlogged(); if (!q) return captions();
  openSheet('Did You Wear This?', `<div class="mat last" style="${mat(q.on)}">${flat(q.on)}</div><p class="quiet">The last outfit on screen ${wornWhen(q.day)}. Nothing was logged that day.</p>
  <button type="button" class="btn wide" data-do="wore-no">Something Else</button><button type="button" class="btn main wide" data-do="wore-yes">Yes, I Wore This</button>`, { closed: () => { if (unlogged()?.day === q.day) { replied(q.day); captions(); } } }); // closing it is an answer too
}
function replied(day, on = true, no = false) { S.answered = on ? day : ''; record(d => days.answered(d, on, no), day); return flush(); }
async function answerWorn(yes) {
  const q = unlogged(); if (!q) return closeSheet(); const { day, look, place } = q, when = wornWhen(day);
  replied(day, true, !yes); if (sheet.open) closeSheet();
  if (!yes) { captions(); return toast(`Not worn ${when}`, 'Undo', () => { replied(day, false); captions(); }); }
  // As if it had been logged then: dated that day, and to the wash if that suitcase was unpacked since. What was worn at home goes by itself.
  const log = { ids: look.ids, at: new Date(look.at).toISOString(), plan: look.plan, late: true }, t = S.trips.get(place.id), home = t?.in && t.home && !t.off && new Set(bag.inside(t));
  const dirty = home ? q.on.filter(i => home.has(i.id) && !i.laundry && !(Date.parse(i.clean) > look.at) && ['top', 'bottom'].includes(i.category)) : []; // not what came out of the wash since
  const soil = on => { for (const { id, ...it } of dirty) { S.own.set(id, { ...it, laundry: on }); store.edit('items', id, now => ({ ...(now || it), laundry: on })).catch(console.error); } itemCache = null; };
  const put = w => { w ? S.wears.set(day, w) : S.wears.delete(day); const at = stamp(); record(d => days.wore(d, w, { at, by: look.by, n: look.n }), day); soil(!!w); rethink(); };
  put(log); if (await write(() => store.edit('wears', day, now => now ? undefined : log)) === false) return; flush();
  toast(`Logged for ${when.replace('on ', '')}`, 'Undo', () => { if (!S.wears.get(day)?.late) return; put(); replied(day, false); captions(); write(() => store.remove('wears', day)); }); // unless a real log came in meanwhile
}
// What was worn can't be suggested any more, because it is in the wash, or was the top of another day on this trip. The outfit on screen stays if it can.
function rethink() {
  const can = new Set(wearable(viewDay()).filter(i => !i.laundry).map(i => i.id)); if (!wornNow() && S.outfit?.some(i => !can.has(i.id))) { refill(); render(); return; }
  const was = S.queue[S.at]; refill(true); S.at = was ? S.queue.findIndex(q => sameSet(q.pieces, was.pieces)) : 0; captions();
}

/* Closet */
const NARROW = { brands: ['Brand', brandOptions], colors: ['Color', colorOptions], warmths: ['Warmth', warmthOptions] }, SORTS = { type: 'By Type', new: 'Newest', least: 'Least Worn', color: 'By Color' };
try { const was = localStorage.getItem('valet-sort'); if (Object.hasOwn(SORTS, was)) S.sort = was; } catch { /* private mode */ }
const picked = () => ({ category: S.filter, brands: S.brands, colors: S.colors, warmths: S.warmths }), narrowed = () => S.brands.length + S.colors.length + S.warmths.length;
const ticked = list => NARROW[list][1](items(), picked()).filter(o => S[list].includes(o.key ?? o.id));
const pill = (list, label = NARROW[list][0], on = ticked(list)) => `<button type="button" class="pill" data-do="narrow" data-list="${list}" aria-pressed="${!!on.length}" aria-label="${label}${on.length ? ': ' + esc(on.map(o => o.name).join(', ')) : ', all'}"><span>${on.length === 1 ? esc(on[0].name) : list === 'warmths' && on.length ? esc(on.map(o => o.name.split(' ')[0]).join(', ')) : on.length ? `${on.length} ${label}s` : label}</span>${icon('down', 12)}</button>`;
const pieceCount = n => `${n} ${n === 1 ? 'Piece' : 'Pieces'}`;
function narrowSheet(list) {
  const options = NARROW[list][1](items(), picked()).filter(o => list !== 'colors' || o.count || S.colors.includes(o.id)), bare = list === 'brands' && !options.some(o => o.key);
  openSheet(NARROW[list][0], `${bare ? '<p class="quiet">None of your pieces has a brand yet. Add it under Edit Details, and it shows up here.</p>' : `<div class="chips">${options.map(o => { const id = o.key ?? o.id; return `<button type="button" data-narrow="${esc(id)}" data-list="${list}" aria-pressed="${S[list].includes(id)}">${o.swatch ? `<i class="dot" style="background:${esc(o.swatch)}"></i>` : ''}<span>${esc(o.name)}</span><small>${o.count}</small></button>`; }).join('')}</div>`}
  <button type="button" class="btn main wide" data-do="close">Show ${pieceCount(filterCloset(items(), picked()).length)}</button>`, { left: '<button type="button" class="text" data-do="narrow-none" data-list="' + list + '">Clear</button>', right: '<span></span>' });
}
// While something is searched, S.query is a text, also an empty one, and the best matches come first. Otherwise it is null, and the chosen order counts.
function drawCloset() {
  const { count, last } = wearStats(), all = items(), asked = !!S.query?.trim(), time = i => i.added || '', tiles = new Map($$('.grid .piece', view).map(e => [e.dataset.item, e])), aside = $('.narrow', view)?.scrollLeft;
  const sorted = [...all].sort((a, b) => time(b).localeCompare(time(a))), byType = S.sort === 'type' && !asked;
  if (S.sort === 'least') sorted.sort((a, b) => (count[a.id] || 0) - (count[b.id] || 0) || (last[a.id] || '').localeCompare(last[b.id] || ''));
  if (S.sort === 'color') { const k = i => { const c = toLch(i.color); return c.c < 0.035 ? 1000 - c.l * 100 : c.h; }; sorted.sort((a, b) => k(a) - k(b)); }
  const found = asked ? searchCloset(sorted, S.query, called) : sorted, list = filterCloset(found, picked()).filter(i => S.filter === 'all' || !waiting(i)), own = all.some(i => !i.sample);
  const tile = i => `<button type="button" class="piece ${i.laundry ? 'wash' : ''} ${i.photo || !i.original ? '' : 'raw'}" data-item="${esc(i.id)}">${small(i, 'loading="lazy"').replace(/alt="[^"]*"/, 'alt=""')}<span data-name="${esc(called(i))}">${esc(called(i))}</span>${i.todo ? `<small>${i.todo.includes('details') ? 'Reading…' : i.todo.includes('cut') ? 'Cutting out…' : i.todo.includes('shot') ? 'Making the studio shot…' : 'Checking the color…'}</small>` : i.check ? '<small>Needs a look</small>' : i.laundry ? '<small>In the wash</small>' : S.sort === 'least' ? `<small>${count[i.id] ? `Worn ${count[i.id]}×` : 'Never worn'}</small>` : ''}</button>`;
  const empty = (title, text, what, label) => `<div class="empty"><h2>${title}</h2><p class="quiet">${text}</p><button type="button" class="btn" data-do="${what}">${label}</button></div>`;
  const nothing = asked && found.length ? empty(`${found.length === 1 ? 'One match' : `${found.length} matches`} elsewhere`, 'The category or filters above leave out what fits these words.', 'search-all', 'Search the Whole Closet')
    : asked ? empty('Nothing matches', `No piece fits “${esc(S.query.trim().slice(0, 40))}”. Try a brand, a color or a type.`, 'search-clear', 'Clear Search')
    : narrowed() ? empty('Nothing matches', 'No piece has that mix here.', 'clear-filters', 'Clear Filters') : '<p class="quiet">Nothing here yet.</p>';
  const total = narrowed() || asked ? `${list.length} of ${all.length}` : all.length || '';
  const rest = `${busyNote() ? `<div class="note" id="batch">${busyNote()}</div>` : !account() && own || account()?.expired ? `<div class="note"><p class="small">${account() ? 'You’re signed out, so new changes stay on this phone.' : 'Your closet is only on this phone. Sign in to keep it for good.'}</p><button type="button" class="text small" data-do="sign-in">Sign In</button></div>` : account() && S.unsaved ? `<div class="note"><p class="small">${esc(S.sync.message || 'Your latest changes aren’t in your account yet.')}</p><button type="button" class="text small" data-do="sync">Try Again</button></div>` : samplesOn() && all.some(i => i.sample) ? `<div class="note"><p class="small">${own ? 'Sample clothes are mixed in with yours.' : 'These are sample clothes, so you can look around.'}</p><button type="button" class="text small" data-do="clear-samples">${own ? 'Remove Samples' : 'Start Empty'}</button></div>` : ''}
  ${all.length ? `<div class="sift"><div class="stick">${seg('filter', { all: 'All', ...{ top: 'Tops', layer: 'Layers', bottom: 'Bottoms', shoes: 'Shoes' } }, S.filter, 'Category')}</div>
  <div class="narrow">${narrowed() ? `<button type="button" class="pill" data-do="clear-filters" aria-label="Clear Filters">${icon('x', 14)}</button>` : ''}${Object.keys(NARROW).map(l => pill(l)).join('')}${asked ? '' : `<select class="pick" id="sort" aria-label="Order">${Object.entries(SORTS).map(([k, v]) => `<option value="${k}" ${S.sort === k ? 'selected' : ''}>${v}</option>`).join('')}</select>`}</div></div>
  <div class="grid">${byType ? groupByType(list).map(g => `<section class="kind n${Math.min(3, g.items.length)}"><h2>${esc(g.name)} <span class="quiet">${g.items.length}</span></h2>${g.items.map(tile).join('')}</section>`).join('') : list.map(tile).join('')}</div>${list.length ? '' : nothing}` : `<div class="empty"><h2>Start with what you wore this week${you()}</h2><p class="quiet">Five or six pieces are enough for the first outfits. Lay each one flat and take a photo.</p><button type="button" class="btn main" data-do="add">Add Clothes</button></div>`}`;
  // The search field stays the same element while it is on screen, or an iPhone would put its keyboard away at every letter.
  if (S.query != null && $('#seek')) { $('.below').innerHTML = rest; $('.head [role=status]').textContent = asked ? `${total} pieces` : ''; }
  else view.innerHTML = `<section class="page">${S.query == null ? `<header class="head"><h1>Closet</h1><span class="quiet count">${total}</span>${all.length ? `<button type="button" class="round" data-do="search" aria-label="Search">${icon('search', 20)}</button>` : ''}</header>`
    : `<header class="head seeking"><h1 class="unseen">Closet</h1><input class="in" id="seek" type="search" value="${esc(S.query)}" placeholder="Brand, color, type…" aria-label="Search the closet" enterkeyhint="search" autocomplete="off" autocorrect="off" autocapitalize="none" spellcheck="false" maxlength="60"><button type="button" class="text" data-do="search-end">Cancel</button><span class="unseen" role="status">${asked ? `${total} pieces` : ''}</span></header>`}<div class="below">${rest}</div></section>`;
  if (aside && $('.narrow')) $('.narrow').scrollLeft = aside;
  // Tiles that didn't change stay as they are, so pictures don't flicker while photos are being added.
  for (const e of $$('.grid .piece', view)) { const h = e.outerHTML, old = tiles.get(e.dataset.item); if (old?.made === h) e.replaceWith(old); else e.made = h; }
  fitNames(view);
}
const clearFilters = () => { S.brands = []; S.colors = []; S.warmths = []; };

/* Sheets */
let onClose = null, checks = null, leaving = null, home = null, flight = null;
// `grow` is the picture that was tapped. It travels into the sheet's own picture, and back when the sheet is dismissed.
function openSheet(title, body, { left = '<button type="button" class="text" data-do="close">Close</button>', right = '<span></span>', closed, grow } = {}) {
  leaving?.(); flight?.(); home = grow?.closest('[data-item]')?.dataset.item || null;
  onClose = closed || null; checks = null;
  sheet.innerHTML = `<div class="bar">${left}<h2 id="sheet-title" tabindex="-1" data-name="${esc(title)}">${esc(title)}</h2>${right}</div><div class="body">${body}</div>`;
  sheet.style.translate = '';
  const fresh = !sheet.open;
  if (fresh) sheet.showModal();
  $('#sheet-title').focus({ preventScroll: true }); // or Safari picks the first button and draws a ring around it
  $('.body', sheet).scrollTop = 0; fitNames(sheet);
  if (fresh && !still()) { if (grow) fly(grow, $('.mat img', sheet)); travel(1); }
}
// Moves the sheet in (1) or out (0). One that stands on the bottom edge slides its whole height, a floating one only a little.
function travel(to, y = 0, v = 0) {
  const r = sheet.getBoundingClientRect(), whole = r.bottom - y >= innerHeight - 1, far = whole ? r.height + 16 : 48, start = to ? far : y, way = to ? -far : Math.max(24, far - y);
  return spring(sheet, p => ({ translate: `0 ${Math.max(0, start + way * p)}px`, opacity: whole ? 1 : Math.min(1, Math.max(0, to ? p * 1.5 : 1 - p)) }), { response: to ? 0.44 : 0.36, damping: 1, v: v / way });
}
const sunk = () => parseFloat(getComputedStyle(sheet).translate.split(' ')[1]) || 0; // how far below its place the sheet is right now
// Closed by the user, not because something was chosen in it: a piece goes back to where it came from.
function dismiss(y, v) {
  const from = $('.mat img', sheet), to = home && [...view.querySelectorAll('[data-item]')].find(e => e.dataset.item === home)?.querySelector('img:last-of-type'), at = from && !still() && seen($('.fly') || from);
  closeSheet(y, v);
  if (at && to) { const r = to.getBoundingClientRect(); if (r.bottom > 0 && r.top < innerHeight) fly(from, to, at); }
}
// The sheet is closed at once, so the page can be used right away. What still slides out is only its picture.
function closeSheet(y = 0, v = 0) {
  if (!sheet.open) return;
  const moving = sunk(); flight?.();
  sheet.close();
  if (still()) return;
  const shade = document.body.appendChild(Object.assign(document.createElement('i'), { className: 'shade' }));
  sheet.classList.add('leaving'); sheet.inert = true; sheet.style.translate = '';
  sheet.getAnimations().forEach(a => a.cancel());
  const out = travel(0, y || moving, v), dim = shade.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 260, easing: 'ease-out', fill: 'forwards' });
  leaving = () => { leaving = null; out.cancel(); dim.cancel(); shade.remove(); sheet.classList.remove('leaving'); sheet.inert = false; if (!sheet.open) sheet.innerHTML = ''; };
  out.finished.then(() => leaving?.(), () => {});
}
sheet.addEventListener('close', () => { document.body.append(toastEl); const f = onClose; onClose = null; if (!sheet.open) checks = null; f?.(); if (S.missed && !sheet.open) { S.missed = false; useSettings(); later(); } if (!leaving && !sheet.open) sheet.innerHTML = ''; if (S.tab === 'settings') render(); }); // the closet may have opened behind the sheet
sheet.addEventListener('cancel', e => { if (e.target === sheet) { e.preventDefault(); dismiss(); } });
sheet.addEventListener('click', e => { // on the page behind. Letting go of the bar also counts as a click on the sheet itself, so the place decides
  const r = sheet.getBoundingClientRect();
  if (e.target === sheet && (e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom)) dismiss();
});
{ let y0 = null, y = 0, held = 0, pace; // pull the bar down to dismiss. A sheet that is still moving is caught where it is
  const at = v => { y = Math.max(0, v); sheet.style.translate = `0 ${y}px`; };
  sheet.addEventListener('pointerdown', e => {
    if (!e.target.closest('.bar') || e.target.closest('button')) return;
    held = sunk(); y0 = e.clientY - held; pace = tracker(); pace.add(e.clientY, e.timeStamp);
    at(held); sheet.getAnimations().forEach(a => a.cancel()); sheet.setPointerCapture(e.pointerId);
  });
  sheet.addEventListener('pointermove', e => { if (y0 != null) { pace.add(e.clientY, e.timeStamp); at(e.clientY - y0); } });
  const end = e => {
    if (y0 == null) return;
    const v = pace.speed(e.timeStamp), from = y; y0 = null;
    if (e.type === 'pointerup' && from - held + v * 0.12 > 110) return dismiss(from, v);
    sheet.style.translate = '';
    if (from && !still()) spring(sheet, p => ({ translate: `0 ${Math.max(0, from * (1 - p))}px` }), { response: 0.36, damping: 1, v: v / -from });
  };
  sheet.addEventListener('pointerup', end); sheet.addEventListener('pointercancel', end);
}
// Where a picture really is inside its box, which may be wider or taller than the picture.
function seen(el, like = el) {
  const r = el.getBoundingClientRect(), ratio = like.naturalWidth / like.naturalHeight || r.width / r.height, w = Math.min(r.width, r.height * ratio), h = w / ratio;
  return { x: r.left + r.width / 2, y: r.top + r.height / 2, w, h };
}
function fly(from, to, at) { // `at` is where it starts, when the sheet around it has already begun to move
  if (!to || !from.isConnected || !HTMLElement.prototype.showPopover) return;
  const a = at || seen(from), b = seen(to, from), img = Object.assign(new Image(), { src: from.src, alt: '', className: 'fly', popover: 'manual' });
  if (!a.w || !b.w) return;
  Object.assign(img.style, { left: `${b.x - b.w / 2}px`, top: `${b.y - b.h / 2}px`, width: `${b.w}px`, height: `${b.h}px` });
  document.body.append(img); img.showPopover(); to.style.opacity = from.style.opacity = 0;
  const end = () => { to.style.opacity = from.style.opacity = ''; img.remove(); if (flight === end) flight = null; };
  flight = end;
  spring(img, p => ({ transform: `translate(${(a.x - b.x) * (1 - p)}px, ${(a.y - b.y) * (1 - p)}px) scale(${a.w / b.w + (1 - a.w / b.w) * p})` }), { response: 0.44, damping: 0.86 }).finished.then(() => to.decode?.()).then(end, end); // the sheet shows the whole picture, which may still be opening
}

function weatherSheet() {
  const u = trip(viewDay()), t = u?.[1].in ? u[1] : null, was = S.temp; S.slid = false;
  openSheet(S.ahead ? 'Weather Tomorrow' : 'Weather', `<div class="field"><span>Feels like <output id="t-out">${S.temp}</output>°F${t ? ` in ${esc(t.place)}` : ''}</span><input type="range" id="temp" min="0" max="105" value="${S.temp}" aria-label="Temperature"></div>
  ${t ? (t.city ? `<button type="button" class="btn wide" data-do="trip-weather" data-id="${esc(u[0])}">Use the City’s Forecast</button>` : '') : '<button type="button" class="btn wide" data-do="locate">Use My Location</button>'}
  <fieldset><legend>Layer</legend>${seg('layer', { auto: 'By Weather', on: 'Always', off: 'Never' }, S.layer, 'Layer')}</fieldset>
  <fieldset><legend>Shoes</legend>${seg('shoes', { on: 'Include', off: 'Leave Out' }, S.shoes, 'Shoes')}</fieldset>
  <p class="quiet small">Outfits add a layer below 66°.</p>`, { left: '<span></span>', right: '<button type="button" class="text" data-do="close">Done</button>', closed: () => {
    if (t) {
      const now = setTrip(u[0], x => { // another temperature dresses the day anew, from the suitcase
        const next = { ...x, set: { layer: S.layer, shoes: S.shoes } }; if (S.temp === was) return next;
        next.weather = { ...x.weather, days: { ...x.weather.days, [viewDay()]: { ...x.weather.days[viewDay()], temp: S.temp, hand: true } } }; return bag.replan(dayPieces(x), next, daysBetween(x.start, viewDay())) || next;
      }); if (now) refill(wornNow());
    }
    else { if (!S.slid) S.temp = tempNow(); refill(); saveSettings({ layer: S.layer, shoes: S.shoes, ...(S.slid && (S.ahead ? { next: { day: viewDay(), temp: S.temp } } : { temp: S.temp, hand: today() })) }); }
    render();
  } });
}
// Home is the city the user chose in Settings. It is never guessed from where the phone is.
const homeCity = () => saneCity(S.me.home);
try { localStorage.removeItem('valet-home'); } catch { /* private mode */ } // the guess that was kept before
const FAR = 150; // km from home that count as being away
const askedAway = day => { try { if (day) localStorage.setItem('valet-away', day); return localStorage.getItem('valet-away'); } catch { return S.askedAway = day || S.askedAway; } }; // once a day, on this phone
const position = async () => { const { coords } = await new Promise((ok, no) => navigator.geolocation.getCurrentPosition(ok, no, { timeout: 10000, maximumAge: 9e5 })); return { lat: coords.latitude, lon: coords.longitude }; };
async function locate(quiet) {
  const slides = S.slides;
  try {
    const here = await position();
    const home = homeCity();
    if (home && !trip() && apartKm(home, here) > FAR && askedAway() !== today()) { askedAway(today()); toast('You seem to be away from home', 'Tell Valet', awaySheet); }
    if (trip()?.[1].in) return true; // a trip has its own forecast
    if (!await skyAt(here)) return 'late';
    if (!quiet && slides !== S.slides) saveSettings({ geo: true }); // the slider was moved while waiting
    else if (!quiet) { saveSettings({ geo: true, hand: null }); if (!sheet.open || !$('#temp')) settle(); else { S.slid = false; S.temp = tempNow(); $('#temp').value = S.temp; $('#t-out').textContent = S.temp; } }
    return true;
  } catch { if (!quiet) toast('Couldn’t get your weather. Set it with the slider instead.'); return false; }
}
let asks = 0; // only the newest question counts. An answer to an older one is dropped, and that is no failure
async function skyAt(place) { const day = today(), n = ++asks, w = await dayAhead(place, day).catch(e => { if (n === asks) throw e; }); if (n !== asks) return false; sky = { day, ...w }; try { localStorage.setItem('valet-sky', JSON.stringify(sky)); } catch { /* private mode */ } return true; }
// Today's forecast, when Valet opens and when a new day begins: where the phone is if the user allowed that, else the home city.
let looking = null;
async function weatherToday(again) {
  if (looking && !again) return; const mine = looking = {};
  try {
    const found = S.settings.geo && await locate(true); if (found === 'late') return;
    if (!found) { const home = homeCity(); if (!home || trip()?.[1].in || !await skyAt(home)) return; }
    settle();
  } catch { /* no connection: what is known stays */ } finally { if (looking === mine) looking = null; }
}
// Tomorrow's forecast, for where the user will be: the trip's city, else where the phone is if that is allowed, else the home city. On the last day of a trip the
// phone is not there yet. `mine`: Use My Location was tapped.
let nextAsk = 0;
async function skyAhead(mine) {
  const day = viewDay(), u = trip(day), old = next?.day === day && next; if (u?.[1].in) return void tripWeather(u[0]);
  if (!mine && old && Date.now() - old.at < (nextNow() ? 36e5 : 2e4)) return; const n = ++nextAsk, slides = S.slides;
  const here = (mine || S.settings.geo && !trip()) && await position().catch(() => null), place = here || !mine && homeCity(), w = place && await dayAhead(place, day).catch(() => null);
  if (n !== nextAsk || !S.ahead || day !== viewDay()) return; if (w || !old) next = { ...w, day, at: Date.now() };
  if (mine && !w) toast('Couldn’t get your weather. Set it with the slider instead.');
  if (mine && w) { saveSettings({ geo: true, ...(slides === S.slides && { next: null }) }); if (slides === S.slides && sheet.open && $('#temp')) { S.slid = false; S.temp = tempNow(); $('#temp').value = S.temp; $('#t-out').textContent = S.temp; } }
  if (!sheet.open) settle();
}
function settle() { // an outfit that the user changed, or wears, stays
  if (sheet.open || pressing) return void setTimeout(settle, 300);
  if (trip(viewDay())?.[1].in) return; const was = S.temp, mine = touched(); S.temp = tempNow();
  if (S.temp !== was) refill(mine); later();
}
const touched = () => !!S.around || !!S.at || wornNow() || !S.outfit || !S.queue[0] || !sameSet(S.queue[0].pieces, S.outfit);
function awaySheet() {
  openSheet('Away From Home', `<p>Today is suggesting clothes from your closet at home. If you brought a suitcase, say what’s in it.</p><div class="big"><button type="button" data-do="trip-here">${icon('bag', 28)}<span><b>I Have a Suitcase</b><span>Say where you are and what you brought</span></span></button><button type="button" data-do="home-here">${icon('hanger', 28)}<span><b>This Is Home Now</b><span>My clothes are here with me</span></span></button></div>`);
}

/* The morning pick */
// It is made on the server before the user is up, and arrives with the closet. When it isn't there, the rules answer and this asks for it.
const styleNow = () => styleOf(S.me), pickFor = () => ({ day: today(), key: placeKey(trip(), homeCity()), style: ownStyle(S.me) });
const mineToWear = () => ['top', 'bottom'].every(c => wearable().some(i => i.category === c && !i.laundry && !i.sample));
const canPick = () => connected() && !!account() && !account().expired && new Date().getHours() >= FROM_HOUR && !(trip() && !trip()[1].in) && mineToWear() && !stands(S.pick, pickFor());
// A pick that has just come in is shown, unless the user already did something with the outfit. Then it waits behind Shuffle.
function takePick() {
  if (!S.loaded || S.ahead) return; if (sheet.open || pressing) return void setTimeout(takePick, 300); // `turn` looks at it too
  if (S.tab === 'today') whereabouts();
  const before = S.outfit, mine = !!before && touched(); refill(mine);
  if (mine) { if (S.outfit && !sameSet(S.queue[0]?.pieces || [], S.outfit)) S.at = -1; captions(); return; }
  const next = S.outfit; S.outfit = before; if (S.tab === 'today' && $('.hero') && next) show(next, revealed ? 1 : 0); else { S.outfit = next; if (S.tab === 'today') render(); else tint(); }
}
// Small copies of the pictures, made here because the server can't. The model looks at them, not at the big ones.
let shrinking = null;
const shrink = () => shrinking ||= (async () => {
  for (const photo of new Set([...S.own.values()].filter(i => i.photo && !i.hidden && !i.sample).map(i => i.photo))) {
    if (await store.hasSmall(photo)) continue;
    const big = await store.photoBlob(photo); if (!big) continue;
    const c = await readPhoto(big).catch(() => null), small = c && await smallJpeg(c, 384, '#e4e4e1'); if (c) c.width = 0; if (small) await store.saveSmall(photo, small); // on gray, or white clothes disappear
  }
})().catch(e => console.warn('small copies', e)).finally(() => { shrinking = null; });
let tried = { id: '', next: 0 }, guessed = false, atIt = false, restyled = -1e9;
const SETTLE = 8000; // after the style changed, for as long as Undo is on screen, no call is spent on it
// Runs whenever everything is saved to the account, because the server dresses the user from what is there.
async function askPick() {
  if (atIt || !S.loaded || !sync || S.sync.state !== 'saved' || S.batch.left || document.hidden || !connected() || !account() || account().expired) return;
  const soon = () => canPick() && (tried.id !== JSON.stringify(pickFor()) || Date.now() >= tried.next); let id, w; atIt = true;
  try {
    await shrink(); guessStyle(); if (!soon()) return; const wait = restyled + SETTLE - performance.now(); if (wait > 0) return void setTimeout(askPick, wait + 50);
    const s = await sync.now(); if (s.state !== 'saved' || !soon()) return; // it may have been made meanwhile
    const t = trip()?.[1]; w = t ? t.weather.days[today()] : handNow() ? { temp: S.temp } : skyNow(); if (!t && !homeCity() && !w) return;
    id = JSON.stringify(pickFor()); tried = { id, next: Date.now() + 6e5 }; S.asking = id; captions();
  } finally { atIt = false; } // a question that hangs overnight must not hold up the next day's
  try {
    const got = await morningPick(today(), w && { temp: w.temp, rain: w.rain || 0, before: w.before ?? null }); if (!got) throw new Error('unreadable');
    if (S.asking === id) S.asking = ''; if (newer(got) && got.day === today()) { S.pick = got; takePick(); }
    sync.now(); // so it is on this phone the next time, also offline
  } catch (e) {
    console.warn('pick', e?.code || e); if (tried.id !== id) return;
    const wait = e?.code === 'cap' ? 864e5 : e?.code === 'busy' ? 3e4 : e?.code === 'limit' ? 36e5 : 6e5; tried.next = Date.now() + wait; if (wait < 864e5) setTimeout(() => sync.now(), wait + 500);
  } finally { if (S.asking === id) { S.asking = ''; captions(); } }
}
const newer = pick => S.pick?.day !== pick.day || pick.at >= S.pick.at;
// Today's pick from the record, unless this phone already knows a newer one. True when it changed.
function readPick() { const pick = pickOn(S.record, today()); if (!pick || !newer(pick) || JSON.stringify(pick) === JSON.stringify(S.pick)) return false; S.pick = pick; return true; }
// The first guess at the user's style, once, when nothing was ever said about it.
async function guessStyle() {
  if (guessed || S.me.style != null || S.me.styleDraft != null || ownPieces() < ENOUGH) return; guessed = true;
  const text = await draftStyle().catch(e => { console.warn('style', e?.code || e); return ''; }); if (text && S.me.style == null) { await saveMe({ styleDraft: text }); if (S.tab === 'settings' && !sheet.open) render(); }
}
const ownPieces = () => owned().filter(i => !i.sample).length;

function itemSheet(id, grow) {
  const it = byId(id); if (!it) return;
  const { count, last } = wearStats(), n = count[id] || 0;
  const name = called(it), itself = soiled(today()).has(id) && !S.own.get(id)?.laundry;
  openSheet(name, `<div class="mat" style="${mat([it])}">${pic(it)}</div>
  <p class="quiet">${n ? `Worn ${n === 1 ? 'once' : n + ' times'}, last on ${longDate(last[id])}.` : 'Not worn yet.'}${it.brand && !saysBrand(name, it.brand) ? ` ${esc(it.brand)}.` : ''}</p>
  ${itself ? `<button type="button" class="btn main wide" data-do="still" data-id="${esc(id)}">Still Clean</button>` : `<button type="button" class="btn main wide" data-do="around" data-id="${esc(id)}" ${wearable().some(i => i.id === id && !i.laundry) ? '' : 'disabled'}>Build an Outfit Around It</button>`}
  ${trip()?.[1].in && !bag.inside(trip()[1]).includes(id) ? '<p class="quiet small">This one is at home.</p>' : !trip()?.[1].in && bag.onTheRoad(S.trips).has(id) ? '<p class="quiet small">This one is in a suitcase.</p>' : ''}
  ${toCheck(it) ? '<button type="button" class="btn wide" data-do="check">Take a Look</button>' : ''}
  ${S.tab === 'today' && choices(it.category).length > 1 ? `<button type="button" class="btn wide" data-do="swap" data-cat="${it.category}">Swap for Another</button>` : ''}
  ${S.tab === 'today' && it.category === 'shoes' ? '<button type="button" class="btn wide" data-do="no-shoes">Leave Shoes Out</button>' : ''}
  <div class="list"><button type="button" role="switch" aria-checked="${!!it.laundry}" data-do="laundry" data-id="${esc(id)}"><span class="who"><span>In the Wash</span><span class="small quiet" id="wash-line">${washLine(it)}</span></span><i class="switch"></i></button><button type="button" data-do="edit" data-id="${esc(id)}"><span>Edit Details</span>${icon('right', 16)}</button>${!it.photo && !it.sample && connected() ? `<button type="button" data-do="find" data-id="${esc(id)}"><span>Find a Store Photo</span>${icon('right', 16)}</button>` : ''}${it.original && connected() ? `<button type="button" data-do="restudio" data-id="${esc(id)}"><span>New Studio Shot</span>${icon('right', 16)}</button>` : ''}</div>
  <button type="button" class="btn red wide" data-do="delete" data-id="${esc(id)}">Remove From Closet</button>`, { grow });
}
// What the counting says about a piece, in one line, or nothing when it never goes by itself.
function washLine(it) {
  const rule = laundry(), most = wash.limit(it, rule), away = bag.onTheRoad(S.trips).has(it.id), times = n => n === 1 ? 'one wear' : `${n} wears`; if (!most || away || S.own.get(it.id)?.laundry) return '';
  if (soiled(today()).has(it.id)) return `By itself, after ${times(soiled(today()).get(it.id).n)}`;
  const c = wash.worn([it], S.wears, rule, today()).get(it.id), left = most - (c?.n || 0); return left <= 0 ? 'By itself tomorrow' : most === 1 ? 'By itself, the day after you wear it' : `By itself after ${left === most ? '' : left === 1 ? 'one more wear' : `${left} more wears`}${left === most ? times(left) : ''}`;
}
// Puts pieces in the wash, or brings them back, which starts their count again. Returns what undoes it.
function washing(ids, on) {
  const was = ids.map(id => [id, S.own.get(id)]), now = Date.now(), turn = i => on ? { ...i, laundry: true } : wash.back(i, now), all = ids.map(id => { const { id: _, ...it } = byId(id); return [id, S.own.get(id) || it]; });
  const again = () => { itemCache = null; if (S.fell && !touched()) S.where = null; }; // the outfit chosen for today may be possible again
  for (const [id, it] of all) S.own.set(id, turn(it)); again();
  const done = write(async () => { for (const [id, it] of all) await store.edit('items', id, i => turn(i || it)); });
  return { done, undo() { for (const [id, i] of was) S.own.set(id, { ...S.own.get(id), laundry: !!i?.laundry, clean: i?.clean }); again(); rethink(); write(async () => { for (const [id, i] of was) await store.edit('items', id, x => x && { ...x, laundry: !!i?.laundry, clean: i?.clean }); }); } };
}
async function removeItem(id) {
  const it = byId(id), old = S.own.get(id), name = called(it);
  closeSheet();
  const set = v => { v ? S.own.set(id, v) : S.own.delete(id); itemCache = null; if (S.around === id) S.around = null; refill(); render(); };
  const gone = it.sample ? { ...it, hidden: true } : null;
  set(gone);
  const photos = [it.photo, it.original].filter(Boolean);
  store?.hold(photos); // for as long as Undo is on screen, however long the phone sleeps
  if (await write(() => gone ? store.set('items', id, gone) : store.remove('items', id)) === false) { store?.release(photos); return set(old); }
  toast(`Removed ${name}`, 'Undo', () => { set(old); write(() => old ? store.set('items', id, old) : store.remove('items', id)).finally(() => { store.release(photos); batch?.wake(); }); },
    () => { store.release(photos); for (const p of photos) if (![...S.own.values()].some(i => i.photo === p || i.original === p)) store.dropPhoto(p); });
}

/* Adding clothes */
let D = null; // the piece being added or edited
function addSheet() {
  warmUp();
  openSheet('Add Clothes', `<div class="big"><button type="button" data-do="photos">${icon('camera', 28)}<span><b>Take or Choose Photos</b><span>One, or as many as you like at once</span></span></button>${connected() ? `<button type="button" data-do="find">${icon('tag', 28)}<span><b>Find It in a Store</b><span>Paste a link or type a style number</span></span></button>` : ''}<button type="button" data-do="manual">${icon('brush', 28)}<span><b>Enter Details Yourself</b><span>Drawn for you, no photo needed</span></span></button></div>
  <p class="quiet small">${connected() ? 'Hangers, folds and busy backgrounds are fine. Just get the whole piece in the frame, with nothing covering it.' : 'For the best cutout, lay one piece flat on a plain surface that contrasts with it, near a window, and shoot from straight above.'}</p>
  ${connected() ? '' : `<div class="list"><button type="button" data-do="${geminiOff() ? 'settings' : 'sign-in'}"><span>${geminiOff() ? 'Turn On Gemini' : 'Sign In for Store and Studio Photos'}</span>${icon('right', 16)}</button></div>`}`);
}
const sureOf = d => d.unsure && !d.touched?.has('category') ? KNOWN.filter(k => d.mine?.includes(k)) : KNOWN; // while nobody knows what a piece is, its details are placeholders, not the user's choice
const blank = extra => ({ shot: null, shooting: false, fix: '', name: '', brand: '', category: 'top', kind: 'shirt', color: '#8a8f98', pattern: '', warmth: 2, formality: 3, edge: 0, light: true, turns: 0, mode: 'clean', brush: null, strokes: [], touched: new Set(), hand: new Set(), ...extra }); // touched: not to be filled in. hand: a color or type the user corrected themselves
function startPhotos(files) {
  const d = usePhoto; usePhoto = null;
  if (d && d === D) { Object.assign(D, { files: [files[0]], n: 0, note: '', turns: 0, profile: null, from: null, touched: new Set([...D.touched, ...(D.id ? sureOf(D) : [])]) }); return loadPhoto(); } // a photo for the piece on screen
  if (files.length > 1) return addMany([...files]);
  D = blank({ files: [...files], n: 0 }); loadPhoto();
}
// Many photos go to js/batch.js, which saves them first and works through them while the closet stays usable.
async function addMany(files) {
  closeSheet(); if (S.tab !== 'closet') go('closet'); else scrollTo(0, 0);
  await ready; const { added, twice, unreadable, full, missed } = await batch.add(files), n = (k, one, many) => `${k} ${k === 1 ? one : many}`;
  if (missed) return toast(`${full ? 'This phone is out of space' : 'The phone’s storage stopped answering'}. ${n(missed, 'photo wasn’t', 'photos weren’t')} added${full ? '' : ', so choose them again'}.`);
  if (twice || unreadable) toast([added ? `${n(added, 'photo', 'photos')} saved` : '', twice ? `${n(twice, 'was', 'were')} already here` : '', unreadable ? `${n(unreadable, 'couldn’t', 'couldn’t')} be opened` : ''].filter(Boolean).join(', ') + '.');
}
// What the closet says while photos are being added, and after, when some need a look.
function busyNote() {
  const { saving, left, most, message, check } = S.batch, look = check ? `<button type="button" class="text small" data-do="check">Check ${check}</button>` : '';
  if (saving) return `<div class="busy"><p class="small"><b>Saving photo ${Math.min(saving.done + 1, saving.of)} of ${saving.of}</b><br>Keep Valet open for a moment.</p><div class="meter"><i style="width:${saving.done / saving.of * 100}%"></i></div></div>`;
  const wash = items().filter(i => i.laundry && !i.sample).length;
  if (left) return `<div class="busy"><p class="small" role="status"><b>${left} ${left === 1 ? 'photo' : 'photos'} to go</b><br>${esc(message || 'You can use Valet meanwhile. If you close it, this goes on next time.')}</p><div class="meter"><i style="width:${(1 - left / Math.max(most, left)) * 100}%"></i></div></div>${look}`;
  return check ? `<p class="small">${check === 1 ? 'One photo needs' : `${check} photos need`} a quick look.</p>${look}` : wash > 1 && account() && !account().expired ? `<p class="small">${wash} pieces are in the wash.</p><button type="button" class="text small" data-do="clean">All Clean</button>` : '';
}
function onBatch(s) {
  const had = !!busyNote(); S.batch = s;
  const el = $('#batch'), note = busyNote();
  if (el && note) { if (el.innerHTML !== note && !pressing) el.innerHTML = note; } else if (S.tab === 'closet' && had !== !!note) later();
  if (checks && sheet.open) drawChecks();
}
const REASON = { color: 'The studio shot’s color may be off.', shot: 'The studio shot didn’t work, so this is the cutout.', cut: 'The cutout came out empty, so this is your photo as it was.', type: 'Valet couldn’t tell what this is. Pick one.' };
function checkCard(id) {
  const i = S.own.get(id), b = S.batch.bad.find(x => x.id === id), button = (what, text, main) => `<button type="button" class="btn ${main ? 'main' : ''}" data-do="${what}" data-id="${esc(id)}">${text}</button>`;
  if (b) return `<div><h2>${esc(b.label)}</h2><p class="small">This photo couldn’t be opened, so it isn’t in your closet yet. ${b.lost ? 'Choose it again, or take a screenshot of it.' : 'Try again, or remove it here and use a screenshot of it.'}</p></div><div class="tools">${b.lost ? button('check-drop', 'OK', true) : button('check-open', 'Try Again', true) + button('check-drop', 'Remove')}</div>`;
  if (S.batch.opening?.includes(id)) return '<div><h2>Opening it again…</h2><p class="small" role="status">You can go on with the others.</p></div>';
  if (!i) return S.own.has(`i-${id}`) && !checks?.answered.has(id) ? `<div><h2>${esc(called(byId(`i-${id}`)))}</h2><p class="small" role="status">It’s in your closet now.</p></div>` : '';
  const top = `<div class="two"><figure><div class="mat"><img alt="" data-photo="${esc(i.original || '')}" src="${esc(urls.get(i.original) || NONE)}"></div><figcaption class="small quiet">Your photo</figcaption></figure><figure><div class="mat" style="${mat([i])}">${pic(i)}</div><figcaption class="small quiet">In your closet</figcaption></figure></div>`, says = t => `<div><h2>${esc(called(byId(id)))}</h2><p class="small" role="status">${t}</p></div>`;
  if (i.todo) return top + says('Working on it. You can go on with the others.');
  if (!toCheck(i)) return checks?.answered.has(id) ? '' : top + says('Done.');
  const type = i.check.includes('type');
  return `${top}${says(i.check.map(c => REASON[c]).join(' '))}
    ${type ? `<div class="chips">${Object.entries({ top: 'Top', layer: 'Layer', bottom: 'Bottom', shoes: 'Shoes' }).map(([k, v]) => `<button type="button" data-do="check-type" data-id="${esc(id)}" data-value="${k}">${v}</button>`).join('')}</div>` : ''}
    <div class="tools">${type ? '' : button('check-ok', 'Looks Right', true)}${i.check.includes('color') ? button('check-cutout', 'Use Cutout') : ''}${connected() || i.check.includes('cut') ? button('check-again', 'Try Again') : ''}${button('check-edit', 'Edit')}</div>`;
}
const toLook = () => [...[...S.own].filter(([, i]) => toCheck(i)).map(([id]) => id), ...S.batch.bad.map(b => b.id)];
function checkSheet() {
  const n = toLook().length; if (!n) { closeSheet(); return toast('All checked'); }
  openSheet(`${n} to Check`, '', { left: '<span></span>', right: '<button type="button" class="text" data-do="close">Done</button>' });
  checks = { cards: new Map(), answered: new Set() }; drawChecks();
}
// Cards change where they are and new ones go to the end, so nothing moves under a finger while work goes on. Only an answer takes a card away.
function drawChecks() {
  const body = $('.body', sheet), n = toLook().length;
  for (const id of toLook()) if (!checks.cards.has(id)) { const el = Object.assign(document.createElement('section'), { className: 'check' }); checks.cards.set(id, el); body.append(el); }
  for (const [id, el] of checks.cards) {
    const html = checkCard(id); if (el.made === html) continue;
    if (!html) { el.remove(); checks.cards.delete(id); continue; }
    if (el.made) el.style.minHeight = `${el.offsetHeight}px`; el.made = html; el.innerHTML = html;
    $$('[data-photo]', el).forEach(async e => { const p = e.dataset.photo, u = p && await store.photoUrl(p).catch(() => ''); if (u) e.src = u; });
  }
  if (!checks.cards.size) { closeSheet(); return toast('All checked'); }
  $('#sheet-title').textContent = $('#sheet-title').dataset.name = n ? `${n} to Check` : 'All Checked';
}
const answer = async (b, fn, gone) => { if (gone) checks?.answered.add(b.dataset.id); if (await write(fn) !== false) { itemCache = null; onBatch(batch.status()); } else checks?.answered.delete(b.dataset.id); };
const KNOWN = ['name', 'brand', 'category', 'kind', 'pattern', 'warmth', 'formality', 'color'];
let usePhoto = null;

/* Finding a piece in a store: by link or by style number */
let F = null; // the search on screen, and the piece it is for, if that piece exists already
function findSheet(text = '', piece = null, back = false) {
  F = { piece, on: new Set() };
  openSheet('Find in a Store', `<div class="field"><label for="find">Link, or brand and style number</label><input class="in" id="find" value="${esc(text)}" placeholder="Paste a link, or type Uniqlo 455957" maxlength="2000" autocapitalize="none" autocomplete="off" spellcheck="false" enterkeyhint="search"></div>
  <p id="find-note" role="status" hidden></p>
  <p class="quiet small">A product page brings its own photo and details. A page with many products lists them all, so you can ${piece ? 'pick the right one' : 'tick the ones you own'}.</p>
  <button type="button" class="btn main wide" data-do="find-go">Find It</button>`, { left: back ? '<button type="button" class="text" data-do="find-back">Back</button>' : '<button type="button" class="text" data-do="close">Cancel</button>', closed: () => { F = null; D = null; } });
}
async function findGo() {
  const f = F, q = $('#find').value.trim(), btn = $('[data-do=find-go]'), note = $('#find-note'); if (!q) return $('#find').focus();
  const link = isLink(q);
  btn.disabled = true; btn.textContent = link ? 'Reading the page…' : 'Searching stores…'; note.hidden = true;
  try {
    let list;
    if (link) {
      const page = await readPage(link); list = page.products;
      if (F === f && page.kind === 'list') return pickSheet(list, f.piece);
      if (F === f && !list[0].images.length && list[0].name) { btn.textContent = 'Checking other stores…'; const t = await lookUp(`${list[0].brand} ${list[0].name}`.trim()).catch(() => null); if (t?.images?.length) list[0].images = t.images; } // this store hides its photos
    }
    else {
      const t = await lookUp(q);
      if (!t?.name || !t.category) throw Object.assign(new Error('Couldn’t identify that one. Check the number, or paste a link to it.'), { code: 'none' });
      list = [{ name: t.name, brand: t.brand, images: t.images, details: t }];
    }
    if (F !== f) return;
    if (f.piece && !list[0].images.length) throw Object.assign(new Error('Found it, but not a photo of it. Paste a link to its page instead.'), { code: 'none' });
    addProducts(list.slice(0, 1), f.piece);
  } catch (e) {
    if (F !== f) return;
    btn.disabled = false; btn.textContent = 'Find It'; note.hidden = false;
    note.textContent = e?.code ? e.message : 'That didn’t work. Try again in a moment.';
  }
}
function pickSheet(list, piece) {
  F = { list, piece, on: new Set() };
  openSheet(piece ? 'Which One?' : 'Your Pieces', `<div class="picks">${list.map((p, i) => `<button type="button" data-pick-product="${i}" ${piece ? '' : 'aria-pressed="false"'}><span class="tile">${p.images[0] ? `<img src="${esc(p.images[0])}" alt="" loading="lazy" referrerpolicy="no-referrer">` : ''}<span class="tick">${icon('check', 14)}</span></span><span class="small">${esc(p.name)}</span></button>`).join('')}</div>
  ${piece ? '' : '<button type="button" class="btn main wide" data-do="add-picks" disabled>Tick What You Own</button>'}`, { left: '<button type="button" class="text" data-do="close">Cancel</button>', closed: () => { F = null; D = null; } });
}
// A product goes through the same steps as a photo. Its picture is the store's own, so nothing is redrawn unless asked.
function addProducts(list, piece) {
  F = null;
  if (piece) { D = { ...piece, files: list, n: 0, note: '', light: false, turns: 0, shot: null, mode: 'clean', touched: new Set([...piece.touched, ...(piece.id ? sureOf(piece) : [])]) }; return loadPhoto(); }
  D = blank({ files: list, n: 0, light: false });
  if (list[0].images.length) return loadPhoto();
  D.files = null; D.note = 'No store photo turned up, so this is a drawing for now.'; fillIn(facts(list[0])); formSheet();
}
// What the store says about a product wins. The color comes from the picture, because stores name colors freely.
const facts = (p, t) => ({ ...t, ...(p.details?.category ? p.details : t?.category ? {} : p.guess), name: p.details?.name || p.name || t?.name, brand: p.details?.brand || p.brand || t?.brand, color: t?.color || p.details?.color, pattern: t?.pattern || p.details?.pattern || '' });
const photoOf = item => { if (!item.images) return Promise.resolve(item); const i = item.pick || 0; item.got ||= {}; return item.got[i] ||= productPhoto(item.images[i]); };
async function read(item, turns) {
  const c = await readPhoto(await photoOf(item), turns);
  if (item.images) { const x = c.getContext('2d'); x.setTransform(1, 0, 0, 1, 0, 0); x.globalCompositeOperation = 'destination-over'; x.fillStyle = '#fff'; x.fillRect(0, 0, c.width, c.height); x.globalCompositeOperation = 'source-over'; } // some store pictures are see-through
  return c;
}

// Gemini takes a while, so the next photo starts while you check this one.
const jobs = new WeakMap();
function begin(item) {
  if (!connected() || !item || jobs.has(item)) return jobs.get(item);
  const job = { jpeg: read(item).then(c => smallJpeg(c, 1100)) };
  job.tag = job.jpeg.then(tagPhoto);
  if (!item.images) job.shot = Promise.allSettled([job.tag]).then(async ([t]) => trimStudio(await studioShot(await job.jpeg, { category: t.value?.category, name: t.value?.name })));
  job.tag.catch(() => {}); job.shot?.catch(() => {});
  jobs.set(item, job);
  return job;
}
async function loadPhoto() {
  const d = D, item = d.files[d.n], pick = item.pick, live = () => D === d && d.files[d.n] === item && item.pick === pick;
  d.busy = true; d.cut = null; formSheet(d.source);
  let source;
  try { source = await read(item, d.turns); } catch (e) { if (live()) badPhoto(d, item, e); return; }
  if (!live()) return;
  d.source = source;
  const job = d.turns ? jobs.get(item) : begin(item);
  if (job?.shot && !d.shot) watchShot(d, live, job.shot);
  const found = await findGarment(d.source, p => { const m = $('.meter i'); if (m && live()) { m.style.width = p * 100 + '%'; $('.work p').textContent = 'Getting the cutout tool ready. This happens once.'; } });
  if (!live()) return;
  Object.assign(d, found, { busy: false }); d.brush = null; d.strokes = [];
  recut(); formSheet(true);
  if (item.images) fillIn(facts(item));
  if (!job) return;
  d.tagging = true; status();
  try { const t = await job.tag; if (live()) fillIn(item.images ? facts(item, t) : t); } catch (e) { console.warn('tagging', e?.code || e); if (live()) { d.note = `The details couldn’t be read${d.sure ? '' : ', so check the category and type'}.`; d.tagging = false; formSheet(true); } }
  if (live()) { d.tagging = false; status(); begin(d.files[d.n + 1]); }
}
// One bad picture never costs the ones after it.
function badPhoto(d, item, e) {
  if (item.images?.length > 1) { item.images.splice(item.pick || 0, 1); item.pick = 0; item.got = null; jobs.delete(item); return loadPhoto(); }
  const text = item.images ? (e?.code === 'offline' ? e.message : 'The store didn’t let Valet load that photo.') : 'That photo couldn’t be opened. Try a JPEG or PNG.';
  if (d.n < d.files.length - 1) { nextPhoto(); return toast(item.images ? `Skipped ${item.name}. ${text}` : text); }
  if (item.images && d.files.length === 1 && !d.id) { Object.assign(d, { files: null, busy: false, source: null, note: `${text} This is a drawing for now.` }); fillIn(facts(item)); return formSheet(); }
  closeSheet(); toast(text);
}
function watchShot(d, live, promise) {
  d.shooting = true; d.shotError = ''; d.mode = 'studio';
  promise.then(c => { if (!live()) return; if (!c) throw new Error('Gemini returned an empty picture. Try again.'); d.shot = c; d.shooting = false; formSheet(true); })
    .catch(e => { if (!live()) return; d.shooting = false; d.shotError = e?.code ? e.message : 'The studio shot didn’t work. Try again, or use the cutout.'; if (!d.shot) d.mode = 'clean'; formSheet(true); toast(d.shotError); });
}
async function reshoot() {
  const d = D, file = d.files[d.n], live = () => D === d && d.files[d.n] === file, fix = $('#fix')?.value.trim() || '';
  d.fix = fix;
  watchShot(d, live, (async () => trimStudio(await studioShot(await smallJpeg(d.source, 1100), { category: d.category, name: d.name, fix })))());
  formSheet(true);
}
function recut() {
  const { width: w, height: h } = D.source;
  D.alpha = alphaFrom(D.mask, w, h, D.edge, D.brush);
  D.cut = compose(D.source, D.alpha, { light: D.light });
  if (D.cut && !D.colorKnown && !D.touched.has('color')) D.color = mainColor(D.cut);
}
function fillIn(t) {
  for (const k of ['name', 'brand', 'category', 'kind', 'pattern', 'warmth', 'formality', 'color']) {
    if (D.touched.has(k) || t[k] == null || t[k] === '') continue;
    D[k] = t[k];
    if (k === 'color') D.colorKnown = true; // corrected for warm indoor light, so better than raw pixels
  }
  if (t.category) { D.sure = true; D.unsure = false; }
  if (t.profile) D.profile = t.profile;
  D.pattern = D.touched.has('pattern') ? D.pattern : t.pattern || '';
  formSheet(true);
}
const status = () => { const s = $('#tag-status'); if (s) s.textContent = D.tagging ? 'Reading the details…' : ''; };
function preview() {
  if (D.mode === 'studio' && D.source) return D.shooting ? '<canvas id="ghost"></canvas><div class="shoot"><span></span>Making the studio shot</div>' : '<canvas id="shot"></canvas>';
  if (D.busy) return `<div class="work"><p class="quiet">Cutting out the background…</p><div class="meter"><i></i></div></div>`;
  if (D.mode === 'original') return '<canvas id="original"></canvas>';
  if (D.mode === 'touch') return '<canvas id="touch" class="plain"></canvas>';
  if (D.source) return D.cut ? '<canvas id="cut"></canvas>' : '<p class="quiet work">No garment found. Drag the slider toward Keep More, or try a plainer background.</p>';
  return `<img alt="" src="${esc(D.photo ? urls.get(D.photo) : draw(D.kind, D.color, D.pattern))}">`;
}
function paintPreview() {
  const m = $('#preview'); if (!m) return;
  m.setAttribute('style', mat([D])); m.innerHTML = preview();
  const put = (id, c) => { const el = $(id); if (el && c) { el.width = c.width; el.height = c.height; el.getContext('2d').drawImage(c, 0, 0); } };
  put('#cut', D.cut); put('#original', D.source); put('#shot', D.shot); put('#ghost', D.cut || D.source); if (D.mode === 'touch') paintTouch();
}
// A name that isn't the user's follows the color and type they corrected.
const agreeing = (piece, d) => d.named != null || !d.hand.size || piece.name === NEW || isTyped(piece) ? piece.name : corrected(piece, { color: d.hand.has('color') && d.colorWas, kind: d.hand.has('kind') });
// The name the form shows. Until the user types one, it is the name the piece will have, so it follows the brand.
function draftName() {
  if (D.named != null || !D.name) return D.name;
  const id = D.id || 'draft', draft = { ...D, id, typed: D.id ? D.typed : false, added: D.added || '9999' }; draft.name = agreeing(draft, D);
  return nameAll([...items().filter(i => i.id !== id), draft], i => i.name === NEW).get(id);
}
function formSheet(keepScroll) {
  const top = keepScroll ? $('.body', sheet)?.scrollTop : 0, many = D.files?.length > 1, focus = document.activeElement?.id;
  const title = D.id ? 'Edit Details' : many ? `${D.n + 1} of ${D.files.length}` : 'New Piece';
  const item = D.files?.[D.n], shots = item?.images?.length > 1 ? item.images : null;
  openSheet(title, `<div class="mat" id="preview"></div>
  ${shots ? `<div class="shots" role="group" aria-label="Store photos">${shots.map((u, i) => `<button type="button" data-shot="${i}" aria-pressed="${i === (item.pick || 0)}" aria-label="Photo ${i + 1} of ${shots.length}"><img src="${esc(u)}" alt="" referrerpolicy="no-referrer"></button>`).join('')}</div>` : ''}
  ${D.source && !D.busy ? `${seg('mode', { ...(D.shot || D.shooting ? { studio: 'Studio' } : {}), clean: 'Cutout', original: 'Original' }, D.mode === 'touch' ? 'clean' : D.mode, 'Photo')}
    ${D.mode === 'studio' && !D.shooting ? `<p class="small quiet" style="margin:-6px 0">Redrawn by Gemini. Compare the color, logos and details with the original.</p><div class="field"><label for="fix">Anything to fix?</label><input class="in" id="fix" value="${esc(D.fix)}" placeholder="Collar should be darker" maxlength="200" autocomplete="off"></div><button type="button" class="btn wide" data-do="reshoot">${icon('rotate', 18)}Make Another</button>` : ''}
    ${connected() && !D.shot && !D.shooting && D.mode === 'clean' ? `<button type="button" class="btn wide" data-do="reshoot">${icon('wand', 18)}Make Studio Shot</button>` : ''}
    ${D.mode === 'clean' ? `<div class="field"><div class="row small quiet"><span>Keep More</span><span>Trim More</span></div><input type="range" id="edge" min="-100" max="100" value="${D.edge * 100}" aria-label="Cutout edge"></div>
    <div class="tools calm"><button type="button" class="btn" data-do="rotate">${icon('rotate', 18)}Rotate</button><button type="button" class="btn" data-do="light" aria-pressed="${D.light}">${D.light ? icon('check', 18) + 'Brightened' : 'Brighten'}</button><button type="button" class="btn" data-do="touch">${icon('eraser', 18)}Touch Up</button></div>` : ''}
    ${D.mode === 'touch' ? `<div class="tools"><button type="button" class="btn" data-do="touch-done">${icon('check', 18)}Done</button><button type="button" class="btn" data-do="erase" aria-pressed="${D.tool !== 1}">Erase</button><button type="button" class="btn" data-do="restore" aria-pressed="${D.tool === 1}">Restore</button><button type="button" class="btn" data-do="undo-brush" ${D.strokes.length ? '' : 'disabled'} aria-label="Undo">${icon('undo', 18)}</button></div>` : ''}` : ''}
  ${D.note ? `<p class="small quiet">${esc(D.note)}</p>` : ''}
  ${!D.source && !D.busy && !D.photo ? `<div class="tools calm"><button type="button" class="btn" data-do="use-photo">${icon('camera', 18)}Use a Photo</button>${connected() ? `<button type="button" class="btn" data-do="find">${icon('tag', 18)}Find in a Store</button>` : ''}</div>` : ''}
  <p class="small quiet" id="tag-status" role="status" style="margin:-8px 0"></p>
  <label class="field"><span>Name</span><input class="in" id="f-name" value="${esc(draftName())}" placeholder="Navy Linen Shirt" maxlength="80" autocomplete="off"></label>
  <fieldset><legend>Category</legend>${seg('category', { top: 'Top', layer: 'Layer', bottom: 'Bottom', shoes: 'Shoes' }, D.unsure && !D.touched.has('category') ? '' : D.category, 'Category')}</fieldset>
  <div class="two"><label class="field"><span>Type</span><select class="in" id="f-kind">${Object.entries(KINDS[D.category]).map(([k, v]) => `<option value="${k}" ${D.kind === k ? 'selected' : ''}>${v}</option>`).join('')}</select></label>
  <label class="field"><span>Pattern</span><select class="in" id="f-pattern">${Object.entries({ '': 'Solid', striped: 'Striped', pinstriped: 'Pinstriped', checked: 'Checked', other: 'Other' }).map(([k, v]) => `<option value="${k}" ${D.pattern === k ? 'selected' : ''}>${v}</option>`).join('')}</select></label></div>
  <fieldset><legend>Warmth</legend>${seg('warmth', { 1: 'Airy', 2: 'Light', 3: 'Mid', 4: 'Warm', 5: 'Heavy' }, D.warmth, 'Warmth')}</fieldset>
  <fieldset><legend>Dressiness</legend>${seg('formality', { 1: 'Lazy', 2: 'Casual', 3: 'Smart', 4: 'Dressy', 5: 'Formal' }, D.formality, 'Dressiness')}</fieldset>
  <div class="row"><label for="f-color" style="font-weight:600;font-size:.875rem">Main color</label><input type="color" id="f-color" value="${D.color}"></div>
  <label class="field"><span>Brand (optional)</span><input class="in" id="f-brand" value="${esc(D.brand)}" maxlength="40" autocomplete="off"></label>
  ${many && D.n < D.files.length - 1 ? '<button type="button" class="btn wide" data-do="skip">Skip This One</button>' : ''}`,
  { left: '<button type="button" class="text" data-do="close">Cancel</button>', right: `<button type="button" class="btn main" data-do="save" ${D.busy || D.saving ? 'disabled' : ''}>${many && D.n < D.files.length - 1 ? 'Save, Next' : 'Save'}</button>`, closed: () => { D = null; } });
  paintPreview(); status();
  if (top) $('.body', sheet).scrollTop = top;
  if (keepScroll && focus) document.getElementById(focus)?.focus({ preventScroll: true });
}
function paintTouch() {
  const c = $('#touch'), { width: w, height: h } = D.source, x = c.getContext('2d');
  c.width = w; c.height = h;
  x.globalAlpha = 0.22; x.drawImage(D.source, 0, 0); x.globalAlpha = 1;
  const layer = Object.assign(document.createElement('canvas'), { width: w, height: h }), lx = layer.getContext('2d');
  lx.drawImage(D.source, 0, 0);
  const im = lx.getImageData(0, 0, w, h); for (let i = 0; i < D.alpha.length; i++) im.data[i * 4 + 3] = D.alpha[i];
  lx.putImageData(im, 0, 0); x.drawImage(layer, 0, 0);
  const radius = Math.round(Math.max(w, h) * 0.028);
  let last = null;
  const at = e => { const b = c.getBoundingClientRect(), k = Math.min(b.width / w, b.height / h); return [(e.clientX - b.left - (b.width - w * k) / 2) / k, (e.clientY - b.top - (b.height - h * k) / 2) / k]; };
  const dab = (px, py) => {
    const v = D.tool === 1 ? 1 : -1;
    for (let yy = Math.max(0, py - radius | 0); yy < Math.min(h, py + radius); yy++) for (let xx = Math.max(0, px - radius | 0); xx < Math.min(w, px + radius); xx++) if ((xx - px) ** 2 + (yy - py) ** 2 < radius * radius) D.brush[yy * w + xx] = v;
    x.fillStyle = v > 0 ? 'rgb(255 255 255 / .5)' : 'rgb(0 0 0 / .45)'; x.beginPath(); x.arc(px, py, radius, 0, 7); x.fill();
  };
  c.onpointerdown = e => { e.preventDefault(); c.setPointerCapture(e.pointerId); D.strokes.push(D.brush ? D.brush.slice() : null); if (D.strokes.length > 8) D.strokes.shift(); D.brush ||= new Int8Array(w * h); last = at(e); dab(...last); };
  c.onpointermove = e => { if (!last) return; const p = at(e), n = Math.max(1, Math.hypot(p[0] - last[0], p[1] - last[1]) / (radius * 0.5) | 0); for (let i = 1; i <= n; i++) dab(last[0] + (p[0] - last[0]) * i / n, last[1] + (p[1] - last[1]) * i / n); last = p; };
  c.onpointerup = c.onpointercancel = () => { if (!last) return; last = null; recut(); paintTouch(); const u = $('[data-do=undo-brush]'); if (u) u.disabled = false; };
}
async function saveItem() {
  const d = D, btn = $('[data-do=save]', sheet), now = S.own.get(d.id); if (d.saving) return;
  if (d.id && !now && !SAMPLES.some(s => s.id === d.id)) return toast('This piece was removed somewhere else, so it can’t be saved.');
  if (d.tagging && !d.sure && !d.touched.has('category')) return toast('Still reading the details. Wait a moment, or pick the category yourself.');
  if (d.unsure && !d.touched.has('category') && now && (d.source || !now.todo?.includes('details')) && waiting(now)) return toast('Pick a category first.');
  const use = d.mode === 'studio' || d.mode === 'original' && d.shot ? d.shot : d.cut || d.files?.[d.n]?.images && d.source;
  if (d.source && d.mode === 'studio' && !d.shot) return toast('The studio shot is still on its way. Wait a moment, or pick Cutout to save now.');
  if (d.source && !use) return toast('The cutout is empty. Drag the slider toward Keep More first.');
  const old = [now?.photo, now?.original];
  d.saving = true; btn.disabled = true;
  const kindName = `${colorName(d.color)} ${KINDS[d.category][d.kind]}`.replace(/\b[a-z]/g, c => c.toUpperCase());
  const it = { name: d.name.trim() || kindName, brand: d.brand.trim(), category: d.category, kind: d.kind, color: d.color, pattern: d.pattern, warmth: +d.warmth, formality: +d.formality, added: d.added || new Date().toISOString() };
  // This form may have been open while Gemini, or another phone, changed the piece. Only what was touched here replaces what is saved now, and it stays the user's from then on.
  const rest = now => {
    const was = now ? sane(now) : null, o = { ...it }, own = KNOWN.filter(k => d.touched.has(k) || was?.mine?.includes(k));
    if (was && d.id && !d.source) for (const k of KNOWN) if (!d.touched.has(k) && was[k] != null) o[k] = was[k];
    for (const k of ['photo', 'original', 'laundry', 'clean', 'sample', ...(d.source ? [] : ['from', 'profile', 'todo', 'by', 'since', 'tone', 'read'])]) if (o[k] == null && (was || d)[k] != null) o[k] = (was || d)[k];
    if (d.source) { if (d.profile) o.profile = d.profile; if (!o.from && d.from) o.from = d.from; }
    if (was?.check?.includes('type') && !d.source && !own.includes('category')) o.check = ['type'];
    if (o.todo) o.mine = own;
    const typed = d.named ?? (d.id ? was?.typed ?? (was?.mine?.includes('name') || d.typed) : false); if (typed != null) o.typed = typed; // whose words the name is
    o.name = agreeing({ ...o, mine: was?.mine }, d);
    if (!o.todo?.includes('details') && !o.check && o.name === NEW) { o.name = named(o); o.typed = false; }
    return o;
  };
  let id = d.id;
  const ok = await write(async () => {
    const chosen = d.files?.[d.n]; if (d.source && chosen instanceof File) it.from = await fingerprint(chosen).catch(() => undefined);
    if (d.source) { it.photo = await store.savePhoto(await toBlob(use)); it.original = await store.savePhoto(await smallJpeg(d.source)); await learn([it]); }
    id ||= 'i-' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
    const full = await store.edit('items', id, now => rest(now || S.own.get(d.id))); S.own.set(id, safeItem(full)); itemCache = null;
    if (d.source && d.id) for (const p of old) if (p) store.dropPhoto(p);
    return true;
  });
  d.saving = false;
  if (!ok) { const b = $('[data-do=save]', sheet); if (b && D === d) b.disabled = false; return; }
  if (S.outfit) S.outfit = S.outfit.map(p => byId(p.id) || p);
  if (!d.id && !filterCloset([it], picked()).length) { S.filter = 'all'; clearFilters(); } if (!d.id) S.query = null; // never hide what was just added
  refill(wornNow()); render();
  if (D !== d) return toast(`Added ${called(byId(id))}`); // the form was closed while this was saving
  if (d.files && d.n < d.files.length - 1) return nextPhoto();
  if (d.back && [...S.own.values()].some(toCheck)) return checkSheet();
  closeSheet(); toast(d.id ? 'Saved' : `Added ${called(byId(id))}`);
}
// A piece whose type isn't known yet opens without one chosen, so the default never passes for an answer.
function editPiece(id, back) { const it = byId(id); if (!it) return; D = blank({ ...it, laundry: S.own.get(id)?.laundry, name: it.name === NEW ? '' : it.name, unsure: waiting(it), back }); formSheet(); }
function nextPhoto() { D = blank({ files: D.files, n: D.n + 1, light: !D.files[D.n + 1].images }); loadPhoto(); }
/* Trips */
const pieces = ids => (ids || []).map(byId).filter(Boolean);
const span = t => t.days === 1 ? longDate(t.start) : `${longDate(t.start)} to ${longDate(bag.lastDay(t))}`;
const packing = (id, t) => bag.packable(owned(), S.trips, t.start, today(), id); // what could go on this trip
// Packs from what no other planned trip is counting on, or from everything when too little of that is right for this kind of trip.
function planBag(id, t, seed) { 
  const all = packing(id, t), taken = bag.spoken(S.trips, id, t), dress = t.type === 'business' ? 3.5 : 1.8, left = (c, n) => all.filter(i => i.category === c && !taken.has(i.id) && Math.abs(i.formality - dress) <= 1.2).length >= n, spare = { top: left('top', Math.min(t.days, 3)), bottom: left('bottom', 1) }; // a coat and shoes can go on both trips
  const made = bag.plan(all.filter(i => !spare[i.category] || !taken.has(i.id)), t, seed), right = made?.looks.every(l => pieces(l.ids).every(i => Math.abs(i.formality - (l.plan === 'casual' ? 1.8 : 3.5)) <= 1.8));
  return right ? made : bag.plan(all, t, seed) || made;
}
// Changes a trip from how it is right now, because its weather may have arrived meanwhile.
function setTrip(id, fn) { const t = S.trips.get(id); if (!t) return null; const now = bag.saneTrip(fn(t)); S.trips.set(id, now); itemCache = null; write(() => store.set('trips', id, now)); return now; }
const over = t => t.home || t.off || !t.in && bag.lastDay(t) < today();
const stateOf = t => t.off ? 'Didn’t go' : t.home ? 'Unpacked' : t.in ? (bag.lastDay(t) < today() ? 'Ready to unpack' : t.start <= today() ? 'You’re there now' : 'Packed') : bag.lastDay(t) < today() ? 'Past' : 'Not packed yet';
function drawTrips() {
  const t = S.trip && S.trips.get(S.trip);
  if (t) return drawTrip(S.trip, t);
  const card = ([id, t]) => { const p = pieces(t.ids); return `<button type="button" class="trip" style="${mat(p)}" data-trip="${esc(id)}"><span class="trip-text"><strong>${esc(t.place)}</strong><span class="small">${span(t)}</span><span class="small">${stateOf(t)}, ${pieceCount(p.length).toLowerCase()}</span></span>${flat(pieces(t.looks[0]?.ids))}</button>`; };
  const all = [...S.trips], next = all.filter(([, t]) => !over(t)).sort((a, b) => a[1].start.localeCompare(b[1].start)), past = all.filter(([, t]) => over(t)).sort((a, b) => b[1].start.localeCompare(a[1].start));
  view.innerHTML = `<section class="page"><header class="head"><h1>Trips</h1>${all.length ? '<button type="button" class="btn" style="min-height:44px" data-do="new-trip">Plan a Trip</button>' : ''}</header>
  ${next.length ? `<div class="trips">${next.map(card).join('')}</div>` : ''}${past.length ? `${next.length ? '<h2>Before</h2>' : ''}<div class="trips">${past.map(card).join('')}</div>` : ''}
  ${all.length ? '' : `<div class="empty"><div class="ghost">${[['blazer', '#253253'], ['trousers', '#cfc3a9'], ['shirt', '#dfe9f5', 'pinstriped'], ['loafers', '#6d4128']].map(a => `<img alt="" src="${draw(...a)}">`).join('')}</div><h2>Pack less, repeat smarter</h2><p class="quiet">Say where and how long${you()}. Valet checks the weather, finds the fewest pieces that cover every day, and dresses you from your suitcase while you’re away.</p><button type="button" class="btn main" data-do="new-trip">Plan a Trip</button></div>`}</section>`;
}
const EXTRAS = t => ['Underwear, ' + (t.days + 1), 'Socks, ' + (t.days + 1) + ' pairs', 'Sleepwear', 'Toiletries', 'Chargers'];
const leftToPack = t => pieces(t.ids).filter(i => !t.packed[i.id]).length + EXTRAS(t).filter(e => !t.packed[e]).length;
const leftText = t => { const n = leftToPack(t); return n ? `${n} left to pack` : 'All packed'; };
const dayName = k => fromKey(k).toLocaleDateString('en-US', { weekday: 'short', day: 'numeric' });
const skies = (t, day) => { const w = t.weather.days[day]; return w ? `${w.temp}°${w.rain >= 50 ? ', rain' : ''}${w.usual ? ', usually' : ''}` : `${t.temp}°`; };
function tripNote(id, t) {
  const b = (what, text, main) => `<button type="button" class="btn ${main ? 'main' : ''}" data-do="${what}" data-id="${esc(id)}">${text}</button>`, box = (text, ...buttons) => `<div class="offer"><p>${text}</p>${buttons.some(Boolean) ? `<div class="tools">${buttons.join('')}</div>` : ''}</div>`, now = today(), last = bag.lastDay(t);
  if (t.off) return box('You didn’t go on this trip.');
  if (t.home) return box(`Unpacked on ${longDate(dayKey(new Date(t.home)))}.`);
  if (t.in && last < now) return box('Welcome back. What you wore goes to the wash, and the rest back to the closet.', b('unpack', 'Unpack', true));
  if (t.in && t.start <= now) return box(`Today dresses you from this suitcase until ${upTo(last)}. Tap a piece that isn’t here after all.`, b('stay', 'Staying Longer'), b('unpack', 'Unpack Now'));
  if (t.in) return box(`Packed. From ${upTo(t.start) === 'tomorrow' ? 'tomorrow' : longDate(t.start)}, Today suggests only what’s in here.`, b('open-bag', 'Open It Again'));
  if (last < now) return box('This trip is over, and its suitcase was never closed.');
  return box(`Tick each piece as it goes in${t.ids.some(i => t.packed[i]) ? '' : ', or close the suitcase in one go'}.`, b('all-in', 'Everything’s In', true));
}
function drawTrip(id, t) {
  const p = pieces(t.ids), open = !t.in && !over(t), moved = t.moved.filter(d => d >= today()), blind = !over(t) && !Object.keys(t.weather.days).length, usual = Object.values(t.weather.days).some(w => w.usual), tops = p.filter(i => i.category === 'top').length, short = open ? bag.lacking(owned(), S.trips, id, today()) : [], where = short.length && bag.elsewhere(S.trips, id, short);
  view.innerHTML = `<section class="page"><header class="head"><button type="button" class="round" data-do="back" aria-label="All Trips">${icon('left', 20)}</button>${over(t) ? '' : `<span class="ways"><button type="button" class="btn" data-do="change-trip" data-id="${esc(id)}">Change</button>${open ? `<button type="button" class="btn" data-do="repack" data-id="${esc(id)}">${icon('shuffle', 18)}Repack</button>` : ''}</span>`}</header>
  <div><h1>${esc(t.place)}</h1><p class="quiet" style="margin-top:4px">${[t.city?.region, span(t), t.type === 'business' ? 'business' : 'leisure'].filter(Boolean).map(esc).join(', ')}</p></div>
  ${tripNote(id, t)}
  ${open && moved.length ? `<div class="note"><p class="small">The forecast for ${moved.map(dayName).join(' and ')} changed since this was planned.</p><button type="button" class="text small" data-do="repack" data-id="${esc(id)}">Repack</button></div>` : ''}
  ${short.length ? `<div class="note"><p class="small">${short.length === 1 ? `${esc(called(byId(short[0])) || 'A piece')} won’t` : `${short.length} pieces won’t`} be here for this trip. ${where ? `Look in your ${esc(where[1].place)} suitcase.` : `${short.length === 1 ? 'It is' : 'They are'} in the wash, or gone.`}</p><button type="button" class="text small" data-do="repack" data-id="${esc(id)}">Repack</button></div>` : ''}
  ${blind ? `<div class="note"><p class="small">${t.city ? `No forecast yet, so this is planned for ${t.temp}°.` : `Planned for ${t.temp}°. Tap a day to change its weather.`}</p>${t.city ? `<button type="button" class="text small" data-do="trip-weather" data-id="${esc(id)}">Try Again</button>` : ''}</div>` : ''}
  ${!over(t) && tops < t.days ? `<p class="small">${tops === 1 ? 'There is one top' : `There are ${tops} tops`} for ${t.days} days, so ${t.days - tops === 1 ? 'one day repeats' : 'some days repeat'}.</p>` : ''}
  <div class="row"><h2>${pieceCount(p.length)}</h2><span class="quiet small" id="left">${open ? leftText(t) : ''}</span></div>
  <div class="bag ${t.in ? 'closed' : ''}" style="${mat(p)}">${p.map(i => `<button type="button" data-pack="${esc(i.id)}" ${over(t) ? 'disabled' : ''} aria-pressed="${!!t.packed[i.id]}" aria-label="${esc(called(i))}, ${t.in ? 'in the suitcase' : 'packed'}">${small(i)}<span class="tick">${icon('check', 14)}</span>${t.in && !t.packed[i.id] ? '<span class="stay">At home</span>' : ''}</button>`).join('')}</div>
  ${over(t) ? '' : '<button type="button" class="btn wide" data-do="fill-bag">Add or Remove Pieces</button>'}
  <h2>Each day</h2>${usual ? '<p class="quiet small" style="margin-top:-12px">Too far ahead for a forecast, so some days show what’s usual there. It updates by itself.</p>' : ''}<div class="days">${t.looks.map(l => { const w = pieces(l.ids); return `<figure><button type="button" class="look" data-day="${daysBetween(t.start, l.date)}" ${over(t) ? 'disabled' : ''} style="${mat(w)}" aria-label="${dayName(l.date)}, ${PLANS[l.plan]}, ${skies(t, l.date)}. Change.">${flat(w)}</button><figcaption><b>${dayName(l.date)}</b> ${PLANS[l.plan]}<br>${skies(t, l.date)}</figcaption></figure>`; }).join('')}</div>
  <h2>Also pack</h2><div class="list">${EXTRAS(t).map(e => `<button type="button" data-pack="${esc(e)}" ${over(t) ? 'disabled' : ''} aria-pressed="${!!t.packed[e]}"><span>${esc(e)}</span><i class="box">${icon('check', 14)}</i></button>`).join('')}</div>
  <button type="button" class="btn red wide" data-do="delete-trip">Delete Trip</button></section>`;
}

/* A new trip */
let T = null, cityTimer;
const backText = () => T.days === 1 ? 'Back the same day' : `Back on ${fromKey(addDays(T.start, T.days - 1)).toLocaleDateString('en-US', { weekday: 'long', month: 'short', day: 'numeric' })}`;
const past = () => [...S.trips.values()].sort((a, b) => b.start.localeCompare(a.start)), usualDays = type => past().find(t => t.type === type && !t.off && type === 'leisure')?.days || bag.TYPES[type].days;
// A new trip, or with an id one that is there already, to change its city, days or type.
function tripSheet({ start, id } = {}) {
  const old = S.trips.get(id), worn = old && bag.wornDays(old, S.wears);
  const have = new Set(owned().map(i => i.category)); if (!have.has('top') || !have.has('bottom')) return toast('Add at least one top and one bottom first.');
  const type = old?.type || past()[0]?.type || 'business', been = old ? [] : [...new Map(past().filter(t => t.city).map(t => [cityName(t.city), t])).values()].slice(0, 3), twin = t => been.some(x => x !== t && x.place === t.place);
  T = { place: '', city: null, start: start || addDays(today(), 1), type, days: usualDays(type), temp: S.temp, found: [], own: false, hand: false, been, ...(old && { id, typed: old.city ? cityName(old.city) : old.place, city: old.city, start: old.start, days: old.days, temp: old.temp, own: true }) };
  openSheet(old ? 'Change Trip' : 'New Trip', `<label class="field"><span>Where</span><input class="in" id="t-place" value="${esc(T.typed || '')}" placeholder="Denver" maxlength="40" autocomplete="off" autocorrect="off" enterkeyhint="done"></label>
  <div class="chips" id="t-cities">${been.map((t, n) => `<button type="button" data-repeat="${n}">${n ? '' : 'Repeat '}${esc(twin(t) ? cityName(t.city) : t.place)}</button>`).join('')}</div>
  ${seg('type', { business: 'Business', leisure: 'Leisure' }, type, 'Kind of trip')}
  <label class="field"><span>Leaving</span><input class="in" type="date" id="t-start" min="${old && old.start < today() ? old.start : today()}" ${worn ? `max="${worn.first}"` : ''} value="${T.start}"></label>${worn ? `<p class="small quiet">You wore something from this suitcase ${worn.first === worn.last ? `on ${longDate(worn.first)}` : `from ${longDate(worn.first)} to ${longDate(worn.last)}`}, so the trip keeps ${worn.first === worn.last ? 'that day' : 'those days'}.</p>` : ''}
  <div class="list"><div><span>Days<span class="small quiet" id="t-back" style="display:block">${backText()}</span></span><span class="step"><button type="button" class="round" data-step="days" data-by="-1" aria-label="Fewer days">${icon('minus', 16)}</button><output id="s-days">${T.days}</output><button type="button" class="round" data-step="days" data-by="1" aria-label="More days">${icon('plus', 16)}</button></span></div></div>
  <div class="field" id="t-hand" hidden><p class="small" role="status">Valet can’t look up the weather there right now, so set it yourself.</p><span>Daytime feels like <output id="tt-out">${T.temp}</output>°F</span><input type="range" id="t-temp" min="0" max="105" value="${T.temp}" aria-label="Expected temperature"></div>
  <button type="button" class="btn main wide" data-do="pack">${old ? 'Change Trip' : 'Pack My Bag'}</button>`, { left: '<button type="button" class="text" data-do="close">Cancel</button>', closed: () => { T = null; clearTimeout(cityTimer); } });
}
const cityName = c => [c.name, c.region].filter(Boolean).join(', ');
function lookForCity(text) {
  T.city = null; T.hand = false; $('#t-hand').hidden = true; clearTimeout(cityTimer); const mine = T; // another place gets its own chance at a forecast
  cityTimer = setTimeout(async () => {
    const found = text.trim().length > 1 ? await findCity(text).catch(() => []) : [], box = $('#t-cities'); if (T !== mine || !box || $('#t-place').value !== text) return;
    T.found = found; box.innerHTML = found.slice(0, 4).map((c, n) => `<button type="button" data-city="${n}">${esc(cityName(c))}</button>`).join('');
  }, 300);
}
function pickCity(n) { const c = T.found[n]; if (!c) return; T.city = c; $('#t-place').value = cityName(c); $('#t-cities').innerHTML = ''; $('#t-hand').hidden = true; $('#t-place').blur(); }
function setType(type) { T.type = type; if (!T.own) T.days = usualDays(type); $('#s-days').textContent = T.days; $('#t-back').textContent = backText(); }
function repeatTrip(n) {
  const t = T.been[n]; if (!t) return;
  Object.assign(T, { hand: false, city: t.city, type: t.type, days: t.days, own: true, plans: t.plans }); $('#t-place').value = cityName(t.city); $('#t-cities').innerHTML = ''; $('#s-days').textContent = T.days; $('#t-back').textContent = backText();
  $$('[data-seg=type]', sheet).forEach(x => x.setAttribute('aria-pressed', x.dataset.value === t.type));
}
async function pack() {
  const mine = T, btn = $('[data-do=pack]', sheet), label = btn.textContent, typed = $('#t-place').value.trim(); T.start = $('#t-start').value || T.start; if (!T.id && addDays(T.start, T.days - 1) < today()) return toast(GONE); if (!typed) { $('#t-place').focus(); return toast('Say where you’re going first.'); }
  const lock = on => { btn.disabled = on; $('.body', sheet).inert = on; }; lock(true); btn.textContent = 'Checking the weather…'; // so what is asked for is what gets packed
  const kept = T.id && typed === T.typed, city = kept ? S.trips.get(T.id)?.city : T.city || (T.hand ? null : (await findCity(typed).catch(() => []))[0]) || null, weather = city && await cityWeather(city, T.start, T.days, today()).catch(() => null);
  if (T !== mine) return; lock(false); btn.textContent = label;
  if (city && !T.city && !kept && typed.length < 3) { T.found = [city]; $('#t-cities').innerHTML = `<button type="button" data-city="0">${esc(cityName(city))}</button>`; return toast('Two letters fit many cities. Tap yours, or type more.'); }
  if (kept || weather || T.hand) { if (T.id) return changeTrip(kept ? {} : { city, place: city?.name || typed }, weather); } else { T.city = city; T.hand = true; $('#t-hand').hidden = false; $('#t-hand').scrollIntoView({ block: 'center' }); return; } // the next tap goes on with the slider
  const id = 't-' + Date.now().toString(36) + Math.random().toString(36).slice(2, 5), plans = T.plans?.length === T.days && past().find(t => t.plans === T.plans)?.type === T.type ? T.plans : bag.plansFor(T.type, T.days), base = bag.saneTrip({ place: city?.name || typed, city, start: T.start, days: T.days, type: T.type, plans, temp: weather ? Object.values(weather)[0].temp : T.temp, shoes: S.shoes === 'off' ? 0 : 2, weather: { at: weather ? Date.now() : 0, days: weather || {} } });
  const made = planBag(id, base); if (!made) return toast('Not enough clean clothes for this trip.');
  S.trips.set(id, made); S.trip = id; closeSheet(); go('trips', true); appear(view); write(() => store.set('trips', id, made));
}

const GONE = 'Those days have passed. Pick another leaving date.';
function changeTrip(where, weather) {
  const { id, start, days: n, type, hand, temp } = T, was = S.trips.get(id); if (!was) return closeSheet();
  if (!('place' in where) && start === was.start && n === was.days && type === was.type) return closeSheet();
  const got = bag.change(owned(), S.trips, id, { ...where, start, days: n, type, ...(weather ? { weather, temp: Object.values(weather)[0].temp } : hand && { temp }) }, { wears: S.wears, today: today() });
  if (got.why) return toast({ worn: 'The trip has to keep the days you wore something from this suitcase.', past: GONE, clothes: 'Not enough clean clothes for this trip.' }[got.why]);
  setTrip(id, () => got.fresh && planBag(id, got.trip, got.trip.seed) || got.trip); S.where = null; closeSheet(); redrawTrip(); if (!weather) tripWeather(id, true);
  toast(!got.lost.length ? 'Trip changed' : got.lost.length === 1 ? `Trip changed. Your outfit for ${longDate(got.lost[0])} didn’t fit any more.` : `Trip changed. ${got.lost.length} of your outfits didn’t fit any more.`, 'Undo', () => { setTrip(id, () => was); S.where = null; redrawTrip(); });
}

/* The bag */
const redrawTrip = () => { const y = scrollY; render(); scrollTo(0, y); };
function tick(b, what) {
  const id = S.trip, t = S.trips.get(id); if (t.in && t.ids.includes(what)) return caseSheet(what);
  const on = !t.packed[what], now = setTrip(id, x => ({ ...x, packed: { ...x.packed, [what]: on } }));
  b.setAttribute('aria-pressed', on); $('#left').textContent = t.in ? '' : leftText(now);
  if (on && !now.in && pieces(now.ids).every(i => now.packed[i.id])) closeBag(id, true); // the last piece closes it
}
function closeBag(id, all) {
  const was = S.trips.get(id); if (!was) return;
  const on = was.start <= today() && !was.in ? pieces(bag.wornIds(S.wears.get(today()))).map(i => i.id) : []; // dressed before closing it on the day itself: that comes along
  const other = bag.elsewhere(S.trips, id, [...was.ids.filter(i => all || was.packed[i]), ...on]); // a piece is in one place
  if (other) { const [k, o] = other, ahead = o.start > today(); return toast(`Some of these are in your ${o.place} suitcase`, `${ahead ? 'Open' : 'Unpack'} ${o.place}`, () => { ahead ? setTrip(k, x => ({ ...x, in: null })) : unpackTrip(k); closeBag(id, all); }); }
  const t = setTrip(id, x => ({ ...x, in: new Date().toISOString(), ids: [...new Set([...x.ids, ...on])], extra: [...new Set([...x.extra, ...on.filter(i => !x.ids.includes(i))])], packed: { ...x.packed, ...Object.fromEntries([...(all ? x.ids : []), ...on].map(i => [i, true])) } }));
  washed(bag.inside(t)); S.where = null;
  render(); if (S.tab === 'today') arrive(); else if (t.start > today()) toast(`Packed. From ${upTo(t.start)}, Today uses this suitcase.`, 'Undo', () => { setTrip(id, x => ({ ...x, in: null, packed: was.packed })); render(); });
}
// What goes into a suitcase came out of the wash.
function washed(ids) { // from what is saved, since unpacking may have just put it there. What goes by itself by tomorrow counts too, as if no suitcase held it, and so does what goes after every wear
  const due = wash.soiled(items(), new Map(), S.wears, laundry(), addDays(today(), 1)), now = Date.now(); ids.forEach(id => { const { id: _, ...it } = byId(id) || {}; store.edit('items', id, i => i?.laundry || due.has(id) || i && wash.limit(i, laundry()) === 1 ? wash.back(i || it, now) : null).catch(console.error); });
}
function caseSheet(piece) {
  const it = byId(piece), t = S.trips.get(S.trip), there = bag.inside(t).includes(piece);
  openSheet(called(it), `<div class="mat" style="${mat([it])}">${pic(it)}</div><div class="list"><button type="button" role="switch" aria-checked="${there}" data-do="left" data-id="${esc(piece)}"><span>In the Suitcase</span><i class="switch"></i></button></div><p class="quiet small">Turn this off for something you left at home. Today won’t suggest it on this trip.</p>`, { left: '<span></span>', right: '<button type="button" class="text" data-do="close">Done</button>' });
}
function leftHome(piece, was) { setTrip(S.trip, t => ({ ...t, packed: { ...t.packed, [piece]: !was } })); if (!was) washed([piece]); $('[data-do=left]').setAttribute('aria-checked', !was); redrawTrip(); if (was) toast(`${called(byId(piece))} is at home`); }
function repackTrip(id) {
  const t = S.trips.get(id), made = planBag(id, { ...t, extra: t.extra.filter(i => byId(i)), moved: [] }, t.seed + 1); if (!made) return toast('Not enough clean clothes for this trip.');
  const same = made.ids.join() === t.ids.join() && made.looks.map(l => l.ids).join() === t.looks.map(l => l.ids).join(); setTrip(id, () => ({ ...made, moved: [], edited: false })); redrawTrip(); if (same) toast('This is already the smallest bag that works.');
}
const inBag = (t, id) => t.ids.includes(id) && (!t.in || !!t.packed[id]);
function fillSheet() {
  const id = S.trip, t = S.trips.get(id), all = [...new Map([...pieces(t.ids), ...packing(id, t)].map(i => [i.id, i])).values()], cats = ['top', 'bottom', 'layer', 'shoes'];
  openSheet('In the Bag', cats.map(c => { const l = all.filter(i => i.category === c); return l.length ? `<h2>${CATS[c]}</h2><div class="picks">${l.map(i => `<button type="button" data-bag="${esc(i.id)}" aria-pressed="${inBag(t, i.id)}"><span class="tile plain">${small(i)}<span class="tick">${icon('check', 14)}</span></span><span class="small" data-name="${esc(called(i))}">${esc(called(i))}</span></button>`).join('')}</div>` : ''; }).join(''), { left: '<span></span>', right: '<button type="button" class="text" data-do="close">Done</button>', closed: () => { if (S.tab === 'trips') redrawTrip(); } });
}
function toggleBag(b, piece) {
  const id = S.trip, t = S.trips.get(id), on = inBag(t, piece);
  if (t.in && t.ids.includes(piece)) { setTrip(id, x => ({ ...x, packed: { ...x.packed, [piece]: !on } })); if (!on) washed([piece]); return b.setAttribute('aria-pressed', !on); } // it stays part of the trip, only not in the suitcase
  const list = [...new Map([...packing(id, t), ...pieces(t.ids)].map(i => [i.id, i])).values()], made = on ? bag.takeOut(list, t, piece) : bag.putIn(list, t, piece);
  if (!made) return toast('An outfit needs this one, and nothing else can take its place.');
  if (!on && byId(piece)?.category === 'shoes' && pieces(made.ids).filter(i => i.category === 'shoes').length > 2) toast('That makes three pairs of shoes, one more than a carry-on likes.');
  const now = setTrip(id, () => made); if (t.in && !on) washed([piece]); $$('[data-bag]', sheet).forEach(x => x.setAttribute('aria-pressed', inBag(now, x.dataset.bag))); // another piece may have come in for it
}

/* One day of a trip */
let dayN = 0;
function daySheet(n, again) {
  const t = S.trips.get(S.trip), date = addDays(t.start, n), p = t.plans[n], looks = t.looks.map((l, k) => [l, k]).filter(([l]) => l.date === date), top = again ? $('.body', sheet)?.scrollTop : 0, temp = bag.tempOn(t, date); dayN = n;
  openSheet(fromKey(date).toLocaleDateString('en-US', { weekday: 'long', month: 'short', day: 'numeric' }), `${seg('day', { work: 'Work', casual: 'Casual' }, p.plan, 'Plan')}
  <div class="list"><button type="button" role="switch" aria-checked="${p.evening}" data-do="evening"><span>Evening Out</span><i class="switch"></i></button></div>
  ${looks.map(([l, k]) => `<h2>${l.plan === 'evening' ? 'Evening' : 'Daytime'}</h2><div class="list">${pieces(l.ids).map(i => `<div><span class="thumb">${small(i)}<span data-name="${esc(called(i))}">${esc(called(i))}</span></span>${bag.others(dayPieces(t), t, k, i.id).length ? `<button type="button" class="text small" data-do="swap-day" data-look="${k}" data-id="${esc(i.id)}" aria-label="Swap ${esc(called(i))}">Swap</button>` : ''}</div>`).join('')}</div>`).join('')}
  <div class="field"><span>Feels like <output id="d-out">${temp}</output>°F${t.weather.days[date]?.usual ? ', usually' : t.weather.days[date]?.rain >= 50 ? ', rain likely' : ''}</span><input type="range" id="d-temp" min="0" max="105" value="${temp}" aria-label="Temperature that day"></div>`, { left: '<span></span>', right: '<button type="button" class="text" data-do="close">Done</button>', closed: () => { if (S.tab === 'trips') redrawTrip(); } });
  $('.body', sheet).scrollTop = top || 0;
}
// On the road a day is dressed from the suitcase, before that from everything that could come along.
const dayPieces = t => { const here = new Set(bag.inside(t)); return t.in ? owned().filter(i => here.has(i.id)) : [...new Map([...packing(S.trip, t), ...pieces(t.ids)].map(i => [i.id, i])).values()]; };
function changeDay(change) { const t = S.trips.get(S.trip), made = bag.replan(dayPieces(t), { ...t, edited: true }, dayN, change); if (!made) { daySheet(dayN, true); return toast('Nothing in the closet fits that.'); } setTrip(S.trip, () => made); S.where = null; daySheet(dayN, true); }
function dayTemp(temp) { const t = S.trips.get(S.trip), date = addDays(t.start, dayN), warm = { ...t, weather: { ...t.weather, days: { ...t.weather.days, [date]: { rain: t.weather.days[date]?.rain || 0, temp, hand: true } } } }; setTrip(S.trip, () => bag.replan(dayPieces(t), { ...warm, edited: true }, dayN) || warm); S.where = null; daySheet(dayN, true); }
let swaps = {}; // so that Swap goes through all the others before one comes back
function swapDay(k, id) {
  const t = S.trips.get(S.trip), list = dayPieces(t), key = `${S.trip} ${k} ${byId(id).category}`, seen = swaps[key] ||= [id], all = bag.others(list, t, k, id), next = all.find(i => !seen.includes(i.id)) || (swaps[key] = [], all[0]); if (!next) return;
  swaps[key].push(next.id); setTrip(S.trip, () => bag.swapIn(list, t, k, id, next.id)); daySheet(dayN, true); $(`[data-do=swap-day][data-look="${k}"][data-id="${CSS.escape(next.id)}"]`)?.focus({ preventScroll: true });
}

/* On the road, and back */
function stayOn(id) {
  const was = S.trips.get(id), next = bag.stay(owned(), was); setTrip(id, () => next); redrawTrip(); tripWeather(id, true);
  toast(`Back ${upTo(bag.lastDay(next))} now`, 'Undo', () => { setTrip(id, () => was); redrawTrip(); });
}
function unpackTrip(id) {
  const t = S.trips.get(id), { wash, back } = bag.unpack(items(), t, S.wears), n = k => `${k} ${k === 1 ? 'piece' : 'pieces'}`, laundry = on => wash.filter(i => !i.laundry).forEach(({ id: i, ...it }) => store.edit('items', i, now => ({ ...(now || it), laundry: on })).catch(console.error));
  const early = bag.lastDay(t) >= today() && t.start <= today(); setTrip(id, x => ({ ...x, home: new Date().toISOString() })); laundry(true); render();
  toast(wash.length ? `${n(wash.length)} to the wash, ${back.length} back in the closet` : `${n(back.length)} back in the closet`, 'Undo', () => { setTrip(id, x => ({ ...x, home: null })); laundry(false); render(); }); if (early) S.where = null;
}

/* Weather for a trip */
const asked = new Map();
async function tripWeather(id, force) {
  const t = S.trips.get(id); if (!t?.city || over(t) || asked.get(id) > Date.now() - (force ? 0 : 6e4)) return;
  const ahead = Array.from({ length: t.days }, (_, n) => addDays(t.start, n)).filter(d => d >= today()), known = ahead.every(d => t.weather.days[d]), near = ahead.some(d => t.weather.days[d]?.usual && daysBetween(today(), d) <= 15);
  if (!ahead.length || !force && known && !near && Date.now() - t.weather.at < 6 * 36e5) return;
  asked.set(id, Date.now()); let got; try { got = await cityWeather(t.city, t.start, t.days, today()); } catch (e) { console.warn('weather', e); return false; }
  const now = S.trips.get(id); if (!now || over(now)) return;
  const days = { ...now.weather.days }; for (const [d, w] of Object.entries(got)) if (force || !days[d]?.hand) days[d] = w;
  let next = { ...now, weather: { at: Date.now(), days } }; const changed = bag.shifted(next, now.weather).filter(d => d >= today());
  if (now.in) for (const d of changed) next = bag.replan(dayPieces(now), next, daysBetween(now.start, d)) || next; // a closed bag stays as it is, but the days are dressed anew from it
  else if (changed.length) next = !now.edited && !now.ids.some(i => now.packed[i]) && planBag(id, next, now.seed) || { ...next, moved: [...new Set([...now.moved, ...changed])] };
  // Until this phone has read the account, another one may know this trip better. Then the weather is only shown, and saved the next time.
  if (force || upToDate()) setTrip(id, () => next); else { S.trips.set(id, bag.saneTrip(next)); asked.delete(id); }
  if (trip(viewDay())?.[0] === id && now.in) { const temp = bag.tempOn(S.trips.get(id), viewDay()); if (temp !== S.temp) { S.temp = temp; if (!wornNow()) refill(); } } // the plan that was chosen stays
  if (!sheet.open && (S.tab === 'today' || S.trip === id && S.tab === 'trips')) S.tab === 'trips' ? redrawTrip() : render();
}

/* Settings and backup */
const ago = at => { const m = Math.round((Date.now() - new Date(at)) / 6e4); return m < 1 ? 'just now' : m < 60 ? `${m} min ago` : m < 1440 ? `${Math.round(m / 60)} hr ago` : longDate(dayKey(new Date(at))); };
const syncLine = () => {
  if (store?.kind === 'memory') return 'This browser isn’t letting Valet save, so nothing from here reaches your account.';
  const { state, waiting: n, at, message } = S.sync, changes = `${n} ${n === 1 ? 'change' : 'changes'}`;
  if (account()?.expired) return 'Signed out. New changes stay on this phone until you sign in.';
  return { saving: n ? `Saving ${changes}…` : 'Checking your account…', offline: n ? `Offline. ${changes} will be saved later.` : 'Offline. Everything so far is saved.', error: message || 'Couldn’t reach your account. Trying again soon.' }[state] || message || (at ? `Everything is saved, ${ago(at)}.` : 'Your closet is saved to this account.');
};
const row = (what, label, value) => `<button type="button" data-do="${what}"><span>${label}</span><span class="value"><span>${esc(value || 'Add')}</span>${icon('right', 16)}</span></button>`;
// How far the side-by-side test is. The score itself is told only at the end, or it would steer the answers.
function blindText(a) {
  if (score?.mornings >= days.MORNINGS) return `<div class="offer"><h2>Gemini’s outfit won ${score.agent} of ${score.mornings} mornings</h2><p class="quiet small">${score.agent >= days.WINS ? `It needed ${days.WINS}, so the morning pick has earned its place and stays.` : `It needed ${days.WINS}. Valet’s own simple rules do about as well for you, and they cost nothing. The morning pick stays on until you decide.`}</p></div>`;
  return score && a && connected() ? '<p class="quiet small">On some mornings Today shows two outfits, one from Gemini and one from Valet’s own rules, without saying which. Tap the one you’d wear. A morning counts once you log it as worn.</p>' : '';
}
function drawSettings() {
  const a = account(), stored = store?.kind === 'device', page = document.createElement('template');
  page.innerHTML = `<section class="page"><header class="head"><h1>Settings</h1></header><div class="settings"><div class="group">
  ${a ? `<div class="list"><div><span class="who"><b>${esc(a.email)}</b><span class="small quiet" id="sync-line" role="status">${esc(syncLine())}</span></span>${a.expired ? '<button type="button" class="text" data-do="sign-in">Sign In</button>' : '<button type="button" class="text" data-do="sign-out">Sign Out</button>'}</div></div>`
    : `<div class="offer"><h2>Keep your closet for good</h2><p class="quiet small">Right now it’s only on this phone. With an account, every piece, photo, outfit and trip is saved, and comes back on any phone you sign in to.</p><button type="button" class="btn main wide" data-do="sign-in">${savedCode() ? 'Create Account' : 'Sign In'}</button></div>`}
  <div class="list">${row('my-name', 'First Name', myName())}${row('home-city', 'Home City', homeCity()?.name)}${row('my-style', 'My Style', styleNow().text && (styleNow().own ? styleNow().text : 'Suggested'))}${row('laundry-sheet', 'Laundry', laundry().off ? 'By Hand' : 'By Itself')}</div>
  ${learnedRow()}
  ${stored ? '<div class="list"><button type="button" data-do="export"><span>Save a Backup</span></button><button type="button" data-do="import"><span>Restore From Backup</span></button></div>' : `<p class="quiet small">${store ? 'This browser isn’t letting Valet save, so changes will be lost when you close it.' : 'Opening your closet…'}</p>`}
  </div><div class="group"><div class="list"><button type="button" role="switch" aria-checked="${samplesOn()}" data-do="samples"><span>Sample Clothes</span><i class="switch"></i></button>${connected() || geminiOff() ? `<button type="button" role="switch" aria-checked="${connected()}" data-do="gemini"><span>Use Gemini</span><i class="switch"></i></button>` : ''}${score?.mornings < days.MORNINGS && a && connected() ? `<button type="button" role="switch" aria-checked="${S.me.blind !== false}" data-do="blind"><span class="who"><span>Compare Two Outfits</span><span class="small quiet">${score.mornings} of ${days.MORNINGS} mornings so far</span></span><i class="switch"></i></button>` : ''}${a && !a.expired && stored ? row('bell', 'Morning Notification', bell.hourNow(store) ? `${bell.hourNow(store)} AM` : 'Off') : ''}</div>
  <p class="quiet small">${a || savedCode() ? 'Gemini picks your outfits each morning, finds store photos and makes studio shots. Your photos go to Google when it’s on. On your key, a studio shot costs about 3 cents, and a morning a few cents.' : 'An account also turns on a pick for every morning, store photos, studio shots and automatic details.'}</p>${blindText(a)}</div></div></section>`;
  if (view.innerHTML !== page.innerHTML) view.replaceChildren(page.content); // left alone when nothing changed, so a switch can finish moving
}
// What to wear, sent to this phone at an hour of their choice. Everything is made ready before the switch is there, because iOS asks only right after the tap.
const BELL = { install: 'Add Valet to your Home Screen first. An iPhone allows notifications only from there.', never: 'This browser has no notifications.', blocked: 'Notifications are off for Valet. You can allow them in your phone’s Settings.', absent: 'Notifications aren’t available yet.', offline: 'Valet can’t check this right now. Try again when you have a connection.' };
async function bellSheet() {
  if (!$('#bell')) openSheet('Morning Notification', '<div id="bell"><p class="quiet">Checking this phone…</p></div>');
  const { state, hour } = homeCity() ? await bell.look(store) : { state: 'home' }, box = $('#bell'); if (!box) return; const on = state === 'on';
  box.innerHTML = state === 'home' ? '<p class="quiet">Set your home city first, so Valet knows when it’s morning.</p>' : BELL[state] ? `<p class="quiet">${BELL[state]}</p>` : `<div class="list"><button type="button" role="switch" aria-checked="${on}" data-do="bell-on"><span>Tell Me What to Wear</span><i class="switch"></i></button></div><div class="field"><label>Hour in the morning</label>${seg('bell', Object.fromEntries(bell.HOURS.map(h => [h, h])), hour, 'Hour in the morning')}</div><p class="quiet small">The weather and your outfit, a few minutes after that hour. On a trip, by the clock of that city.${S.me.blind !== false && score?.mornings < days.MORNINGS && connected() ? ' While Compare Two Outfits is on, it only says that your outfit is ready, so the answer stays yours.' : ''}</p>`;
}
// Laundry by itself (js/laundry.js): on or off, and after how many wears each type goes.
const TYPES = { tee: 'T-shirts', polo: 'Polos', shirt: 'Shirts', knit: 'Sweaters', hoodie: 'Hoodies', trousers: 'Trousers', jeans: 'Jeans', shorts: 'Shorts' };
function laundrySheet() {
  const rule = laundry(), n = items().filter(i => i.laundry).length, times = Array.from({ length: wash.MOST }, (_, k) => [k + 1, k ? `${k + 1} Wears` : '1 Wear']);
  openSheet('Laundry', `<div class="list"><button type="button" role="switch" aria-checked="${!rule.off}" data-do="laundry-on"><span>To the Wash by Itself</span><i class="switch"></i></button></div>
  <p class="quiet small">${rule.off ? 'You say what is in the wash, on each piece in the closet.' : 'Valet counts what you log as worn. A piece goes the day after, and Still Clean brings it back. Jackets, blazers, coats and shoes never go by themselves. On a trip nothing goes until you unpack.'}</p>
  ${rule.off ? '' : `<div class="list after">${Object.entries(TYPES).map(([k, name]) => `<label><span>${name}</span><select class="pick" data-after="${k}" aria-label="${name} go to the wash after">${[...times, [0, 'Never']].map(([v, t]) => `<option value="${v}" ${v === (rule.after[k] ?? wash.AFTER[k]) ? 'selected' : ''}>${t}</option>`).join('')}</select></label>`).join('')}</div>`}
  ${n ? `<button type="button" class="btn wide" data-do="clean">All Clean: ${pieceCount(n)}</button>` : ''}`, { left: '<span></span>', right: '<button type="button" class="text" data-do="close">Done</button>' });
}
function setLaundry(patch) { const { fresh, ...v } = { since: today(), ...S.me.laundry, ...patch }; saveMe({ laundry: { ...v, ...(fresh && { fresh }) } }); itemCache = null; rethink(); }
function nameSheet() {
  openSheet('First Name', `<form id="me" novalidate><div class="field"><label for="m-name">What should Valet call you?</label><input class="in" id="m-name" value="${esc(myName())}" autocomplete="given-name" autocapitalize="words" spellcheck="false" maxlength="30" enterkeyhint="done"></div>
  <p class="quiet small">Valet uses it here and there. Leave it empty to go without.</p>
  <button type="submit" class="btn main wide" data-do="name-go">Save</button></form>`, { left: '<button type="button" class="text" data-do="close">Cancel</button>' });
}
// How the user likes to dress. A guess from the closet is shown as one, until they keep or change it.
function styleSheet() {
  const { text, own } = styleNow(), guess = !!text && !own;
  openSheet('My Style', `<form id="taste" novalidate>${guess ? '<div class="note"><p class="small"><b>Suggested from your closet.</b> Keep it, change it, or clear it.</p></div>' : ''}
  <div class="field"><label for="m-style">How do you like to dress?</label><textarea class="in" id="m-style" maxlength="${STYLE_MAX}" rows="5" placeholder="Simple and dark, nothing baggy. A jacket over a tee when it’s not a client day.">${esc(text)}</textarea></div>
  <p class="quiet small" id="style-note" role="status">${connected() ? 'Your morning pick follows this, and says so when it decided the outfit. After three picks in one day, a change counts from the next morning.' : 'Gemini’s morning pick follows this. Sign in and turn Gemini on to get one.'}</p>
  ${connected() && account() && ownPieces() >= ENOUGH && !guess ? '<button type="button" class="btn wide" data-do="style-guess">Suggest From My Closet</button>' : ''}
  <button type="submit" class="btn main wide" data-do="style-go">${guess ? 'Keep It' : 'Save'}</button></form>`, { left: '<button type="button" class="text" data-do="close">Cancel</button>', right: text ? '<button type="button" class="text" data-do="style-clear">Clear</button>' : '<span></span>' });
}
function setStyle(text) { const was = { style: S.me.style ?? null }; restyled = performance.now(); closeSheet(); saveMe({ style: text }); render(); return () => { restyled = performance.now(); saveMe(was); render(); }; }
// The city search of a new trip, for the place the user lives.
let H = null, homeTimer;
function homeSheet() {
  const mine = H = { found: [] }, asked = S.me.homeAsked || homeCity();
  openSheet('Home City', `<div class="field"><label for="h-city">Where do you live?</label><input class="in" id="h-city" placeholder="${esc(homeCity() ? cityName(homeCity()) : 'Denver')}" maxlength="60" autocomplete="off" autocorrect="off" spellcheck="false" enterkeyhint="search"></div>
  <p class="small" id="h-note" role="status" hidden></p><div class="chips" id="h-cities"></div>
  <p class="quiet small">Valet keeps the city, not your position. It’s how it knows when you’re away.</p>`, { left: '<button type="button" class="text" data-do="close">Cancel</button>', closed: () => { if (H !== mine) return; H = null; clearTimeout(homeTimer); if (!asked && !homeCity()) { saveMe({ homeAsked: true }); render(); } } });
}
function lookForHome(text) {
  const mine = H, q = text.trim(); clearTimeout(homeTimer);
  homeTimer = setTimeout(async () => {
    let down = false; const found = q.length > 1 ? await findCity(q).catch(() => { down = true; return []; }) : [], box = $('#h-cities'), note = $('#h-note'); if (H !== mine || !box || $('#h-city').value !== text) return;
    mine.found = found; box.innerHTML = found.map((c, n) => `<button type="button" data-home="${n}">${esc(cityName(c))}</button>`).join('');
    note.hidden = !!found.length || q.length < 2; note.textContent = down ? 'Valet can’t look up cities right now. Check your connection.' : 'No city by that name. Check the spelling, or try the nearest big one.';
  }, 300);
}
function pickHome(n) { const c = saneCity(H?.found[n]); if (!c) return; saveMe({ home: c, homeAsked: true }); sky = null; try { localStorage.removeItem('valet-sky'); } catch { /* private mode */ } closeSheet(); render(); toast(`Home is ${c.name}`); weatherToday(true); }
// mode: in, new (first account), reset (forgot password). The last two need the access code, which this phone may already have.
function signSheet(mode = account() || !savedCode() ? 'in' : 'new', email = account()?.email || $('#s-email')?.value || '') {
  const code = mode !== 'in' && !savedCode(), t = { in: ['Sign In', 'Sign In'], new: ['New Account', 'Create Account'], reset: ['New Password', 'Save New Password'] }[mode];
  openSheet(t[0], `<form id="sign" data-mode="${mode}" novalidate>
  <p id="sign-note" role="alert" hidden></p>
  ${mode === 'new' ? '<p class="quiet">Your closet on this phone moves into the account. After this, you only ever need your email and password.</p>' : ''}
  <div class="field"><label for="s-email">Email</label><input class="in" id="s-email" type="email" name="email" value="${esc(email)}" autocomplete="username" autocapitalize="none" spellcheck="false" maxlength="254"></div>
  <div class="field"><label for="s-pass">${mode === 'in' ? 'Password' : 'New password, 10 characters or more'}</label><input class="in" id="s-pass" type="password" name="password" autocomplete="${mode === 'in' ? 'current-password' : 'new-password'}" maxlength="72"></div>
  ${code ? '<div class="field"><label for="s-code">Access code</label><input class="in" id="s-code" placeholder="XXXX-XXXX-XXXX-XXXX" autocapitalize="characters" autocomplete="off" spellcheck="false" maxlength="24"></div><p class="quiet small">Only needed for this step. It proves the closet is yours.</p>' : ''}
  <div class="links">${mode === 'in' ? '<button type="button" class="text" data-sign="new">Create Account</button><button type="button" class="text" data-sign="reset">Forgot Password?</button>' : '<button type="button" class="text" data-sign="in">I Have an Account</button>'}</div>
  <button type="submit" class="btn main wide" data-do="sign-go">${t[1]}</button></form>`, { left: '<button type="button" class="text" data-do="close">Cancel</button>' });
}
let joining = false; // until the first answer after a sign-in
async function signGo(form) {
  const { mode } = form.dataset, email = $('#s-email').value.trim(), pass = $('#s-pass').value, code = $('#s-code')?.value.trim() || savedCode(), btn = $('[data-do=sign-go]'), label = btn.textContent, note = $('#sign-note');
  const say = (text, box) => { note.textContent = text; note.hidden = false; box?.focus({ preventScroll: true }); $('.body', sheet).scrollTop = 0; box?.scrollIntoView({ block: 'nearest' }); };
  if (!/^\S+@\S+\.\S+$/.test(email)) return say('Enter your email address.', $('#s-email'));
  if (mode === 'in' ? !pass : pass.length < 10) return say(mode === 'in' ? 'Enter your password.' : 'Use at least 10 characters.', $('#s-pass'));
  if (mode !== 'in' && !code) return say('Enter the access code.', $('#s-code'));
  btn.disabled = true; btn.textContent = mode === 'in' ? 'Signing In…' : 'Saving…'; note.hidden = true;
  try {
    await (mode === 'in' ? signIn(email, pass) : createAccount(email, pass, code));
    forgetCode(); joining = true;
    if (form.isConnected) closeSheet();
    toast(store?.kind === 'memory' ? 'Signed in, but this browser isn’t letting Valet save.' : 'Signed in. Saving your closet…');
  } catch (e) { if (form.isConnected) { btn.disabled = false; btn.textContent = label; say(e?.code ? e.message : 'That didn’t work. Try again in a moment.'); } }
}
const b64 = blob => new Promise(r => { const f = new FileReader(); f.onload = () => r(f.result); f.readAsDataURL(blob); });
async function exportAll() {
  toast('Preparing your backup…');
  const out = { app: 'valet', version: 1, items: [...S.own], wears: [...S.wears], trips: [...S.trips], days: store ? await flush().then(() => store.every('days')) : [], settings: S.settings, me: S.me, photos: {} };
  let gone = 0;
  for (const [, i] of S.own) for (const p of [i.photo, i.original]) if (p) { const b = await store.photoBlob(p); if (b) out.photos[p] = await b64(b); else gone++; }
  const a = Object.assign(document.createElement('a'), { href: URL.createObjectURL(new Blob([JSON.stringify(out)], { type: 'application/json' })), download: `valet-backup-${today()}.json` });
  a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 60000);
  if (gone) toast(`Backup saved without ${gone} ${gone === 1 ? 'photo' : 'photos'} that couldn’t be loaded.`);
}
async function importAll(file) {
  try {
    const d = JSON.parse(await file.text()); if (d.app !== 'valet') throw 0;
    const map = {};
    for (const [id, url] of Object.entries(d.photos || {})) if (String(url).startsWith('data:image/')) map[id] = await store.savePhoto(await (await fetch(url)).blob());
    let lost = 0; const photo = (id, i, k) => { if (!i[k]) return {}; const p = map[i[k]] || S.own.get(id)?.[k]; if (!p) lost++; return { [k]: p }; }; // a photo the file lacks stays as it is here
    for (const [id, i] of d.items) await store.set('items', id, { ...i, ...photo(id, i, 'photo'), ...photo(id, i, 'original'), ...(i.todo && { by: phone(), since: Date.now() }) });
    for (const [id, w] of d.wears) await store.set('wears', id, w);
    for (const [id, t] of d.trips) await store.set('trips', id, t);
    for (const [id, x] of Array.isArray(d.days) ? d.days : []) if (days.dayOf(id) && id.length <= 100) await store.set('days', id, days.fitted(days.saneDay(x, days.dayOf(id))));
    await store.set('settings', 'main', d.settings || {}); for (const k of ME) if (d.me?.[k] != null && d.me[k] !== '' && k !== 'gemini') await store.set('settings', k, { value: d.me[k] }); closeSheet(); toast(lost ? `Backup restored, but ${lost} ${lost === 1 ? 'photo was' : 'photos were'} not in the file.` : 'Backup restored'); batch?.wake();
  } catch { toast('That file isn’t a Valet backup.'); }
}

/* Events */
const DO = {
  close: () => dismiss(), 'wore-yes': () => answerWorn(true), 'wore-no': () => answerWorn(false), 'wore-look': wornSheet, doubt: b => because(b.dataset.why),
  weather: weatherSheet, locate: () => S.ahead ? skyAhead(true) : locate(), day: () => turn(!S.ahead), prefer, blind(b) { const off = S.me.blind === false; saveMe({ blind: off }); b.setAttribute('aria-checked', off); render(); }, 'blind-end'() { saveMe({ blind: 'seen' }); go('settings'); }, shuffle, wear,
  learned: learnedSheet, 'habit-edit': habitForm,
  'habit-no'(b) { const undo = setHabits(habits.refused(S.me.habits, b.dataset.id, found())); learnedSheet(); toast('That no longer counts', 'Undo', undo); },
  'habit-auto'() { const undo = setHabits(habits.automatic(S.me.habits, found())); learnedSheet(); toast('Back to what Valet sees', 'Undo', undo); },
  'habit-clear'() { closeSheet(); toast('Cleared. Valet learns anew from tomorrow', 'Undo', setHabits(habits.cleared(S.me.habits, today(), Date.now()))); },
  'my-style': styleSheet, 'style-clear'() { toast('Your style is cleared', 'Undo', setStyle('')); },
  async 'style-guess'(b) {
    const box = $('#m-style'), note = $('#style-note'); b.disabled = true; b.textContent = 'Looking through your closet…';
    try { const text = await draftStyle(); if (!box.isConnected) return; box.value = text; note.textContent = 'A suggestion. Nothing changes until you save it.'; } catch (e) { if (box.isConnected) note.textContent = e?.code ? e.message : 'That didn’t work. Try again in a moment.'; }
    b.disabled = false; b.textContent = 'Suggest From My Closet';
  },
  unpin() { S.around = null; refill(); render(); },
  add: addSheet, photos() { usePhoto = null; $('#files').click(); }, manual() { D = blank(); formSheet(); }, save: saveItem, skip: nextPhoto,
  find(b) { const piece = b.dataset.id ? blank(byId(b.dataset.id)) : $('#f-name') ? D : null; findSheet(piece ? [piece.brand, piece.name].filter(Boolean).join(' ') : '', piece, !!piece && !b.dataset.id); }, 'find-go': findGo, 'find-back'() { D = F.piece; F = null; formSheet(); },
  'add-picks'() { addProducts([...F.on].sort((a, b) => a - b).map(i => F.list[i])); }, 'use-photo'() { usePhoto = D; $('#files').click(); },
  reshoot, touch() { D.mode = 'touch'; formSheet(true); }, 'touch-done'() { D.mode = 'clean'; formSheet(true); },
  rotate() { D.turns = (D.turns + 1) % 4; loadPhoto(); }, light() { D.light = !D.light; recut(); formSheet(true); },
  erase() { D.tool = -1; formSheet(true); }, restore() { D.tool = 1; formSheet(true); }, 'undo-brush'() { D.brush = D.strokes.pop() || null; recut(); formSheet(true); },
  settings() { closeSheet(); go('settings'); }, export: exportAll, import: () => $('#backup-file').click(),
  async samples(b) { const on = !samplesOn(); b.setAttribute('aria-checked', on); await swapSamples(on); },
  'sign-in': () => signSheet(), sync() { sync?.now(); toast('Trying again…'); },
  bell: bellSheet, async 'bell-on'(b) { const on = b.getAttribute('aria-checked') === 'true', hour = +$('[data-seg=bell][aria-pressed=true]').dataset.value; b.setAttribute('aria-checked', !on); if (on) await bell.turnOff(store); else await bell.turnOn(store, hour); render(); bellSheet(); },
  async 'sign-out'() { const rang = bell.hourNow(store); await bell.turnOff(store).catch(console.error); if (rang && sync) await Promise.race([sync.now().catch(() => {}), new Promise(ok => setTimeout(ok, 4000))]); await signOut(); // the account hears of it first, or the server would go on telling this phone
    render(); toast('Signed out. Your clothes are still on this phone.'); },
  gemini(b) { setGemini(!connected()); saveMe({ gemini: connected() }); refill(touched()); batch?.wake(); b.setAttribute('aria-checked', connected()); render(); },
  async restudio(b) { // give a saved piece a new studio shot from its original photo
    const it = byId(b.dataset.id), blob = await store.photoBlob(it.original); if (!blob) return toast('The original photo isn’t on this phone.');
    D = blank({ ...it, name: it.name === NEW ? '' : it.name, unsure: waiting(it), files: [blob], n: 0 }); D.touched = new Set(sureOf(D)); loadPhoto();
  },
  async 'clear-samples'() { await swapSamples(false); toast('Samples removed', 'Undo', () => swapSamples(true)); },
  around(b) { S.around = b.dataset.id; const c = byId(S.around); if (c.category === 'layer' && S.layer === 'off') S.layer = 'auto'; refill(); closeSheet(); go('today'); arrive(); },
  laundry(b) { const { id } = b.dataset, on = !byId(id).laundry; washing([id], on); b.setAttribute('aria-checked', on); $('#wash-line').textContent = washLine(byId(id)); const go = $('.body > .main', sheet); go.dataset.do = 'around'; go.textContent = 'Build an Outfit Around It'; go.disabled = on; if (!wornNow() && S.outfit?.some(o => o.id === id)) refill(); render(); },
  still(b) { const { id } = b.dataset, { undo } = washing([id], false); if (sheet.open) closeSheet(); render(); toast(`Still clean: ${called(byId(id))}`, 'Undo', () => { undo(); render(); }); },
  'laundry-sheet': laundrySheet, 'laundry-on'(b) { const off = !laundry().off; b.setAttribute('aria-checked', !off); setLaundry(off ? { off } : { off, since: today(), fresh: undefined }); laundrySheet(); },
  edit: b => editPiece(b.dataset.id),
  swap(b) { closeSheet(); change(b.dataset.cat, 1); },
  'no-shoes'() { closeSheet(); setShoes('off'); toast('Outfits leave shoes out now', 'Undo', () => setShoes('on')); },
  delete: b => removeItem(b.dataset.id),
  check: () => checkSheet(),
  'check-ok': b => answer(b, () => batch.accept(b.dataset.id), true), 'check-again': b => { checks?.answered.delete(b.dataset.id); return answer(b, () => batch.again(b.dataset.id)); }, 'check-cutout': b => { checks?.answered.delete(b.dataset.id); return answer(b, () => batch.cutout(b.dataset.id)); }, 'check-open': b => answer(b, () => batch.reopen(b.dataset.id)), 'check-drop': b => answer(b, () => batch.dismiss(b.dataset.id), true),
  'check-edit': b => editPiece(b.dataset.id, true),
  'check-type'(b) { const c = b.dataset.value; return answer(b, () => store.edit('items', b.dataset.id, now => { if (!now) return null; const kind = Object.keys(KINDS[c])[0], check = (sane(now).check || []).filter(x => x !== 'type'), { check: _, ...i } = now; return { ...i, category: c, kind, mine: [...new Set([...(sane(now).mine || []), 'category'])], name: named({ ...now, category: c, kind }), ...(now.name === NEW && { typed: false }), ...(check.length && { check }) }; }), true); },
  narrow: b => narrowSheet(b.dataset.list),
  'narrow-none'(b) { S[b.dataset.list] = []; closeSheet(); drawCloset(); },
  'clear-filters'() { clearFilters(); drawCloset(); },
  search() { S.query = ''; drawCloset(); $('#seek').focus(); }, 'search-clear'() { S.query = $('#seek').value = ''; drawCloset(); $('#seek').focus(); },
  'search-end'() { S.query = null; drawCloset(); $('[data-do=search]')?.focus({ preventScroll: true }); }, 'search-all'() { S.filter = 'all'; clearFilters(); drawCloset(); },
  'new-trip': () => tripSheet(), pack, back() { S.trip = null; render(); scrollTo(0, 0); appear(view); },
  'open-trip'(b) { closeSheet(); S.trip = b.dataset.id; go('trips', true); tripWeather(b.dataset.id); },
  'all-in': b => closeBag(b.dataset.id, true), 'ticked-in': b => closeBag(b.dataset.id, false), 'open-bag'(b) { setTrip(b.dataset.id, t => ({ ...t, in: null })); render(); },
  'not-gone'(b) { const id = b.dataset.id; setTrip(id, t => ({ ...t, off: new Date().toISOString() })); render(); toast('Today dresses you from home', 'Undo', () => { setTrip(id, t => ({ ...t, off: null })); render(); }); },
  again() { setTrip(trip(viewDay())[0], t => ({ ...t, again: viewDay() })); render(); arrive(); },
  unpack: b => unpackTrip(b.dataset.id), stay: b => stayOn(b.dataset.id),
  repack: b => repackTrip(b.dataset.id), 'change-trip': b => tripSheet({ id: b.dataset.id }), 'fill-bag': () => fillSheet(),
  'trip-weather': async b => { b.disabled = true; closeSheet(); if (await tripWeather(b.dataset.id, true) === false) toast('Couldn’t get the forecast. Check your connection.'); },
  'swap-day': b => swapDay(+b.dataset.look, b.dataset.id), evening: b => changeDay({ evening: b.getAttribute('aria-checked') !== 'true' }),
  left: b => leftHome(b.dataset.id, b.getAttribute('aria-checked') === 'true'),
  'trip-here'() { tripSheet({ start: today() }); }, 'home-here': () => homeSheet(), 'home-city': () => homeSheet(), 'my-name': nameSheet,
  clean() { const ids = items().filter(i => i.laundry).map(i => i.id), { undo } = washing(ids, false); if (sheet.open) closeSheet(); rethink(); render(); toast(`${ids.length} ${ids.length === 1 ? 'piece' : 'pieces'} back in the closet`, 'Undo', () => { undo(); render(); }); },
  'delete-trip'() { const id = S.trip, t = S.trips.get(id); S.trips.delete(id); S.trip = null; render(); write(() => store.remove('trips', id)); toast(`Deleted ${t.place}`, 'Undo', () => { S.trips.set(id, t); render(); write(() => store.set('trips', id, t)); }); },
};
function setShoes(v) { S.shoes = v; if (byId(S.around)?.category === 'shoes') S.around = null; const u = trip(viewDay()); if (u?.[1].in) setTrip(u[0], t => ({ ...t, set: { ...t.set, shoes: v } })); refill(); render(); if (!u?.[1].in) saveSettings({ shoes: v }); }
async function swapSamples(on) { const p = saveSettings({ samples: on }); S.around = null; refill(); render(); await p; }

document.addEventListener('click', e => {
  const b = e.target.closest('button'); if (!b) return;
  const d = b.dataset;
  if (d.do) return DO[d.do]?.(b);
  if (d.sign) return signSheet(d.sign);
  if (b.id === 'add') return addSheet();
  if (d.tabTo) return S.ahead && d.tabTo === 'today' && S.tab === 'today' ? turn(false) : go(d.tabTo);
  if (d.item) return itemSheet(d.item, $('img:last-of-type', b));
  if (d.trip) { S.trip = d.trip; render(); scrollTo(0, 0); tripWeather(d.trip); return appear(view); }
  if (d.city) return pickCity(+d.city);
  if (d.home) return pickHome(+d.home);
  if (d.repeat) return repeatTrip(d.repeat);
  if (d.day) return daySheet(+d.day);
  if (d.bag) return toggleBag(b, d.bag);
  if (d.look) { S.at = +d.look; return show(S.queue[S.at].pieces); }
  if ('narrow' in d) { const on = S[d.list], id = d.narrow; S[d.list] = on.includes(id) ? on.filter(x => x !== id) : [...on, id]; b.setAttribute('aria-pressed', S[d.list].includes(id)); $('[data-do=close]', sheet).textContent = `Show ${pieceCount(filterCloset(items(), picked()).length)}`; return drawCloset(); }
  if (d.shot) { const p = D.files[D.n]; p.pick = +d.shot; D.shot = null; D.shooting = false; D.mode = 'clean'; return loadPhoto(); }
  if (d.pickProduct) { if (F.piece) return addProducts([F.list[d.pickProduct]], F.piece); const on = F.on.has(+d.pickProduct); F.on[on ? 'delete' : 'add'](+d.pickProduct); b.setAttribute('aria-pressed', !on); const go = $('[data-do=add-picks]'); go.disabled = !F.on.size; go.textContent = F.on.size ? `Add ${pieceCount(F.on.size)}` : 'Tick What You Own'; return; }
  if (d.step) { T.days = Math.max(1, Math.min(21, T.days + +d.by)); T.own = true; $('#s-days').textContent = T.days; $('#t-back').textContent = backText(); return; }
  if (d.pack) return tick(b, d.pack);
  if (d.seg) {
    const chosen = `[data-seg="${d.seg}"][aria-pressed=true]`, from = $(chosen, b.parentElement)?.getBoundingClientRect(), where = sheet.contains(b) ? sheet : view;
    $$(`[data-seg="${d.seg}"]`, b.parentElement).forEach(x => x.setAttribute('aria-pressed', x === b));
    const v = d.value;
    if (d.seg === 'plan') { S.plan = v; refill(); show(S.outfit); if (!S.ahead && !trip()?.[1].in) saveSettings({ plan: v }); }
    if (d.seg === 'type') setType(v);
    if (d.seg === 'day') changeDay({ plan: v });
    if (d.seg === 'bell' && bell.hourNow(store)) bell.setHour(store, +v).then(render);
    if (d.seg === 'filter') { S.filter = v; flight?.(); drawCloset(); appear($('.grid')); }
    if (d.seg === 'layer') S.layer = v;
    if (d.seg === 'shoes') S.shoes = v;
    if (d.seg === 'mode') { D.mode = v; formSheet(true); }
    if (d.seg === 'category') { D.category = v; D.kind = Object.keys(KINDS[v])[0]; D.touched.add('category').add('kind'); D.hand.add('kind'); formSheet(true); }
    if (d.seg === 'warmth' || d.seg === 'formality') { D[d.seg] = +v; D.touched.add(d.seg); }
    slide(from, $(chosen, where)); // some of these redraw the control
  }
});
document.addEventListener('touchstart', () => {}, { passive: true }); // iPhones only show a button as pressed when something listens for touches
document.addEventListener('submit', e => { e.preventDefault(); if (e.target.id === 'sign') signGo(e.target); if (e.target.id === 'me') { saveMe({ name: $('#m-name').value.replace(/\s+/g, ' ').trim().slice(0, 30) }); closeSheet(); render(); } if (e.target.id === 'habit') { closeSheet(); toast('Saved', 'Undo', setHabits(habits.corrected(S.me.habits, $('#m-habit').value, today(), Date.now()))); } if (e.target.id === 'taste') setStyle($('#m-style').value.replace(/\s+/g, ' ').trim().slice(0, STYLE_MAX)); });
document.addEventListener('keydown', e => { if (e.key === 'Enter' && e.target.id === 'seek') e.target.blur(); if (e.key === 'Enter' && e.target.id === 'find' && !$('[data-do=find-go]').disabled) { e.preventDefault(); findGo(); } });
document.addEventListener('error', e => { if (e.target.closest?.('.shots button')) e.target.closest('button').hidden = true; else if (e.target.closest?.('.tile')) e.target.remove(); }, true); // a store picture that won't show
let edgeTimer;
document.addEventListener('input', e => {
  const t = e.target;
  if (t.id === 'temp') { S.slid = true; S.slides++; S.temp = +t.value; $('#t-out').textContent = t.value; }
  if (t.id === 't-temp') { T.temp = +t.value; T.hand = true; $('#tt-out').textContent = t.value; }
  if (t.id === 'd-temp') $('#d-out').textContent = t.value;
  if (t.id === 'm-style') $('[data-do=style-go]').textContent = 'Save';
  if (t.id === 'seek') { S.query = t.value; drawCloset(); }
  if (t.id === 't-place') lookForCity(t.value);
  if (t.id === 'h-city') lookForHome(t.value);
  if (t.id === 'edge') { D.edge = t.value / 100; clearTimeout(edgeTimer); edgeTimer = setTimeout(() => { if (D) { recut(); paintPreview(); } }, 60); }
  const f = /^f-(\w+)$/.exec(t.id)?.[1];
  if (f && D) { if (f === 'color') D.colorWas ||= D.color; D[f] = t.value; D.touched.add(f); if (f === 'name') D.named = !!t.value.trim(); if (f === 'color' || f === 'kind') D.hand.add(f); if (f !== 'name') $('#f-name').value = draftName(); if (['color', 'kind', 'pattern'].includes(f)) paintPreview(); }
});
document.addEventListener('change', e => {
  if (e.target.id === 'd-temp') dayTemp(+e.target.value);
  if (e.target.id === 't-start' && e.target.value) { T.start = e.target.value; $('#t-back').textContent = backText(); }
  if (e.target.dataset.after) setLaundry({ after: { ...laundry().after, [e.target.dataset.after]: +e.target.value } });
  if (e.target.id === 'sort') { S.sort = e.target.value; try { localStorage.setItem('valet-sort', S.sort); } catch { /* private mode */ } drawCloset(); }
  if (e.target.id === 'files') { const f = e.target.files; if (f.length) startPhotos(f); setTimeout(() => e.target.value = ''); }
  if (e.target.id === 'backup-file' && e.target.files[0]) { importAll(e.target.files[0]); e.target.value = ''; }
});

/* The room: where the system's own controls are, and where the light comes from */
// iPhone Duo keeps its camera, clock and battery in a strip down the right side. It reports the strip as a wide right inset
// when closed, and as a tall top inset when open and sideways. Tabs then move into that strip, as the system's own do.
const probe = document.body.appendChild(Object.assign(document.createElement('i'), { className: 'probe' }));
function fit() {
  const c = getComputedStyle(probe), top = parseFloat(c.paddingTop) || 0, right = parseFloat(c.paddingRight) || 0;
  const wide = innerWidth / innerHeight > 1.15, strip = right >= 60 || (wide && top >= 60);
  document.body.toggleAttribute('data-side', strip || wide);
  document.body.toggleAttribute('data-strip', strip);
  document.body.toggleAttribute('data-book', wide && innerWidth - Math.max(right, 84) >= 480);
}
// Opening or closing the phone lays the closet out anew. The piece that was at the top stays there.
let atop = null, breadth = innerWidth, scrolled;
addEventListener('scroll', () => { clearTimeout(scrolled); scrolled = setTimeout(() => { if (S.tab !== 'closet' || innerWidth !== breadth) return; const e = scrollY > 40 && $$('.grid .piece', view).find(x => x.getBoundingClientRect().bottom > 120); atop = e ? [e.dataset.item, e.getBoundingClientRect().top] : null; }, 120); }, { passive: true });
function turned() {
  fit(); fitAll(); if (breadth === innerWidth) return; breadth = innerWidth;
  const e = S.tab === 'closet' && atop && $(`.grid [data-item="${CSS.escape(atop[0])}"]`); if (e) scrollBy({ top: e.getBoundingClientRect().top - atop[1], behavior: 'instant' });
}
addEventListener('resize', turned); addEventListener('orientationchange', () => setTimeout(turned, 300));
// An iPhone can report the strip, or the real size, only after the app has started, and sends no resize for it. The tabs then stayed at the bottom. The free part of the screen itself is watched instead.
if (typeof ResizeObserver === 'function') new ResizeObserver(turned).observe(probe);
document.fonts?.ready.then(fitAll);
function ambient() {
  const now = new Date(), h = now.getHours() + now.getMinutes() / 60, day = h >= 6.5 && h <= 18.5, t = day ? (h - 6.5) / 12 : 0.5;
  const set = (k, v) => root.style.setProperty(k, v);
  set('--sun', `${8 + t * 84}%`); set('--beam', `${26 - t * 52}deg`); set('--cast', `${(0.5 - t) * -22}px`);
  set('--warm', `${Math.round(day ? Math.max(0, Math.abs(t - 0.45) * 2 - 0.25) * 100 : 80)}%`); set('--panes', day ? 1 : 0);
}
setInterval(ambient, 6e5); document.addEventListener('visibilitychange', ambient);
// Valet can stay open for days. When it is looked at on another day than the one drawn, it starts that day.
let shown = today(); const skiesAhead = () => { for (const [id, t] of S.trips) if (!t.home && !t.off && bag.lastDay(t) >= today()) tripWeather(id); };
function newDay() { if (document.hidden || !S.loaded || shown === today() || sheet.open) return; if (pressing) return void setTimeout(newDay, 100); shown = today(); S.ahead = false; S.other = null; back = returned(); if (account() && !heardToday()) sync?.now(); readPick(); S.where = null; weatherToday(true); count(); if (hold()) { revealed = false; delete document.body.dataset.ready; setTimeout(reveal, 2500); } refill(); render(); skiesAhead(); askPick(); }
// What the card asks can change with the hour: nothing is asked before 4 AM.
const relined = () => { if (!document.hidden && S.loaded && S.tab === 'today' && $('.say') && caseLine() !== S.line) later(); };
setInterval(() => { newDay(); relined(); }, 6e4); document.addEventListener('visibilitychange', () => { newDay(); if (!document.hidden && S.loaded && !skyNow()) weatherToday(true); if (!document.hidden && S.ahead) skyAhead(); }); // a phone that was locked in the middle of asking asks again
const parted = () => { stood(); flush(); }; document.addEventListener('visibilitychange', () => { if (document.hidden) return parted(); note(); relined(); }); addEventListener('pagehide', parted); // an iPhone stops a web app soon after it is left

/* Start */
const learn = list => Promise.all(list.flatMap(i => face(i) && !urls.has(face(i)) ? [store.photoUrl(face(i)).then(u => { if (u) urls.set(face(i), u); return !!u; }, () => false)] : []));
// Redraws after changes that came from outside: another phone, a photo that landed, a step of a batch. Never while a finger is down, or its tap would be lost.
let queued = 0, pressing = false, lifted;
addEventListener('pointerdown', () => { clearTimeout(lifted); pressing = true; }, true); // a quick second tap must not be let go by the first one's timer
for (const t of ['pointerup', 'pointercancel']) addEventListener(t, () => { clearTimeout(lifted); lifted = setTimeout(() => { pressing = false; }, 60); }, true);
const later = () => { queued ||= setTimeout(redraw, S.batch.left ? 250 : 30); };
function redraw() {
  if (pressing) { queued = setTimeout(redraw, 80); return; }
  queued = 0; itemCache = null;
  if (store) learn([...S.own.values()]).then(got => { if (got.some(Boolean)) later(); }); // photos from the cloud arrive after their pieces
  if (S.outfit) S.outfit = S.outfit.map(p => byId(p.id)).filter(Boolean);
  const can = new Set(wearable(viewDay()).filter(i => !i.laundry).map(i => i.id)); if (!slot('top') || !slot('bottom') || !wornNow() && S.outfit.some(i => !can.has(i.id))) refill(); // another phone may have put a piece in the wash
  if (S.tab === 'today') whereabouts();
  if (S.tab === 'today' && $('.hero') && S.outfit && S.drawn === S.where && $$('.hero .cloth').length === S.outfit.length && S.outfit.every(p => $(`.hero .${p.category}`))) return show(S.outfit, 0); // a layer that comes or goes needs a new page
  render();
}
function useSettings() { // when another phone changed them, and at the start, which chooses the outfits itself
  const s = S.settings, was = [S.temp, S.plan, S.layer, S.shoes].join();
  S.temp = tempNow();
  if (!S.ahead) S.plan = plannedOn(viewDay())?.plan || (PLANS[s.plan] ? s.plan : S.plan);
  if (['auto', 'on', 'off'].includes(s.layer)) S.layer = s.layer;
  if (['on', 'off'].includes(s.shoes)) S.shoes = s.shoes;
  if (trip(viewDay())?.[1].in) S.where = null; // on a trip the suitcase's weather and plan count
  if (was.split(',')[1] !== S.plan) S.drawn = null; // the choice of occasion is drawn anew
  if (S.loaded && was !== [S.temp, S.plan, S.layer, S.shoes].join() && !wornNow()) { itemCache = null; refill(); }
}
function onChange(name, map) {
  if (name === 'days') { S.days = map; if (S.loaded && S.tab === 'today' && ($('.say') && caseLine() !== S.line || $('.pair') && !duel())) later(); return; }
  if (name === 'items') S.own = each(map, safeItem); else if (name === 'wears') S.wears = map; else if (name === 'trips') S.trips = each(map, bag.saneTrip);
  else { const was = homeCity(), main = JSON.stringify(S.settings), plan = plans(), since = habits.saneHabits(S.me.habits).since; S.settings = map.get('main') || {}; S.me = Object.fromEntries(ME.map(k => [k, map.get(k)?.value ?? undefined])); S.record = map.get('pick'); if (readPick()) setTimeout(takePick); const now = homeCity(); if (S.loaded && now && (was?.lat !== now.lat || was?.lon !== now.lon)) { sky = next = null; weatherToday(true); if (S.ahead) skyAhead(); } if (S.loaded && plans() !== plan) setTimeout(replanned); if (S.loaded && habits.saneHabits(S.me.habits).since !== since) teach(); if (S.loaded && JSON.stringify(S.settings) !== main) { if (sheet.open) S.missed = true; else useSettings(); } } // a pick or a name that arrives is no reason to start over
  itemCache = null;
  if (S.loaded) later();
}
// Shows the outfit, once. Until then the page stays empty where the clothes will be.
// Another phone chose for today or tomorrow. What the user is doing here stays.
function replanned() { if (sheet.open || pressing) return void setTimeout(replanned, 300); if (!touched()) S.where = null; if (S.tab === 'today') render(); }
let revealed = false;
function reveal() { if (revealed) return; revealed = true; document.body.dataset.ready = ''; if (S.tab === 'today' && duel()) { render(); appear($('.pair')); } else if (S.tab === 'today' && !sheet.open) arrive(); note(); }
const hold = () => comparing() && !alone() && canPick() && navigator.onLine !== false && !!(homeCity() || trip()); // the pick of this morning is probably one question away, and without it there is nothing to compare
fit(); ambient(); refill(); drawDock(); go('today');
setTimeout(() => { if (!S.loaded) reveal(); }, 1500); // a closet that is slow to open: show the outfit there is
window.valetStarted = true; // index.html steps in when this line is never reached
const ready = (async () => {
  store = await openStore(onChange, { onBlocked: () => toast('Close other Valet tabs so it can finish updating.') });
  await learn([...S.own.values()]);
  score = days.verdict(await store.every('days').catch(() => []), S.wears, id => S.own.get(id)?.category);
  const p = bell.rang(location.search, today()); if (location.search) history.replaceState(null, '', location.pathname); if (p && p !== S.settings.plan && !trip()?.[1].in) saveSettings({ plan: p }); // opened from the morning notification. On a trip the day's own plan counts
  useSettings();
  itemCache = null; refill();
  const w = S.wears.get(today()), on = w && w.ids.map(byId).filter(Boolean);
  if (['top', 'bottom'].every(c => on?.some(i => i.category === c))) { S.outfit = on; if (PLANS[w.plan]) S.plan = w.plan; }
  S.loaded = true; if (!sheet.open) render();
  if ((homeCity() || trip()) && canPick() && navigator.onLine !== false && !S.wears.has(today())) setTimeout(reveal, hold() ? 2500 : 1200); else reveal(); // a pick made this morning is one question away, so the outfit waits for it a moment
})();
ready.catch(e => { console.error(e); S.loaded = true; reveal(); });
const upToDate = () => !account() || Date.now() - (S.heard || 0) < 216e5; // read from the account in the last 6 hours. A phone can stay open for days without it
ready.then(() => {
  teach(); if (!laundry().since) saveMe({ laundry: { ...S.me.laundry, since: today(), fresh: true } }); // the counting of wears begins, once
  batch = openBatch(store, { onStatus: onBatch, synced: upToDate, onDone({ done, check }) {
    const at = S.at, was = S.queue[at]; refill(true); if (was && S.queue[at] && sameSet(was.pieces, S.queue[at].pieces)) S.at = at; if (!S.outfit) refill(); if (S.tab === 'today' && !sheet.open) captions();
    const tell = () => { if (checks) return; if (toastEl.classList.contains('on') && $('button', toastEl)) return setTimeout(tell, 1000); toast(done === 1 ? 'Your piece is ready' : `${done} pieces are ready`, check ? `Check ${check}` : '', () => checkSheet()); }; tell(); // never in place of an Undo
  } });
  batch.start().catch(console.error);
  skiesAhead();
  weatherToday(); addEventListener('online', () => { if (!skyNow()) weatherToday(); });
  if (store.kind === 'device') sync = startSync(store, { onRead() { const late = !upToDate(), early = !heardToday(); S.heard = Date.now(); if (early) relined(); if (late) { count(); batch?.wake(); skiesAhead(); if (!homeCity()) later(); else if (!skyNow()) weatherToday(); } setTimeout(reveal, 20); if (geminiOff() && S.me.gemini === undefined) saveMe({ gemini: false }); }, onStatus(s) {
    S.sync = s; const line = $('#sync-line'); if (line) line.textContent = syncLine();
    if (joining && ['saved', 'error', 'offline'].includes(s.state)) { joining = false; toast(s.state === 'saved' ? 'Your closet is saved to your account.' : syncLine()); }
    if (s.state === 'saved') { setTimeout(askPick); if (!tended) { tended = true; bell.tend(store).then(() => { if (S.tab === 'settings' && !sheet.open) render(); }).catch(console.warn); } }
    if (s.state === 'saved' || s.state === 'off') { clearTimeout(trouble); trouble = 0; if (S.unsaved) { S.unsaved = false; render(); } }
    else if (s.state === 'error' && !trouble) trouble = setTimeout(() => { S.unsaved = true; if (S.tab === 'closet') render(); }, 15000); // short hiccups sort themselves out
  } });
});
let tended = false;
if ('serviceWorker' in navigator) navigator.serviceWorker.addEventListener('message', e => { if (typeof e.data?.rang !== 'string' || sheet.open) return; const p = bell.rang(e.data.rang, today()); if (S.ahead) turn(false); go('today'); if (p) $(`[data-seg=plan][data-value=${p}][aria-pressed=false]`)?.click(); });
onAccount(() => { if (S.loaded) render(); batch?.wake(); });
// A new version is downloaded in the background. It takes over the next time Valet is opened or returned to, never while something is open.
if ('serviceWorker' in navigator && (location.protocol === 'https:' || window.valetOffline)) {
  const sw = navigator.serviceWorker; let running = !!sw.controller, renewed = false;
  sw.addEventListener('controllerchange', () => { renewed = running; running = true; });
  sw.register('sw.js', { updateViaCache: 'none' }).then(reg => document.addEventListener('visibilitychange', () => {
    if (document.visibilityState !== 'visible') return;
    if (renewed && !sheet.open) location.reload(); else reg.update().catch(() => {});
  })).catch(() => {});
}
