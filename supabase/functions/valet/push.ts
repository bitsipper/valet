// Web Push without a library: the message is encrypted for one phone (RFC 8291 and 8188) and signed as coming from Valet (VAPID, RFC 8292).
// The push service in between, Apple's for an iPhone, can't read it. No imports from outside, so the tests run it in Node.
//
// The secret VALET_PUSH_KEY is "<public key>.<private key>", made by supabase/push-key.mjs. The phone subscribes with the public half.
// deno-lint-ignore-file no-explicit-any
export type Phone = { endpoint: string; p256dh: string; auth: string };
export type Key = { shown: string; sign: CryptoKey };
type Bytes = Uint8Array<ArrayBuffer>;
const SITE = "https://bitsipper.github.io/valet/"; // whom a push service may turn to. Apple refuses a signature without an address like this one
const S = crypto.subtle, P256 = { name: "ECDH", namedCurve: "P-256" }, letters = (s: string): Bytes => new TextEncoder().encode(s);
export const to64 = (b: ArrayBuffer | Uint8Array) => btoa(String.fromCharCode(...new Uint8Array(b as ArrayBuffer))).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
export function from64(s: unknown): Bytes { try { return Uint8Array.from(atob(String(s).replace(/-/g, "+").replace(/_/g, "/")), (c) => c.charCodeAt(0)); } catch { return new Uint8Array(0); } }
const join = (...all: Uint8Array[]): Bytes => { const out = new Uint8Array(all.reduce((n, b) => n + b.length, 0)); let at = 0; for (const b of all) { out.set(b, at); at += b.length; } return out; };

/** The key pair from the secret, or null when there is none or it isn't one. */
export async function readKey(secret: string): Promise<Key | null> {
  const [shown, d] = secret.trim().split("."), open = from64(shown); if (!d || open.length !== 65 || open[0] !== 4) return null;
  try { return { shown, sign: await S.importKey("jwk", { kty: "EC", crv: "P-256", x: to64(open.slice(1, 33)), y: to64(open.slice(33)), d }, { name: "ECDSA", namedCurve: "P-256" }, false, ["sign"]) }; } catch { return null; }
}

// Where messages may go: the push services of Safari, Chrome, Firefox and Edge. The address comes from a record, so it is never trusted to be one of them.
const HOSTS = ["fcm.googleapis.com", "updates.push.services.mozilla.com"], UNDER = [".push.apple.com", ".notify.windows.com"];
export function service(endpoint: unknown): URL | null {
  let u; try { u = new URL(String(endpoint)); } catch { return null; }
  return u.protocol === "https:" && !u.port && !u.username && !u.password && u.href.length < 1000 && (HOSTS.includes(u.hostname) || UNDER.some((h) => u.hostname.endsWith(h))) ? u : null;
}
export const sound = (p: any): boolean => !!service(p?.endpoint) && from64(p?.p256dh).length === 65 && from64(p?.auth).length === 16;

async function derive(salt: Bytes, key: ArrayBuffer | Bytes, info: Bytes, bytes: number) { return await S.deriveBits({ name: "HKDF", hash: "SHA-256", salt, info }, await S.importKey("raw", key, "HKDF", false, ["deriveBits"]), bytes * 8); }
/** The text, encrypted so that only this phone can read it. `fixed` is for the example in RFC 8291: everything else gets a new key and salt each time. */
export async function seal(text: string, to: Phone, fixed?: { pair: CryptoKeyPair; salt: Bytes }): Promise<Bytes> {
  const theirs = from64(to.p256dh), pair = fixed?.pair ?? await S.generateKey(P256, true, ["deriveBits"]) as CryptoKeyPair, salt = fixed?.salt ?? crypto.getRandomValues(new Uint8Array(16)), ours = new Uint8Array(await S.exportKey("raw", pair.publicKey));
  const shared = await S.deriveBits({ name: "ECDH", public: await S.importKey("raw", theirs, P256, false, []) }, pair.privateKey, 256);
  const first = await derive(from64(to.auth), shared, join(letters("WebPush: info\0"), theirs, ours), 32);
  const key = await S.importKey("raw", await derive(salt, first, letters("Content-Encoding: aes128gcm\0"), 16), "AES-GCM", false, ["encrypt"]), iv = await derive(salt, first, letters("Content-Encoding: nonce\0"), 12);
  const body = await S.encrypt({ name: "AES-GCM", iv }, key, join(letters(text), new Uint8Array([2]))); // 2 marks the last part, and there is only one
  return join(salt, new Uint8Array([0, 0, 16, 0, ours.length]), ours, new Uint8Array(body)); // parts of 4096 bytes
}
export async function signature(key: Key, endpoint: URL, now: number) {
  const said = [{ typ: "JWT", alg: "ES256" }, { aud: endpoint.origin, exp: Math.floor(now / 1000) + 12 * 3600, sub: SITE }].map((v) => to64(letters(JSON.stringify(v)))).join("."); // Apple allows a day at most
  return `vapid t=${said}.${to64(await S.sign({ name: "ECDSA", hash: "SHA-256" }, key.sign, letters(said)))}, k=${key.shown}`;
}

const LATE = 3 * 3600, WAIT = 8_000; // seconds after which nobody needs it any more, and how long a push service may take to answer
/** Sends one message. Gives the status of the answer, 0 for none. A service that says it is busy is asked once more. One that doesn't answer isn't, because the message may have arrived. */
export async function send(to: Phone, text: string, key: Key, now: number, net: typeof fetch = fetch, pause = 1500): Promise<number> {
  const url = service(to.endpoint); if (!url) return 0;
  const body = await seal(text, to), headers = { authorization: await signature(key, url, now), "content-encoding": "aes128gcm", "content-type": "application/octet-stream", ttl: String(LATE), urgency: "high", topic: "morning" };
  for (let again = true;; again = false) {
    const res = await net(url, { method: "POST", headers, body, redirect: "manual", signal: AbortSignal.timeout(WAIT) }).catch(() => null); if (!res) return 0;
    if (!res.ok) console.error("push", url.hostname, res.status, (await res.text().catch(() => "")).slice(0, 200)); else await res.body?.cancel();
    if (!again || res.status !== 429 && res.status < 500) return res.status;
    await new Promise((r) => setTimeout(r, pause));
  }
}
