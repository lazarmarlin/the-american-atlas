// Field swaps: two hunters in the same place (within 200 m, both here in the last 3 minutes) each
// offer one card to the other; when both have, the cards change hands. No chat or friendship needed.
import { createServerFn } from "@tanstack/react-start";
import { authMiddleware } from "@/lib/auth/middleware";
import { isCardId } from "@/lib/sightings/cards";

const NEAR_M = 200;
const FRESH = "3 minutes";
export type FieldPerson = { id: string; name: string; offerToMe: string | null; myOffer: string | null };

const sqlNow = async () => (await import("@/lib/db")).getSql();
const metres = (a: { lat: number; lon: number }, b: { lat: number; lon: number }) => {
  const r = 6371000, d = Math.PI / 180;
  const x = (b.lon - a.lon) * d * Math.cos(((a.lat + b.lat) / 2) * d);
  const y = (b.lat - a.lat) * d;
  return Math.sqrt(x * x + y * y) * r;
};

/** I'm here: who else is, and what have they offered me? */
export const fieldHere = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator((input: unknown) => {
    const r = (input ?? {}) as { lat?: unknown; lon?: unknown };
    const lat = Number(r.lat), lon = Number(r.lon);
    if (!Number.isFinite(lat) || !Number.isFinite(lon) || Math.abs(lat) > 90 || Math.abs(lon) > 180) throw new Error("No location.");
    return { lat, lon };
  })
  .handler(async ({ context, data }) => {
    const sql = await sqlNow();
    const me = context.userId;
    await sql`
      insert into sightings_field (user_id, lat, lon, seen_at) values (${me}, ${data.lat}, ${data.lon}, now())
      on conflict (user_id) do update set lat = excluded.lat, lon = excluded.lon, seen_at = now()
    `;
    const mine = await sql<{ offer_to: string | null; offer_card: string | null; last_gave: string | null; last_got: string | null }>`select offer_to, offer_card, last_gave, last_got from sightings_field where user_id = ${me}`;
    const swapped = mine[0]?.last_got ? { gave: mine[0].last_gave!, got: mine[0].last_got } : null;
    if (swapped) await sql`update sightings_field set last_gave = null, last_got = null where user_id = ${me}`;
    const rows = await sql<{ user_id: string; lat: number; lon: number; offer_to: string | null; offer_card: string | null; name: string }>`
      select f.user_id, f.lat, f.lon, f.offer_to, f.offer_card,
        coalesce(nullif(p.name, ''), nullif(u.name, ''), 'A hunter') as name
      from sightings_field f
      left join profiles p on p.user_id = f.user_id
      left join "user" u on u.id = f.user_id
      where f.user_id <> ${me} and f.seen_at > now() - ${FRESH}::interval
        and abs(f.lat - ${data.lat}) < 0.01 and abs(f.lon - ${data.lon}) < 0.01
    `;
    const people: FieldPerson[] = rows
      .filter((r) => metres(data, { lat: Number(r.lat), lon: Number(r.lon) }) <= NEAR_M)
      .map((r) => ({ id: r.user_id, name: r.name, offerToMe: r.offer_to === me ? r.offer_card : null, myOffer: mine[0]?.offer_to === r.user_id ? mine[0].offer_card : null }));
    return { people, swapped };
  });

/** Offer one of my cards (from packs or the market) to someone here; if they've offered me one, swap now. */
export const fieldOffer = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator((input: unknown) => {
    const r = (input ?? {}) as { to?: unknown; card?: unknown };
    const to = String(r.to ?? ""), card = r.card == null ? null : String(r.card);
    if (!to || (card !== null && !isCardId(card))) throw new Error("Pick someone and a card.");
    return { to, card };
  })
  .handler(async ({ context, data }) => {
    const sql = await sqlNow();
    const me = context.userId;
    const them = await sql<{ offer_to: string | null; offer_card: string | null; lat: number; lon: number; fresh: boolean }>`
      select offer_to, offer_card, lat, lon, seen_at > now() - ${FRESH}::interval as fresh from sightings_field where user_id = ${data.to}
    `;
    const here = await sql<{ lat: number; lon: number }>`select lat, lon from sightings_field where user_id = ${me}`;
    if (!them[0] || !them[0].fresh || !here[0] || metres({ lat: Number(here[0].lat), lon: Number(here[0].lon) }, { lat: Number(them[0].lat), lon: Number(them[0].lon) }) > NEAR_M) {
      return { done: null as null | { gave: string; got: string }, error: "They've moved on (field swaps are for people in the same place)." };
    }
    await sql`update sightings_field set offer_to = ${data.card ? data.to : null}, offer_card = ${data.card} where user_id = ${me}`;
    if (!data.card || them[0].offer_to !== me || !them[0].offer_card) return { done: null, error: null as string | null };
    // Both offered: swap, all or nothing, then clear both offers.
    const { swapCards } = await import("@/lib/sightings/market");
    const why = await swapCards(sql, me, [data.card], data.to, [them[0].offer_card]);
    if (why) return { done: null, error: why };
    await sql`update sightings_field set offer_to = null, offer_card = null where user_id = ${me}`;
    await sql`update sightings_field set offer_to = null, offer_card = null, last_gave = ${them[0].offer_card}, last_got = ${data.card} where user_id = ${data.to}`;
    return { done: { gave: data.card, got: them[0].offer_card }, error: null };
  });
