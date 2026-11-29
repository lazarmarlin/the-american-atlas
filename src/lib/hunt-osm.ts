/**
 * Cryptid Hunt's hunt spots from OpenStreetMap: the Overpass query for one
 * map tile (asked on the server, through the same code as City squares), and
 * turning its answer into spots.
 */
import { feetBetween, huntTileBox, type HuntKind, type HuntSpot } from "@/lib/cryptids";

/** Each kind: the Overpass statement and how many to ask for at most (as City squares asks). */
const ASKS: [string, number][] = [
  ['nwr["highway"="trailhead"]', 600],
  ['nwr["tourism"="picnic_site"]', 600],
  ['nwr["tourism"="viewpoint"]', 400],
  ['nwr["leisure"="slipway"]', 300],
  ['nwr["man_made"="pier"]', 300],
  ['nwr["leisure"="fishing"]', 200],
  ['nwr["leisure"="park"]["name"]', 1500],
  ['nwr["landuse"="cemetery"]', 500],
  ['nwr["amenity"="grave_yard"]', 300],
  ['nwr["historic"="ruins"]', 200],
  ['way["bridge"="yes"]["highway"~"^(footway|path|pedestrian|cycleway)$"]', 600],
  ['nwr["amenity"="library"]', 300],
  ['nwr["amenity"~"^(school|kindergarten)$"]', 3000],
];

/** The Overpass query for a tile, built the way City squares builds its own. */
export function huntQuery(tile: string) {
  const [s, w, n, e] = huntTileBox(tile).map((v) => Math.round(v * 1e5) / 1e5);
  return `[out:json][timeout:30][bbox:${s},${w},${n},${e}];` + ASKS.map(([stmt, max]) => `${stmt};out center tags ${max};`).join("");
}

type Element = { type: string; id: number; lat?: number; lon?: number; center?: { lat: number; lon: number }; tags?: Record<string, string> };

function kindOf(t: Record<string, string>): HuntKind | "school" | null {
  if (t.amenity === "school" || t.amenity === "kindergarten") return "school";
  if (t.highway === "trailhead" || t.tourism === "picnic_site") return "woods";
  if (t.tourism === "viewpoint") return "high";
  if (t.leisure === "slipway" || t.man_made === "pier" || t.leisure === "fishing") return "water";
  if (t.leisure === "park") return "park";
  if (t.landuse === "cemetery" || t.amenity === "grave_yard") return "graves";
  if (t.historic === "ruins") return "ruins";
  if (t.bridge === "yes" && t.highway) return "bridge";
  if (t.amenity === "library") return "library";
  return null;
}

/** At most this many spots in a tile (spread out when there are more). */
export const TILE_MAX_SPOTS = 12000;

/** Overpass's answer → hunt spots: one per place, inside the tile, none within 500 feet of a school. */
export function spotsFromOverpass(tile: string, elements: Element[]): HuntSpot[] {
  const [s, w, n, e] = huntTileBox(tile);
  // Places are found by a grid of cells (about 500 feet), so a busy city doesn't
  // compare every place with every other one.
  const cos = Math.cos((((s + n) / 2) * Math.PI) / 180);
  const cellOf = (lat: number, lon: number) => [Math.floor((lat * 364_000) / 500), Math.floor((lon * 364_000 * cos) / 500)] as const;
  const nearby = <T,>(grid: Map<string, T[]>, lat: number, lon: number) => {
    const [cy, cx] = cellOf(lat, lon);
    const out: T[] = [];
    for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) out.push(...(grid.get(`${cy + dy},${cx + dx}`) ?? []));
    return out;
  };
  const add = <T,>(grid: Map<string, T[]>, lat: number, lon: number, item: T) => {
    const [cy, cx] = cellOf(lat, lon);
    const key = `${cy},${cx}`;
    grid.set(key, [...(grid.get(key) ?? []), item]);
  };
  const schools = new Map<string, [number, number][]>();
  const placed = new Map<string, HuntSpot[]>();
  const spots: HuntSpot[] = [];
  const seen = new Set<string>();
  for (const el of elements) {
    const kind = kindOf(el.tags ?? {});
    const lat = el.lat ?? el.center?.lat;
    const lon = el.lon ?? el.center?.lon;
    if (kind === "school" && lat != null && lon != null) add(schools, lat, lon, [lat, lon]);
  }
  for (const el of elements) {
    const tags = el.tags ?? {};
    const kind = kindOf(tags);
    const lat = el.lat ?? el.center?.lat;
    const lon = el.lon ?? el.center?.lon;
    if (!kind || kind === "school" || lat == null || lon == null) continue;
    if (lat < s || lat > n || lon < w || lon > e) continue;
    const id = `osm:${el.type[0]}${el.id}`;
    if (seen.has(id)) continue;
    seen.add(id);
    // Never within 500 feet of a school.
    if (nearby(schools, lat, lon).some(([la, lo]) => feetBetween(la, lo, lat, lon) < 500)) continue;
    // One per place: a second pier or bridge segment right beside one counts as that one.
    if (nearby(placed, lat, lon).some((p) => p[1] === kind && feetBetween(p[3], p[4], lat, lon) < 200)) continue;
    const spot: HuntSpot = [id, kind, (tags.name ?? "").trim().slice(0, 80), Math.round(lat * 1e5) / 1e5, Math.round(lon * 1e5) / 1e5];
    spots.push(spot);
    add(placed, lat, lon, spot);
  }
  if (spots.length <= TILE_MAX_SPOTS) return spots;
  const step = spots.length / TILE_MAX_SPOTS;
  return Array.from({ length: TILE_MAX_SPOTS }, (_, i) => spots[Math.floor(i * step)]!);
}
