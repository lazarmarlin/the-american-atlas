import { boostOf, type Species } from "@/lib/station";
import { brandById, type BrandId } from "@/lib/brands";
import { kitLifeX, type KitLife } from "@/lib/kit-life";
/** The kit you own (tripod, telephoto…), as last heard from the server: read by the camera's dice. */
let owned = new Set<string>();

export function setOwnedKit(kit: string[]) {
  owned = new Set(kit);
}

export const hasKit = (kind: string) => owned.has(kind);

/** Brands of what you carry (brands.ts), as last heard from the server: kind → brand → how many. */
let labels: Partial<Record<string, Partial<Record<string, number>>>> = {};
export function setLabels(next: typeof labels | undefined) {
  labels = next ?? {};
}
/** Each piece's model and wear (kit-life.ts), as last heard from the server. */
let lives: Record<string, KitLife> = {};
export function setKitLife(next: Record<string, KitLife> | undefined) {
  lives = next ?? {};
}
/** A kit you own: its brand's quality (plain: 1), less for wear and an old model; 0 if you don't have it. */
export function kitQ(kind: string): number {
  if (!owned.has(kind)) return 0;
  const brand = Object.keys(labels[kind] ?? {})[0];
  return (brand ? (brandById.get(brand as BrandId)?.quality ?? 1) : 1) * kitLifeX(lives[kind]);
}
/** One of what you carry of a kind, picked by how many of each brand: its brand, or null (plain). */
export function brandOfOne(kind: string, total: number, roll = Math.random()): BrandId | null {
  const mine = labels[kind] ?? {};
  let at = roll * Math.max(1, total);
  for (const [b, n] of Object.entries(mine)) {
    at -= n ?? 0;
    if (at < 0) return b as BrandId;
  }
  return null;
}

/** The pet along on hunts and its boost strength (station.ts petStrength: 0 when hungry). */
let pet: { species: string | null; breed?: string | null; strength: number; extra?: Partial<Record<Species, number>>; research?: Partial<Record<Species, number>> } | null = null;

export function setPetAlong(next: { species: string | null; breed?: string | null; strength: number; extra?: Partial<Record<Species, number>>; research?: Partial<Record<Species, number>> } | null) {
  pet = next;
}

/** The pet's boost strength, if this kind is along (else 0). */
/** (Its own kind's boost, plus its breed's talent if that's this kind: station.ts BREED_PERK.) */
export const petAlong = (species: string) => boostOf(pet, species as Species);

/** What you've learned in the research tree (research.ts), as last heard from the server. */
let known = new Set<string>();
export function setKnown(nodes: string[]) {
  known = new Set(nodes);
}
export const knows = (id: string) => known.has(id);
