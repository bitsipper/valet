// Outfit logic and trip packing. Plain rules, instant, no network.
import { toLch, isNeutral, colorName, colorFamily } from './color.js';

export const PLANS = { casual: 'Casual', work: 'Work', evening: 'Evening' };
const FORMAL = { casual: 1.8, work: 3.5, evening: 4 };
export const wantsLayer = temp => temp < 66;
const target = t => t >= 82 ? 2.5 : t >= 72 ? 4 : t >= 62 ? 6 : t >= 52 ? 8.5 : t >= 42 ? 10.8 : t >= 30 ? 13 : 15;
const cap = s => s.charAt(0).toUpperCase() + s.slice(1);
const memo = new Map();
const lch = hex => { if (!memo.has(hex)) memo.set(hex, { ...toLch(hex), n: isNeutral(hex) }); return memo.get(hex); };
const hueGap = (a, b) => { const d = Math.abs(a - b) % 360; return d > 180 ? 360 - d : d; };

function pairScore(a, b) {
  const x = lch(a.color), y = lch(b.color), dl = Math.abs(x.l - y.l);
  let s = 0;
  if (!x.n && !y.n) { const g = hueGap(x.h, y.h); s += g < 28 ? 0.2 : g > 150 ? 0.1 : g > 100 ? -0.5 : -1; }
  if (a.category !== 'shoes' && b.category !== 'shoes') {
    s += Math.min(dl, 0.4) * 2;
    if (dl < 0.09 && !(x.c < 0.02 && y.c < 0.02)) s -= 1.1; // almost the same reads as a mistake
  }
  return s;
}

export function score(pieces, ctx) {
  const { temp, plan, lastWorn = {}, today } = ctx, by = Object.fromEntries(pieces.map(p => [p.category, p]));
  const warmth = by.top.warmth * 1.4 + by.bottom.warmth + (by.layer?.warmth || 0) * 1.6 + (by.shoes?.warmth ?? 2) * 0.4;
  let s = -Math.abs(warmth - target(temp)) * 0.5, lo = 9, hi = 0;
  for (const p of pieces) {
    s -= Math.abs(p.formality - FORMAL[plan]) * (p.category === 'shoes' ? 0.8 : 0.95);
    lo = Math.min(lo, p.formality); hi = Math.max(hi, p.formality);
    if (plan !== 'casual' && p.formality < 2) s -= 2;
    const last = lastWorn[p.id];
    if (last && today) { const days = (new Date(today) - new Date(last)) / 864e5; if (days >= 0 && days < 8) s -= (8 - days) * { top: 0.35, layer: 0.05, bottom: 0.15, shoes: 0.03 }[p.category]; }
  }
  if (hi - lo > 2) s -= 0.8;
  if (temp < 64 && by.bottom.kind === 'shorts') s -= 9;
  if (temp > 75 && by.top.warmth > 2) s -= 2;
  for (let i = 0; i < pieces.length; i++) for (let j = i + 1; j < pieces.length; j++) s += pairScore(pieces[i], pieces[j]);
  if (pieces.filter(p => p.pattern).length > 1) s -= 1.2;
  return s;
}

