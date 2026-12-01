/**
 * What's around you this window, from the hunt screen (cryptid-hunt.tsx), for Critter's "near you"
 * clues: the spots within CLUE_MILES and what (if anything) is at each. Kept on the phone only.
 */
import type { HuntSpot, Spawn } from "@/lib/cryptids";

export const CLUE_MILES = 2;
export type LocalSpot = { spot: HuntSpot; miles: number; spawn: Spawn | null; caught: boolean };
export type Local = { window: number; spots: LocalSpot[]; at: number; level: number };
let latest: Local | null = null;
export const setLocal = (local: Local) => {
  latest = local;
};
/** This window's local picture, if the hunt has worked one out recently. */
export const localNow = (window: number) => (latest && latest.window === window ? latest : null);
