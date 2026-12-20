/**
 * Equipment brands (shared by the phone and the server). The same kind of equipment comes from
 * different companies, each with its own stats and its own stock on the Exchange (the Brands
 * sector):
 *   - quality: how well it works. Kit: how strong its effect is (a Squatchmaster tripod steadies
 *     more than a Wobbleton). Bag gear: a chance it isn't used up (better brands last).
 *   - wear: how easily it breaks when bad luck strikes (under 1 is tougher, over 1 flimsier).
 *   - price: how much it costs next to plain gear; it also moves with the brand's stock.
 * Plain, unbranded gear is quality 1, wear 1, price 1.
 *
 * Where to get them: the three shops in Money each carry their own brands, and real places on the
 * hunt map hand out gear from the brands they stock (a hardware store has one, a visitor center
 * another). Own shares in a brand and its gear costs you less: 5% off at 10 shares, 10% at 25,
 * 15% at 50.
 */
import type { GearKind } from "@/lib/hunt-supplies";
import type { KitKind } from "@/lib/photo-market";

export type EquipKind = KitKind | GearKind;
export type StockBrandId =
  | "squatchmaster" | "blurrytech" | "wobbleton" | "probably" | "nightowl" | "pete"
  | "grainy" | "abominable" | "hoaxmart" | "spooky" | "cheapskate" | "rumor";
/** Not on the Exchange: the knockoff, and the weekend collabs (limited drops). */
export type ExtraBrandId = "squatchmastr" | "frontpage" | "nightwatch" | "dryspell" | "steadyfoot";
export type BrandId = StockBrandId | ExtraBrandId;

export type Brand = {
  id: BrandId;
  name: string;
  /** Its stock on the Exchange. */
  sym: string;
  tagline: string;
  quality: number;
  wear: number;
  price: number;
  color: string;
  emoji: string;
  makes: EquipKind[];
  /** A knockoff of this brand: it passes for it until it breaks. */
  fakeOf?: StockBrandId;
  /** A weekend collab of these two brands (limited drop, one each). */
  collab?: [StockBrandId, StockBrandId];
};

