// Reads store pages: safe fetching, product and listing extraction, picture links. No Deno or npm imports, so Node can test it.
// Everything on a page is untrusted. Links are checked on every hop, and a model only ever picks from numbered links found on the page.

export class Fail extends Error {
  status: number; code: string;
  constructor(status: number, code: string, message: string) { super(message); this.status = status; this.code = code; }
}
export type Net = { fetch: (url: string, init: RequestInit) => Promise<Response>; resolve: (host: string) => Promise<string[]> };
export type Picture = { type: string; bytes: Uint8Array };
export type Ai = {
  search: (query: string) => Promise<{ raw: any; links: string[] }>; // web search: details plus the pages it used
  study: (ask: { query: string; facts: string; pictures: Picture[] }) => Promise<any>; // details, picture order, match
  scan: (page: string) => Promise<any>; // products picked by link and picture number
  visit: (url: string) => Promise<any | null>; // details through Google's own page reader, null if it was refused too
};
type Found = { name: string; brand: string; url: string; images: string[]; about: Record<string, string> };
type Page = { kind: "product" | "list"; products: Found[] };

const MB = 1024 * 1024, PAGE_MAX = 4 * MB, PHOTO_MAX = 12 * MB, LIST_MAX = 60, SHOWN = 6, STUDIED = 8;
const refused = () => new Fail(422, "blocked", "That store doesn't let apps read its pages. Save the picture or take a screenshot, then add it as a photo.");
const nothing = (why = "No clothes were found on that page. Try the link to one product.") => new Fail(422, "empty", why);
const badLink = () => new Fail(400, "url", "That link can't be opened. Use the web address of a store page.");

/* Safe fetching */
export function checkUrl(raw: unknown, base?: string): URL {
  let u: URL;
  try { u = new URL(String(raw ?? "").trim(), base); } catch { throw badLink(); }
  if (u.protocol === "http:") u.protocol = "https:";
  const host = u.hostname.toLowerCase().replace(/\.+$/, "");
  if (u.protocol !== "https:" || u.port || u.username || u.password || u.href.length > 4000) throw badLink();
  if (host.startsWith("[") || !host.includes(".") || /^[\d.]+$/.test(host) || !/[a-z]/.test(host.split(".").pop()!)) throw badLink();
  if (/(^|\.)(localhost|local|localdomain|internal|intranet|lan|home|corp|private|arpa|onion)$/.test(host)) throw badLink();
  u.hash = "";
  return u;
}
export function isPublicIp(ip: string): boolean {
  const v4 = (n: number[]) => {
    const [a, b, c] = n;
    return n.length === 4 && n.every((v) => v >= 0 && v <= 255) && !(a === 0 || a === 10 || a === 127 || a >= 224 || a === 100 && b >= 64 && b <= 127 || a === 169 && b === 254 ||
      a === 172 && b >= 16 && b <= 31 || a === 192 && (b === 168 || b === 0 && (c === 0 || c === 2) || b === 88 && c === 99) || a === 198 && (b === 18 || b === 19 || b === 51 && c === 100) || a === 203 && b === 0 && c === 113);
  };
  if (/^\d{1,3}(\.\d{1,3}){3}$/.test(ip)) return v4(ip.split(".").map(Number));
  let s = ip.toLowerCase();
  const dotted = s.match(/^(.*:)(\d{1,3}(?:\.\d{1,3}){3})$/);
  if (dotted) { const n = dotted[2].split(".").map(Number); s = `${dotted[1]}${(n[0] << 8 | n[1]).toString(16)}:${(n[2] << 8 | n[3]).toString(16)}`; }
  if (!/^[0-9a-f:]+$/.test(s) || s.split("::").length > 2) return false;
  const [left, right] = s.split("::"), l = left ? left.split(":") : [], r = right ? right.split(":") : [];
  if (s.includes("::") ? l.length + r.length > 7 : l.length !== 8) return false;
  const w = [...l, ...Array(8 - l.length - r.length).fill("0"), ...r].map((v) => parseInt(v, 16));
  if (w.some((v) => !(v >= 0 && v <= 0xffff))) return false;
  const inner = [w[6] >> 8, w[6] & 255, w[7] >> 8, w[7] & 255];
  if (w.slice(0, 5).every((v) => !v) && w[5] === 0xffff) return v4(inner); // IPv4 written as IPv6
  if (w[0] === 0x64 && w[1] === 0xff9b && w.slice(2, 6).every((v) => !v)) return v4(inner); // NAT64
  return w[0] >= 0x2000 && w[0] <= 0x3fff && !(w[0] === 0x2001 && (w[1] < 0x200 || w[1] === 0xdb8)) && w[0] !== 0x2002 && !(w[0] === 0x3fff && w[1] < 0x1000);
}
async function checkHost(host: string, net: Net) {
  let ips: string[];
  try { ips = await net.resolve(host); } catch { throw new Fail(502, "site", "That store's address couldn't be checked. Try again in a minute."); }
  if (!ips.length) throw new Fail(404, "url", "That website wasn't found. Check the link.");
  if (!ips.every(isPublicIp)) throw badLink();
}
const HEADERS = {
  "user-agent": "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.5 Safari/605.1.15",
  "accept-language": "en-US,en;q=0.9",
};
// cap gets the content type and returns the size limit and whether a longer body is cut (pages) or refused (pictures).
export async function safeFetch(raw: string, net: Net, { accept, cap, ms = 12_000 }: { accept: string; cap: (type: string) => { max: number; cut: boolean }; ms?: number }) {
  let u = checkUrl(raw);
  const signal = AbortSignal.timeout(ms);
  const inTime = <T>(p: Promise<T>) => new Promise<T>((ok, no) => {
    const stop = () => no(new DOMException("Timed out", "TimeoutError"));
    if (signal.aborted) stop(); signal.addEventListener("abort", stop, { once: true });
    p.then(ok, no).finally(() => signal.removeEventListener("abort", stop));
  });
  try {
    for (let hop = 0; hop < 6; hop++) {
      await inTime(checkHost(u.hostname.replace(/\.+$/, ""), net));
      const res = await inTime(net.fetch(u.href, { redirect: "manual", headers: { ...HEADERS, accept }, signal }));
      if ([301, 302, 303, 307, 308].includes(res.status)) {
        res.body?.cancel().catch(() => {});
        const to = res.headers.get("location"); if (!to) break;
        u = checkUrl(to, u.href); continue;
      }
      const type = (res.headers.get("content-type") ?? "").toLowerCase(), { max, cut } = cap(type);
      if (!cut && +(res.headers.get("content-length") ?? 0) > max) { res.body?.cancel().catch(() => {}); throw new Fail(413, "image", "That picture is too large."); }
      const chunks: Uint8Array[] = []; let size = 0;
      const reader = res.body?.getReader();
      while (reader) {
        const { done, value } = await inTime(reader.read()); if (done) break;
        if (size + value.length > max) {
          reader.cancel().catch(() => {});
          if (!cut) throw new Fail(413, "image", "That picture is too large.");
          chunks.push(value.subarray(0, max - size)); size = max; break;
        }
        chunks.push(value); size += value.length;
      }
      const bytes = new Uint8Array(size); let at = 0;
      for (const c of chunks) { bytes.set(c, at); at += c.length; }
      return { url: u.href, status: res.status, type, bytes, challenged: res.headers.get("cf-mitigated") === "challenge" };
    }
  } catch (e) {
    if (e instanceof Fail) throw e;
    throw new Fail(502, "site", signal.aborted ? "The store's site took too long. Try again in a minute." : "The store's site didn't answer. Try again in a minute.");
  }
  throw refused(); // a redirect loop is how some stores turn apps away
}

