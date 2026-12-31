// Outfit logic and trip packing. Plain rules, instant, no network.
import { toLch, isNeutral, colorName } from './color.js';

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
  if (n('top') !== 1 || n('bottom') !== 1 || n('layer') > 1 || n('shoes') > 1 || !best) return false;
  const theirs = faults(best, ctx), worse = Math.abs(gapOf(pieces, ctx.temp)) - Math.abs(gapOf(best, ctx.temp)) > 2;
  return faults(pieces, ctx).every(f => theirs.includes(f) && !(worse && ['cold', 'warm'].includes(f)));
}

const single = (p, ctx) => -Math.abs(p.formality - FORMAL[ctx.plan]) - (ctx.lastWorn?.[p.id] === ctx.today ? 1 : 0);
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
  const p = pools(items, ctx, ctx.layer ?? wantsLayer(ctx.temp)), all = [];
  if (!p.top.length || !p.bottom.length) return [];
  for (const l of p.layer) for (const t of p.top) for (const b of p.bottom) for (const s of p.shoes) {
    const pieces = [l, t, b, s].filter(Boolean);
    all.push({ pieces, s: score(pieces, ctx) });
  }
  all.sort((a, b) => b.s - a.s);
  const picked = [], used = {}, pool = all.slice(0, 600);
  while (picked.length < count && pool.length) { // spread: each repeat of a piece costs a little
    let best = 0, bs = -Infinity;
    pool.forEach((o, i) => { const v = o.s - o.pieces.reduce((n, q) => n + (used[q.id] || 0) * (q.category === 'shoes' ? 0.25 : 0.7), 0); if (v > bs) { bs = v; best = i; } });
    const [o] = pool.splice(best, 1);
    picked.push(o.pieces); o.pieces.forEach(q => used[q.id] = (used[q.id] || 0) + 1);
  }
  return picked;
}

export function reason(pieces, { temp, plan }) {
  const by = Object.fromEntries(pieces.map(p => [p.category, p]));
  const names = [...new Set([by.layer, by.top, by.bottom].filter(Boolean).map(p => colorName(p.color)))];
  const colors = cap(names.length > 1 ? names.slice(0, -1).join(', ') + ' and ' + names.at(-1) : 'all ' + names[0]);
  const warmth = by.top.warmth * 1.4 + by.bottom.warmth + (by.layer?.warmth || 0) * 1.6 + (by.shoes?.warmth ?? 2) * 0.4, gap = warmth - target(temp);
  const feel = gap > 2.6 ? `On the warm side for ${temp}°` : gap < -2.6 ? `Light for ${temp}°, so add a layer` : `Right for ${temp}°`;
  const off = pieces.filter(p => Math.abs(p.formality - FORMAL[plan]) > 1.8);
  return `${colors}. ${feel}.` + (off.length ? ` The ${colorName(off[0].color)} ${{ top: 'top', layer: 'layer', bottom: 'pair of bottoms', shoes: 'pair of shoes' }[off[0].category]} is a stretch for ${PLANS[plan].toLowerCase()}.` : '');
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
