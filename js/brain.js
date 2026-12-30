// Gemini, reached through Valet's own server function so the key never touches the phone.
// Everything here is optional: without an account the app uses its on-phone tools.
import { KINDS } from './art.js';
import { account, token } from './account.js';
const URL_ = 'https://tojmshajldcwlxrvjqeg.supabase.co/functions/v1/valet';
const KEY = 'valet-code', OFF = 'valet-gemini-off';
let code = '', off = false;
try { code = localStorage.getItem(KEY) || ''; off = !!localStorage.getItem(OFF); } catch { /* private mode */ }

// An account opens the server function. Phones that were set up before accounts have an access code, which works until they sign in.
const allowed = () => !!code || !!account() && !account().expired;
export const connected = () => !off && allowed();
export const turnedOff = () => off;
export const geminiOff = () => off && allowed();
export function setGemini(on) { off = !on; try { off ? localStorage.setItem(OFF, '1') : localStorage.removeItem(OFF); } catch { /* lasts until closed */ } }
export const savedCode = () => code;
export function forgetCode() { code = ''; try { localStorage.removeItem(KEY); } catch { /* fine */ } }

async function call(action, body = {}) {
  const ask = async pass => { try { return await fetch(URL_, { method: 'POST', headers: { 'content-type': 'application/json', ...(pass ? { authorization: `Bearer ${pass}` } : { 'x-valet-code': code }) }, body: JSON.stringify({ action, ...body }) }); } catch { throw Object.assign(new Error('Can’t reach the server. Check your connection.'), { code: 'offline' }); } };
  let pass = await token(), res;
  if (!pass && !code) throw Object.assign(new Error(account()?.expired || !account() ? 'Sign in first, under Settings.' : 'Can’t reach your account. Check your connection.'), { code: 'account' });
  res = await ask(pass);
  if (res.status === 401 && pass && (pass = await token(pass))) res = await ask(pass); // the token ran out on the way
  if (!res.ok) { const e = await res.json().catch(() => ({})); throw Object.assign(new Error(e.message || 'Something went wrong. Try again.'), { code: e.code || res.status }); }
  return res;
}

const b64 = blob => new Promise((ok, no) => { const r = new FileReader(); r.onload = () => ok(String(r.result).split(',')[1]); r.onerror = no; r.readAsDataURL(blob); });
const clampInt = (v, d) => Math.max(1, Math.min(5, Math.round(Number(v)) || d));
// What a stylist would note about a piece. An empty one still counts as read, so it isn't asked for again and again.
const PROFILE = ['fit', 'fabric', 'weight', 'texture', 'suits', 'avoid'];
const profile = p => Object.fromEntries(PROFILE.flatMap(k => { const v = words(p?.[k], 90); return v ? [[k, v]] : []; }));
function clean(raw) {
  const category = Object.hasOwn(KINDS, raw?.category) ? raw.category : null;
  return {
    name: String(raw?.name || '').slice(0, 60), brand: String(raw?.brand || '').slice(0, 40), category,
    kind: category && Object.hasOwn(KINDS[category], raw.kind) ? raw.kind : category ? Object.keys(KINDS[category])[0] : null,
    color: /^#[0-9a-f]{6}$/i.test(raw?.color || '') ? raw.color.toLowerCase() : null,
    pattern: ['striped', 'pinstriped', 'checked', 'other'].includes(raw?.pattern) ? raw.pattern : '',
    warmth: clampInt(raw?.warmth, 2), formality: clampInt(raw?.formality, 3),
    ...(raw && Object.hasOwn(raw, 'profile') && { profile: profile(raw.profile) }), // missing altogether means the server doesn't know profiles yet
  };
}
export const tagPhoto = async jpeg => clean(await (await call('tag', { image: await b64(jpeg) })).json());

