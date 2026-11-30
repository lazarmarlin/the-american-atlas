/**
 * Turns what OpenStreetMap has around a spot into a plain description of it:
 * "Sheetz", "Presque Isle State Park", "Peach St", with the town after it.
 * No server or React code in here, so it can be checked on its own.
 */

export type OsmThing = {
  type: string;
  id: number;
  lat?: number;
  lon?: number;
  center?: { lat: number; lon: number };
  geometry?: { lat: number; lon: number }[];
  tags?: Record<string, string>;
  /** Set by the query: "in" (an area you're inside), "near" (a place close by), "road". */
  why?: "in" | "near" | "road";
};

export type HereDescription = {
  label: string;
  /** What the label names: a business or building, an area (park, campus…), a road, or only the town. */
  kind: "place" | "area" | "road" | "town";
};

const FEET_PER_M = 3.281;

function metersBetween(lat1: number, lon1: number, lat2: number, lon2: number) {
  const r = 6_371_000;
  const rad = Math.PI / 180;
  const dLat = (lat2 - lat1) * rad;
  const dLon = (lon2 - lon1) * rad;
  const a = Math.sin(dLat / 2) ** 2 + Math.cos(lat1 * rad) * Math.cos(lat2 * rad) * Math.sin(dLon / 2) ** 2;
  return 2 * r * Math.asin(Math.min(1, Math.sqrt(a)));
}

/** Meters from the spot to a line (a road's shape), close enough at street scale. */
function metersToLine(lat: number, lon: number, line: { lat: number; lon: number }[]) {
  const kx = Math.cos((lat * Math.PI) / 180) * 111_320;
  const ky = 110_540;
  let best = Infinity;
  for (let i = 0; i < line.length; i++) {
    const a = { x: (line[i].lon - lon) * kx, y: (line[i].lat - lat) * ky };
    const b = i + 1 < line.length ? { x: (line[i + 1].lon - lon) * kx, y: (line[i + 1].lat - lat) * ky } : a;
    const dx = b.x - a.x;
    const dy = b.y - a.y;
    const len = dx * dx + dy * dy;
    const t = len ? Math.max(0, Math.min(1, -(a.x * dx + a.y * dy) / len)) : 0;
    best = Math.min(best, Math.hypot(a.x + t * dx, a.y + t * dy));
  }
  return best;
}

function nameOf(tags: Record<string, string>) {
  return (tags.name || tags.brand || "").trim().slice(0, 80);
}

/** A place someone would say they're "at": a shop, diner, school, church, museum… */
function isPlace(tags: Record<string, string>) {
  if (tags.amenity && !["parking", "parking_space", "bench", "waste_basket", "bicycle_parking", "vending_machine", "atm", "fuel_pump"].includes(tags.amenity)) return true;
  return Boolean(tags.shop || tags.tourism || tags.office || tags.craft || tags.healthcare || tags.historic || tags.man_made === "lighthouse" || tags.building);
}

/** A bigger named area you can be "in": a park, campus, mall, cemetery, airport, beach, forest… */
function isArea(tags: Record<string, string>) {
  if (tags.boundary === "national_park" || tags.boundary === "protected_area") return true;
  if (tags.leisure && ["park", "nature_reserve", "golf_course", "stadium", "sports_centre", "marina", "garden", "playground", "pitch", "track", "water_park", "beach_resort"].includes(tags.leisure)) return true;
  if (tags.amenity && ["university", "college", "school", "hospital", "grave_yard", "marketplace", "prison"].includes(tags.amenity)) return true;
  if (tags.landuse && ["retail", "cemetery", "military", "recreation_ground"].includes(tags.landuse)) return true;
  if (tags.aeroway === "aerodrome" || tags.tourism === "theme_park" || tags.tourism === "zoo" || tags.tourism === "camp_site") return true;
  if (tags.natural && ["beach", "wood", "bay", "peninsula", "island"].includes(tags.natural)) return true;
  if (tags.place && ["island", "islet"].includes(tags.place)) return true;
  if (tags.shop === "mall") return true;
  return false;
}

