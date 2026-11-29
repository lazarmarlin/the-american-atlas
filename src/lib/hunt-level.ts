/**
 * Cryptid Hunt levels: worked out from your catches (the server's specimens), so a level is the
 * same on every phone and nothing new is stored on the server. Lab catches don't count.
 *
 * XP: by how rare the creature is, plus a bonus for the first of each kind. Each level makes
 * clear photos a little likelier and the things you build on the phone a little quicker.
 */
import { creatureById, LEGEND_LEVEL, PASSING_LEVEL, type Specimen } from "@/lib/cryptids";
import { wornEffects } from "@/lib/hunt-charms";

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

/** XP for other things you do (one each: a photo, a sighting, a paper). */
export const XP_FOR = { clear: 15, sighting: 5, tip: 40, clipping: 25 } as const;
export type XpSource = "clear" | "sighting" | "tip";
/** Trail cam sightings that count, a day. */
export const SIGHTING_XP_A_DAY = 10;
/** A streak: each day you catch something, 5 XP a day in a row (up to 50 a day). */
const STREAK_XP = 5;
const STREAK_MAX_DAYS = 10;

export type XpParts = { catches: number; firsts: number; streak: number; clippings: number; extra: number };

/** All your XP: catches (by rarity), the first of each kind, streaks, clippings, and the rest. */
export function xpParts(input: { catches: { kind: string; at: number }[]; clippings: number; extra: number }): XpParts {
  const seen = new Set<string>();
  const parts: XpParts = { catches: 0, firsts: 0, streak: 0, clippings: input.clippings * XP_FOR.clipping, extra: input.extra };
  const days = new Set<number>();
  // Oldest first, so the first of each kind gets the bonus.
  for (const s of [...input.catches].sort((a, b) => a.at - b.at)) {
    const c = creatureById.get(s.kind);
    if (!c) continue;
    parts.catches += XP_FOR_TIER[c.tier];
    if (!seen.has(s.kind)) {
      seen.add(s.kind);
      parts.firsts += FIRST_KIND_XP;
    }
    days.add(Math.floor(s.at / 86_400_000));
  }
  let run = 0;
  let prev = -2;
  for (const d of [...days].sort((a, b) => a - b)) {
    run = d === prev + 1 ? run + 1 : 1;
    prev = d;
    parts.streak += STREAK_XP * Math.min(run, STREAK_MAX_DAYS);
  }
  return parts;
}
export const xpTotal = (p: XpParts) => p.catches + p.firsts + p.streak + p.clippings + p.extra;

/** From catches alone (before the server's answer comes in). */
export function xpOf(specimens: Specimen[]) {
  return xpTotal(xpParts({ catches: specimens.filter((x) => !x.test).map((s) => ({ kind: s.kind, at: s.caughtAt })), clippings: 0, extra: 0 }));
}

// --- Ranks, and what levels open up.

export const RANKS: [number, string][] = [
  [1, "Greenhorn"],
  [5, "Tracker"],
  [10, "Field Researcher"],
  [15, "Cryptozoologist"],
  [20, "Legend Hunter"],
];
export function rankFor(level: number) {
  let out = RANKS[0]![1];
  for (const [at, name] of RANKS) if (level >= at) out = name;
  return out;
}

export { LEGEND_LEVEL, PASSING_LEVEL };
/** The paper can write about you from this level. */
export const BYLINE_LEVEL = 5;

/** Trail cams out at once: 5, then 6 at level 10, 7 at 15, 8 at 20. */
export const maxCamsOut = (level: number) => 5 + (level >= 10 ? 1 : 0) + (level >= 15 ? 1 : 0) + (level >= 20 ? 1 : 0);
/** Lenses you can carry: 5, one more every 5 levels, up to 8. */
export const lensCap = (level: number) => Math.min(8, 5 + Math.floor(level / 5));
/** A radar's battery: 12 hours, an hour more every 2 levels, up to 24. */
export const radarHours = (level: number) => Math.min(24, 12 + Math.floor(level / 2));
/** Each piece of gear you can carry: 9, one more every 4 levels, up to 14. */
export const gearCap = (level: number) => Math.min(14, 9 + Math.floor(level / 4));

/** Camera looks you unlock. */
export const FILTERS = [
  { id: "trail", name: "Trail cam", level: 1 },
  { id: "vhs", name: "VHS", level: 3 },
  { id: "sepia", name: "Old photo", level: 6 },
  { id: "infrared", name: "Infrared", level: 10 },
] as const;
export type FilterId = (typeof FILTERS)[number]["id"];
/** Photo frames you unlock. */
export const FRAMES = [
  { id: "none", name: "No frame", level: 1 },
  { id: "polaroid", name: "Instant photo", level: 4 },
  { id: "guide", name: "Field guide", level: 8 },
  { id: "evidence", name: "Evidence tag", level: 12 },
] as const;
export type FrameId = (typeof FRAMES)[number]["id"];

/** What opens up at a level (for the level screen). */
export function unlocksAt(level: number): string[] {
  const out: string[] = [];
  for (const [at, name] of RANKS) if (at === level) out.push(`The rank of ${name}`);
  if (level === PASSING_LEVEL) out.push("Creatures passing through and straying over from next door");
  if (level === LEGEND_LEVEL) out.push("Legendary creatures");
  if (level === BYLINE_LEVEL) out.push("The local paper writes about your catches");
  for (const f of FILTERS) if (f.level === level && level > 1) out.push(`${f.name} camera look`);
  for (const f of FRAMES) if (f.level === level && level > 1) out.push(`${f.name} frame`);
  if (maxCamsOut(level) > maxCamsOut(level - 1)) out.push(`${maxCamsOut(level)} trail cams out at once`);
  if (lensCap(level) > lensCap(level - 1)) out.push(`Carry ${lensCap(level)} lenses`);
  if (gearCap(level) > gearCap(level - 1)) out.push(`Carry ${gearCap(level)} of each piece of gear`);
  return out;
}

export type LevelInfo = { level: number; xp: number; floor: number; next: number; clearBoost: number; craftCut: number; rank: string; parts?: XpParts };

export function levelInfo(xp: number, parts?: XpParts): LevelInfo {
  const level = levelForXp(xp);
  return { level, xp, floor: xpForLevel(level), next: xpForLevel(level + 1), rank: rankFor(level), parts, ...perksFor(level) };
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
  // Good nose (a charm): quicker still.
  return Math.round(ms * (1 - perksFor(savedLevel()).craftCut) * (1 - wornEffects().nose));
}
/** The clear-photo multiplier at your level. */
export function clearMultiplier() {
  return 1 + perksFor(savedLevel()).clearBoost;
}
