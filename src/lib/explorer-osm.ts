// Abandoned buildings in explorer mode, from OpenStreetMap: closed schools, churches, hospitals,
// theaters, hotels and factories, dead malls and named ruins. Too many (and changing too often)
// to ship with the app, so they're looked up an area at a time (z9 map tiles, about 45 miles
// across) through overpass.ch with the server's key, and kept two months.
import { createServerFn } from "@tanstack/react-start";
import { authMiddleware } from "@/lib/auth/middleware";
import type { Access } from "@/lib/explorer";

/** [id, name, lat, lon, what it was, access] */
export type DerelictPlace = [string, string, number, number, string, Access];

export const DERELICT_ZOOM = 9;
/** Points for visiting one. */
export const DERELICT_POINTS = 10;
const KEEP_DAYS = 60;
const TILE_RE = /^\d{1,4}\/\d{1,4}$/;

export function derelictTile(lat: number, lon: number) {
  const n = 2 ** DERELICT_ZOOM;
  const x = Math.floor(((lon + 180) / 360) * n);
  const r = (lat * Math.PI) / 180;
  const y = Math.floor(((1 - Math.log(Math.tan(r) + 1 / Math.cos(r)) / Math.PI) / 2) * n);
  return `${x}/${y}`;
}
export function derelictTileBox(tile: string): [number, number, number, number] {
  const [x, y] = tile.split("/").map(Number) as [number, number];
  const n = 2 ** DERELICT_ZOOM;
  const lonOf = (tx: number) => (tx / n) * 360 - 180;
  const latOf = (ty: number) => (Math.atan(Math.sinh(Math.PI * (1 - (2 * ty) / n))) * 180) / Math.PI;
  return [latOf(y + 1), lonOf(x), latOf(y), lonOf(x + 1)];
}
/** The tiles covering a box [south, west, north, east], nearest the middle first. */
export function derelictTilesIn(box: [number, number, number, number], max = 9): string[] {
  const [s, w, n, e] = box;
  const a = derelictTile(n, w).split("/").map(Number) as [number, number];
  const b = derelictTile(s, e).split("/").map(Number) as [number, number];
  const mid = derelictTile((s + n) / 2, (w + e) / 2).split("/").map(Number) as [number, number];
  const out: [number, number][] = [];
  for (let x = a[0]; x <= b[0]; x++) for (let y = a[1]; y <= b[1]; y++) out.push([x, y]);
  return out
    .sort((p, q) => Math.hypot(p[0] - mid[0], p[1] - mid[1]) - Math.hypot(q[0] - mid[0], q[1] - mid[1]))
    .slice(0, max)
    .map(([x, y]) => `${x}/${y}`);
}

const AMENITY = "school|place_of_worship|hospital|clinic|sanatorium|nursing_home|theatre|cinema|prison|college|university|library|townhall|courthouse|fire_station|police|post_office|community_centre|arts_centre|bank|bus_station";
const TOURISM = "hotel|motel|theme_park|resort|attraction|zoo|museum";
const MAN_MADE = "works|mill|kiln|water_tower|silo|lighthouse|chimney|gasometer|furnace|mineshaft";
const LEISURE = "stadium|water_park|sports_centre|ice_rink|bowling_alley|amusement_arcade";

