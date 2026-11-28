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
  const schools: [number, number][] = [];
  const spots: HuntSpot[] = [];
  const seen = new Set<string>();
  for (const el of elements) {
    const tags = el.tags ?? {};
    const kind = kindOf(tags);
    const lat = el.lat ?? el.center?.lat;
    const lon = el.lon ?? el.center?.lon;
    if (!kind || lat == null || lon == null) continue;
    if (kind === "school") {
      schools.push([lat, lon]);
      continue;
    }
    if (lat < s || lat > n || lon < w || lon > e) continue;
    const id = `osm:${el.type[0]}${el.id}`;
    if (seen.has(id)) continue;
    seen.add(id);
    // One per place: a second pier or bridge segment right beside one counts as that one.
    if (spots.some((p) => p[1] === kind && feetBetween(p[3], p[4], lat, lon) < 200)) continue;
    spots.push([id, kind, (tags.name ?? "").trim().slice(0, 80), Math.round(lat * 1e5) / 1e5, Math.round(lon * 1e5) / 1e5]);
  }
  const kept = spots.filter((p) => !schools.some(([la, lo]) => feetBetween(la, lo, p[3], p[4]) < 500));
  if (kept.length <= TILE_MAX_SPOTS) return kept;
  const step = kept.length / TILE_MAX_SPOTS;
  return Array.from({ length: TILE_MAX_SPOTS }, (_, i) => kept[Math.floor(i * step)]!);
}
