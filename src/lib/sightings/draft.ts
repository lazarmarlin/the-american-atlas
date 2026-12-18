// Draft: open 5 practice packs (nothing is added to your collection), keep the 20 cards you want, and
// play the computer, which drafts its own 5 packs the same way. No collection needed.
import { cardOf, baseOf, type Card } from "@/lib/sightings/cards";
import { rollPack } from "@/lib/sightings/collection";

export const DRAFT_PACKS = 5;
export const DRAFT_DECK = 20;

/** Five packs' worth of cards, as plain cards (a draft keeps the card, not its print). */
export function draftPool(rand: () => number = Math.random, sacred = true): string[] {
  const month = new Date().getMonth() + 1;
  return Array.from({ length: DRAFT_PACKS }, () => rollPack(rand, sacred, { month })).flat().map(baseOf);
}

/** A rough worth for drafting: what it does for its cost. */
function worth(c: Card): number {
  if (c.type !== "cryptid") return c.type === "bait" ? 2 : 3 - c.cost * 0.3;
  return c.power + c.grit * 0.8 + (c.ability ? 1.5 : 0) + (c.perk ? 0.5 : 0) - c.cost * 0.9;
}

/** The best 20 of a pool: mostly cryptids (14), the rest Gear, Weather, Hoaxes and Bait. */
export function bestDraft(pool: string[]): number[] {
  const idx = pool.map((id, i) => ({ i, c: cardOf(id) }));
  const cry = idx.filter((x) => x.c.type === "cryptid").sort((a, b) => worth(b.c) - worth(a.c));
  const kit = idx.filter((x) => x.c.type !== "cryptid").sort((a, b) => worth(b.c) - worth(a.c));
  const take = [...cry.slice(0, 14), ...kit.slice(0, DRAFT_DECK - Math.min(14, cry.length))];
  // Short of 20 either way: fill from what's left.
  for (const x of [...cry, ...kit]) if (take.length < DRAFT_DECK && !take.includes(x)) take.push(x);
  return take.slice(0, DRAFT_DECK).map((x) => x.i);
}
