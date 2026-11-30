/** The kit you own (tripod, telephoto…), as last heard from the server: read by the camera's dice. */
let owned = new Set<string>();

export function setOwnedKit(kit: string[]) {
  owned = new Set(kit);
}

export const hasKit = (kind: string) => owned.has(kind);

/** The pet along on hunts and its boost strength (station.ts petStrength: 0 when hungry). */
let pet: { species: string; strength: number } | null = null;

export function setPetAlong(next: { species: string; strength: number } | null) {
  pet = next;
}

/** The pet's boost strength, if this kind is along (else 0). */
export const petAlong = (species: string) => (pet?.species === species ? pet.strength : 0);
