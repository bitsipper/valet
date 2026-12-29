// Finds the garment in a photo. Runs on the device: U2-Net (small) through ONNX Runtime.
let session;
const post = (id, msg, transfer) => self.postMessage({ id, ...msg }, transfer || []);

async function load(id) {
  if (session) return session;
  const ort = await import('../model/ort.mjs');
  const get = async (name, share, offset) => {
    const res = await fetch(new URL('../model/' + name, import.meta.url));
    if (!res.ok) throw new Error('model file ' + res.status);
    const reader = res.body.getReader(), parts = [];
    let got = 0;
    const total = name.endsWith('wasm') ? 14848852 : 4574861;
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      parts.push(value); got += value.length;
      post(id, { progress: offset + share * Math.min(1, got / total) });
    }
    return new Uint8Array(await new Blob(parts).arrayBuffer());
  };
  ort.env.wasm.numThreads = 1;
  ort.env.wasm.wasmBinary = await get('ort.wasm', 0.75, 0);
  session = await ort.InferenceSession.create(await get('u2netp.onnx', 0.25, 0.75), { executionProviders: ['wasm'] });
  session.ort = ort;
  return session;
}

const N = 320;
function resample(src, w, h, W, H, ch) {
  const out = new Float32Array(W * H * ch);
  for (let y = 0; y < H; y++) {
    const fy = Math.max(0, Math.min(h - 1, (y + 0.5) * h / H - 0.5)), y0 = fy | 0, y1 = Math.min(h - 1, y0 + 1), ty = fy - y0;
    for (let x = 0; x < W; x++) {
      const fx = Math.max(0, Math.min(w - 1, (x + 0.5) * w / W - 0.5)), x0 = fx | 0, x1 = Math.min(w - 1, x0 + 1), tx = fx - x0;
      for (let c = 0; c < ch; c++) {
        const a = src[(y0 * w + x0) * ch + c], b = src[(y0 * w + x1) * ch + c], d = src[(y1 * w + x0) * ch + c], e = src[(y1 * w + x1) * ch + c];
        out[(y * W + x) * ch + c] = (a + (b - a) * tx) * (1 - ty) + (d + (e - d) * tx) * ty;
      }
    }
  }
  return out;
}

function box(src, w, h, r) {
  const tmp = new Float32Array(w * h), out = new Float32Array(w * h);
  for (let y = 0; y < h; y++) {
    let sum = 0, n = 0;
    for (let x = 0; x < Math.min(r, w); x++) { sum += src[y * w + x]; n++; }
    for (let x = 0; x < w; x++) {
      if (x + r < w) { sum += src[y * w + x + r]; n++; }
      if (x - r - 1 >= 0) { sum -= src[y * w + x - r - 1]; n--; }
      tmp[y * w + x] = sum / n;
    }
  }
  for (let x = 0; x < w; x++) {
    let sum = 0, n = 0;
    for (let y = 0; y < Math.min(r, h); y++) { sum += tmp[y * w + x]; n++; }
    for (let y = 0; y < h; y++) {
      if (y + r < h) { sum += tmp[(y + r) * w + x]; n++; }
      if (y - r - 1 >= 0) { sum -= tmp[(y - r - 1) * w + x]; n--; }
      out[y * w + x] = sum / n;
    }
  }
  return out;
}

// Snaps the model's soft low-resolution mask to the real edges in the photo.
function guided(guide, mask, w, h, r, eps) {
  const n = w * h, gm = new Float32Array(n), gg = new Float32Array(n);
  for (let i = 0; i < n; i++) { gm[i] = guide[i] * mask[i]; gg[i] = guide[i] * guide[i]; }
  const mg = box(guide, w, h, r), mm = box(mask, w, h, r), mgm = box(gm, w, h, r), mgg = box(gg, w, h, r);
  const a = new Float32Array(n), b = new Float32Array(n);
  for (let i = 0; i < n; i++) { a[i] = (mgm[i] - mg[i] * mm[i]) / (mgg[i] - mg[i] * mg[i] + eps); b[i] = mm[i] - a[i] * mg[i]; }
  const ma = box(a, w, h, r), mb = box(b, w, h, r);
  for (let i = 0; i < n; i++) a[i] = Math.max(0, Math.min(1, ma[i] * guide[i] + mb[i]));
  return a;
}

self.onmessage = async ({ data: { id, pixels, w, h, warm } }) => {
  try {
    const s = await load(id);
    if (warm) return post(id, { done: true });
    const rgb = new Float32Array(w * h * 3);
    let max = 1;
    for (let i = 0; i < w * h; i++) for (let c = 0; c < 3; c++) { const v = pixels[i * 4 + c]; rgb[i * 3 + c] = v; if (v > max) max = v; }
    const small = resample(rgb, w, h, N, N, 3), input = new Float32Array(3 * N * N);
    const mean = [0.485, 0.456, 0.406], std = [0.229, 0.224, 0.225];
    for (let i = 0; i < N * N; i++) for (let c = 0; c < 3; c++) input[c * N * N + i] = (small[i * 3 + c] / max - mean[c]) / std[c];
    const out = await s.run({ [s.inputNames[0]]: new s.ort.Tensor('float32', input, [1, 3, N, N]) });
    const raw = out[s.outputNames[0]].data;
    let lo = Infinity, hi = -Infinity;
    for (const v of raw) { if (v < lo) lo = v; if (v > hi) hi = v; }
    const norm = Float32Array.from(raw, v => (v - lo) / (hi - lo || 1));
    const mask = resample(norm, N, N, w, h, 1), gray = new Float32Array(w * h);
    for (let i = 0; i < w * h; i++) gray[i] = (rgb[i * 3] * 0.299 + rgb[i * 3 + 1] * 0.587 + rgb[i * 3 + 2] * 0.114) / 255;
    const fine = guided(gray, mask, w, h, Math.max(4, Math.round(Math.max(w, h) / 110)), 4e-4);
    post(id, { mask: fine }, [fine.buffer]);
  } catch (error) { post(id, { error: String(error?.message || error) }); }
};
