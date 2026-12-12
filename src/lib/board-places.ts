/**
 * Places for the boards that look around you or along a drive (Collections, Along my route, Within
 * reach, Today's picks): the country's places by kind (the per-kind files in /atlas/us), a drive's
 * route (OSRM's public router, or a straight line when it can't be reached), which places are near
 * that route and how far along, the towns to start and end at, and today's weather where you are.
 */
import { kindsForTag, tagFits, type PlaceTag } from "@/lib/place-tags";

export type PoolPlace = { id: string; name: string; category: string; state: string; lat: number; lon: number; pts: number };
export type LatLon = { lat: number; lon: number };

/**
 * Places worth driving to, for searching a whole region: everything but chains, stores, malls,
 * towns, roads, state lines, border crossings, airports, ferries, stadiums and colleges, and the
 * National Register and historic markers (over 120,000 between them, too many for the phone).
 */
export const SIGHT_KINDS = [
  "museum", "park", "waterfall", "beach", "ghost", "winery", "brewery", "distillery", "amusement", "landmark", "bridge", "pass",
  "garden", "zoo", "diner", "fort", "ski", "refuge", "lighthouse", "dam", "drivein", "observatory", "battlefield", "roadside",
  "cave", "hotspring", "aviation", "forest", "ship", "cemetery", "president", "tunnel", "ruins", "lost", "railtrail", "span", "lake", "peak", "capitol",
  "geo", "railroad", "highpoint", "space", "unesco", "seashore", "reservation",
];

export function milesBetween(a: LatLon, b: LatLon) {
  const r = Math.PI / 180;
  const h = Math.sin(((b.lat - a.lat) * r) / 2) ** 2 + Math.cos(a.lat * r) * Math.cos(b.lat * r) * Math.sin(((b.lon - a.lon) * r) / 2) ** 2;
  return 3958.8 * 2 * Math.asin(Math.min(1, Math.sqrt(h)));
}

/** Every place of these kinds across the country (each kind's file is fetched once and kept). */
export async function loadKinds(kinds: string[]): Promise<PoolPlace[]> {
  const { usPlaces } = await import("@/lib/atlas-model");
  const lists = await Promise.all(kinds.map(async (k) => ({ k, rows: await usPlaces(k) })));
  const out: PoolPlace[] = [];
  for (const { k, rows } of lists) for (const p of rows) if (p.lat != null && p.lon != null) out.push({ id: p.id, name: p.name, category: k, state: p.state, lat: p.lat, lon: p.lon, pts: p.pts || 0 });
  return out;
}

/** The kinds to load for a tag (or every sight, with none). */
export const kindsFor = (tag: PlaceTag | null) => (tag ? kindsForTag(tag) : SIGHT_KINDS);
/** Just the ones the tag fits. */
export const withTag = (tag: PlaceTag | null, list: PoolPlace[]) => (tag ? list.filter((p) => tagFits(tag, p)) : list);

// ---- A drive ----

export type Drive = { line: LatLon[]; miles: number; minutes: number; roads: boolean };
const drives = new Map<string, Promise<Drive>>();

/** The drive from one place to another: by road (OSRM), or a straight line (and a guess at the time) when the router can't be reached. */
export function drivingRoute(from: LatLon, to: LatLon): Promise<Drive> {
  const key = [from.lat, from.lon, to.lat, to.lon].map((n) => n.toFixed(4)).join(",");
  let got = drives.get(key);
  if (!got) {
    got = (async (): Promise<Drive> => {
      try {
        const res = await fetch(`https://router.project-osrm.org/route/v1/driving/${from.lon},${from.lat};${to.lon},${to.lat}?overview=full&geometries=geojson`, { signal: AbortSignal.timeout(15_000) });
        if (!res.ok) throw new Error(`router ${res.status}`);
        const body = (await res.json()) as { code?: string; routes?: { distance: number; duration: number; geometry: { coordinates: [number, number][] } }[] };
        const r = body.routes?.[0];
        if (body.code !== "Ok" || !r?.geometry?.coordinates?.length) throw new Error("no route");
        return { line: thin(r.geometry.coordinates.map(([lon, lat]) => ({ lat, lon }))), miles: r.distance / 1609.344, minutes: r.duration / 60, roads: true };
      } catch {
        // A straight line, a point every ten miles; roads run about a quarter longer, at about 55 mph.
        const crow = milesBetween(from, to);
        const n = Math.max(2, Math.ceil(crow / 10));
        const line = Array.from({ length: n + 1 }, (_, i) => ({ lat: from.lat + ((to.lat - from.lat) * i) / n, lon: from.lon + ((to.lon - from.lon) * i) / n }));
        return { line, miles: crow * 1.25, minutes: ((crow * 1.25) / 55) * 60, roads: false };
      }
    })();
    drives.set(key, got);
    got.catch(() => drives.delete(key));
  }
  return got;
}

