/**
 * The state bestiary: each state's own creatures (its regionals and the legendary that lives
 * there) and how many of them you've caught. The Atlas map shades states by it.
 */
import { createServerFn } from "@tanstack/react-start";
import { authMiddleware } from "@/lib/auth/middleware";
import { COUNTY_COUNTS } from "@/lib/county-counts";
import { CREATURES, type Tier } from "@/lib/cryptids";

/** A state's own creatures: its regionals (home now or always) and the legendary that lives there. */
export function stateCreatures(state: string) {
  return CREATURES.filter((c) => !c.preview && ((c.tier === "regional" && c.states?.includes(state)) || (c.tier === "legendary" && c.state === state)));
}

export type BestiaryRow = { state: string; have: number; total: number; tiers: Record<Tier, number> };
export function bestiary(caught: Set<string>): BestiaryRow[] {
  return Object.keys(COUNTY_COUNTS)
    .map((state) => {
      const list = stateCreatures(state);
      const tiers = { common: 0, regional: 0, legendary: 0 } as Record<Tier, number>;
      for (const c of list) if (caught.has(c.id)) tiers[c.tier]++;
      return { state, have: list.filter((c) => caught.has(c.id)).length, total: list.length, tiers };
    })
    .filter((r) => r.total > 0);
}

/** Your bestiary, state by state. */
export const myBestiary = createServerFn({ method: "GET" })
  .middleware([authMiddleware])
  .handler(async ({ context }) => {
    const { getSql } = await import("@/lib/db");
    const sql = await getSql();
    const rows = await sql<{ kind: string }>`select distinct kind from cryptid_specimens where user_id = ${context.userId} and not test`;
    return bestiary(new Set(rows.map((r) => r.kind)));
  });
