// What the days (js/days.js) show about how the user dresses. Pure functions, shared by the phone and the server function.
//
// Wearing what was suggested says nothing about taste, because then Valet would learn from itself. What counts is when the user changed
// something: which piece they left, and which one they took instead, against what was at hand that day and made sense for it (`fits`).
// Someone who changes things at random leaves and takes every kind of piece about as often as there is of it. A habit is a lean that chance
// explains badly: `proof` is the Chernoff bound on that chance, as -ln(p). It holds for few days and rare pieces, where a normal curve doesn't.
//
// A habit: { id, group, what, cat, value, dir, lo, hi, days, of, proof, line }
//   group  'work', or 'leisure' for casual days and evenings
//   what   'warmth' and 'dress' (dir 1 is warmer or dressier), 'layer', 'kind' (`cat` and `value`), 'color' (`value` is a family),
//          'pair' (`value` is two kinds or two colors, `cat` says of what). dir -1 is less, or without
//   lo, hi the temperatures it was seen at, a little widened. It counts only there
//   days   distinct days that showed it, out of `of` that could have
//   line   the habit as a sentence
import { dayOf, whole, wornOf } from './days.js';
import { fits } from './engine.js';
import { colorFamily } from './color.js';

export const groupOf = plan => plan === 'work' ? 'work' : 'leisure';
// How much proof a habit needs: more where more questions are asked, because one of ninety pairs always looks special. Chosen with made-up people who
// choose at random, see tests/habits.test.mjs. LOOK_BACK is long, because once the suggestions follow a habit there is little left to change.
export const PROOF = { warmth: 4.5, dress: 4.5, layer: 4.5, kind: 5.5, color: 5.5, pair: 8 }, SPAN = 14, DAYS = 8, LOOK_BACK = 180;
const EACH = 5, CATS = ['layer', 'top', 'bottom', 'shoes'], DAY = /^\d{4}-\d\d-\d\d$/;
const sum = l => l.reduce((a, b) => a + b, 0), mean = l => sum(l) / l.length, sameOn = (a, b) => a.length === b.length && a.every(i => b.includes(i));
const ahead = (day, n) => new Date(Date.parse(`${day}T12:00:00Z`) + n * 864e5).toISOString().slice(0, 10), gap = (a, b) => Math.round((Date.parse(b) - Date.parse(a)) / 864e5);

// What the user did on each day, one entry for work and one for the rest: what was suggested first, what it ended with, and for each place in the outfit what else there was.
function choices(all, items) {
  const by = new Map(items.map(i => [i.id, i])), out = [];
  for (const d of all) for (const group of ['work', 'leisure']) {
    const mine = o => groupOf(o.plan) === group, log = d.worn.findLast(mine);
    const swaps = d.swaps.filter(mine), end = log || !d.notWorn && !d.worn.length && swaps.length && d.shown.findLast(mine); if (!end) continue;
    const app = d.shown.filter(o => o.plan === end.plan && ['agent', 'rules'].includes(o.by) && !o.around), first = app[0], temp = first?.temp ?? d.temp; if (!first || temp == null) continue;
    const look = ids => ids.map(id => by.get(id)).filter(Boolean), was = look(first.ids), on = look(end.ids); if (![was, on].every(l => ['top', 'bottom'].every(c => l.some(i => i.category === c)))) continue;
    const at = { temp, plan: end.plan }, around = d.shown.find(o => o.around && sameOn(o.ids, end.ids))?.around, had = look(d.had), place = {}, turned = !sameOn(app.at(-1).ids, first.ids) && !sameOn(end.ids, first.ids); // `turned`: went on with Shuffle
    for (const cat of CATS) {
      const to = on.find(i => i.category === cat), swap = swaps.findLast(s => s.cat === cat && s.plan === end.plan && s.to === to?.id), from = by.get(swap?.from) || was.find(i => i.category === cat); if (!from || !to) continue;
      const rest = on.filter(i => i !== to), can = had.filter(i => i.category === cat && (i === from || fits([...rest, i], at, was)));
      const seen = look([...new Set(app.flatMap(o => o.ids))]).filter(i => i.category === cat);
      const own = swap || around === to.id || !seen.includes(to), others = (own ? can : seen).filter(i => i !== from); // shuffled to: against what was shuffled past
      place[cat] = { from, to, moved: from !== to, at: swap?.at || 0, why: swap?.why, can, others: others.includes(to) || from === to ? others : [...others, to], odd: from !== to && own && !can.includes(to), own, passed: turned && !own };
    }
    out.push({ day: d.day, group, temp, trip: d.place?.id, weight: log ? 1 : 0.5, place, was, on }); // put on screen but never logged is worth half
  }
  return out;
}