export const BRANDS: Brand[] = [
  { id: "squatchmaster", name: "Squatchmaster", sym: "SQCH", tagline: "For when you absolutely, positively have to photograph a legend.", quality: 1.3, wear: 0.6, price: 1.6, color: "#c9a54a", emoji: "🦶", makes: ["binoculars", "night-vision", "thermal", "tripod", "telephoto", "spotlight", "emf-meter", "trail-cam", "mic", "plaster-kit", "bait-cooler", "rain-cover", "cam-housing", "ghillie-suit"] },
  { id: "blurrytech", name: "Blurrytech", sym: "BLUR", tagline: "Every photo is evidence of something.", quality: 0.8, wear: 1.15, price: 0.6, color: "#7a8ea8", emoji: "🌫️", makes: ["binoculars", "trail-cam", "telephoto", "night-vision"] },
  { id: "wobbleton", name: "Wobbleton Tripod Co.", sym: "WOBL", tagline: "Steady-ish since 1974.", quality: 0.9, wear: 1, price: 0.75, color: "#8a6a4a", emoji: "🫨", makes: ["tripod", "ghillie-suit"] },
  { id: "probably", name: "Probably Waterproof Co.", sym: "DAMP", tagline: "Tested in light drizzle. Mostly.", quality: 1, wear: 0.5, price: 0.9, color: "#3d7ab5", emoji: "💧", makes: ["rain-cover", "cam-housing", "trail-cam", "bait-cooler"] },
  { id: "nightowl", name: "Night Owl & Associates", sym: "HOOT", tagline: "We're up. Are you?", quality: 1.2, wear: 0.9, price: 1.25, color: "#5a4a8a", emoji: "🦉", makes: ["night-vision", "thermal", "spotlight", "mic"] },
  { id: "pete", name: "Plastercast Pete's", sym: "PETE", tagline: "If it walked, Pete can cast it.", quality: 1.15, wear: 0.9, price: 0.95, color: "#d8d2c4", emoji: "🧱", makes: ["plaster-kit", "bait-cooler"] },
  { id: "grainy", name: "Grainy Images Inc.", sym: "GRNY", tagline: "Clarity is overrated.", quality: 0.85, wear: 1, price: 0.65, color: "#9a9a8a", emoji: "📼", makes: ["trail-cam", "telephoto", "cam-housing"] },
  { id: "abominable", name: "Abominable Supply Co.", sym: "ABOM", tagline: "Abominably reasonable prices.", quality: 1, wear: 1, price: 1, color: "#e2f0f8", emoji: "❄️", makes: ["binoculars", "night-vision", "thermal", "trail-cam", "plaster-kit", "tripod", "telephoto", "rain-cover", "cam-housing", "mic", "spotlight", "ghillie-suit", "emf-meter", "bait-cooler"] },
  { id: "hoaxmart", name: "Hoaxmart", sym: "HOAX", tagline: "Costumes so good, even we're not sure.", quality: 1.3, wear: 1.1, price: 1.2, color: "#8a3b2e", emoji: "🎭", makes: ["costume", "ghillie-suit"] },
  { id: "spooky", name: "Spooky Signals Ltd.", sym: "SPKY", tagline: "Picking up something. Probably static.", quality: 1.15, wear: 1, price: 1.1, color: "#4caf6e", emoji: "📡", makes: ["mic", "emf-meter"] },
  { id: "cheapskate", name: "Cheapskate Outdoors", sym: "SKAT", tagline: "Why pay more? (Please don't answer that.)", quality: 0.75, wear: 1.25, price: 0.5, color: "#e2553f", emoji: "🪙", makes: ["binoculars", "plaster-kit", "newspaper", "tripod", "rain-cover", "costume", "bait-cooler"] },
  { id: "rumor", name: "The Weekly Rumor", sym: "RUMR", tagline: "All the news that's fit to whisper.", quality: 1.2, wear: 1, price: 1.3, color: "#c4b48a", emoji: "🗞️", makes: ["newspaper"] },
];
/** The knockoff (sold at Cheapskate and handed out at a few places) and the weekend collabs. */
export const KNOCKOFF: Brand = { id: "squatchmastr", name: "Squatchmastr", sym: "", tagline: "For when you absolutely, positivly have to photograph a legend.", quality: 0.75, wear: 1.3, price: 0.55, color: "#b8963e", emoji: "🦶", makes: ["binoculars", "night-vision", "thermal", "tripod", "telephoto", "spotlight", "emf-meter"], fakeOf: "squatchmaster" };
export const COLLABS: Brand[] = [
  { id: "frontpage", name: "Hoaxmart × Weekly Rumor", sym: "", tagline: "The Front Page costume. Comes with its own headline.", quality: 1.6, wear: 0.8, price: 2.4, color: "#8a3b2e", emoji: "📰", makes: ["costume"], collab: ["hoaxmart", "rumor"] },
  { id: "nightwatch", name: "Night Owl × Squatchmaster", sym: "", tagline: "The Night Watch spotlight. Brighter than your future.", quality: 1.6, wear: 0.6, price: 2.4, color: "#5a4a8a", emoji: "🔦", makes: ["spotlight"], collab: ["nightowl", "squatchmaster"] },
  { id: "dryspell", name: "Pete's × Probably Waterproof", sym: "", tagline: "The Dry Spell bait cooler. Definitely waterproof. Pete checked.", quality: 1.6, wear: 0.5, price: 2.2, color: "#3d7ab5", emoji: "🧊", makes: ["bait-cooler"], collab: ["pete", "probably"] },
  { id: "steadyfoot", name: "Wobbleton × Squatchmaster", sym: "", tagline: "The Steadyfoot tripod. Finally, a Wobbleton that doesn't.", quality: 1.6, wear: 0.6, price: 2.3, color: "#8a6a4a", emoji: "🎥", makes: ["tripod"], collab: ["wobbleton", "squatchmaster"] },
];
export const ALL_BRANDS: Brand[] = [...BRANDS, KNOCKOFF, ...COLLABS];
export const brandById = new Map(ALL_BRANDS.map((b) => [b.id, b]));
export const isStockBrand = (id: string): id is StockBrandId => BRANDS.some((b) => b.id === id);
/** The badge art for a brand: the knockoff borrows the real one's until it has its own. */
export const badgeOf = (b: Brand, has: (n: string) => boolean) => (has(`brand-${b.id}`) ? `brand-${b.id}` : b.fakeOf ? `brand-${b.fakeOf}` : `brand-${b.id}`);
export const brandBySym = new Map(BRANDS.map((b) => [b.sym, b]));
export const isBrand = (id: string): id is BrandId => brandById.has(id as BrandId);
export const brandsFor = (kind: EquipKind) => BRANDS.filter((b) => b.makes.includes(kind));

