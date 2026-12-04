/**
 * Cryptid Hunt's gear and bait: what's needed, where it's found, and what bait draws.
 *
 * Gear: most creatures can only be caught with a piece of gear (binoculars, night vision…). Gear is
 * picked up at real places that fit it (a visitor center for binoculars, a fire station for a
 * thermal camera…), one piece per place per day, and a catch uses it up. Places you shouldn't walk
 * into (airports, power plants, fire stations, substations) hand theirs out at a public spot nearby.
 *
 * Bait: a regional food you cook (hunt-recipes.ts) from ingredients picked up at places to eat: flour
 * at bakeries, meat at restaurants, fish at seafood places and piers, produce at markets, sugar at
 * cafes; each place also hands out a local specialty that only its region has. Cooking takes 20
 * minutes. Set out at a hunt spot, bait calls a creature that eats it to that spot for you: it
 * arrives a little later and waits a while.
 *
 * Used the same way on the phone and on the server.
 */
import { RECIPES, type Ingredient } from "@/lib/hunt-recipes";
import { secretByFood } from "@/lib/hunt-recipes";
import { CREATURES, creatureById, feetBetween, LEGEND_MILES, monthOk, statesNow, sunHour, whenOk, type Creature, type HuntSpot } from "@/lib/cryptids";

export type GearKind = "binoculars" | "night-vision" | "thermal" | "trail-cam" | "plaster-kit" | "newspaper";
export const GEAR_KINDS: GearKind[] = ["binoculars", "night-vision", "thermal", "trail-cam", "plaster-kit", "newspaper"];

export const GEAR_NAMES: Record<GearKind, string> = {
  binoculars: "Binoculars",
  "night-vision": "Night vision",
  thermal: "Thermal camera",
  "trail-cam": "Trail camera",
  "plaster-kit": "Plaster cast kit",
  newspaper: "Old newspaper",
};

export const GEAR_GLYPHS: Record<GearKind, string> = {
  binoculars: "🔭",
  "night-vision": "🥽",
  thermal: "🌡️",
  "trail-cam": "📷",
  "plaster-kit": "🧱",
  newspaper: "📰",
};

/** Where each kind of gear turns up, in words. */
export const GEAR_WHERE: Record<GearKind, string> = {
  binoculars: "At visitor centers, observation towers and bird blinds",
  "night-vision": "At ranger stations, and near airports",
  thermal: "Near fire stations, power plants and substations",
  "trail-cam": "At outdoor, hunting and farm stores",
  "plaster-kit": "At hardware and craft stores",
  newspaper: "At post offices, newsstands and antique shops",
};

/** The catalog says gear in words ("Binoculars + thermal"): the pieces it takes. */
export function gearFor(creature: Creature | undefined): GearKind[] {
  const text = (creature?.gear ?? "").toLowerCase();
  if (!text) return [];
  const out: GearKind[] = [];
  if (text.includes("binocular")) out.push("binoculars");
  if (text.includes("night vision")) out.push("night-vision");
  if (text.includes("thermal")) out.push("thermal");
  if (text.includes("trail cam")) out.push("trail-cam");
  if (text.includes("plaster")) out.push("plaster-kit");
  if (text.includes("newspaper")) out.push("newspaper");
  return out;
}

/** "Binoculars and a thermal camera" */
export function gearWords(kinds: GearKind[]) {
  const names = kinds.map((k) => GEAR_NAMES[k].toLowerCase());
  return names.length > 1 ? `${names.slice(0, -1).join(", ")} and ${names.at(-1)}` : (names[0] ?? "");
}

// --- Supply spots (from OpenStreetMap, looked up with the hunt spots)

export type SupplyKind = GearKind | Ingredient;
export const isIngredient = (kind: SupplyKind): kind is Ingredient => kind === "flour" || kind === "meat" || kind === "fish" || kind === "produce" || kind === "sugar";
/**
 * [id, kind, name, lat, lon, from, plate]: `from` names the place it's handed out for, when it's moved
 * to a public spot nearby; `plate` is the kind of place it is (its store plate). Either can be null,
 * and older area files have neither.
 */
export type Supply = [string, SupplyKind, string, number, number, (string | null)?, (string | null)?];

/** How close you have to be, and for how long, to pick something up. */
export const PICKUP_FEET = 100;
export const PICKUP_SECONDS = 20;
/** The most you can carry of each piece of gear, and of each bait. */
export const GEAR_CAP = 9;
export const BAIT_CAP = 5;

/** A day for pickups: each place gives you something once a day (UTC days). */
export const pickupDay = (ms: number) => Math.floor(ms / 86_400_000);

