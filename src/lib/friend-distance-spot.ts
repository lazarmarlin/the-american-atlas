/**
 * Keeps your rough spot for friend distances up to date, from locations the
 * app already has (it never asks for one by itself). Only while you have
 * "Show friends how far away I am" on; the phone remembers that choice so the
 * app doesn't have to ask the server first.
 */
import { lastKnownFix, type Fix } from "@/lib/nearby";

const ON_KEY = "atlas.friend-distance";
const EVERY_MS = 10 * 60_000;
let lastSent = 0;

export function distanceSharingOn() {
  try {
    return localStorage.getItem(ON_KEY) === "1";
  } catch {
    return false;
  }
}

export function rememberDistanceSharing(on: boolean) {
  try {
    if (on) localStorage.setItem(ON_KEY, "1");
    else localStorage.removeItem(ON_KEY);
  } catch {
    /* fine */
  }
  if (!on) lastSent = 0;
}

/** Send your spot, at most every 10 minutes unless `force`. */
export async function keepDistanceSpot(fix: Fix | null = lastKnownFix(), force = false) {
  if (!fix || !distanceSharingOn()) return;
  if (!force && Date.now() - lastSent < EVERY_MS) return;
  lastSent = Date.now();
  try {
    const { reportDistanceSpot } = await import("@/lib/friend-distance");
    await reportDistanceSpot({ data: { lat: fix.lat, lon: fix.lon } });
  } catch {
    lastSent = 0;
  }
}