/* Store pages */
const words = (v, max) => typeof v === 'string' ? v.replace(/\s+/g, ' ').trim().slice(0, max) : '';
function link(v) {
  if (typeof v !== 'string' || v.length > 4000) return null;
  let u; try { u = new URL(v.trim()); } catch { return null; }
  if (u.protocol === 'http:') u.protocol = 'https:';
  return u.protocol === 'https:' && !u.port && !u.username && !u.password && /\.[a-z][a-z0-9-]+\.?$/i.test(u.hostname) ? u.href : null;
}
const pictures = v => [...new Set((Array.isArray(v) ? v : []).map(link).filter(Boolean))].slice(0, 6);
const sort = g => { const { category, kind } = clean(g); return category ? { category, kind } : {}; }; // a list entry's category, going by its name
const fail = (code, message) => Object.assign(new Error(message), { code });
// A pasted link, alone or inside share text, as a full https address. Names and style numbers give null.
export function isLink(text) {
  const parts = String(text ?? '').slice(0, 8000).split(/[\s<>"“”]+/), tidy = s => { s = s.replace(/[.,;:!?'’*。、]+$/, ''); return /[)\]]$/.test(s) && !/[([]/.test(s) ? tidy(s.slice(0, -1)) : s; };
  for (const p of parts) { const at = p.search(/https?:\/\//i), found = at >= 0 && link(tidy(p.slice(at))); if (found) return found; }
  for (const p of parts) {
    const s = tidy(p.replace(/^[([]+/, ''));
    if (/^www\.[a-z0-9-]+(\.[a-z0-9-]+)+([/?#]|$)/i.test(s) || /^([a-z0-9-]+\.)+([a-z]{2}|com|net|org|shop|store|clothing|fashion|style|app|link)\/\S/i.test(s)) { const found = link('https://' + s); if (found) return found; }
  }
  return null;
}
export async function lookUp(query) {
  const raw = await (await call('lookup', { query })).json();
  return { ...clean(raw), url: link(raw?.url) || '', images: pictures(raw?.images) };
}
export async function readPage(url) {
  const raw = await (await call('page', { url })).json(), kind = raw?.kind === 'list' ? 'list' : 'product', seen = new Set();
  const products = (Array.isArray(raw?.products) ? raw.products : []).slice(0, kind === 'list' ? 60 : 1).map(p => {
    const details = kind === 'product' ? clean(p?.details) : null;
    return { name: words(p?.name, 120) || details?.name || '', brand: words(p?.brand, 60) || details?.brand || '', url: link(p?.url) || '', images: pictures(p?.images), details, ...(kind === 'list' && { guess: sort(p?.guess) }) };
  }).filter(p => {
    if (kind === 'product') return p.name || p.images.length;
    const key = `${p.url}|${p.name}|${p.images[0]}`; return p.name && p.images.length && !seen.has(key) && seen.add(key);
  });
  if (!products.length) throw fail('empty', 'No clothes were found on that page. Try the link to one product.');
  return { kind, products };
}
export async function productPhoto(url) {
  const blob = await (await call('photo', { url })).blob();
  if (!blob.size || !/^image\/(jpeg|png|webp|avif)$/.test(blob.type)) throw fail('image', 'The store’s picture couldn’t be loaded.');
  return blob;
}
export async function studioShot(jpeg, about) {
  const blob = await (await call('studio', { image: await b64(jpeg), ...about })).blob();
  if (!blob.type.startsWith('image/')) throw fail('unreadable', 'The studio shot didn’t arrive. Try again.'); // a login page of a Wi-Fi, for one
  return blob;
}

export async function styleMe(items, ctx, request) {
  const wanted = i => !i.laundry && (ctx.shoes !== false || i.category !== 'shoes' || i.id === ctx.around); // shoes you build around are always in
  const clothes = items.filter(wanted).map(i => ({ id: i.id, name: i.name, category: i.category, color: i.color, pattern: i.pattern, warmth: i.warmth, formality: i.formality, lastWorn: ctx.lastWorn[i.id] || null }));
  const raw = await (await call('style', { clothes, request, temp: ctx.temp, plan: ctx.plan, today: ctx.today, around: ctx.around, shoes: ctx.shoes !== false || clothes.some(c => c.category === 'shoes') })).json();
  const byId = new Map(items.map(i => [i.id, i])), rank = { layer: 0, top: 1, bottom: 2, shoes: 3 };
  return (Array.isArray(raw?.outfits) ? raw.outfits : []).map(o => {
    const seen = {};
    for (const id of Array.isArray(o?.ids) ? o.ids : []) { const i = byId.get(id); if (i && wanted(i) && !seen[i.category]) seen[i.category] = i; }
    return seen.top && seen.bottom && { pieces: Object.values(seen).sort((a, b) => rank[a.category] - rank[b.category]), why: String(o.why || '').slice(0, 180) };
  }).filter(Boolean);
}
