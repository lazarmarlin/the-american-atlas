/**
 * Trail cams: built at a hardware store, left out around town, and they catch creatures walking
 * past on film. All on the phone (IndexedDB and scheduled notifications); the server never sees them.
 *
 * Building one takes an hour (one start per store a day, any number at a time); trail cams are the
 * only thing you can stack. Placing one asks for a photo of the spot. The phone then works out which
 * creatures really pass the hunt spots near it over the battery's three days (spawns are the same
 * on every phone: spawnsFor), picks a few of them, a few hours apart, and schedules a notification
 * for each. Opening one shows your photo with the creature in it, as blurry and grainy as trail cam
 * footage gets: grey by day, night vision at night, with the cam's date stamp.
 */
import { useEffect, useState } from "react";
import {
  CREATURES,
  creatureById,
  feetBetween,
  spawnsFor,
  sunHour,
  whenOk,
  WINDOW_MS,
  windowOf,
  type Creature,
  type HuntSpot,
} from "@/lib/cryptids";
import { creatureSprite, grainTiles, loadImage, seeded, stampText } from "@/lib/cryptid-sprite";
import { kvStore } from "@/lib/idb-kv";
import { cancelHuntNotes, scheduleHuntNotes } from "@/lib/hunt-notify";
import type { Supply } from "@/lib/hunt-supplies";
import { buildTime, maxCamsOut, savedLevel } from "@/lib/hunt-level";
import { wornEffects } from "@/lib/hunt-charms";

export const BUILD_MS = 60 * 60_000;
/** Trail cams out at once at level 1 (more as you level up: maxCamsOut). */
export const MAX_OUT = 5;
export const BATTERY_MS = 3 * 86_400_000;
/** What a cam watches: the hunt spots this close to it. */
export const CAM_FEET = 700;
/** Sightings at least this far apart. */
const GAP_MS = 6 * 3_600_000;

export type Build = { id: string; at: number; store: string; storeName: string };
export type Sighting = {
  at: number;
  kind: string;
  spot: string;
  seen?: boolean;
  shot?: string;
  /** Kept as a photo you can sell (bounty.ts fileCamShot): its id in your collection. */
  kept?: string;
};
export type TrailCam = {
  id: string;
  n: number;
  lat: number;
  lon: number;
  at: number;
  photo: string;
  near: string;
  sightings: Sighting[];
  /** Wrecked by the weather or bad luck (hunt-mishaps.ts): when, and what happened. */
  broken?: { at: number; why: string };
  /** The weather's been gone through up to here. */
  checked?: number;
};
export type CamState = { builds: Build[]; ready: number; cams: TrailCam[]; storeDays: Record<string, number>; nextN: number };

const store = kvStore("trail-cams");
const EMPTY: CamState = { builds: [], ready: 0, cams: [], storeDays: {}, nextN: 1 };
const listeners = new Set<(s: CamState) => void>();
let cache: CamState | null = null;

/** Hardware and craft stores: the places that hand out plaster kits. */
export const isHardware = (sup: Supply) => sup[1] === "plaster-kit";
const localDay = (ms: number) => {
  const d = new Date(ms);
  return d.getFullYear() * 400 + d.getMonth() * 32 + d.getDate();
};

/** Builds that are done become trail cams. */
function settle(state: CamState, now = Date.now()): CamState {
  // Quicker at higher levels.
  const ms = buildTime(BUILD_MS);
  const done = state.builds.filter((b) => now - b.at >= ms);
  if (!done.length) return state;
  return { ...state, builds: state.builds.filter((b) => now - b.at < ms), ready: state.ready + done.length };
}

/**
 * The trail cams as saved. Throws (StorageUnreadable) when the phone can't be read: never an empty
 * list in their place, which the next save would write over the real ones.
 */
export async function loadCams(): Promise<CamState> {
  const raw = cache ?? { ...EMPTY, ...((await store.read<CamState>("state")) ?? {}) };
  const next = settle(raw);
  cache = next;
  // Only a build finishing changes anything here.
  if (next !== raw) await saveCams(next);
  return next;
}

async function saveCams(next: CamState) {
  cache = next;
  await store.put("state", next).catch(() => {});
  listeners.forEach((fn) => fn(next));
}

