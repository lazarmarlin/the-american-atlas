/**
 * Pickup reach (hunt-reach.ts), without a browser:
 *   npx tsx --tsconfig tsconfig.json tests/hunt-reach-test.mts
 */
import { reachFrom, reachQuery, REACH_MAX_FEET } from "../src/lib/hunt-reach";
import { PICKUP_FEET, type Supply } from "../src/lib/hunt-supplies";

let failed = 0;
const check = (name: string, ok: boolean, got?: unknown) => {
  console.log(`${ok ? "ok  " : "FAIL"} ${name}${ok ? "" : ` ${JSON.stringify(got)}`}`);
  if (!ok) failed++;
};
// A box of w × h feet around a middle point, as an OSM outline (closed).
const box = (lat: number, lon: number, w: number, h: number) => {
  const dLat = h / 2 / 364_000;
  const dLon = w / 2 / (364_000 * Math.cos((lat * Math.PI) / 180));
  const pts = [[lat - dLat, lon - dLon], [lat - dLat, lon + dLon], [lat + dLat, lon + dLon], [lat + dLat, lon - dLon], [lat - dLat, lon - dLon]];
  return pts.map(([a, b]) => ({ lat: a!, lon: b! }));
};
const store: Supply = ["osm:n123", "trail-cam", "Big Box Hardware", 33.9, -84.4, null, null];
// A 400 × 300 ft store: the far corner is 250 ft from the middle.
const big = reachFrom(store, [{ type: "way", id: 1, tags: { building: "retail" }, geometry: box(33.9, -84.4, 400, 300) }]);
check("a big store reaches its far corner (about 250 ft)", Math.abs(big - 250) <= 3, big);
// A mall around it too: the smallest outline the dot is in wins.
const both = reachFrom(store, [
  { type: "way", id: 2, tags: { building: "retail" }, geometry: box(33.9, -84.4, 1600, 1200) },
  { type: "way", id: 1, tags: { building: "retail" }, geometry: box(33.9, -84.4, 400, 300) },
]);
check("inside a mall too: the store's own building", Math.abs(both - 250) <= 3, both);
check("a huge building: capped", reachFrom(store, [{ type: "way", id: 2, geometry: box(33.9, -84.4, 1600, 1200) }]) === REACH_MAX_FEET);
check("a small shop: never under 100 ft", reachFrom(store, [{ type: "way", id: 3, geometry: box(33.9, -84.4, 40, 30) }]) === PICKUP_FEET);
check("not inside any outline: 100 ft", reachFrom(store, [{ type: "way", id: 4, geometry: box(33.91, -84.4, 400, 300) }]) === PICKUP_FEET);
check("no outlines: 100 ft", reachFrom(store, []) === PICKUP_FEET);
check("the query asks for buildings around it", /way\(around:250,33\.9,-84\.4\)\["building"\]/.test(reachQuery(store)));
check("a place mapped as its own outline asks for that too", /way\(77\);/.test(reachQuery(["osm:w77", "trail-cam", "", 33.9, -84.4])));
console.log(failed ? `${failed} FAILED` : "ALL PASS");
process.exit(failed ? 1 : 0);
