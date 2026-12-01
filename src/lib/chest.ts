/**
 * Your chest at home: gear, ingredients, local specialties, cooked bait and film you can't carry.
 * Buy a chest (Station tab), put it in your room, and it opens only when you're at your home
 * (home.ts isHome): every look and every move checks where you are. Only you can open it.
 * Space: what your chests out in the room hold together (station.ts chestSpace).
 */
import { createServerFn } from "@tanstack/react-start";
import { authMiddleware } from "@/lib/auth/middleware";
import type { HuntBag } from "@/lib/hunt";

type Sql = Awaited<ReturnType<typeof import("@/lib/db").getSql>>;
async function openSql(): Promise<Sql> {
  const { getSql } = await import("@/lib/db");
  return getSql();
}

const ITEM_RE = /^((gear|ing|spec|bait):[\p{L}\p{N} &'.,()-]{1,60}|film)$/u;
const FILM_ROLL = 12;

export type Chest = { items: Record<string, number>; space: number; used: number; bag: HuntBag; film: number };

type Where = { lat: number; lon: number; accuracy: number | null; mocked: boolean };
function readWhere(row: Record<string, unknown>): Where {
  const lat = Number(row.lat);
  const lon = Number(row.lon);
  if (!Number.isFinite(lat) || !Number.isFinite(lon)) throw new Error("Couldn't tell where you are.");
  const accuracy = row.accuracy == null ? null : Number(row.accuracy);
  return { lat, lon, accuracy: Number.isFinite(accuracy) ? accuracy : null, mocked: row.mocked === true };
}

/** Only at home: else a reason. */
async function atHome(sql: Sql, userId: string, where: Where) {
  if (where.mocked) throw new Error("This phone is reporting a made-up location.");
  const { isHome } = await import("@/lib/home");
  const at = await isHome(sql, userId, where);
  if (at === "unset") throw new Error("Mark your home first (the You tab, or Settings → Atlas). Your chest lives there.");
  if (at === "away") throw new Error("Your chest is at home. It opens when you're there.");
}

async function chestOf(sql: Sql, userId: string): Promise<Chest> {
  const { denForChest } = await import("@/lib/pets");
  const { chestSpace } = await import("@/lib/station");
  const { bagOf } = await import("@/lib/hunt");
  const [rows, den, bag, w] = await Promise.all([
    sql<{ item: string; n: number }>`select item, n from hunt_chest where user_id = ${userId} and n > 0 order by item`,
    denForChest(sql, userId),
    bagOf(sql, userId),
    sql<{ film: number }>`select film from hunt_wallet where user_id = ${userId}`,
  ]);
  const items = Object.fromEntries(rows.map((r) => [r.item, Number(r.n)]));
  return { items, space: chestSpace(den.layout), used: Object.values(items).reduce((a, n) => a + n, 0), bag, film: Number(w[0]?.film ?? 0) };
}

export const openChest = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator((input: unknown) => readWhere((input ?? {}) as Record<string, unknown>))
  .handler(async ({ context, data }): Promise<Chest> => {
    const sql = await openSql();
    await atHome(sql, context.userId, data);
    return chestOf(sql, context.userId);
  });

/** Most of a kind your bag holds (what comes out of the chest has to fit). */
async function bagCap(sql: Sql, userId: string, item: string): Promise<number> {
  const kind = item.split(":")[0];
  if (kind === "gear") {
    const { userLevel } = await import("@/lib/hunt");
    const { gearCap } = await import("@/lib/hunt-level");
    return gearCap((await userLevel(sql, userId)).level);
  }
  if (kind === "bait") return (await import("@/lib/hunt-supplies")).BAIT_CAP;
  return (await import("@/lib/hunt-recipes")).INGREDIENT_CAP;
}

/** Put something in (from your bag, or rolls of film) or take it out (into your bag). */
export const moveChest = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator((input: unknown) => {
    const row = (input ?? {}) as Record<string, unknown>;
    const item = String(row.item ?? "");
    const n = Math.floor(Number(row.n ?? 1));
    if (!ITEM_RE.test(item)) throw new Error("That doesn't go in a chest.");
    if (!(n >= 1 && n <= 50)) throw new Error("Move 1 to 50 at a time.");
    return { ...readWhere(row), item, n, dir: row.dir === "out" ? ("out" as const) : ("in" as const) };
  })
  .handler(async ({ context, data }): Promise<Chest> => {
    const sql = await openSql();
    await atHome(sql, context.userId, data);
    const now = await chestOf(sql, context.userId);
    const film = data.item === "film";
    if (data.dir === "in") {
      if (now.used + data.n > now.space) throw new Error(now.space ? `Your chest is full (${now.space}). A bigger chest, or another one, holds more.` : "Put a chest in your room first (Station tab).");
      const took = film
        ? await sql`update hunt_wallet set film = film - ${data.n * FILM_ROLL} where user_id = ${context.userId} and film >= ${data.n * FILM_ROLL} returning film`
        : await sql`update cryptid_bag set n = n - ${data.n} where user_id = ${context.userId} and item = ${data.item} and n >= ${data.n} returning n`;
      if (!took[0]) throw new Error(film ? `You don't have ${data.n} roll${data.n > 1 ? "s" : ""} of film.` : "You don't have that many.");
      await sql`insert into hunt_chest (user_id, item, n) values (${context.userId}, ${data.item}, ${data.n}) on conflict (user_id, item) do update set n = hunt_chest.n + ${data.n}`;
      return chestOf(sql, context.userId);
    }
    if (!film) {
      const cap = await bagCap(sql, context.userId, data.item);
      const room = cap - Number(now.bag ? countIn(now.bag, data.item) : 0);
      if (room < data.n) throw new Error(room > 0 ? `Your bag only has room for ${room} more.` : "Your bag's full of those. Use some first.");
    }
    const took = await sql`update hunt_chest set n = n - ${data.n} where user_id = ${context.userId} and item = ${data.item} and n >= ${data.n} returning n`;
    if (!took[0]) throw new Error("There aren't that many in the chest.");
    if (film) await sql`update hunt_wallet set film = film + ${data.n * FILM_ROLL} where user_id = ${context.userId}`;
    else await sql`insert into cryptid_bag (user_id, item, n) values (${context.userId}, ${data.item}, ${data.n}) on conflict (user_id, item) do update set n = cryptid_bag.n + ${data.n}`;
    return chestOf(sql, context.userId);
  });

function countIn(bag: HuntBag, item: string) {
  const [kind, ...rest] = item.split(":");
  const name = rest.join(":");
  const from = kind === "gear" ? bag.gear : kind === "ing" ? bag.ingredients : kind === "spec" ? bag.specials : bag.bait;
  return (from as Record<string, number | undefined>)[name] ?? 0;
}