// What makes an outfit absurd for the day, not just less good: far too cold or warm, shorts in the cold, gym clothes at work, a suit on the sofa.
const gapOf = (pieces, temp) => { const by = Object.fromEntries(pieces.map(p => [p.category, p])); return by.top.warmth * 1.4 + by.bottom.warmth + (by.layer?.warmth || 0) * 1.6 + (by.shoes?.warmth ?? 2) * 0.4 - target(temp); };
function faults(pieces, { temp, plan }) {
  const gap = gapOf(pieces, temp), any = test => pieces.some(test), out = [];
  if (gap < (temp >= 62 ? -4 : -3)) out.push('cold');
  if (gap > (temp >= 72 ? 4.5 : 6) || temp > 75 && any(p => p.warmth > 2 && ['top', 'layer'].includes(p.category))) out.push('warm');
  if (temp < 58 && any(p => p.kind === 'shorts')) out.push('shorts');
  if (plan !== 'casual' && any(p => p.formality < 2 || p.kind === 'shorts')) out.push('sloppy');
  if (plan === 'casual' && any(p => p.formality > 4)) out.push('stiff');
  return out;
}
// Whether an outfit that somebody else chose can be shown. `best` is what the rules would pick. A small closet can't always do better,
// so a fault counts only when the rules avoid it, or do clearly better.
export function fits(pieces, ctx, best) {
  const n = cat => pieces.filter(p => p.category === cat).length;
  return n('top') === 1 && n('bottom') === 1 && n('layer') < 2 && n('shoes') < 2 && !!best && asGood(best, ctx)(pieces);
}
function asGood(best, ctx) { // for many outfits against one `best`
  const theirs = faults(best, ctx), gap = Math.abs(gapOf(best, ctx.temp));
  return pieces => faults(pieces, ctx).every(f => theirs.includes(f) && !(['cold', 'warm'].includes(f) && Math.abs(gapOf(pieces, ctx.temp)) - gap > 2));
}

/* Habits: what js/habits.js learned, as ctx.habits. They change the order a little, by NUDGE at most, and never what `fits` allows. Without any, nothing here does anything. */
const POOL = 600, NEAR = 3000; // outfits that the choice is made from, and how many of the best the habits can move
const NUDGE = 1.8, SIZE = { warmth: 0.9, dress: 0.9, layer: 1.2, kind: 0.9, color: 0.5, pair: 0.8 }, within = (v, m) => Math.max(-m, Math.min(m, v));
export const inForce = ({ habits, temp, plan }) => (habits || []).filter(h => h.group === (plan === 'work' ? 'work' : 'leisure') && temp >= h.lo && temp <= h.hi);
// Whether an outfit goes along with a habit: 1 fully, -1 against it, 0 when it has nothing to do with it.
export function follows(h, pieces, { temp, plan }) {
  const has = (cat, v, of) => pieces.some(p => p.category === cat && (of === 'color' ? colorFamily(p.color) : p.kind) === v), one = pieces.find(p => p.category === h.cat);
  if (h.what === 'warmth') return within(gapOf(pieces, temp) / 2.5, 1) * h.dir;
  if (h.what === 'dress') return within((pieces.reduce((n, p) => n + p.formality, 0) / pieces.length - FORMAL[plan]) / 0.8, 1) * h.dir;
  if (h.what === 'layer') return pieces.some(p => p.category === 'layer') ? h.dir : -h.dir;
  if (h.what === 'pair') return ['top', 'bottom', 'shoes'].some((a, n, all) => all[n + 1] && has(a, h.value[0], h.cat) && has(all[n + 1], h.value[1], h.cat)) ? h.dir : 0;
  if (h.what === 'kind') return !one ? 0 : one.kind === h.value ? h.dir : Math.min(0, -h.dir);
  return pieces.some(p => colorFamily(p.color) === h.value) ? h.dir : Math.min(0, -h.dir);
}
const lean = (habits, pieces, ctx) => within(habits.reduce((n, h) => n + SIZE[h.what] * follows(h, pieces, ctx), 0), NUDGE);
const liked = (p, ctx) => ctx.habits?.length ? inForce(ctx).reduce((n, h) => n + (h.what === 'kind' && h.cat === p.category && h.value === p.kind || h.what === 'color' && h.value === colorFamily(p.color) ? h.dir * SIZE[h.what] : 0), 0) : 0;
// The order with the nudges. What doesn't fit the day is pushed down as far as a nudge goes, so it can never pass anything that does.
function nudge(all, habits, ctx) {
  const near = all.slice(0, NEAR), best = near.find(o => ctx.layer != null || o.pieces.some(p => p.category === 'layer') === wantsLayer(ctx.temp)) || near[0], ok = asGood(best.pieces, ctx);
  for (const o of near) { o.ok = ok(o.pieces); o.raw = o.s; o.s += o.ok ? lean(habits, o.pieces, ctx) : -NUDGE; }
  return near;
}
// The deliberate stretch: the best outfit that is one step away from the habits, and still right for the day. `stretch` on it is the habit it leaves, or true. Never the first.
function withStretch(picked, near, habits, ctx) {
  const same = (a, b) => a.length === b.length && a.every(p => b.includes(p)), off = o => habits.filter(h => follows(h, o.pieces, ctx) < -0.3), can = near.filter(o => o.ok && !same(o.pieces, picked[0])).sort((a, b) => b.raw - a.raw), fresh = o => o.pieces.filter(p => !picked[0].includes(p)).length;
  const o = can.find(o => off(o).length === 1) || can.find(o => off(o).length) || can.find(o => fresh(o) > 1) || can[0]; if (!o) return picked;
  const rest = picked.filter(p => !same(p, o.pieces)); rest.splice(Math.min(2, rest.length), 0, Object.assign([...o.pieces], { stretch: off(o)[0] || true })); return rest.slice(0, Math.max(2, picked.length));
}