// --- The three shops in Money

export type ShopId = "ridgeway" | "cheapskate" | "pro";
export const SHOPS: { id: ShopId; name: string; tagline: string; brands: (BrandId | "plain")[] }[] = [
  { id: "ridgeway", name: "Ridgeway Outfitters", tagline: "The usual. Plain gear and the dependable names.", brands: ["plain", "abominable", "wobbleton", "probably", "rumor"] },
  { id: "cheapskate", name: "Cheapskate Outdoors", tagline: "Prices so low they should be investigated.", brands: ["cheapskate", "blurrytech", "grainy", "hoaxmart", "squatchmastr"] },
  { id: "pro", name: "Squatchmaster Pro Shop", tagline: "Serious gear for serious people who are serious about Bigfoot.", brands: ["squatchmaster", "nightowl", "spooky", "pete"] },
];

// --- Real places: each one stocks a brand of each kind it hands out (or plain), the same for
// everyone, so a hardware store across town might carry Cheapskate while yours has Pete's.

function hash01(t: string) {
  let h = 2166136261;
  for (let i = 0; i < t.length; i++) h = Math.imul(h ^ t.charCodeAt(i), 16777619);
  h ^= h >>> 16;
  h = Math.imul(h, 0x85ebca6b);
  h ^= h >>> 13;
  return (h >>> 0) / 4294967296;
}
/** The brand a real place hands out for a kind of gear, or null (plain). */
export function placeBrand(placeId: string, kind: EquipKind): BrandId | null {
  // Now and then a place has knockoffs in (where Squatchmaster would be).
  const options: (BrandId | null)[] = [null, null, ...brandsFor(kind).map((b) => (b.id === "squatchmaster" && hash01(`fake|${placeId}`) < 0.35 ? "squatchmastr" : b.id))];
  return options[Math.floor(hash01(`place|${placeId}|${kind}`) * options.length)] ?? null;
}

// --- Labels on what you carry: bag items "brand:<kind>:<brand>", counting how many of a kind are
// that brand. Anything not labeled is plain. The server keeps the labels at or under how many you
// have (spending, selling or losing gear takes the plainest-brand labels first).

export const labelItem = (kind: EquipKind, brand: BrandId) => `brand:${kind}:${brand}`;
export function readLabel(item: string): { kind: EquipKind; brand: BrandId } | null {
  const m = /^brand:([a-z-]+):([a-z]+)$/.exec(item);
  return m && isBrand(m[2]!) ? { kind: m[1] as EquipKind, brand: m[2] as BrandId } : null;
}
/** Labels kept to what you have of each kind, best quality kept first. */
export function trimLabels(counts: Record<string, number>, labels: { kind: EquipKind; brand: BrandId; n: number }[]) {
  const out: Partial<Record<EquipKind, Partial<Record<BrandId, number>>>> = {};
  const byKind = new Map<EquipKind, typeof labels>();
  for (const l of labels) byKind.set(l.kind, [...(byKind.get(l.kind) ?? []), l]);
  for (const [kind, list] of byKind) {
    let room = counts[kind] ?? 0;
    for (const l of [...list].sort((a, b) => brandById.get(b.brand)!.quality - brandById.get(a.brand)!.quality)) {
      const n = Math.min(room, l.n);
      if (n > 0) (out[kind] ??= {})[l.brand] = n;
      room -= n;
    }
  }
  return out;
}

