/**
 * Things you build (besides trail cams, trail-cams.ts): all on the phone.
 *
 * - Clear lens: built at a hardware store (30 minutes). The next catch photo uses one, for a much
 *   better shot at a clear picture (how much better isn't said).
 * - Cryptid radar: built anywhere (10 minutes, no materials). Switched on, it lasts 12 hours: while
 *   you're driving under 60 mph and a creature is out at a hunt spot near the road, your phone says
 *   to slow down. It runs off the location tracking, and only when that's on.
 */
import { useEffect, useState } from "react";
import { feetBetween, huntTile, spawnsFor, TEST_APP, windowOf } from "@/lib/cryptids";
import { kvStore } from "@/lib/idb-kv";
import { scheduleHuntNotes } from "@/lib/hunt-notify";
import type { Supply } from "@/lib/hunt-supplies";
import { tileQuietly } from "@/lib/hunt-tiles";
import { buildTime, lensCap, radarHours, savedLevel } from "@/lib/hunt-level";
import { wornEffects } from "@/lib/hunt-charms";

export const LENS_BUILD_MS = 30 * 60_000;
export const LENS_CAP = 5;
export const RADAR_BUILD_MS = 10 * 60_000;
export const RADAR_CAP = 3;
export const RADAR_ON_MS = 12 * 3_600_000;
/** It speaks up for a creature this close to you, at most this often. */
const RADAR_FEET = 0.4 * 5280;
const RADAR_QUIET_MS = 15 * 60_000;
const RADAR_MIN_MPH = 8;
export const RADAR_MAX_MPH = 60;

type Kit = { builds: number[]; ready: number };
export type Gadgets = {
  lens: Kit & { storeDays: Record<string, number> };
  radar: Kit & { onUntil: number; lastAlert: number; lastKey: string };
};

const EMPTY: Gadgets = { lens: { builds: [], ready: 0, storeDays: {} }, radar: { builds: [], ready: 0, onUntil: 0, lastAlert: 0, lastKey: "" } };
const store = kvStore("hunt-gadgets");
const listeners = new Set<(g: Gadgets) => void>();
let cache: Gadgets | null = null;

const localDay = (ms: number) => {
  const d = new Date(ms);
  return d.getFullYear() * 400 + d.getMonth() * 32 + d.getDate();
};

function settleKit<K extends Kit>(kit: K, baseMs: number, cap: number, now: number): K {
  // Quicker at higher levels.
  const ms = buildTime(baseMs);
  const done = kit.builds.filter((at) => now - at >= ms);
  if (!done.length) return kit;
  return { ...kit, builds: kit.builds.filter((at) => now - at < ms), ready: Math.min(cap, kit.ready + done.length) };
}

export async function loadGadgets(): Promise<Gadgets> {
  // Throws when the phone can't be read (never "nothing", which would be saved over what's there).
  const raw = cache ?? (await store.read<Gadgets>("state")) ?? EMPTY;
  const base: Gadgets = { lens: { ...EMPTY.lens, ...raw.lens }, radar: { ...EMPTY.radar, ...raw.radar } };
  const now = Date.now();
  const next: Gadgets = { lens: settleKit(base.lens, LENS_BUILD_MS, lensCap(savedLevel()), now), radar: settleKit(base.radar, RADAR_BUILD_MS, RADAR_CAP, now) };
  if (next.lens !== base.lens || next.radar !== base.radar) await saveGadgets(next);
  else cache = next;
  return next;
}

async function saveGadgets(next: Gadgets) {
  cache = next;
  await store.put("state", next).catch(() => {});
  listeners.forEach((fn) => fn(next));
}

export function useGadgets(): Gadgets | null {
  const [state, setState] = useState<Gadgets | null>(cache);
  useEffect(() => {
    let live = true;
    void loadGadgets().then((g) => live && setState(g)).catch(() => undefined);
    listeners.add(setState);
    const timer = window.setInterval(() => void loadGadgets().then((g) => live && setState(g)).catch(() => undefined), 15_000);
    return () => {
      live = false;
      listeners.delete(setState);
      window.clearInterval(timer);
    };
  }, []);
  return state;
}

/** Build a clear lens at this hardware store (one a day per store). */
export async function buildLens(sup: Supply): Promise<string | null> {
  const g = await loadGadgets();
  const cap = lensCap(savedLevel());
  if (g.lens.ready + g.lens.builds.length >= cap) return `You can carry ${cap} lenses (more as you level up).`;
  const today = localDay(Date.now());
  if (g.lens.storeDays[sup[0]] === today) return "You've already made a lens here today. Try another store tomorrow.";
  await saveGadgets({ ...g, lens: { ...g.lens, builds: [...g.lens.builds, Date.now()], storeDays: { ...g.lens.storeDays, [sup[0]]: today } } });
  return null;
}

