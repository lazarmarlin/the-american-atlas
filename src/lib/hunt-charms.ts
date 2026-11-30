/**
 * Specimens (a jar on your Shelf: a hair tuft, a feather, a scale…) and the charms made from them.
 * Used the same way on the phone and on the server.
 *
 * Specimens turn up rarely: with a catch, when a creature bolts from the camera, or by searching a
 * spot where something you're not ready for has been. A charm is made from one; worn, every charm
 * boosts XP, and each has its own power by the kind of creature it came from (stronger from rarer
 * ones).
 */
import { creatureById, type Creature } from "@/lib/cryptids";

type Body = Creature["body"];

/** What part of it ends up in the jar. */
export const PART: Record<Body, string> = {
  biped: "hair tuft",
  beast: "claw",
  winged: "feather",
  serpent: "scale",
  glow: "glowing residue",
  hound: "tooth",
  small: "whisker",
  hopper: "foot",
};
export const PART_GLYPH: Record<Body, string> = {
  biped: "🧶",
  beast: "🦴",
  winged: "🪶",
  serpent: "🐚",
  glow: "✨",
  hound: "🦷",
  small: "〰️",
  hopper: "🐾",
};
export const partName = (c: Creature) => `${c.name} ${PART[c.body] ?? "trace"}`;

export type Power = "patience" | "steady" | "keen" | "deep" | "nightlight" | "nose" | "lucky" | "quick";
export const POWER_FOR: Record<Body, Power> = {
  biped: "patience",
  beast: "steady",
  winged: "keen",
  serpent: "deep",
  glow: "nightlight",
  hound: "nose",
  small: "lucky",
  hopper: "quick",
};
export const POWER_NAMES: Record<Power, string> = {
  patience: "Patience",
  steady: "Steady",
  keen: "Keen eyes",
  deep: "Deep water",
  nightlight: "Night light",
  nose: "Good nose",
  lucky: "Lucky",
  quick: "Quick feet",
};

/** Rarer creatures, stronger charms. */
const STRENGTH: Record<Creature["tier"], number> = { common: 1, regional: 1.5, legendary: 2.5 };
const XP_BOOST = 0.05;

/** What a charm from this creature does, in words. */
export function charmWords(c: Creature): { power: string; does: string; xp: string } {
  const m = STRENGTH[c.tier];
  const power = POWER_FOR[c.body];
  const pct = (x: number) => `${Math.round(x * 100)}%`;
  const does: Record<Power, string> = {
    patience: `${power === "patience" && c.tier === "legendary" ? "Two extra shots" : "One extra shot"} in the camera`,
    steady: `Creatures dash away ${pct(0.25 * m)} less`,
    keen: `Clear photos ${pct(0.15 * m)} likelier`,
    deep: `Trail cams catch ${pct(0.25 * m)} more`,
    nightlight: `Your radar reaches ${pct(0.25 * m)} farther`,
    nose: `Everything builds ${pct(0.1 * m)} quicker`,
    lucky: `Specimens ${pct(0.3 * m)} likelier`,
    quick: `Pickups ${pct(0.15 * m)} quicker`,
  };
  return { power: POWER_NAMES[power], does: does[power], xp: `+${Math.round(XP_BOOST * m * 1000) / 10}% XP` };
}

export type Effects = { xp: number; shots: number; steady: number; keen: number; deep: number; nightlight: number; nose: number; lucky: number; quick: number };
export const NO_EFFECTS: Effects = { xp: 0, shots: 0, steady: 0, keen: 0, deep: 0, nightlight: 0, nose: 0, lucky: 0, quick: 0 };

/** What the charms you're wearing add up to (each kind of power capped). */
export function effectsOf(kinds: string[]): Effects {
  const e = { ...NO_EFFECTS };
  for (const kind of kinds) {
    // Lab charms (test app) work like the real thing on the phone.
    const c = creatureById.get(kind.replace(/^lab:/, ""));
    if (!c) continue;
    const m = STRENGTH[c.tier];
    e.xp += XP_BOOST * m;
    const p = POWER_FOR[c.body];
    if (p === "patience") e.shots += c.tier === "legendary" ? 2 : 1;
    else if (p === "steady") e.steady += 0.25 * m;
    else if (p === "keen") e.keen += 0.15 * m;
    else if (p === "deep") e.deep += 0.25 * m;
    else if (p === "nightlight") e.nightlight += 0.25 * m;
    else if (p === "nose") e.nose += 0.1 * m;
    else if (p === "lucky") e.lucky += 0.3 * m;
    else if (p === "quick") e.quick += 0.15 * m;
  }
  return { xp: Math.min(0.5, e.xp), shots: Math.min(3, e.shots), steady: Math.min(0.8, e.steady), keen: Math.min(1, e.keen), deep: Math.min(1, e.deep), nightlight: Math.min(1, e.nightlight), nose: Math.min(0.3, e.nose), lucky: Math.min(1.5, e.lucky), quick: Math.min(0.5, e.quick) };
}

/** Charms you can wear at once: 1, 2 at level 8, 3 at level 16. */
export const charmSlots = (level: number) => 1 + (level >= 8 ? 1 : 0) + (level >= 16 ? 1 : 0);
/** Making a charm. */
export const CHARM_MS = 20 * 60_000;

/** The chance of a specimen: with a catch (by rarity), when it bolts, or searching where something was. */
export const FIND_ON_CATCH: Record<Creature["tier"], number> = { common: 0.03, regional: 0.05, legendary: 0.12 };
export const FIND_ON_BOLT = 0.06;
export const FIND_ON_SEARCH = 0.15;

// --- Your worn charms, kept on the phone (for the camera, trail cams, radar and builds).

const KEY = "hunt-worn-charms";
export function savedWorn(): string[] {
  try {
    const raw = JSON.parse(localStorage.getItem(KEY) ?? "[]") as unknown;
    return Array.isArray(raw) ? raw.map(String) : [];
  } catch {
    return [];
  }
}
export function noteWorn(kinds: string[]) {
  try {
    localStorage.setItem(KEY, JSON.stringify(kinds));
  } catch {
    // Not kept.
  }
}
export const wornEffects = () => effectsOf(savedWorn());
