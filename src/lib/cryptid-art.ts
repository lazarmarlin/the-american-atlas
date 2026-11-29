/**
 * Creature drawings: on Cloudflare R2, kept on the phone.
 *
 * The server lists which creatures have a drawing and which version (huntArt). Each version is
 * downloaded once and saved in IndexedDB, so the field guide works with no signal and nothing is
 * downloaded twice; a changed drawing is a new version, and the old one is dropped.
 */
import { useEffect, useState } from "react";
import type { ArtLinks } from "@/lib/hunt";

export type ArtSize = "full" | "thumb";

const DB = "atlas-art";
let dbPromise: Promise<IDBDatabase> | null = null;
function openDb() {
  dbPromise ??= new Promise<IDBDatabase>((resolve, reject) => {
    const req = indexedDB.open(DB, 1);
    req.onupgradeneeded = () => {
      if (!req.result.objectStoreNames.contains("kv")) req.result.createObjectStore("kv");
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => {
      dbPromise = null;
      reject(req.error);
    };
  });
  return dbPromise;
}
async function get<T>(key: string): Promise<T | undefined> {
  if (typeof indexedDB === "undefined") return undefined;
  try {
    const db = await openDb();
    return await new Promise<T | undefined>((resolve, reject) => {
      const req = db.transaction("kv").objectStore("kv").get(key);
      req.onsuccess = () => resolve(req.result as T | undefined);
      req.onerror = () => reject(req.error);
    });
  } catch {
    return undefined;
  }
}
async function put(key: string, value: unknown) {
  if (typeof indexedDB === "undefined") return;
  try {
    const db = await openDb();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction("kv", "readwrite");
      tx.objectStore("kv").put(value, key);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
  } catch {
    /* not kept, then: downloaded again next time */
  }
}
async function drop(keys: string[]) {
  if (typeof indexedDB === "undefined" || !keys.length) return;
  try {
    const db = await openDb();
    const tx = db.transaction("kv", "readwrite");
    for (const key of keys) tx.objectStore("kv").delete(key);
  } catch {
    /* fine */
  }
}

// --- Which drawings there are.

/** Links are good for two days: ask again after one. */
const LIST_FRESH_MS = 24 * 3600_000;
type Listing = { at: number; art: ArtLinks };
let listing: Listing | null = null;
let listingJob: Promise<Listing | null> | null = null;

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
  const list = await loadListing();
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

/** The drawing for a creature (null until it's ready, or if it has none yet). */
export function useCreatureArt(id: string, size: ArtSize): string | null {
  const [url, setUrl] = useState<string | null>(() => {
    for (const [key, value] of shown) if (key.startsWith(`${id}:`) && key.endsWith(`:${size}`)) return value;
    return null;
  });
  useEffect(() => {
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
