// The morning notification: at the hour the user chose, what to wear today, once. The alarm clock that makes the pick also rings for this.
// Each phone that wants it has a settings record `bell-<phone>`, { value: { endpoint, p256dh, auth, hour, at } }, written by js/bell.js.
import { fits, outfits } from "../../../js/engine.js";
import { pickOn, placeKey, plannedOn, stretchLater } from "../../../js/pick.js";
import { pool, underway, wornIds } from "../../../js/suitcase.js";
import { dayWords, daysBetween } from "../../../js/weather.js";
import { nameAll } from "../../../js/names.js";
import { laundered, saneLaundry } from "../../../js/laundry.js";
import { KINDS } from "../../../js/art.js";
import { dayOf, MORNINGS, tested, verdict, whole } from "../../../js/days.js";
import { closet, type Deps, placeNow, skyOn } from "./pick.ts";
import { type Phone, sound } from "./push.ts";

// deno-lint-ignore-file no-explicit-any
export type BellDeps = {
  bells: () => Promise<{ id: string; seq: number; data: any }[]>; // none when the secret is missing
  once: (day: string, id: string) => Promise<boolean>; // true for the first who asks, for good
  tell: (to: Phone, message: string) => Promise<number>; // the status of the answer
  gone: (id: string, seq: number) => Promise<void>; // removes the record, unless the phone wrote a new one meanwhile
};
type Closet = Awaited<ReturnType<typeof closet>>;
const SITE = "https://bitsipper.github.io/valet/", PLANS: Record<string, string> = { work: "Work", casual: "Casual", evening: "Evening" }, ORDER = ["top", "bottom", "layer", "shoes"];

/** Tells every phone whose hour it is. Null when there is nothing to say anything about, so an hour without a bell stays quiet in the log too. */
export async function notify(deps: Deps & BellDeps & { days?: (since: string) => Promise<any[]> }) {
  const at = new Map<string, any>(); // the newest record of each address. A phone that forgot its number has two
  for (const b of await deps.bells()) { const v = b.data?.value; if (sound(v) && Number.isInteger(v.hour) && !((at.get(v.endpoint)?.data.value.at ?? -1) >= (Number(v.at) || 0))) at.set(v.endpoint, b); }
  if (!at.size) return null;
  const c = await closet(deps), here = placeNow(c, deps.now), due = here ? [...at.values()].filter((b) => b.data.value.hour === here.hour).slice(0, 5) : []; if (!here || !due.length) return null;
  const said = await words(deps, c, here.day); if (!said) return { skipped: "dressed" };
  const out = { told: 0, gone: 0, failed: [] as number[] };
  for (const { id, seq, data } of due) {
    if (!await deps.once(here.day, id)) continue; // before it is sent: a morning without is better than two
    const status = await deps.tell(data.value, message(said)).catch((e) => { console.error("push", e); return 0; });
    if (status === 404 || status === 410) { out.gone++; await deps.gone(id, seq); } else if (status >= 200 && status < 300) out.told++; else out.failed.push(status);
  }
  return out;
}

// One text for two ways to show it. "Declarative Web Push" (iOS 18.4 and later) reads exactly this shape and needs no help. Everywhere else, and should the shape
// be wrong, the message is handed to sw.js, which shows the same title and body. Not tried on an iPhone yet.
export const message = ({ title, body, link }: { title: string; body: string; link: string }) => JSON.stringify({ web_push: 8030, notification: { title, body, navigate: SITE + link, lang: "en", dir: "ltr", tag: "morning" } });

