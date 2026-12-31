// Adding many photos at once. Every photo is on the phone before any work starts, and every finished step is saved with
// its piece, so closing Valet at any moment loses nothing and adds nothing twice. Only a request that was cut off is sent again.
//
// A photo goes: stash (the file as it came) -> a piece with `todo` -> details, cutout and studio shot, in any order they can.
// The studio shot needs only the details, so it doesn't wait for the cutout. When it is done first, the cutout isn't needed any more, and `cut` becomes
// `tone`: only the color in the photo is still measured, and the shot is compared with it.
// On a piece: todo = steps left, by = the phone doing them and since = when it last did something, check = why a person should look,
// from = fingerprint of the file, tone = main color in the photo, read = the color came from Gemini, mine = details the user chose.
//
// Trouble is never blamed on a photo without proof. Storage, connection and server trouble pause the work. A photo goes to the
// user only when it can't be opened, or when it keeps failing while others succeed. Even then its file is kept until they say so.
import { readPhoto, findGarment, alphaFrom, compose, mainColor, toBlob, smallJpeg, trimStudio, gridCopy } from './cutout.js';
import { connected, turnedOff, tagPhoto, studioShot } from './brain.js';
import { account } from './account.js';
import { apart, colorName } from './color.js';
import { KINDS } from './art.js';
import { waiting } from './pick.js';
export { waiting };

export const NEW = 'New Piece';
const LANES = 3, FAR = 0.06, DAY = 864e5; // requests at once, and how far a color may drift (OKLab)
const STEPS = ['details', 'cut', 'shot'], KNOWN = [...STEPS, 'tone'], REASONS = ['type', 'cut', 'shot', 'color'];
// Trouble that has nothing to do with the photo: how long to wait, and what to say. `all` also stops the work on the phone itself.
const WAIT = {
  offline: [15e3, 'Waiting for a connection.'], account: [60e3, 'Waiting for your account.'], busy: [30e3, 'Gemini is having trouble. Trying again soon.'],
  cap: [36e5, 'That’s today’s limit for Gemini. The rest continue tomorrow.'], no_key: [36e5, 'The Gemini key is missing, so the rest are waiting.'], bad_key: [36e5, 'Google isn’t accepting the Gemini key. Check its billing.'],
  cloud: [30e3, 'Your account isn’t answering. Trying again soon.'],
  full: [60e3, 'This phone is out of space. Free some up, and this goes on.', 'all'], storage: [5e3, 'The phone’s storage isn’t answering. Trying again soon.', 'all'],
};
const PHOTO = ['no_image', 'bad_request', 'image', 'type', 'empty']; // the server or the cutout looked at this photo and said no
const list = (v, known) => { const l = Array.isArray(v) ? known.filter(x => v.includes(x)) : []; return l.length ? l : undefined; };
// Pieces also come from backup files and other phones, so these fields are never trusted to be what they should be.
export const sane = i => ({ ...i, todo: list(i?.todo, KNOWN), check: list(i?.check, REASONS), mine: Array.isArray(i?.mine) ? i.mine.filter(x => typeof x === 'string') : undefined });
const sorted = i => !!i.mine?.includes('category');
export const named = i => i.name !== NEW ? i.name : `${colorName(i.color)} ${KINDS[i.category]?.[i.kind] || 'Piece'}`.replace(/\b[a-z]/g, c => c.toUpperCase()); // once its type is known, a piece without a name is called by its color and type
export const toCheck = i => !!i.check?.length && !i.todo?.length;
export const colorOff = (shot, photo, read, pattern) => { const known = [photo, read].filter(Boolean); return known.length > 0 && Math.min(...known.map(c => apart(shot, c))) > (pattern ? FAR * 2 : FAR); }; // `read` is the photo's color corrected for warm light
export const fingerprint = async data => [...new Uint8Array(await crypto.subtle.digest('SHA-256', data instanceof Blob ? await data.arrayBuffer() : data))].slice(0, 12).map(b => b.toString(16).padStart(2, '0')).join('');