// Pieces that went along and were never worn. One entry per trip that is over and place in the outfit, and only where the user chose for themselves on that trip.
function leftovers(all, items, made) {
  const by = new Map(items.map(i => [i.id, i])), out = [], trips = new Map();
  for (const d of all) if (d.place?.id) trips.set(d.place.id, [...(trips.get(d.place.id) || []), d]);
  for (const [id, days] of trips) {
    const last = days.at(-1).day; if (!all.some(d => d.day > last && d.place?.id !== id)) continue;
    const worn = new Set(days.flatMap(d => d.worn.flatMap(w => w.ids))), packed = [...new Set(days.flatMap(d => d.had))].map(i => by.get(i)).filter(Boolean);
    for (const cat of CATS) {
      const all = packed.filter(i => i.category === cat), left = all.filter(i => !worn.has(i.id)); if (!left.length || left.length === all.length || !made.some(m => m.trip === id && m.place[cat]?.moved)) continue;
      out.push({ day: last, group: days[0].place.type === 'business' ? 'work' : 'leisure', temp: days.at(-1).temp, cat, all, left });
    }
  }
  return out;
}

/* The proof. Every entry says what was seen (`got`) and what chance could have given: `ways`, each as likely as `odds` says, all measured from their average. */
const taken = (e, vals, val) => { const q = mean(vals); return { day: e.day, temp: e.temp, got: e.weight * (val - q), ways: vals.map(v => e.weight * (v - q)), odds: vals.map(() => 1 / vals.length) }; };
const spread = t => t.v ?? sum(t.ways.map((w, i) => w * w * t.odds[i]));
function proofOf(terms) {
  const s = sum(terms.map(t => t.got)), v = sum(terms.map(spread)); if (!(v > 1e-9) || s * s / v < 4) return 0; // two standard deviations are never enough
  const sign = Math.sign(s), k = x => { let f = 0, d = 0, dd = 0; for (const t of terms) { if (t.v != null) { f += x * x * t.v / 2; d += x * t.v; dd += t.v; continue; } let a = 0, b = 0, c = 0; for (let i = 0; i < t.ways.length; i++) { const w = t.ways[i] * sign, e = t.odds[i] * Math.exp(x * w); a += e; b += w * e; c += w * w * e; } f += Math.log(a); d += b / a; dd += c / a - (b / a) ** 2; } return [f, d, dd]; };
  let x = 0, best = 0; for (let n = 0; n < 25; n++) { const [f, d, dd] = k(x), now = x * Math.abs(s) - f; best = Math.max(best, now); const step = (Math.abs(s) - d) / Math.max(dd, 1e-6); if (Math.abs(step) < 1e-4) break; x = Math.min(12, Math.max(0, x + Math.max(-1, Math.min(1, step)))); }
  return best;
}

