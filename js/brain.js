// Gemini, reached through Valet's own server function so the key never touches the phone.
// Everything here is optional: without an access code the app uses its on-phone tools.
import { KINDS } from './art.js';
const URL_ = 'https://tojmshajldcwlxrvjqeg.supabase.co/functions/v1/valet';
const KEY = 'valet-code';
let code = '';
try { code = localStorage.getItem(KEY) || ''; } catch { /* private mode */ }

export const connected = () => !!code;
export function disconnect() { code = ''; try { localStorage.removeItem(KEY); } catch { /* fine */ } }

async function call(action, body = {}, withCode = code) {
  let res;
  try { res = await fetch(URL_, { method: 'POST', headers: { 'content-type': 'application/json', 'x-valet-code': withCode }, body: JSON.stringify({ action, ...body }) }); }
  catch { throw Object.assign(new Error('Can’t reach Gemini. Check your connection.'), { code: 'offline' }); }
  if (!res.ok) { const e = await res.json().catch(() => ({})); throw Object.assign(new Error(e.message || 'Something went wrong. Try again.'), { code: e.code || res.status }); }
  return res;
}
export async function connect(input) {
  const typed = input.toUpperCase().replace(/[^A-Z0-9]/g, '');
  const info = await (await call('ping', {}, typed)).json();
  code = typed; try { localStorage.setItem(KEY, typed); } catch { /* lasts until closed */ }
  return info;
}

const b64 = blob => new Promise((ok, no) => { const r = new FileReader(); r.onload = () => ok(String(r.result).split(',')[1]); r.onerror = no; r.readAsDataURL(blob); });
const clampInt = (v, d) => Math.max(1, Math.min(5, Math.round(Number(v)) || d));
function clean(raw) {
  const category = Object.hasOwn(KINDS, raw?.category) ? raw.category : null;
  return {
    name: String(raw?.name || '').slice(0, 60), brand: String(raw?.brand || '').slice(0, 40), category,
    kind: category && Object.hasOwn(KINDS[category], raw.kind) ? raw.kind : category ? Object.keys(KINDS[category])[0] : null,
    color: /^#[0-9a-f]{6}$/i.test(raw?.color || '') ? raw.color.toLowerCase() : null,
    pattern: ['striped', 'pinstriped', 'checked', 'other'].includes(raw?.pattern) ? raw.pattern : '',
    warmth: clampInt(raw?.warmth, 2), formality: clampInt(raw?.formality, 3),
  };
}
export const tagPhoto = async jpeg => clean(await (await call('tag', { image: await b64(jpeg) })).json());
export const lookUp = async query => clean(await (await call('lookup', { query })).json());
export const studioShot = async (jpeg, about) => (await call('studio', { image: await b64(jpeg), ...about })).blob();

export async function styleMe(items, ctx, request) {
  const clothes = items.filter(i => !i.laundry).map(i => ({ id: i.id, name: i.name, category: i.category, color: i.color, pattern: i.pattern, warmth: i.warmth, formality: i.formality, lastWorn: ctx.lastWorn[i.id] || null }));
  const raw = await (await call('style', { clothes, request, temp: ctx.temp, plan: ctx.plan, today: ctx.today, around: ctx.around })).json();
  const byId = new Map(items.map(i => [i.id, i])), rank = { layer: 0, top: 1, bottom: 2, shoes: 3 };
  return (Array.isArray(raw?.outfits) ? raw.outfits : []).map(o => {
    const seen = {};
    for (const id of Array.isArray(o.ids) ? o.ids : []) { const i = byId.get(id); if (i && !i.laundry && !seen[i.category]) seen[i.category] = i; }
    return seen.top && seen.bottom && seen.shoes && { pieces: Object.values(seen).sort((a, b) => rank[a.category] - rank[b.category]), why: String(o.why || '').slice(0, 180) };
  }).filter(Boolean);
}