// --- Bait

/** Each bait food, and the states it's found in (null: anywhere). From the creatures that eat it. */
export const BAIT_STATES: ReadonlyMap<string, string[] | null> = (() => {
  const map = new Map<string, Set<string> | null>();
  for (const c of CREATURES) {
    if (!c.bait || c.sacred) continue;
    const states = c.states ?? (c.state ? [c.state] : null);
    if (!map.has(c.bait)) map.set(c.bait, new Set());
    const have = map.get(c.bait);
    if (have === null) continue;
    if (!states) map.set(c.bait, null);
    else for (const s of states) have!.add(s);
  }
  return new Map([...map].map(([food, states]) => [food, states ? [...states].sort() : null]));
})();

export const BAIT_FOODS = [...BAIT_STATES.keys()].sort();

/** The foods a place in this state can give (the ones from anywhere, too). */
export function foodsIn(state: string | null): string[] {
  return BAIT_FOODS.filter((food) => {
    const states = BAIT_STATES.get(food);
    return states === null || (state != null && states!.includes(state));
  });
}

/** FNV-1a, as cryptids.ts has it (kept here so this file stays small to import). */
function hash(text: string): number {
  let h = 0x811c9dc5;
  for (let i = 0; i < text.length; i++) {
    h ^= text.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return h >>> 0;
}

/** The local specialty a place to eat hands out today (with its ingredient): one for a food of its state, the same for everyone. */
export function specialAt(supplyId: string, state: string | null, day: number): { food: string; special: string } | null {
  const foods = foodsIn(state).filter((food) => RECIPES[food]?.special);
  if (!foods.length) return null;
  const food = foods[hash(`${supplyId}|${day}|food`) % foods.length]!;
  return { food, special: RECIPES[food]!.special! };
}

/** The bait a specialty goes into. */
export const SPECIAL_FOR: ReadonlyMap<string, string> = new Map(
  Object.entries(RECIPES)
    .filter(([, r]) => r.special)
    .map(([food, r]) => [r.special!, food]),
);

/** A set-out bait: the creature it's calling arrives after a little while and waits a while. */
export const BAIT_ARRIVES_MS = 15 * 60_000;
export const BAIT_STAYS_MS = 2 * 60 * 60_000;

export type BaitOut = {
  id: string;
  food: string;
  spotId: string;
  tile: string;
  spotName: string;
  spotKind: HuntSpot[1];
  lat: number;
  lon: number;
  setAt: number;
  /** Who's coming, once it's arrived (a surprise until then). */
  kind: string | null;
};

/**
 * The creatures a food could call to this spot, at the time it would arrive: ones that eat it and
 * would naturally turn up here (its habitat, its states, its time of day and season). A legendary
 * only comes to its own spot.
 */
export function baitCallers(food: string, spot: HuntSpot, state: string | null, arriveAt: number, legendSpot: (c: Creature) => boolean): Creature[] {
  const hour = sunHour(arriveAt, spot[4]);
  // A secret recipe from Squatchslist (hunt-recipes.ts): whatever's around, only the rare ones, or nothing.
  const secret = secretByFood.get(food);
  if (secret?.effect === "dud") return [];
  return CREATURES.filter((c) => {
    // Not one that isn't released yet (bait never calls a preview creature).
    if (c.sacred || c.preview) return false;
    if (secret ? c.tier === "legendary" || (secret.effect === "rare" && c.tier !== "regional") : c.bait !== food) return false;
    if (!whenOk(c.when, hour) || !monthOk(c.months, arriveAt)) return false;
    if (c.tier === "legendary") return legendSpot(c);
    if (!c.habitats.includes(spot[1])) return false;
    const where = statesNow(c, arriveAt);
    return !where || Boolean(state && where.includes(state));
  });
}

/** Is this the hunt spot a legendary keeps to (the nearest to its real spot, within its range)? */
export function isLegendSpot(c: Creature, spot: HuntSpot, spots: HuntSpot[]) {
  if (!c.point) return false;
  const [plat, plon] = c.point;
  const mine = feetBetween(plat, plon, spot[3], spot[4]);
  if (mine > LEGEND_MILES * 5280) return false;
  return !spots.some((p) => p[0] !== spot[0] && feetBetween(plat, plon, p[3], p[4]) < mine);
}

/** Which caller comes: the same pick on the phone and the server, from the bait's id. */
export function baitPick(callers: Creature[], baitId: string): Creature | null {
  if (!callers.length) return null;
  return callers[hash(`${baitId}|caller`) % callers.length]!;
}

export const creatureOf = (kind: string | null) => (kind ? creatureById.get(kind) : undefined);