// One question to the days, such as "loafers?": `val` gives a piece its number, and `cats` are the places it is about.
function ask(made, left, cats, val, feel) {
  const terms = [], from = new Set(), to = new Set();
  for (const cat of cats) {
    const list = made.filter(m => { const p = m.place[cat]; return p && (p.can.length > 1 || p.why) && (!p.why || (['warm', 'cold'].includes(p.why) ? 'warmth' : 'dress') === feel) && !(p.odd && !(feel && m.weight === 1)); }); if (!list.length) continue; // a reason that was given says what the swap was not about
    const open = list.filter(m => !m.place[cat].why && !m.place[cat].passed), often = open.length && sum(open.map(m => m.place[cat].moved * m.weight)) / sum(open.map(m => m.weight));
    for (const m of list) {
      if (m.place[cat].why) { const got = ['warm', 'dressy'].includes(m.place[cat].why) ? -0.7 : 0.7; terms.push({ day: m.day, temp: m.temp, got: got * m.weight, ways: [0.7 * m.weight, -0.7 * m.weight], odds: [0.5, 0.5] }); continue; } // they said it, so it is not read from the piece they took
      const p = m.place[cat], others = p.can.filter(i => i !== p.from).map(val), was = val(p.from) - mean(others), leave = others.every(v => v === others[0]) ? Math.min(often, 1 - 1 / p.can.length) : often; // when all the rest is alike, that they left is all there is to go by, and then nobody without a preference leaves more often than by drawing again
      if (p.moved && p.others.length > 1) terms.push(taken(m, p.others.map(val), val(p.to)));
      if (was && leave && !p.passed) terms.push({ day: m.day, temp: m.temp, got: -m.weight * (p.moved - leave) * was, ways: [-m.weight * (1 - leave) * was, m.weight * leave * was], odds: [leave, 1 - leave] }); // not after Shuffle, where a piece that is in many outfits would look as if it had been kept
      if (p.moved && val(p.from) !== val(p.to)) { from.add(p.from); to.add(p.to); }
    }
  }
  for (const l of left) if (cats.includes(l.cat)) { const all = l.all.map(val), q = mean(all), v = mean(all.map(x => (x - q) ** 2)); if (v) terms.push({ day: l.day, temp: l.temp, got: q - mean(l.left.map(val)), v: v / l.left.length * (all.length - l.left.length) / (all.length - 1) }); }
  return { terms, from, to };
}
function judge(terms, bar) {
  const proof = proofOf(terms); if (proof < bar) return null;
  const dir = Math.sign(sum(terms.map(t => t.got))), daily = new Map(); for (const t of terms) daily.set(t.day, { got: (daily.get(t.day)?.got || 0) + t.got * dir, temp: t.temp });
  const could = [...daily].filter(([, d]) => Math.abs(d.got) > 0.05), show = could.filter(([, d]) => d.got > 0), days = show.map(([d]) => d).sort(), temps = show.map(([, d]) => d.temp).filter(Number.isFinite).sort((a, b) => a - b);
  if (days.length < DAYS || gap(days[0], days.at(-1)) < SPAN - 1) return null;
  return { dir, days: days.length, of: could.length, lo: temps[0] - 6, hi: temps.at(-1) + 6, proof: Math.round(proof * 10) / 10 };
}

const KINDS = { tee: 'T-shirts', polo: 'polos', shirt: 'shirts', knit: 'sweaters', hoodie: 'hoodies', jacket: 'jackets', blazer: 'blazers', coat: 'coats', trousers: 'trousers', jeans: 'jeans', shorts: 'shorts', sneakers: 'sneakers', loafers: 'loafers', boots: 'boots' };
const PAIRS = [['kind', 'top', 'bottom'], ['kind', 'bottom', 'shoes'], ['color', 'top', 'bottom']], valueOf = { kind: i => i.kind, color: i => colorFamily(i.color) };
const WHERE = { work: 'at work', leisure: 'outside work' };
function lineOf({ group, what, value, dir, lo, hi }) {
  const season = hi <= 60 ? ' on cold days' : lo >= 62 ? ' on warm days' : '', at = WHERE[group], pair = what === 'pair' && value.map(v => KINDS[v] || v);
  return { warmth: `You usually keep it ${dir > 0 ? 'warmer' : 'lighter'} ${at}${season}.`, dress: `You usually ${dir > 0 ? 'dress up a little more' : 'keep it simpler'} ${at}.`, layer: `You usually ${dir > 0 ? 'add' : 'go without'} a layer ${at}${season}.`,
    kind: `You ${dir > 0 ? 'usually go for' : 'usually pass on'} ${KINDS[value]} ${at}.`, color: `You ${dir > 0 ? 'often choose' : 'usually pass on'} ${value} ${at}.`, pair: pair && `You ${dir > 0 ? 'often' : 'rarely'} wear ${pair[0]} with ${pair[1]} ${at}.` }[what];
}

