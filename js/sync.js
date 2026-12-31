// Keeps the closet on this phone and the copy in the owner's account the same. The phone always works alone:
// changes wait in the store's outbox until the account has confirmed them, so closing the app at any point loses nothing.
import { smallOf } from './pick.js';
import { CLOUD, PUBLIC_KEY, account, userId, token, onAccount } from './account.js';
const PAGE = 200, BATCH = 25, SOON = 800, LONGEST = 300000;
const SAY = {
  offline: 'You’re offline. Changes are kept on this phone and sent later.',
  busy: 'Your account can’t be reached right now. Changes are kept on this phone and sent later.',
  expired: 'Sign in again to keep your closet saved.',
  refused: 'This account can’t open the closet. Sign in with the owner’s account.',
  other: 'The clothes on this phone belong to another account. Sign in with that one.',
  stuck: 'Something couldn’t be saved to your account. It’s still on this phone.',
  full: 'This phone is out of space. Some photos stay in your account and load when you’re online.',
};
const fault = code => Object.assign(new Error(SAY[code] || code), { code });

// One request as the owner. A refused token is renewed once. Throws a fault with a code from SAY, or 'off', 'missing', 'bad'.
async function ask(path, { as = 'json', wait = 30000, headers, ...init } = {}, refused) {
  const t = await token(refused);
  if (!t) throw fault(!account() ? 'off' : account().expired ? 'expired' : 'offline');
  let res, body;
  try {
    res = await fetch(CLOUD + path, { ...init, cache: 'no-store', headers: { apikey: PUBLIC_KEY, authorization: `Bearer ${t}`, ...headers }, signal: AbortSignal.timeout(wait) });
    body = res.ok && as === 'blob' ? await res.blob() : await res.text();
  } catch { throw fault('offline'); }
  let json = null;
  if (as !== 'blob' || !res.ok) try { json = JSON.parse(body); } catch { /* empty, or not from Supabase */ }
  if (res.ok) { if (as === 'json' && !json) throw fault('busy'); return as === 'blob' ? body : json; }
  const status = Number(json?.statusCode) || res.status; // Storage answers 400 and puts the real status in the body
  if (!json || status >= 500 || status === 429 || status === 408) throw fault('busy');
  if (status === 401 || status === 403 || /jwt|"exp"/i.test(json.message)) { if (!refused) return ask(path, { as, wait, headers, ...init }, t); throw fault(status === 403 || json.code === '42501' ? 'refused' : 'busy'); }
  throw fault(status === 404 ? 'missing' : [400, 409, 413, 415, 422].includes(status) ? 'bad' : 'busy');
}
async function each(list, n, fn) { const left = [...list]; await Promise.all(Array.from({ length: Math.min(n, left.length) }, async () => { while (left.length) await fn(left.shift()); })); }
const BUSY = Symbol('another tab is at it');
const alone = fn => navigator.locks ? navigator.locks.request('valet-sync', { ifAvailable: true }, lock => lock ? fn() : BUSY) : fn();

