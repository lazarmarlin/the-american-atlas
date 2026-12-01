/**
 * Where the Atlas meets the hunt, shared by the phone and the server:
 *
 * - Road trips: every Interstate or US route in your Atlas is a corridor. Driven through two or
 *   more states, it carries their regional creatures along: a regional from one state on the route
 *   can turn up, now and then, at hunt spots in the others (like one passing through; level
 *   PASSING_LEVEL and up). The more of a route you've driven, the farther they travel.
 * - Home turf: every county in a state in your Atlas, and that state is yours: tracks show half
 *   again as far there, and the daily cap on each kind is half again as high.
 * - The bestiary (atlas-bestiary.ts): each state's own creatures, and how many you've caught.
 *
 * Light on purpose (no creature catalog): the Atlas imports it.
 */
import { create } from "zustand";
import { COUNTY_COUNTS } from "@/lib/county-counts";

export const TURF_TRACKS_X = 1.5;
export const turfCap = (cap: number) => Math.ceil(cap * 1.5);

type MarkLike = { id: string; category: string; state: string; sys?: string };

/** For each state, the other states your Atlas routes link it to. */
export function corridorsFrom(marks: MarkLike[]): Record<string, string[]> {
  const byRoute = new Map<string, Set<string>>();
  for (const m of marks) {
    if (m.category !== "route" || (m.sys !== "I" && m.sys !== "US") || !m.state) continue;
    const ref = m.id.split(":")[3];
    if (!ref) continue;
    const key = `${m.sys}:${ref}`;
    if (!byRoute.has(key)) byRoute.set(key, new Set());
    byRoute.get(key)!.add(m.state);
  }
  const out: Record<string, Set<string>> = {};
  for (const states of byRoute.values()) {
    if (states.size < 2) continue;
    for (const s of states) {
      out[s] ??= new Set();
      for (const o of states) if (o !== s) out[s].add(o);
    }
  }
  return Object.fromEntries(Object.entries(out).map(([k, v]) => [k, [...v].sort()]));
}

/** States where every county is in your Atlas. */
export function turfFrom(marks: MarkLike[]): string[] {
  const n = new Map<string, number>();
  for (const m of marks) if (m.category === "county" && m.state) n.set(m.state, (n.get(m.state) ?? 0) + 1);
  return [...n.entries()].filter(([s, c]) => COUNTY_COUNTS[s] && c >= COUNTY_COUNTS[s]!).map(([s]) => s).sort();
}

/** The phone's copy, set by the Atlas when your places load. */
type Perks = { corridors: Record<string, string[]>; turf: string[]; set: (marks: MarkLike[]) => void };
export const useAtlasPerks = create<Perks>((set) => ({
  corridors: {},
  turf: [],
  set: (marks) => set({ corridors: corridorsFrom(marks), turf: turfFrom(marks) }),
}));

