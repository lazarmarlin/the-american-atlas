/**
 * Spots remember you (claude/long-road-outdoors.md, "Spots with names and memory"): what you've caught
 * at a spot, when you were last there, and a trail cam you left nearby. Visits are kept on the phone.
 */
import { creatureById, feetBetween, type HuntSpot, type Specimen } from "@/lib/cryptids";
import type { TrailCam } from "@/lib/trail-cams";

const KEY = "hunt-spot-visits";
const visits = (): Record<string, number> => {
  try {
    return JSON.parse(localStorage.getItem(KEY) ?? "{}") as Record<string, number>;
  } catch {
    return {};
  }
};
/** You're at a spot: remember when (the visit before this one is what's shown). */
export function visitSpot(id: string, now = Date.now()): number | null {
  const all = visits();
  const before = all[id] ?? null;
  // A visit is a new one after an hour away.
  if (before && now - before < 3600_000) return null;
  all[id] = now;
  try {
    const keep = Object.entries(all).sort((a, b) => b[1] - a[1]).slice(0, 400);
    localStorage.setItem(KEY, JSON.stringify(Object.fromEntries(keep)));
  } catch {
    // Fine.
  }
  return before;
}
export const lastVisit = (id: string) => visits()[id] ?? null;

const ago = (ms: number) => {
  const d = Math.floor(ms / 86_400_000);
  if (d >= 2) return `${d} days ago`;
  if (d === 1) return "yesterday";
  const h = Math.floor(ms / 3600_000);
  return h >= 1 ? `${h} hour${h === 1 ? "" : "s"} ago` : "earlier today";
};
const day = (ms: number) => new Date(ms).toLocaleDateString(undefined, { month: "short", day: "numeric" });

/** What this spot remembers about you, in a line (or null if you've never been). */
export function spotMemory(spot: HuntSpot, mine: Specimen[] | null, cams: TrailCam[] | undefined, prevVisit: number | null, now = Date.now()): string | null {
  const parts: string[] = [];
  const here = (mine ?? []).filter((s) => s.spotId === spot[0]).sort((a, b) => b.caughtAt - a.caughtAt);
  if (here.length) {
    const last = here[0]!;
    const name = creatureById.get(last.kind)?.name ?? "something";
    parts.push(here.length === 1 ? `You caught a ${name} here, ${day(last.caughtAt)}` : `You've caught ${here.length} here, most recently a ${name}, ${day(last.caughtAt)}`);
  }
  if (prevVisit) parts.push(`last here ${ago(now - prevVisit)}`);
  const cam = (cams ?? []).find((c) => feetBetween(c.lat, c.lon, spot[3], spot[4]) <= 300);
  if (cam) parts.push(`your trail cam #${cam.n} is nearby`);
  if (!parts.length) return null;
  const s = parts.join("; ");
  return s[0]!.toUpperCase() + s.slice(1) + ".";
}
