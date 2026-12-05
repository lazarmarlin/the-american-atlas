/**
 * Seasonal events on the server: how far along you are (worked out from your catches in the event's
 * dates, so it can't be talked up), and the stickers and map characters you've earned (kept for good).
 */
import { createServerFn } from "@tanstack/react-start";
import { authMiddleware } from "@/lib/auth/middleware";
import { EVENT_REWARDS, eventGoal, eventNext, eventNow, eventProgress, type EventReward } from "@/lib/hunt-events";

export type EventStatus = {
  now: {
    id: string;
    name: string;
    line: string;
    goal: string;
    emoji: string;
    tint: string;
    ink: string;
    start: number;
    end: number;
    count: number;
    need: number;
    /** Hanukkah: the nights with a candle lit (0: the first). */
    nights: number[];
    /** Which night it is now (Hanukkah), from 0. */
    tonight: number | null;
    rewards: (EventReward & { got: boolean })[];
  } | null;
  next: { id: string; name: string; emoji: string; start: number } | null;
  /** Everything earned, ever: sticker ids, and "icon:<id>" for map characters. */
  unlocks: string[];
  /** Earned just now (for a "You got…" note). */
  fresh: string[];
};

type Sql = Awaited<ReturnType<typeof import("@/lib/db").getSql>>;

async function unlocksOf(sql: Sql, me: string) {
  const rows = await sql<{ reward: string }>`select reward from event_unlocks where user_id = ${me} order by created_at`;
  return rows.map((r) => r.reward).filter((r) => EVENT_REWARDS.has(r));
}

export const huntEventStatus = createServerFn({ method: "GET" })
  .middleware([authMiddleware])
  .handler(async ({ context }): Promise<EventStatus> => {
    const { getSql } = await import("@/lib/db");
    const sql = await getSql();
    const me = context.userId;
    const t = Date.now();
    const on = eventNow(t);
    const next = eventNext(t);
    const fresh: string[] = [];
    let now: EventStatus["now"] = null;
    if (on) {
      const { event, start, end } = on;
      // Your own catches in its dates (not the lab's, not gifts).
      const rows = await sql<{ kind: string; spot_kind: string; at: unknown; lon: number }>`
        select kind, spot_kind, caught_at as at, lon from cryptid_specimens
        where user_id = ${me} and test = false and gifted_from is null
          and caught_at >= ${new Date(start).toISOString()}::timestamptz and caught_at < ${new Date(end).toISOString()}::timestamptz
        order by caught_at limit 2000
      `;
      const catches = rows.map((r) => ({ kind: r.kind, spotKind: r.spot_kind, at: r.at instanceof Date ? r.at.getTime() : Date.parse(String(r.at)), lon: Number(r.lon) }));
      const { count, nights } = eventProgress(event, catches, start);
      const year = new Date(start).getUTCFullYear();
      const have = new Set(await unlocksOf(sql, me));
      for (const r of event.rewards) {
        if (count < r.at) continue;
        for (const key of [r.sticker, r.icon ? `icon:${r.icon}` : undefined]) {
          if (!key || have.has(key)) continue;
          await sql`insert into event_unlocks (user_id, reward, event_id, year) values (${me}, ${key}, ${event.id}, ${year}) on conflict do nothing`;
          have.add(key);
          fresh.push(key);
        }
      }
      const tonight = event.rule.kind === "candles" ? Math.min(7, Math.max(0, Math.floor((t - start) / 86_400_000))) : null;
      now = {
        id: event.id,
        name: event.name,
        line: event.line,
        goal: event.goal,
        emoji: event.emoji,
        tint: event.tint,
        ink: event.ink,
        start,
        end,
        count,
        need: eventGoal(event),
        nights,
        tonight,
        rewards: event.rewards.map((r) => ({ ...r, got: Boolean((r.sticker && have.has(r.sticker)) || (r.icon && have.has(`icon:${r.icon}`))) })),
      };
    }
    return {
      now,
      next: next ? { id: next.event.id, name: next.event.name, emoji: next.event.emoji, start: next.start } : null,
      unlocks: await unlocksOf(sql, me),
      fresh,
    };
  });

/** Just what you've earned (the sticker tray and the map-character picker). */
export const myEventUnlocks = createServerFn({ method: "GET" })
  .middleware([authMiddleware])
  .handler(async ({ context }): Promise<string[]> => {
    const { getSql } = await import("@/lib/db");
    return unlocksOf(await getSql(), context.userId);
  });