function query([s, w, n, e]: [number, number, number, number]) {
  const bb = [s, w, n, e].map((v) => v.toFixed(5)).join(",");
  const lines = [
    `nwr["disused:amenity"~"^(${AMENITY})$"]["name"]`,
    `nwr["abandoned:amenity"~"^(${AMENITY})$"]["name"]`,
    `nwr["disused:building"]["name"]`,
    `nwr["abandoned:building"]["name"]`,
    `nwr["building"="ruins"]["name"]`,
    `nwr["building"="abandoned"]["name"]`,
    `nwr["historic"="ruins"]["name"]`,
    `nwr["disused:tourism"~"^(${TOURISM})$"]["name"]`,
    `nwr["abandoned:tourism"~"^(${TOURISM})$"]["name"]`,
    `nwr["disused:man_made"~"^(${MAN_MADE})$"]["name"]`,
    `nwr["abandoned:man_made"~"^(${MAN_MADE})$"]["name"]`,
    `nwr["disused:industrial"]["name"]`,
    `nwr["abandoned:industrial"]["name"]`,
    `nwr["disused:leisure"~"^(${LEISURE})$"]["name"]`,
    `nwr["abandoned:leisure"~"^(${LEISURE})$"]["name"]`,
    `nwr["disused:shop"~"^(mall|department_store)$"]["name"]`,
    `nwr["building"]["abandoned"="yes"]["name"]`,
    `nwr["building"]["disused"="yes"]["name"]`,
  ];
  return `[out:json][timeout:40][bbox:${bb}];(${lines.map((l) => `${l};`).join("")});out tags center;`;
}

const WHAT: [RegExp, string][] = [
  [/^(school|college|university)$/, "Closed school"],
  [/^place_of_worship$/, "Closed church"],
  [/^(hospital|clinic|sanatorium|nursing_home)$/, "Closed hospital"],
  [/^(theatre|cinema)$/, "Closed theater"],
  [/^prison$/, "Closed prison"],
  [/^(hotel|motel|resort)$/, "Closed hotel"],
  [/^mall$/, "Dead mall"],
  [/^department_store$/, "Closed department store"],
  [/^(theme_park|water_park|amusement_arcade|attraction|zoo)$/, "Closed amusement park"],
  [/^(stadium|sports_centre|ice_rink|bowling_alley)$/, "Closed arena"],
  [/^(works|mill|kiln|furnace|chimney|gasometer|industrial|factory|manufacture|warehouse)$/, "Old factory or mill"],
  [/^(water_tower|silo|lighthouse|mineshaft)$/, "Old tower or works"],
  [/^(library|townhall|courthouse|fire_station|police|post_office|community_centre|arts_centre|bank|bus_station|museum)$/, "Closed public building"],
];

/** What it was, in a few words, from its tags. */
export function whatItWas(tags: Record<string, string>): string {
  if (tags.historic === "ruins" || tags.building === "ruins") return "Ruins";
  for (const key of ["amenity", "tourism", "shop", "leisure", "man_made", "industrial", "building"]) {
    const v = tags[`disused:${key}`] ?? tags[`abandoned:${key}`] ?? (tags.abandoned === "yes" || tags.disused === "yes" ? tags[key] : undefined);
    if (!v) continue;
    for (const [re, label] of WHAT) if (re.test(v)) return label;
    if (key === "industrial") return "Old factory or mill";
  }
  if (tags["disused:building"] === "school" || tags["abandoned:building"] === "school") return "Closed school";
  return "Abandoned building";
}

/** Can you go: marked private, or (most of the time) unknown. */
export function accessOf(tags: Record<string, string>): Access {
  if (/^(private|no)$/.test(tags.access ?? "") || tags.ownership === "private") return "private";
  if (tags.historic === "ruins" && /^(yes|permissive|public)$/.test(tags.access ?? "")) return "public";
  return "check";
}

const WHY: Record<string, string> = {
  check: "From OpenStreetMap: closed and empty. Most abandoned buildings are private property: look for signs, and ask first.",
  private: "Marked private on OpenStreetMap. Don't go in without the owner's permission.",
  public: "Marked open to the public on OpenStreetMap.",
};
export const derelictWhy = (a: Access) => WHY[a] ?? WHY.check!;

const goodName = (name: string) => name.trim().length >= 3 && !/^\d/.test(name) && !/^(ruins?|abandoned( building)?|old (building|house)|house|barn|shed|building)$/i.test(name.trim());