/** The trail cams, kept up to date (builds finishing as they go). */
export function useTrailCams(): CamState | null {
  const [state, setState] = useState<CamState | null>(cache);
  useEffect(() => {
    let live = true;
    // Couldn't be read just now: tried again with the next tick.
    const pull = () => void loadCams().then((s) => live && setState(s)).catch(() => undefined);
    pull();
    listeners.add(setState);
    // A build finishing.
    const timer = window.setInterval(pull, 15_000);
    return () => {
      live = false;
      listeners.delete(setState);
      window.clearInterval(timer);
    };
  }, []);
  return state;
}

export const camLive = (cam: TrailCam, now = Date.now()) => !cam.broken && now - cam.at < BATTERY_MS;
/** Sightings that have happened by now. */
export const camShots = (cam: TrailCam, now = Date.now()) => cam.sightings.filter((s) => s.at <= now);
export const unseenShots = (state: CamState | null, now = Date.now()) => (state?.cams ?? []).reduce((n, c) => n + camShots(c, now).filter((s) => !s.seen).length, 0);

/** Start building a trail cam at this store (once a day per store). */
export async function startBuild(sup: Supply): Promise<string | null> {
  const state = await loadCams();
  const today = localDay(Date.now());
  if (state.storeDays[sup[0]] === today) return "You've already started one here today. Try another store, or come back tomorrow.";
  const build: Build = { id: crypto.randomUUID(), at: Date.now(), store: sup[0], storeName: sup[2] };
  await saveCams({ ...state, builds: [...state.builds, build], storeDays: { ...state.storeDays, [sup[0]]: today } });
  return null;
}

/** Which creatures it'll catch on film, and when: a few of the ones that really pass by. */
function planSightings(lat: number, lon: number, at: number, spots: HuntSpot[], stateOf: (lat: number, lon: number) => string | null, preview: boolean, seed: string): Sighting[] {
  const near = spots.filter((s) => feetBetween(lat, lon, s[3], s[4]) <= CAM_FEET);
  const rand = seeded(seed);
  const deep = wornEffects().deep;
  const out: Sighting[] = [];
  const first = windowOf(at) + 1;
  const last = windowOf(at + BATTERY_MS);
  let lastAt = at - GAP_MS / 2;
  for (let w = first; w <= last; w++) {
    const start = w * WINDOW_MS;
    if (start - lastAt < GAP_MS) continue;
    let pick: { kind: string; spot: string } | null = null;
    if (near.length) {
      const passing = spawnsFor(near, w, stateOf, undefined, preview, savedLevel()).filter((s) => !s.creature.sacred);
      if (passing.length) {
        const s = passing[Math.floor(rand() * passing.length)]!;
        pick = { kind: s.creature.id, spot: s.spot[2] };
      }
    } else if (rand() < 0.3) {
      // No hunt spots around it: now and then, something that roams anywhere at that hour.
      const hour = sunHour(start + WINDOW_MS / 2, lon);
      const commons = CREATURES.filter((c) => c.tier === "common" && !c.sacred && (preview || !c.preview) && whenOk(c.when, hour));
      if (commons.length) pick = { kind: commons[Math.floor(rand() * commons.length)]!.id, spot: "" };
    }
    if (!pick) continue;
    // Not every one that passes gets caught on film; the first day always has a chance.
    // Deep water (a charm): more of them on film.
    if (rand() > Math.min(0.95, (out.length === 0 && start - at < 86_400_000 ? 0.6 : 0.35) * (1 + deep))) continue;
    const when = start + Math.floor(rand() * WINDOW_MS);
    out.push({ at: when, kind: pick.kind, spot: pick.spot });
    lastAt = when;
  }
  return out;
}

const noteKey = (cam: TrailCam, s: Sighting) => `trailcam:${cam.id}:${s.at}`;