// What was being worked on when the app last crashed. After two crashes a photo is set aside, or it could stop Valet at every start.
// Closing the app is not a crash: iPhones say so first, and then nothing counts as under way.
const DOING = 'valet-doing', ME = 'valet-phone', FAILS = 'valet-fails';
const keep = { get(k) { try { return localStorage.getItem(k); } catch { return null; } }, set(k, v) { try { localStorage.setItem(k, v); } catch { /* private mode */ } } };
const now = new Set(); let away = false;
const count = (key, by) => { let d; try { d = JSON.parse(keep.get(DOING)) || {}; } catch { d = {}; } const n = Math.max(0, (Number(d[key]) || 0) + by); if (n) d[key] = n; else delete d[key]; keep.set(DOING, JSON.stringify(d)); return n; };
const started = key => { now.add(key); return away ? 1 : count(key, 1); };
const ended = key => { now.delete(key); count(key, -99); };
const leave = gone => { if (gone === away) return; away = gone; for (const k of now) count(k, gone ? -1 : 1); };
addEventListener('pagehide', () => leave(true)); addEventListener('pageshow', () => leave(false));
document.addEventListener('visibilitychange', () => leave(document.visibilityState === 'hidden'));
export function phone() { let id = keep.get(ME); if (!id) keep.set(ME, id = crypto.randomUUID().slice(0, 8)); return id; }

// The heavy part of a cutout runs where the screen is drawn. It waits for a moment without touches, so swiping stays smooth, but not forever.
let touched = 0;
for (const t of ['pointerdown', 'pointermove', 'scroll']) addEventListener(t, () => { touched = Date.now(); }, { passive: true, capture: true });
const rest = ms => new Promise(r => setTimeout(r, ms));
async function calm() { for (const end = Date.now() + 8000; Date.now() - touched < 600 && Date.now() < end;) await rest(150); }
const without = (l, ...gone) => { const left = (l || []).filter(x => !gone.includes(x)); return left.length ? left : undefined; };
const plus = (l, x) => [...new Set([...(l || []), x])];
const tidy = i => { for (const k of ['todo', 'check', 'mine']) if (!i[k]?.length) delete i[k]; if (!i.todo) { delete i.by; delete i.since; } return i; };
const trouble = (code, text = code) => Object.assign(new Error(text), { code });
const must = blob => { if (!blob) throw trouble('memory', 'the picture came out empty'); return blob; }; // a phone short of memory gives nothing instead of an error
const kind = e => e?.code === 'code' || e?.code === 401 ? 'account' : typeof e?.code === 'string' ? e.code : undefined; // a DOMException has a numeric code, which says nothing here
// Everything that touches the phone's storage, so that its trouble can't be mistaken for a photo's.
const disk = store => Object.fromEntries(['edit', 'stash', 'stashed', 'stashBytes', 'unstash', 'photoBlob', 'dropPhoto'].map(k => [k, (...a) => Promise.resolve().then(() => store[k](...a)).catch(e => { throw e?.code && typeof e.code === 'string' ? e : trouble(/quota/i.test(e?.name) ? 'full' : 'storage', `${k}: ${e?.name} ${e?.message}`); })]));

