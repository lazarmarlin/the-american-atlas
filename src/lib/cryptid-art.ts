/**
 * Creature drawings: packed into the app (art/cryptids, by scripts/prep-cryptid-art.py), so they
 * show at once and with no signal.
 *
 * A drawing added after this copy of the app was built isn't packed in: for those the server lists
 * what's on Cloudflare R2 (huntArt), and each is downloaded once and kept in IndexedDB.
 */
import { useEffect, useState } from "react";
import type { ArtLinks } from "@/lib/hunt";
import { kvStore } from "@/lib/idb-kv";

type ArtSize = "full" | "thumb";

// --- Packed into the app.

/** Every drawing in art/cryptids, as a URL the build gives it (hashed, so a changed one is new). */
const PACKED = import.meta.glob("/art/cryptids/*.webp", { eager: true, query: "?url", import: "default" }) as Record<string, string>;
const packed = new Map<string, string>();
for (const [path, url] of Object.entries(PACKED)) {
  const file = path.slice(path.lastIndexOf("/") + 1, -".webp".length);
  packed.set(file, url);
}
/** The packed drawing for a creature, if this app has one. */
export function packedArt(id: string, size: ArtSize): string | null {
  return packed.get(size === "thumb" ? `${id}-t` : id) ?? null;
}

const store = kvStore("atlas-art");
const get = <T>(key: string) => store.get<T>(key);
const put = (key: string, value: unknown) => store.put(key, value);
const drop = (keys: string[]) => store.drop(keys);

// --- Which drawings there are.

/** Links are good for two days: ask again after one. */
const LIST_FRESH_MS = 24 * 3600_000;
type Listing = { at: number; art: ArtLinks };
let listing: Listing | null = null;
let listingJob: Promise<Listing | null> | null = null;
/** Asking again for a creature the list hasn't got: not more often than this. */
const RECHECK_MS = 5 * 60_000;
let lastRecheck = 0;

async function loadListing(force = false): Promise<Listing | null> {
  if (!force && listing && Date.now() - listing.at < LIST_FRESH_MS) return listing;
  if (listingJob) return listingJob;
  listingJob = (async () => {
    listing ??= (await get<Listing>("listing")) ?? null;
    if (!force && listing && Date.now() - listing.at < LIST_FRESH_MS) return listing;
    try {
      const { huntArt } = await import("@/lib/hunt");
      const { art } = await huntArt();
      listing = { at: Date.now(), art };
      void put("listing", listing);
    } catch {
      // No signal: what the phone already has still shows (links may be stale; saved drawings aren't).
    }
    return listing;
  })().finally(() => {
    listingJob = null;
  });
  return listingJob;
}

// --- The drawings themselves.

const shown = new Map<string, string>(); // `${id}:${v}:${size}` → object URL
const jobs = new Map<string, Promise<string | null>>();
let running = 0;
const waiting: (() => void)[] = [];
async function slot<T>(work: () => Promise<T>): Promise<T> {
  if (running >= 4) await new Promise<void>((r) => waiting.push(r));
  running++;
  try {
    return await work();
  } finally {
    running--;
    waiting.shift()?.();
  }
}

/** A drawing as an image URL: from the phone if it's kept, otherwise downloaded once and kept. Null: none yet. */
export async function creatureArt(id: string, size: ArtSize): Promise<string | null> {
  const inApp = packedArt(id, size);
  if (inApp) return inApp;
  let list = await loadListing();
  // A creature the list hasn't got may have had its drawing put up since the phone last asked
  // (the list is kept for a day): ask again, at most every few minutes.
  if (list && !list.art[id] && Date.now() - list.at > RECHECK_MS && Date.now() - lastRecheck > RECHECK_MS) {
    lastRecheck = Date.now();
    list = await loadListing(true);
  }
  const entry = list?.art[id];
  // Offline with no listing: whatever version this phone kept last. With a listing, a drawing
  // that's been taken off it is gone (back to the placeholder) until a new one goes up.
  const v = entry?.v ?? (list ? undefined : await get<string>(`ver:${id}`));
  if (!v) return null;
  const key = `${id}:${v}:${size}`;
  const ready = shown.get(key);
  if (ready) return ready;
  const running = jobs.get(key);
  if (running) return running;
  const job = (async () => {
    let blob = await get<Blob>(`img:${key}`);
    if (!blob && entry) {
      blob = await slot(async () => {
        let res = await fetch(size === "full" ? entry.full : entry.thumb).catch(() => null);
        if (res && (res.status === 403 || res.status === 404)) {
          // A stale link, or a drawing that's changed since: ask for the list again, once.
          const fresh = (await loadListing(true))?.art[id];
          if (fresh && fresh.v === v) res = await fetch(size === "full" ? fresh.full : fresh.thumb).catch(() => null);
        }
        if (!res?.ok) return undefined;
        const got = await res.blob();
        return got.size ? got : undefined;
      });
      if (blob) {
        await put(`img:${key}`, blob);
        // A new version: drop the one this phone had before.
        const before = await get<string>(`ver:${id}`);
        if (before && before !== v) void drop([`img:${id}:${before}:full`, `img:${id}:${before}:thumb`]);
        void put(`ver:${id}`, v);
      }
    }
    if (!blob) return null;
    const url = URL.createObjectURL(blob);
    shown.set(key, url);
    return url;
  })().finally(() => jobs.delete(key));
  jobs.set(key, job);
  return job;
}

/** The drawing for a creature (null until it's ready, or if it has none yet). A null id downloads nothing. */
export function useCreatureArt(id: string | null, size: ArtSize): string | null {
  const [url, setUrl] = useState<string | null>(() => {
    if (!id) return null;
    const inApp = packedArt(id, size);
    if (inApp) return inApp;
    for (const [key, value] of shown) if (key.startsWith(`${id}:`) && key.endsWith(`:${size}`)) return value;
    return null;
  });
  useEffect(() => {
    if (!id) {
      setUrl(null);
      return;
    }
    let live = true;
    void creatureArt(id, size).then((next) => {
      if (live) setUrl(next);
    });
    return () => {
      live = false;
    };
  }, [id, size]);
  return url;
}
