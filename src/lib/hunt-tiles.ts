/**
 * Hunt areas (z10 tiles of hunt spots and supplies), kept on the phone for a week. The files are on
 * R2; the server only hands out links (and looks an area up the first time anyone needs it).
 */
import type { HuntSpot } from "@/lib/cryptids";
import { withHaunts } from "@/lib/haunted";
import type { HuntTile } from "@/lib/hunt";
import { GEAR_KINDS, isIngredient, type GearKind, type Supply } from "@/lib/hunt-supplies";
import { kvStore } from "@/lib/idb-kv";

/** Areas this session. */
export const spotCache = new Map<string, HuntTile>();
// v3: areas with ingredient places (ones kept before them are looked up again).
export const tileStore = kvStore("hunt-tiles-v3");
const TILE_KEEP_MS = 7 * 86_400_000;
export type KeptTile = { at: number; tile: HuntTile };

export async function keptTile(tile: string): Promise<HuntTile | null> {
  const kept = await tileStore.get<KeptTile>(tile).catch(() => undefined);
  // Kept before gear and bait (no supplies list): looked up again.
  if (!kept || Date.now() - kept.at > TILE_KEEP_MS || !Array.isArray(kept.tile?.supplies)) return null;
  return withHaunts(tile, kept.tile);
}

export function keepTile(tile: string, data: HuntTile) {
  spotCache.set(tile, data);
  void tileStore.put(tile, { at: Date.now(), tile: data } satisfies KeptTile).catch(() => undefined);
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
