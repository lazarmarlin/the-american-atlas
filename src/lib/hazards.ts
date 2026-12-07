/**
 * Fires and smoke for the map (map-layers.ts): wildfires burning now (points, and their mapped
 * perimeters) from the National Interagency Fire Center's WFIGS feeds, and smoke over the country
 * from NOAA's Hazard Mapping System (light, medium, heavy). Both are public; fetched here, made
 * small, and kept 15 minutes so every phone's map isn't asking them.
 */
import { createServerFn } from "@tanstack/react-start";
import type { Feature, FeatureCollection, Point, Polygon } from "geojson";
import { authMiddleware } from "@/lib/auth/middleware";

export type FireProps = { name: string; acres: number | null; contained: number | null; found: number | null; state: string; kind: "wild" | "planned" };
export type SmokeProps = { density: "light" | "medium" | "heavy" };
export type Hazards = {
  fires: FeatureCollection<Point, FireProps>;
  areas: FeatureCollection<Polygon, { name: string; acres: number | null }>;
  smoke: FeatureCollection<Polygon, SmokeProps>;
  at: number;
};

const WFIGS = "https://services3.arcgis.com/T4QMspbfLg3qTGWY/arcgis/rest/services";
const KEEP_MS = 15 * 60_000;
let kept: { at: number; data: Promise<Hazards> } | null = null;

async function getJson(url: string): Promise<unknown> {
  const res = await fetch(url, { signal: AbortSignal.timeout(20_000), headers: { accept: "application/json" } });
  if (!res.ok) throw new Error(`${res.status}`);
  return res.json();
}

/** Fires burning now (wildfires, and planned burns marked as such). */
async function loadFires(): Promise<Hazards["fires"]> {
  const q = new URLSearchParams({
    where: "IncidentTypeCategory IN ('WF','RX') AND (FireOutDateTime IS NULL)",
    outFields: "IncidentName,IncidentSize,PercentContained,FireDiscoveryDateTime,POOState,IncidentTypeCategory",
    resultRecordCount: "3000",
    f: "geojson",
  });
  const raw = (await getJson(`${WFIGS}/WFIGS_Incident_Locations_Current/FeatureServer/0/query?${q}`)) as FeatureCollection<Point, Record<string, unknown>>;
  const features: Feature<Point, FireProps>[] = [];
  for (const f of raw.features ?? []) {
    const c = f.geometry?.coordinates;
    if (!c || !Number.isFinite(c[0]) || !Number.isFinite(c[1])) continue;
    const p = f.properties ?? {};
    const num = (v: unknown) => (typeof v === "number" && Number.isFinite(v) ? v : null);
    features.push({
      type: "Feature",
      geometry: { type: "Point", coordinates: [Math.round(c[0]! * 1e4) / 1e4, Math.round(c[1]! * 1e4) / 1e4] },
      properties: {
        name: titleCase(String(p.IncidentName ?? "Fire")),
        acres: num(p.IncidentSize),
        contained: num(p.PercentContained),
        found: num(p.FireDiscoveryDateTime),
        state: String(p.POOState ?? "").replace(/^US-/, ""),
        kind: p.IncidentTypeCategory === "RX" ? "planned" : "wild",
      },
    });
  }
  return { type: "FeatureCollection", features };
}

/** The mapped edges of the bigger fires, simplified (a phone doesn't need every vertex). */
async function loadAreas(): Promise<Hazards["areas"]> {
  const q = new URLSearchParams({ where: "1=1", outFields: "poly_IncidentName,poly_GISAcres", maxAllowableOffset: "0.002", geometryPrecision: "4", resultRecordCount: "1000", f: "geojson" });
  const raw = (await getJson(`${WFIGS}/WFIGS_Interagency_Perimeters_Current/FeatureServer/0/query?${q}`)) as FeatureCollection<Polygon, Record<string, unknown>>;
  const features: Feature<Polygon, { name: string; acres: number | null }>[] = [];
  for (const f of raw.features ?? []) {
    if (!f.geometry) continue;
    const p = f.properties ?? {};
    // MultiPolygons come as they are; MapLibre draws either.
    features.push({ type: "Feature", geometry: f.geometry, properties: { name: titleCase(String(p.poly_IncidentName ?? "Fire")), acres: typeof p.poly_GISAcres === "number" ? Math.round(p.poly_GISAcres) : null } });
  }
  return { type: "FeatureCollection", features };
}

/** Today's smoke (yesterday's if today's has none yet: it fills in through the day, in UTC). */
async function loadSmoke(): Promise<Hazards["smoke"]> {
  for (const back of [0, 1]) {
    const d = new Date(Date.now() - back * 86_400_000);
    const y = d.getUTCFullYear();
    const m = String(d.getUTCMonth() + 1).padStart(2, "0");
    const day = String(d.getUTCDate()).padStart(2, "0");
    const res = await fetch(`https://satepsanone.nesdis.noaa.gov/pub/FIRE/web/HMS/Smoke_Polygons/KML/${y}/${m}/hms_smoke${y}${m}${day}.kml`, { signal: AbortSignal.timeout(20_000) }).catch(() => null);
    if (!res?.ok) continue;
    const smoke = smokeFromKml(await res.text());
    if (smoke.features.length) return smoke;
  }
  return { type: "FeatureCollection", features: [] };
}

/** HMS smoke KML: each Placemark is one polygon, with "Density: Light|Medium|Heavy" in its description. */
export function smokeFromKml(kml: string): Hazards["smoke"] {
  const features: Feature<Polygon, SmokeProps>[] = [];
  for (const m of kml.matchAll(/<Placemark>([\s\S]*?)<\/Placemark>/g)) {
    const body = m[1]!;
    const density = /Density:\s*(Light|Medium|Heavy)/i.exec(body)?.[1]?.toLowerCase() as SmokeProps["density"] | undefined;
    const coords = /<outerBoundaryIs>[\s\S]*?<coordinates>([\s\S]*?)<\/coordinates>/.exec(body)?.[1];
    if (!density || !coords) continue;
    const ring = coords
      .trim()
      .split(/\s+/)
      .map((t) => t.split(",").map(Number))
      .filter((p) => Number.isFinite(p[0]) && Number.isFinite(p[1]))
      .map((p) => [Math.round(p[0]! * 1e3) / 1e3, Math.round(p[1]! * 1e3) / 1e3]);
    if (ring.length < 4) continue;
    features.push({ type: "Feature", geometry: { type: "Polygon", coordinates: [ring] }, properties: { density } });
  }
  return { type: "FeatureCollection", features };
}

function titleCase(s: string) {
  return s
    .toLowerCase()
    .replace(/\b([a-z])/g, (c) => c.toUpperCase())
    .replace(/\bRx\b/g, "RX")
    .trim();
}

async function loadAll(): Promise<Hazards> {
  const empty = { type: "FeatureCollection" as const, features: [] };
  // Each on its own: one feed down shouldn't blank the others.
  const [fires, areas, smoke] = await Promise.all([loadFires().catch(() => empty), loadAreas().catch(() => empty), loadSmoke().catch(() => empty)]);
  return { fires, areas, smoke, at: Date.now() } as Hazards;
}

export const hazardMap = createServerFn({ method: "GET" })
  .middleware([authMiddleware])
  .handler(async (): Promise<Hazards> => {
    if (!kept || Date.now() - kept.at > KEEP_MS) {
      const data = loadAll();
      kept = { at: Date.now(), data };
      // A failed fetch isn't kept.
      data.catch(() => {
        kept = null;
      });
    }
    return kept.data;
  });
