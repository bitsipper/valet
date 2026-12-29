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
