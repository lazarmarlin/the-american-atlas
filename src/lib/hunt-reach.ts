/**
 * How far a pickup place reaches. Most places: 100 feet from the dot. A big store (a supermarket,
 * a hardware store, a mall shop) is drawn on the map as one dot in the middle of its building, so
 * standing inside by the doors could be 250 feet from it: its reach is the whole building, a ring
 * from the dot out to the building's far corner (at most 500 feet). The outline comes from
 * OpenStreetMap, looked up once per place (hunt.ts › supplyReach) and kept.
 *
 * Pickups also need you to be going no faster than 15 mph (not driving past).
 */
import { feetBetween } from "@/lib/cryptids";
import { PICKUP_FEET, type Supply } from "@/lib/hunt-supplies";

export const REACH_MAX_FEET = 500;
export const PICKUP_MAX_MPH = 15;

/** A place moved off its real spot (one you shouldn't walk into) keeps the plain reach. */
export const reachLookup = (sup: Supply) => !sup[5];

type Pt = { lat: number; lon: number };
export type OsmShape = { type: string; id: number; tags?: Record<string, string>; geometry?: Pt[] };

/** The Overpass query for the buildings around a place (and its own outline, if it's mapped as one). */
export function reachQuery(sup: Supply) {
  const [, , , lat, lon] = sup;
  const own = /^osm:w(\d+)$/.exec(sup[0]);
  return `[out:json][timeout:20];(way(around:250,${lat},${lon})["building"];${own ? `way(${own[1]});` : ""});out geom 80;`;
}

function inside(p: Pt, ring: Pt[]) {
  let hit = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const a = ring[i]!;
    const b = ring[j]!;
    if (a.lat > p.lat !== b.lat > p.lat && p.lon < ((b.lon - a.lon) * (p.lat - a.lat)) / (b.lat - a.lat) + a.lon) hit = !hit;
  }
  return hit;
}

/**
 * The reach from the outlines: the smallest closed outline the dot is inside (the place's own, else
 * its building), out to its farthest corner. Not inside one: the plain 100 feet.
 */
export function reachFrom(sup: Supply, shapes: OsmShape[]): number {
  const p = { lat: sup[3], lon: sup[4] };
  let best: { area: number; far: number } | null = null;
  for (const s of shapes) {
    const ring = s.geometry ?? [];
    if (ring.length < 4 || !inside(p, ring)) continue;
    let area = 0;
    for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) area += (ring[j]!.lon + ring[i]!.lon) * (ring[j]!.lat - ring[i]!.lat);
    area = Math.abs(area);
    const far = Math.max(...ring.map((v) => feetBetween(p.lat, p.lon, v.lat, v.lon)));
    if (!best || area < best.area) best = { area, far };
  }
  if (!best) return PICKUP_FEET;
  return Math.round(Math.min(REACH_MAX_FEET, Math.max(PICKUP_FEET, best.far)));
}
