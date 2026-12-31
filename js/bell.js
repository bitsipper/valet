// The morning notification, on this phone: at an hour the user chooses, what to wear today. The server sends it, see notify.ts.
//
// The phone's address for notifications is a settings record of its own, `bell-<phone>`: { value: { endpoint, p256dh, auth, hour, at } }. So each
// phone has its own hour, the database keeps strangers out as it does with everything, and another phone that gets the record has no use for it.
// It isn't in a backup. With it alone nobody can send anything: that takes the server's key. iOS asks for permission only right after a tap, and
// only in an app on the Home Screen. So look() gets everything ready while the sheet opens, and turnOn() asks before it waits for anything.
import { phone } from './batch.js';
import { bellKey } from './brain.js';

export const HOURS = [5, 6, 7, 8, 9, 10], USUAL = 7;
const WISH = 'valet-bell'; // the hour this phone wants, also when its address stopped working
const id = () => `bell-${phone()}`, keep = v => { try { v ? localStorage.setItem(WISH, v) : localStorage.removeItem(WISH); } catch { /* private mode */ } }, wish = () => { try { return +localStorage.getItem(WISH) || 0; } catch { return 0; } };
const mine = store => store.all('settings').find(([k]) => k === id())?.[1]?.value, able = () => 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window;
const same = (sub, key) => { const has = sub?.options?.applicationServerKey; return !!has && btoa(String.fromCharCode(...new Uint8Array(has))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '') === key; };
const bytes = key => Uint8Array.from(atob(key.replace(/-/g, '+').replace(/_/g, '/')), c => c.charCodeAt(0));
let reg = null, key = '';

// Whether it can ring, and whether it does: { state, hour }. `state` is
//   install   only an app on the Home Screen may ask, and this is a browser tab on an iPhone
//   never     this browser has no notifications        blocked   the user said no, which only the phone's own settings can change
//   absent    the server has no key, or is too old     offline   the server didn't answer
//   off, on
export async function look(store) {
  const now = mine(store), hour = HOURS.includes(now?.hour) ? now.hour : USUAL, is = state => ({ state, hour });
  if (!able()) return is(/iPhone|iPad/.test(navigator.userAgent) && !navigator.standalone ? 'install' : 'never');
  if (Notification.permission === 'denied') return is('blocked');
  try { key = await bellKey(); } catch { key = ''; return is('offline'); } if (!key) return is('absent');
  reg = await navigator.serviceWorker.getRegistration(); if (!reg?.active) { reg = null; return is('offline'); }
  const sub = await reg.pushManager.getSubscription(); if (sub && !same(sub, key)) { await sub.unsubscribe(); return is('off'); } // the server has a new key
  return is(sub && now?.endpoint === sub.endpoint ? 'on' : 'off');
}
export const hourNow = store => mine(store)?.hour || 0; // for the line in Settings, 0 when it is off
async function subscribe(store, hour) {
  const sub = await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: bytes(key) }), { endpoint, keys } = sub.toJSON();
  await store.set('settings', id(), { value: { endpoint, p256dh: keys.p256dh, auth: keys.auth, hour, at: Date.now() } }); keep(hour);
}
// Call it from the tap itself, after look() said 'off'. Gives the new state: 'on', 'blocked', or 'off' when the question was closed or something failed.
export function turnOn(store, hour) {
  if (!reg || !key) return Promise.resolve('offline');
  return subscribe(store, hour).then(() => 'on', e => { console.warn('bell', e?.name || e); return Notification.permission === 'denied' ? 'blocked' : 'off'; });
}
export async function setHour(store, hour) { await store.edit('settings', id(), was => was?.value && { value: { ...was.value, hour } }); if (wish()) keep(hour); }
// Also before signing out, or this phone would go on telling what is in the closet. The record goes first, and signing out waits a moment for it to be sent, so the server stops even if the rest fails.
export async function turnOff(store) {
  keep(0); if (mine(store)) await store.remove('settings', id());
  if (able()) await navigator.serviceWorker.getRegistration().then(r => r?.pushManager.getSubscription()).then(s => s?.unsubscribe()).catch(() => {});
}
// Once after Valet was opened and the account was read: an address can stop working, and the server then removes the record. A new one is made without asking again.
export async function tend(store) {
  const hour = wish(); if (!hour || !able()) return; if (Notification.permission !== 'granted') return Notification.permission === 'denied' ? turnOff(store) : undefined;
  if ((await look(store)).state !== 'off') return;
  const old = await reg.pushManager.getSubscription(); if (old) await old.unsubscribe(); await subscribe(store, hour).catch(e => console.warn('bell', e?.name || e));
}

// The occasion that a notification was about, from the address it opened, or '' when it isn't from today.
export function rang(search, today) { const q = new URLSearchParams(search), plan = q.get('plan'); return q.get('day') === today && ['work', 'casual', 'evening'].includes(plan) ? plan : ''; }
