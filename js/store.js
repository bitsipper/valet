// Keeps the closet on this phone, in IndexedDB. Every change also leaves a note in the outbox, in the same
// transaction, so js/sync.js can send it to the owner's account later. Nothing here talks to the network.
import { smallOf } from './pick.js';
import { holding } from './habits.js';
import { joined } from './laundry.js';
const COLLECTIONS = ['items', 'wears', 'trips', 'settings'];
// Records that nobody waits for: what happened on Today (js/days.js). They go up last, and never count as unsaved. They are kept inside `meta`, as
// 'days/<id>', and not in a store of their own, because that would need another upgrade of the phone's database. Nothing can be lost that way, and an
// older version of the app doesn't see them. Only the last RECENT are in memory, or a few years of mornings would slow every start.
const QUIET = ['days'], EVERY = [...COLLECTIONS, ...QUIET], RECENT = 14;
// 'grids/<photo>', also inside `meta`: smaller copies of pictures for screens that show many at once (js/batch.js makes them). Kept apart from `photos`, because
// they never go to the account or into a backup. Each phone makes its own. Empty when the picture itself is small enough.
const INSIDE = [...QUIET, 'grids'];
// outbox: 'items/<id>' and friends for a changed record, 'photos/<id>' for a photo to upload, 'drops/<id>' for one that may be unused.
// meta: 'cloud' holds the account this closet belongs to and how far it has read. 'stash/<id>' and 'bytes/<id>' hold chosen photos
// that aren't pieces yet (js/batch.js). Those never leave this phone. 'days/<id>': see QUIET.
const STORES = [...COLLECTIONS, 'photos', 'outbox', 'meta'];
const GRACE = 10000; // Undo lasts about 6 seconds, so an unused photo is kept a little longer than that
export const photosOf = r => r && !r.hidden ? [r.photo, r.original].filter(Boolean) : [];
const split = key => { const i = key.indexOf('/'); return [key.slice(0, i), key.slice(i + 1)]; };
const note = () => ({ n: crypto.randomUUID(), at: Date.now() });
// The cloud returns keys in its own order, so compare without it.
const plain = v => JSON.stringify(v, (k, x) => x && typeof x === 'object' && !Array.isArray(x) ? Object.fromEntries(Object.entries(x).sort(([a], [b]) => a < b ? -1 : 1)) : x);
const same = (a, b) => plain(a) === plain(b);
// Clearing the habits on one phone isn't undone by another that hadn't heard of it.
const unmoved = (kind, id, data, other) => kind === 'settings' && id === 'habits' && data?.value && other?.value ? { ...data, value: holding(data.value, other.value) } : data;

function openLocal(onBlocked) {
  return new Promise((resolve, reject) => {
    const r = indexedDB.open('valet', 2);
    r.onupgradeneeded = e => {
      if (e.oldVersion < 1) return STORES.forEach(n => r.result.createObjectStore(n));
      const out = r.result.createObjectStore('outbox'); r.result.createObjectStore('meta');
      // Everything saved before there was an outbox still has to reach the account once.
      for (const n of [...COLLECTIONS, 'photos']) r.transaction.objectStore(n).getAllKeys().onsuccess = k => k.target.result.forEach(id => out.put(note(), `${n}/${id}`));
    };
    r.onblocked = () => onBlocked?.(); // an old tab is open. This finishes by itself once that one closes.
    r.onsuccess = () => { const db = r.result; db.onversionchange = () => db.close(); resolve(db); };
    r.onerror = () => reject(r.error);
  });
}

export async function openStore(onChange, { onBlocked } = {}) {
  try { return await build(device(await openLocal(onBlocked)), 'device', onChange); } catch (e) { console.error(e); return build(memory(), 'memory', onChange); }
}