// --- What the stats do

/** Kit: how strong its effect is, scaled from plain (1). */
export const kitScale = (quality: number) => quality;
/** Bag gear: the chance a use doesn't use it up (only better brands: up to 30%). */
export const lastsChance = (quality: number) => Math.max(0, Math.min(0.3, (quality - 1) * 0.5));
/**
 * Single-use gear (binoculars, plaster, film…) and a catch:
 * - cheap gear sometimes lets you down: it's used up and the creature gets away (under plain only);
 * - better gear makes a clear photo likelier (cheap gear, less), so the dear brands earn their price.
 */
export const failsChance = (quality: number) => Math.max(0, Math.min(0.25, (1 - quality) * 0.6));
export const gearClearX = (quality: number) => Math.max(0.4, Math.min(2.5, quality ** 2.5));

/**
 * What a piece of single-use gear is really worth, for the shop: about what you pay per clear
 * photo (of a creature whose clear chance is `clearChance` with plain gear), counting that good
 * gear sometimes isn't used up and cheap gear sometimes fails and loses the catch.
 */
export function gearValue(price: number, quality: number, clearChance: number) {
  const fails = failsChance(quality);
  const lasts = lastsChance(quality);
  const clearPerUse = Math.min(0.9, clearChance * gearClearX(quality)) * (1 - fails);
  return {
    perClear: (price * (1 - lasts)) / clearPerUse,
    failsOneIn: fails > 0 ? Math.round(1 / fails) : null,
    lastsOneIn: lasts > 0 ? Math.round(1 / lasts) : null,
  };
}

/** The shop's line for it: "≈ $41 per clear photo · fails 1 in 7". */
export function gearValueWords(v: ReturnType<typeof gearValue>, money: (n: number) => string) {
  return [`≈ ${money(Math.round(v.perClear))} per clear photo`, v.failsOneIn ? `fails 1 in ${v.failsOneIn}` : null, v.lastsOneIn ? `1 in ${v.lastsOneIn} lasts twice` : null].filter(Boolean).join(" · ");
}
/** The gear a catch uses of a kind: the best you carry, branded or plain (plain is quality 1). */
export function gearToUse(total: number, labels: { brand: BrandId; n: number }[]): Brand | null {
  const plain = total - labels.reduce((n, l) => n + l.n, 0);
  const branded = labels.map((l) => brandById.get(l.brand)).filter((b): b is Brand => Boolean(b)).sort((a, b) => b.quality - a.quality)[0] ?? null;
  if (!branded) return null;
  // Plain beats a brand worse than plain, if you have any plain left.
  return plain > 0 && branded.quality < 1 ? null : branded;
}
/** Bad luck: the chance it survives anyway (wear under 1). */
export const survivesChance = (wear: number) => Math.max(0, Math.min(0.6, 1 - wear));
/** Rain covers and housings: how often they do their job (plain: always). */
export const worksChance = (quality: number) => Math.min(1, 0.55 + 0.45 * quality);
/** A costume: hoaxes in it get caught this much as often. */
export const hoaxCaughtX = (quality: number) => Math.max(0.5, Math.min(1.5, 2 - quality));