export function startSync(store, { onStatus = () => {}, onRead = () => {} } = {}) {
  const box = store.cloud, stuck = new Map(), later = new Map(), wanted = new Set(), getting = new Map(), resting = new Map();
  let status = { state: 'off', waiting: 0, at: null, message: '' }, timer, due = 0, running = null, again = false, fails = 0, full = false, filling = false, refill, refills = 0;
  const say = patch => { const next = { ...status, ...patch }; if (JSON.stringify(next) !== JSON.stringify(status)) { status = next; onStatus({ ...status }); } };
  const photoPath = (user, id) => `${user}/${encodeURIComponent(id)}`;

  function kick(ms) {
    if (running) { again = true; return; }
    if (timer && due <= Date.now() + ms) return;
    clearTimeout(timer); due = Date.now() + ms; timer = setTimeout(run, ms);
  }
  function run() {
    clearTimeout(timer); timer = null;
    if (running) { again = true; return running; }
    return running = (async () => { do { again = false; await once(); } while (again && !fails); return { ...status }; })().finally(() => { running = null; if (again && fails) kick(pause()); });
  }
  const pause = () => Math.min(LONGEST, 2000 * 2 ** (fails - 1)) * (0.8 + Math.random() * 0.4);

  async function once() {
    let wait = 0;
    try {
      const who = account(), waiting = await box.waiting();
      if (!who) { fails = 0; return say({ state: 'off', waiting, message: '' }); }
      if (who.expired) throw fault('expired');
      if (waiting || status.state !== 'saved') say({ state: 'saving', waiting, message: '' });
      const next = await alone(() => round(userId(), who.email));
      if (next === BUSY) wait = 3000;
      else {
        fails = 0; wait = next;
        const bad = stuck.size > 0, at = bad ? status.at : new Date().toISOString();
        if (!bad) await box.mark({ at });
        const left = await box.waiting();
        say({ state: bad ? 'error' : left ? 'saving' : 'saved', waiting: left, at, message: bad ? SAY.stuck : full ? SAY.full : '' });
        fill();
      }
    } catch (e) {
      const code = e.code in SAY ? e.code : 'busy';
      if (!(e.code in SAY) && e.code !== 'off') console.error(e);
      const waiting = await box.waiting().catch(() => status.waiting);
      if (e.code === 'off') { fails = 0; return say({ state: 'off', waiting, message: '' }); }
      fails++;
      say({ state: code === 'offline' ? 'offline' : 'error', waiting, message: SAY[code] });
      if (code !== 'expired' && code !== 'other') wait = code === 'refused' ? LONGEST : pause(); // those two wait for a sign-in
    }
    if (wait) { clearTimeout(timer); timer = null; due = Date.now() + wait; timer = setTimeout(run, wait); }
  }

  // Read, send, read again, then clear out photos nothing uses. Every step can be cut off and simply done again.
  async function round(user, email) {
    const still = () => { if (userId() !== user) throw fault('off'); };
    let meta = await box.meta();
    if (meta?.user !== user) {
      const bound = meta && (meta.cursor || meta.sent); // an account that never took anything has no claim on this phone
      if (bound && meta.email !== email) throw fault('other');
      meta = await box.claim(user, email, !!bound); // the same person with an account made anew gets everything again
    }
    const pull = async () => {
      for (;;) {
        const rows = await ask(`/rest/v1/records?select=kind,id,data,deleted,seq&user_id=eq.${user}&seq=gt.${meta.cursor}&order=seq.asc&limit=${PAGE}`);
        if (!Array.isArray(rows)) throw fault('busy');
        still();
        if (!rows.length) break;
        await box.apply(rows, { cursor: rows.at(-1).seq }, meta.first);
        meta = await box.meta();
      }
      if (meta.first) { await box.mark({ first: false }); meta.first = false; }
    };
    const send = rows => ask('/rest/v1/records?on_conflict=user_id,kind,id', { method: 'POST', as: 'none', headers: { 'content-type': 'application/json', prefer: 'resolution=merge-duplicates,return=minimal' }, body: JSON.stringify(rows.map(({ kind, id, data }) => ({ user_id: user, kind, id, data: data ?? null, deleted: data === undefined }))) });
    const fine = e => stuck.get(e.key) !== e.n;
    const confirm = async rows => {
      if (!meta.sent) { await box.mark({ sent: true }); meta.sent = true; }
      for (const r of rows) r.photos.every(fine) ? stuck.delete(r.key) : stuck.set(r.key, r.n); // without its photo a piece still counts as waiting
      await box.settle(rows.filter(fine));
    };
    const upload = async (p, small) => {
      const blob = await box.blob(p.id);
      if (blob) try {
        await ask(`/storage/v1/object/photos/${photoPath(user, p.id)}`, { method: 'POST', wait: 120000, headers: { 'content-type': blob.type || 'image/jpeg', 'x-upsert': 'true', 'cache-control': 'max-age=31536000' }, body: await blob.arrayBuffer() });
      } catch (e) { if (small && e.code !== 'off') { if (e.code !== 'bad') return; } else if (e.code !== 'bad') throw e; else { stuck.set(p.key, p.n); return; } } // the stylist can do without a small copy, so it is never trouble. It goes up another time
      stuck.delete(p.key);
      await box.settle([p]);
    };

    await pull(); onRead(); // what the account had is on the phone now, whatever happens to what is still to send
    let sent = false;
    for (;;) {
      const batch = (await box.pending()).filter(fine).slice(0, BATCH);
      if (!batch.length) break;
      await each(batch.flatMap(r => r.photos).filter(fine), 3, p => upload(p)); // a photo is always there before the piece that shows it
      still();
      try { await send(batch); await confirm(batch); }
      catch (e) {
        if (e.code !== 'bad') throw e;
        for (const r of batch) try { await send([r]); await confirm([r]); } catch (e) { if (e.code !== 'bad') throw e; stuck.set(r.key, r.n); } // one bad record must not hold up the rest
      }
      sent = true;
      say({ waiting: await box.waiting() });
    }
    await each(await box.smalls(), 3, p => { still(); return upload(p, true); });
    // What happened on Today comes last. Nothing on screen depends on it, so nobody is told that it waits. A database that doesn't take this kind of record yet refuses it, and is asked again in an hour.
    const quiet = (await box.pending(true)).filter(r => !(resting.get(r.key) > Date.now()));
    for (let i = 0; i < quiet.length; i += BATCH) try {
      const batch = quiet.slice(i, i + BATCH), rest = r => resting.set(r.key, Date.now() + 36e5); still();
      try { await send(batch); await box.settle(batch); }
      catch (e) { if (e.code !== 'bad') throw e; let refused = 0; for (const r of batch) if (refused > 2) rest(r); else try { await send([r]); await box.settle([r]); } catch (e) { if (e.code !== 'bad') throw e; rest(r); refused++; } } // after three it is the database, not the record
    } catch (e) { if (e.code === 'off') throw e; break; } // the rest of the closet is safe, so this is no trouble. It goes up another time
    if (sent) await pull();
    const { due: unused, next } = await box.drops();
    for (let i = 0; i < unused.length; i += 100) {
      const ids = unused.slice(i, i + 100); still();
      await ask('/storage/v1/object/photos', { method: 'DELETE', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ prefixes: ids.flatMap(id => [id, smallOf(id)]).map(id => photoPath(user, id)) }) });
      await box.dropped(ids);
    }
    return next;
  }

  // Photos come down after the records, a few at a time. One that fails is tried again later and holds up nothing.
  function getPhoto(id) {
    if (!getting.has(id)) getting.set(id, (async () => {
      const blob = await ask(`/storage/v1/object/photos/${photoPath(userId(), id)}`, { as: 'blob', wait: 120000 });
      if (!blob.size || !blob.type.startsWith('image/')) throw fault('busy');
      if (!await box.keep(id, blob)) { full = true; say({ message: SAY.full }); }
      later.delete(id); refills = 0;
      return blob;
    })().catch(e => { later.set(id, Date.now() + (e.code === 'missing' ? 600000 : 30000)); throw e; }).finally(() => getting.delete(id)));
    return getting.get(id);
  }
  async function fill() {
    if (filling || !account() || account().expired) return;
    filling = true; clearTimeout(refill);
    let failed = false;
    try {
      const meta = await box.meta(); if (meta?.user !== userId()) return;
      const asked = new Set(wanted); wanted.clear();
      const list = [...new Set([...asked, ...(full ? [] : await box.missing())])].filter(id => !(later.get(id) > Date.now()));
      await each(list, 3, async id => { if (!full || asked.has(id)) await getPhoto(id).catch(e => { if (e.code !== 'missing') failed = true; }); });
    } catch (e) { console.error(e); } finally { filling = false; }
    if (failed) refill = setTimeout(fill, Math.min(LONGEST, 31000 * 2 ** refills++)); else if (wanted.size) fill();
  }

  box.hook({
    changed(record) {
      if (record) { say({ waiting: Math.max(1, status.waiting), ...(status.state === 'saved' && { state: 'saving' }) }); box.waiting().then(waiting => say({ waiting })).catch(() => {}); }
      if (account() && !(fails && timer)) kick(SOON);
    },
    want(id) { if (!wanted.has(id)) { wanted.add(id); setTimeout(fill, 50); } },
    fetch: id => account() ? getPhoto(id) : Promise.resolve(undefined),
  });
  const now = () => { fails = 0; stuck.clear(); later.clear(); refills = 0; return run(); };
  addEventListener('online', now);
  addEventListener('offline', () => { if (account()) say({ state: 'offline', message: SAY.offline }); });
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') now(); else if (status.waiting) run(); });
  onAccount(() => { full = false; now(); });
  box.meta().then(m => { if (m?.at && !status.at) say({ at: m.at }); }).catch(() => {}).then(now);
  return { now, status: () => ({ ...status }) };
}
