/**
 * Camera-roll scan for the Android app. The web file picker hands the app
 * copies of photos with their location removed, so on the phone the app reads
 * the library itself (PhotoLibraryPlugin.java): it asks for photo access and
 * "media location", then gets where and when each photo was taken.
 *
 * The whole roll, not just lately: the phone reads it a page at a time, newest first, and keeps
 * where each photo was taken (only that) on the phone, so the next scan only reads photos added
 * since and a long first pass carries on where it stopped. Photos already added are remembered here
 * so they aren't offered again. Photos taken near home can be left out (a setting).
 */
import { registerPlugin } from "@capacitor/core";
import { nativeApp } from "@/lib/native";
import { kvStore } from "@/lib/idb-kv";

type LibraryPhoto = { uri: string; lat: number; lon: number; takenAt: number };

type PhotoLibraryPlugin = {
  /** done/oldest/newest (seconds photos were added) come back from app builds that page; older ones read one batch. */
  scan(options: { since: number; before?: number; limit: number }): Promise<{ photos: LibraryPhoto[]; checked: number; noLocation: number; done?: boolean; oldest?: number; newest?: number }>;
  load(options: { uri: string; max: number; quality: number }): Promise<{ dataUrl: string }>;
};

const PhotoLibrary = registerPlugin<PhotoLibraryPlugin>("PhotoLibrary");

const KEY = "atlas.photo-scan";
/** Photos read per trip to the phone's library. */
const PAGE = 500;
/** A first pass through a huge roll stops after this long; the next scan carries on. */
const BUDGET_MS = 4 * 60_000;
const roll = kvStore("atlas-photo-scan");

/** What's been read of the roll: where each photo with a location was taken, and how far the reading's got. */
export type Roll = { photos: [string, number, number, number][]; newest: number; oldest: number; complete: boolean; noLocation: number };

type Saved = { on: boolean; added: string[]; lastAt: number };

function read(): Saved {
  try {
    const raw = JSON.parse(localStorage.getItem(KEY) ?? "null") as Partial<Saved> | null;
    return { on: raw?.on === true, added: Array.isArray(raw?.added) ? raw.added.slice(-20_000) : [], lastAt: Number(raw?.lastAt) || 0 };
  } catch {
    return { on: false, added: [], lastAt: 0 };
  }
}

function write(next: Saved) {
  try {
    localStorage.setItem(KEY, JSON.stringify(next));
  } catch {
    /* storage full */
  }
}

export const canScanLibrary = () => nativeApp;

/** The person has let the app read their photos before, so a scan won't pop up a permission prompt. */
export const scanAllowed = () => read().on;

export const lastScanAt = () => read().lastAt;

export type ScanProgress = { checked: number; total: number | null };

/**
 * Photos with a location that haven't been added yet, from the whole roll: new ones since the last
 * scan, then (until the whole roll's been read) further back. `progress` hears how many it's read.
 */
export async function scanLibrary(progress?: (p: ScanProgress) => void) {
  const state = read();
  try {
    const res = await readRoll((o) => PhotoLibrary.scan(o), { get: () => roll.get<Roll>("roll").then((r) => r ?? null).catch(() => null), put: (r) => roll.put("roll", r).catch(() => undefined) }, progress);
    write({ ...read(), on: true, lastAt: Date.now() });
    const added = new Set(state.added);
    return { ...res, photos: res.photos.filter((p) => !added.has(p.uri)) };
  } catch (err) {
    const code = err instanceof Error ? err.message : "";
    if (code === "no-photo-access" || code === "no-location-access") write({ ...state, on: false });
    throw new Error(
      code === "no-photo-access"
        ? "The app needs access to your photos to scan them. You can allow it in Android settings."
        : code === "no-location-access"
          ? "Without photo locations the app can't tell where they were taken."
          : code || "Couldn't read your photos.",
    );
  }
}

type ScanFn = PhotoLibraryPlugin["scan"];

/**
 * Reading the roll (scanLibrary, on its own so it can be tried without a phone): photos added since
 * the last read, newest first, then further back until the whole roll's been read (a first pass over
 * a huge roll stops after `budgetMs`, and the next one carries on). Each page is kept as it comes.
 */