// What an iPhone canvas can open, told by the bytes and not by what the server claims. No GIF, SVG or HTML.
export function imageType(b: Uint8Array): string {
  const s = String.fromCharCode(...b.subarray(0, 32));
  if (s.startsWith("\xff\xd8\xff")) return "image/jpeg";
  if (s.startsWith("\x89PNG\r\n\x1a\n")) return "image/png";
  if (s.startsWith("RIFF") && s.slice(8, 12) === "WEBP") return "image/webp";
  if (s.slice(4, 8) === "ftyp" && /avif|avis/.test(s.slice(8))) return "image/avif";
  return "";
}
export async function readPhoto(url: unknown, net: Net, max = PHOTO_MAX): Promise<Picture> {
  const got = await safeFetch(String(url ?? ""), net, { accept: "image/webp,image/jpeg,image/png;q=0.9,image/*;q=0.5", cap: () => ({ max, cut: false }), ms: 15_000 });
  const type = got.status === 200 ? imageType(got.bytes) : "";
  if (!type) throw new Fail(422, "image", "The store's picture couldn't be loaded.");
  return { type, bytes: got.bytes };
}

/* Text */
const NAMED: Record<string, string> = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'", nbsp: " ", ndash: "-", mdash: "-", rsquo: "’", lsquo: "‘", reg: "®", trade: "™", eacute: "é", egrave: "è", uuml: "ü", ouml: "ö", auml: "ä", ccedil: "ç", ntilde: "ñ" };
const decode = (s: string) => s.replace(/&(?:#(\d{1,7})|#x([0-9a-f]{1,6})|([a-z]{2,8}));/gi, (all, d, x, n) => {
  if (n) return NAMED[n.toLowerCase()] ?? all;
  const c = d ? +d : parseInt(x, 16); return c > 0 && c < 0x110000 ? String.fromCodePoint(c) : "";
});
const plain = (v: unknown, max = 120) => typeof v === "string" || typeof v === "number" ? decode(String(v).slice(0, max * 20).replace(/<[^<>]*>/g, " ")).replace(/\s+/g, " ").trim().slice(0, max) : "";
const PRICE = /(?:[$€£¥₩]|\b(?:USD|EUR|GBP|KRW|CAD|AUD)\b)\s?\d|\d\s?(?:€|£|kr\b|zł)/;
const BUY = /\b(add to (?:cart|bag|basket)|select (?:a )?size|buy now|find in store)\b/i;
const JUNK = /^(?:quick |add to|new\b.{0,8}$|sale\b|view\b|shop\b|sold out|save\b|select|wish|favou?rite|see |more\b|next|previous|close|load|best ?seller|\d+% |limited|online only|product image|image\b)/i;

