/**
 * How far away you are, in whatever unit you'd like your friends to see it in.
 * Real miles, or something less practical. Lengths are in meters, roughly.
 */
export type DistanceUnit = {
  id: string;
  one: string;
  many: string;
  meters: number;
};

export const MILES: DistanceUnit = { id: "miles", one: "mile", many: "miles", meters: 1609.344 };

export const DISTANCE_UNITS: DistanceUnit[] = [
  MILES,
  { id: "bananas", one: "banana", many: "bananas", meters: 0.18 },
  { id: "hot-dogs", one: "hot dog", many: "hot dogs", meters: 0.15 },
  { id: "rubber-ducks", one: "rubber duck", many: "rubber ducks", meters: 0.1 },
  { id: "shopping-carts", one: "shopping cart", many: "shopping carts", meters: 0.9 },
  { id: "smoots", one: "smoot", many: "smoots", meters: 1.702 },
  { id: "bigfoot-strides", one: "Bigfoot stride", many: "Bigfoot strides", meters: 2.5 },
  { id: "mothman-wingspans", one: "Mothman wingspan", many: "Mothman wingspans", meters: 3 },
  { id: "giraffes", one: "giraffe", many: "giraffes", meters: 5.5 },
  { id: "school-buses", one: "school bus", many: "school buses", meters: 13.7 },
  { id: "blue-whales", one: "blue whale", many: "blue whales", meters: 25 },
  { id: "statues-of-liberty", one: "Statue of Liberty", many: "Statues of Liberty", meters: 93 },
  { id: "football-fields", one: "football field", many: "football fields", meters: 109.7 },
  { id: "empire-state-buildings", one: "Empire State Building", many: "Empire State Buildings", meters: 443 },
  { id: "golden-gate-bridges", one: "Golden Gate Bridge", many: "Golden Gate Bridges", meters: 2737 },
  { id: "route-66s", one: "Route 66", many: "Route 66s", meters: 3_940_000 },
];

export function unitById(id: string | null | undefined): DistanceUnit {
  return DISTANCE_UNITS.find((u) => u.id === id) ?? MILES;
}

/** A count people can read: 4,812 · 12.3 · 0.04 · 1.2 million. */
function amount(n: number) {
  if (n >= 1_000_000) return `${(n / 1_000_000).toFixed(n >= 10_000_000 ? 0 : 1).replace(/\.0$/, "")} million`;
  if (n >= 100) return Math.round(n).toLocaleString("en-US");
  if (n >= 10) return n.toFixed(0);
  if (n >= 1) return n.toFixed(1).replace(/\.0$/, "");
  return n.toFixed(n >= 0.1 ? 1 : 2);
}

/**
 * "4,812 bananas away". `miles` is null when you're too close to say
 * (under a mile; the server doesn't say how far under).
 */
export function sayDistance(miles: number | null, unit: DistanceUnit): string {
  if (miles === null) {
    if (unit.id === "miles") return "Under a mile away";
    return `Under ${amount(MILES.meters / unit.meters)} ${unit.many} away`;
  }
  const n = (miles * MILES.meters) / unit.meters;
  const word = amount(n) === "1" ? unit.one : unit.many;
  return `${amount(n)} ${word} away`;
}
