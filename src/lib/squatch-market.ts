/**
 * The market on Squatchslist (it used to be Money › Friends): photos, film, pet goods, used kit and
 * pets players list, open to anyone. Townsfolk (cast.ts) take an interest:
 *  - Offers: about every other day a listing gets an offer from someone in town, under what it's
 *    worth; it lasts a day, and the seller takes it or lets it go.
 *  - Buys: a listing priced at about what it's worth (or less) sometimes just gets bought, a couple
 *    of hours or more after it went up.
 * What a townsperson buys leaves the game with them. Server only (squatch-desk.ts calls it).
 */
import type { Listing } from "@/lib/bounty";
import { CAST } from "@/lib/cast";
import { creatureById, hash } from "@/lib/cryptids";
import { bureauPrice, filmPrice, KIT, marketDay } from "@/lib/photo-market";

type Sql = Awaited<ReturnType<typeof import("@/lib/db").getSql>>;

/** How long an offer stands. */
export const OFFER_MS = 24 * 3_600_000;
/** A listing waits this long before a townsperson might just buy it. */
const BUY_AFTER_MS = 2 * 3_600_000;
/** Out of 100: the chance a listing gets an offer on a given day, and gets bought (when fairly priced). */
const OFFER_ODDS = 45;
const BUY_ODDS = 30;
/**
 * Murkari (food, gear, ingredients, pet goods you list from your phone) moves faster: looked at
 * after 20 minutes, then a fair price has a chance every hour and an offer every few hours, so a
 * fairly priced listing usually goes within a few hours.
 */
const MURKARI_AFTER_MS = 20 * 60_000;
const MURKARI_BUY_ODDS = 35;
const MURKARI_OFFER_ODDS = 30;
/** The town pays this much over the Exchange's price for food and gear listed on Murkari. */
export const MURKARI_X = 1.3;
const murkariGood = (l: Listing) => l.what === "item" && Boolean(l.item) && /^(gear|ing|spec|bait):/.test(l.item ?? "");

/** About what a listing is worth to the town (the Bureau's price for a photo, the store's for film…). */
export async function fairValue(l: Listing): Promise<number> {
  if (l.photo) {
    const creature = creatureById.get(l.photo.kind);
    if (!creature) return 10;
    const price = bureauPrice({ creature, clear: l.photo.clear, size: l.photo.size, notable: Boolean(l.photo.notable), grade: l.photo.grade, enhanced: l.photo.enhanced }, "", 0).amount;
    // Trail cam footage (bounty.ts TRAIL_CAM_X): the town knows it's worth less too.
    if (l.photo.specimenId.startsWith("tc-")) {
      const { TRAIL_CAM_X } = await import("@/lib/bounty");
      return Math.max(1, Math.round(price * TRAIL_CAM_X));
    }
    return price;
  }
  if (l.what === "film") return filmPrice(marketDay()) * Math.max(1, l.rolls ?? 1);
  if (l.what === "pet" && l.pet) return Math.round((110 + 14 * l.pet.level) * (l.pet.variant ? 2 : 1));
  if (l.item && murkariGood(l)) {
    // Food, gear and ingredients (Murkari): a bit over what the Exchange pays today (the town skips the middleman).
    const { sellValue } = await import("@/lib/exchange");
    const each = sellValue(l.item);
    if (each != null) return Math.max(1, Math.round(each * MURKARI_X)) * (l.qty ?? 1);
  }
  if (l.item) {
    const { readSpare } = await import("@/lib/brand-events");
    const spare = readSpare(l.item);
    if (spare) return Math.max(1, Math.round(KIT[spare.kind].price * (spare.broken ? 0.2 : 0.5)));
    const { STYLE_ITEMS } = await import("@/lib/station");
    const st = STYLE_ITEMS.find((x) => x.item === l.item);
    if (st) return Math.max(1, Math.round(st.list * 0.8)) * (l.qty ?? 1);
  }
  return 10;
}

const BUYERS = CAST.filter((c) => !["vance", "bernard"].includes(c.id));
const buyerOf = (key: string) => BUYERS[hash(key) % BUYERS.length]!;

let lastStir = 0;
/**
 * Townsfolk go through what's listed: offers lapse, new ones come in, some things get bought.
 * Same answers all day for a listing (hashed by day), so running it again changes nothing.
 * At most every few minutes (`force` for tests; `sure` makes the dice land, in tests).
 */