async function lookUp(tile: string): Promise<DerelictPlace[]> {
  const { askOverpass } = await import("@/lib/spots.server");
  const { huntStateOf } = await import("@/lib/hunt-states");
  const elements = await askOverpass(query(derelictTileBox(tile)), "explorer abandoned buildings", 45_000);
  const out: DerelictPlace[] = [];
  const seen = new Set<string>();
  for (const el of elements) {
    const tags = el.tags ?? {};
    const lat = el.lat ?? el.center?.lat;
    const lon = el.lon ?? el.center?.lon;
    const name = (tags.name ?? "").trim();
    if (lat == null || lon == null || !goodName(name)) continue;
    // Not roads, rail lines or shops in a strip mall.
    if (tags.highway || tags["abandoned:highway"] || tags["abandoned:railway"] || tags["disused:railway"]) continue;
    const st = huntStateOf(lat, lon);
    if (!st) continue;
    // One per building: the same name within a few hundred feet is the same place (a campus in parts).
    const key = `${name.toLowerCase()}|${lat.toFixed(3)}|${lon.toFixed(3)}`;
    if (seen.has(key)) continue;
    seen.add(key);
    out.push([`p:derelict:${st}:osm${el.type[0]}${el.id}`, name.slice(0, 90), +lat.toFixed(5), +lon.toFixed(5), whatItWas(tags), accessOf(tags)]);
  }
  return out;
}

const json = <T,>(v: unknown): T => (typeof v === "string" ? JSON.parse(v) : v) as T;

export const derelictTiles = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator((input: unknown) => {
    const tiles = ((input as { tiles?: unknown } | null)?.tiles ?? []) as unknown[];
    return { tiles: tiles.map(String).filter((t) => TILE_RE.test(t)).slice(0, 9) };
  })
  .handler(async ({ data }): Promise<{ tiles: Record<string, DerelictPlace[] | null> }> => {
    const { getSql } = await import("@/lib/db");
    const sql = await getSql();
    const rows = data.tiles.length
      ? await sql<{ tile: string; places: unknown; fresh: boolean }>`
          select tile, places, fetched_at > now() - ${KEEP_DAYS}::int * interval '1 day' as fresh
          from explorer_osm_tiles where tile = any(${data.tiles}::text[])`
      : [];
    const out: Record<string, DerelictPlace[] | null> = {};
    for (const r of rows) out[r.tile] = json<DerelictPlace[]>(r.places);
    // One new area a call (one Overpass query); the rest come back null: ask again.
    const missing = data.tiles.filter((t) => !rows.some((r) => r.tile === t && r.fresh));
    let looked = 0;
    for (const tile of missing) {
      if (looked >= 1) {
        out[tile] ??= null;
        continue;
      }
      looked++;
      try {
        const places = await lookUp(tile);
        await sql`
          insert into explorer_osm_tiles (tile, places, fetched_at) values (${tile}, ${JSON.stringify(places)}::jsonb, now())
          on conflict (tile) do update set places = excluded.places, fetched_at = now()`;
        for (const [id, name, lat, lon, what, access] of places) {
          await sql`
            insert into explorer_osm_places (id, name, state, lat, lon, what, access, tile)
            values (${id}, ${name}, ${id.split(":")[2]!}, ${lat}, ${lon}, ${what}, ${access}, ${tile})
            on conflict (id) do update set name = excluded.name, lat = excluded.lat, lon = excluded.lon, what = excluded.what, access = excluded.access`;
        }
        out[tile] = places;
      } catch {
        out[tile] ??= null;
      }
    }
    return { tiles: out };
  });

/** For the catalog: an abandoned building looked up before (catalog.server.ts canonicalPlace). */
export async function derelictPlace(id: string): Promise<{ name: string; state: string; lat: number; lon: number; what: string; access: Access } | null> {
  if (!id.startsWith("p:derelict:")) return null;
  const { getSql } = await import("@/lib/db");
  const sql = await getSql();
  const [row] = await sql<{ name: string; state: string; lat: number; lon: number; what: string; access: Access }>`
    select name, state, lat, lon, what, access from explorer_osm_places where id = ${id}`;
  return row ?? null;
}