// `synced` says whether this phone has heard from the account since it was opened. Work that lay around for a day may have been finished elsewhere.
export function openBatch(real, { onStatus, onDone, synced = () => true }) {
  const store = { all: real.all, ...disk(real) }, me = phone(), busy = new Set(), later = new Map(), failing = [new Set(), new Set()];
  let fails; try { fails = JSON.parse(keep.get(FAILS)) || {}; } catch { fails = {}; } // kept, so that opening Valet again and again doesn't pay for the same failure again and again
  const forget = key => { later.delete(key); failing.forEach(f => f.delete(key)); if (key in fails) { delete fails[key]; keep.set(FAILS, JSON.stringify(fails)); } };
  let bad = [], saving = null, most = 0, hold = null, holds = 0, timer, active = 0, live = false, lock = null, awake = null, queue = [], ready = new Set(), adding = Promise.resolve(), noProfiles = false;
  let streak = 0, failed = 0; // unclear failures in a row, over all photos, and when the last one was
  const all = () => store.all('items').filter(([, i]) => i && typeof i === 'object').map(([id, i]) => [id, sane(i)]);
  const stale = i => Date.now() - (i.since || Date.parse(i.added) || 0) > 2 * DAY; // the other phone is lost, or was restored from
  const mine = i => !!i.todo && i.by === me && (Date.now() - (i.since || 0) < DAY || synced());
  const left = () => queue.length + all().filter(([, i]) => mine(i)).length;
  const status = () => ({ opening: queue.map(s => s.id), saving, left: left(), most, message: hold?.message || '', bad, check: all().filter(([, i]) => toCheck(i)).length + bad.length });
  const say = () => { most = Math.max(most, left()); onStatus(status()); };
  const wants = () => connected() || !!account()?.expired && !turnedOff(); // a session that ran out comes back, so wait for it

  async function look() { // what is stashed, from this visit or an earlier one
    const l = await store.stashed(); queue = l.filter(s => !s.bad).sort((a, b) => a.at - b.at); bad = l.filter(s => s.bad);
  }
  // Takes the chosen files in. Nothing is decoded yet, so this is quick, and once it is over the app can be closed.
  // A second batch waits for the first to be in, so each knows what the other brought.
  const add = files => { const chosen = [...files], turn = adding.then(() => take(chosen)); adding = turn.catch(() => {}); return turn; };
  async function take(files) {
    const out = { added: 0, twice: 0, unreadable: 0, full: false }, base = Date.now(), label = f => String(f.name || 'Photo').slice(0, 80);
    const have = new Set([...all().map(([, i]) => i.from), ...queue.map(s => s.from), ...bad.map(s => s.from)].filter(Boolean));
    if (['busy', 'cloud'].includes(hold?.code)) { clearTimeout(timer); hold = null; streak = holds = 0; } // new photos are a good moment to ask again
    saving = { done: 0, of: files.length }; say(); stayAwake(true);
    for (const [n, file] of files.entries()) {
      try {
        const bytes = await file.arrayBuffer().catch(async () => { await rest(300); return file.arrayBuffer(); }).catch(() => null);
        if (!bytes?.byteLength) { out.unreadable++; const s = { id: `${base.toString(36)}-${n}-bad`, at: base + n, label: label(file), bad: true, lost: true }; bad.push(s); await store.stash(s); }
        else {
          const from = await fingerprint(bytes);
          const again = bad.find(b => b.from === from); if (again) { await store.unstash(again.id); bad = bad.filter(b => b !== again); have.delete(from); }
          if (have.has(from)) out.twice++;
          else { const s = { id: `${base.toString(36)}-${n}-${from.slice(0, 6)}`, at: base + n, label: label(file), from, type: file.type }, put = () => store.stash(s, bytes); await put().catch(async e => { if (kind(e) === 'full') throw e; await rest(500); return put(); }); have.add(from); queue.push(s); out.added++; }
        }
      } catch (e) { console.error(e); out.full = kind(e) === 'full'; out.missed = files.length - n; break; } // the phone can't take more. Say how many are missing, never pretend
      saving = { done: n + 1, of: files.length }; say(); run();
    }
    saving = null; say(); run();
    return out;
  }
  const aside = async (s, why) => { console.warn('set aside', s.label, why); const b = { ...s, bad: true }; await store.stash(b); queue = queue.filter(q => q.id !== s.id); bad = [...bad.filter(x => x.id !== s.id), b]; }; // the file itself is kept

  // One stashed file becomes a piece. Its photo, its record and the end of the stash are saved together, so it can't be added twice.
  async function admit(s) {
    const key = `stash/${s.id}`, bytes = await store.stashBytes(s.id), done = () => { queue = queue.filter(q => q.id !== s.id); };
    if (!bytes) { await store.unstash(s.id); return done(); } // another window took it in
    if (started(key) > 2) return aside(s, 'the app crashed on it twice');
    const file = new Blob([bytes], { type: s.type || 'image/jpeg' }); let source;
    try { source = await readPhoto(file).catch(async () => { await rest(400); return readPhoto(file); }); } catch (e) { return aside(s, e); } // short of memory, a phone can refuse a good photo once
    const jpeg = must(await smallJpeg(source, 1100)), original = crypto.randomUUID(), todo = wants() ? STEPS : ['cut'];
    await store.edit('items', `i-${s.id}`, was => was ? null : { name: NEW, brand: '', category: 'top', kind: 'shirt', color: '#8a8f98', pattern: '', warmth: 2, formality: 3, added: new Date(s.at).toISOString(), original, from: s.from, todo, by: me, since: Date.now(), ...(todo.length < 3 && { check: ['type'] }) }, { photos: { [original]: jpeg }, stash: s.id });
    done();
  }

  // The piece may have been changed, removed, restored from a backup or given another photo meanwhile. A result for another photo is dropped, and whatever is left to do is done again.
  const save = (id, original, fn, photos) => store.edit('items', id, was => !was || was.hidden || was.original !== original ? null : tidy({ ...fn(sane(was)), since: Date.now() }), { photos });
  const swap = async (id, original, blob, fn, late) => { // a new picture, and the end of the one before. `late` says what to save when the picture came too late to be used
    const photo = crypto.randomUUID(); let old;
    const done = await save(id, original, was => { const no = late?.(was); if (no) return no; old = was.photo; return { ...fn(was), photo }; }, { [photo]: must(blob) });
    if (done?.photo === photo && old) await store.dropPhoto(old);
  };
  const picture = async i => { if (!i.original) throw trouble('empty', 'no photo at all'); 
    const blob = await store.photoBlob(i.original, true).catch(e => { throw ['offline', 'full', 'storage'].includes(e?.code) ? e : trouble(e?.code === 'expired' || e?.code === 'off' ? 'account' : 'cloud'); });
    if (!blob) throw account() && real.kind === 'device' && !real.linked() ? trouble('cloud') : trouble('absent', 'the photo is nowhere'); // just opened, it can't ask the account yet
    return blob;
  };

  const judged = (i, drawn) => ({ ...i, check: colorOff(drawn, i.tone, i.read, i.pattern) ? plus(without(i.check, 'shot', 'cut'), 'color') : without(i.check, 'shot', 'color', 'cut') });
  async function measure(i) { // the cutout, the color it shows, and the color in the photo
    const source = await readPhoto(await picture(i)), { mask } = await findGarment(source); await calm();
    const alpha = alphaFrom(mask, source.width, source.height), cut = compose(source, alpha); if (!cut) return {};
    return { cut, look: mainColor(cut), tone: mainColor(compose(source, alpha, { light: false, size: 300 })) }; // the cutout is brightened, which alone can shift a pale color by more than the check allows
  }
  const STEP = {
    async details(id, i) {
      const t = await tagPhoto(await picture(i)); if (!t.category) throw trouble('type');
      await save(id, i.original, was => {
        const next = { ...was, todo: without(was.todo, 'details'), check: without(was.check, 'type'), ...(t.profile && { profile: t.profile }) }, own = was.mine || [], other = sorted(was) && was.category !== t.category;
        for (const k of ['name', 'brand', 'category', 'kind', 'pattern', 'warmth', 'formality', 'color']) if (t[k] != null && t[k] !== '' && !own.includes(k) && !(k === 'kind' && other)) next[k] = t[k];
        if (!own.includes('name')) next.typed = false; // see js/names.js
        if (t.color) next.read = t.color;
        return next;
      });
    },
    async cut(id, i) {
      const { cut, look, tone } = await measure(i); if (!cut) throw trouble('empty');
      const known = was => ({ ...was, tone, color: was.mine?.includes('color') || was.read ? was.color : look });
      await swap(id, i.original, await toBlob(cut), was => ({ ...known(was), todo: without(was.todo, 'cut'), check: without(was.check, 'cut') }), was => was.todo?.includes('tone') && known(was));
    },
    async shot(id, i) {
      const shot = await trimStudio(await studioShot(await picture(i), { category: i.category, name: i.name === NEW ? '' : i.name }), calm); if (!shot) throw trouble('empty');
      const drawn = mainColor(shot);
      await swap(id, i.original, await toBlob(shot), was => was.todo?.some(s => s === 'cut' || s === 'tone')
        ? { ...was, todo: plus(without(was.todo, 'shot', 'cut'), 'tone'), check: without(was.check, 'shot', 'color', 'cut') } : judged({ ...was, todo: without(was.todo, 'shot') }, drawn));
    },
    async tone(id, i) { // the shot is there, and its color still has to be compared with the photo's
      const m = i.tone ? { tone: i.tone, look: i.color } : await measure(i), drawn = mainColor(await readPhoto(await picture({ original: i.photo }))); // no garment found means no color to compare with, and the one Gemini read counts alone
      await save(id, i.original, was => was.photo !== i.photo ? null : judged({ ...was, tone: m.tone, color: was.mine?.includes('color') || was.read || !m.look ? was.color : m.look, todo: without(was.todo, 'tone') }, drawn));
    },
  };
  const WHY = { details: 'type', cut: 'cut', shot: 'shot' };
  const give = (id, i, step) => save(id, i.original, was => ({ ...was, todo: without(was.todo, step), ...(step === 'details' && sorted(was) ? { name: named(was), ...(was.name === NEW && { typed: false }) } : WHY[step] && { check: plus(was.check, WHY[step]) }) }));

  // Pieces get their details and cutout first, so the closet is usable early. A studio shot is told what the piece is, so it needs the details. Pieces that have no picture yet are cut out before a finished shot is compared.
  function next(net) {
    const can = all().filter(([, i]) => mine(i)), has = (i, s) => i.todo.includes(s), t = Date.now(), old = ([, a], [, b]) => String(a.added).localeCompare(String(b.added));
    const first = (s, test) => { const f = can.filter(([id, i]) => has(i, s) && !busy.has(`${s}/${id}`) && !(later.get(`${s}/${id}`) > t) && (!test || test(i))).sort(old)[0]; return f && [...f, s]; }; // details and cutout of one piece can run side by side
    if (hold && (net || hold.all)) return null;
    if (!net) { const s = queue.find(q => !(later.get(`stash/${q.id}`) > t)); return s ? [s.id, s, 'stash'] : first('cut') || first('tone', i => !has(i, 'shot')); }
    return connected() ? first('details') || first('shot', i => !has(i, 'details')) : null;
  }
  function pause(code) {
    const [ms, message, all] = WAIT[code], grow = ['busy', 'storage', 'full'].includes(code) ? 2 ** Math.min(holds++, 6) : 1;
    hold = { message, code, all }; clearTimeout(timer); timer = setTimeout(() => { hold = null; run(); }, Math.min(ms * grow, 36e5)); say();
  }
  // What a failure means. Returns true when it is this photo's own fault.
  function blame(e, key, net) {
    const code = kind(e); if (PHOTO.includes(code)) return true;
    if (WAIT[code]) { if (!net) later.set(key, Date.now() + WAIT[code][0]); pause(code); return false; }
    // Unclear. Try this one later, and see how the others do. On the phone itself 5 tries are enough. A server that stumbles, or the login page of a Wi-Fi,
    // looks the same as a photo it can't take, so there it also takes a day of failing before the user is asked. A short outage never marks a photo.
    const own = !net || ['absent', 'memory'].includes(code), f = failing[+net]; f.add(key); const was = fails[key], n = (was?.n || 0) + (net || f.size === 1 || ['absent', 'memory'].includes(code) ? 1 : 0), since = was?.at || Date.now();
    fails[key] = { n, at: since }; keep.set(FAILS, JSON.stringify(fails)); later.set(key, Date.now() + Math.min(2000 * 3 ** Math.min(9, Math.max(0, n - 1)), 36e5));
    if (n >= 5 && (own || Date.now() - since > DAY)) return true;
    if (!own) failed = Date.now();
    if (!own && ++streak >= LANES) pause('busy');
    return false;
  }
  async function one(net) {
    const job = next(net); if (!job) return false;
    const [id, i, step] = job, key = `${step}/${id}`, since = Date.now(); busy.add(key); active++;
    try {
      if (step === 'stash') await admit(i);
      else { if ((step === 'cut' || step === 'tone') && started(key) > 2) throw trouble('empty', 'the app crashed on it twice'); await STEP[step](id, i); }
      forget(key); failing[+net].clear(); if (net && since >= failed) streak = holds = 0; // an answer to something asked before the trouble began doesn't mean that it is over
    } catch (e) {
      console.warn(step, e?.code || e);
      try { if (blame(e, key, net)) { await (step === 'stash' ? aside(i, e) : give(id, i, step)); forget(key); } } catch (again) { console.error(again); pause(kind(again) === 'full' ? 'full' : 'storage'); }
    }
    if (!net) ended(key);
    busy.delete(key); active--; if (step !== 'stash' && !all().some(([k, x]) => k === id && x.todo)) ready.add(id); say();
    return true;
  }
  // Before the work: without Gemini its steps go to the user instead of waiting forever, and pieces another phone left behind are taken over.
  async function settle() {
    for (const [id, i] of all()) {
      if (!i.todo) continue;
      if (synced() && (i.by === me ? Date.now() - (i.since || 0) > DAY : stale(i))) await store.edit('items', id, was => was && sane(was).todo && was.by === i.by ? { ...was, by: me, since: Date.now() } : null);
      if (!wants() && (mine(i) || synced() && stale(i)) && i.todo.some(s => s === 'details' || s === 'shot')) await save(id, i.original, was => ({ ...was, todo: without(was.todo, 'details', 'shot'), check: was.todo?.includes('details') && !sorted(was) ? plus(was.check, 'type') : was.check }));
    }
  }

  async function work() {
    await settle();
    const lane = async net => { for (;;) { if (await one(net)) continue; if (!active && !saving) return; await rest(120); } }; // another lane, or photos still coming in, may make work for this one
    await Promise.all([lane(false), ...Array.from({ length: LANES }, () => lane(true))]);
  }
  const any = () => left() || synced() && all().some(([, i]) => i.todo && stale(i));
  async function run() {
    if (live || hold?.all) return;
    if (!any()) { most = 0; say(); return profiles(); }
    live = true; clearTimeout(hold ? 0 : timer); stayAwake(true);
    if (wants() && !connected() && !hold) pause('account');
    try {
      const go = async free => { lock = free === null ? 'taken' : null; if (!lock) await work(); };
      if (navigator.locks) await navigator.locks.request('valet-batch', { ifAvailable: true }, go); else await go(); // two open windows must not both do, and pay for, the same work
    } catch (e) { console.error(e); pause(kind(e) === 'full' ? 'full' : 'storage'); }
    live = false; stayAwake(false);
    if (lock === 'taken') { clearTimeout(timer); timer = setTimeout(() => look().then(run, run), 4000); return say(); }
    if (any()) { say(); if (!hold) { const soon = Math.min(...[...later.values()].filter(t => t > Date.now()), Date.now() + 6e4); clearTimeout(timer); timer = setTimeout(run, Math.max(1000, soon - Date.now())); } return; }
    most = 0; say(); if (ready.size) { const done = ready.size; ready = new Set(); onDone({ ...status(), done }); } profiles();
  }
  // Pieces from before there were profiles get theirs quietly, one at a time, once nothing else is waiting.
  async function profiles() {
    if (noProfiles || active || !connected()) return; active++; let odd = 0;
    for (const [id] of all()) {
      const i = Object.fromEntries(all())[id]; if (live || noProfiles) break; // it may have changed, or come from another phone, since
      if (!i || i.profile || i.hidden || i.sample || i.todo || !(i.original || i.photo)) continue;
      const set = profile => store.edit('items', id, was => was && !was.profile && was.original === i.original && was.photo === i.photo ? { ...was, profile } : null);
      try {
        const blob = await store.photoBlob(i.original || i.photo); if (!blob) continue;
        const { profile } = await tagPhoto(i.original ? blob : must(await smallJpeg(await readPhoto(blob), 1100))); if (!profile) { noProfiles = true; break; } // the server doesn't write them yet
        await set(profile);
      } catch (e) {
        console.warn('profile', e?.code || e);
        if (PHOTO.includes(kind(e)) || e?.name === 'EncodingError') await set({}).catch(() => {}); // this photo won't give one. Don't ask again
        else if (WAIT[kind(e)] || ++odd > 2) noProfiles = true; // next time Valet opens
      }
    }
    active--; if (any() && !live) run();
  }
  // Smaller copies for the closet's grid, one at a time, while nothing else is going on and nobody touches the screen. A phone without room does without,
  // and so does a picture that won't open. The next visit tries again.
  let copying = false, noCopies = real.kind !== 'device'; const tried = new Set();
  async function copies() {
    if (copying || noCopies) return; copying = true;
    try {
      for (let wait = 1500; ; wait = 400) {
        await rest(wait); await calm(); if (document.hidden) break;
        if (live || saving || active) { await rest(1000); continue; }
        const photo = (await real.wanted()).find(p => !tried.has(p)); if (!photo) break; tried.add(photo);
        const small = await real.photoBlob(photo).then(gridCopy).catch(e => { console.warn('copy', e?.message || e); }); if (small !== undefined) await real.saveGrid(photo, small);
      }
    } catch (e) { console.warn('copies', e?.name || e); noCopies = true; }
    copying = false;
  }
  real.onWant(copies);
  const wake = () => { if (hold && !['cap', 'no_key', 'bad_key'].includes(hold.code)) { clearTimeout(timer); hold = null; } run(); };

  // Keeps the screen on while there is work, because iPhones pause a web app when they lock.
  async function stayAwake(on) {
    try { if (on && !awake && document.visibilityState === 'visible') { awake = 'asking'; awake = await navigator.wakeLock?.request('screen') || null; awake?.addEventListener('release', () => { awake = null; }); if (!live && !saving) { awake?.release(); awake = null; } } else if (!on && awake?.release) { await awake.release(); awake = null; } } catch { awake = null; }
  }
  addEventListener('online', wake);
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') { if (live) stayAwake(true); wake(); copies(); } });
  const fresh = id => { for (const s of ['stash', ...KNOWN]) { const k = `${s}/${id}`; forget(k); if (!busy.has(k)) ended(k); } };

  return {
    status, add, wake,
    start: () => look().then(() => { say(); run(); copies(); }),
    // The user's answer to a piece that needed a look.
    accept: id => store.edit('items', id, was => was && tidy({ ...sane(was), check: undefined })),
    again(id) { // everything that went wrong once more, by this phone
      fresh(id);
      return store.edit('items', id, raw => {
        if (!raw?.original) return null;
        const was = sane(raw), c = was.check || [], gemini = wants(), need = { details: gemini && c.includes('type'), cut: !was.photo || c.includes('cut'), shot: gemini && c.some(x => x !== 'type') };
        return tidy({ ...was, todo: KNOWN.filter(k => need[k] || was.todo?.includes(k)), by: me, since: Date.now(), check: without(c, 'cut', 'shot', 'color') });
      }).then(wake);
    },
    cutout(id) { fresh(id); return store.edit('items', id, was => was?.original ? tidy({ ...sane(was), todo: ['cut'], by: me, since: Date.now(), check: without(sane(was).check, 'color', 'shot') }) : null).then(wake); },
    async reopen(id) { const s = bad.find(b => b.id === id); if (!s) return; fresh(id); const { bad: _, ...good } = s; await store.stash(good); bad = bad.filter(b => b.id !== id); queue.push(good); say(); wake(); },
    async dismiss(id) { await store.unstash(id); fresh(id); bad = bad.filter(b => b.id !== id); say(); },
  };
}