// The best outfits these pieces make, at least `most` of them, with their score(), best first. 56 pieces make 38,000 outfits, so all of them get a quick sum
// first, in which what belongs to one piece or to a pair is worked out only once, and score() decides among the best. What changes in score() has to change
// here too. A test compares the two.
export function ranked(p, ctx, most) {
  const { temp, plan, lastWorn = {}, today } = ctx;
  const own = new Map(), pair = new Map(), goal = target(temp), now = today && new Date(today); let all = [], floor = -Infinity, full = most * 4;
  for (const q of [p.layer, p.top, p.bottom, p.shoes].flat()) if (q) {
    let s = -Math.abs(q.formality - FORMAL[plan]) * (q.category === 'shoes' ? 0.8 : 0.95); const last = lastWorn[q.id];
    if (plan !== 'casual' && q.formality < 2) s -= 2;
    if (last && today) { const days = (now - new Date(last)) / 864e5; if (days >= 0 && days < 8) s -= (8 - days) * { top: 0.35, layer: 0.05, bottom: 0.15, shoes: 0.03 }[q.category]; }
    if (temp < 64 && q.category === 'bottom' && q.kind === 'shorts') s -= 9;
    if (temp > 75 && q.category === 'top' && q.warmth > 2) s -= 2;
    own.set(q, s); pair.set(q, new Map());
  }
  for (const [A, B] of [['layer', 'top'], ['layer', 'bottom'], ['layer', 'shoes'], ['top', 'bottom'], ['top', 'shoes'], ['bottom', 'shoes']]) for (const a of p[A]) if (a) for (const b of p[B]) if (b) pair.get(a).set(b, pairScore(a, b));
  const trim = () => { if (all.length <= most) return; floor = all.map(o => o.s).sort((a, b) => b - a)[most - 1] - 1e-6; all = all.filter(o => o.s >= floor); full = Math.max(most * 4, all.length * 2); }; // a sum in another order can differ in the last digit
  for (const l of p.layer) for (const t of p.top) for (const b of p.bottom) {
    const L = l && pair.get(l), T = pair.get(t), B = pair.get(b), base = own.get(t) + own.get(b) + T.get(b) + (l ? own.get(l) + L.get(t) + L.get(b) : 0), warm = t.warmth * 1.4 + b.warmth + (l?.warmth || 0) * 1.6;
    const lo = Math.min(t.formality, b.formality, l ? l.formality : 9), hi = Math.max(t.formality, b.formality, l ? l.formality : 0), patterns = !!t.pattern + !!b.pattern + !!l?.pattern;
    for (const x of p.shoes) {
      let s = base - Math.abs(warm + (x?.warmth ?? 2) * 0.4 - goal) * 0.5; if (x) s += own.get(x) + T.get(x) + B.get(x) + (l ? L.get(x) : 0);
      if (Math.max(hi, x ? x.formality : 0) - Math.min(lo, x ? x.formality : 9) > 2) s -= 0.8;
      if (patterns + !!x?.pattern > 1) s -= 1.2;
      if (s >= floor && all.push({ pieces: [l, t, b, x], s }) >= full) trim();
    }
  }
  trim(); for (const o of all) { o.pieces = o.pieces.filter(Boolean); o.s = score(o.pieces, ctx); } return all.sort((a, b) => b.s - a.s);
}