/** Fit a lens for this shot, if you have one (used up). */
export async function fitLens(): Promise<boolean> {
  const g = await loadGadgets();
  if (g.lens.ready <= 0) return false;
  await saveGadgets({ ...g, lens: { ...g.lens, ready: g.lens.ready - 1 } });
  return true;
}

/** Build a cryptid radar (anywhere). */
export async function buildRadar(): Promise<string | null> {
  const g = await loadGadgets();
  if (g.radar.ready + g.radar.builds.length >= RADAR_CAP) return `You can carry ${RADAR_CAP} radars.`;
  await saveGadgets({ ...g, radar: { ...g.radar, builds: [...g.radar.builds, Date.now()] } });
  return null;
}

/** Switch a radar on for 12 hours (uses one up). */
export async function radarOn(): Promise<string | null> {
  const g = await loadGadgets();
  if (g.radar.onUntil > Date.now()) return null;
  if (g.radar.ready <= 0) return "Build a radar first.";
  // A longer battery at higher levels.
  await saveGadgets({ ...g, radar: { ...g.radar, ready: g.radar.ready - 1, onUntil: Date.now() + radarHours(savedLevel()) * 3_600_000 } });
  return null;
}

// --- The radar, on each location fix.

let prev: { lat: number; lon: number; t: number } | null = null;
let checking = false;

/** A fix from the tracking: speak up if you're driving slowly enough past something. */
export async function radarFix(fix: { lat: number; lon: number; t: number; speed?: number | null }) {
  const g = cache ?? (await loadGadgets());
  const now = Date.now();
  const last = prev;
  prev = { lat: fix.lat, lon: fix.lon, t: fix.t };
  if (!(g.radar.onUntil > now)) return;
  let mph: number | null = fix.speed != null && fix.speed >= 0 ? fix.speed * 2.23694 : null;
  if (mph == null && last && fix.t > last.t) mph = feetBetween(last.lat, last.lon, fix.lat, fix.lon) / 5280 / ((fix.t - last.t) / 3_600_000);
  if (mph == null || mph < RADAR_MIN_MPH || mph >= RADAR_MAX_MPH) return;
  if (now - g.radar.lastAlert < RADAR_QUIET_MS || checking) return;
  checking = true;
  try {
    const tile = await tileQuietly(huntTile(fix.lat, fix.lon));
    if (!tile) return;
    // Night light (a charm): it reaches farther.
    const reach = RADAR_FEET * (1 + wornEffects().nightlight);
    const near = tile.spots.filter((s) => feetBetween(fix.lat, fix.lon, s[3], s[4]) <= reach);
    if (!near.length) return;
    const { huntStateOf } = await import("@/lib/hunt-states");
    const win = windowOf(now);
    const out = spawnsFor(near, win, huntStateOf, undefined, TEST_APP, savedLevel())
      .map((s) => ({ s, feet: feetBetween(fix.lat, fix.lon, s.spot[3], s.spot[4]) }))
      .sort((a, b) => a.feet - b.feet)[0];
    if (!out) return;
    const key = `${out.s.spot[0]}|${win}`;
    const fresh = await loadGadgets();
    if (fresh.radar.lastKey === key) return;
    await saveGadgets({ ...fresh, radar: { ...fresh.radar, lastAlert: now, lastKey: key } });
    const where = out.s.spot[2] ? `near ${out.s.spot[2]}` : "close by";
    await scheduleHuntNotes([
      {
        key: `radar:${key}`,
        at: Date.now() + 6000,
        title: "Slow down, there may be cryptids nearby",
        body: `Your radar picked something up ${where}. Pull over somewhere safe before you look.`,
        open: { open: "radar" },
      },
    ]);
  } finally {
    checking = false;
  }
}

/** Take a ready lens or radar out of your kit (to sell it); false if there's none. */
export async function takeGadget(kind: "lens" | "radar"): Promise<boolean> {
  const g = await loadGadgets();
  if (g[kind].ready <= 0) return false;
  await saveGadgets({ ...g, [kind]: { ...g[kind], ready: g[kind].ready - 1 } });
  return true;
}

/** Put one back (a sale that didn't go through). */
export async function returnGadget(kind: "lens" | "radar") {
  const g = await loadGadgets();
  await saveGadgets({ ...g, [kind]: { ...g[kind], ready: g[kind].ready + 1 } });
}