/** A road's points at least about a mile apart (a long drive has tens of thousands). */
function thin(line: LatLon[]): LatLon[] {
  if (line.length < 3) return line;
  const out = [line[0]!];
  for (let i = 1; i < line.length - 1; i++) if (milesBetween(out[out.length - 1]!, line[i]!) >= 1) out.push(line[i]!);
  out.push(line[line.length - 1]!);
  return out;
}

export type Along = PoolPlace & { off: number; at: number };

/**
 * The places within `corridor` miles of a drive: how far off it each is (`off`, miles) and how far
 * along the drive it comes (`at`, miles from the start, by the line). Segments are put in a grid of
 * cells so each place only checks the bits of road near it.
 */
export function placesAlong(line: LatLon[], places: PoolPlace[], corridor: number): Along[] {
  if (line.length < 2) return [];
  const CELL = Math.max(0.25, corridor / 50);
  const cum = [0];
  for (let i = 1; i < line.length; i++) cum.push(cum[i - 1]! + milesBetween(line[i - 1]!, line[i]!));
  const grid = new Map<string, number[]>();
  let s = 90, n = -90, w = 180, e = -180;
  for (let i = 0; i < line.length - 1; i++) {
    const a = line[i]!, b = line[i + 1]!;
    s = Math.min(s, a.lat, b.lat); n = Math.max(n, a.lat, b.lat); w = Math.min(w, a.lon, b.lon); e = Math.max(e, a.lon, b.lon);
    for (let y = Math.floor(Math.min(a.lat, b.lat) / CELL); y <= Math.floor(Math.max(a.lat, b.lat) / CELL); y++)
      for (let x = Math.floor(Math.min(a.lon, b.lon) / CELL); x <= Math.floor(Math.max(a.lon, b.lon) / CELL); x++) {
        const k = `${y}:${x}`;
        const list = grid.get(k);
        if (list) list.push(i);
        else grid.set(k, [i]);
      }
  }
  const padLat = corridor / 69;
  const padLon = corridor / (69 * Math.cos((((s + n) / 2) * Math.PI) / 180));
  const reach = Math.ceil(Math.max(padLat, padLon) / CELL);
  const out: Along[] = [];
  for (const p of places) {
    if (p.lat < s - padLat || p.lat > n + padLat || p.lon < w - padLon || p.lon > e + padLon) continue;
    const cy = Math.floor(p.lat / CELL), cx = Math.floor(p.lon / CELL);
    const seen = new Set<number>();
    let best = Infinity, bestAt = 0;
    const kx = 69 * Math.cos((p.lat * Math.PI) / 180);
    for (let dy = -reach; dy <= reach; dy++)
      for (let dx = -reach; dx <= reach; dx++)
        for (const i of grid.get(`${cy + dy}:${cx + dx}`) ?? []) {
          if (seen.has(i)) continue;
          seen.add(i);
          // Flat, in miles, around the place: close enough for a few dozen miles.
          const a = line[i]!, b = line[i + 1]!;
          const ax = (a.lon - p.lon) * kx, ay = (a.lat - p.lat) * 69, bx = (b.lon - p.lon) * kx, by = (b.lat - p.lat) * 69;
          const dxs = bx - ax, dys = by - ay;
          const len2 = dxs * dxs + dys * dys;
          const t = len2 ? Math.max(0, Math.min(1, -(ax * dxs + ay * dys) / len2)) : 0;
          const d = Math.hypot(ax + t * dxs, ay + t * dys);
          if (d < best) {
            best = d;
            bestAt = cum[i]! + t * (cum[i + 1]! - cum[i]!);
          }
        }
    if (best <= corridor) out.push({ ...p, off: best, at: bestAt });
  }
  return out;
}

/** About how long a side trip off the road takes, there and back, in minutes (side roads run longer and slower). */
export const detourMinutes = (off: number) => Math.round(((off * 2 * 1.3) / 40) * 60);
/** About how long a drive of this many straight-line miles takes, in minutes. */
export const driveMinutes = (crow: number) => ((crow * 1.25) / (crow < 15 ? 35 : 50)) * 60;