const single = (p, ctx) => -Math.abs(p.formality - FORMAL[ctx.plan]) - (ctx.lastWorn?.[p.id] === ctx.today ? 1 : 0) + liked(p, ctx);
function pools(items, ctx, layer) {
  const out = {}, must = ctx.around && items.find(i => i.id === ctx.around);
  for (const cat of ['layer', 'top', 'bottom', 'shoes']) {
    let list = items.filter(i => i.category === cat && !i.laundry);
    if (must?.category === cat) list = [must];
    out[cat] = list.sort((a, b) => single(b, ctx) - single(a, ctx)).slice(0, 14);
  }
  if ((!layer && must?.category !== 'layer') || !out.layer.length) out.layer = [null];
  if ((ctx.shoes === false && must?.category !== 'shoes') || !out.shoes.length) out.shoes = [null];
  return out;
}

// Shoes are optional: ctx.shoes false leaves them out, and a closet with no clean pair still gets outfits.
export function outfits(items, ctx, count = 12) {
  const habits = inForce(ctx), either = ctx.layer == null && Math.abs(ctx.temp - 66) <= 8 && habits.some(h => h.what === 'layer'), p = pools(items, ctx, ctx.layer ?? (either || wantsLayer(ctx.temp)));
  if (either && !p.layer.includes(null) && !p.layer.some(l => l.id === ctx.around)) p.layer.push(null); // close to where a layer starts to make sense, the habit decides
  if (!p.top.length || !p.bottom.length) return [];
  const all = ranked(p, ctx, habits.length ? NEAR + POOL : POOL), near = habits.length && nudge(all, habits, ctx); if (near) all.sort((a, b) => b.s - a.s);
  const picked = [], used = {}, pool = all.slice(0, POOL);
  while (picked.length < count && pool.length) { // spread: each repeat of a piece costs a little
    let best = 0, bs = -Infinity;
    pool.forEach((o, i) => { const v = o.s - o.pieces.reduce((n, q) => n + (used[q.id] || 0) * (q.category === 'shoes' ? 0.25 : 0.7), 0); if (v > bs) { bs = v; best = i; } });
    const [o] = pool.splice(best, 1);
    picked.push(o.pieces); o.pieces.forEach(q => used[q.id] = (used[q.id] || 0) + 1);
  }
  return near ? withStretch(picked, near, habits, ctx) : picked;
}

export function reason(pieces, { temp, plan, habits }) {
  const by = Object.fromEntries(pieces.map(p => [p.category, p]));
  const names = [...new Set([by.layer, by.top, by.bottom].filter(Boolean).map(p => colorName(p.color)))];
  const colors = cap(names.length > 1 ? names.slice(0, -1).join(', ') + ' and ' + names.at(-1) : 'all ' + names[0]);
  const warmth = by.top.warmth * 1.4 + by.bottom.warmth + (by.layer?.warmth || 0) * 1.6 + (by.shoes?.warmth ?? 2) * 0.4, gap = warmth - target(temp);
  const feel = gap > 2.6 ? `On the warm side for ${temp}°` : gap < -2.6 ? `Light for ${temp}°, so add a layer` : `Right for ${temp}°`;
  const off = pieces.filter(p => Math.abs(p.formality - FORMAL[plan]) > 1.8);
  return `${colors}. ${feel}.` + (off.length ? ` The ${colorName(off[0].color)} ${{ top: 'top', layer: 'layer', bottom: 'pair of bottoms', shoes: 'pair of shoes' }[off[0].category]} is a stretch for ${PLANS[plan].toLowerCase()}.` : '') + usual(pieces, { temp, plan, habits });
}
// The habit behind an outfit, the clearest one, or the one that a stretch leaves.
function usual(pieces, ctx) {
  if (pieces.stretch) return pieces.stretch.line ? ` A small stretch: ${pieces.stretch.line.replace('You', 'you')}` : ' A small stretch from your usual.';
  const h = inForce(ctx).find(h => follows(h, pieces, ctx) > 0.3); return h ? ` ${h.line}` : '';
}

