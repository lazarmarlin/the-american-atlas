/**
 * What the three shops in Hollow Creek sell, in the town's words: the kinds of gear by aisle, what each
 * brand is like in plain words, and buying (the same server calls as the classic shop: buyItem for plain
 * gear at Hal's, buyBranded for a brand at the shop that carries it). Prices come from your wallet, so
 * they're today's, with your shareholder and other discounts already in.
 */
import { KIT, KIT_KINDS, type KitKind } from "@/lib/photo-market";
import { GEAR_GLYPHS, GEAR_KINDS, GEAR_NAMES, type GearKind } from "@/lib/hunt-supplies";
import { brandById, brandShareOff, SHOPS, type BrandId, type ShopId } from "@/lib/brands";
import { useWallet } from "@/lib/hunt-wallet";
import type { Wallet } from "@/lib/bounty";

export type Kind = KitKind | GearKind;
export type Make = BrandId | "plain";

export const isKit = (k: string): k is KitKind => (KIT_KINDS as string[]).includes(k);
export const itemOf = (k: Kind) => (isKit(k) ? `kit:${k}` : `gear:${k}`);
export const kindName = (k: Kind) => (isKit(k) ? KIT[k].name : GEAR_NAMES[k]);
export const kindGlyph = (k: Kind) => (isKit(k) ? KIT[k].emoji : GEAR_GLYPHS[k]);
export const kindWhat = (k: Kind): string =>
  isKit(k)
    ? KIT[k].what
    : ({
        binoculars: "See tracks and spots from farther off.",
        "night-vision": "Night catches come easier.",
        thermal: "Spot warm bodies through brush and fog.",
        "trail-cam": "Strap it to a tree. It watches while you sleep.",
        "plaster-kit": "Take a footprint home as proof.",
        newspaper: "Wrap things. Read old sightings.",
      } as Record<GearKind, string>)[k];

/** The aisles, in the order you'd walk them. */
export const AISLES: { name: string; kinds: Kind[] }[] = [
  { name: "Optics & cameras", kinds: ["binoculars", "trail-cam", "telephoto", "tripod"] },
  { name: "After dark", kinds: ["night-vision", "thermal", "spotlight", "emf-meter", "mic"] },
  { name: "Casting & bait", kinds: ["plaster-kit", "bait-cooler", "newspaper"] },
  { name: "Weather", kinds: ["rain-cover", "cam-housing"] },
  { name: "Camo", kinds: ["ghillie-suit", "costume"] },
];

/** What a brand makes that a shop sells (plain: everything, at Hal's). */
export function makesAt(shop: ShopId, kind: Kind): Make[] {
  const s = SHOPS.find((x) => x.id === shop)!;
  return s.brands.filter((b) => b === "plain" || brandById.get(b)!.makes.includes(kind));
}

export const makeName = (m: Make) => (m === "plain" ? "Plain" : brandById.get(m)!.name);
/** What it says on the box: the short name. */
const SHORT: Partial<Record<Make, string>> = { abominable: "Abominable", probably: "Probably Waterproof", nightowl: "Night Owl", pete: "Pete's", grainy: "Grainy", cheapskate: "Cheapskate", wobbleton: "Wobbleton", rumor: "Weekly Rumor", spooky: "Spooky Signals" };
export const shortName = (m: Make) => SHORT[m] ?? makeName(m);
/** "night vision", but "EMF meter". */
export const lower = (n: string) => (/^[A-Z]{2}/.test(n) ? n : n[0]!.toLowerCase() + n.slice(1));
/** "Night Owl thermal camera". */
export const itemName = (k: Kind, m: Make) => `${shortName(m)} ${lower(kindName(k))}`;
export const makeColor = (m: Make) => (m === "plain" ? "#c9a877" : brandById.get(m)!.color);

/** Today's price of a kind in a make, from your wallet (null: not sold today). */
export function priceOf(w: Wallet, kind: Kind, m: Make): number | null {
  const item = itemOf(kind);
  return (m === "plain" ? w.prices[item] : w.brandPrices?.[`${item}|${m}`]) ?? null;
}

/** How a make compares, 1 to 5: how well it works and how well it holds up (plain is 3 and 3). */
export function stars(m: Make) {
  const b = m === "plain" ? { quality: 1, wear: 1 } : brandById.get(m)!;
  const clamp = (n: number) => Math.max(1, Math.min(5, Math.round(n)));
  return { works: clamp(3 + (b.quality - 1) / 0.12), holds: clamp(3 + (1 - b.wear) / 0.2) };
}

/** Your shares in a brand, if it's on the Exchange, and what they knock off its gear. */
export function shareholder(m: Make, holdings: { sym: string; shares: number }[] | undefined) {
  const sym = m === "plain" ? "" : brandById.get(m)!.sym;
  const shares = sym ? (holdings?.find((h) => h.sym === sym)?.shares ?? 0) : 0;
  return { sym, shares, off: brandShareOff(shares) };
}

/** Why you can't buy it, or null. */
export function cantBuy(w: Wallet, kind: Kind, m: Make): string | null {
  const price = priceOf(w, kind, m);
  if (!price) return "Not on the shelf today.";
  if (isKit(kind)) {
    const mine = m === "plain" ? w.kit.includes(kind) && !Object.keys(w.brands?.[kind] ?? {}).length : Boolean(w.brands?.[kind]?.[m as BrandId]);
    if (mine) return "You already have this one.";
  } else if ((w.gear[kind] ?? 0) >= w.gearCap) return `Your bag's full of ${kindName(kind).toLowerCase()}.`;
  if (w.cash < price) return "Not enough cash.";
  return null;
}

/** Buy one: plain gear at Hal's, a brand at the shop that carries it. Throws the shop's own words. */
export async function buyOne(shop: ShopId, kind: Kind, m: Make) {
  const b = await import("@/lib/bounty");
  const item = itemOf(kind);
  const w = m === "plain" ? await b.buyItem({ data: { item } }) : await b.buyBranded({ data: { item, brand: m, shop } });
  useWallet.getState().set(w);
  return w;
}

export const allKinds: Kind[] = [...GEAR_KINDS, ...KIT_KINDS];
