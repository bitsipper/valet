// Turns a phone photo into a clean product image: cut out, evened light, centered, transparent.
import { rgbToHex, toLch } from './color.js';

let worker, seq = 0;
const waiting = new Map();
function ask(msg, onProgress, transfer = []) {
  if (!worker) {
    worker = new Worker(new URL('./cutout.worker.js', import.meta.url), { type: 'module' });
    worker.onmessage = ({ data }) => {
      const job = waiting.get(data.id);
      if (!job) return;
      if (data.progress != null) return job.onProgress?.(data.progress);
      waiting.delete(data.id);
      data.error ? job.reject(new Error(data.error)) : job.resolve(data);
    };
    worker.onerror = e => { for (const job of waiting.values()) job.reject(new Error(e.message || 'worker')); waiting.clear(); worker = null; };
  }
  const id = ++seq;
  return new Promise((resolve, reject) => { waiting.set(id, { resolve, reject, onProgress }); worker.postMessage({ id, ...msg }, transfer); });
}
export const warmUp = () => ask({ warm: true }).catch(() => {});

const canvas = (w, h) => Object.assign(document.createElement('canvas'), { width: w, height: h });
const ctxOf = c => c.getContext('2d', { willReadFrequently: true });

export async function readPhoto(file, turns = 0) {
  const url = URL.createObjectURL(file);
  try {
    const img = new Image();
    img.src = url;
    await img.decode();
    const k = Math.min(1, 1100 / Math.max(img.naturalWidth, img.naturalHeight));
    const w = Math.max(1, Math.round(img.naturalWidth * k)), h = Math.max(1, Math.round(img.naturalHeight * k));
    const c = turns % 2 ? canvas(h, w) : canvas(w, h), x = ctxOf(c);
    x.translate(c.width / 2, c.height / 2); x.rotate(turns * Math.PI / 2); x.drawImage(img, -w / 2, -h / 2, w, h);
    return c;
  } finally { URL.revokeObjectURL(url); }
}

// Fallback when the model can't load: whatever connects to the frame and matches it is background.
function floodMask({ data, width: w, height: h }) {
  const border = [];
  for (let x = 0; x < w; x += 4) border.push(x, (h - 1) * w + x);
  for (let y = 0; y < h; y += 4) border.push(y * w, y * w + w - 1);
  const med = [0, 1, 2].map(c => border.map(i => data[i * 4 + c]).sort((a, b) => a - b)[border.length >> 1]);
  const bg = new Uint8Array(w * h), stack = [...border], mask = new Float32Array(w * h);
  while (stack.length) {
    const i = stack.pop();
    if (bg[i]) continue;
    const o = i * 4;
    if (Math.hypot(data[o] - med[0], data[o + 1] - med[1], data[o + 2] - med[2]) > 46) continue;
    bg[i] = 1;
    const x = i % w;
    if (x) stack.push(i - 1); if (x < w - 1) stack.push(i + 1); if (i >= w) stack.push(i - w); if (i < w * (h - 1)) stack.push(i + w);
  }
  for (let i = 0; i < w * h; i++) mask[i] = bg[i] ? 0 : 1;
  return mask;
}

export async function findGarment(source, onProgress) {
  const { width: w, height: h } = source, data = ctxOf(source).getImageData(0, 0, w, h);
  try {
    const pixels = new Uint8ClampedArray(data.data);
    const { mask } = await ask({ pixels, w, h }, onProgress, [pixels.buffer]);
    return { mask, basic: false };
  } catch (error) {
    console.warn('Using the basic cutout:', error.message);
    return { mask: floodMask(data), basic: true };
  }
}

// edge: -1 keeps more, 1 trims more. brush: Int8Array, 1 restores and -1 erases.
export function alphaFrom(mask, w, h, edge = 0, brush = null) {
  const mid = 0.5 + edge * 0.38, soft = 0.13, alpha = new Uint8ClampedArray(w * h);
  for (let i = 0; i < alpha.length; i++) {
    const t = Math.max(0, Math.min(1, (mask[i] - mid + soft) / (2 * soft)));
    alpha[i] = t * t * (3 - 2 * t) * 255;
  }
  // Drop specks: keep the largest shape and anything at least 12% of it, so a pair of shoes survives.
  const label = new Int32Array(w * h), sizes = [0], stack = [];
  for (let i = 0; i < alpha.length; i++) {
    if (alpha[i] < 100 || label[i]) continue;
    const id = sizes.length; let n = 0;
    stack.push(i); label[i] = id;
    while (stack.length) {
      const p = stack.pop(), x = p % w; n++;
      for (const q of [x ? p - 1 : -1, x < w - 1 ? p + 1 : -1, p - w, p + w]) if (q >= 0 && q < alpha.length && !label[q] && alpha[q] >= 100) { label[q] = id; stack.push(q); }
    }
    sizes.push(n);
  }
  const big = Math.max(...sizes), keep = sizes.map(n => n >= big * 0.12);
  const near = new Uint8Array(w * h);
  for (let i = 0; i < alpha.length; i++) if (label[i] && keep[label[i]]) for (let dy = -2; dy <= 2; dy++) for (let dx = -2; dx <= 2; dx++) { const q = i + dy * w + dx; if (q >= 0 && q < near.length) near[q] = 1; }
  for (let i = 0; i < alpha.length; i++) { if (!near[i]) alpha[i] = 0; if (brush?.[i]) alpha[i] = brush[i] > 0 ? 255 : 0; }
  return alpha;
}