export const dayKey = d => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
export const fromKey = k => { const [y, m, d] = k.split('-').map(Number); return new Date(y, m - 1, d); };

// Fewest pieces that still dress every plan: a new piece costs, a packed one is free. Each day has its own plan and weather when
// `plans` and `temps` are given, `have` is already in the bag, and `used` are pieces that other days wear. Otherwise the first `work` days are for work, the first `evenings` have an evening, all at `temp`.
export function packTrip(items, trip, seed = 0) {
  const start = fromKey(trip.start), looks = [], packed = new Map((trip.have || []).map(i => [i.id, i])), uses = {};
  for (const id of trip.used || []) uses[id] = (uses[id] || 0) + 1;
  for (let i = 0; i < trip.days; i++) {
    const d = new Date(start); d.setDate(d.getDate() + i);
    const p = trip.plans?.[i] || { plan: i < trip.work ? 'work' : 'casual', evening: i < trip.evenings }, temp = trip.temps?.[i] ?? trip.temp;
    looks.push({ date: dayKey(d), plan: p.plan, temp });
    if (p.evening) looks.push({ date: dayKey(d), plan: 'evening', temp });
  }
  const cost = { layer: 3.2, bottom: 2, top: 0.4, shoes: 3.5 };
  const order = [...looks].sort((a, b) => FORMAL[b.plan] - FORMAL[a.plan]);
  for (const look of order) {
    const ctx = { temp: look.temp, plan: look.plan, shoes: trip.shoes !== 0 }, p = pools(items, ctx, wantsLayer(look.temp));
    if (!p.top.length || !p.bottom.length) return null;
    const shoesOut = [...packed.values()].filter(x => x.category === 'shoes').length >= trip.shoes;
    if (shoesOut && p.shoes[0]) p.shoes = [...packed.values()].filter(x => x.category === 'shoes');
    let best, bs = -Infinity;
    for (const l of p.layer) for (const t of p.top) for (const b of p.bottom) for (const s of p.shoes) {
      const pieces = [l, t, b, s].filter(Boolean);
      let v = score(pieces, ctx);
      for (const q of pieces) {
        if (!packed.has(q.id)) v -= cost[q.category] - ((q.id.length * 7 + q.name.length * 13 + seed * 31) % 10) * 0.09 * Math.min(seed, 1);
        if (q.category === 'top') v -= (uses[q.id] || 0) * (q.warmth >= 3 ? 2.2 : 5);
        if (q.category === 'bottom') v -= Math.max(0, (uses[q.id] || 0) - 2) * 3;
      }
      if (v > bs) { bs = v; best = pieces; }
    }
    look.ids = best.map(q => q.id);
    best.forEach(q => { packed.set(q.id, q); uses[q.id] = (uses[q.id] || 0) + 1; });
  }
  const rank = { layer: 0, top: 1, bottom: 2, shoes: 3 };
  looks.forEach(l => delete l.temp);
  return { looks, ids: [...packed.values()].sort((a, b) => rank[a.category] - rank[b.category]).map(q => q.id) };
}
