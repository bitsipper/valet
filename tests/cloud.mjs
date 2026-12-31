// A stand-in for the owner's Supabase project, in memory: sign-in, the records table, the photos bucket and the function's
// 'account' action (which runs the real accounts.ts). Nothing here reaches the network.
//   const cloud = makeCloud({ code: 'TEST-CODE' });
//   await cloud.attach(context);                       a Playwright context or page, every request to the project lands here
//   cloud.addOwner('me@example.com', 'password123');   skips the 'account' action
//   cloud.fail('offline');                             until cloud.fix(). Modes: 'offline', 'lost' (done, but the answer never arrives),
//                                                      'page' (a Wi-Fi sign-in page), 'slow', or a status such as 500, 429, 401
//   cloud.fail('lost', { match: /records/, method: 'POST', times: 1 });
//   cloud.live('items')                                Map of id to data, without removed ones. Also cloud.records, cloud.photos, cloud.log
//   cloud.stylist.answer = clothes => ({ work: [...] }) what the model says to the real pick.ts. `clothes` are the numbered pieces it was given.
//                                                      cloud.stylist.asked holds every prompt, .sky the forecast, .now the server's clock
//   cloud.ring()                                       the alarm clock in the database
//   cloud.actions.tag = async body => ({ ... })        answers for the function's other actions
import { randomUUID, createHash } from 'node:crypto';
import { openAccount, memberFrom } from '../supabase/functions/valet/accounts.ts';
import { morningPick, draftStyle } from '../supabase/functions/valet/pick.ts';
export const PROJECT = 'https://tojmshajldcwlxrvjqeg.supabase.co';
const hash = s => createHash('sha256').update(s).digest('hex');
const cors = { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*, authorization, apikey, content-type, prefer, x-upsert, x-valet-code, cache-control', 'access-control-allow-methods': '*', 'access-control-max-age': '0' };
const KINDS = ['items', 'wears', 'trips', 'settings', 'days'];

export function makeCloud({ code = 'TEST-CODE', life = 3600, kinds = KINDS } = {}) { // `kinds`: what the check in the database lets in
  const users = new Map(), sessions = new Map(), tokens = new Map(), records = new Map(), photos = new Map(), log = [];
  let owner = null, seq = 0, faults = [];
  const clean = s => String(s).toUpperCase().replace(/[^A-Z0-9]/g, '');
  const byEmail = email => [...users.values()].find(u => u.email === email);
  const endSessions = id => { for (const [k, s] of sessions) if (s.user === id) sessions.delete(k); };
  const userOf = token => { const t = tokens.get(token); return t && sessions.has(t.session) && t.until > Date.now() ? users.get(t.user) : null; };

  // The parts of supabase-js that accounts.ts uses.
  const err = (status, code, message = code) => ({ status, code, message });
  const db = {
    auth: {
      getUser: async token => userOf(token) ? { data: { user: userOf(token) }, error: null } : { data: { user: null }, error: err(403, 'bad_jwt') },
      admin: {
        createUser: async a => { if (byEmail(a.email)) return { data: { user: null }, error: err(422, 'email_exists') }; const u = { id: randomUUID(), email: a.email, password: hash(a.password), app_metadata: a.app_metadata || {} }; users.set(u.id, u); return { data: { user: u }, error: null }; },
        getUserById: async id => ({ data: { user: users.get(id) || null }, error: null }),
        updateUserById: async (id, a) => { const u = users.get(id); if (a.password) { u.password = hash(a.password); endSessions(id); } return { data: { user: u }, error: null }; },
        deleteUser: async id => { users.delete(id); endSessions(id); return { data: {}, error: null }; },
      },
    },
    rpc: (name, a) => ({ maybeSingle: async () => { const u = byEmail(a.p_email); return { data: u ? { id: u.id, ours: u.app_metadata.valet === 'owner' } : null, error: null }; } }),
    from: () => {
      const q = { id: null, select: () => q, eq: (k, v) => { q.id = v; return q; }, maybeSingle: async () => ({ data: owner && (!q.id || q.id === owner) ? { user_id: owner } : null, error: null }), insert: async ({ user_id }) => { if (owner) return { error: err(409, '23505') }; owner = user_id; return { error: null }; } };
      return q;
    },
  };

  function startSession(user) { const id = randomUUID(); sessions.set(id, { user: user.id, refresh: null, parent: null }); return issue(id, user); }
  function issue(id, user) {
    const s = sessions.get(id), access = `aa.${randomUUID()}.bb`, refresh = randomUUID();
    tokens.set(access, { session: id, user: user.id, until: Date.now() + life * 1000 }); if (s.parent) (s.old ||= []).push(s.parent); s.parent = s.refresh; s.refresh = refresh; s.access = access;
    return { access_token: access, refresh_token: refresh, token_type: 'bearer', expires_in: life, expires_at: Math.floor(Date.now() / 1000) + life, user: { id: user.id, email: user.email } };
  }
  const json = (status, body) => ({ status, type: 'application/json', body: body === undefined ? '' : JSON.stringify(body) });
  const no = (status, error_code, msg = error_code) => json(status, { code: status, error_code, msg });

  function auth(path, url, body, token) {
    if (path === 'token' && url.searchParams.get('grant_type') === 'password') { const u = byEmail(body.email); return u && u.password === hash(body.password) ? json(200, startSession(u)) : no(400, 'invalid_credentials', 'Invalid login credentials'); }
    if (path === 'token') {
      for (const [id, s] of sessions) {
        if (s.refresh === body.refresh_token) return json(200, issue(id, users.get(s.user)));
        if (s.parent && s.parent === body.refresh_token) return json(200, { access_token: s.access, refresh_token: s.refresh, expires_in: life, user: { id: s.user, email: users.get(s.user).email } }); // the answer was lost last time
        if (s.old?.includes(body.refresh_token)) { sessions.delete(id); return no(400, 'refresh_token_already_used', 'Invalid Refresh Token: Already Used'); }
      }
      return no(400, 'refresh_token_not_found', 'Invalid Refresh Token: Refresh Token Not Found');
    }
    if (path === 'logout') { const t = tokens.get(token); if (t) sessions.delete(t.session); return json(204); }
    if (path === 'signup') { if (byEmail(body.email)) return no(422, 'user_already_exists'); const u = { id: randomUUID(), email: body.email, password: hash(body.password), app_metadata: {} }; users.set(u.id, u); return json(200, startSession(u)); }
    return no(404, 'not_found');
  }
  function rest(method, url, body, user) {
    if (!user) return json(401, { code: 'PGRST301', message: 'JWT expired' });
    if (method === 'GET') {
      const from = Number(url.searchParams.get('seq').slice(3)), who = url.searchParams.get('user_id').slice(3), limit = Number(url.searchParams.get('limit'));
      const rows = user.id === owner && who === owner ? [...records.values()].filter(r => r.seq > from).sort((a, b) => a.seq - b.seq).slice(0, limit) : [];
      return json(200, rows.map(({ kind, id, data, deleted, seq }) => ({ kind, id, data, deleted, seq })));
    }
    if (body.some(r => r.user_id !== user.id) || user.id !== owner) return json(403, { code: '42501', message: 'new row violates row-level security policy for table "records"' });
    if (body.some(r => !kinds.includes(r.kind) || !r.id || r.id.length > 100 || r.deleted !== (r.data === null) || JSON.stringify(r.data).length > 100000)) return json(400, { code: '23514', message: 'new row violates check constraint' });
    for (const r of body) records.set(`${r.kind}/${r.id}`, { ...r, seq: ++seq });
    return json(201);
  }
  function storage(method, path, raw, headers, user) {
    const refuse = (statusCode, message) => json(400, { statusCode: String(statusCode), error: message, message });
    if (!user) return refuse(403, '"exp" claim timestamp check failed');
    if (method === 'DELETE') { const { prefixes } = JSON.parse(raw); const gone = prefixes.filter(p => user.id === owner && p.startsWith(`${owner}/`) && photos.delete(p)); return json(200, gone.map(name => ({ name }))); }
    const mine = user.id === owner && path.startsWith(`${owner}/`);
    if (method === 'GET') return mine && photos.has(path) ? { status: 200, type: photos.get(path).type, body: photos.get(path).body } : refuse(404, 'Object not found');
    if (!mine) return refuse(403, 'new row violates row-level security policy');
    if (raw.length > 10485760) return refuse(413, 'The object exceeded the maximum allowed size');
    if (!/^image\/(webp|png|jpeg|avif|gif)$/.test(headers['content-type'])) return refuse(415, 'mime type not supported');
    photos.set(path, { type: headers['content-type'], body: raw });
    return json(200, { Key: `photos/${path}`, Id: randomUUID() });
  }
  async function functions(headers, body) {
    try {
      if (body.action === 'account') { if (clean(headers['x-valet-code'] || '') !== clean(code)) throw Object.assign(new Error('That access code isn’t right.'), { status: 401, code: 'code' }); return json(200, await openAccount(db, body)); }
      if (clean(headers['x-valet-code'] || '') !== clean(code) && !await memberFrom(new Request(PROJECT, { headers: { authorization: headers.authorization || '' } }), db)) throw Object.assign(new Error('Sign in to use this.'), { status: 401, code: 'code' });
      if (!self.actions[body.action]) throw Object.assign(new Error('Unknown action.'), { status: 400, code: 'action' });
      const out = await self.actions[body.action](body);
      return Buffer.isBuffer(out) ? { status: 200, type: 'image/png', body: out } : json(200, out);
    } catch (e) { return json(e.status || 500, { code: e.code || 'server', message: e.message }); }
  }

  async function answer(route) {
    const req = route.request(), url = new URL(req.url()), method = req.method(), headers = req.headers(), raw = req.postDataBuffer() || Buffer.alloc(0);
    const send = r => route.fulfill({ status: r.status, headers: { ...cors, 'content-type': r.type }, body: r.body });
    if (method === 'OPTIONS') return route.fulfill({ status: 204, headers: cors });
    const line = `${method} ${url.pathname}${url.search}`;
    log.push(line);
    const fault = faults.find(f => f.left > 0 && (!f.match || f.match.test(line)) && (!f.method || f.method === method));
    if (fault) {
      fault.left--;
      if (fault.mode === 'offline') return route.abort('internetdisconnected');
      if (fault.mode === 'page') return send({ status: 200, type: 'text/html', body: '<title>Hotel Wi-Fi</title>' });
      if (fault.mode === 'slow') await new Promise(r => setTimeout(r, fault.ms));
      if (typeof fault.mode === 'number') return send(json(fault.mode, { code: fault.mode, message: 'Broken on purpose' }));
    }
    const token = headers.authorization?.replace(/^Bearer /, ''), user = userOf(token), [, area, , ...rest_] = url.pathname.split('/'), path = decodeURIComponent(rest_.join('/'));
    const body = () => raw.length ? JSON.parse(raw.toString()) : {};
    const out = area === 'auth' ? auth(path, url, body(), token) : area === 'rest' ? rest(method, url, method === 'GET' ? null : body(), user)
      : area === 'storage' ? storage(method, path.replace(/^object\/photos\/?/, ''), raw, headers, user) : await functions(headers, body());
    if (fault?.mode === 'lost') return route.abort('connectionreset');
    await send(out).catch(() => {}); // the page may be gone
  }

  const stylist = { asked: [], tries: new Map(), busy: new Set(), sky: { temp: 38, rain: 0, before: 38 }, now: null, answer: () => ({}) };
  const deps = () => ({
    now: stylist.now ? new Date(stylist.now) : new Date(),
    rows: async since => [...records.values()].filter(r => !r.deleted && (r.kind !== 'wears' || r.id >= since)).map(({ kind, id, data }) => ({ kind, id, data: structuredClone(data) })),
    picture: async id => photos.get(`${owner}/${id}`)?.body.toString('base64') || null,
    weather: async () => { if (!stylist.sky) throw new Error('no forecast'); return stylist.sky; },
    claim: async (day, most) => { const n = stylist.tries.get(day) || 0; if (n >= most) return 'spent'; if (stylist.busy.has(day)) return 'busy'; stylist.busy.add(day); stylist.tries.set(day, n + 1); return 'yes'; },
    done: async day => { stylist.busy.delete(day); },
    ask: async parts => { stylist.asked.push({ text: parts[0].text, parts }); return stylist.answer(parts.flatMap(p => { const m = /^(\d+): (\{.*)$/s.exec(p.text || ''); return m ? [{ n: +m[1], ...JSON.parse(m[2]) }] : []; }), parts); },
    save: async record => { records.set('settings/pick', { user_id: owner, kind: 'settings', id: 'pick', data: record, deleted: false, seq: ++seq }); },
  });
  const self = {
    allow: k => { kinds = [...kinds, k]; }, stylist, ring: () => morningPick(deps(), { scheduled: true }),
    db, users, sessions, records, photos, log, actions: { ping: async () => ({ ok: true, key: true }), pick: b => morningPick(deps(), b), taste: () => draftStyle(deps()) },
    attach: target => target.route(`${PROJECT}/**`, answer),
    addOwner(email, password) { const u = { id: randomUUID(), email, password: hash(password), app_metadata: { valet: 'owner' } }; users.set(u.id, u); owner = u.id; return u.id; },
    addStranger(email, password) { const u = { id: randomUUID(), email, password: hash(password), app_metadata: {} }; users.set(u.id, u); return u.id; },
    get owner() { return owner; },
    forgetOwner() { users.delete(owner); endSessions(owner); owner = null; records.clear(); photos.clear(); },
    fail: (mode, { match, method, times = Infinity, ms = 1500 } = {}) => { faults.push({ mode, match, method, left: times, ms }); },
    fix: () => { faults = []; },
    endSessions: () => sessions.clear(), // every sign-in is refused from now on
    expireTokens: () => tokens.forEach(t => { t.until = 0; }),
    set life(seconds) { life = seconds; },
    put(kind, id, data) { records.set(`${kind}/${id}`, { user_id: owner, kind, id, data, deleted: data === null, seq: ++seq }); },
    live: kind => new Map([...records.values()].filter(r => r.kind === kind && !r.deleted).map(r => [r.id, r.data])),
  };
  return self;
}
