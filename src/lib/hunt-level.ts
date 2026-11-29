/**
 * Cryptid Hunt levels: worked out from your catches (the server's specimens), so a level is the
 * same on every phone and nothing new is stored on the server. Lab catches don't count.
 *
 * XP: by how rare the creature is, plus a bonus for the first of each kind. Each level makes
 * clear photos a little likelier and the things you build on the phone a little quicker.
 */
import { creatureById, type Specimen } from "@/lib/cryptids";

export const XP_FOR_TIER = { common: 10, regional: 30, legendary: 150 } as const;
export const FIRST_KIND_XP = 50;

/** Per level past 1, and the most it gets to. */
const CLEAR_PER_LEVEL = 0.03;
const CLEAR_MAX = 0.6;
const CRAFT_PER_LEVEL = 0.02;
const CRAFT_MAX = 0.4;

/** Total XP for a level: 0 at 1, 50 at 2, 800 at 5, 4,050 at 10 (it gets steeper). */
export function xpForLevel(level: number) {
  if (level <= 1) return 0;
  return 50 * (level - 1) ** 2;
}

export function levelForXp(xp: number) {
  let level = 1;
  while (xpForLevel(level + 1) <= xp) level++;
  return level;
}

export function xpOf(specimens: Specimen[]) {
  const seen = new Set<string>();
  let xp = 0;
  // Oldest first, so the first of each kind gets the bonus.
  for (const s of [...specimens].filter((x) => !x.test).sort((a, b) => a.caughtAt - b.caughtAt)) {
    const c = creatureById.get(s.kind);
    if (!c) continue;
    xp += XP_FOR_TIER[c.tier];
    if (!seen.has(s.kind)) {
      seen.add(s.kind);
      xp += FIRST_KIND_XP;
    }
  }
  return xp;
}

export type LevelInfo = { level: number; xp: number; floor: number; next: number; clearBoost: number; craftCut: number };

export function levelInfo(xp: number): LevelInfo {
  const level = levelForXp(xp);
  return { level, xp, floor: xpForLevel(level), next: xpForLevel(level + 1), ...perksFor(level) };
}

/** What a level gives: the clear-photo boost (0.15 = 15% likelier) and the cut in build time (0.1 = 10% quicker). */
export function perksFor(level: number) {
  return {
    clearBoost: Math.min(CLEAR_MAX, Math.max(0, level - 1) * CLEAR_PER_LEVEL),
    craftCut: Math.min(CRAFT_MAX, Math.max(0, level - 1) * CRAFT_PER_LEVEL),
  };
}

// --- Kept on the phone, so the camera and the builds know your level without asking.

const KEY = "hunt-level";
export function savedLevel(): number {
  try {
    return Math.max(1, Number(localStorage.getItem(KEY)) || 1);
  } catch {
    return 1;
  }
}
/** Note your level (from your catches). Returns the level before, if it went up. */
export function noteLevel(level: number): number | null {
  const before = savedLevel();
  try {
    localStorage.setItem(KEY, String(level));
  } catch {
    // No storage: level 1 perks.
  }
  return level > before ? before : null;
}

/** How long a build takes at your level. */
export function buildTime(ms: number) {
  return Math.round(ms * (1 - perksFor(savedLevel()).craftCut));
}
/** The clear-photo multiplier at your level. */
export function clearMultiplier() {
  return 1 + perksFor(savedLevel()).clearBoost;
}
