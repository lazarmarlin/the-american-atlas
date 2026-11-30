/**
 * How far away your friends are. Each person switches it on for themselves
 * (it's off to start) and picks the unit their friends see it in: miles, or
 * something sillier (src/lib/silly-units.ts). You see a friend's distance only
 * when you both have it on, since it's measured from your spot to theirs.
 *
 * Privacy: the server keeps only a rough spot (rounded to 0.01°, about half a
 * mile), sends friends a whole-mile distance (or "under a mile") and never the
 * spot itself, and forgets the spot when you switch it off. A spot older than
 * two weeks isn't used.
 */
import { createServerFn } from "@tanstack/react-start";
import { authMiddleware } from "@/lib/auth/middleware";
import { DISTANCE_UNITS } from "@/lib/silly-units";

export type DistanceSettings = { share: boolean; unit: string };

export type FriendDistance = {
  id: string;
  /** Whole miles; null when under a mile. */
  miles: number | null;
  unit: string;
  updatedAt: number;
};

const STALE_MS = 14 * 24 * 3600 * 1000;

function rough(n: number) {
  return Math.round(n * 100) / 100;
}

function milesApart(lat1: number, lon1: number, lat2: number, lon2: number) {
  const r = 3958.8;
  const rad = Math.PI / 180;
  const dLat = (lat2 - lat1) * rad;
  const dLon = (lon2 - lon1) * rad;
  const a = Math.sin(dLat / 2) ** 2 + Math.cos(lat1 * rad) * Math.cos(lat2 * rad) * Math.sin(dLon / 2) ** 2;
  return 2 * r * Math.asin(Math.min(1, Math.sqrt(a)));
}

function parseSettings(input: unknown): DistanceSettings {
  const row = (input ?? {}) as Record<string, unknown>;
  const unit = String(row.unit ?? "miles");
  return { share: row.share === true, unit: DISTANCE_UNITS.some((u) => u.id === unit) ? unit : "miles" };
}

function parseSpot(input: unknown) {
  const row = (input ?? {}) as Record<string, unknown>;
  const lat = Number(row.lat);
  const lon = Number(row.lon);
  if (!Number.isFinite(lat) || !Number.isFinite(lon) || Math.abs(lat) > 90 || Math.abs(lon) > 180) throw new Error("Bad spot");
  return { lat, lon };
}

export const distanceSettings = createServerFn({ method: "GET" })
  .middleware([authMiddleware])
  .handler(async ({ context }): Promise<DistanceSettings> => {
    const { getSql } = await import("@/lib/db");
    const sql = await getSql();
    const rows = await sql<{ share: boolean; unit: string }>`
      select share, unit from friend_distance where user_id = ${context.userId}
    `;
    return { share: Boolean(rows[0]?.share), unit: rows[0]?.unit ?? "miles" };
  });

export const setDistanceSettings = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator(parseSettings)
  .handler(async ({ context, data }): Promise<DistanceSettings> => {
    const { getSql } = await import("@/lib/db");
    const sql = await getSql();
    // Off forgets the spot.
    await sql`
      insert into friend_distance (user_id, share, unit)
      values (${context.userId}, ${data.share}, ${data.unit})
      on conflict (user_id) do update set
        share = excluded.share,
        unit = excluded.unit,
        lat = case when excluded.share then friend_distance.lat else null end,
        lon = case when excluded.share then friend_distance.lon else null end,
        updated_at = case when excluded.share then friend_distance.updated_at else null end
    `;
    return data;
  });

/** Your rough spot, kept only while you have it on. */
export const reportDistanceSpot = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator(parseSpot)
  .handler(async ({ context, data }) => {
    const { getSql } = await import("@/lib/db");
    const sql = await getSql();
    await sql`
      update friend_distance set lat = ${rough(data.lat)}, lon = ${rough(data.lon)}, updated_at = now()
      where user_id = ${context.userId} and share = true
    `;
    return { ok: true as const };
  });

/** Distances to friends who have it on, if you do too and your spot is fresh. */
export const friendDistances = createServerFn({ method: "GET" })
  .middleware([authMiddleware])
  .handler(async ({ context }): Promise<{ on: boolean; friends: FriendDistance[] }> => {
    const { getSql } = await import("@/lib/db");
    const sql = await getSql();
    const mine = await sql<{ share: boolean; lat: number | null; lon: number | null; updated_at: unknown }>`
      select share, lat, lon, updated_at from friend_distance where user_id = ${context.userId}
    `;
    const me = mine[0];
    if (!me?.share) return { on: false, friends: [] };
    const myAt = me.updated_at ? new Date(String(me.updated_at)).getTime() : 0;
    if (me.lat == null || me.lon == null || Date.now() - myAt > STALE_MS) return { on: true, friends: [] };
    const rows = await sql<{ id: string; unit: string; lat: number; lon: number; updated_at: unknown }>`
      select d.user_id as id, d.unit, d.lat, d.lon, d.updated_at
      from friend_distance d
      join friendships f on f.friend_id = d.user_id and f.user_id = ${context.userId}
      where d.share = true and d.lat is not null and d.lon is not null
    `;
    const friends: FriendDistance[] = [];
    for (const row of rows) {
      const at = new Date(String(row.updated_at)).getTime();
      if (!Number.isFinite(at) || Date.now() - at > STALE_MS) continue;
      const miles = milesApart(me.lat, me.lon, Number(row.lat), Number(row.lon));
      friends.push({ id: row.id, miles: miles < 1 ? null : Math.round(miles), unit: row.unit, updatedAt: at });
    }
    return { on: true, friends };
  });