/** A brand's price on a day: its list price, scaled by the brand, nudged by its stock (half as much). */
export function brandPrice(list: number, brand: Brand | null, stockRatio = 1) {
  if (!brand) return list;
  return Math.max(1, Math.round(list * brand.price * Math.sqrt(Math.max(0.3, stockRatio))));
}
/** Shareholders: off that brand's gear, 5% a tier (10/25/50 shares). */
export const brandShareOff = (shares: number) => 0.05 * [10, 25, 50].filter((t) => shares >= t).length;

/** Stats in words, for the shops. */
export function statWords(b: Brand | null): string {
  if (!b) return "Plain: does the job.";
  const q = b.quality > 1.05 ? "works better" : b.quality < 0.95 ? "works worse" : "works as usual";
  const w = b.wear < 0.95 ? "tough" : b.wear > 1.05 ? "flimsy" : "average build";
  const p = b.price > 1.05 ? "pricey" : b.price < 0.95 ? "cheap" : "fair price";
  return `${q} · ${w} · ${p}`;
}

// --- Critter ads

export const AD_LINES: Record<StockBrandId, string[]> = {
  squatchmaster: ["Squatchmaster binoculars: see Bigfoot before Bigfoot sees you. (Results not guaranteed. Bigfoot not guaranteed.)", "Professionals trust Squatchmaster. Amateurs also trust Squatchmaster, but we charge them the same.", "The Squatchmaster tripod. So steady, your hands will feel inadequate."],
  blurrytech: ["Blurrytech: because a blurry photo is still a photo. Technically.", "Can't afford clear? Try Blurrytech. Every picture starts a conversation.", "Blurrytech trail cams. 50% off. 50% in focus."],
  wobbleton: ["Wobbleton tripods: steady-ish since 1974. Now with a third leg on most models.", "Why stand still when your tripod can do it for you? Mostly. Wobbleton.", "Wobbleton. The tripod that keeps you humble."],
  probably: ["Probably Waterproof rain covers. Tested in light drizzle and heavy optimism.", "Is it waterproof? Probably! That's our name and our promise.", "Probably Waterproof Co.: your gear survives the storm. Probably."],
  nightowl: ["Night Owl night vision: we're up. Are you? (Please go to bed.)", "When the sun goes down, Night Owl's prices go up. Night is premium time.", "Night Owl & Associates. Seeing in the dark since dark."],
  pete: ["Plastercast Pete's: if it walked, Pete can cast it. If it hovered, Pete is sorry.", "Pete's plaster sets in 20 minutes or your next bag is free. Pete is not a lawyer.", "Plastercast Pete's. The footprint you want, the plaster you deserve."],
  grainy: ["Grainy Images: clarity is overrated. Mystery is forever.", "Every Grainy Images trail cam comes with a free mystery. Specifically: what is that?", "Grainy Images Inc. Proudly blurring the line between evidence and noise."],
  abominable: ["Abominable Supply Co.: abominably reasonable prices on everything.", "Not too fancy, not too flimsy. Abominably average, and proud of it.", "Abominable Supply. We stock it all, including things we can't explain."],
  hoaxmart: ["Hoaxmart costumes: so convincing, even we're not sure anymore.", "Hoaxmart. For the cryptid in all of us. Zipper hidden at no extra charge.", "Bigfoot not showing up? Be the Bigfoot you want to see. Hoaxmart."],
  spooky: ["Spooky Signals parabolic mics: picking up something. Probably static. Maybe not.", "Spooky Signals EMF meters: it beeped, so something's there. Trust the beep.", "Spooky Signals Ltd. We hear things. Professionally."],
  cheapskate: ["Cheapskate Outdoors: why pay more? (Please don't answer that.)", "Gear so cheap it should be investigated. And it has been. Cheapskate Outdoors.", "Cheapskate binoculars: everything looks bigger, including the savings."],
  rumor: ["The Weekly Rumor: all the news that's fit to whisper.", "Read The Weekly Rumor. Sightings first, facts eventually.", "The Weekly Rumor. If we printed it, someone believed it."],
};
