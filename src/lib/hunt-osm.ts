/**
 * Cryptid Hunt's hunt spots from OpenStreetMap: the Overpass query for one
 * map tile (asked on the server, through the same code as City squares), and
 * turning its answer into spots, and into the places that hand out gear and bait.
 */
import { feetBetween, huntTileBox, type HuntKind, type HuntSpot } from "@/lib/cryptids";
import { isIngredient, type GearKind, type Supply, type SupplyKind } from "@/lib/hunt-supplies";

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
  // Gear and bait.
  ['nwr["tourism"="information"]["information"~"^(office|visitor_centre)$"]', 300],
  ['nwr["man_made"="tower"]["tower:type"="observation"]', 200],
  ['nwr["leisure"="bird_hide"]', 200],
  ['nwr["amenity"="ranger_station"]', 200],
  ['nwr["aeroway"="aerodrome"]', 100],
  ['nwr["amenity"="fire_station"]', 400],
  ['nwr["power"="plant"]', 100],
  ['nwr["power"="substation"]', 300],
  ['nwr["shop"~"^(outdoor|hunting|fishing|farm|agrarian)$"]', 300],
  ['nwr["shop"~"^(hardware|doityourself|craft)$"]', 400],
  ['nwr["amenity"="post_office"]', 400],
  ['nwr["shop"~"^(newsagent|antiques)$"]', 300],
  // Ingredients for bait.
  ['nwr["amenity"~"^(restaurant|cafe|fast_food|ice_cream)$"]["name"]', 4000],
  ['nwr["shop"~"^(bakery|deli|butcher|seafood|greengrocer|supermarket|confectionery|chocolate)$"]["name"]', 1200],
  ['nwr["amenity"="marketplace"]', 200],
];

/** What gear or bait a place hands out, and (for places you shouldn't walk into) how far off it moves it: at least this many feet. */
function supplyOf(t: Record<string, string>): { kind: SupplyKind; away?: number; what?: string } | null {
  if (t.tourism === "information" || (t.man_made === "tower" && t["tower:type"] === "observation") || t.leisure === "bird_hide") return { kind: "binoculars" };
  if (t.amenity === "ranger_station") return { kind: "night-vision" };
  if (t.aeroway === "aerodrome") return { kind: "night-vision", away: 2000, what: "the airport" };
  if (t.amenity === "fire_station") return { kind: "thermal", away: 250, what: "the fire station" };
  if (t.power === "plant") return { kind: "thermal", away: 900, what: "the power plant" };
  if (t.power === "substation") return { kind: "thermal", away: 300, what: "the substation" };
  if (/^(outdoor|hunting|fishing|farm|agrarian)$/.test(t.shop ?? "")) return { kind: "trail-cam" };
  if (/^(hardware|doityourself|craft)$/.test(t.shop ?? "")) return { kind: "plaster-kit" };
  if (t.amenity === "post_office" || /^(newsagent|antiques)$/.test(t.shop ?? "")) return { kind: "newspaper" };
  // Places to eat and food shops: the ingredient they hand out.
  const cuisine = (t.cuisine ?? "").toLowerCase();
  if (t.shop === "bakery") return { kind: "flour" };
  if (t.shop === "seafood" || /seafood|fish|sushi|oyster|crab|lobster/.test(cuisine)) return { kind: "fish" };
  if (t.man_made === "pier" || t.leisure === "fishing") return { kind: "fish" };
  if (/^(greengrocer|supermarket)$/.test(t.shop ?? "") || t.amenity === "marketplace") return { kind: "produce" };
  if (/^(cafe|ice_cream)$/.test(t.amenity ?? "") || /^(confectionery|chocolate)$/.test(t.shop ?? "") || /coffee|dessert|donut|ice_cream/.test(cuisine)) return { kind: "sugar" };
  if (/^(restaurant|fast_food)$/.test(t.amenity ?? "") || /^(deli|butcher)$/.test(t.shop ?? "")) return { kind: "meat" };
  return null;
}

/** Which store plate goes with a place (public/hunt-stores/<plate>.webp), from its tags. */
export function plateOf(t: Record<string, string>): string | undefined {
  const cuisine = (t.cuisine ?? "").toLowerCase();
  const shop = t.shop ?? "";
  if (t.tourism === "information") return t.information === "visitor_centre" ? "visitors" : "tourist-information";
  if (t.man_made === "tower") return "observation-tower";
  if (t.leisure === "bird_hide") return "bird-blind";
  if (t.amenity === "ranger_station") return "rangers";
  if (t.aeroway === "aerodrome") return "airport";
  if (t.amenity === "fire_station") return "station";
  if (t.power === "plant") return "power-plant";
  if (t.power === "substation") return "substation";
  const shops: Record<string, string> = {
    outdoor: "outfitters",
    hunting: "hunting",
    fishing: "tackle",
    farm: "farm-feed",
    agrarian: "farm-feed",
    hardware: "hardware",
    doityourself: "home-improvement",
    craft: "craft",
    newsagent: "newsstand",
    antiques: "antique",
    bakery: "bakery",
    seafood: "seafood",
    greengrocer: "produce-stand",
    supermarket: "grocery",
    confectionery: "candy",
    chocolate: "chocolate",
    deli: "deli",
    butcher: "butcher",
  };
  if (shops[shop]) return shops[shop];
  if (t.amenity === "post_office") return "post-office";
  if (t.man_made === "pier") return "pier";
  if (t.leisure === "fishing") return "fishing-spot";
  if (t.amenity === "marketplace") return "farmers-market";
  if (/seafood|fish|sushi|oyster|crab|lobster/.test(cuisine)) return "seafood";
  if (t.amenity === "ice_cream" || /ice_cream/.test(cuisine)) return "ice-cream";
  if (/donut/.test(cuisine)) return "donut";
  if (/dessert/.test(cuisine)) return "dessert";
  if (/coffee/.test(cuisine)) return "coffee";
  if (t.amenity === "cafe") return "cafe";
  if (t.amenity === "fast_food") return "fast-food";
  if (t.amenity === "restaurant") return "diner";
  return undefined;
}

