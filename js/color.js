// Color helpers: hex to OKLCH, names people use for clothes, and the paper behind an outfit.
export function hexToRgb(hex) {
  let v = String(hex).replace('#', '');
  if (v.length === 3) v = [...v].map(d => d + d).join('');
  const n = parseInt(v.padEnd(6, '0').slice(0, 6), 16) || 0;
  return [n >> 16 & 255, n >> 8 & 255, n & 255];
}
export const rgbToHex = (r, g, b) =>
  '#' + [r, g, b].map(v => Math.max(0, Math.min(255, Math.round(v))).toString(16).padStart(2, '0')).join('');

export function toLch(hex) {
  const [r, g, b] = hexToRgb(hex).map(v => {
    v /= 255;
    return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
  });
  const l = Math.cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b);
  const m = Math.cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b);
  const s = Math.cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b);
  const L = 0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s;
  const A = 1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s;
  const B = 0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s;
  return { l: L, c: Math.hypot(A, B), h: (Math.atan2(B, A) * 180 / Math.PI + 360) % 360 };
}

// How different two colors look: the distance between them in OKLab. 0.02 is barely visible, 0.06 is a different shade.
export function apart(a, b) {
  const [p, q] = [a, b].map(toLch), at = c => [c.c * Math.cos(c.h * Math.PI / 180), c.c * Math.sin(c.h * Math.PI / 180)], [pa, pb] = at(p), [qa, qb] = at(q);
  return Math.hypot(p.l - q.l, pa - qa, pb - qb);
}

export function mix(hex, other, amount) {
  const a = hexToRgb(hex), b = hexToRgb(other);
  return rgbToHex(...a.map((v, i) => v + (b[i] - v) * amount));
}

export function colorName(hex) {
  const { l, c, h } = toLch(hex);
  if (c < 0.022) return l > 0.93 ? 'white' : l > 0.8 ? 'light gray' : l > 0.5 ? 'gray' : l > 0.3 ? 'charcoal' : 'black';
  if (h > 225 && h < 290) return l < 0.36 ? 'navy' : l < 0.55 ? (c < 0.11 ? 'indigo' : 'blue') : l < 0.76 ? 'mid blue' : 'light blue';
  if (h >= 50 && h < 105) {
    if (c < 0.05 && l > 0.84) return 'cream';
    if (l > 0.78 && c > 0.12) return 'yellow';
    return l > 0.74 ? 'stone' : l > 0.56 ? 'camel' : l > 0.4 ? 'brown' : 'dark brown';
  }
  if (h >= 105 && h < 135) return l < 0.62 ? 'olive' : 'sage';
  if (h >= 135 && h < 180) return l < 0.45 ? 'forest green' : 'green';
  if (h >= 180 && h <= 225) return 'teal';
  if (h >= 290 && h < 335) return 'purple';
  if (h >= 335 || h < 32) return l < 0.45 ? 'burgundy' : l > 0.75 ? 'pink' : 'red';
  return l < 0.45 ? 'dark brown' : l < 0.62 ? 'rust' : 'orange';
}

// The colors people sort their own closet by.
export const FAMILIES = [
  ['black', 'Black', '#1f1f21'], ['gray', 'Gray', '#8b8d92'], ['white', 'White', '#f7f7f4'], ['beige', 'Beige', '#dccfb4'],
  ['brown', 'Brown', '#7a4f30'], ['navy', 'Navy', '#253253'], ['blue', 'Blue', '#4f7fbd'], ['green', 'Green', '#4f7a55'],
  ['yellow', 'Yellow', '#edc531'], ['orange', 'Orange', '#e07b32'], ['red', 'Red', '#b3262e'], ['pink', 'Pink', '#eda6b8'], ['purple', 'Purple', '#7d579c'],
].map(([id, name, swatch]) => ({ id, name, swatch }));
const FAMILY = { 'light gray': 'gray', charcoal: 'gray', indigo: 'blue', 'mid blue': 'blue', 'light blue': 'blue', cream: 'beige', stone: 'beige', camel: 'brown', 'dark brown': 'brown', olive: 'green', sage: 'green', 'forest green': 'green', burgundy: 'red', rust: 'orange' };

// Follows colorName, except where its broad bands would file a piece under a color nobody would look in.
export function colorFamily(hex) {
  const { l, c, h } = toLch(hex), name = colorName(hex), family = FAMILY[name] || name;
  if (c < 0.022) return c > 0.016 && l > 0.85 && h > 225 && h < 290 ? 'blue' : family; // a pale blue shirt
  if (l < 0.18) return 'black';
  if (h >= 335 || h < 32) { // burgundy, red, pink
    if (c < 0.05 && l < 0.65 && h > 15 && h < 32) return 'brown';
    if (c < 0.035 && l < 0.65) return l < 0.3 ? 'black' : 'gray';
    if (h >= 335 && h < 345) return l > 0.5 ? 'pink' : 'purple'; // magenta, plum
    return l > 0.7 || (h >= 345 && h < 355 && l > 0.5) || (l > 0.6 && (c < 0.12 || h < 14 || h >= 355)) ? 'pink' : 'red';
  }
  if (h < 50) { // rust, terracotta, blush
    if (c < 0.075 && l > 0.74) return h < 42 ? 'pink' : 'beige';
    return l < 0.45 || c < 0.1 && l < 0.66 || c < 0.13 && l < 0.55 || c < 0.075 ? 'brown' : 'orange';
  }
  if (h >= 100 && h < 118 && c > (l > 0.9 ? 0.045 : 0.12) && l > 0.7) return 'yellow';
  if (h < 105) { // cream, camel, mustard
    if (h < 65 && l > 0.55 && c > 0.13) return 'orange';
    if ((l > 0.65 && c > 0.13) || (l > 0.74 && c > 0.1)) return h < 75 ? 'orange' : 'yellow';
    if (l > 0.65 && c < 0.06) return 'beige';
    return l > 0.9 && c > 0.08 ? 'yellow' : family;
  }
  if (h < 180) return l > 0.94 && c < 0.045 ? (h < 120 ? 'beige' : 'white') : family;
  if (c < 0.035 && l > 0.36 && l < 0.8) return 'gray'; // slate
  if (h <= 225) return h < 200 && l < 0.8 ? 'green' : 'blue'; // teal
  return h > 280 && c > 0.15 ? 'purple' : family;
}

// Neutrals pair with anything. Navy and denim behave like neutrals in a closet.
export function isNeutral(hex) {
  const { l, c, h } = toLch(hex);
  return c < 0.035 || (h > 225 && h < 290 && l < 0.56 && c < 0.13) || (h >= 50 && h < 105 && c < 0.06);
}

// The studio paper: the hue opposite the outfit's strongest color.
export function paperFor(hexes) {
  const area = [1, 0.8, 0.75, 0.3];
  let best = null;
  hexes.forEach((hex, i) => {
    if (!hex) return;
    const lch = toLch(hex);
    const weight = lch.c * (area[i] ?? 0.3);
    if (!best || weight > best.weight) best = { ...lch, weight };
  });
  if (!best || best.weight < 0.012) return { h: 150, c: 0.045, l: 0.875 };
  let h = (best.h + 180) % 360;
  if (h > 40 && h < 98) h = 98; // keep the paper a clear yellow, never beige
  const yellow = h >= 98 && h < 122; // yellow only looks clean when it is light
  return { h, c: 0.045 + Math.min(best.c, 0.1) * (yellow ? 0.75 : 0.32), l: yellow ? 0.925 : 0.868 };
}