/** Every habit that the days show, the clearest first. `records` are the `days` records of all phones, `since` the day of the last Clear: only days after it count. */
export function learn(records, items, wears, today, since = '') {
  const from = [ahead(today, -LOOK_BACK), since].sort().at(-1), logs = new Map(wears), parts = new Map(), out = [];
  for (const [id, r] of records) { const day = dayOf(id); if (day > from && day <= today) parts.set(day, [...(parts.get(day) || []), [id, r]]); }
  const real = [...items].filter(i => !i.sample && KINDS[i.kind]), all = [...parts].sort(([a], [b]) => a.localeCompare(b)).map(([day, l]) => { const d = whole(l, day); return { ...d, worn: wornOf(d, logs.get(day)) }; }), every = choices(all, real), packed = leftovers(all, real, every);
  for (const group of ['work', 'leisure']) {
    const made = every.filter(m => m.group === group), left = packed.filter(l => l.group === group), found = [];
    const note = (h, terms) => { const got = judge(terms, PROOF[h.what]); if (got) { const all = { id: [group, h.what, h.cat, h.value].flat().filter(Boolean).join(' '), group, ...h, ...got }; found.push({ ...all, line: lineOf(all) }); } };
    note({ what: 'warmth' }, ask(made, left, ['layer', 'top', 'bottom'], i => i.warmth, 'warmth').terms); note({ what: 'dress' }, ask(made, left, CATS, i => i.formality, 'dress').terms);
    const layer = made.filter(m => m.temp > 45 && m.temp < 78), has = l => l.some(i => i.category === 'layer'), often = mean(layer.map(m => +(has(m.was) !== has(m.on)))) || 0, p = Math.min(often, 0.5);
    if (p) note({ what: 'layer' }, layer.map(m => { const moved = has(m.was) !== has(m.on), way = has(m.was) ? -1 : 1; return { day: m.day, temp: m.temp, got: m.weight * way * (moved - p), ways: [m.weight * way * (1 - p), -m.weight * way * p], odds: [p, 1 - p] }; }));
    for (const cat of CATS) for (const value of new Set(real.filter(i => i.category === cat).map(i => i.kind))) note({ what: 'kind', cat, value }, ask(made, left, [cat], i => +(i.kind === value)).terms);
    for (const value of new Set(real.map(valueOf.color))) { // one favorite piece says nothing about its color
      const a = ask(made, left, CATS, i => +(valueOf.color(i) === value)), up = sum(a.terms.map(t => t.got)) > 0; if ([...(up ? a.to : a.from)].filter(i => valueOf.color(i) === value).length > 1) note({ what: 'color', value }, a.terms);
    }
    for (const [of, a, b] of PAIRS) { // what goes with what, beyond how often each is taken: the same question, on days with the other piece against days without it
      const v = valueOf[of], pick = made.flatMap(m => [[a, b], [b, a]].flatMap(([x, y]) => { const p = m.place[x], o = m.on.find(i => i.category === y); return p?.moved && p.own && !p.why && !p.odd && o && !(m.place[y]?.moved && m.place[y].at >= p.at) && p.others.length > 1 ? [{ m, p, x, o }] : []; })); // only the one chosen last was chosen to go with the other
      for (const one of new Set(pick.map(({ m }) => v(m.on.find(i => i.category === a))))) for (const two of new Set(pick.map(({ m }) => v(m.on.find(i => i.category === b))))) {
        const terms = [a, b].flatMap(x => { const l = pick.filter(q => q.x === x), other = q => +(v(q.o) === (x === a ? two : one)), avg = mean(l.map(other)); return l.map(q => taken({ ...q.m, weight: q.m.weight * (other(q) - avg) }, q.p.others.map(i => +(v(i) === (x === a ? one : two))), +(v(q.p.to) === (x === a ? one : two)))); }); note({ what: 'pair', cat: of, value: [one, two] }, terms);
      }
    }
    const twice = h => h.what === 'kind' && h.dir < 0 && found.some(o => o.what === 'kind' && o.cat === h.cat && o.dir > 0); // going for sneakers and passing on loafers is one habit
    out.push(...found.filter(h => !twice(h)).sort((x, y) => y.proof - x.proof).slice(0, EACH));
  }
  return out.sort((x, y) => y.proof - x.proof);
}