export async function stirMarket(sql: Sql, force = false, sure?: "buy" | "offer") {
  const now = Date.now();
  if (!force && now - lastStir < 3 * 60_000) return;
  lastStir = now;
  await sql`update market_offers set state = 'expired' where state = 'open' and expires_at < now()`;
  const { toListing } = await import("@/lib/bounty");
  const rows = await sql<Record<string, unknown>>`
    select * from market_listings where sold_at is null and closed_at is null
      and (created_at < now() - interval '1 hour' or (what = 'item' and created_at < now() - interval '20 minutes'))
    order by created_at desc limit 160
  `;
  const day = marketDay(now);
  for (const row of rows) {
    const l = toListing(row, "");
    const fair = await fairValue(l);
    const age = now - l.at;
    const fast = l.what === "item";
    // Murkari's dice roll every hour (offers every 3); everything else's once a day.
    const slot = fast ? Math.floor(now / 3_600_000) : day;
    const offerSlot = fast ? Math.floor(now / (3 * 3_600_000)) : day;
    // Bought outright: priced at about what it's worth, or less.
    if (age >= (fast ? MURKARI_AFTER_MS : BUY_AFTER_MS) && l.price <= fair * 1.1 && (sure === "buy" || (sure !== "offer" && hash(`${l.id}|${slot}|buy`) % 100 < (fast ? MURKARI_BUY_ODDS : BUY_ODDS)))) {
      const { npcBuyMarket } = await import("@/lib/bounty");
      if (await npcBuyMarket(sql, l.id, buyerOf(`${l.id}|buyer`).handle, l.price)) continue;
    }
    // An offer, under what it's worth (and under what you're asking).
    if (sure !== "offer" && hash(`${l.id}|${offerSlot}|offer`) % 100 >= (fast ? MURKARI_OFFER_ODDS : OFFER_ODDS)) continue;
    const id = `mo-${l.id.slice(3)}-${offerSlot}`;
    const price = Math.min(l.price - 1, Math.round(fair * (0.65 + (hash(`${l.id}|${day}|much`) % 40) / 100)));
    if (price < 1) continue;
    await sql`
      insert into market_offers (id, listing_id, who, price, expires_at)
      values (${id}, ${l.id}, ${buyerOf(`${l.id}|${day}`).handle}, ${price}, ${new Date(now + OFFER_MS)})
      on conflict (id) do nothing
    `;
  }
}

export type MarketOffer = { id: string; who: string; name: string; emoji: string; price: number; expires: number };

/** The open offers on these listings (yours), newest first. */
export async function offersOn(sql: Sql, ids: string[]): Promise<Map<string, MarketOffer[]>> {
  const out = new Map<string, MarketOffer[]>();
  if (!ids.length) return out;
  const rows = await sql<{ id: string; listing_id: string; who: string; price: number; expires_at: unknown }>`
    select id, listing_id, who, price, expires_at from market_offers
    where state = 'open' and expires_at > now() and listing_id = any(${ids}) order by created_at desc
  `;
  for (const r of rows) {
    const c = CAST.find((x) => x.handle.toLowerCase() === r.who.toLowerCase());
    const list = out.get(r.listing_id) ?? [];
    list.push({ id: r.id, who: r.who, name: c?.name ?? r.who, emoji: c?.emoji ?? "🙂", price: Number(r.price), expires: new Date(String(r.expires_at)).getTime() });
    out.set(r.listing_id, list);
  }
  return out;
}

/** Take an offer (the seller): the townsperson buys it at that price. Or turn it down. */
export async function answerOffer(sql: Sql, me: string, offerId: string, take: boolean) {
  const o = (await sql<{ listing_id: string; who: string; price: number }>`
    select o.listing_id, o.who, o.price from market_offers o join market_listings l on l.id = o.listing_id
    where o.id = ${offerId} and o.state = 'open' and o.expires_at > now() and l.seller_id = ${me}
  `)[0];
  if (!o) throw new Error("That offer's gone.");
  if (!take) {
    await sql`update market_offers set state = 'declined' where id = ${offerId}`;
    return { sold: false, price: 0 };
  }
  const { npcBuyMarket } = await import("@/lib/bounty");
  if (!(await npcBuyMarket(sql, o.listing_id, o.who, Number(o.price), me))) throw new Error("That listing's gone.");
  return { sold: true, price: Number(o.price) };
}
