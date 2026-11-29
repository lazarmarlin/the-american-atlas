/**
 * Strange Days: rare oddities that can happen anywhere (fish on dry ground, a stone giant under you),
 * each a real bit of American folklore, kept as a newspaper clipping in the field guide.
 *
 * At most one a day for each person, picked from their id and the date, so it's the same all day
 * and on every phone. On an event's anniversary it's likely; otherwise about one day in six.
 * Ones you haven't collected come up more often.
 */
import { createServerFn } from "@tanstack/react-start";
import { authMiddleware } from "@/lib/auth/middleware";
import { hash } from "@/lib/cryptids";
import { STRANGE_DAYS, type StrangeDay } from "@/lib/strange-days";

export const strangeById = new Map(STRANGE_DAYS.map((e) => [e.id, e]));

/** Chance (out of 1000) of something strange on an ordinary day, and on an anniversary. */
const ORDINARY_PER_MILLE = 167;
const ANNIVERSARY_PER_MILLE = 700;

const DAY_RE = /^(\d{4})-(\d{2})-(\d{2})$/;

/** Whether `day` (YYYY-MM-DD) falls on the event's anniversary (or within its span after it). */
export function onAnniversary(e: StrangeDay, day: string) {
  const m = DAY_RE.exec(day);
  if (!m || !e.month || !e.day) return false;
  const year = Number(m[1]);
  const at = Date.UTC(year, Number(m[2]) - 1, Number(m[3]));
  const start = Date.UTC(year, e.month - 1, e.day);
  const days = Math.round((at - start) / 86_400_000);
  return days >= 0 && days < (e.span ?? 1);
}

/** Today's strange thing for this person, or null. `had`: events they've already collected. */
export function strangePick(userId: string, day: string, had: Set<string>): StrangeDay | null {
  const m = DAY_RE.exec(day);
  if (!m) return null;
  const month = Number(m[2]);
  const roll = hash(`${userId}|${day}|strange`) % 1000;
  const pickFrom = (list: StrangeDay[], weight: (e: StrangeDay) => number) => {
    const weights = list.map(weight);
    const total = weights.reduce((a, b) => a + b, 0);
    if (!total) return null;
    let n = hash(`${userId}|${day}|which`) % total;
    for (let i = 0; i < list.length; i++) {
      n -= weights[i]!;
      if (n < 0) return list[i]!;
    }
    return null;
  };
  const anniversaries = STRANGE_DAYS.filter((e) => onAnniversary(e, day));
  if (anniversaries.length && roll < ANNIVERSARY_PER_MILLE) return pickFrom(anniversaries, () => 1);
  if (hash(`${userId}|${day}|ordinary`) % 1000 >= ORDINARY_PER_MILLE) return null;
  // Events with a set week (the Leonids) only happen then.
  const open = STRANGE_DAYS.filter((e) => !(e.span && e.span > 1) || onAnniversary(e, day));
  return pickFrom(open, (e) => (had.has(e.id) ? 1 : 4) * (e.months?.includes(month) ? 3 : 1));
}

export type Clipping = { id: string; count: number; first: number };
export type StrangeToday = { today: { id: string; night: boolean } | null; done: boolean; clippings: Clipping[] };

/** The phone's date is trusted within a day of the server's (time zones). */
function checkDay(day: unknown): string {
  const text = String(day ?? "");
  const m = DAY_RE.exec(text);
  if (!m) throw new Error("Unknown day");
  const at = Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3]));
  if (Math.abs(at - Date.now()) > 2 * 86_400_000) throw new Error("Check your phone's date.");
  return text;
}

async function openSql() {
  const { getSql } = await import("@/lib/db");
  return getSql();
}

async function stateFor(userId: string, day: string): Promise<StrangeToday> {
  const sql = await openSql();
  const rows = await sql<{ day: string; event_id: string; at: number }>`
    select day, event_id, (extract(epoch from collected_at) * 1000)::float8 as at
    from strange_clippings where user_id = ${userId} order by collected_at
  `;
  const byId = new Map<string, Clipping>();
  for (const row of rows) {
    if (!strangeById.has(row.event_id)) continue;
    const cur = byId.get(row.event_id);
    if (cur) cur.count++;
    else byId.set(row.event_id, { id: row.event_id, count: 1, first: Number(row.at) });
  }
  const done = rows.some((row) => row.day === day);
  const had = new Set(rows.filter((row) => row.day !== day).map((row) => row.event_id));
  const pick = strangePick(userId, day, had);
  return { today: pick ? { id: pick.id, night: Boolean(pick.night) } : null, done, clippings: [...byId.values()] };
}

/** What's strange today (if anything), whether you've seen it, and your clippings. */
export const strangeToday = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator((input: unknown) => ({ day: checkDay((input as { day?: unknown } | null)?.day) }))
  .handler(async ({ context, data }) => stateFor(context.userId, data.day));

/** Keep today's clipping. Only today's pick, once a day. */
export const collectStrange = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator((input: unknown) => {
    const row = (input ?? {}) as { day?: unknown; id?: unknown };
    return { day: checkDay(row.day), id: String(row.id ?? "") };
  })
  .handler(async ({ context, data }) => {
    const state = await stateFor(context.userId, data.day);
    if (!state.today || state.today.id !== data.id) throw new Error("Nothing strange here today.");
    if (!state.done) {
      const sql = await openSql();
      await sql`
        insert into strange_clippings (user_id, day, event_id) values (${context.userId}, ${data.day}, ${data.id})
        on conflict (user_id, day) do nothing
      `;
    }
    return stateFor(context.userId, data.day);
  });

/** Badges for the Cryptids group: your first clipping, and every one. */
export function strangeBadges(ids: string[]) {
  const have = new Set(ids.filter((id) => strangeById.has(id)));
  const defs: [string, string, string, number, number][] = [
    ["strange:first", "Strange days", "Keep your first newspaper clipping.", have.size, 1],
    ["strange:all", "Stop the presses", "Keep every newspaper clipping.", have.size, STRANGE_DAYS.length],
  ];
  return defs.map(([id, name, detail, n, total]) => ({ id, group: "Cryptids", name, detail, have: Math.min(n, total), total, earned: n >= total }));
}
