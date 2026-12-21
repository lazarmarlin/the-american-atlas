/**
 * Your bag, changed on the phone for things done with no signal (field-log.ts): the same rules the
 * server uses (hunt.ts cookBait, pickUp, setBait), so the hunt carries on. When the notes go
 * through, the server's bag replaces this one.
 */
import type { HuntBag } from "@/lib/hunt";
import type { Creature, HuntSpot } from "@/lib/cryptids";
import { RECIPES, COOK_MS, INGREDIENT_CAP, secretByFood, type Recipe } from "@/lib/hunt-recipes";
import { BAIT_ARRIVES_MS, BAIT_CAP, baitCallers, baitPick, isIngredient, pickupDay, specialAt, type Supply } from "@/lib/hunt-supplies";
import { buildTime, gearCap, savedLevel } from "@/lib/hunt-level";
import type { GearKind } from "@/lib/hunt-supplies";
import type { Ingredient } from "@/lib/hunt-recipes";

const copy = (bag: HuntBag): HuntBag => ({
  ...bag,
  gear: { ...bag.gear },
  ingredients: { ...bag.ingredients },
  specials: { ...bag.specials },
  bait: { ...bag.bait },
  picked: [...bag.picked],
});

/** Who's coming to bait set out with no signal (by bait id), kept on the phone. */
const COMING = "hunt-bait-coming";
function comingTo(id: string): string | null {
  try {
    return (JSON.parse(localStorage.getItem(COMING) ?? "{}") as Record<string, string>)[id] ?? null;
  } catch {
    return null;
  }
}
function keepComing(id: string, kind: string) {
  try {
    const all = JSON.parse(localStorage.getItem(COMING) ?? "{}") as Record<string, string>;
    all[id] = kind;
    localStorage.setItem(COMING, JSON.stringify(Object.fromEntries(Object.entries(all).slice(-20))));
  } catch {
    /* not kept */
  }
}

/** Bait that's finished cooking goes into the bag; a new day starts the pickups over; bait set out with no signal gets its visitor once it's due. */
export function settleBag(bag: HuntBag, now = Date.now()): HuntBag {
  let out = bag;
  if (bag.out && !bag.out.kind && now >= bag.out.setAt + BAIT_ARRIVES_MS) {
    const kind = comingTo(bag.out.id);
    if (kind) out = { ...bag, out: { ...bag.out, kind } };
  }
  if (out.cooking && out.cooking.readyAt <= now) {
    const food = out.cooking.food;
    out = copy(out);
    out.bait[food] = Math.min(BAIT_CAP, (out.bait[food] ?? 0) + 1);
    out.cooking = null;
  }
  const day = pickupDay(now);
  if (out.day !== day) out = { ...copy(out), day, picked: [] };
  return out;
}

/** Cook with what's in the bag: the new bag, or why not. */
export function cookHere(bag: HuntBag, food: string, now = Date.now()): HuntBag | string {
  const b = settleBag(bag, now);
  if (b.cooking) return `${b.cooking.food} is still cooking.`;
  if ((b.bait[food] ?? 0) >= BAIT_CAP) return `You've got all the ${food.toLowerCase()} you can carry (${BAIT_CAP}).`;
  const secret = secretByFood.get(food);
  if (secret && !b.recipes.includes(secret.id)) return "You don't know that recipe. It's on Squatchslist, sometimes.";
  const recipe: Recipe | undefined = secret ? { special: null, needs: secret.needs } : RECIPES[food];
  if (!recipe) return "Unknown recipe";
  const next = copy(b);
  for (const [k, n] of Object.entries(recipe.needs) as [Ingredient, number][]) {
    if ((next.ingredients[k] ?? 0) < n) return `You need ${n > 1 ? `${n} ` : ""}${k} for ${food.toLowerCase()}.`;
    next.ingredients[k] = (next.ingredients[k] ?? 0) - n;
  }
  if (recipe.special) {
    if ((next.specials[recipe.special] ?? 0) < 1) return `You need ${recipe.special.toLowerCase()} for ${food.toLowerCase()}.`;
    next.specials[recipe.special] -= 1;
  }
  // About as long as the server will make it (it knows your pets and kit too).
  next.cooking = { food, readyAt: now + buildTime(COOK_MS) };
  return next;
}

/** A pickup finished: what it handed out (bag items) and the new bag, or why not. */
export function pickupHere(bag: HuntBag, sup: Supply, state: string | null, now = Date.now()): { bag: HuntBag; items: string[] } | string {
  const b = settleBag(bag, now);
  if (b.picked.includes(sup[0])) return "You've picked up here today. Come back tomorrow.";
  const next = copy(b);
  const items: string[] = [];
  if (isIngredient(sup[1])) {
    const ing = sup[1] as Ingredient;
    if ((next.ingredients[ing] ?? 0) < INGREDIENT_CAP) {
      next.ingredients[ing] = (next.ingredients[ing] ?? 0) + 1;
      items.push(`ing:${ing}`);
    }
    const local = specialAt(sup[0], state, pickupDay(now));
    if (local && (next.specials[local.special] ?? 0) < INGREDIENT_CAP) {
      next.specials[local.special] = (next.specials[local.special] ?? 0) + 1;
      items.push(`spec:${local.special}`);
    }
  } else {
    const kind = sup[1] as GearKind;
    if ((next.gear[kind] ?? 0) < gearCap(savedLevel())) {
      next.gear[kind] = (next.gear[kind] ?? 0) + 1;
      items.push(`gear:${kind}`);
    }
  }
  if (!items.length) return "Your bag can't hold any more of that. Use some first.";
  next.picked.push(sup[0]);
  return { bag: next, items };
}

/**
 * Bait set out with no signal: named on the phone, so it already knows what will come (the server
 * picks the same way from the same name).
 */
export function baitHere(
  bag: HuntBag,
  food: string,
  spot: HuntSpot,
  tile: string,
  state: string | null,
  id: string,
  legendSpot: (c: Creature) => boolean,
  now = Date.now(),
): { bag: HuntBag; coming: Creature | null } | string {
  const b = settleBag(bag, now);
  if (b.out && now < b.out.setAt + BAIT_ARRIVES_MS + 2 * 3_600_000 && !b.out.kind) return `You've already got bait out${b.out.spotName ? ` at ${b.out.spotName}` : ""}.`;
  if ((b.bait[food] ?? 0) < 1) return `You're out of ${food.toLowerCase()}.`;
  const coming = baitPick(baitCallers(food, spot, state, now + BAIT_ARRIVES_MS, legendSpot), id);
  if (!coming) return `Nothing that eats ${food.toLowerCase()} would come here right now.`;
  const next = copy(b);
  next.bait[food] -= 1;
  keepComing(id, coming.id);
  // Who's coming stays a surprise until it gets there (the hunt shows it then).
  next.out = { id, food, spotId: spot[0], tile, spotName: spot[2], spotKind: spot[1], lat: spot[3], lon: spot[4], setAt: now, kind: null };
  return { bag: next, coming };
}

/** A trail camera out of the bag. */
export function unpackHere(bag: HuntBag): HuntBag | string {
  if ((bag.gear["trail-cam"] ?? 0) < 1) return "There's no trail camera in your bag.";
  const next = copy(bag);
  next.gear["trail-cam"] = (next.gear["trail-cam"] ?? 0) - 1;
  return next;
}