/** Put a trail cam out here (the photo is of the spot). */
export async function placeCam(input: { lat: number; lon: number; photo: string; spots: HuntSpot[]; preview: boolean }): Promise<TrailCam | string> {
  const state = await loadCams();
  if (state.ready <= 0) return "You don't have a trail cam. Build one at a hardware store.";
  const most = maxCamsOut(savedLevel());
  if (state.cams.filter((c) => camLive(c)).length >= most) return `You already have ${most} trail cams out (more as you level up).`;
  const { huntStateOf } = await import("@/lib/hunt-states");
  const id = crypto.randomUUID();
  const at = Date.now();
  const nearest = input.spots
    .map((s) => ({ s, feet: feetBetween(input.lat, input.lon, s[3], s[4]) }))
    .filter((x) => x.feet <= CAM_FEET)
    .sort((a, b) => a.feet - b.feet)[0];
  const cam: TrailCam = {
    id,
    n: state.nextN,
    lat: input.lat,
    lon: input.lon,
    at,
    photo: input.photo,
    near: nearest?.s[2] ?? "",
    sightings: planSightings(input.lat, input.lon, at, input.spots, huntStateOf, input.preview, id),
  };
  await saveCams({ ...state, ready: state.ready - 1, cams: [cam, ...state.cams], nextN: state.nextN + 1 });
  const where = cam.near ? ` by ${cam.near}` : "";
  void scheduleHuntNotes(
    cam.sightings.map((s) => ({
      key: noteKey(cam, s),
      at: s.at,
      title: `Trail cam ${cam.n}${where}`,
      body: "Something walked past. Open the trail cam to see what it caught.",
      open: { open: "trailcam", cam: cam.id },
    })),
  );
  return cam;
}

/** Take a trail cam down (its photos go with it). */
export async function removeCam(id: string) {
  const state = await loadCams();
  const cam = state.cams.find((c) => c.id === id);
  if (!cam) return;
  void cancelHuntNotes(cam.sightings.map((s) => noteKey(cam, s)));
  await saveCams({ ...state, cams: state.cams.filter((c) => c.id !== id) });
}

/** Wrecked: nothing it would have caught after that, and no notifications for it. */
export async function breakCam(id: string, at: number, why: string) {
  const state = await loadCams();
  const cam = state.cams.find((c) => c.id === id);
  if (!cam || cam.broken) return;
  const lost = cam.sightings.filter((s) => s.at > at);
  void cancelHuntNotes(lost.map((s) => noteKey(cam, s)));
  await saveCams({ ...state, cams: state.cams.map((c) => (c.id !== id ? c : { ...c, broken: { at, why }, checked: Date.now(), sightings: c.sightings.filter((s) => s.at <= at) })) });
}

export async function markCamChecked(id: string, upTo: number) {
  const state = await loadCams();
  await saveCams({ ...state, cams: state.cams.map((c) => (c.id !== id ? c : { ...c, checked: upTo })) });
}

/** Seen: the shot (drawn once, then kept). */
export async function markSeen(camId: string, at: number, shot?: string) {
  const state = await loadCams();
  await saveCams({
    ...state,
    cams: state.cams.map((c) => (c.id !== camId ? c : { ...c, sightings: c.sightings.map((s) => (s.at !== at ? s : { ...s, seen: true, shot: shot ?? s.shot })) })),
  });
}

/** Kept: the photo's in your collection now (to sell or list), under this id. */
export async function markKept(camId: string, at: number, id: string) {
  const state = await loadCams();
  await saveCams({
    ...state,
    cams: state.cams.map((c) => (c.id !== camId ? c : { ...c, sightings: c.sightings.map((s) => (s.at !== at ? s : { ...s, kept: id })) })),
  });
}

/** Night at the cam, when the shot was taken? */
export const nightAt = (ms: number, lon: number) => {
  const h = sunHour(ms, lon);
  return h >= 19.5 || h < 6;
};

