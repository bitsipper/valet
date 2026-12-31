import { test } from 'node:test';
import assert from 'node:assert/strict';
import { outfits, ranked, score, reason, packTrip } from '../js/engine.js';
import { SAMPLES } from '../js/samples.js';

const TEMPS = [20, 38, 48, 58, 64, 70, 78, 90], PLANS = ['casual', 'work', 'evening'];
const bare = SAMPLES.filter(i => i.category !== 'shoes'), dirty = SAMPLES.map(i => i.category === 'shoes' ? { ...i, laundry: true } : i);
const ids = o => o.map(p => p.id).join(), has = (o, cat) => o.some(p => p.category === cat);
const every = fn => { for (const temp of TEMPS) for (const plan of PLANS) fn({ temp, plan }, `${plan} at ${temp}`); };
const trip = { start: '2026-03-02', days: 5, work: 2, evenings: 2, shoes: 2, temp: 55 };
const byId = new Map(SAMPLES.map(i => [i.id, i])), cats = list => list.map(id => byId.get(id).category);

test('Shoes come along when a clean pair exists', () => every((ctx, at) => {
  for (const shoes of [undefined, true]) {
    const got = outfits(SAMPLES, { ...ctx, shoes });
    assert.equal(got.length, 12, at); assert.ok(got.every(o => has(o, 'top') && has(o, 'bottom') && has(o, 'shoes')), at);
  }
}));
test('No shoes, or none clean, still gives outfits', () => every((ctx, at) => {
  for (const closet of [bare, dirty]) for (const shoes of [undefined, true, false]) {
    const got = outfits(closet, { ...ctx, shoes });
    assert.equal(got.length, 12, at); assert.ok(got.every(o => has(o, 'top') && has(o, 'bottom') && !has(o, 'shoes')), at);
  }
}));
test('Shoes turned off gives distinct outfits without them', () => every((ctx, at) => {
  const got = outfits(SAMPLES, { ...ctx, shoes: false });
  assert.equal(got.length, 12, at); assert.ok(!got.some(o => has(o, 'shoes')), at); assert.equal(new Set(got.map(ids)).size, 12, at);
}));
test('A small closet runs out rather than repeating itself', () => {
  const few = ['s-tee', 's-polo', 's-denim', 's-court', 's-boot'].map(id => byId.get(id));
  assert.deepEqual(outfits(few, { temp: 70, plan: 'casual', shoes: false }).map(ids).sort(), ['s-polo,s-denim', 's-tee,s-denim']);
});
test('A top and a bottom are still needed', () => {
  for (const cat of ['top', 'bottom']) assert.deepEqual(outfits(SAMPLES.filter(i => i.category !== cat), { temp: 60, plan: 'casual', shoes: false }), []);
});
test('Styling around a pair of shoes keeps them, around anything else does not', () => {
  const boots = outfits(SAMPLES, { temp: 60, plan: 'casual', shoes: false, around: 's-boot' });
  assert.ok(boots.length && boots.every(o => o.some(p => p.id === 's-boot')));
  const jeans = outfits(SAMPLES, { temp: 60, plan: 'casual', shoes: false, around: 's-denim' });
  assert.ok(jeans.length && jeans.every(o => o.some(p => p.id === 's-denim') && !has(o, 'shoes')));
});
test('Leaving shoes out counts as an ordinary pair for warmth', () => {
  const [top, bottom] = ['s-merino', 's-wool'].map(id => byId.get(id)), pair = warmth => ({ ...byId.get('s-loafer'), warmth, color: '#232326', formality: 4 });
  const drop = temp => score([top, bottom], { temp, plan: 'evening' }) - score([top, bottom, pair(2)], { temp, plan: 'evening' });
  for (const temp of TEMPS) assert.ok(Math.abs(drop(temp) - drop(60)) < 1e-9, `${temp}`);
  // The best clothes are mostly the same. The rest are near ties that matching shoes settled.
  let same = 0; const clothes = o => ids(o.filter(p => p.category !== 'shoes'));
  every(ctx => { same += clothes(outfits(SAMPLES, ctx)[0]) === clothes(outfits(SAMPLES, { ...ctx, shoes: false })[0]); });
  assert.ok(same >= 18, `${same} of 24`);
});
test('The reason never mentions shoes that are not there', () => {
  every((ctx, at) => outfits(SAMPLES, { ...ctx, shoes: false }).forEach(o => {
    const text = reason(o, ctx); assert.doesNotMatch(text, /shoe|undefined|NaN/, at); assert.match(text, /\.$/, at);
  }));
  const look = ['s-merino', 's-wool'].map(id => byId.get(id)), at = { temp: 64, plan: 'work' };
  assert.equal(reason(look, at), reason([...look, byId.get('s-loafer')], at));
});
test('A trip packs without shoes when there are none, or none are wanted', () => {
  for (const temp of TEMPS) for (const [closet, shoes] of [[SAMPLES, 0], [bare, 2], [dirty, 1], [bare, 0]]) for (const seed of [0, 1]) {
    const plan = packTrip(closet, { ...trip, temp, shoes }, seed);
    assert.equal(plan.looks.length, 7); assert.ok(!cats(plan.ids).includes('shoes'));
    for (const l of plan.looks) assert.ok(cats(l.ids).includes('top') && cats(l.ids).includes('bottom'));
  }
});
test('A trip keeps to the pairs of shoes asked for', () => {
  for (const shoes of [1, 2, 3]) {
    const plan = packTrip(SAMPLES, { ...trip, shoes }), n = cats(plan.ids).filter(c => c === 'shoes').length;
    assert.ok(n >= 1 && n <= shoes); assert.ok(plan.looks.every(l => cats(l.ids).includes('shoes')));
  }
});
// outfits() finds the best with a quick sum before score() decides. Here score() judges every outfit, which is what the quick sum must not change.
test('The quick way ranks the same outfits first as scoring every one', () => {
  let seed = 11; const r = () => (seed = seed * 16807 % 2147483647) / 2147483647, of = l => l[r() * l.length | 0], hex = () => `#${[0, 0, 0].map(() => (r() * 256 | 0).toString(16).padStart(2, '0')).join('')}`, kinds = { layer: ['coat', 'blazer'], top: ['tee', 'shirt', 'knit'], bottom: ['jeans', 'trousers', 'shorts'], shoes: ['sneakers', 'loafers'] };
  for (let k = 0; k < 120; k++) {
    let n = 0; const p = Object.fromEntries(Object.keys(kinds).map(category => [category, Array.from({ length: 2 + (r() * 7 | 0) }, () => ({ id: `i${n++}`, category, kind: of(kinds[category]), color: k % 3 ? hex() : of(['#ffffff', '#253253', '#111111']), pattern: of(['', '', 'striped']), warmth: 1 + (r() * 5 | 0), formality: 1 + (r() * 5 | 0) }))]));
    if (k % 4 === 1) p.layer = [null]; if (k % 5 === 1) p.shoes = [null]; if (k % 7 === 1) p.layer.push(null);
    const ctx = { temp: 20 + (r() * 75 | 0), plan: of(PLANS), today: '2026-12-30', lastWorn: { i4: '2026-12-29', i9: '2026-12-24', i0: '2026-12-28' } }, all = [], most = 5 + (r() * 60 | 0);
    for (const l of p.layer) for (const t of p.top) for (const b of p.bottom) for (const s of p.shoes) { const pieces = [l, t, b, s].filter(Boolean); all.push([ids(pieces), score(pieces, ctx)]); }
    assert.deepEqual(ranked(p, ctx, most).slice(0, most).map(o => [ids(o.pieces), o.s]), all.sort((a, b) => b[1] - a[1]).slice(0, most), `${k}: ${ctx.plan} at ${ctx.temp}`);
  }
});
