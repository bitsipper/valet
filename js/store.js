// Keeps the closet. On the hosted site: this phone (IndexedDB). In the Claude preview: the page's private storage.
const COLLECTIONS = ['items', 'wears', 'trips', 'settings'];
const within = (p, ms) => Promise.race([p, new Promise(r => setTimeout(r, ms, null))]);

function openLocal() {
  return new Promise((resolve, reject) => {
    const r = indexedDB.open('valet', 1);
    r.onupgradeneeded = () => [...COLLECTIONS, 'photos'].forEach(n => r.result.createObjectStore(n));
    r.onsuccess = () => resolve(r.result); r.onerror = () => reject(r.error);
  });
}

export async function openStore(onChange) {
  if (window.claude?.use) {
    const [db, assets] = await within(Promise.all([window.claude.use('db'), window.claude.use('assets')]), 15000) || [];
    if (db) return cloud(db, assets, onChange);
  }
  try { return await local(await openLocal(), onChange); } catch (e) { return memory(onChange); }
}

async function cloud(db, assets, onChange) {
  await Promise.all(COLLECTIONS.map(name => new Promise(done => {
    const timer = setTimeout(done, 10000);
    db.collection(name).onSnapshot(snap => {
      clearTimeout(timer);
      onChange(name, new Map(snap.docs.map(d => [d.id, d.data()])));
      done();
    }, () => { clearTimeout(timer); done(); });
  })));
  return {
    kind: 'claude', canPhoto: !!assets,
    set: (name, id, data) => db.doc(`${name}/${id}`).set(data),
    remove: (name, id) => db.doc(`${name}/${id}`).delete(),
    async savePhoto(blob) { return (await assets.upload(blob)).id; },
    async dropPhoto(id) { try { await assets.delete(id); } catch { /* already gone */ } },
    photoUrl: async id => '/_blob/' + id,
  };
}

function wrap(maps, onChange, kind, write, erase, photo) {
  const push = name => onChange(name, new Map(maps[name]));
  const urls = new Map();
  COLLECTIONS.forEach(push);
  return {
    kind, canPhoto: true,
    async set(name, id, data) { await write(name, id, data); maps[name].set(id, data); push(name); },
    async remove(name, id) { await erase(name, id); maps[name].delete(id); push(name); },
    async savePhoto(blob) { const id = crypto.randomUUID(); await write('photos', id, blob); return id; },
    async dropPhoto(id) { await erase('photos', id); URL.revokeObjectURL(urls.get(id)); urls.delete(id); },
    async photoUrl(id) { if (!urls.has(id)) { const b = await photo(id); urls.set(id, b ? URL.createObjectURL(b) : ''); } return urls.get(id); },
    photoBlob: photo,
  };
}

async function local(idb, onChange) {
  const run = (name, mode, fn) => new Promise((resolve, reject) => { const t = idb.transaction(name, mode), r = fn(t.objectStore(name)); t.oncomplete = () => resolve(r.result); t.onerror = () => reject(t.error); t.onabort = () => reject(t.error); });
  const maps = {};
  for (const n of COLLECTIONS) { const [k, v] = [await run(n, 'readonly', s => s.getAllKeys()), await run(n, 'readonly', s => s.getAll())]; maps[n] = new Map(k.map((id, i) => [id, v[i]])); }
  navigator.storage?.persist?.().catch(() => {});
  return wrap(maps, onChange, 'device', (n, id, d) => run(n, 'readwrite', s => s.put(d, id)), (n, id) => run(n, 'readwrite', s => s.delete(id)), id => run('photos', 'readonly', s => s.get(id)));
}

function memory(onChange) {
  const photos = new Map(), maps = Object.fromEntries(COLLECTIONS.map(n => [n, new Map()]));
  return wrap(maps, onChange, 'memory', async (n, id, d) => { if (n === 'photos') photos.set(id, d); }, async (n, id) => { if (n === 'photos') photos.delete(id); }, async id => photos.get(id));
}