/** The shot: your photo of the spot with the creature in it, as bad as trail cam footage. */
export async function drawSighting(cam: TrailCam, s: Sighting): Promise<string> {
  const creature: Creature | undefined = creatureById.get(s.kind);
  const base = await loadImage(cam.photo);
  const W = 640;
  const H = Math.round((W * base.naturalHeight) / Math.max(1, base.naturalWidth));
  const rand = seeded(`${cam.id}|${s.at}`);
  const night = nightAt(s.at, cam.lon);

  // The spot, with it walking through.
  const sharp = document.createElement("canvas");
  sharp.width = W;
  sharp.height = H;
  const sc = sharp.getContext("2d")!;
  sc.drawImage(base, 0, 0, W, H);
  if (night) {
    // A night shot: the IR flash lights only what's close.
    sc.fillStyle = "rgba(0,0,0,0.3)";
    sc.fillRect(0, 0, W, H);
  }
  if (creature) {
    const sprite = await creatureSprite(creature);
    const ih = H * (0.22 + rand() * 0.24);
    const iw = (ih * (sprite.width || 1)) / (sprite.height || 1);
    const x = W * (0.15 + rand() * 0.7);
    const feet = H * (0.7 + rand() * 0.2);
    // Mid-stride: a little smear sideways.
    sc.save();
    // At night the IR flash lights it up: a silhouette shows pale, a drawing bright.
    const outline = sprite instanceof HTMLCanvasElement;
    sc.filter = night ? (outline ? "invert(0.78)" : "brightness(1.7) contrast(0.85)") : "brightness(0.8)";
    sc.globalAlpha = 0.35;
    sc.drawImage(sprite, x - iw / 2 - iw * 0.08, feet - ih, iw, ih);
    sc.globalAlpha = 0.9;
    sc.drawImage(sprite, x - iw / 2, feet - ih, iw, ih);
    sc.restore();
    if (night && rand() < 0.7) {
      // Eyeshine.
      sc.fillStyle = "rgba(255,255,255,0.95)";
      const ey = feet - ih * 0.86;
      sc.beginPath();
      sc.arc(x - iw * 0.06, ey, Math.max(2, W * 0.004), 0, Math.PI * 2);
      sc.arc(x + iw * 0.06, ey, Math.max(2, W * 0.004), 0, Math.PI * 2);
      sc.fill();
    }
  }

  // Down to a tiny picture, and back up soft: very blurry.
  const lo = document.createElement("canvas");
  lo.width = 90;
  lo.height = Math.max(1, Math.round((90 * H) / W));
  const lc = lo.getContext("2d")!;
  lc.filter = night ? "grayscale(1) brightness(1.7) contrast(1.3)" : "grayscale(1) contrast(1.15) brightness(0.95)";
  lc.drawImage(sharp, 0, 0, lo.width, lo.height);

  const out = document.createElement("canvas");
  out.width = W;
  out.height = H;
  const ctx = out.getContext("2d")!;
  ctx.imageSmoothingEnabled = true;
  ctx.filter = "blur(3px)";
  ctx.drawImage(lo, 0, 0, W, H);
  ctx.filter = "none";
  if (night) {
    // Night vision green.
    ctx.globalCompositeOperation = "multiply";
    ctx.fillStyle = "#5dff7a";
    ctx.fillRect(0, 0, W, H);
    ctx.globalCompositeOperation = "source-over";
  }
  // Heavy grain, twice over.
  const tiles = grainTiles(120);
  ctx.globalCompositeOperation = "overlay";
  for (let pass = 0; pass < 2; pass++) for (let x = 0; x < W; x += 64) for (let y = 0; y < H; y += 64) ctx.drawImage(tiles[(x + y + pass) % 4]!, x, y);
  ctx.globalCompositeOperation = "source-over";
  const v = ctx.createRadialGradient(W / 2, H / 2, W * 0.3, W / 2, H / 2, W * 0.9);
  v.addColorStop(0, "rgba(0,0,0,0)");
  v.addColorStop(1, "rgba(0,0,0,0.7)");
  ctx.fillStyle = v;
  ctx.fillRect(0, 0, W, H);
  // The cam's own stamp.
  ctx.fillStyle = "rgba(0,0,0,0.55)";
  ctx.fillRect(0, H - W * 0.075, W, W * 0.075);
  ctx.font = `bold ${Math.round(W * 0.034)}px ui-monospace, monospace`;
  ctx.fillStyle = "#f2f2f2";
  ctx.fillText(`CAM ${String(cam.n).padStart(2, "0")}  ${night ? "IR" : "  "}`, W * 0.03, H - W * 0.025);
  const stamp = stampText(new Date(s.at));
  ctx.fillText(stamp, W - ctx.measureText(stamp).width - W * 0.03, H - W * 0.025);
  return out.toDataURL("image/jpeg", 0.8);
}

/** Why another trail cam can't go out right now (too many out already), or null if it can. */
export async function camRoomLeft(): Promise<string | null> {
  const state = await loadCams();
  const most = maxCamsOut(savedLevel());
  return state.cams.filter((c) => camLive(c)).length >= most ? `You already have ${most} trail cams out (more as you level up).` : null;
}

/** Take a ready trail cam rig (built, not out) to sell it; false if there's none. */
export async function takeReadyCam(): Promise<boolean> {
  const state = await loadCams();
  if (state.ready <= 0) return false;
  await saveCams({ ...state, ready: state.ready - 1 });
  return true;
}

/** Put one back (a sale that didn't go through). */
export async function returnReadyCam() {
  const state = await loadCams();
  await saveCams({ ...state, ready: state.ready + 1 });
}
