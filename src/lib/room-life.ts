/**
 * Life in your room (the Station tab), shared by the phone and the server:
 *
 * - Gifts: overnight, each pet that's been fed in the last day and a half may leave you
 *   something by morning: an ingredient it fancies, a feather, or (rarely) a keepsake you can't
 *   buy. Worked out from the pet and the day, so the server and phone agree.
 * - The window: shows the real time of day and the weather outside. Now and then (PEEK_PER_MILLE
 *   of PEEK_MS slots) something peeks in. Tap it in time to photograph it: a little cash, more the
 *   first time you've seen that kind.
 */
import { CREATURES, type Creature } from "@/lib/cryptids";
import type { Species } from "@/lib/station";
import type { Ingredient } from "@/lib/hunt-recipes";

function hash01(s: string) {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619);
  h ^= h >>> 16;
  h = Math.imul(h, 0x85ebca6b);
  h ^= h >>> 13;
  h = Math.imul(h, 0xc2b2ae35);
  h ^= h >>> 16;
  return (h >>> 0) / 4294967296;
}

// --- Gifts

export type Gift = { kind: "ing"; ing: Ingredient } | { kind: "feather" } | { kind: "keepsake"; id: string };
export const GIFT_CHANCE = 0.45;
/** How long a pet can go unfed and still bring something (it was fed "last night"). */
export const GIFT_FED_MS = 36 * 3_600_000;
/** Gifts wait this many days to be picked up. */
export const GIFT_KEEP_DAYS = 3;
export const KEEPSAKES = ["old-compass", "arrowhead-box", "driftwood", "brass-lantern"];
const FANCY: Partial<Record<Species, Ingredient>> = {
  hound: "meat",
  cat: "fish",
  raven: "meat",
  owl: "meat",
  ferret: "meat",
  bat: "produce",
  tortoise: "produce",
  possum: "sugar",
  raccoon: "sugar",
  skunk: "sugar",
  goat: "produce",
  pig: "produce",
  jackalope: "produce",
};
const FEATHERY: string[] = ["raven", "owl", "parrot"];

/** What a pet left you on a day (Eastern days, marketDay), or nothing. */
export function giftFor(petId: string, species: Species, day: number): Gift | null {
  const seed = `gift|${petId}|${day}`;
  if (hash01(seed) >= GIFT_CHANCE) return null;
  const r = hash01(`${seed}|what`);
  if (r < 0.06) return { kind: "keepsake", id: KEEPSAKES[Math.floor(hash01(`${seed}|k`) * KEEPSAKES.length)]! };
  if (r < (FEATHERY.includes(species) ? 0.6 : 0.3)) return { kind: "feather" };
  return { kind: "ing", ing: hash01(`${seed}|i`) < 0.7 && FANCY[species] ? FANCY[species]! : (["flour", "meat", "fish", "produce", "sugar"] as Ingredient[])[Math.floor(hash01(`${seed}|j`) * 5)]! };
}

// --- The window and what peeks in

export const PEEK_MS = 10 * 60_000;
export const PEEK_PER_MILLE = 110;
export const PEEK_PAY_NEW = 8;
export const PEEK_PAY = 2;
const peekable = () => CREATURES.filter((c) => !c.sacred && !c.preview && c.tier !== "legendary");

/** Who's peeking in the window in a slot (the same for everyone), or nobody. */
export function peekAt(slot: number): Creature | null {
  if (hash01(`peek|${slot}`) * 1000 >= PEEK_PER_MILLE) return null;
  const list = peekable();
  return list[Math.floor(hash01(`peek|${slot}|who`) * list.length)] ?? null;
}
export const peekSlot = (at = Date.now()) => Math.floor(at / PEEK_MS);

/** What the sky looks like at an hour (local, 0–24). */
export type SkyPhase = "night" | "dawn" | "day" | "dusk";
export function phaseAt(hour: number): SkyPhase {
  if (hour < 5.5 || hour >= 20.5) return "night";
  if (hour < 7.5) return "dawn";
  if (hour < 18.5) return "day";
  return "dusk";
}
