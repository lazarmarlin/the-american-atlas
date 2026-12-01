/**
 * Your home: a spot you mark on the map (where you are now, a pin you drop, or an address). It's
 * kept with your account and seen only by you: never shown to friends or used for friend distance.
 * The game reads it to know when you're home (your chest opens only within HOME_FEET of it).
 *
 * It can move once every HOME_MOVE_DAYS (otherwise "home" could follow you anywhere), but a change
 * within HOME_FIX_MINUTES of the last one is free, to fix a pin dropped in the wrong place.
 */
import { createServerFn, createServerOnlyFn } from "@tanstack/react-start";
import { authMiddleware } from "@/lib/auth/middleware";

export const HOME_FEET = 250;
export const HOME_MOVE_DAYS = 7;
export const HOME_FIX_MINUTES = 30;

export type HomeHow = "here" | "map" | "address";
export type Home = {
  /** Where it is, or null if you haven't set one (or cleared it). */
  at: { lat: number; lon: number; how: HomeHow; setAt: number } | null;
  /** When it can move next (0: now). */
  moveAt: number;
};

type Sql = Awaited<ReturnType<typeof import("@/lib/db").getSql>>;
async function openSql(): Promise<Sql> {
  const { getSql } = await import("@/lib/db");
  return getSql();
}
const ms = (v: unknown) => (v == null ? 0 : v instanceof Date ? v.getTime() : new Date(String(v)).getTime());
const inUS = (lat: number, lon: number) => lat > 17 && lat < 72 && lon > -180 && lon < -64;

/** When a home set at `setAt` (moved at `movedAt`) can move again. */
export function nextMove(setAt: number, movedAt: number, now = Date.now()): number {
  if (!setAt) return 0;
  // Still in the grace minutes after setting it: free to fix.
  if (now - setAt < HOME_FIX_MINUTES * 60_000) return 0;
  const at = Math.max(setAt, movedAt) + HOME_MOVE_DAYS * 86_400_000;
  return at > now ? at : 0;
}

async function homeOf(sql: Sql, userId: string): Promise<Home> {
  const rows = await sql<{ lat: number | null; lon: number | null; how: string | null; set_at: unknown; moved_at: unknown }>`
    select lat, lon, how, set_at, moved_at from user_home where user_id = ${userId}
  `;
  const r = rows[0];
  if (!r) return { at: null, moveAt: 0 };
  const setAt = ms(r.set_at);
  const moveAt = nextMove(setAt, ms(r.moved_at));
  if (r.lat == null || r.lon == null) return { at: null, moveAt };
  return { at: { lat: Number(r.lat), lon: Number(r.lon), how: (r.how as HomeHow) ?? "map", setAt }, moveAt };
}

export const myHome = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .handler(async ({ context }): Promise<Home> => homeOf(await openSql(), context.userId));

export const setHome = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator((input: unknown) => {
    const row = (input ?? {}) as Record<string, unknown>;
    const lat = Number(row.lat);
    const lon = Number(row.lon);
    if (!Number.isFinite(lat) || !Number.isFinite(lon) || !inUS(lat, lon)) throw new Error("Home has to be somewhere in the US.");
    const how: HomeHow = row.how === "here" || row.how === "address" ? row.how : "map";
    const accuracy = row.accuracy == null ? null : Number(row.accuracy);
    return { lat: Math.round(lat * 1e6) / 1e6, lon: Math.round(lon * 1e6) / 1e6, how, accuracy: Number.isFinite(accuracy) ? accuracy : null, mocked: row.mocked === true };
  })
  .handler(async ({ context, data }): Promise<Home> => {
    if (data.mocked) throw new Error("This phone is reporting a made-up location.");
    if (data.how === "here" && data.accuracy != null && data.accuracy > 100) throw new Error("Your location is too rough right now. Step outside for a moment, or drop a pin on the map instead.");
    const sql = await openSql();
    const now = Date.now();
    const rows = await sql<{ lat: number | null; set_at: unknown; moved_at: unknown }>`select lat, set_at, moved_at from user_home where user_id = ${context.userId}`;
    const old = rows[0];
    const setAt = ms(old?.set_at);
    const movedAt = ms(old?.moved_at);
    const moveAt = nextMove(setAt, movedAt, now);
    if (moveAt > now) throw new Error(`Home can move once a week. Next: ${new Date(moveAt).toLocaleDateString("en-US", { weekday: "long", month: "short", day: "numeric" })}.`);
    // A fix in the grace minutes keeps the old clock; a real move (from a home you had) starts a new week.
    const fixing = setAt > 0 && now - setAt < HOME_FIX_MINUTES * 60_000;
    const hadHome = old?.lat != null;
    const newSet = new Date(fixing ? setAt : now);
    const newMoved = fixing ? (movedAt ? new Date(movedAt) : null) : hadHome ? new Date(now) : movedAt ? new Date(movedAt) : null;
    await sql`
      insert into user_home (user_id, lat, lon, how, set_at, moved_at)
      values (${context.userId}, ${data.lat}, ${data.lon}, ${data.how}, ${newSet}, ${newMoved})
      on conflict (user_id) do update set lat = excluded.lat, lon = excluded.lon, how = excluded.how, set_at = excluded.set_at, moved_at = excluded.moved_at
    `;
    return homeOf(sql, context.userId);
  });

/** Forget where home is. The once-a-week clock stays, so clearing it isn't a way around it. */
export const clearHome = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .handler(async ({ context }): Promise<Home> => {
    const sql = await openSql();
    await sql`update user_home set lat = null, lon = null, how = null where user_id = ${context.userId}`;
    return homeOf(sql, context.userId);
  });

/**
 * For other server modules (the chest): whether this phone is at your home right now. The location
 * is checked like a catch's: real, and sure enough (a rough fix gets a little more room).
 */
export const isHome = createServerOnlyFn(async (sql: Sql, userId: string, where: { lat: number; lon: number; accuracy: number | null; mocked?: boolean }): Promise<"home" | "away" | "unset"> => {
  if (where.mocked) return "away";
  const { at } = await homeOf(sql, userId);
  if (!at) return "unset";
  const { feetBetween } = await import("@/lib/cryptids");
  const slack = Math.min(150, Math.max(0, (where.accuracy ?? 0) * 3.28 - 30));
  return feetBetween(where.lat, where.lon, at.lat, at.lon) <= HOME_FEET + slack ? "home" : "away";
});

/** Development only (browser tests): make your home's last change older, as if time had passed. */
export const devAgeHome = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator((input: unknown) => ({ minutes: Math.min(60 * 24 * 30, Math.max(0, Number((input as { minutes?: unknown })?.minutes ?? 0))) }))
  .handler(async ({ context, data }) => {
    if (!import.meta.env.DEV) throw new Error("Not here.");
    const sql = await openSql();
    const back = data.minutes * 60_000;
    const rows = await sql<{ set_at: unknown; moved_at: unknown }>`select set_at, moved_at from user_home where user_id = ${context.userId}`;
    if (!rows[0]) return { ok: false };
    const s = ms(rows[0].set_at);
    const m = ms(rows[0].moved_at);
    await sql`update user_home set set_at = ${s ? new Date(s - back) : null}, moved_at = ${m ? new Date(m - back) : null} where user_id = ${context.userId}`;
    return { ok: true };
  });
