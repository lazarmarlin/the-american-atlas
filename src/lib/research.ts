/**
 * The Bureau research tree (Basecamp → Station): what you learn from hunting, spent on lasting
 * know-how. Research points come from what you've already done, counted on the server:
 *   - each kind you've caught for the first time: 3
 *   - each closed case file: 5
 *   - each specimen jar you've found: 2
 *   - every two clear photos filed: 1
 *   - each night recording that picked something up: 1
 *
 * Three branches of four, in order; the last of each also needs hunter level 8.
 *
 * Balanced against what pets and kit already do, so research never just piles on top:
 *   - A node that does what a pet does (tracks, jars, clear night photos…) doesn't stack with your
 *     pets: you get whichever is stronger, research or your pet (with its breed and pairs).
 *     Research is a floor for when you hunt without the right pet, not a multiplier.
 *   - Some nodes change what they do if you already have the item that covers it: Steady hands
 *     with a tripod gives you an extra shot instead; Night watch with the Night Watch set out
 *     helps your night photos instead of your recordings.
 *   - Haggling doesn't stack with other outfitter discounts (a jackalope, gear shares): the best
 *     one applies.
 *   - The capstones stack with everything, but they're small (10–15%) and gated by level 8.
 */
import type { Species } from "@/lib/station";

export type NodeId =
  | "spoor" | "notes" | "watch" | "mastery"
  | "steady" | "night" | "darkroom" | "master"
  | "haggle" | "cookbook" | "sales" | "connections";

export type Node = {
  id: NodeId;
  branch: "tracking" | "photo" | "field";
  name: string;
  cost: number;
  level?: number;
  /** What it does, in words (and, for a node with an item swap, what it does instead). */
  text: string;
  swap?: string;
};

export const BRANCHES: { id: Node["branch"]; name: string }[] = [
  { id: "tracking", name: "Tracking" },
  { id: "photo", name: "Photography" },
  { id: "field", name: "Field work" },
];

export const NODES: Node[] = [
  { id: "spoor", branch: "tracking", name: "Spoor reading", cost: 5, text: "Pick up tracks from farther away, as a bat would. Your pet's tracking or this, whichever is stronger." },
  { id: "notes", branch: "tracking", name: "Bloodhound's notes", cost: 10, text: "Find specimen jars more often, as a dog would. Your pet's nose or this, whichever is stronger." },
  { id: "watch", branch: "tracking", name: "Night watch", cost: 15, text: "Night recordings pick up more, as an owl would. Your pet or this, whichever is stronger.", swap: "With the Night Watch set out in your room, it helps your clear photos after dark instead." },
  { id: "mastery", branch: "tracking", name: "Field mastery", cost: 25, level: 8, text: "Tracks reach 10% farther, on top of everything else." },
  { id: "steady", branch: "photo", name: "Steady hands", cost: 5, text: "The moment for a clear shot never gets as bad, as with a tortoise. Your pet or this, whichever is stronger.", swap: "If you own a tripod, you get one more shot before a creature bolts instead." },
  { id: "night", branch: "photo", name: "Night shooting", cost: 10, text: "Clearer photos after dark, as with a cat. Your pet or this, whichever is stronger." },
  { id: "darkroom", branch: "photo", name: "Darkroom tricks", cost: 15, text: "Now and then a shot doesn't use film, as with a raccoon. Your pet or this, whichever is stronger." },
  { id: "master", branch: "photo", name: "Master photographer", cost: 25, level: 8, text: "10% better odds of a clear photo, on top of everything else." },
  { id: "haggle", branch: "field", name: "Haggling", cost: 5, text: "8% off at the outfitters. Doesn't stack with other outfitter discounts (a jackalope, gear shares): the best one applies." },
  { id: "cookbook", branch: "field", name: "Camp cookbook", cost: 10, text: "Bait cooks faster, as with a goat. Your pet or this, whichever is stronger." },
  { id: "sales", branch: "field", name: "Salesmanship", cost: 15, text: "Buyers pay you a little more, as with a ferret. Your pet or this, whichever is stronger." },
  { id: "connections", branch: "field", name: "Bureau connections", cost: 25, level: 8, text: "Wanted posters pay 15% more, on top of everything else." },
];
export const nodeById = new Map(NODES.map((n) => [n.id, n]));
export const RESEARCH_LEVEL = 8;
export const HAGGLE_OFF = 0.08;
export const MASTERY_TRACKS_X = 1.1;
export const MASTER_CLEAR_X = 1.1;
export const CONNECTIONS_X = 1.15;
/** How strong a pet-like research node is, as a pet's strength (a fed level-1 pet in a bare room is 1). */
const AS = 0.8;

/** Can this node be learned now: the one before it in its branch, the level, and the points? */
export function canLearn(id: NodeId, have: NodeId[], level: number, points: number): string | null {
  const n = nodeById.get(id);
  if (!n) return "No such research.";
  if (have.includes(id)) return "You know that already.";
  const branch = NODES.filter((x) => x.branch === n.branch);
  const before = branch[branch.indexOf(n) - 1];
  if (before && !have.includes(before.id)) return `Learn ${before.name} first.`;
  if (n.level && level < n.level) return `That's for hunters at level ${n.level} and up.`;
  if (points < n.cost) return `You need ${n.cost} research points (you have ${points}).`;
  return null;
}

/** Research points earned from what you've done. */
export function pointsFrom(d: { kinds: number; cases: number; jars: number; clear: number; heard: number }) {
  return d.kinds * 3 + d.cases * 5 + d.jars * 2 + Math.floor(d.clear / 2) + d.heard;
}

/**
 * The pet-like boosts research gives (station.ts boostOf takes the stronger of these and your
 * pet's), with the item swaps worked in.
 */
export function researchBoosts(have: NodeId[], kit: { tripod: boolean; nightWatch: boolean }): Partial<Record<Species, number>> {
  const out: Partial<Record<Species, number>> = {};
  const on = (id: NodeId) => have.includes(id);
  if (on("spoor")) out.bat = AS;
  if (on("notes")) out.hound = AS;
  if (on("watch")) {
    if (kit.nightWatch) out.cat = Math.max(out.cat ?? 0, AS * 0.6);
    else out.owl = AS;
  }
  if (on("steady")) {
    if (kit.tripod) out.possum = 1;
    else out.tortoise = AS;
  }
  if (on("night")) out.cat = Math.max(out.cat ?? 0, AS);
  if (on("darkroom")) out.raccoon = AS;
  if (on("cookbook")) out.goat = AS;
  if (on("sales")) out.ferret = AS;
  return out;
}
