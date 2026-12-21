/**
 * Hunt areas (z10 tiles of hunt spots and supplies), kept on the phone for a week. The files are on
 * R2; the server only hands out links (and looks an area up the first time anyone needs it).
 */
import type { HuntSpot } from "@/lib/cryptids";
import { withHaunts } from "@/lib/haunted";
import type { HuntTile } from "@/lib/hunt";
import { GEAR_KINDS, isIngredient, type GearKind, type Supply } from "@/lib/hunt-supplies";
import { kvStore } from "@/lib/idb-kv";
import { create } from "zustand";
import { HUNT_TILE_ZOOM } from "@/lib/cryptids";

/** Areas this session. */
export const spotCache = new Map<string, HuntTile>();
// v3: areas with ingredient places (ones kept before them are looked up again).
export const tileStore = kvStore("hunt-tiles-v3");
const TILE_KEEP_MS = 7 * 86_400_000;
/** Saved for offline on purpose (saveHuntArea): kept for longer. */
const SAVED_KEEP_MS = 45 * 86_400_000;
export type KeptTile = { at: number; tile: HuntTile; saved?: boolean };

export async function keptTile(tile: string): Promise<HuntTile | null> {
  const kept = await tileStore.get<KeptTile>(tile).catch(() => undefined);
  // Kept before gear and bait (no supplies list): looked up again.
  if (!kept || Date.now() - kept.at > (kept.saved ? SAVED_KEEP_MS : TILE_KEEP_MS) || !Array.isArray(kept.tile?.supplies)) return null;
  return withHaunts(tile, kept.tile);
}

export function keepTile(tile: string, data: HuntTile, saved = false) {
  spotCache.set(tile, data);
  void (async () => {
    // Once saved for offline, it stays saved when it's looked up again.
    const was = saved ? undefined : await tileStore.get<KeptTile>(tile).catch(() => undefined);
    await tileStore.put(tile, { at: Date.now(), tile: data, saved: saved || Boolean(was?.saved) } satisfies KeptTile);
  })().catch(() => undefined);
}

/** The hunt areas (z10 tiles) within so many miles of a point. */
export function tilesWithin(lat: number, lon: number, miles: number): string[] {
  const n = 2 ** HUNT_TILE_ZOOM;
  const tx = (lo: number) => Math.floor(((lo + 180) / 360) * n);
  const ty = (la: number) => {
    const r = (la * Math.PI) / 180;
    return Math.floor(((1 - Math.log(Math.tan(r) + 1 / Math.cos(r)) / Math.PI) / 2) * n);
  };
  const dLat = miles / 69;
  const dLon = miles / (69 * Math.cos((lat * Math.PI) / 180));
  const out: string[] = [];
  for (let x = tx(lon - dLon); x <= tx(lon + dLon); x++) for (let y = ty(lat + dLat); y <= ty(lat - dLat); y++) out.push(`${x}/${y}`);
  return out;
}

/** Saving hunt spots for offline: how far along. */
export const useHuntSave = create<{ running: boolean; done: number; total: number; note: string | null }>(() => ({ running: false, done: 0, total: 0, note: null }));

/**
 * Save the hunt spots and supply stops around a place to the phone, for hunting where there's no
 * signal (kept 45 days). Areas nobody's hunted yet are looked up one at a time, so a big circle can
 * take a few minutes; what's saved stays saved if it stops part way.
 */
export async function saveHuntArea(lat: number, lon: number, miles = 25): Promise<string> {
  if (useHuntSave.getState().running) return "Already saving.";
  const all = tilesWithin(lat, lon, miles).slice(0, 30);
  useHuntSave.setState({ running: true, done: 0, total: all.length, note: null });
  const left = new Set(all);
  try {
    const { huntSpots } = await import("@/lib/hunt");
    for (let round = 0; round < 40 && left.size; round++) {
      const batch = [...left].slice(0, 5);
      const { links } = await huntSpots({ data: { tiles: batch } });
      for (const tile of batch) {
        const url = links[tile];
        if (!url) continue;
        const res = await fetch(url).catch(() => null);
        if (!res?.ok) continue;
        const raw = (await res.json()) as unknown;
        if (Array.isArray(raw)) continue;
        keepTile(tile, withHaunts(tile, readTileFile(raw)), true);
        left.delete(tile);
        useHuntSave.setState({ done: all.length - left.size });
      }
      // Some still being looked up for the first time: give it a moment.
      if (left.size && batch.every((t) => left.has(t))) await new Promise((r) => setTimeout(r, 4000));
    }
  } catch (err) {
    const note = left.size === all.length ? (err instanceof Error ? err.message : "Couldn't save the area.") : `Saved ${all.length - left.size} of ${all.length} areas; the rest need signal.`;
    useHuntSave.setState({ running: false, note });
    return note;
  }
  const note = left.size ? `Saved ${all.length - left.size} of ${all.length} areas around here. Try again for the rest.` : `Saved: hunt spots within ${miles} miles work with no signal for 45 days.`;
  useHuntSave.setState({ running: false, note });
  return note;
}

/** Forget a kept area (the server's copy changed: a spot's gone). */
export function forgetTile(tile: string) {
  spotCache.delete(tile);
  void tileStore.drop([tile]).catch(() => undefined);
}

/** An area's file from R2: { spots, supplies }, or (kept from before gear and bait) just the spots. */
export function readTileFile(data: unknown): HuntTile {
  if (Array.isArray(data)) return { spots: data as HuntSpot[], supplies: [] };
  const row = (data ?? {}) as { spots?: unknown; supplies?: unknown };
  const supplies = Array.isArray(row.supplies) ? (row.supplies as Supply[]).filter((p) => Array.isArray(p) && (isIngredient(p[1]) || GEAR_KINDS.includes(p[1] as GearKind))) : [];
  return { spots: Array.isArray(row.spots) ? (row.spots as HuntSpot[]) : [], supplies };
}

const asked = new Set<string>();
/** An area's spots for something running in the background (the cryptid radar): kept, or fetched once a session. */
export async function tileQuietly(tile: string): Promise<HuntTile | null> {
  const mem = spotCache.get(tile);
  if (mem) return mem;
  const kept = await keptTile(tile);
  if (kept) {
    spotCache.set(tile, kept);
    return kept;
  }
  if (asked.has(tile)) return null;
  asked.add(tile);
  try {
    const { huntSpots } = await import("@/lib/hunt");
    const { links } = await huntSpots({ data: { tiles: [tile] } });
    const url = links[tile];
    if (!url) {
      // Being looked up: try again next time this area comes up.
      asked.delete(tile);
      return null;
    }
    const res = await fetch(url);
    if (!res.ok) return null;
    const raw = (await res.json()) as unknown;
    const data = withHaunts(tile, readTileFile(raw));
    if (!Array.isArray(raw)) keepTile(tile, data);
    else spotCache.set(tile, data);
    return data;
  } catch {
    asked.delete(tile);
    return null;
  }
}