const ask = r => new Promise((ok, no) => { r.onsuccess = () => ok(r.result); r.onerror = () => no(r.error); });
function device(idb) {
  navigator.storage?.persist?.().catch(() => {});
  return async (names, mode, fn) => {
    let t; names = [...new Set(names.map(n => INSIDE.includes(n) ? 'meta' : n))];
    try { t = idb.transaction(names, mode); }
    catch (e) { if (e.name !== 'InvalidStateError') throw e; idb = await openLocal(); t = idb.transaction(names, mode); } // iOS can drop the connection in the background
    const done = new Promise((ok, no) => { t.oncomplete = ok; t.onabort = () => no(t.error || new Error('Storage stopped')); });
    done.catch(() => {});
    let out;
    try {
      out = await fn(n => {
        const inside = INSIDE.includes(n), s = t.objectStore(inside ? 'meta' : n), full = id => inside ? `${n}/${id}` : id, range = inside ? IDBKeyRange.bound(`${n}/`, `${n}0`, false, true) : undefined; // '0' comes right after '/'
        return { get: id => ask(s.get(full(id))), has: async id => await ask(s.count(full(id))) > 0, keys: async () => { const k = await ask(s.getAllKeys(range)); return inside ? k.map(x => split(x)[1]) : k; }, all: () => ask(s.getAll(range)), put: (id, v) => ask(s.put(v, full(id))), delete: id => ask(s.delete(full(id))) };
      });
    } catch (e) { try { t.abort(); } catch { /* already over */ } throw e; }
    await done;
    return out;
  };
}
function memory() {
  const maps = Object.fromEntries([...STORES, ...INSIDE].map(n => [n, new Map()]));
  let turn = Promise.resolve();
  return (names, mode, fn) => turn = turn.catch(() => {}).then(() => fn(n => { const m = maps[n]; return { get: async id => m.get(id), has: async id => m.has(id), keys: async () => [...m.keys()], all: async () => [...m.values()], put: async (id, v) => { m.set(id, v); }, delete: async id => { m.delete(id); } }; }));
}

