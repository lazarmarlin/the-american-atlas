/**
 * Friends on the same leg (claude/long-road-outdoors.md, "Friends on the same leg"): share your leg
 * with a code; a friend who joins walks the same stops, and you share one tank of gas (anyone's miles
 * fill it, any stop either of you reaches takes from it). At the landmark, gather for a team shot
 * (the Hunt's group hunt). Friends only; a shared leg lasts a day.
 */
import { createServerFn } from "@tanstack/react-start";
import { authMiddleware } from "@/lib/auth/middleware";
import type { Mode, OutStop } from "@/lib/long-road/outdoor";

export type SharedLeg = { id: string; code: string; mode: Mode; stops: OutStop[]; gas: number; with: string[] };
const GAS_MAX = 12;
type Sql = Awaited<ReturnType<typeof import("@/lib/db").getSql>>;

async function namesOf(sql: Sql, ids: string[]): Promise<string[]> {
  if (!ids.length) return [];
  const rows = await sql<{ id: string; name: string }>`
    select u.id, coalesce(nullif(p.name, ''), nullif(u.name, ''), 'A friend') as name
    from "user" u left join profiles p on p.user_id = u.id where u.id = any(${ids})`;
  return ids.map((id) => rows.find((r) => r.id === id)?.name ?? "A friend");
}
async function legOut(sql: Sql, row: { id: string; code: string; mode: string; stops: unknown; gas: number; owner: string; members: string[] }, me: string): Promise<SharedLeg> {
  const stops = (typeof row.stops === "string" ? JSON.parse(row.stops) : row.stops) as OutStop[];
  const everyone = [row.owner, ...row.members].filter((id) => id !== me);
  return { id: row.id, code: row.code, mode: row.mode as Mode, stops, gas: Number(row.gas), with: await namesOf(sql, everyone) };
}
const CODE = () => Array.from({ length: 6 }, () => "ABCDEFGHJKLMNPQRSTUVWXYZ23456789"[Math.floor(Math.random() * 32)]).join("");

/** Share your leg: a code for a friend to join with. Your gas becomes the shared tank. */
export const shareLeg = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator((input: unknown) => {
    const row = (input ?? {}) as Record<string, unknown>;
    const stops = Array.isArray(row.stops) ? (row.stops as OutStop[]).slice(0, 8) : [];
    const mode = String(row.mode) as Mode;
    if (!stops.length || !["foot", "bike", "car"].includes(mode)) throw new Error("No leg to share.");
    const clean = stops.map((s) => ({ id: String(s.id).slice(0, 80), kind: s.kind, name: String(s.name).slice(0, 80), lat: Number(s.lat), lon: Number(s.lon), spot: s.spot ? String(s.spot).slice(0, 80) : undefined, tile: s.tile ? String(s.tile).slice(0, 40) : undefined, creature: s.creature ? String(s.creature).slice(0, 60) : undefined, sub: Boolean(s.sub) }));
    return { stops: clean, mode, gas: Math.max(0, Math.min(GAS_MAX, Math.floor(Number(row.gas) || 0))) };
  })
  .handler(async ({ context, data }): Promise<SharedLeg> => {
    const { getSql } = await import("@/lib/db");
    const sql = await getSql();
    const id = `rl-${crypto.randomUUID()}`;
    for (let i = 0; i < 5; i++) {
      const code = CODE();
      const rows = await sql<{ id: string; code: string; mode: string; stops: unknown; gas: number; owner: string; members: string[] }>`
        insert into road_legs (id, owner, code, mode, stops, gas) values (${id}, ${context.userId}, ${code}, ${data.mode}, ${JSON.stringify(data.stops)}::jsonb, ${data.gas})
        on conflict (code) do nothing returning id, code, mode, stops, gas, owner, members`;
      if (rows[0]) return legOut(sql, rows[0], context.userId);
    }
    throw new Error("Couldn't make a code. Try again.");
  });

/** Join a friend's leg by its code. */
export const joinLeg = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator((input: unknown) => ({ code: String((input as { code?: unknown } | null)?.code ?? "").trim().toUpperCase().slice(0, 8) }))
  .handler(async ({ context, data }): Promise<SharedLeg> => {
    const { getSql } = await import("@/lib/db");
    const sql = await getSql();
    const rows = await sql<{ id: string; code: string; mode: string; stops: unknown; gas: number; owner: string; members: string[] }>`
      select id, code, mode, stops, gas, owner, members from road_legs where code = ${data.code} and created_at > now() - interval '24 hours'`;
    const leg = rows[0];
    if (!leg) throw new Error("No leg with that code (they last a day).");
    if (leg.owner === context.userId) return legOut(sql, leg, context.userId);
    const friend = await sql<{ ok: boolean }>`select true as ok from friendships where user_id = ${context.userId} and friend_id = ${leg.owner}`;
    if (!friend[0]) throw new Error("That’s not a friend’s leg. Add them as a friend first.");
    const joined = await sql<{ id: string; code: string; mode: string; stops: unknown; gas: number; owner: string; members: string[] }>`
      update road_legs set members = case when ${context.userId} = any(members) then members else array_append(members, ${context.userId}) end
      where id = ${leg.id} returning id, code, mode, stops, gas, owner, members`;
    return legOut(sql, joined[0]!, context.userId);
  });

/** The shared tank: add what your miles earned, take a gallon for a stop. The tank as it is now. */
export const legGas = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator((input: unknown) => {
    const row = (input ?? {}) as Record<string, unknown>;
    return { id: String(row.id ?? "").slice(0, 60), add: Math.max(0, Math.min(3, Math.floor(Number(row.add) || 0))), spend: row.spend === true };
  })
  .handler(async ({ context, data }): Promise<{ gas: number; spent: boolean }> => {
    const { getSql } = await import("@/lib/db");
    const sql = await getSql();
    const me = context.userId;
    if (data.add) await sql`update road_legs set gas = least(${GAS_MAX}, gas + ${data.add}) where id = ${data.id} and (owner = ${me} or ${me} = any(members))`;
    if (data.spend) {
      const took = await sql<{ gas: number }>`update road_legs set gas = gas - 1 where id = ${data.id} and gas >= 1 and (owner = ${me} or ${me} = any(members)) returning gas`;
      if (took[0]) return { gas: Number(took[0].gas), spent: true };
    }
    const now = await sql<{ gas: number }>`select gas from road_legs where id = ${data.id} and (owner = ${me} or ${me} = any(members))`;
    if (!now[0]) throw new Error("That leg's gone.");
    return { gas: Number(now[0].gas), spent: false };
  });
