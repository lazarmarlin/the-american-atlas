/**
 * SIGHTINGS card market prices, in Bounty Bucks (the Hunt's money: photo-market.ts). Shared by the
 * phone (to show them) and the server (which decides them).
 *
 * The scale follows the photo market's (a Common photo is about $3, a Legendary about $50). Each card's
 * price moves a little every day, the same for everyone. There's no loop to farm: the counter buys a
 * card for about a quarter of what it sells it for, townsfolk pay about half, and a pack is worth less
 * than it costs however its cards are sold (about $20 at the counter, under $40 to townsfolk after the
 * fee; a pack is $40 to $52).
 */
import { CARDS, VARIANTS, baseOf, cardOf, isLegend, variantOf, type Card } from "@/lib/sightings/cards";
import { marketDay } from "@/lib/photo-market";

export { marketDay };
export const MARKET_FEE = 0.05; // the same cut Squatchslist takes (bounty.ts MARKET_FEE)
export const PACKS_PER_DAY = 2;
/** Wins against friends for a pack. */
export const WINS_PER_PACK = 3;
export const MAX_LISTINGS = 12;
/** A listing waits this long before a townsperson might buy it. */
export const TOWN_AFTER_MS = 2 * 3_600_000;

const BASE: Record<Card["rarity"], number> = { common: 2, uncommon: 3, rare: 6, ultra: 12, legendary: 25, sacred: 40 };

function hash01(s: string) {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return ((h >>> 0) % 100000) / 100000;
}
/** 0.75 to 1.3: today's mood for this card. */
const swing = (id: string, day: number) => 0.75 + hash01(`card|${id}|${day}`) * 0.55;

/** A print variant is worth its multiple of the card (VARIANTS). */
const mult = (id: string) => {
  const v = variantOf(id);
  const card = cardOf(id);
  // A field variant is worth 4× its card (and a print variant of it, its multiple on top).
  return (v ? VARIANTS[v].mult : 1) * (card.type === "cryptid" && card.of ? 4 : 1);
};
const swingOf = (id: string, day: number) => swing(baseOf(id), day);
/** What the counter pays you for one. */
export const sellPrice = (id: string, day = marketDay()) => Math.max(1, Math.round(BASE[cardOf(id).rarity] * mult(id) * swingOf(id, day)));
/** What the counter charges for one in today's stock. */
export const buyPrice = (id: string, day = marketDay()) => Math.max(4, Math.round(BASE[cardOf(id).rarity] * 4 * swing(id, day)));
/** What a townsperson thinks one's worth: they'll buy a listing at this or under. */
export const townValue = (id: string, day = marketDay()) => Math.max(2, Math.round(BASE[cardOf(id).rarity] * mult(id) * 2 * swingOf(id, day)));
/** An unopened pack in the market: its id where a card's would be. */
export const PACK = "pack";
/** What the counter pays for an unopened pack (less than its cards would fetch: opening is worth it). */
export const packSellPrice = (day = marketDay()) => Math.round(13 + hash01(`packsell|${day}`) * 5);
/** What townsfolk will pay for one, at most (under what the counter charges: no buy-and-resell loop). */
export const packTownValue = (day = marketDay()) => Math.round(26 + hash01(`packtown|${day}`) * 6);
export const packPrice = (day = marketDay()) => Math.round(40 + hash01(`pack|${day}`) * 12);

/** Today's stock at the counter: three Commons, an Uncommon, a Rare, and one more that's sometimes an Ultra Rare or a Legendary. */
export function counterStock(day = marketDay()): string[] {
  const pick = (pool: Card[], salt: string, taken: string[]) => {
    const left = pool.filter((c) => !taken.includes(c.id));
    return left[Math.floor(hash01(`stock|${day}|${salt}`) * left.length)]!.id;
  };
  const of = (r: Card["rarity"]) => CARDS.filter((c) => c.rarity === r && !(c.type === "cryptid" && c.of));
  const out: string[] = [];
  for (const salt of ["c1", "c2", "c3"]) out.push(pick(of("common"), salt, out));
  out.push(pick(of("uncommon"), "u1", out));
  out.push(pick(of("rare"), "r1", out));
  const roll = hash01(`legend|${day}`);
  out.push(pick(of(roll < 0.05 ? "sacred" : roll < 0.25 ? "legendary" : roll < 0.6 ? "ultra" : "rare"), "x1", out));
  return out;
}

/** The most of a card a deck can use (more than this are spares). */
export const deckCap = (id: string) => (isLegend(cardOf(id)) ? 1 : 2);
