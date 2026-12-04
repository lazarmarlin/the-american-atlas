/**
 * Everything I own (Basecamp › Bag › Everything I own): the bits the phone can't put together from its
 * other screens' data. The chest at home, your photos (catches with pictures, and what's become of
 * them), what's waiting at the post office, what you have up on Squatchslist, and used kit (spares).
 */
import { createServerFn } from "@tanstack/react-start";
import { authMiddleware } from "@/lib/auth/middleware";

export type OwnedExtras = {
  chest: Record<string, number>;
  photos: { total: number; clear: number; graded: number; listed: number; atBureau: number };
  catches: number;
  pickups: { item: string; qty: number; what: string }[];
  listings: { id: string; title: string; price: number }[];
  /** Spare and broken kit, and anything else in the bag the other screens don't list. */
  bagOther: Record<string, number>;
};

export const myOwnedExtras = createServerFn({ method: "GET" })
  .middleware([authMiddleware])
  .handler(async ({ context }): Promise<OwnedExtras> => {
    const { getSql } = await import("@/lib/db");
    const sql = await getSql();
    const me = context.userId;
    const [chest, photos, catches, pickups, sq, market, bag] = await Promise.all([
      sql<{ item: string; n: number }>`select item, n from hunt_chest where user_id = ${me} and n > 0`.catch(() => []),
      sql<{ clear: boolean; grade: number | null; listed: boolean; grading_until: unknown }>`select clear, grade, listed, grading_until from cryptid_photos where user_id = ${me} and sold_at is null`.catch(() => []),
      sql<{ n: number }>`select count(*)::int as n from cryptid_specimens where user_id = ${me}`.catch(() => [{ n: 0 }]),
      sql<{ item: string; qty: number; what: string }>`select item, qty, what from sq_pickups where user_id = ${me} and picked_at is null order by created_at`.catch(() => []),
      sql<{ id: string; title: string; price_cents: number }>`select id, title, price_cents from sq_posts where user_id = ${me} and status = 'open' and expires_at > now() order by created_at desc`.catch(() => []),
      sql<{ id: string; what: string; price: number; rolls: number | null; info: unknown }>`select id, what, price, rolls, info from market_listings where seller_id = ${me} and sold_at is null and closed_at is null order by created_at desc`.catch(() => []),
      sql<{ item: string; n: number }>`select item, n from cryptid_bag where user_id = ${me} and n > 0 and (item like 'spare:%' or item like 'broken:%' or item like 'keepsake:%' or item = 'feather')`.catch(() => []),
    ]);
    const now = Date.now();
    const info = (v: unknown) => (typeof v === "string" ? JSON.parse(v) : v) as Record<string, unknown> | null;
    return {
      chest: Object.fromEntries(chest.map((r) => [r.item, Number(r.n)])),
      photos: {
        total: photos.length,
        clear: photos.filter((p) => p.clear).length,
        graded: photos.filter((p) => p.grade != null && new Date(String(p.grading_until ?? 0)).getTime() <= now).length,
        listed: photos.filter((p) => p.listed).length,
        atBureau: photos.filter((p) => p.grading_until && new Date(String(p.grading_until)).getTime() > now).length,
      },
      catches: Number(catches[0]?.n ?? 0),
      pickups: pickups.map((p) => ({ item: p.item, qty: Number(p.qty), what: p.what })),
      listings: [
        ...sq.map((p) => ({ id: p.id, title: p.title, price: Number(p.price_cents) / 100 })),
        ...market.map((m) => {
          const i = info(m.info);
          const title = m.what === "film" ? `${m.rolls} ${m.rolls === 1 ? "roll" : "rolls"} of film` : m.what === "pet" ? `${String(i?.name ?? "A pet")} (rehoming)` : m.what === "photo" ? "A photo" : "Used kit / pet goods";
          return { id: m.id, title, price: Number(m.price) };
        }),
      ],
      bagOther: Object.fromEntries(bag.map((r) => [r.item, Number(r.n)])),
    };
  });
