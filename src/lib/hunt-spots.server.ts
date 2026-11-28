/**
 * Cryptid Hunt's hunt spots: public places from OpenStreetMap (trailheads,
 * overlooks, piers and boat ramps, parks, cemeteries, ruins, footbridges,
 * libraries), looked up a z12 tile at a time and kept for everyone.
 * Nothing within 500 feet of a school.
 */
import { feetBetween, huntTileBox, type HuntKind, type HuntSpot } from "@/lib/cryptids";
import { env } from "@/lib/env.server";

/**
 * overpass.ch only (with the server secret OVERPASS_KEY in the path, its
 * documented form). No public Overpass servers for the hunt.
 */
function huntEndpoint(): { url: string; host: string } {
  // Tests point this at a stand-in.
  const only = env("OVERPASS_URL");
  if (only) return { url: only, host: "stand-in" };
  const key = env("OVERPASS_KEY");
  if (!key) throw new Error("The server has no OVERPASS_KEY secret, so it can't ask overpass.ch.");
  return { url: `https://api.overpass.ch/v1/${encodeURIComponent(key)}/interpreter`, host: "overpass.ch" };
}

const ASKS: [HuntKind | "school", string, number][] = [
  ["woods", 'nwr["highway"="trailhead"];nwr["tourism"="picnic_site"]', 400],
  ["high", 'nwr["tourism"="viewpoint"]', 250],
  ["water", 'nwr["leisure"="slipway"];nwr["man_made"="pier"];nwr["leisure"="fishing"]', 300],
  ["park", 'nwr["leisure"="park"]["name"]', 400],
  ["graves", 'nwr["landuse"="cemetery"];nwr["amenity"="grave_yard"]', 200],
  ["ruins", 'nwr["historic"="ruins"]', 120],
  ["bridge", 'way["bridge"="yes"]["highway"~"^(footway|path|pedestrian|cycleway)$"]', 250],
  ["library", 'nwr["amenity"="library"]', 120],
  ["school", 'nwr["amenity"~"^(school|kindergarten)$"]', 1500],
];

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

export async function lookUpHuntSpots(tile: string): Promise<HuntSpot[]> {
  const [s, w, n, e] = huntTileBox(tile).map((v) => Math.round(v * 1e5) / 1e5);
  const query = `[out:json][timeout:20][bbox:${s},${w},${n},${e}];` + ASKS.map(([, stmt, max]) => stmt.split(";").map((part) => `${part};out center tags ${max};`).join("")).join("");
  const ep = huntEndpoint();
  let elements: Element[];
  try {
    const res = await fetch(ep.url, {
      method: "POST",
      body: new URLSearchParams({ data: query }),
      headers: { "User-Agent": "TheAmericanAtlas/1.0 (cryptid hunt)" },
      // A server call can't run long.
      signal: AbortSignal.timeout(22_000),
    });
    const text = await res.text();
    if (!res.ok) throw new Error(`${res.status} ${text.replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim().slice(0, 80)}`);
    const json = JSON.parse(text) as { elements?: Element[]; remark?: string };
    if (!json.elements) throw new Error(json.remark ?? "no elements");
    // A query that ran out of time still answers 200, with a remark and what it got so far.
    if (json.remark && /timed out|out of memory/i.test(json.remark)) throw new Error(json.remark.slice(0, 120));
    elements = json.elements;
  } catch (err) {
    const e = err as Error;
    const why = e?.name === "TimeoutError" || e?.name === "AbortError" ? "timed out" : String(e?.message ?? err).slice(0, 140);
    throw new Error(`${ep.host}: ${why}`);
  }
  const schools: [number, number][] = [];
  const spots: HuntSpot[] = [];
  const seen = new Set<string>();
  for (const el of elements) {
    const tags = el.tags ?? {};
    const kind = kindOf(tags);
    const lat = el.lat ?? el.center?.lat;
    const lon = el.lon ?? el.center?.lon;
    if (!kind || lat == null || lon == null) continue;
    if (lat < s || lat > n || lon < w || lon > e) continue;
    if (kind === "school") {
      schools.push([lat, lon]);
      continue;
    }
    const id = `osm:${el.type[0]}${el.id}`;
    if (seen.has(id)) continue;
    seen.add(id);
    // One per place: a second pier or bridge segment right beside one counts as that one.
    if (spots.some((p) => p[1] === kind && feetBetween(p[3], p[4], lat, lon) < 200)) continue;
    const name = (tags.name ?? "").trim().slice(0, 80);
    spots.push([id, kind, name, Math.round(lat * 1e5) / 1e5, Math.round(lon * 1e5) / 1e5]);
  }
  // Never near a school.
  return spots.filter((p) => !schools.some(([la, lo]) => feetBetween(la, lo, p[3], p[4]) < 500));
}