const level = (v: any, d: number) => Math.max(1, Math.min(5, Math.round(Number(v)) || d)), str = (v: any) => String(v ?? "");
const safe = (i: any) => { const kinds: any = (KINDS as any)[i.category]; return { ...i, kind: Object.hasOwn(kinds, i.kind) ? i.kind : Object.keys(kinds)[0], color: /^#[0-9a-f]{6}$/i.test(i.color) ? i.color : "#8a8f98", warmth: level(i.warmth, 2), formality: level(i.formality, 3), name: str(i.name), brand: str(i.brand), added: str(i.added) }; };
const list = (l: string[]) => l.length > 1 ? `${l.slice(0, -1).join(", ")} and ${l.at(-1)}` : l.join("");

/** What to say on a day, or null when the user has dressed or answered already. The outfit is the one Today opens with, checked the way js/app.js does. */
export async function words(deps: Pick<Deps, "weather"> & { days?: (since: string) => Promise<any[]> }, c: Closet, day: string) {
  if (c.wears.get(day)) return null;
  const items = c.items.map(safe), trip: any = underway(c.trips as any, day), t = trip?.[1], sky = await skyOn(deps, c, t, day);
  // The occasion: of what they chose the evening before, of the day of the trip, or by the day of the week.
  const own: any = plannedOn(day, c.said as any);
  const when: string = own?.plan ?? (t?.in ? t.plans[daysBetween(t.start, day)]?.plan : null) ?? ([0, 6].includes(new Date(`${day}T12:00:00Z`).getUTCDay()) ? "casual" : "work");
  const title = sky ? `${dayWords(sky as any)}, ${sky.temp}°` : "Good morning", note = (body: string) => ({ title, body, link: `?day=${day}&plan=${when}` });
  const plain = note("Open Valet to see what to wear."); // also without a pick: they set this like an alarm, and a morning of silence looks broken. Valet dresses them as soon as it opens
  if (t && !t.in) return note("Open Valet and say what’s in your suitcase.");

  const clean = (pool(laundered(items as any, c.trips as any, c.wears as any, saneLaundry(c.said("laundry")), day) as any, c.trips as any, c.wears as any, day) as any[]).filter((i) => !i.laundry), by = new Map(clean.map((i) => [i.id, i])), layer = t?.set.layer ?? c.main.layer, shoes = (t?.set.shoes ?? c.main.shoes) !== "off";
  const lastWorn: Record<string, string> = {}; for (const [d, w] of [...c.wears].sort()) if (d < day) for (const id of wornIds(w)) lastWorn[id] = d;
  const ctx = (temp: number): any => ({ temp, plan: when, today: day, lastWorn, ...(["on", "off"].includes(layer) && { layer: layer === "on" }), ...(!shoes && { shoes: false }) }), on = (ids: string[]) => { const l = ids.map((id) => by.get(id)); return l.every(Boolean) ? l as any[] : null; };
  const temp = sky?.temp ?? own?.temp ?? pickOn(c.record, day)?.temp, best = Number.isFinite(temp) ? outfits(clean, ctx(temp))[0] : undefined, has = (l: any[], cat: string) => l.some((i) => i.category === cat);
  const allowed = (l: any[]) => (layer !== "on" && layer !== "off" || (layer === "on") === has(l, "layer")) && (shoes || !has(l, "shoes")); if (!best) return plain;
  const names = nameAll(items), told = (l: any[], lead: string) => note(`${lead}: ${list(ORDER.flatMap((k) => l.filter((i) => i.category === k)).map((i) => names.get(i.id)!))}.`);

  const mine = own && on(own.ids); // still right when it fits now as well as it did when they chose it
  if (mine && allowed(mine) && (own.temp === temp || fits(mine, ctx(temp), best) || !fits(mine, ctx(own.temp), outfits(clean, ctx(own.temp))[0]))) return told(mine, "You chose");
  const look = t?.looks.find((l: any) => l.date === day && l.plan === when && l.mine), packed = look && on(look.ids); if (packed && packed.length > 1 && allowed(packed)) return told(packed, "You packed");
  const pick = c.off ? null : pickOn(c.record, day), known = pick?.key === placeKey(trip, c.home) ? pick : null; if (!known) return plain;
  const good: any[] = [];
  for (const o of known.picks[when as "work"]) { const l = on(o.ids)?.filter((i) => (shoes || i.category !== "shoes") && !(layer === "off" && i.category === "layer")); if (l && !(layer === "on" && !has(l, "layer") && has(best, "layer")) && fits(l, ctx(temp), best)) good.push({ list: l, ...(o.stretch && { stretch: true }) }); }
  const first: any[] | undefined = stretchLater(good)[0]?.list; if (!first) return plain; // a deliberate stretch is never the first, not here either
  // While two outfits are compared (item 29), nothing may tell whose is whose. So none is named, and one sentence is said on all of these mornings: whether there
  // will be two depends on what this phone showed the evening before, which only the phone knows, and on a morning when both chose the same there is one.
  const blind = c.said("blind"); if (blind !== false && blind !== "seen") {
    const rows = await deps.days?.("0").catch((e) => { console.error("days", e); return null; }), days = (rows ?? []).filter((r) => r.kind === "days").map((r) => [r.id, r.data]);
    if (tested(whole(days.filter(([id]) => dayOf(id) === day), day))) return null; // they have been here this morning
    if (!rows || verdict(days, new Map(rows.filter((r) => r.kind === "wears").map((r) => [r.id, r.data])) as any, (id: string) => by.get(id)?.category ?? c.items.find((i) => i.id === id)?.category).mornings < MORNINGS) return note("What to wear today is ready. Tap to see it.");
  }
  return told(first, PLANS[when]);
}