async function build(tx, kind, onChange) {
  const maps = {}, urls = new Map(), loose = new Map(); // loose: photos this phone has no room to keep
  let wanting; const grids = new Map(); // the address of each picture's smaller copy
  const push = name => { onChange(name, new Map(maps[name])); if (name === 'items') wanting?.(); };
  const every = async s => { const [k, v] = await Promise.all([s.keys(), s.all()]); return k.map((id, i) => [id, v[i]]); }, recent = async s => Promise.all((await s.keys()).sort().slice(-RECENT).map(async id => [id, await s.get(id)]));
  const load = names => tx(names, 'readonly', async at => { for (const n of names) maps[n] = new Map(await (QUIET.includes(n) ? recent : every)(at(n))); });
  let hooks = {}, arrived; const held = new Set(); // photos that Undo may still bring back
  const others = kind === 'device' && typeof BroadcastChannel === 'function' ? new BroadcastChannel('valet') : null;
  const tell = names => { try { others?.postMessage(names); } catch { /* closing */ } };
  if (others) others.onmessage = e => load(e.data).then(() => e.data.forEach(push)).catch(() => {});
  await load(EVERY);
  for (const n of EVERY) if (maps[n].size || !QUIET.includes(n)) push(n);
  const copies = tx(['photos', 'grids'], 'readonly', async at => { const have = new Set(await at('photos').keys()); return (await every(at('grids'))).map(([id, blob]) => [id, blob, have.has(id)]); })
    .then(l => { for (const [id, blob, here] of l) if (here) copy(id, blob); const old = l.filter(x => !x[2]); if (old.length) return tx(['grids'], 'readwrite', async at => { for (const [id] of old) await at('grids').delete(id); }); }).catch(() => {}); // an older version of the app leaves copies behind. Nothing at the start waits for this

  async function change(name, id, data) {
    await tx([name, 'outbox'], 'readwrite', async at => {
      const before = name === 'items' ? photosOf(await at(name).get(id)) : [], out = at('outbox');
      await (data === undefined ? at(name).delete(id) : at(name).put(id, data));
      await out.put(`${name}/${id}`, note());
      const kept = name === 'items' ? photosOf(data) : [];
      for (const p of before) if (!kept.includes(p)) await out.put(`drops/${p}`, note());
    });
    data === undefined ? maps[name].delete(id) : maps[name].set(id, data);
    push(name); tell([name]); hooks.changed?.(!QUIET.includes(name));
  }
  // Changes a record from what is saved at that moment, so work that took a while can't undo what happened meanwhile. `fn` returns
  // the new record, or nothing to leave it alone. New photos, and the end of a stashed photo, are part of the same step.
  async function edit(name, id, fn, { photos = {}, stash } = {}) {
    let data;
    await tx([name, 'photos', 'outbox', 'meta'], 'readwrite', async at => {
      const now = await at(name).get(id), out = at('outbox'); data = fn(now);
      if (stash) { await at('meta').delete(`stash/${stash}`); await at('meta').delete(`bytes/${stash}`); }
      if (!data) return;
      const kept = name === 'items' ? photosOf(data) : [];
      for (const p in photos) if (kept.includes(p)) { await at('photos').put(p, photos[p]); await out.put(`photos/${p}`, note()); }
      await at(name).put(id, data); await out.put(`${name}/${id}`, note());
      for (const p of name === 'items' ? photosOf(now) : []) if (!kept.includes(p)) await out.put(`drops/${p}`, note());
    });
    if (data) { maps[name].set(id, data); push(name); tell([name]); hooks.changed?.(!QUIET.includes(name)); }
    return data;
  }
  const local = id => tx(['photos'], 'readonly', at => at('photos').get(id)).then(b => b || loose.get(id));
  const forget = id => { urls.get(id)?.then?.(u => URL.revokeObjectURL(u)); urls.delete(id); loose.delete(id); if (grids.get(id)) URL.revokeObjectURL(grids.get(id)); grids.delete(id); };
  const copy = (id, blob) => { if (!grids.has(id)) grids.set(id, blob ? URL.createObjectURL(blob) : ''); };
  const wipe = async (at, photo) => { for (const id of [photo, smallOf(photo)]) { await at('photos').delete(id); await at('outbox').delete(`photos/${id}`); } await at('grids').delete(photo); }; // every place that takes a picture away goes through here

  return {
    kind,
    set: change, edit,
    all: name => [...maps[name]],
    every: name => tx([name], 'readonly', at => every(at(name))), // from storage, for a backup
    stash: (s, bytes) => tx(['meta'], 'readwrite', async at => { if (bytes) await at('meta').put(`bytes/${s.id}`, bytes); await at('meta').put(`stash/${s.id}`, s); }),
    stashed: () => tx(['meta'], 'readonly', async at => Promise.all((await at('meta').keys()).filter(k => k.startsWith('stash/')).map(k => at('meta').get(k)))),
    stashBytes: id => tx(['meta'], 'readonly', at => at('meta').get(`bytes/${id}`)),
    unstash: id => tx(['meta'], 'readwrite', async at => { await at('meta').delete(`stash/${id}`); await at('meta').delete(`bytes/${id}`); }),
    remove: (name, id) => change(name, id, undefined),
    async savePhoto(blob) {
      const id = crypto.randomUUID();
      await tx(['photos', 'outbox'], 'readwrite', async at => { await at('photos').put(id, blob); await at('outbox').put(`photos/${id}`, note()); });
      return id;
    },
    async dropPhoto(id) {
      await tx(['photos', 'outbox', 'grids'], 'readwrite', async at => { await wipe(at, id); await at('outbox').put(`drops/${id}`, { ...note(), at: 0 }); });
      forget(id); hooks.changed?.(false);
    },
    // The small copy of a picture. The server looks at it, this phone never shows it, so only the phone that makes it has one.
    hasSmall: photo => tx(['photos'], 'readonly', at => at('photos').has(smallOf(photo))),
    async saveSmall(photo, blob) {
      const id = smallOf(photo);
      await tx(['items', 'photos', 'outbox'], 'readwrite', async at => { if (!(await at('items').all()).some(i => photosOf(i).includes(photo))) return; await at('photos').put(id, blob); await at('outbox').put(`photos/${id}`, note()); });
      hooks.changed?.(false);
    },
    // The address of a picture's smaller copy for a grid, or '' while there is none. Then the picture itself is shown.
    grid: photo => grids.get(photo) || '',
    onWant(fn) { wanting = fn; }, // called when pieces changed, so some may be without a copy
    // Pictures on this phone that still need one.
    async wanted() {
      await copies; const list = [...maps.items.values()].filter(i => i.photo && !i.hidden && !grids.has(i.photo)).map(i => i.photo); if (!list.length) return list;
      return tx(['photos'], 'readonly', async at => { const have = new Set(await at('photos').keys()); return list.filter(p => have.has(p)); });
    },
    async saveGrid(photo, blob) { if (await tx(['photos', 'grids'], 'readwrite', async at => await at('photos').has(photo) && (await at('grids').put(photo, blob || ''), true))) copy(photo, blob); }, // the picture may be gone by now
    hold: ids => ids.forEach(id => held.add(id)),
    release: ids => ids.forEach(id => held.delete(id)),
    // Never waits for the network. A photo that isn't here gives '' now, is asked for, and onChange('items') follows when it lands.
    photoUrl(id) {
      if (urls.has(id)) return urls.get(id);
      const url = local(id).then(b => { if (b) return URL.createObjectURL(b); urls.delete(id); hooks.want?.(id); return ''; }, e => { urls.delete(id); throw e; });
      urls.set(id, url);
      return url;
    },
    // Waits for the download when the photo isn't here. Undefined when it can't be had right now, or an error that says why if `why` is set.
    async photoBlob(id, why) { return await local(id) || await hooks.fetch?.(id)?.catch(e => { if (why && e?.code !== 'missing') throw e; }); },
    linked: () => !!hooks.fetch, // whether photos can be asked for yet

    // For js/sync.js only.
    cloud: {
      hook(h) { hooks = h; },
      meta: () => tx(['meta'], 'readonly', at => at('meta').get('cloud')),
      // Ties this closet to an account. `again` sends everything once more, for an account that was made anew.
      claim: (user, email, again) => tx(STORES, 'readwrite', async at => {
        const meta = { user, email, cursor: 0, first: true, at: null };
        await at('meta').put('cloud', meta);
        if (again) for (const n of [...EVERY, 'photos']) for (const id of await at(n).keys()) await at('outbox').put(`${n}/${id}`, note());
        return meta;
      }),
      mark: patch => tx(['meta'], 'readwrite', async at => at('meta').put('cloud', { ...await at('meta').get('cloud'), ...patch })),
      waiting: () => tx(['outbox'], 'readonly', async at => (await at('outbox').keys()).filter(k => COLLECTIONS.includes(split(k)[0])).length),
      // Changed records with their current data, and the photos each one still has to upload. `quiet` gives those that nobody waits for.
      pending: quiet => tx([...EVERY, 'outbox'], 'readonly', async at => {
        const out = at('outbox'), [keys, notes] = await Promise.all([out.keys(), out.all()]), n = new Map(keys.map((k, i) => [k, notes[i].n]));
        return Promise.all(keys.filter(k => (quiet ? QUIET : COLLECTIONS).includes(split(k)[0])).map(async key => {
          const [kind, id] = split(key), data = await at(kind).get(id);
          return { key, n: n.get(key), kind, id, data, photos: (kind === 'items' ? photosOf(data) : []).filter(p => n.has(`photos/${p}`)).map(p => ({ id: p, key: `photos/${p}`, n: n.get(`photos/${p}`) })) };
        }));
      }),
      blob: local,
      // Small copies that still have to go up. They belong to no record, so nothing waits for them.
      smalls: () => tx(['outbox'], 'readonly', async at => { const out = at('outbox'), keys = (await out.keys()).filter(k => k.startsWith('photos/') && k.endsWith(smallOf(''))); return Promise.all(keys.map(async key => ({ id: split(key)[1], key, n: (await out.get(key)).n }))); }),
      // Clears notes that were sent, except where something changed again in the meantime.
      settle: sent => tx(['outbox'], 'readwrite', async at => { for (const { key, n } of sent) if ((await at('outbox').get(key))?.n === n) await at('outbox').delete(key); }),

      // Takes in one page from the cloud, with the new cursor, in one transaction. A record with a change waiting here is left alone.
      async apply(rows, patch, first) {
        const touched = new Set(), unused = [];
        const changes = await tx([...EVERY, 'photos', 'outbox', 'meta'], 'readwrite', async at => {
          const out = at('outbox'), changes = [];
          const put = async (kind, id, data) => { await (data === undefined ? at(kind).delete(id) : at(kind).put(id, data)); changes.push([kind, id, data]); touched.add(kind); };
          for (const { kind, id, data, deleted } of rows) {
            if (!EVERY.includes(kind)) continue; // from a newer version
            const mine = await at(kind).get(id), key = `${kind}/${id}`;
            if (await out.has(key)) {
              // The first time, this phone's settings are mostly defaults, so the account's own win.
              if (first && kind === 'settings' && data) { const both = unmoved(kind, id, { ...mine, ...data }, mine); if (!same(mine, both)) await put(kind, id, both); if (same(both, data)) await out.delete(key); }
              else { const now = kind === 'settings' && id === 'laundry' && mine?.value && data?.value ? { ...mine, value: joined(mine.value, data.value) } : unmoved(kind, id, mine, data); if (!same(now, mine)) await put(kind, id, now); }
              // An answer to "Did you wear this?" never replaces what was really logged that day.
              if (kind === 'wears' && mine?.late && data) { await put(kind, id, data); await out.delete(key); }
              // This phone's version goes up instead. The other one may already have cleared these photos from the cloud, so send them again.
              if (kind === 'items' && mine) {
                const now = { ...mine };
                for (const k of ['photo', 'original']) if (mine[k] && mine[k] !== data?.[k]) {
                  if (await at('photos').has(mine[k])) await out.put(`photos/${mine[k]}`, note());
                  else if (data?.[k]) now[k] = data[k];
                }
                if (!same(now, mine)) await put(kind, id, now);
              }
              continue;
            }
            if (deleted) { if (mine !== undefined) await put(kind, id, undefined); } else { const now = unmoved(kind, id, data, mine); if (!same(mine, now)) await put(kind, id, now); if (!same(now, data)) await out.put(key, note()); }
            if (kind === 'items') for (const p of photosOf(mine)) if (!photosOf(data).includes(p)) { await wipe(at, p); unused.push(p); }
          }
          await at('meta').put('cloud', { ...await at('meta').get('cloud'), ...patch });
          return changes;
        });
        for (const [kind, id, data] of changes) data === undefined ? maps[kind].delete(id) : maps[kind].set(id, data);
        unused.forEach(forget);
        touched.forEach(push);
        if (touched.size) tell([...touched]);
      },

      // Photos nothing uses any more, once every record change has been confirmed. `next` is how long until another may be ready.
      drops: () => tx(['items', 'outbox'], 'readwrite', async at => {
        const out = at('outbox'), keys = await out.keys(), due = []; let next = 0;
        if (keys.some(k => COLLECTIONS.includes(split(k)[0]))) return { due, next };
        const used = new Set((await at('items').all()).flatMap(photosOf));
        for (const key of keys) {
          const [kind, id] = split(key); if (kind !== 'drops') continue;
          if (held.has(id)) { next = Math.min(next || GRACE, GRACE); continue; }
          const left = (await out.get(key)).at + GRACE - Date.now();
          if (left > 0) next = Math.min(next || left, left); else if (used.has(id)) await out.delete(key); else due.push(id);
        }
        return { due, next };
      }),
      async dropped(ids) {
        await tx(['photos', 'outbox', 'grids'], 'readwrite', async at => { for (const id of ids) { await wipe(at, id); await at('outbox').delete(`drops/${id}`); } });
        ids.forEach(forget);
      },

      // Photos the closet uses that aren't on this phone, the ones on screen before the originals.
      missing: () => tx(['items', 'photos'], 'readonly', async at => {
        const have = new Set(await at('photos').keys()), items = (await at('items').all()).filter(i => photosOf(i).length);
        return [...new Set([...items.map(i => i.photo), ...items.map(i => i.original)])].filter(p => p && !have.has(p) && !loose.has(p));
      }),
      // False when the phone is out of space. The photo still shows until the app is closed.
      async keep(id, blob) {
        let kept = true;
        if (![...maps.items.values()].some(i => photosOf(i).includes(id))) return kept; // removed while it was downloading
        try { await tx(['photos'], 'readwrite', at => at('photos').put(id, blob)); } catch { kept = false; loose.set(id, blob); }
        clearTimeout(arrived); arrived = setTimeout(() => push('items'), 250);
        return kept;
      },
    },
  };
}