/* What the user reads, corrects and clears: the settings record `habits`, { value }. The value:
     text   the summary, also what the morning pick is told
     by     'gemini', 'rules' (sentences from here), or 'user'. What the user wrote is never replaced by either of the others
     at     when it was last written, in milliseconds. The server looks again a week later
     until  the last day it is about, `ids` the habits it is about
     off    ids of habits the user said are not true. They stay off until Clear
     since  the day of the last Clear. That day and all before it never count again, so a habit has to be shown anew, by at least two weeks of days after it
     back   the Clear that was undone, if one was */
const WEEK = 7 * 864e5, TEXT = 600, HABITS = 40, tidy = (v, max) => typeof v === 'string' ? v.replace(/\s+/g, ' ').trim().slice(0, max) : '';
export function saneHabits(v) {
  const l = v => (Array.isArray(v) ? v : []).filter(x => typeof x === 'string' && x.length < 80).slice(0, HABITS), day = d => DAY.test(d) ? d : '';
  return { text: tidy(v?.text, TEXT), by: ['gemini', 'rules', 'user'].includes(v?.by) ? v.by : 'rules', at: Number.isFinite(v?.at) ? v.at : 0, until: day(v?.until), ids: l(v?.ids), off: l(v?.off), since: day(v?.since), ...(day(v?.back) && { back: v.back }) };
}
export const say = habits => habits.map(h => h.line).join(' ');
// The habits that count, for the engine and the list on screen. When the user wrote the summary themselves, only the ones their words still name.
export function counts(found, value) { const v = saneHabits(value); return found.filter(h => !v.off.includes(h.id) && !(v.by === 'user' && v.text && !named(h, v.text))); }
/** What the screen shows: { habits, text, by }. Before the first weekly summary, and without Gemini, the text comes from the rules. */
export function shown(found, value) { const v = saneHabits(value), habits = counts(found, v); return { habits, text: v.text || say(habits), by: v.text ? v.by : 'rules' }; }

/* What the user can do. Each returns the new value. */
export const cleared = (value, today, now) => ({ ...saneHabits(), by: 'user', at: now, since: today });
export const corrected = (value, text, today, now) => tidy(text, TEXT) ? { ...saneHabits(value), text: tidy(text, TEXT), by: 'user', at: now } : cleared(value, today, now);
// Two phones changed it. A Clear holds, whoever wrote last, unless that one had seen it and undone it. Only the user's own later words stay with it.
export function holding(value, other) { const a = saneHabits(value), b = saneHabits(other); return b.since <= a.since || a.back === b.since ? value : a.by === 'user' && a.text && a.at > b.at ? { ...a, since: b.since } : b; }
// "Not true" beside one habit. A summary that isn't the user's own is written again without it, by the rules, until the next weekly one.
export function refused(value, id, found) { const v = saneHabits(value), off = [...new Set([...v.off, id])], left = found.filter(h => !off.includes(h.id)); return v.by === 'user' && v.text ? { ...v, off } : { ...v, off, text: say(left), by: 'rules', ids: left.map(h => h.id) }; }
// Back to what Valet sees, after the user's own words. The next ring may write it anew.
export const automatic = (value, found) => { const v = { ...saneHabits(value), by: 'rules', at: 0, until: '' }, left = found.filter(h => !v.off.includes(h.id)); return { ...v, text: say(left), ids: left.map(h => h.id) }; };

