/**
 * The Wanderer: each month (ROAM_CYCLE_DAYS) one legendary leaves home and roams the country,
 * staying ROAM_DAYS near each of ten cities in turn. Its lair is a few miles out of town; it turns
 * up at the hunt spot nearest the lair (within LAIR_MILES), now and then (LAIR_PER_MILLE a window),
 * for hunters at LEGEND_LEVEL and up. Worked out from the clock, like everything else: the same
 * for everyone, and the server's catch check agrees (cryptids.ts spawnsFor).
 *
 * No imports from cryptids.ts (it imports this): the list of legendaries is passed in.
 */

export const ROAM_DAYS = 3;
export const STOPS = 10;
export const ROAM_CYCLE_DAYS = ROAM_DAYS * STOPS;
export const LAIR_MILES = 3;
export const LAIR_PER_MILLE = 350;
const DAY = 86_400_000;
/** Day one of the first roam (2026-01-01 UTC). */
const ROAM_EPOCH = Date.UTC(2026, 0, 1);

export type Metro = { name: string; state: string; lat: number; lon: number };
export const METROS: Metro[] = [
  { name: "Seattle", state: "WA", lat: 47.61, lon: -122.33 },
  { name: "Portland", state: "OR", lat: 45.52, lon: -122.68 },
  { name: "Sacramento", state: "CA", lat: 38.58, lon: -121.49 },
  { name: "Los Angeles", state: "CA", lat: 34.05, lon: -118.24 },
  { name: "Phoenix", state: "AZ", lat: 33.45, lon: -112.07 },
  { name: "Las Vegas", state: "NV", lat: 36.17, lon: -115.14 },
  { name: "Salt Lake City", state: "UT", lat: 40.76, lon: -111.89 },
  { name: "Boise", state: "ID", lat: 43.62, lon: -116.2 },
  { name: "Denver", state: "CO", lat: 39.74, lon: -104.99 },
  { name: "Albuquerque", state: "NM", lat: 35.08, lon: -106.65 },
  { name: "Dallas", state: "TX", lat: 32.78, lon: -96.8 },
  { name: "Houston", state: "TX", lat: 29.76, lon: -95.37 },
  { name: "Austin", state: "TX", lat: 30.27, lon: -97.74 },
  { name: "Oklahoma City", state: "OK", lat: 35.47, lon: -97.52 },
  { name: "Kansas City", state: "MO", lat: 39.1, lon: -94.58 },
  { name: "Omaha", state: "NE", lat: 41.26, lon: -95.94 },
  { name: "Minneapolis", state: "MN", lat: 44.98, lon: -93.27 },
  { name: "Chicago", state: "IL", lat: 41.88, lon: -87.63 },
  { name: "Milwaukee", state: "WI", lat: 43.04, lon: -87.91 },
  { name: "Detroit", state: "MI", lat: 42.33, lon: -83.05 },
  { name: "Indianapolis", state: "IN", lat: 39.77, lon: -86.16 },
  { name: "Columbus", state: "OH", lat: 39.96, lon: -83.0 },
  { name: "Cleveland", state: "OH", lat: 41.5, lon: -81.69 },
  { name: "Pittsburgh", state: "PA", lat: 40.44, lon: -80.0 },
  { name: "Nashville", state: "TN", lat: 36.16, lon: -86.78 },
  { name: "Louisville", state: "KY", lat: 38.25, lon: -85.76 },
  { name: "Atlanta", state: "GA", lat: 33.75, lon: -84.39 },
  { name: "Charlotte", state: "NC", lat: 35.23, lon: -80.84 },
  { name: "New Orleans", state: "LA", lat: 29.95, lon: -90.07 },
  { name: "Birmingham", state: "AL", lat: 33.52, lon: -86.81 },
  { name: "Orlando", state: "FL", lat: 28.54, lon: -81.38 },
  { name: "Miami", state: "FL", lat: 25.76, lon: -80.19 },
  { name: "Richmond", state: "VA", lat: 37.54, lon: -77.44 },
  { name: "Washington", state: "DC", lat: 38.91, lon: -77.04 },
  { name: "Philadelphia", state: "PA", lat: 39.95, lon: -75.17 },
  { name: "New York", state: "NY", lat: 40.71, lon: -74.01 },
  { name: "Boston", state: "MA", lat: 42.36, lon: -71.06 },
  { name: "Albany", state: "NY", lat: 42.65, lon: -73.76 },
  { name: "Burlington", state: "VT", lat: 44.48, lon: -73.21 },
  { name: "Portland", state: "ME", lat: 43.66, lon: -70.26 },
];

function hash01(s: string) {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619);
  // murmur3's finalizer: FNV alone barely mixes the last characters.
  h ^= h >>> 16;
  h = Math.imul(h, 0x85ebca6b);
  h ^= h >>> 13;
  h = Math.imul(h, 0xc2b2ae35);
  h ^= h >>> 16;
  return (h >>> 0) / 4294967296;
}

export type Roam = {
  /** The legendary wandering this cycle. */
  id: string;
  metro: Metro;
  /** Where it's holed up: a few miles out of town. */
  lair: [number, number];
  /** Day of its stay (0, 1, 2) and when the stay started and ends. */
  day: number;
  since: number;
  until: number;
  /** Miles and compass direction from downtown to the lair. */
  miles: number;
  toward: string;
};

const COMPASS = ["north", "northeast", "east", "southeast", "south", "southwest", "west", "northwest"];

/** Where this cycle's Wanderer is at a moment (null before the first roam, or with no legendaries). */
export function roamAt(at: number, legendIds: string[]): Roam | null {
  if (!legendIds.length || at < ROAM_EPOCH) return null;
  const dayN = Math.floor((at - ROAM_EPOCH) / DAY);
  const cycle = Math.floor(dayN / ROAM_CYCLE_DAYS);
  const stop = Math.floor((dayN % ROAM_CYCLE_DAYS) / ROAM_DAYS);
  const sorted = [...legendIds].sort();
  const id = sorted[Math.floor(hash01(`roam|${cycle}`) * sorted.length)]!;
  // Ten different cities this cycle, in a seeded order.
  const order = METROS.map((m, i) => ({ i, k: hash01(`roamcity|${cycle}|${i}`) })).sort((a, b) => a.k - b.k);
  const metro = METROS[order[stop]!.i]!;
  const angle = hash01(`roamdir|${cycle}|${stop}`) * Math.PI * 2;
  const miles = 3 + hash01(`roammi|${cycle}|${stop}`) * 6;
  const lat = metro.lat + (Math.cos(angle) * miles) / 69;
  const lon = metro.lon + (Math.sin(angle) * miles) / (69 * Math.cos((metro.lat * Math.PI) / 180));
  const since = ROAM_EPOCH + (cycle * ROAM_CYCLE_DAYS + stop * ROAM_DAYS) * DAY;
  const deg = ((angle * 180) / Math.PI + 360) % 360;
  return { id, metro, lair: [lat, lon], day: dayN - (cycle * ROAM_CYCLE_DAYS + stop * ROAM_DAYS), since, until: since + ROAM_DAYS * DAY, miles: Math.round(miles), toward: COMPASS[Math.round(deg / 45) % 8]! };
}
