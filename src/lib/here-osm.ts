/**
 * "I'm here": what OpenStreetMap says about the spot you're standing in (the
 * shop or park you're in, else the road you're on), via Overpass on the server
 * (src/lib/spots.server.ts asks overpass.ch with the key first). The wording is
 * picked in src/lib/here-describe.ts. On the phone, answers are kept for spots
 * within about 30 feet so a chat doesn't ask twice.
 */
import { createServerFn } from "@tanstack/react-start";
import { authMiddleware } from "@/lib/auth/middleware";
import type { HereDescription, OsmThing } from "@/lib/here-describe";

function parseSpot(input: unknown) {
  const row = (input ?? {}) as Record<string, unknown>;
  const lat = Number(row.lat);
  const lon = Number(row.lon);
  if (!Number.isFinite(lat) || !Number.isFinite(lon) || Math.abs(lat) > 90 || Math.abs(lon) > 180) throw new Error("Bad spot");
  // About 30 feet is plenty (and the same spot asks the same question).
  return { lat: Math.round(lat * 1e4) / 1e4, lon: Math.round(lon * 1e4) / 1e4 };
}

const serverKept = new Map<string, HereDescription | null>();

export const describeSpot = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator(parseSpot)
  .handler(async ({ data }): Promise<HereDescription | null> => {
    const key = `${data.lat},${data.lon}`;
    if (serverKept.has(key)) return serverKept.get(key) ?? null;
    const { askOverpass } = await import("@/lib/spots.server");
    const { describeHere } = await import("@/lib/here-describe");
    const { lat, lon } = data;
    // Areas you're inside (buildings, shops, parks, campuses, towns), named places within
    // 30 m, and named roads within 50 m with their shapes (to find the nearest one).
    const query =
      `[out:json][timeout:10];` +
      `is_in(${lat},${lon})->.a;area.a[name];out tags;` +
      `nwr(around:30,${lat},${lon})[name][!highway];out tags center 30;` +
      `way(around:50,${lat},${lon})[highway][highway!~"^(footway|path|steps|cycleway|corridor|elevator|platform|bridleway)$"][~"^(name|ref)$"~"."];out tags geom 10;`;
    const found = (await askOverpass(query, "im-here", 9_000)) as OsmThing[];
    const things = found.map((t) => ({
      ...t,
      why: t.type === "area" ? ("in" as const) : t.geometry ? ("road" as const) : ("near" as const),
    }));
    const said = describeHere(lat, lon, things);
    if (serverKept.size > 2000) serverKept.clear();
    serverKept.set(key, said);
    return said;
  });

const phoneKept = new Map<string, HereDescription | null>();

/** Ask (up to about 10 seconds); null when OpenStreetMap has nothing named, or there's no connection. */
export async function lookUpHere(lat: number, lon: number): Promise<HereDescription | null> {
  const key = `${(Math.round(lat * 1e4) / 1e4).toFixed(4)},${(Math.round(lon * 1e4) / 1e4).toFixed(4)}`;
  if (phoneKept.has(key)) return phoneKept.get(key) ?? null;
  try {
    const said = await Promise.race([
      describeSpot({ data: { lat, lon } }),
      new Promise<null>((resolve) => setTimeout(() => resolve(null), 10_000)),
    ]);
    if (said) phoneKept.set(key, said);
    return said;
  } catch {
    return null;
  }
}