/* The weekly refresh, by the server. */
// Why there is nothing to do yet, or ''. `last` is the newest day there is a record of.
export function waits(value, last, now) { const v = saneHabits(value); return v.by === 'user' && v.text ? 'theirs' : now - v.at < WEEK ? 'recent' : !last || last <= [v.until, v.since].sort().at(-1) ? 'nothing new' : ''; }

// A sentence is only taken when every word in it is a plain one or belongs to the habits it is about, and it says the same as they do. So a summary can't bring up anything that the days didn't show.
const words = text => String(text).toLowerCase().replace(/’/g, "'").replace(/\b(outside|off)( of)? work\b/g, 'leisure').replace(/\bdress(ing)? up\b/g, 'dressier').replace(/\bdress(ing)? down\b/g, 'simpler').match(/[\p{L}\p{N}'-]+/gu) || [], set = text => new Set(text.split(' '));
const PLAIN = set("you your you're usually often mostly generally tend to like prefer go going for choose pick picking wear wearing dress dressing reach keep keeping it things a an the in on at and or with when while is are more a little bit slightly most days day outfit outfits clothes over lean leaning toward towards");
const LESS = set("rarely seldom skip pass avoid leave without no not less never nothing none too don't isn't aren't hardly dislike hate"), AT = { work: set('work office workdays'), leisure: set('leisure weekend weekends free') };
const ALSO = { tee: 'tees tshirt tshirts', knit: 'knits knitwear' }, forms = v => { const w = (KINDS[v] || v).toLowerCase(); return set(`${v} ${w} ${w.replace(/s$/, '')} ${ALSO[v] || ''}`.trim()); };
const SAME = { warmth: { 1: 'warmer warm cozier', '-1': 'lighter light cooler' }, dress: { 1: 'dressier dressy smarter sharper', '-1': 'simpler simple casual relaxed' }, layer: { 1: 'layer layers', '-1': 'layer layers' } };
const about = h => h.what === 'pair' ? h.value.map(forms) : h.what === 'kind' || h.what === 'color' ? [forms(h.value)] : [set(SAME[h.what][h.dir])], minus = h => h.dir < 0 && !['warmth', 'dress'].includes(h.what);
const names = (h, l) => about(h).every(s => l.some(w => s.has(w))) && minus(h) === l.some(w => LESS.has(w)), part = l => ['work', 'leisure'].filter(g => l.some(w => AT[g].has(w))).join();
export function tells(sentence, habits) {
  const l = words(sentence), group = habits[0]?.group, fine = w => PLAIN.has(w) || LESS.has(w) || AT[group].has(w) || habits.some(h => about(h).some(s => s.has(w)) || words(h.line).includes(w));
  return !!group && l.length > 2 && l.length < 31 && /^[\p{L}\s'’,.-]+$/u.test(sentence) && part(l) === group && habits.every(h => h.group === group && names(h, l)) && l.every(fine);
}
// Whether the user's own words still hold a habit: a sentence that names it, says it the same way round, and isn't only about the other part of the week.
function named(h, text) { return text.split(/[.!?;\n]+/).some(s => { const l = words(s), at = part(l); return (!at || at.includes(h.group)) && names(h, l); }); }
// The model's sentences, each with the numbers of the habits it is about. What isn't right is said by the rules instead.
export function written(raw, habits) {
  const left = new Set(habits), out = []; let own = 0;
  for (const s of (Array.isArray(raw?.sentences) ? raw.sentences : []).slice(0, 10)) {
    const about = [...new Set((Array.isArray(s?.about) ? s.about : []).map(n => habits[Number(n) - 1]))], text = tidy(s?.text, 200).replace(/[.\s]*$/, '.'); if (!about.length || !about.every(h => left.has(h)) || !tells(text, about)) continue;
    out.push(text); own++; about.forEach(h => left.delete(h));
  }
  return { text: tidy([...out, ...[...left].map(h => h.line)].join(' '), TEXT), by: own ? 'gemini' : 'rules' };
}