/** How small an area tends to be (smaller wins: a ball field in a park in a city). */
function areaRank(tags: Record<string, string>) {
  if (tags.building || tags.shop || tags.leisure === "pitch" || tags.leisure === "playground" || tags.leisure === "track") return 0;
  if (tags.amenity === "school" || tags.leisure === "stadium" || tags.leisure === "sports_centre" || tags.leisure === "garden" || tags.shop === "mall" || tags.landuse === "retail") return 1;
  if (tags.amenity === "university" || tags.amenity === "college" || tags.amenity === "hospital" || tags.leisure === "park" || tags.landuse === "cemetery" || tags.amenity === "grave_yard") return 2;
  return 3;
}

/** The town: a city or village boundary you're inside (admin level 8 in most states), else a hamlet or neighborhood. */
function townOf(things: OsmThing[]) {
  let best: { name: string; rank: number } | null = null;
  for (const t of things) {
    const tags = t.tags ?? {};
    const name = nameOf(tags);
    if (!name || t.why !== "in") continue;
    let rank = 99;
    if (tags.boundary === "administrative" && tags.admin_level === "8") rank = 0;
    else if (tags.place && ["city", "town", "village"].includes(tags.place)) rank = 1;
    else if (tags.boundary === "administrative" && tags.admin_level === "7") rank = 2;
    else if (tags.place === "hamlet" || tags.place === "suburb") rank = 3;
    else continue;
    if (!best || rank < best.rank) best = { name: name.replace(/^(City|Town|Village|Borough|Township) of /, ""), rank };
  }
  return best?.name ?? "";
}

function neighborhoodOf(things: OsmThing[]) {
  for (const t of things) {
    const tags = t.tags ?? {};
    if (t.why === "in" && (tags.place === "neighbourhood" || tags.place === "quarter" || tags.boundary === "administrative" && tags.admin_level === "10") && nameOf(tags)) return nameOf(tags);
  }
  return "";
}

function where(t: OsmThing) {
  if (t.lat != null && t.lon != null) return { lat: t.lat, lon: t.lon };
  return t.center ?? null;
}

function withTown(label: string, town: string) {
  if (!town || label.toLowerCase().includes(town.toLowerCase())) return label;
  return `${label}, ${town}`;
}

/**
 * The most exact thing that's true about the spot:
 *  1. a business or building you're inside, or right at (about 100 ft);
 *  2. a park, campus, mall, cemetery… you're inside;
 *  3. the road you're on (within about 150 ft);
 * then the town after it ("Sheetz, Harborcreek"). Null when OpenStreetMap has nothing named here.
 */
export function describeHere(lat: number, lon: number, things: OsmThing[]): HereDescription | null {
  const town = townOf(things);
  const hood = neighborhoodOf(things);

  // 1. Inside a named building or shop (the smallest one), or right next to a named place.
  const inside = things
    .filter((t) => t.why === "in" && t.tags && nameOf(t.tags) && isPlace(t.tags) && areaRank(t.tags) === 0)
    .sort((a, b) => areaRank(a.tags!) - areaRank(b.tags!));
  if (inside[0]) return { label: withTown(nameOf(inside[0].tags!), town), kind: "place" };
  const close = things
    .filter((t) => t.why === "near" && t.tags && nameOf(t.tags) && isPlace(t.tags))
    .map((t) => ({ t, m: (() => { const p = where(t); return p ? metersBetween(lat, lon, p.lat, p.lon) : Infinity; })() }))
    .filter((row) => row.m <= 100 / FEET_PER_M)
    .sort((a, b) => a.m - b.m);
  if (close[0]) return { label: withTown(nameOf(close[0].t.tags!), town), kind: "place" };

  // 2. A named area.
  const areas = things
    .filter((t) => t.why === "in" && t.tags && nameOf(t.tags) && isArea(t.tags))
    .sort((a, b) => areaRank(a.tags!) - areaRank(b.tags!));
  if (areas[0]) return { label: withTown(nameOf(areas[0].tags!), town), kind: "area" };

  // 3. The road you're on.
  const roads = things
    .filter((t) => t.why === "road" && t.tags && (t.tags.name || t.tags.ref) && t.geometry?.length)
    .map((t) => ({ t, m: metersToLine(lat, lon, t.geometry!) }))
    .filter((row) => row.m <= 150 / FEET_PER_M)
    .sort((a, b) => a.m - b.m);
  if (roads[0]) {
    const tags = roads[0].t.tags!;
    const road = tags.name ? tags.name : tags.ref!.split(";")[0].trim();
    return { label: withTown(road, hood || town), kind: "road" };
  }

  if (hood) return { label: withTown(hood, town), kind: "town" };
  if (town) return { label: town, kind: "town" };
  return null;
}
