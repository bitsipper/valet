// Motion. A spring carries on from the speed of the finger, which a fixed curve can't. It is worked out ahead and played as
// plain keyframes: Safari before 27.3 runs linear() easings on the main thread, where they drop frames.
export const still = () => matchMedia('(prefers-reduced-motion: reduce)').matches;

const FRAME = 1 / 60, LONGEST = 1.2;
// Where the spring is at each frame, from 0 to 1. `response` is roughly how long it takes, in seconds. `damping` below 1 overshoots a little.
// `v` is the speed it starts with, in whole distances per second.
export function path({ response = 0.36, damping = 0.86, v = 0 } = {}) {
  const w = 2 * Math.PI / response, z = Math.min(damping, 0.9999), wd = w * Math.sqrt(1 - z * z), speed = Math.max(-25, Math.min(25, Number.isFinite(v) ? v : 0)), out = [];
  for (let t = 0; t <= LONGEST; t += FRAME) out.push(1 - Math.exp(-z * w * t) * (Math.cos(wd * t) + (z * w - speed) / wd * Math.sin(wd * t)));
  while (out.length > 2 && Math.abs(out.at(-1) - 1) < 0.002) out.pop();
  return [...out, 1];
}
// A knock: away from rest and back, reaching 1 at its furthest.
export function knock({ response = 0.3, damping = 0.45 } = {}) {
  const w = 2 * Math.PI / response, wd = w * Math.sqrt(1 - damping * damping), out = [];
  for (let t = 0; t <= LONGEST; t += FRAME) out.push(Math.exp(-damping * w * t) * Math.sin(wd * t));
  while (out.length > 2 && Math.abs(out.at(-1)) < 0.004) out.pop();
  const most = Math.max(...out);
  return [...out.map(x => x / most), 0];
}
// Plays a list of positions on an element. `draw` turns a position into a keyframe.
export const play = (el, list, draw, { delay = 0, pseudo } = {}) => el.animate(list.map(draw), { duration: (list.length - 1) * FRAME * 1000, delay, easing: 'linear', fill: 'backwards', pseudoElement: pseudo || null });
export const spring = (el, draw, options = {}) => play(el, path(options), draw, options);

// The finger's speed over its last moments, in pixels per second. A finger that stopped before letting go has none.
export function tracker() {
  const seen = [];
  return {
    add(at, time) { seen.push([at, time]); while (seen.length > 2 && time - seen[0][1] > 90) seen.shift(); },
    speed(time) { const a = seen[0], b = seen.at(-1); return !a || time - b[1] > 60 || b[1] <= a[1] ? 0 : (b[0] - a[0]) / (b[1] - a[1]) * 1000; },
  };
}
// How far an element is from its place right now, also in the middle of an animation.
export const shiftX = el => new DOMMatrixReadOnly(getComputedStyle(el).transform).m41;