export function minutesWords(min: number) {
  const m = Math.max(1, Math.round(min));
  if (m < 60) return `${m} min`;
  const h = Math.floor(m / 60);
  const r = Math.round((m - h * 60) / 5) * 5;
  return r ? `${h} h ${r} min` : `${h} h`;
}

// ---- Towns, to start and end a drive at ----

export type Town = { name: string; state: string; lat: number; lon: number; pop: number };
let towns: Promise<Town[]> | null = null;

export function loadTowns(): Promise<Town[]> {
  towns ??= (async () => {
    const { cachedFetch } = await import("@/lib/atlas-model");
    const res = await cachedFetch("/atlas/towns-cities.csv");
    const text = await res.text();
    return text
      .split("\n")
      .slice(1)
      .map((line) => {
        // name,state,kind,population,lat,lon,geoid (a name can be quoted, with a comma in it).
        const m = /^("(?:[^"]|"")*"|[^,]*),([A-Z]{2}),[^,]*,(\d*),(-?[\d.]+),(-?[\d.]+)/.exec(line);
        if (!m) return null;
        return { name: m[1]!.replace(/^"|"$/g, "").replace(/""/g, '"'), state: m[2]!, pop: Number(m[3]) || 0, lat: Number(m[4]), lon: Number(m[5]) };
      })
      .filter((t): t is Town => !!t && Number.isFinite(t.lat));
  })();
  towns.catch(() => (towns = null));
  return towns;
}

/** Towns whose name starts with (or has a word starting with) what's typed, biggest first. "Erie, PA" narrows to a state. */
export function findTowns(all: Town[], typed: string, limit = 6): Town[] {
  const [namePart, statePart] = typed.split(",").map((s) => s.trim().toLowerCase());
  if (!namePart || namePart.length < 2) return [];
  const st = statePart && statePart.length === 2 ? statePart.toUpperCase() : null;
  return all
    .filter((t) => (!st || t.state === st) && (t.name.toLowerCase().startsWith(namePart) || t.name.toLowerCase().includes(` ${namePart}`)))
    .sort((a, b) => Number(b.name.toLowerCase().startsWith(namePart)) - Number(a.name.toLowerCase().startsWith(namePart)) || b.pop - a.pop)
    .slice(0, limit);
}

// ---- Today's weather ----

export type Today = { tempF: number; highF: number; code: number; isDay: boolean; rainToday: number; rainChance: number; rainLately: number; windMph: number };

/** The weather here today (Open-Meteo, no key): now, today's high and rain, and how much rain fell the two days before. */
export async function todayWeather(at: LatLon): Promise<Today | null> {
  const url = new URL("https://api.open-meteo.com/v1/forecast");
  url.searchParams.set("latitude", at.lat.toFixed(3));
  url.searchParams.set("longitude", at.lon.toFixed(3));
  url.searchParams.set("current", "temperature_2m,weather_code,is_day,wind_speed_10m");
  url.searchParams.set("daily", "temperature_2m_max,precipitation_sum,precipitation_probability_max");
  url.searchParams.set("temperature_unit", "fahrenheit");
  url.searchParams.set("precipitation_unit", "inch");
  url.searchParams.set("wind_speed_unit", "mph");
  url.searchParams.set("timezone", "auto");
  url.searchParams.set("past_days", "2");
  url.searchParams.set("forecast_days", "1");
  try {
    const res = await fetch(url, { signal: AbortSignal.timeout(8000) });
    if (!res.ok) return null;
    const j = (await res.json()) as {
      current?: { temperature_2m?: number; weather_code?: number; is_day?: number; wind_speed_10m?: number };
      daily?: { temperature_2m_max?: number[]; precipitation_sum?: number[]; precipitation_probability_max?: number[] };
    };
    const d = j.daily ?? {};
    const last = (a?: number[]) => (a?.length ? Number(a[a.length - 1]) || 0 : 0);
    const before = (d.precipitation_sum ?? []).slice(0, -1).reduce((x, y) => x + (Number(y) || 0), 0);
    if (j.current?.temperature_2m == null) return null;
    return {
      tempF: Math.round(j.current.temperature_2m),
      highF: Math.round(last(d.temperature_2m_max) || j.current.temperature_2m),
      code: Number(j.current.weather_code) || 0,
      isDay: j.current.is_day !== 0,
      rainToday: last(d.precipitation_sum),
      rainChance: last(d.precipitation_probability_max),
      rainLately: before,
      windMph: Math.round(Number(j.current.wind_speed_10m) || 0),
    };
  } catch {
    return null;
  }
}
