// The owner's account, through Supabase Auth. The session stays in this browser, the password is never kept.
export const CLOUD = 'https://tojmshajldcwlxrvjqeg.supabase.co';
export const PUBLIC_KEY = 'sb_publishable_1MDjvxbs0reu0bw1_Fw0IQ_204Dme_P'; // public by design, it opens nothing without a sign-in
const KEY = 'valet-account', SPARE = 60000;
const fault = (code, message) => Object.assign(new Error(message), { code });
const listeners = new Set();
let kept = null; // used when the browser won't let us store anything
function read() { try { const s = localStorage.getItem(KEY); return s ? JSON.parse(s) : kept; } catch { return kept; } }
function save(s) { kept = s; try { s ? localStorage.setItem(KEY, JSON.stringify(s)) : localStorage.removeItem(KEY); } catch { /* lasts until closed */ } }

export function account() { const s = read(); return s?.email ? { email: s.email, expired: !s.access } : null; }
export const userId = () => read()?.user || null;
export function onAccount(fn) { listeners.add(fn); return () => listeners.delete(fn); }
let last = JSON.stringify(account());
function announce() { const now = JSON.stringify(account()); if (now === last) return; last = now; const a = account(); listeners.forEach(fn => { try { fn(a); } catch (e) { console.error(e); } }); }
try { addEventListener('storage', e => { if (e.key === KEY || e.key === null) { kept = null; announce(); } }); } catch { /* not in a page */ }

// Status and body of an answer, or 'offline' when there was none.
async function post(url, body, headers) {
  try {
    const res = await fetch(url, { method: 'POST', headers: { 'content-type': 'application/json', ...headers }, body: JSON.stringify(body), signal: AbortSignal.timeout(20000) });
    const text = await res.text(); let json = null;
    try { json = JSON.parse(text); } catch { /* not ours, such as a Wi-Fi sign-in page */ }
    return { ok: res.ok, status: res.status, json };
  } catch { throw fault('offline', 'Can’t reach your account. Check your connection.'); }
}
const auth = (path, body, token) => post(`${CLOUD}/auth/v1/${path}`, body, { apikey: PUBLIC_KEY, ...(token && { authorization: `Bearer ${token}` }) });
const later = () => fault('busy', 'Your account can’t be reached right now. Try again in a minute.');
const session = j => j?.access_token && j.refresh_token && j.user?.id ? { email: j.user.email, user: j.user.id, access: j.access_token, refresh: j.refresh_token, expires: Date.now() + (Number(j.expires_in) || 3600) * 1000 } : null;

export async function signIn(email, password) {
  const r = await auth('token?grant_type=password', { email: String(email).trim().toLowerCase(), password });
  if (r.status === 429) throw fault('busy', 'Too many tries. Wait a minute, then try again.');
  if (!r.ok && r.status < 500 && r.json) throw fault('wrong', 'That email and password don’t match.');
  const s = r.ok && session(r.json);
  if (!s) throw later();
  save(s); announce();
  return account();
}

// Makes the account, or sets a new password for the one that exists. Needs the access code.
export async function createAccount(email, password, code) {
  const typed = String(email).trim().toLowerCase();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(typed)) throw fault('email', 'Check the email address.');
  if (String(password).length < 8) throw fault('weak', 'Use at least 8 characters for the password.');
  const r = await post(`${CLOUD}/functions/v1/valet`, { action: 'account', email: typed, password }, { 'x-valet-code': String(code).toUpperCase().replace(/[^A-Z0-9]/g, '') });
  if (!r.ok) throw r.json?.code && r.json.message && r.status < 500 ? fault(r.json.code, r.json.message) : later();
  return signIn(typed, password);
}

export async function signOut() {
  const s = read();
  save(null); announce();
  if (s?.access) await auth('logout?scope=local', {}, s.access).catch(() => {}); // the phone has already forgotten it
}

// A token that works, or null. Pass one that was just refused to get a newer one.
export async function token(refused) {
  const s = read();
  if (!s?.access) return null;
  if (s.access !== refused && s.expires - Date.now() > SPARE) return s.access;
  const fresh = await refresh(refused);
  if (fresh) return fresh;
  const now = read(); // the refresh didn't get through, but the old token may have a little time left
  return now?.access && now.access !== refused && now.expires > Date.now() ? now.access : null;
}

// Each refresh token works once, so only one refresh runs at a time, across tabs too.
let refreshing;
const refresh = refused => refreshing ||= alone(() => renew(refused)).finally(() => { refreshing = null; });
async function alone(fn) {
  if (!navigator.locks) return fn();
  let ran = false;
  try { return await navigator.locks.request(KEY, { signal: AbortSignal.timeout(25000) }, () => { ran = true; return fn(); }); }
  catch (e) { if (ran) throw e; return null; } // another tab holds on to it
}
async function renew(refused) {
  const s = read();
  if (!s?.access) return null;
  if (s.access !== refused && s.expires - Date.now() > SPARE) return s.access; // another tab already did it
  const r = await auth('token?grant_type=refresh_token', { refresh_token: s.refresh }).catch(() => null);
  const now = read();
  if (now?.refresh !== s.refresh) return now?.access || null; // signed out, or in again, while this was on its way
  const next = r?.ok && session(r.json);
  if (next) { save(next); announce(); return next.access; }
  // Only a real answer about this session ends it. No connection, a busy server or a Wi-Fi sign-in page never does.
  const why = `${r?.json?.error_code || r?.json?.code || ''} ${r?.json?.msg || r?.json?.message || ''}`;
  if (r?.status === 400 && /refresh.?token|session_(not_found|expired)|user_(banned|not_found)/i.test(why)) { save({ email: s.email, user: s.user }); announce(); }
  return null;
}