/** A moved supply goes to a public place this close at most. */
const MOVE_MAX_FEET = 1.5 * 5280;
/** At most this many places to eat in a tile (spread out when there are more). */
const TILE_MAX_FOOD = 3000;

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
const TILE_MAX_SPOTS = 12000;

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

/**
 * Overpass's answer → the places that hand out gear and bait: one per place, inside the tile, none
 * within 500 feet of a school. A place you shouldn't walk into (an airport, a power plant, a fire
 * station, a substation) hands its gear out at the nearest public place a safe way off: a hunt spot
 * or a food place. Food places are spread out (one per 300 feet or so).
 */
export function suppliesFromOverpass(tile: string, elements: Element[], spots: HuntSpot[]): Supply[] {
  const [s, w, n, e] = huntTileBox(tile);
  const schools: [number, number][] = [];
  const raw: { id: string; kind: SupplyKind; name: string; lat: number; lon: number; away?: number; what?: string; plate?: string }[] = [];
  const seen = new Set<string>();
  for (const el of elements) {
    const tags = el.tags ?? {};
    const lat = el.lat ?? el.center?.lat;
    const lon = el.lon ?? el.center?.lon;
    if (lat == null || lon == null) continue;
    if (kindOf(tags) === "school") {
      schools.push([lat, lon]);
      continue;
    }
    const sup = supplyOf(tags);
    if (!sup || lat < s || lat > n || lon < w || lon > e) continue;
    const id = `osm:${el.type[0]}${el.id}`;
    if (seen.has(id)) continue;
    seen.add(id);
    raw.push({ id, kind: sup.kind, name: (tags.name ?? "").trim().slice(0, 80), lat, lon, away: sup.away, what: sup.what, plate: plateOf(tags) });
  }
  const nearSchool = (lat: number, lon: number) => schools.some(([la, lo]) => Math.abs(la - lat) < 0.003 && feetBetween(la, lo, lat, lon) < 500);
  const round = (v: number) => Math.round(v * 1e5) / 1e5;

  // Places to eat (ingredients), spread out: one of each ingredient per 300 feet or so.
  const food: Supply[] = [];
  const cells = new Set<string>();
  const cos = Math.cos((((s + n) / 2) * Math.PI) / 180);
  for (const r of raw) {
    if (!isIngredient(r.kind) || nearSchool(r.lat, r.lon)) continue;
    const cell = `${r.kind}|${Math.floor((r.lat * 364_000) / 300)},${Math.floor((r.lon * 364_000 * cos) / 300)}`;
    if (cells.has(cell)) continue;
    cells.add(cell);
    food.push([r.id, r.kind, r.name || (r.kind === "fish" ? "The pier" : ""), round(r.lat), round(r.lon), null, r.plate ?? null]);
  }
  const foodOut = food.length <= TILE_MAX_FOOD ? food : Array.from({ length: TILE_MAX_FOOD }, (_, i) => food[Math.floor((i * food.length) / TILE_MAX_FOOD)]!);

  // Public places a moved supply can go to.
  const anchors: [string, number, number][] = [...spots.map((p) => [p[2] || "the park", p[3], p[4]] as [string, number, number]), ...foodOut.map((f) => [f[2], f[3], f[4]] as [string, number, number])];
  const gear: Supply[] = [];
  const taken = new Set<string>();
  for (const r of raw) {
    if (isIngredient(r.kind)) continue;
    let at: [string, number, number] = [r.name, r.lat, r.lon];
    let from: string | undefined;
    if (r.away) {
      let best: [string, number, number] | null = null;
      let bestFeet = MOVE_MAX_FEET;
      for (const a of anchors) {
        if (Math.abs(a[1] - r.lat) > 0.03) continue;
        const feet = feetBetween(a[1], a[2], r.lat, r.lon);
        if (feet >= r.away && feet < bestFeet) {
          bestFeet = feet;
          best = a;
        }
      }
      if (!best) continue;
      at = best;
      from = r.name ? `${r.what} (${r.name})` : r.what;
    }
    if (nearSchool(at[1], at[2])) continue;
    // One of each kind of gear per place.
    const key = `${r.kind}|${round(at[1])}|${round(at[2])}`;
    if (taken.has(key)) continue;
    taken.add(key);
    gear.push([r.id, r.kind as GearKind, at[0], round(at[1]), round(at[2]), from ?? null, r.plate ?? null]);
  }
  return [...gear, ...foodOut];
}