/* Pictures */
const NOT_PRODUCT = /(?:^|[/_.-])(?:logos?|icons?|sprites?|swatch(?:es)?|placeholder|spacer|pixel|badge|loading|loader|blank|transparent|payment|flags?)(?:[/_.-]|$)/i;
export function imageUrl(raw: unknown, base: string): string | null {
  if (typeof raw !== "string" || !raw.trim() || raw.length > 4000) return null;
  const s = decode(raw.trim()).replace(/\{width\}|%7Bwidth%7D/gi, "1200");
  if (/^(?:data|blob|javascript):/i.test(s) || /[{}<>"\\]|\s/.test(s)) return null;
  let u: URL; try { u = checkUrl(s, base); } catch { return null; }
  if (u.pathname.length < 3 || /\.(?:svg|gif|ico|mp4|webm|mov|m3u8|js|css|html?|json|pdf)$/i.test(u.pathname) || NOT_PRODUCT.test(u.pathname)) return null;
  if (u.hostname === "cdn.shopify.com" || u.pathname.startsWith("/cdn/shop/")) { // Shopify's documented size option
    u.pathname = u.pathname.replace(/_(?:\d+x\d*|x\d+|pico|icon|thumb|small|compact|medium|large|grande)(?:_crop_\w+)?(?:@\dx)?(?=\.\w+$)/, "");
    u.searchParams.delete("height"); u.searchParams.delete("crop"); u.searchParams.set("width", "1200");
  }
  return u.href;
}
// The smallest picture that is still sharp: about 1000 to 1600 px, else the largest.
export function fromSrcset(set: string): string {
  const all = [...decode(set.slice(0, 20_000)).matchAll(/([^\s,]\S*[^\s,]|[^\s,])(?:\s+([\d.]+)([wx]))?\s*(?:,|$)/g)].map((m) => ({ src: m[1], w: m[3] === "x" ? +m[2] * 500 : +m[2] || 1 })).sort((a, b) => a.w - b.w);
  return (all.find((c) => c.w >= 1000 && c.w <= 1600) ?? all.filter((c) => c.w < 1000).pop() ?? all[0])?.src ?? "";
}
const LAZY = ["data-srcset", "data-lazy-srcset", "srcset", "data-src", "data-lazy-src", "data-lazy", "data-original", "data-zoom-image", "data-image", "src"];
function imageOf(a: Record<string, string>, base: string): string | null {
  for (const k of LAZY) { const u = a[k] && imageUrl(k.endsWith("srcset") ? fromSrcset(a[k]) : a[k], base); if (u) return u; }
  return null;
}
const shot = (url: string) => { const u = new URL(url); return u.hostname + u.pathname + (/\.\w{3,4}$/.test(u.pathname) ? "" : u.search); };
const distinct = (urls: (string | null)[]) => { const seen = new Set<string>(); return urls.filter((u): u is string => !!u && !seen.has(shot(u)) && !!seen.add(shot(u))); };

/* Links */
const TRACKING = /^(?:utm_\w+|gclid|gbraid|wbraid|fbclid|msclkid|srsltid|mc_cid|mc_eid|cmpid|ref_?|_pos|_sid|_ss|_psq|_fid)$/i;
function pageUrl(raw: unknown, base: string): string {
  if (typeof raw !== "string" || !raw.trim()) return "";
  try { const u = checkUrl(decode(raw), base); for (const k of [...u.searchParams.keys()]) if (TRACKING.test(k)) u.searchParams.delete(k); return u.href; } catch { return ""; }
}
const pathOf = (url: string) => { const u = new URL(url); return u.hostname.replace(/^www\./, "") + u.pathname.replace(/\/$/, "").replace(/^\/collections\/[^/]+(?=\/products\/)/, ""); };
const site = (url: string) => { const p = new URL(url).hostname.split("."); return p.slice(p.length > 2 && p.at(-1)!.length === 2 && p.at(-2)!.length <= 3 ? -3 : -2).join("."); };
const PRODUCT_PATH = /\/(?:products?|p|dp|pd|prd|pdp|items?|itm|prod)\/[^/]+|[/_.-][a-z]{0,4}\d{4,}[\w-]*(?:\.html?)?$|\.html?$/i;
const LIST_PATH = /\/(?:collections?|category|categories|c|search|browse|new-arrivals|sale)(?:\/[^/]*)?$/i;
const isProductPath = (url: string) => { const p = new URL(url).pathname.replace(/\/$/, ""); return PRODUCT_PATH.test(p) && !LIST_PATH.test(p); };

/* What counts as clothes. Also a stand-in for the model's category when it can't answer. */
const GARMENTS: [RegExp, string, string][] = [
  [/\bshirt ?jackets?\b|\bovershirts?\b|\bshackets?\b/, "layer", "jacket"], [/\bpolos?\b/, "top", "polo"], [/\bhood(?:ie|ies|ed sweatshirts?)\b|\bsweatshirts?\b/, "top", "hoodie"],
  [/\bt-?shirts?\b|\btees?\b|\btank(?: top)?s?\b/, "top", "tee"], [/\bsweat ?pants\b|\bjoggers?\b/, "bottom", "trousers"], [/\bblazers?\b|\bsport ?coats?\b|\bsuit jackets?\b/, "layer", "blazer"],
  [/\b(?:over|top|trench|pea|rain)?-?coats?\b|\bparkas?\b/, "layer", "coat"], [/\bjackets?\b|\bbombers?\b|\bvests?\b|\bgilets?\b|\banoraks?\b/, "layer", "jacket"],
  [/\bsweaters?\b|\bcardigans?\b|\bpullovers?\b|\bjumpers?\b|\bknits?\b|\bcrewnecks?\b|\bturtlenecks?\b/, "top", "knit"], [/\bjeans?\b/, "bottom", "jeans"], [/\bshorts\b/, "bottom", "shorts"],
  [/\bpants?\b|\btrousers?\b|\bchinos?\b|\bslacks\b|\bkhakis\b|\bleggings\b/, "bottom", "trousers"], [/\bloafers?\b|\boxfords?(?! (?:shirt|cloth))\b|\bderb(?:y|ies)\b|\bmoccasins?\b/, "shoes", "loafers"],
  [/\bboots?\b|\bchelseas?\b/, "shoes", "boots"], [/\bsneakers?\b|\btrainers\b|\bshoes?\b|\bsandals?\b|\bmules\b|\bclogs?\b/, "shoes", "sneakers"],
  [/\b(?:under)?shirts?\b|\bblouses?\b|\bbutton-?(?:down|up)s?\b|\btops?\b|\bhenleys?\b/, "top", "shirt"], [/\bdress(?:es)?\b|\bskirts?\b|\bjumpsuits?\b|\bsuits?\b|\bfleeces?\b/, "", ""],
];
const OTHER = /\b(?:gift cards?|e-?gift|belts?|socks?|hats?|caps?|beanies?|bags?|totes?|backpacks?|duffles?|wallets?|card ?holders?|scarves|scarf|gloves?|ties|necktie|bow tie|sunglasses|watch(?:es)?|perfumes?|fragrances?|cologne|candles?|mugs?|blankets?|pillows?|towels?|keychains?|jewelry|necklaces?|bracelets?|rings?|earrings?|umbrellas?|laces|insoles?|shoe care|polish|underwear|boxers?|briefs?|bras?|phone cases?|toys?)\b/i;
const garment = (name: string) => GARMENTS.find(([re]) => re.test(name.toLowerCase()));
const isClothes = (p: Found) => { const s = `${p.name} ${p.about.type ?? ""}`; return !!garment(s) || !OTHER.test(s); };

/* HTML, read once from start to end */
type Tag = { name: string; close: boolean; at: number; end: number; attrs: string; body?: string };
export function* tagsIn(html: string): Generator<Tag> {
  let i = 0, quotes = true;
  while ((i = html.indexOf("<", i)) >= 0) {
    if (html.startsWith("<!--", i)) { const e = html.indexOf("-->", i + 4); if (e < 0) return; i = e + 3; continue; }
    const m = /^<(\/?)([a-z][a-z0-9:-]{0,30})/i.exec(html.slice(i, i + 34));
    if (!m) { i++; continue; }
    const from = i + m[0].length; let e = -1;
    if (quotes) for (let j = from; j < html.length; j++) {
      const c = html[j];
      if (c === ">") { e = j; break; }
      if ((c === '"' || c === "'") && html[j - 1] === "=") { j = html.indexOf(c, j + 1); if (j < 0) break; }
    }
    if (e < 0) { quotes = false; e = html.indexOf(">", from); if (e < 0) return; } // broken quoting: ignore quotes from here on, so this stays one pass
    const name = m[2].toLowerCase(), tag: Tag = { name, close: !!m[1], at: i, end: e + 1, attrs: html.slice(from, Math.min(e, from + 200_000)) };
    if (!tag.close && (name === "script" || name === "style" || name === "textarea" || name === "title")) {
      const re = new RegExp(`</${name}`, "gi"); re.lastIndex = tag.end;
      const stop = re.exec(html)?.index ?? html.length;
      tag.body = html.slice(tag.end, stop); tag.end = stop;
    }
    yield tag; i = tag.end;
  }
}
const attrsOf = (s: string) => {
  const out: Record<string, string> = {};
  for (const m of s.matchAll(/([^\s"'<>/=]+)(?:\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'>]+)))?/g)) { const k = m[1].toLowerCase(); if (!Object.hasOwn(out, k)) out[k] = m[2] ?? m[3] ?? m[4] ?? ""; }
  return out;
};
function parseJson(s: string): any {
  const t = s.trim().replace(/^<!--|-->$/g, "").replace(/^\/\*.*?\*\/|^\/\/\s*<!\[CDATA\[|\/\/\s*\]\]>$|;$/g, "").trim();
  // deno-lint-ignore no-control-regex
  for (const f of [(v: string) => v, (v: string) => v.replace(/[\u0000-\u001f]+/g, " "), decode]) try { return JSON.parse(f(t)); } catch { /* next */ }
  return null;
}
// The object that starts at the first { after an assignment such as window.__STATE__ = {...}
function assigned(s: string): any {
  const m = /(?:window|self|globalThis)(?:\.|\[["'])__?[A-Z][A-Za-z_]*(?:["']\])?\s*=\s*(?=\{)/.exec(s); if (!m) return null;
  const from = m.index + m[0].length; let depth = 0, str = false;
  for (let i = from; i < s.length; i++) {
    const c = s[i];
    if (str) { if (c === "\\") i++; else if (c === '"') str = false; } else if (c === '"') str = true; else if (c === "{") depth++; else if (c === "}" && !--depth) return parseJson(s.slice(from, i + 1));
  }
  return null;
}
// Nuxt 3 stores its state as one flat array whose objects point at positions in it.
function unflatten(a: any): any {
  if (!Array.isArray(a) || !a.length) return null;
  const done = new Map<number, any>();
  const at = (i: any, deep: number): any => {
    if (typeof i !== "number" || i < 0 || i >= a.length || deep > 60) return null;
    if (done.has(i)) return done.get(i);
    const v = a[i];
    if (Array.isArray(v)) {
      if (typeof v[0] === "string") return /^(?:Shallow)?(?:Reactive|Ref)$/.test(v[0]) ? at(v[1], deep + 1) : null;
      const out: any[] = []; done.set(i, out); for (const x of v) out.push(at(x, deep + 1)); return out;
    }
    if (v && typeof v === "object") { const out: any = {}; done.set(i, out); for (const k of Object.keys(v)) if (k !== "__proto__") out[k] = at(v[k], deep + 1); return out; }
    return v;
  };
  return at(0, 0);
}

type Card = Found & { price: boolean; pieces: string[]; alts: string[]; named: string };
function digest(html: string, url: string) {
  const meta: Record<string, string[]> = {}, ld: any[] = [], states: any[] = [], pictures: string[] = [], links: string[] = [], lines: string[] = [];
  const cards = new Map<string, Card>(), home = site(url), self = pathOf(url);
  let base = url, title = "", heading = "", canonical = "", skip = 0, link: Card | null = null, last: Card | null = null, loose: string[] = [], hint = "", at = 0, size = 0, picture: string | null = null, buy = false;
  const say = (s: string) => { if (size < 24_000) { lines.push(s); size += s.length + 1; } };
  const saw = (src: string, alt: string) => {
    pictures.push(src); say(`[picture ${pictures.length - 1}] ${alt}`);
    if (skip) return;
    const to = link ?? (last && !last.images.length ? last : null);
    if (to) { to.images.push(src); if (alt) to.alts.push(alt); } else loose.push(src);
  };
  for (const t of tagsIn(html)) {
    const words = plain(html.slice(at, Math.min(t.at, at + 4000)), 400); at = t.end;
    if (words) {
      if (BUY.test(words)) buy = true;
      if (hint === "h1") heading ||= words;
      if (!skip || hint === "h1") say(words);
      const card = link ?? last;
      if (card && !skip) {
        if (PRICE.test(words)) card.price = true;
        else if (hint === "brand") card.brand ||= words.slice(0, 60);
        else if (hint === "name" && !JUNK.test(words)) card.named ||= words.slice(0, 120);
        else if (link && words.length > 2 && words.length <= 120 && !JUNK.test(words)) card.pieces.push(words);
      }
      hint = "";
    }
    if (t.close) {
      if (/^(?:nav|header|footer)$/.test(t.name)) skip = Math.max(0, skip - 1);
      if (t.name === "a") link = null; else if (t.name === "picture") picture = null; else if (/^h[1-6]$/.test(t.name)) hint = "";
      continue;
    }
    if (t.name === "script") {
      const a = attrsOf(t.attrs), type = (a.type ?? "").toLowerCase(), body = t.body ?? "";
      if (type.includes("ld+json")) { const j = parseJson(body); if (j) ld.push(j); }
      else if (a.id === "__NUXT_DATA__") { const j = unflatten(parseJson(body)); if (j) states.push(j); }
      else if (/^application\/(?:.*\+)?json/.test(type)) { const j = body.length > 40 && parseJson(body); if (j) states.push(j); }
      else if (/__[A-Z][A-Za-z_]*(?:["']\])?\s*=\s*\{/.test(body.slice(0, 5000))) { const j = assigned(body); if (j) states.push(j); }
      continue;
    }
    if (t.name === "title") { title ||= plain(t.body, 200); continue; }
    if (t.name === "main") { skip = 0; continue; }
    if (/^(?:nav|header|footer)$/.test(t.name)) { skip++; last = null; continue; }
    if (/^(?:br|b|i|em|strong|path|svg|g|input|option|style)$/.test(t.name)) continue;
    const a = attrsOf(t.attrs);
    if (t.name === "meta") { const k = (a.property ?? a.name ?? a.itemprop ?? "").toLowerCase(), v = plain(a.content, 600); if (k && v) (meta[k] ??= []).push(v); continue; }
    if (t.name === "base" && a.href) { try { base = checkUrl(a.href, url).href; } catch { /* keep */ } continue; }
    if (t.name === "link") { if (/\bcanonical\b/i.test(a.rel ?? "")) canonical = pageUrl(a.href, base); continue; }
    if (t.name === "li" || t.name === "article") { loose = []; last = null; }
    if (t.name === "h1") hint = "h1"; else if (/^h[2-6]$/.test(t.name) || /(?:^|[\s_-])(?:name|title)(?:$|[\s_-])/i.test(a.class ?? "")) hint = "name";
    else if (/brand|vendor|designer/i.test(a.class ?? "")) hint = "brand";
    if (t.name === "a") {
      const href = pageUrl(a.href, base), key = href && pathOf(href); link = null;
      if (href && !skip && site(href) === home && key !== self && new URL(href).pathname.length > 1) {
        link = cards.get(key) ?? { name: "", brand: "", url: href, images: [], about: {}, price: false, pieces: [], alts: [], named: "" };
        cards.set(key, link); last = link;
        if (!link.images.length && loose.length) link.images.push(...loose);
        loose = [];
        links.push(href); say(`[link ${links.length - 1}]`);
        const label = plain(a["aria-label"] ?? a.title, 120); if (label && !JUNK.test(label)) link.alts.push(label);
      }
    }
    if (t.name === "picture") picture = "";
    if (t.name === "source" && picture === "") picture = imageOf(a, base);
    if (t.name === "img" || t.name === "amp-img") {
      const own = imageOf(a, base), src = own && !(picture && /\.avif/i.test(own)) ? own : picture || own;
      if (src) saw(src, plain(a.alt, 120)); picture = null;
    }
  }
  return { meta, ld, states, pictures, links, page: lines.join("\n"), cards: [...cards.values()], base, title, heading, canonical, buy };
}

/* JSON-LD */
const listOf = (v: any): any[] => v == null ? [] : Array.isArray(v) ? v : [v];
const typeOf = (o: any) => listOf(o?.["@type"]).map((t) => String(t).replace(/^.*[/#:]/, ""));
const ldImages = (v: any, base: string) => listOf(v).slice(0, 30).map((i) => imageUrl(typeof i === "string" ? i : i?.contentUrl ?? i?.url ?? i?.["@id"], base));
const ldName = (v: any): string => plain(typeof v === "object" ? listOf(v)[0]?.name ?? listOf(v)[0] : v, 60);
function fromLd(o: any, base: string, url: string): Found {
  const about: Record<string, string> = { color: ldName(o.color), description: plain(o.description, 900), sku: plain(o.mpn ?? o.sku ?? o.productGroupID, 60), type: ldName(o.category) };
  let images = ldImages(o.image, base);
  const variants = listOf(o.hasVariant ?? o.model).filter((v) => v && typeof v === "object").slice(0, 200);
  if (variants.length) {
    const u = new URL(url), here = u.pathname + u.search;
    const asked = (v: any) => {
      const own = pageUrl(v.url ?? listOf(v.offers)[0]?.url, base); if (own && own === pageUrl(url, url) && own !== pageUrl(o.url, base)) return 3;
      const sku = plain(v.sku ?? v.mpn, 60); if (sku.length > 3 && here.includes(sku)) return 2;
      const color = ldName(v.color).toLowerCase(); return color && [...u.searchParams.values()].some((q) => q.toLowerCase().replace(/[^a-z0-9]+/g, " ") === color.replace(/[^a-z0-9]+/g, " ")) ? 1 : 0;
    };
    const best = variants.map((v) => ({ v, s: asked(v) })).sort((a, b) => b.s - a.s)[0], ownImages = ldImages(best.v.image, base);
    about.color ||= ldName(best.v.color); about.sku ||= plain(best.v.mpn ?? best.v.sku, 60);
    const others = variants.filter((v) => ldName(v.color) === ldName(best.v.color)).flatMap((v) => ldImages(v.image, base));
    images = best.s || !images.some(Boolean) ? [...ownImages, ...others, ...(best.s ? [] : images)] : [...images, ...ownImages];
  }
  return { name: plain(o.name), brand: ldName(o.brand ?? o.manufacturer), url: pageUrl(o.url ?? listOf(o.offers)[0]?.url ?? o["@id"], base), images: distinct(images), about };
}
function readLd(roots: any[], base: string, url: string) {
  const products: Found[] = [], items: Found[] = []; let budget = 20_000;
  const walk = (o: any, deep: number) => {
    if (!o || typeof o !== "object" || deep > 12 || budget-- < 0) return;
    if (Array.isArray(o)) return o.forEach((x) => walk(x, deep + 1));
    const types = typeOf(o);
    if (types.includes("Product") || types.includes("ProductGroup")) { products.push(fromLd(o, base, url)); return; }
    if (types.includes("BreadcrumbList")) return;
    if (types.includes("ItemList") || types.includes("OfferCatalog")) {
      const rows = listOf(o.itemListElement).slice(0, 400);
      rows.sort((a, b) => (+a?.position || 0) - (+b?.position || 0));
      for (const r of rows) {
        const p = r?.item && typeof r.item === "object" ? r.item : r?.itemOffered ?? r; if (!p || typeof p !== "object") { if (typeof p === "string") items.push({ name: "", brand: "", url: pageUrl(p, base), images: [], about: {} }); continue; }
        const f = fromLd(p, base, url); f.url ||= pageUrl(typeof r.item === "string" ? r.item : r.url, base); f.name ||= plain(r.name); items.push(f);
      }
      return;
    }
    for (const k of ["@graph", "mainEntity", "mainEntityOfPage", "itemListElement", "about"]) walk(o[k], deep + 1);
  };
  roots.forEach((r) => walk(r, 0));
  return { products, items };
}

/* State that a store's own scripts left in the page */
const PICTURE_KEY = /image|img|media|photo|picture|thumb|gallery|asset/i, PRICE_KEY = /price|sku|product_?id|style_?(?:id|number|code)|variants|colou?rs|availab|currency/i;
function statePictures(v: any, base: string, out: (string | null)[] = [], deep = 0): (string | null)[] {
  if (out.length > 30 || deep > 5 || v == null) return out;
  if (typeof v === "string") { if (/^(?:https?:)?\/\/|^\//.test(v) || /\.(?:jpe?g|png|webp|avif)(?:\?|$)/i.test(v)) out.push(imageUrl(v, base)); }
  else if (Array.isArray(v)) v.slice(0, 30).forEach((x) => statePictures(x, base, out, deep + 1));
  else if (typeof v === "object") for (const k of Object.keys(v)) if (/^(?:src|url|href|uri|large|zoom|main|front|primary|default|desktop|full|original|edges|node|nodes|\d+)$/i.test(k) || PICTURE_KEY.test(k)) statePictures(v[k], base, out, deep + 1);
  return out;
}
const first = (o: any, keys: string[]) => { for (const k of keys) if (typeof o[k] === "string" && o[k].trim() || typeof o[k] === "number") return String(o[k]); return ""; };
function readState(roots: any[], base: string, url: string) {
  let list: Found[] = [], one: Found | null = null, budget = 150_000; const here = decodeURIComponentSafe(new URL(url).pathname + new URL(url).search).toLowerCase();
  const product = (o: any): Found | null => {
    const name = plain(first(o, ["name", "title", "productName", "displayName", "productTitle"])), keys = Object.keys(o);
    if (name.length < 3 || keys.length > 400 || !keys.some((k) => PRICE_KEY.test(k)) || !keys.some((k) => PICTURE_KEY.test(k))) return null;
    const images = distinct(keys.filter((k) => PICTURE_KEY.test(k)).flatMap((k) => statePictures(o[k], base))); if (!images.length) return null;
    const link = first(o, ["url", "productUrl", "pdpUrl", "href", "link", "canonicalUrl", "seoUrl", "path"]);
    const brand = plain(typeof o.brand === "object" ? o.brand?.name : o.brand ?? o.brandName ?? o.vendor ?? "", 60);
    return { name, brand, url: /^(?:https?:)?\/|^[\w-]+\//.test(link) ? pageUrl(link, base) : "", images, about: { color: plain(typeof o.color === "object" ? o.color?.name : o.color ?? o.colorName ?? "", 60), description: plain(o.description, 900), sku: plain(first(o, ["styleNumber", "styleCode", "mpn", "sku", "productId", "id"]), 60), type: plain(first(o, ["productType", "product_type", "category"]), 60), slug: first(o, ["slug", "handle"]) } };
  };
  const walk = (o: any, deep: number, key: string) => {
    if (!o || typeof o !== "object" || deep > 40 || budget-- < 0) return;
    if (Array.isArray(o)) {
      if (o.length > 1 && !/recommend|related|similar|recent|upsell|crosssell/i.test(key)) {
        const got = o.slice(0, 400).map((x) => x && typeof x === "object" ? product(x) ?? (x.node && typeof x.node === "object" ? product(x.node) : null) : null).filter((p): p is Found => !!p);
        if (got.length > list.length && new Set(got.map((p) => p.name)).size > 1) list = got;
      }
      for (const x of o) walk(x, deep + 1, key); return;
    }
    if (Object.keys(o).some((k) => PICTURE_KEY.test(k))) {
      const p = product(o);
      if (p) { const ids = [p.about.slug, p.about.sku].filter((s) => s && s.length > 3); if ((p.url && pathOf(p.url) === pathOf(url) || ids.some((s) => here.includes(s.toLowerCase()))) && p.images.length > (one?.images.length ?? 0)) one = p; }
    }
    for (const k of Object.keys(o)) walk(o[k], deep + 1, k);
  };
  roots.forEach((r) => walk(r, 0, ""));
  return { list, one: one as Found | null };
}
const decodeURIComponentSafe = (s: string) => { try { return decodeURIComponent(s); } catch { return s; } };

/* One page to products */
const merge = (rows: Found[], cards: Card[], here: string) => {
  const byPath = new Map(cards.map((c) => [pathOf(c.url), c])), out = new Map<string, Found>(), pics = new Set<string>();
  for (const r of rows) {
    const slug = r.about.slug, c = r.url ? byPath.get(pathOf(r.url)) : slug ? cards.find((x) => x.url.split(/[/?.]/).includes(slug)) : undefined;
    const p = { ...r, name: r.name || c?.name || "", brand: r.brand || c?.brand || "", url: r.url || c?.url || "", images: r.images.length ? r.images : c?.images ?? [] };
    if (!p.name || !p.images.length || !isClothes(p)) continue;
    const key = p.url && pathOf(p.url) !== here ? pathOf(p.url) : `${p.name}|${shot(p.images[0])}`;
    if (!out.has(key) && !pics.has(`${p.name}|${shot(p.images[0])}`)) { out.set(key, p); pics.add(`${p.name}|${shot(p.images[0])}`); }
  }
  return [...out.values()].slice(0, LIST_MAX);
};
export function readHtml(html: string, url: string): { found: Page | null; page: string; pictures: string[]; links: string[]; shopify: boolean; walled: boolean } {
  const d = digest(html, url), here = pathOf(url), og = (k: string) => d.meta[k]?.[0] ?? "";
  for (const c of d.cards) { c.name = c.named || [...c.pieces].sort((a, b) => b.length - a.length)[0] || c.alts[0] || ""; c.images = distinct(c.images); }
  const ld = readLd(d.ld, d.base, url), state = readState(d.states, d.base, url), productPage = isProductPath(url);
  const ogImages = distinct([...(d.meta["og:image:secure_url"] ?? []), ...(d.meta["og:image"] ?? []), ...(d.meta["og:image:url"] ?? []), ...(d.meta["twitter:image"] ?? [])].map((i) => imageUrl(i, d.base)));
  const priced = !!(og("product:price:amount") || og("og:price:amount") || og("price")), ogProduct = /^(?:og:)?product(?:\.item)?$/i.test(og("og:type")) || priced;
  const lists = [ld.items, ld.products, state.list, d.cards.filter((c) => c.images.length && c.name && (c.price || isProductPath(c.url)))].map((r, i) => { const m = merge(r, d.cards, here); return m.length >= (i === 3 ? 3 : 2) ? m : []; });
  const list = lists.reduce((a, b) => b.length > a.length ? b : a);
  const site_ = og("og:site_name"), named = (s: string) => { const t = s.split(/\s+[|–—]\s+/)[0]; return (site_ && t.endsWith(` - ${site_}`) ? t.slice(0, -site_.length - 3) : t).trim(); };

  const names = new Set(ld.products.map((p) => p.name.toLowerCase()));
  let one: Found | null = ld.products.find((p) => p.url && pathOf(p.url) === here && (names.size === 1 || productPage)) ?? (names.size === 1 ? ld.products[0] : null);
  if (one && ld.products.length > 1 && names.size === 1) one = { ...one, images: distinct([...one.images, ...ld.products.flatMap((p) => p.images)]) };
  if (one && !one.images.length && !ogImages.length && !state.one) one = null;
  one ??= productPage || list.length < 3 ? state.one : null;
  const fromTags = () => ({ name: named(og("og:title")) || d.heading || named(d.title), brand: og("product:brand") || og("og:brand"), url: "", images: ogImages, about: { description: og("og:description") || og("description"), color: og("product:color") } }) as Found;
  if (!one && ogImages.length && (ogProduct ? list.length < 3 || productPage : d.buy && (productPage || list.length < 3))) one = fromTags();
  const base = { page: d.page, pictures: d.pictures, links: d.links, shopify: /cdn\.shopify\.com|Shopify\.theme|\/cdn\/shop\//.test(html), walled: isWall(html, d.title, d.page) };
  if (one) {
    let images = distinct([...one.images, ...(state.one?.images ?? []), ...ogImages]);
    // The rest of the gallery: pictures named like the ones already known, which leaves out recommendations.
    const stem = (u: string) => (new URL(u).pathname.split("/").pop() ?? "").replace(/\.\w+$/, "").split(/[_.]|-(?=\d{1,2}$|[a-z]+$)/)[0].toLowerCase();
    const known = new Set(images.map(stem).filter((s) => s.length > 5)), sku = one.about.sku?.toLowerCase();
    images = distinct([...images, ...d.pictures.filter((p) => known.has(stem(p)) || sku && sku.length > 4 && p.toLowerCase().includes(sku))]);
    const tags = fromTags();
    const p: Found = { name: one.name || tags.name, brand: one.brand || tags.brand, url: pageUrl(url, url), images: images.slice(0, 20), about: { ...tags.about, ...Object.fromEntries(Object.entries(one.about).filter(([, v]) => v)), heading: d.heading, title: d.title } };
    if (p.name && p.images.length) return { found: { kind: "product", products: [p] }, ...base };
  }
  return { found: list.length ? { kind: "list", products: list } : null, ...base };
}
const isWall = (html: string, title: string, text: string) => /just a moment|access denied|attention required|pardon our interruption|are you a robot|robot or human|verify you are human|security check|request blocked/i.test(title) ||
  text.length < 1500 && /captcha-delivery\.com|px-captcha|_Incapsula_Resource|cf-challenge|challenge-platform|\/_sec\/cp_challenge|awswaf|g-recaptcha|hcaptcha|unusual traffic/i.test(html);

/* Shopify answers in JSON next to its pages */
export function readShopify(json: any, url: string): Page | null {
  const one = json?.product, rows = Array.isArray(json?.products) ? json.products : one ? [one] : [], u = new URL(url), out: Found[] = [];
  for (const p of rows.slice(0, 250)) {
    if (!p || typeof p !== "object") continue;
    const images = listOf(p.images).map((i) => ({ src: imageUrl(typeof i === "string" ? i : i?.src, url), i })).filter((x) => x.src);
    const want = one && listOf(p.variants).find((v) => String(v?.id) === u.searchParams.get("variant"));
    if (want) images.sort((a, b) => +mine(b.i) - +mine(a.i));
    function mine(i: any) { return i?.id != null && i.id === want.image_id || listOf(i?.variant_ids).includes(want.id); }
    const option = listOf(p.options).findIndex((o) => /colou?r/i.test(o?.name ?? "")), v = want || listOf(p.variants)[0];
    const f: Found = { name: plain(p.title), brand: plain(p.vendor, 60), url: one ? pageUrl(url, url) : pageUrl(`/products/${encodeURIComponent(String(p.handle ?? ""))}`, url), images: distinct(images.map((x) => x.src)).slice(0, 20), about: { type: plain(p.product_type, 60), description: plain(p.body_html, 900), color: option >= 0 ? plain(v?.[`option${option + 1}`], 60) : "", sku: plain(v?.sku, 60) } };
    if (f.name && f.images.length && (one || isClothes(f))) out.push(f);
  }
  return out.length ? { kind: one ? "product" : "list", products: out.slice(0, LIST_MAX) } : null;
}
function shopifyJson(url: string): string | null {
  const u = new URL(url), product = u.pathname.match(/\/products\/([^/]+?)\/?$/), list = u.pathname.match(/\/collections\/([^/]+)\/?$/), lang = u.pathname.match(/^\/[a-z]{2}(?:-[a-z]{2})?(?=\/)/i)?.[0] ?? "";
  if (product) return `${u.origin}${lang}/products/${product[1].replace(/\.json$/, "")}.json`;
  if (list && ![...u.searchParams.keys()].some((k) => /^(?:filter|sort_by|q)/.test(k))) return `${u.origin}${lang}/collections/${list[1]}/products.json?limit=${LIST_MAX}${/^\d+$/.test(u.searchParams.get("page") ?? "") ? `&page=${u.searchParams.get("page")}` : ""}`;
  return null;
}

const textOf = (bytes: Uint8Array, type: string) => {
  const name = /charset=["']?([\w-]+)/i.exec(type)?.[1] ?? /<meta[^>]{0,100}charset=["']?([\w-]+)/i.exec(String.fromCharCode(...bytes.subarray(0, 2048)))?.[1] ?? "utf-8";
  try { return new TextDecoder(name).decode(bytes); } catch { return new TextDecoder().decode(bytes); }
};
const grab = (url: string, net: Net, ms?: number) => safeFetch(url, net, { accept: "text/html,application/xhtml+xml,image/webp,image/jpeg,image/png;q=0.9,*/*;q=0.5", cap: (t) => t.startsWith("image/") ? { max: PHOTO_MAX, cut: false } : { max: PAGE_MAX, cut: true }, ms });
// Reads a store page without any model. Throws blocked when the store says no.
async function openPage(got: Awaited<ReturnType<typeof grab>>, net: Net, ms?: number) {
  const type = imageType(got.bytes);
  if (got.status === 200 && type) return { url: got.url, picture: { type, bytes: got.bytes }, html: "", read: null };
  if ([401, 403, 429, 451, 999].includes(got.status) || got.challenged) throw refused();
  const html = /html|xml|json|text|^$/.test(got.type) ? textOf(got.bytes, got.type) : "";
  if (got.status === 404 || got.status === 410) throw nothing("That page isn't there any more. Check the link.");
  if (got.status >= 400) throw isWall(html, "", html) ? refused() : new Fail(502, "site", "The store's site had a problem. Try again in a minute.");
  if (!html) throw nothing();
  const read = readHtml(html, got.url), next = read.shopify ? shopifyJson(got.url) : null;
  if (next) try {
    const res = await safeFetch(next, net, { accept: "application/json", cap: () => ({ max: PAGE_MAX, cut: true }), ms });
    const better = res.status === 200 && new URL(res.url).hostname === new URL(got.url).hostname ? readShopify(parseJson(textOf(res.bytes, res.type)), got.url) : null;
    if (better && (better.kind === "product" || better.products.length >= (read.found?.products.length ?? 0))) read.found = better;
  } catch { /* the page itself is enough */ }
  if (!read.found && read.walled) throw refused();
  return { url: got.url, picture: null, html, read };
}

const DETAILS = ["name", "brand", "category", "kind", "color", "pattern", "warmth", "formality"];
const details = (raw: any) => Object.fromEntries(DETAILS.filter((k) => ["string", "number"].includes(typeof raw?.[k])).map((k) => [k, raw[k]]));
const guess = (p: Found) => { const g = garment(`${p.name} ${p.about.type ?? ""}`); return { name: p.name.slice(0, 60), brand: p.brand, ...(g?.[1] && { category: g[1], kind: g[2] }) }; };
const load = async (urls: string[], net: Net) => (await Promise.all(urls.slice(0, STUDIED).map((url) => readPhoto(url, net, 5 * MB).then((p) => ({ url, ...p }), () => null)))).filter((p) => !!p && p.bytes.length > 1500) as (Picture & { url: string })[];

// One model call: the details, which picture shows the garment alone, and whether it is what was asked for.
async function study(p: Found, query: string, net: Net, ai: Ai, loaded?: (Picture & { url: string })[]) {
  const all = loaded ?? await load(p.images, net), shown = all.filter((i) => i.type !== "image/avif"); // Gemini can't open AVIF
  const raw = await ai.study({ query, facts: JSON.stringify({ name: p.name, brand: p.brand, color: p.about.color, type: p.about.type, style: p.about.sku, heading: p.about.heading, description: p.about.description }), pictures: shown }).catch((e) => { console.error("study", e?.code ?? e?.name); return null; });
  const order = [...new Set(listOf(raw?.order).filter((n) => Number.isInteger(n) && n >= 0 && n < shown.length))].map((n) => shown[n].url);
  const rest = all.map((i) => i.url).filter((u) => !order.includes(u));
  return { raw, images: (raw && query ? order : order.length ? order : rest).slice(0, SHOWN), all: all.map((i) => i.url).slice(0, SHOWN) };
}

/* Actions */
const send = (p: Found, extra: Record<string, unknown>) => ({ name: p.name, brand: p.brand, url: p.url, images: p.images, ...extra });
export async function readPage(raw: unknown, net: Net, ai: Ai) {
  const url = checkUrl(raw).href;
  let opened;
  try { opened = await openPage(await grab(url, net), net); }
  catch (e) {
    if (!(e instanceof Fail) || e.code !== "blocked") throw e;
    const told = await ai.visit(url).catch(() => null), name = plain(told?.name, 60);
    if (!name) throw e;
    return { kind: "product", products: [send({ name, brand: plain(told.brand, 60), url: pageUrl(url, url), images: [], about: {} }, { details: details(told) })] };
  }
  if (opened.picture) {
    const p: Found = { name: "", brand: "", url, images: [url], about: {} }, { raw: told } = await study(p, "", net, ai, [{ url, ...opened.picture }]);
    return { kind: "product", products: [send({ ...p, name: plain(told?.name, 60), brand: plain(told?.brand, 60) }, { details: details(told) })] };
  }
  const read = opened.read!;
  let found = read.found;
  if (!found && read.pictures.length && read.page.length > 80) found = picked(await ai.scan(read.page), read, opened.url);
  if (!found) throw nothing();
  if (found.kind === "list") return { kind: "list", products: found.products.map((p) => send({ ...p, images: p.images.slice(0, SHOWN) }, { details: null, guess: guess(p) })) };
  const p = found.products[0], { raw: told, images } = await study(p, "", net, ai);
  if (told && !plain(told.name)) throw nothing("That page isn't for clothes or shoes.");
  return { kind: "product", products: [send({ ...p, images }, { details: told ? details(told) : guess(p) })] };
}
// The model answers with numbers from the page's own links and pictures, so it can't make one up.
function picked(raw: any, read: { pictures: string[]; links: string[] }, url: string): Page | null {
  const all = listOf(raw?.products).slice(0, 200).map((r): Found => ({ name: plain(r?.name), brand: plain(r?.brand, 60), url: read.links[r?.link] ?? "", images: distinct(listOf(r?.pictures).map((n) => Number.isInteger(n) ? read.pictures[n] ?? null : null)), about: {} })).filter((p) => p.name && p.images.length);
  if (raw?.kind === "product" && all.length) return { kind: "product", products: [{ ...all[0], url: pageUrl(url, url) }] };
  const rows = merge(all, [], pathOf(url)); return raw?.kind === "list" && rows.length ? { kind: "list", products: rows } : null;
}

const squash = (s: string) => s.toLowerCase().normalize("NFKD").replace(/[^a-z0-9]+/g, "");
const wordsOf = (s: string) => s.toLowerCase().normalize("NFKD").replace(/['’\u0300-\u036f]/g, "").split(/[^a-z0-9]+/).filter((w) => w.length > 1 && !/^(?:the|and|for|with|in|of|mens?|womens?|by|size|\d\dx\d\d)$/.test(w));
// Before paying for a look: a style number must be on the page, and most words of a name must be about this product.
export function matches(query: string, p: { name: string; brand: string; url: string; about: Record<string, string> }, html = ""): boolean {
  const own = [p.name, p.brand, decodeURIComponentSafe(p.url), p.about.color, p.about.sku, p.about.heading, p.about.title, p.about.description].filter(Boolean).join(" ");
  const codes = query.split(/\s+/).filter((w) => /\d/.test(w) && squash(w).length >= 5 && !/^\d\dx\d\d$/i.test(w)).map(squash);
  if (codes.length) return codes.every((c) => squash(own).includes(c) || squash(plain(html, 200_000)).includes(c));
  const have = new Set(wordsOf(own)), run = squash(own), want = wordsOf(query); if (!want.length) return false;
  const hit = (w: string) => have.has(w) || w.length > 3 && (run.includes(w) || have.has(w.replace(/s$/, "")));
  return want.filter((w) => /\d/.test(w)).every(hit) && want.filter(hit).length / want.length >= 0.6;
}
const NOT_STORES = /(?:^|\.)(?:pinterest|reddit|youtube|facebook|instagram|tiktok|wikipedia|x|twitter|quora|medium|google|poshmark|depop|grailed)\.\w+$/;
export async function lookUp(query: string, net: Net, ai: Ai) {
  const until = Date.now() + 80_000, { raw, links } = await ai.search(query), known = details(raw), none = { ...known, url: "", images: [] as string[] };
  if (!plain(raw?.name)) return { name: "" };
  const tries: string[] = [];
  for (const l of [raw?.url, ...links]) {
    let u: URL; try { u = checkUrl(l); } catch { continue; }
    if (!tries.includes(u.href) && (!NOT_STORES.test(u.hostname) || u.hostname === "vertexaisearch.cloud.google.com") && tries.length < 5) tries.push(u.href);
  }
  // All pages load at once but are read one by one, since the server has 2 seconds of computing per request.
  const pages = tries.map((u) => grab(u, net, 10_000).catch(() => null)), seen = new Set<string>(); let looks = 0;
  for (const wait of pages) {
    const raw = await wait, got = raw && await openPage(raw, net, 10_000).catch(() => null), p = got?.read?.found?.kind === "product" ? got.read.found.products[0] : null;
    if (!p || !got || seen.has(pathOf(got.url)) || NOT_STORES.test(new URL(got.url).hostname) || !matches(query, p, got.html)) continue;
    seen.add(pathOf(got.url));
    if (Date.now() > until || looks++ >= 2) break;
    const { raw: told, images, all } = await study(p, query, net, ai);
    if (told ? told.match === true && images.length : all.length && matches(query, p)) return { ...known, ...(told ? Object.fromEntries(Object.entries(details(told)).filter(([, v]) => v !== "")) : {}), url: p.url, images: told ? images : all };
  }
  return none;
}
