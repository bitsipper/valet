// Once a week, what the days show about how the user dresses becomes a few sentences: for them to read, and for the morning pick to lean on.
// The habits come from js/habits.js, by counting. The model only puts them into words, never sees a day or a piece of clothing, and what it
// says is checked sentence by sentence. Without it, or when it fails, the same habits in plain sentences are saved.
import { dayOf } from "../../../js/days.js";
import { DAYS, learn, LOOK_BACK, saneHabits, waits, written } from "../../../js/habits.js";
import { type Deps, morningPick } from "./pick.ts";
import { type BellDeps, notify } from "./notify.ts";

// deno-lint-ignore-file no-explicit-any
export type HabitDeps = Pick<Deps, "now" | "ask" | "log"> & {
  known: () => Promise<{ record: any; seq: number | null; off: boolean; days: string[] }>; // the record `habits` as it is, whether Gemini is off, and the ids of the day records. Small, because it is asked every hour
  days: (since: string) => Promise<{ kind: string; id: string; data: any }[]>; // items, and days and wears from that day on
  weekly: () => Promise<boolean>; // one call a week, counted apart from the picks
  keep: (record: unknown, seq: number | null) => Promise<boolean>; // false when somebody changed the record in between
};
const ASK = 60_000; // the ring that does this made no pick, so there is time, and an hour until the next

/** Writes the summary anew when a week has passed and there is something new. Never touches what the user wrote. */
export async function refreshHabits(deps: HabitDeps) {
  const { record, seq, off, days } = await deps.known(), value = saneHabits(record?.value), now = deps.now.getTime(); if (off) return { skipped: "off" };
  const last = days.map(dayOf).sort().at(-1) ?? "", wait = waits(value, last, now); if (wait) return { skipped: wait };
  if (new Set(days.map(dayOf).filter((d) => d > value.since)).size < DAYS) return { skipped: "too few" };
  const from = new Date(Date.parse(`${last}T12:00:00Z`) - LOOK_BACK * 864e5).toISOString().slice(0, 10), rows = await deps.days(from), of = (kind: string) => rows.filter((r) => r.kind === kind && r.data && typeof r.data === "object");
  const found = learn(of("days").map((r) => [r.id, r.data]), of("items").map((r) => ({ ...r.data, id: r.id })), of("wears").map((r) => [r.id, r.data]), last, value.since).filter((h: any) => !value.off.includes(h.id)), ids = found.map((h: any) => h.id);
  const same = !!value.text && ids.length === value.ids.length && ids.every((i: string) => value.ids.includes(i)), call = !!found.length && !same && await deps.weekly(), began = performance.now(); let code = "ok";
  const raw = call && await deps.ask(prompt(found), ASK).catch((e: any) => { code = e?.name === "TimeoutError" ? "timeout" : String(e?.code ?? "server"); return null; });
  const said = same ? { text: value.text, by: value.by } : written(raw, found);
  if (call) deps.log?.({ by: "habits", code, wrote: said.by, ms: Math.round(performance.now() - began) });
  return await deps.keep({ value: { ...value, ...said, at: now, until: last, ids } }, seq) ? { habits: found.length, by: said.by } : { skipped: "changed" };
}

function prompt(found: any[]) {
  return [{ text: `These are habits that were counted from what one person wore, numbered. Put them into a short, friendly note to that person about how they dress.
Say only what the habits say, each once. You may join habits from the same place (at work, or outside work) in one sentence, but not one that says they do something with one that says they don't. Every sentence says "at work" or "outside work". Use the same plain words as the habits, at most 20 words a sentence, no reasons, no advice, no praise, no numbers, no dashes, and nothing about brands, fabrics or anything else that isn't there.
Habits:
${found.map((h, n) => `${n + 1}: ${h.line}`).join("\n")}
Return only JSON: {"sentences": [{"about": [numbers of the habits it is about], "text": "the sentence, to the person as you"}]}` }];
}

/** The alarm clock rang. The morning pick comes first, then the notification, so it can tell about a pick made just now and still goes out when that failed. The summary waits for a ring on which there is no pick to make. */
export async function ring(deps: Deps & HabitDeps & Partial<BellDeps>) {
  let pick: any, broke: unknown; try { pick = await morningPick(deps, { scheduled: true }); } catch (e) { broke = e ?? new Error("pick"); }
  const bell = deps.bells && await notify(deps as Deps & HabitDeps & BellDeps).catch((e) => { console.error("bell", e); return { skipped: "failed" }; }); if (bell) console.log("bell", JSON.stringify(bell));
  if (broke) throw broke; if (!pick.skipped || ["off", "busy"].includes(pick.skipped)) return pick;
  return { ...pick, habits: await refreshHabits(deps).catch((e) => { console.error("habits", e); return { skipped: "failed" }; }) };
}