export async function readRoll(scan: ScanFn, store: { get: () => Promise<Roll | null>; put: (r: Roll) => Promise<unknown> }, progress?: (p: ScanProgress) => void, budgetMs = BUDGET_MS, now: () => number = Date.now) {
  const kept: Roll = (await store.get()) ?? { photos: [], newest: 0, oldest: 0, complete: false, noLocation: 0 };
  const byUri = new Map(kept.photos.map((p) => [p[0], p]));
  const started = now();
  let checked = 0;
  let noLocation = 0;
  let paged = true;
  const take = (photos: LibraryPhoto[]) => {
    for (const p of photos) byUri.set(p.uri, [p.uri, Math.round(p.lat * 1e5) / 1e5, Math.round(p.lon * 1e5) / 1e5, p.takenAt]);
  };
  const save = () => store.put({ ...kept, photos: [...byUri.values()] });
  const first = !kept.newest;
  // Newest first: everything added since the last read (or, the first time, from the top).
  let before = 0;
  let topNewest = 0;
  for (;;) {
    const page = await scan({ since: kept.newest ? kept.newest * 1000 : 0, before, limit: PAGE });
    checked += page.checked;
    noLocation += page.noLocation;
    take(page.photos);
    progress?.({ checked, total: null });
    if (page.done === undefined) {
      // An app build that doesn't page yet: one batch of the latest photos is all it can read.
      paged = false;
      break;
    }
    if (!topNewest) topNewest = page.newest ?? 0;
    if (first && page.oldest) kept.oldest = page.oldest;
    if (page.done || !page.oldest) {
      if (first) kept.complete = true;
      break;
    }
    before = page.oldest;
    if (first) {
      await save();
      if (now() - started > budgetMs) break;
    }
  }
  if (paged && topNewest) kept.newest = Math.max(kept.newest, topNewest);
  // Further back, where an earlier pass stopped.
  while (paged && !first && !kept.complete && kept.oldest && now() - started < budgetMs) {
    const page = await scan({ since: 0, before: kept.oldest, limit: PAGE });
    checked += page.checked;
    noLocation += page.noLocation;
    take(page.photos);
    progress?.({ checked, total: null });
    if (page.done || !page.oldest) kept.complete = true;
    else kept.oldest = page.oldest;
    await save();
  }
  kept.noLocation += noLocation;
  await save();
  const photos: LibraryPhoto[] = [...byUri.values()].map(([uri, lat, lon, takenAt]) => ({ uri, lat, lon, takenAt }));
  return { photos, checked, noLocation, complete: paged ? kept.complete : true, total: byUri.size };
}

/** Forget what's been read of the roll (the next scan reads it all again). */
export async function forgetRoll() {
  await roll.drop(["roll"]).catch(() => undefined);
}

/* ------------------------------------------------- leaving out photos near home */

const HOME_KEY = "atlas.photo-scan-home";
/** How far from home a photo has to be to count, when that's on: feet. */
export const HOME_RADII = [
  { feet: 500, label: "500 ft" },
  { feet: 1320, label: "¼ mile" },
  { feet: 5280, label: "1 mile" },
  { feet: 26400, label: "5 miles" },
] as const;

export function homeSkip(): { on: boolean; feet: number } {
  try {
    const raw = JSON.parse(localStorage.getItem(HOME_KEY) ?? "null") as { on?: unknown; feet?: unknown } | null;
    const feet = Number(raw?.feet);
    return { on: raw?.on === true, feet: HOME_RADII.some((r) => r.feet === feet) ? feet : 1320 };
  } catch {
    return { on: false, feet: 1320 };
  }
}

export function setHomeSkip(next: { on: boolean; feet: number }) {
  try {
    localStorage.setItem(HOME_KEY, JSON.stringify(next));
  } catch {
    /* storage full */
  }
}

/** Whether a photo was taken within `feet` of home. */
export function nearHome(lat: number, lon: number, home: { lat: number; lon: number }, feet: number) {
  const dy = (lat - home.lat) * 69;
  const dx = (lon - home.lon) * 69 * Math.cos((home.lat * Math.PI) / 180);
  return Math.hypot(dx, dy) * 5280 <= feet;
}

export async function loadLibraryPhoto(uri: string, max: number, quality: number) {
  const { dataUrl } = await PhotoLibrary.load({ uri, max, quality });
  return dataUrl;
}

export function forgetAdded(uri: string) {
  const state = read();
  write({ ...state, added: state.added.filter((item) => item !== uri) });
}

export function rememberAdded(uris: string[]) {
  if (!uris.length) return;
  const state = read();
  write({ ...state, added: [...state.added, ...uris].slice(-20_000) });
}

/** Don't offer these photos again, even though they were never added to the map. */
export function skipSuggested(uris: string[]) {
  rememberAdded(uris);
}