export function compose(source, alpha, { light = true, size = 900 } = {}) {
  const { width: w, height: h } = source, img = ctxOf(source).getImageData(0, 0, w, h), d = img.data;
  let x0 = w, y0 = h, x1 = 0, y1 = 0;
  const bright = [];
  for (let i = 0; i < alpha.length; i++) if (alpha[i] > 20) {
    const x = i % w, y = i / w | 0;
    if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y;
    if (!(i % 23) && alpha[i] > 240) bright.push(Math.max(d[i * 4], d[i * 4 + 1], d[i * 4 + 2]));
  }
  if (x1 <= x0 || y1 <= y0) return null;
  // Even the light using the brightest part of the fabric. One gain for all channels, so hue is untouched.
  bright.sort((a, b) => a - b);
  const top = bright[Math.floor(bright.length * 0.95)] || 255, middle = bright[bright.length >> 1] || 128;
  // Only pale fabric gets a real lift. Lifting a dark coat would change its color.
  const gain = light ? (middle > 165 ? Math.min(1.18, Math.max(1, 244 / top)) : 1.04) : 1;
  for (let i = 0; i < alpha.length; i++) {
    const o = i * 4;
    if (gain !== 1) for (let c = 0; c < 3; c++) d[o + c] *= gain;
    d[o + 3] = alpha[i];
  }
  const cut = canvas(w, h); ctxOf(cut).putImageData(img, 0, 0);
  const bw = x1 - x0 + 1, bh = y1 - y0 + 1, k = Math.min(size / Math.max(bw, bh), 1.6);
  const out = canvas(Math.round(bw * k), Math.round(bh * k)), x = ctxOf(out);
  x.imageSmoothingQuality = 'high'; x.drawImage(cut, x0, y0, bw, bh, 0, 0, out.width, out.height);
  return out;
}

// The color someone would name: the biggest cluster of fabric, ignoring shadow and glare.
export function mainColor(cut) {
  const { width: w, height: h } = cut, d = ctxOf(cut).getImageData(0, 0, w, h).data, bins = new Map();
  for (let i = 0; i < w * h; i += 7) {
    const o = i * 4;
    if (d[o + 3] < 240) continue;
    const key = (d[o] >> 5) << 6 | (d[o + 1] >> 5) << 3 | d[o + 2] >> 5, b = bins.get(key) || [0, 0, 0, 0];
    b[0]++; b[1] += d[o]; b[2] += d[o + 1]; b[3] += d[o + 2]; bins.set(key, b);
  }
  const top = [...bins.values()].sort((a, b) => b[0] - a[0]);
  if (!top.length) return '#888888';
  const hex = b => rgbToHex(b[1] / b[0], b[2] / b[0], b[3] / b[0]), lead = toLch(hex(top[0]));
  const sum = [0, 0, 0, 0];
  for (const b of top) { const c = toLch(hex(b)); if (Math.abs(c.l - lead.l) < 0.14 && Math.abs(c.c - lead.c) < 0.06) for (let i = 0; i < 4; i++) sum[i] += b[i]; }
  return hex(sum);
}

// Gemini's shot usually arrives transparent. If it comes on plain white, cut it out here.
export async function trimStudio(blob, ready) {
  const src = await readPhoto(blob); await ready?.();
  const { width: w, height: h } = src, d = ctxOf(src).getImageData(0, 0, w, h).data;
  let clear = 0;
  for (let i = 3; i < d.length; i += 40) if (d[i] < 20) clear++;
  let alpha = new Uint8ClampedArray(w * h);
  if (clear > d.length / 40 * 0.08) for (let i = 0; i < alpha.length; i++) alpha[i] = d[i * 4 + 3];
  else alpha = alphaFrom((await findGarment(src)).mask, w, h);
  return compose(src, alpha, { light: false, size: 1100 });
}

export const toBlob = (c, type = 'image/webp', q = 0.88) => new Promise(r => c.toBlob(r, type, q));
export async function smallJpeg(source, max = 1000, paper = '#fff') {
  const k = Math.min(1, max / Math.max(source.width, source.height)), c = canvas(Math.round(source.width * k), Math.round(source.height * k)), x = ctxOf(c);
  x.fillStyle = paper; x.fillRect(0, 0, c.width, c.height); x.drawImage(source, 0, 0, c.width, c.height);
  return toBlob(c, 'image/jpeg', 0.82);
}
// A copy for screens that show many pictures at once, with nothing behind the garment. A closet's tile is about 190 points tall, and screens have 3 dots per point.
export async function gridCopy(blob) {
  const url = URL.createObjectURL(blob);
  try {
    const img = new Image(); img.src = url; await img.decode();
    const w = img.naturalWidth, h = img.naturalHeight, k = 600 / Math.max(w, h); if (k > 0.8) return null; // small enough as it is
    const c = canvas(Math.round(w * k), Math.round(h * k)), x = c.getContext('2d'); x.imageSmoothingQuality = 'high'; x.drawImage(img, 0, 0, c.width, c.height);
    const out = await toBlob(c); c.width = 0; if (!out) throw new Error('the copy came out empty'); return out;
  } finally { URL.revokeObjectURL(url); }
}
