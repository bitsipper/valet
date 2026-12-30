// Adding many photos at once. Every photo is on the phone before any work starts, and every finished step is saved with
// its piece, so closing Valet at any moment loses nothing, repeats nothing and pays for nothing twice.
//
// A photo goes: stash (the file as it came) -> a piece with `todo` -> details, cutout and studio shot, in any order they can.
// On a piece: todo = steps left, by = the phone doing them, check = why a person should look, from = fingerprint of the file,
// tone = main color in the photo, read = the color came from Gemini, known = the user has saved the details.
import { readPhoto, findGarment, alphaFrom, compose, mainColor, toBlob, smallJpeg, trimStudio } from './cutout.js';
import { connected, geminiOff, tagPhoto, studioShot } from './brain.js';
import { account } from './account.js';
import { apart } from './color.js';

export const NEW = 'New Piece';
const LANES = 3, TRIES = 3, FAR = 0.06; // requests at once, tries before asking the user, and how far a color may drift (OKLab)
// Trouble that passes by itself. The piece keeps its place and the work goes on later. Anything else goes to the user.
const WAIT = {
  offline: [15e3, 'Waiting for a connection.'], account: [60e3, 'Waiting for your account.'], busy: [30e3, 'Gemini is busy. Trying again in a moment.'],
  cap: [36e5, 'That’s today’s limit for Gemini. The rest continue tomorrow.'], no_key: [36e5, 'The Gemini key is missing, so the rest are waiting.'], bad_key: [36e5, 'Google isn’t accepting the Gemini key. Check its billing.'],
};
export const waiting = i => !i.known && (!!i.todo?.includes('details') || !!i.check?.includes('type')); // its type isn't known, so no outfit can use it
export const toCheck = i => !!i.check?.length && !i.todo?.length;
export const colorOff = (shot, photo, read, pattern) => { const known = [photo, read].filter(Boolean); return known.length > 0 && Math.min(...known.map(c => apart(shot, c))) > (pattern ? FAR * 2 : FAR); }; // `read` is the photo's color corrected for warm light

// What was being worked on when the app last stopped. A photo that brings the phone to its knees twice is left out of further tries.
const DOING = 'valet-doing', ME = 'valet-phone';
const keep = { get(k) { try { return localStorage.getItem(k); } catch { return null; } }, set(k, v) { try { localStorage.setItem(k, v); } catch { /* private mode */ } } };
const doing = () => { try { return JSON.parse(keep.get(DOING)) || {}; } catch { return {}; } };
const started = key => { const d = doing(); d[key] = (d[key] || 0) + 1; keep.set(DOING, JSON.stringify(d)); return d[key]; };
const ended = key => { const d = doing(); delete d[key]; keep.set(DOING, JSON.stringify(d)); };
export function phone() { let id = keep.get(ME); if (!id) keep.set(ME, id = crypto.randomUUID().slice(0, 8)); return id; }

// The heavy part of a cutout runs where the screen is drawn. It waits for a moment without touches, so swiping stays smooth, but not forever.
let touched = 0;
for (const t of ['pointerdown', 'pointermove', 'scroll']) addEventListener(t, () => { touched = Date.now(); }, { passive: true, capture: true });
async function calm() { for (const end = Date.now() + 8000; Date.now() - touched < 600 && Date.now() < end;) await new Promise(r => setTimeout(r, 150)); }
const without = (list, ...gone) => { const left = (list || []).filter(x => !gone.includes(x)); return left.length ? left : undefined; };
const plus = (list, x) => [...new Set([...(list || []), x])];
const tidy = i => { for (const k of ['todo', 'check', 'by']) if (i[k] === undefined || Array.isArray(i[k]) && !i[k].length) delete i[k]; if (!i.todo) delete i.by; return i; };

