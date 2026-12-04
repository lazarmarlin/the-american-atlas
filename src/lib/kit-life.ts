/**
 * Kit gets old two ways (shared by the phone and the server):
 *  - Wear: every catch you file puts a use on each piece of kit you own. Past its life (90 uses,
 *    fewer for a flimsy brand, more for a tough one) it works at three quarters of its best.
 *  - Model years: a new model comes out each season (every 91 days). Last season's works a bit
 *    worse than this season's, and so on back, to at most 30% worse.
 * So kit is worth replacing, and the old piece goes in your spares, to sell on Squatchslist (used
 * kit) or back to the shop. Buying this season's model of a brand you already own is allowed once
 * yours is an older model.
 */
import { brandById, type BrandId } from "@/lib/brands";
import { marketDay } from "@/lib/photo-market";

export const SEASON_DAYS = 91;
export const LIFE_USES = 90;
/** Worn all the way out: this much of its best. */
export const WORN_X = 0.75;
/** Each season older: this much less, down to AGE_FLOOR. */
export const AGE_STEP = 0.07;
export const AGE_FLOOR = 0.7;

export type KitLife = { model: number; uses: number; brand: string | null };

export const seasonOf = (day = marketDay()) => Math.floor(day / SEASON_DAYS);
/** A model's name: "Winter 2027", from the season it came out. */
export function modelName(model: number) {
  const start = new Date(model * SEASON_DAYS * 86_400_000 + 12 * 3_600_000);
  const m = start.getUTCMonth();
  const season = m < 2 || m === 11 ? "Winter" : m < 5 ? "Spring" : m < 8 ? "Summer" : "Fall";
  return `${season} ${m === 11 ? start.getUTCFullYear() + 1 : start.getUTCFullYear()}`;
}
/** How many uses a piece lasts (its brand's wear: tough brands longer). */
export const lifeOf = (brand: string | null) => Math.round(LIFE_USES / (brand ? (brandById.get(brand as BrandId)?.wear ?? 1) : 1));
/** 1 new, 0 worn out. */
export const conditionOf = (l: KitLife) => Math.max(0, 1 - l.uses / lifeOf(l.brand));
export const wearX = (l: KitLife) => WORN_X + (1 - WORN_X) * conditionOf(l);
export const ageX = (l: KitLife, season = seasonOf()) => Math.max(AGE_FLOOR, 1 - AGE_STEP * Math.max(0, season - l.model));
/** Everything together: how much of its best it works at now. */
export const kitLifeX = (l: KitLife | undefined, season = seasonOf()) => (l ? wearX(l) * ageX(l, season) : 1);
/** "Fall 2026 model · 62% left" (and "last season's" when it's out of date). */
export function kitLifeText(l: KitLife, season = seasonOf()) {
  const left = Math.round(conditionOf(l) * 100);
  const behind = season - l.model;
  return `${modelName(l.model)} model${behind === 1 ? " (last season's)" : behind > 1 ? ` (${behind} seasons old)` : ""} · ${left ? `${left}% left` : "worn out"}`;
}
