// Ghost towns in Cryptid Hunt: every ghost town is a ruins spot, and at night it's haunted:
// ghosts (glowing ruins and cemetery creatures) turn up there far more often, at any hour of the dark.
// Both the phone and the server add these spots to a tile, so a catch at one checks out.
import type { HuntSpot } from "@/lib/cryptids";
import HAUNTED from "@/lib/haunted-spots.json";

export const HAUNT_PREFIX = "haunt:";
const BY_TILE = HAUNTED as unknown as Record<string, [string, string, number, number][]>;

export const isHaunt = (spot: HuntSpot | string) => (typeof spot === "string" ? spot : spot[0]).startsWith(HAUNT_PREFIX);

/** Dark enough for ghosts: 8pm to 5am, sun time at the spot. */
export const hauntedHour = (hour: number) => hour >= 20 || hour < 5;

/** Out of a thousand, how often a haunted ghost town has something in it each window. */
export const HAUNT_PER_MILLE = 650;

/** The tile's ghost towns, as hunt spots. */
export function hauntSpots(tile: string): HuntSpot[] {
  return (BY_TILE[tile] ?? []).map(([id, name, lat, lon]) => [`${HAUNT_PREFIX}${id}`, "ruins", name, lat, lon]);
}

/** A tile's spots with its ghost towns added (once). */
export function withHaunts<T extends { spots: HuntSpot[] }>(tile: string, data: T): T {
  const extra = hauntSpots(tile);
  if (!extra.length || data.spots.some(isHaunt)) return data;
  return { ...data, spots: [...data.spots, ...extra] };
}
