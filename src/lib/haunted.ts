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

/**
 * A legendary's own spot, where OpenStreetMap has none to hunt (an observation tower is a supply
 * stop there, not a hunt spot): the place its story is about, so it turns up right there and not
 * at a trail half a mile off. Both the phone and the server add it, like the ghost towns.
 */
export const LEGEND_PREFIX = "legend:";
const LEGEND_HOMES: { id: string; kind: HuntSpot[1]; name: string; lat: number; lon: number }[] = [
  { id: "mount-davis-squatch", kind: "high", name: "Mount Davis Observation Tower", lat: 39.786, lon: -79.176 },
];
const isLegendHome = (spot: HuntSpot) => spot[0].startsWith(LEGEND_PREFIX);
export function legendHomeSpots(tile: string): HuntSpot[] {
  return LEGEND_HOMES.filter((h) => huntTileOf(h.lat, h.lon) === tile).map((h) => [`${LEGEND_PREFIX}${h.id}`, h.kind, h.name, h.lat, h.lon]);
}
/** The z10 tile a point is in (cryptids.ts huntTile, here to keep this file's imports type-only). */
function huntTileOf(lat: number, lon: number) {
  const n = 2 ** 10;
  const r = (lat * Math.PI) / 180;
  return `${Math.floor(((lon + 180) / 360) * n)}/${Math.floor(((1 - Math.log(Math.tan(r) + 1 / Math.cos(r)) / Math.PI) / 2) * n)}`;
}

/** A tile's spots with its ghost towns and legendaries' own spots added (once). */
export function withHaunts<T extends { spots: HuntSpot[] }>(tile: string, data: T): T {
  const extra = [...(data.spots.some(isHaunt) ? [] : hauntSpots(tile)), ...(data.spots.some(isLegendHome) ? [] : legendHomeSpots(tile))];
  if (!extra.length) return data;
  return { ...data, spots: [...data.spots, ...extra] };
}