export function openBatch(store, { onStatus, onDone }) {
  const me = phone(), busy = new Set(), tries = new Map();
  let bad = [], saving = null, most = 0, hold = null, timer, active = 0, live = false, lock = null, awake = null, queue = [], ready = new Set(), plain = false;
  const mine = i => Array.isArray(i.todo) && i.todo.length > 0 && (i.by === me || Date.now() - new Date(i.added) > 2 * 864e5), all = () => store.all('items');
  const left = () => queue.length + all().filter(([, i]) => mine(i)).length;
  const status = () => ({ saving, left: left(), most, message: hold?.message || '', bad, check: all().filter(([, i]) => toCheck(i)).length + bad.length });
  const say = () => { most = Math.max(most, left()); onStatus(status()); };
  const wants = () => connected() || !!account()?.expired && !geminiOff(); // a session that ran out comes back, so wait for it

  async function look() { // what is stashed, from this visit or an earlier one
    const list = await store.stashed(); queue = list.filter(s => !s.bad).sort((a, b) => a.at - b.at); bad = list.filter(s => s.bad);
  }
  // Takes the chosen files in. Nothing is decoded yet, so this is quick, and once it is over the app can be closed.
  async function add(files) {
    const list = [...files], out = { added: 0, twice: 0, unreadable: 0, full: false }, base = Date.now();
    const have = new Set([...all().map(([, i]) => i.from), ...queue.map(s => s.from)].filter(Boolean));
    saving = { done: 0, of: list.length }; say(); stayAwake(true);
    for (const [n, file] of list.entries()) {
      try {
        const bytes = await file.arrayBuffer(); if (!bytes.byteLength) throw new Error('empty');
        const from = [...new Uint8Array(await crypto.subtle.digest('SHA-256', bytes))].slice(0, 12).map(b => b.toString(16).padStart(2, '0')).join('');
        if (have.has(from)) out.twice++;
        else { const s = { id: `${base.toString(36)}-${n}-${from.slice(0, 6)}`, at: base + n, label: String(file.name || 'Photo').slice(0, 80), from, type: file.type }; await store.stash(s, bytes); have.add(from); queue.push(s); out.added++; }
      } catch (e) {
        if (/quota|space/i.test(`${e?.name} ${e?.message}`)) { out.full = true; out.missed = list.length - n; break; }
        console.warn('photo', e); out.unreadable++; const s = { id: `${base.toString(36)}-${n}-bad`, at: base + n, label: String(file.name || 'Photo').slice(0, 80), bad: true }; await store.stash(s).catch(() => {}); bad.push(s);
      }
      saving = { done: n + 1, of: list.length }; say();
    }
    saving = null; say(); run();
    return out;
  }

  // One stashed file becomes a piece. Its photo, its record and the end of the stash are saved together, so it can't be added twice.
  async function admit(s) {
    const key = `stash/${s.id}`;
    try {
      if (started(key) > 2) throw new Error('stopped the app twice');
      const bytes = await store.stashBytes(s.id); if (!bytes) { await store.unstash(s.id); return ended(key); }
      const file = new Blob([bytes], { type: s.type || 'image/jpeg' }), open = () => readPhoto(file), rest = () => new Promise(r => setTimeout(r, 400));
      const jpeg = await smallJpeg(await open().catch(rest).then(c => c || open()), 1100), original = crypto.randomUUID(); // a phone short of memory can refuse a good photo once
      const todo = wants() ? ['details', 'cut', 'shot'] : ['cut'];
      await store.edit('items', `i-${s.id}`, now => now ? null : { name: NEW, brand: '', category: 'top', kind: 'shirt', color: '#8a8f98', pattern: '', warmth: 2, formality: 3, added: new Date(s.at).toISOString(), original, from: s.from, todo, by: me, ...(todo.length < 3 && { check: ['type'] }) }, { photos: { [original]: jpeg }, stash: s.id });
    } catch (e) {
      if (/quota/i.test(e?.name)) { ended(key); throw e; }
      console.warn('unreadable', s.label, e); await store.stash({ id: s.id, at: s.at, label: s.label, bad: true }); bad.push({ ...s, bad: true });
    }
    ended(key);
  }

  const save = (id, original, fn, photos) => store.edit('items', id, now => { // the piece may have been changed, removed or given another photo meanwhile
    if (!now || now.hidden) return null;
    if (now.original !== original) return now.todo ? tidy({ ...now, todo: undefined }) : null;
    return tidy(fn(now));
  }, { photos });
  const picture = async i => { const blob = await store.photoBlob(i.original); if (!blob) throw Object.assign(new Error('photo not here'), { code: 'offline' }); return blob; };

  const STEP = {
    async details(id, i) {
      const t = await tagPhoto(await picture(i)); if (!t.category) throw Object.assign(new Error('no type'), { code: 'type' });
      await save(id, i.original, now => {
        const next = { ...now, todo: without(now.todo, 'details'), check: without(now.check, 'type'), ...(t.profile && { profile: t.profile }) };
        if (now.known) return next;
        for (const k of ['name', 'brand', 'category', 'kind', 'pattern', 'warmth', 'formality', 'color']) if (t[k] != null && t[k] !== '') next[k] = t[k];
        if (t.color) next.read = t.color;
        return next;
      });
    },
    async cut(id, i) {
      const source = await readPhoto(await picture(i)), { mask } = await findGarment(source); await calm();
      const cut = compose(source, alphaFrom(mask, source.width, source.height));
      if (!cut) throw Object.assign(new Error('empty cutout'), { code: 'empty' });
      const tone = mainColor(cut), photo = crypto.randomUUID(); let old;
      const done = await save(id, i.original, now => { old = now.photo; return { ...now, photo, tone, color: now.known || now.read ? now.color : tone, todo: without(now.todo, 'cut'), check: without(now.check, 'cut') }; }, { [photo]: await toBlob(cut) });
      if (done?.photo === photo && old) await store.dropPhoto(old);
    },
    async shot(id, i) {
      const shot = await trimStudio(await studioShot(await picture(i), { category: i.category, name: i.name === NEW ? '' : i.name }), calm); if (!shot) throw Object.assign(new Error('empty shot'), { code: 'empty' });
      const photo = crypto.randomUUID(), off = colorOff(mainColor(shot), i.tone, i.read, i.pattern); let old;
      const done = await save(id, i.original, now => { old = now.photo; return { ...now, photo, todo: without(now.todo, 'shot'), check: off ? plus(without(now.check, 'shot'), 'color') : without(now.check, 'shot', 'color', 'cut') }; }, { [photo]: await toBlob(shot) });
      if (done?.photo === photo && old) await store.dropPhoto(old);
    },
  };
  const WHY = { details: 'type', cut: 'cut', shot: 'shot' };
  const give = (id, i, step) => save(id, i.original, now => ({ ...now, todo: without(now.todo, step), check: step === 'details' && now.known ? now.check : plus(now.check, WHY[step]) }));

  // Pieces get their details and cutout first, so the closet is usable early. A studio shot needs both: it is told what the piece is, and is compared with the photo.
  function next(net) {
    const can = all().filter(([, i]) => mine(i)), has = (i, s) => i.todo.includes(s), old = ([, a], [, b]) => String(a.added).localeCompare(String(b.added)), first = (s, test) => can.filter(([id, i]) => has(i, s) && !busy.has(`${s}/${id}`) && (!test || test(i))).sort(old)[0]; // details and cutout of one piece can run side by side
    if (!net) { const f = first('cut'); return f && [...f, 'cut']; }
    if (hold || !connected()) return null;
    const d = first('details'); if (d) return [...d, 'details'];
    const s = first('shot', i => !has(i, 'details') && !has(i, 'cut')); return s && [...s, 'shot'];
  }
  function pause(code) {
    const [ms, message] = WAIT[code]; hold = { message, code }; clearTimeout(timer);
    timer = setTimeout(() => { hold = null; run(); }, ms); say();
  }
  async function one(net) {
    const job = next(net); if (!job) return false;
    const [id, i, step] = job, key = `${step}/${id}`, n = tries.get(key) || 0; busy.add(key); active++;
    try {
      if (step === 'cut' && started(key) > 2) throw Object.assign(new Error('stopped the app twice'), { code: 'empty' });
      await STEP[step](id, i);
    } catch (e) {
      const code = e?.code; console.warn(step, code || e);
      if (/quota/i.test(e?.name)) { hold = { message: 'This phone is out of space. Free some up, then open Valet again.', code: 'full' }; clearTimeout(timer); }
      else if (WAIT[code]) pause(code);
      else if (['server', 'gemini', 'unreadable'].includes(code) && n + 1 < TRIES) { tries.set(key, n + 1); await new Promise(r => setTimeout(r, 1500 * 2 ** n)); }
      else await give(id, i, step).catch(console.error);
    }
    if (step === 'cut') ended(key);
    busy.delete(key); active--; if (!store.all('items').some(([k, x]) => k === id && x.todo?.length)) ready.add(id); say();
    return true;
  }
  // Without Gemini the steps that need it are handed to the user instead of waiting forever.
  async function settle() {
    if (wants()) return;
    for (const [id, i] of all()) if (mine(i) && i.todo.some(s => s !== 'cut')) await save(id, i.original, now => ({ ...now, todo: without(now.todo, 'details', 'shot'), check: now.todo?.includes('details') && !now.known ? plus(now.check, 'type') : now.check }));
  }

  async function work() {
    while (queue.length) { const s = queue[0]; await admit(s); queue = queue.filter(q => q.id !== s.id); say(); }
    await settle();
    const lane = async net => { for (;;) { if (await one(net)) continue; if (!active || net && hold) return; await new Promise(r => setTimeout(r, 120)); } }; // another lane may still make work for this one
    await Promise.all([lane(false), ...Array.from({ length: LANES }, () => lane(true))]);
  }
  async function run() {
    if (live || hold?.code === 'full') return;
    if (!left()) { most = 0; say(); return profiles(); }
    if (wants() && !connected() && !hold) pause('account');
    live = true; stayAwake(true);
    try {
      const go = async free => { if (free === null) { lock = 'taken'; return; } lock = null; await work(); };
      if (navigator.locks) await navigator.locks.request('valet-batch', { ifAvailable: true }, go); else await go(); // two open windows must not both do, and pay for, the same work
    } catch (e) { console.error(e); hold = /quota/i.test(e?.name) ? { message: 'This phone is out of space. Free some up, then open Valet again.', code: 'full' } : hold; if (!hold) timer = setTimeout(run, 5000); }
    live = false; stayAwake(false);
    if (lock === 'taken') { clearTimeout(timer); timer = setTimeout(() => look().then(run), 4000); return say(); }
    if (!left()) { most = 0; say(); if (ready.size) { const done = ready.size; ready = new Set(); onDone({ ...status(), done }); } profiles(); } else { say(); if (!hold) timer = setTimeout(run, 1000); }
  }
  // Pieces from before there were profiles get theirs quietly, one at a time, once nothing else is waiting. Any trouble ends it until next time.
  async function profiles() {
    if (plain || active || !connected()) return; active++;
    try {
      for (const [id, i] of all()) {
        if (i.profile || i.hidden || i.sample || i.todo || !(i.original || i.photo) || live) continue;
        const blob = await store.photoBlob(i.original || i.photo); if (!blob) continue;
        const { profile } = await tagPhoto(i.original ? blob : await smallJpeg(await readPhoto(blob), 1100)); if (!profile) { plain = true; break; } // the server doesn't write them yet
        await store.edit('items', id, now => now && !now.profile && now.original === i.original && now.photo === i.photo ? { ...now, profile } : null);
      }
    } catch (e) { plain = true; console.warn('profile', e?.code || e); }
    active--;
  }
  const wake = () => { if (hold && ['offline', 'account', 'busy'].includes(hold.code)) { clearTimeout(timer); hold = null; } run(); };

  // Keeps the screen on while there is work, because iPhones pause a web app when they lock.
  async function stayAwake(on) {
    try { if (on && !awake && document.visibilityState === 'visible') { awake = 'asking'; awake = await navigator.wakeLock?.request('screen') || null; awake?.addEventListener('release', () => { awake = null; }); if (!live && !saving) { awake?.release(); awake = null; } } else if (!on && awake?.release) { await awake.release(); awake = null; } } catch { awake = null; }
  }
  addEventListener('online', wake);
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') { if (live) stayAwake(true); wake(); } });

  return {
    status, add, wake,
    start: () => look().then(() => { say(); run(); }),
    // The user's answer to a piece that needed a look.
    accept: id => store.edit('items', id, now => now && tidy({ ...now, check: undefined })),
    again(id) { // everything that went wrong once more, by this phone
      for (const s of ['details', 'cut', 'shot']) tries.delete(`${s}/${id}`), ended(`${s}/${id}`);
      return store.edit('items', id, now => {
        if (!now?.original) return null;
        const c = now.check || [], gemini = wants(), need = { details: gemini && c.includes('type'), cut: !now.photo || c.includes('cut'), shot: gemini && c.some(x => x !== 'type') };
        return tidy({ ...now, todo: Object.keys(need).filter(k => need[k] || now.todo?.includes(k)), by: me, check: without(now.check, 'cut', 'shot', 'color') });
      }).then(wake);
    },
    cutout: id => store.edit('items', id, now => now?.original ? tidy({ ...now, todo: ['cut'], by: me, check: without(now.check, 'color', 'shot') }) : null).then(wake),
    async dismiss(id) { await store.unstash(id); bad = bad.filter(b => b.id !== id); say(); },
  };
}
