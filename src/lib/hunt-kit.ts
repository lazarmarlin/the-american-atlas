import { boostOf, type Species } from "@/lib/station";
/** The kit you own (tripod, telephoto…), as last heard from the server: read by the camera's dice. */
let owned = new Set<string>();

export function setOwnedKit(kit: string[]) {
  owned = new Set(kit);
}

export const hasKit = (kind: string) => owned.has(kind);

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
