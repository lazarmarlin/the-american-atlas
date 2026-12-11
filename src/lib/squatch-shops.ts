/**
 * The folks who only sell on Squatchslist (squatch.ts): furniture and decorations, pets with quirks,
 * and secret recipes (some work, some don't) that can't be had anywhere else. Each puts up a couple
 * of listings a day, the same for everyone, and everyone can buy one of each.
 *
 * Listings carry special items: "decor:<id>" (station.ts DECOR, only: "squatch"), "pet:<id>"
 * (SQ_PETS) and "recipe:<id>" (hunt-recipes.ts SECRET_RECIPES).
 */
import { DECOR, PETS, QUIRKS, VARIANTS, setSquatchDecor, type DecorSlot, type Species } from "@/lib/station";
import { SECRET_RECIPES, secretById, setLiveRecipes, type SecretEffect } from "@/lib/hunt-recipes";
import { checkSquatchPack } from "../../squatch/rules.mjs";

export type Seller = { handle: string; name: string; emoji: string; bio: string; sells: "decor" | "pets" | "recipes"; /** From a live pack: its avatar picture (sq-seller-<handle>), once drawn. */ live?: boolean };
export const SELLERS: Seller[] = [
  { handle: "EstateSaleEthel", name: "Estate Sale Ethel", emoji: "🏚️", bio: "Everything must go. Husband says the antlers stay. Husband is wrong.", sells: "decor" },
  { handle: "GrandpasGarage", name: "Grandpa's Garage", emoji: "🧰", bio: "Cleaning out Grandpa's garage. Grandpa does not know.", sells: "decor" },
  { handle: "PawpawsCritterRescue", name: "Pawpaw's Critter Rescue", emoji: "🐾", bio: "Every critter deserves a home. Some of these deserve a very patient home.", sells: "pets" },
  { handle: "ExoticsByDwayne", name: "Exotics by Dwayne", emoji: "🦜", bio: "Rare animals, fair prices, no questions. Please, no questions.", sells: "pets" },
  { handle: "MidnightMarge", name: "Midnight Marge", emoji: "🥧", bio: "Grandma's recipes. She was very popular with the things in the woods.", sells: "recipes" },
  { handle: "ChefNoReally", name: "Chef (No, Really)", emoji: "👨‍🍳", bio: "Classically trained. Mostly. Every recipe guaranteed to be a recipe.", sells: "recipes" },
];
export const sellerByHandle = new Map(SELLERS.map((s) => [s.handle.toLowerCase(), s]));
/** A seller's picture (pictures are lowercase-with-dashes): drawn by Grok for the weekly ones. */
export const sellerGlyph = (handle: string) => `sq-seller-${handle.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "")}`;

// --- Pets with quirks

export type SqPet = { id: string; name: string; species: Species; breed: string | null; variant: string | null; quirk: string; price: number; seller: string; blurb: string; week?: number };
export const SQ_PETS: SqPet[] = [
  { id: "biscuit", name: "Biscuit", species: "cat", breed: null, variant: null, quirk: "dog-at-heart", price: 140, seller: "PawpawsCritterRescue", blurb: "Fetches. Barks at the mail carrier. Purrs while doing it. Has never once been told she's a cat." },
  { id: "admiral", name: "Admiral", species: "parrot", breed: null, variant: "melanistic", quirk: "haggler", price: 260, seller: "ExoticsByDwayne", blurb: "Belonged to an auctioneer. Says 'do I hear forty' at dinner. Rare black feathers. Do not ask where he's from." },
  { id: "pickles", name: "Pickles", species: "possum", breed: null, variant: null, quirk: "pack-rat", price: 110, seller: "PawpawsCritterRescue", blurb: "Plays dead and steals film. Both. At the same time, somehow." },
  { id: "sir-reginald", name: "Sir Reginald", species: "tortoise", breed: null, variant: "albino", quirk: "lucky", price: 300, seller: "ExoticsByDwayne", blurb: "Found a four-leaf clover in 1987. Kept it. Ate it. Has been lucky ever since. Very rare pale shell." },
  { id: "moxie", name: "Moxie", species: "raccoon", breed: null, variant: null, quirk: "kitchen-help", price: 130, seller: "PawpawsCritterRescue", blurb: "Washes everything, including the bait. Somehow it cooks faster. Health inspector has questions." },
  { id: "captain", name: "Captain", species: "goat", breed: null, variant: null, quirk: "knows-the-way", price: 150, seller: "PawpawsCritterRescue", blurb: "Has climbed every water tower in the county. Knows where everything is from up there." },
  { id: "gravy", name: "Gravy", species: "hound", breed: "beagle", variant: null, quirk: "moon-howler", price: 160, seller: "PawpawsCritterRescue", blurb: "Howls at the moon. On recordings, the moon howls back." },
  { id: "duchess", name: "Duchess", species: "ferret", breed: null, variant: "aurora", quirk: "tall-tales", price: 280, seller: "ExoticsByDwayne", blurb: "Claims to be descended from royalty. Shimmers green in the light. Everyone believes her, somehow." },
  { id: "thunder", name: "Thunder", species: "raven", breed: null, variant: "moonlit", quirk: "storm-chaser", price: 240, seller: "ExoticsByDwayne", blurb: "Flies into storms on purpose. Comes back fine. Your gear, too." },
  { id: "lantern", name: "Lantern", species: "owl", breed: null, variant: "ember", quirk: "night-vision", price: 290, seller: "ExoticsByDwayne", blurb: "Eyes glow in the dark. Not a figure of speech. Dwayne found him 'on a job.'" },
];
export const sqPetById = new Map(SQ_PETS.map((p) => [p.id, p]));

// --- Decor (station.ts DECOR, only: "squatch")

const DECOR_SELLER: Record<string, { seller: string; blurb: string; week?: number }> = {
  "grandfather-clock": { seller: "EstateSaleEthel", blurb: "Chimes thirteen at midnight. Keeps perfect time otherwise. We're moving to a condo. The clock is not invited." },
  "fox-in-hat": { seller: "GrandpasGarage", blurb: "Grandpa called him Mr. Whiskers. The hat is original. The fox is mostly original." },
  "velvet-bigfoot": { seller: "EstateSaleEthel", blurb: "Hung over the couch for 30 years. His eyes follow you. My husband swears it winked." },
  "lava-lamp": { seller: "GrandpasGarage", blurb: "Green goop. Goes up, comes down. Grandpa stared at it for most of 1973." },
  "beaded-curtain": { seller: "EstateSaleEthel", blurb: "From the den. Clicks pleasantly. Hides a doorway, or a closet, or nothing." },
  "tub-planter": { seller: "EstateSaleEthel", blurb: "A clawfoot tub, now full of ferns. Too heavy to move twice. Bring friends. (We'll mail it. Somehow.)" },
  "spirit-table": { seller: "GrandpasGarage", blurb: "Coffee table with a spirit board on top. Coasters spell things sometimes. Probably condensation." },
  "open-sign": { seller: "GrandpasGarage", blurb: "From Grandpa's bait shop. It's always open. Even unplugged. Especially unplugged." },
  "lumber-recliner": { seller: "EstateSaleEthel", blurb: "Plaid. Reclines to nearly flat. Smells like pine and a long day. Most comfortable chair in the county." },
  "bowling-trophy": { seller: "GrandpasGarage", blurb: "1982 county league, second place. Not Grandpa's. Nobody knows whose." },
};
export const squatchDecor = () => DECOR.filter((d) => d.only === "squatch");

// --- Recipes (hunt-recipes.ts SECRET_RECIPES)

const RECIPE_SELLER: Record<string, { seller: string; price: number; week?: number }> = {
  "midnight-meatloaf": { seller: "MidnightMarge", price: 55 },
  "hex-pie": { seller: "MidnightMarge", price: 60 },
  "potluck-casserole": { seller: "MidnightMarge", price: 45 },
  "gas-station-gumbo": { seller: "ChefNoReally", price: 25 },
  "cant-miss-jerky": { seller: "ChefNoReally", price: 20 },
  "kale-chips": { seller: "ChefNoReally", price: 35 },
  "bigfoot-chili": { seller: "MidnightMarge", price: 40 },
  "plaster-pancakes": { seller: "ChefNoReally", price: 15 },
  "lamp-oil-glaze": { seller: "MidnightMarge", price: 50 },
  "diner-surprise": { seller: "ChefNoReally", price: 30 },
};

// --- What a special item is

export function specialName(item: string): string | null {
  const [kind, id] = item.split(":");
  if (kind === "decor") return DECOR.find((d) => d.id === id)?.name ?? null;
  if (kind === "pet") {
    const p = sqPetById.get(id ?? "");
    return p ? `${p.name} the ${PETS[p.species].name.toLowerCase()}` : null;
  }
  if (kind === "recipe") {
    const r = secretById.get(id ?? "");
    return r ? `Recipe: ${r.food}` : null;
  }
  return null;
}
export function specialEmoji(item: string): string | null {
  const [kind, id] = item.split(":");
  if (kind === "decor") return DECOR.find((d) => d.id === id)?.emoji ?? null;
  if (kind === "pet") {
    const p = sqPetById.get(id ?? "");
    return p ? PETS[p.species].emoji : null;
  }
  if (kind === "recipe") return "📜";
  return null;
}
/** A line of what it does, for the post (a pet's quirk and look; never whether a recipe works). */
export function specialDetail(item: string): string | null {
  const [kind, id] = item.split(":");
  if (kind === "pet") {
    const p = sqPetById.get(id ?? "");
    if (!p) return null;
    const q = QUIRKS[p.quirk];
    const v = p.variant ? VARIANTS.find((x) => x.id === p.variant) : null;
    return [`${PETS[p.species].name}: ${PETS[p.species].boost}`, q ? `Quirk: ${q.name}. ${q.line}` : "", v ? `✨ Rare ${v.name.toLowerCase()} look.` : ""].filter(Boolean).join(" ");
  }
  if (kind === "decor") {
    const d = DECOR.find((x) => x.id === id);
    return d ? `For your station (${d.slot}), comfort +${d.comfort}. Only on Squatchslist.` : null;
  }
  if (kind === "recipe") {
    const r = secretById.get(id ?? "");
    if (!r) return null;
    const needs = Object.entries(r.needs).map(([k, n]) => `${n! > 1 ? `${n} ` : ""}${k}`).join(" + ");
    return `A bait recipe: ${needs}. Learn it once, cook it in Crafting. Squatchslist makes no promises.`;
  }
  return null;
}
export const isSpecial = (item: string) => specialName(item) != null;

type Listing = { who: string; title: string; body: string; item: string; price: number; week?: number };

/** A small stable number for a string (which way a title's worded, which picture a recipe gets). */
const pickOf = (key: string, n: number) => {
  let h = 2166136261;
  for (const ch of key) h = Math.imul(h ^ ch.charCodeAt(0), 16777619);
  return (h >>> 0) % n;
};

// The ways each shop words a title, so a board of them doesn't read like a stock list.
const DECOR_TITLES = [
  (n: string) => n,
  (n: string) => `Estate sale: ${n}`,
  (n: string) => `${n} (must go)`,
  (n: string) => `${n}, one owner, sort of`,
  (n: string) => `Garage find: ${n}`,
  (n: string) => `${n} — make an offer (don't)`,
];
const PET_TITLES = [
  (name: string, kind: string) => `${name}, ${kind}, needs a home`,
  (name: string, kind: string) => `Rehoming ${name} (${kind})`,
  (name: string, kind: string) => `${name} the ${kind}: free spirit, not free`,
  (name: string, kind: string) => `Meet ${name}, ${kind}, slightly famous`,
  (name: string, kind: string) => `Adopt ${name}! (${kind}, quirky)`,
];
const RECIPE_TITLES = [
  (food: string) => `Secret recipe: ${food}`,
  (food: string) => `${food} (family recipe, do not share)`,
  (food: string) => `Grandma's ${food}, the real one`,
  (food: string) => `Recipe for sale: ${food}`,
  (food: string) => `${food}: it works (results may vary)`,
];
/** A listing's title, worded the `n`th way (a day's listings each get a different one). */
function titleFor(item: string, n: number): string | null {
  const [kind, id = ""] = item.split(":");
  if (kind === "decor") {
    const d = DECOR.find((x) => x.id === id);
    return d ? DECOR_TITLES[n % DECOR_TITLES.length]!(d.name) : null;
  }
  if (kind === "pet") {
    const p = sqPetById.get(id);
    return p ? PET_TITLES[n % PET_TITLES.length]!(p.name, PETS[p.species].name.toLowerCase()) : null;
  }
  if (kind === "recipe") {
    const r = secretById.get(id);
    return r ? RECIPE_TITLES[n % RECIPE_TITLES.length]!(r.food) : null;
  }
  return null;
}

/**
 * A secret recipe's picture: what goes in it (its main ingredient, a pot or a pie tin), not the same
 * jar for every one.
 */
export function recipeGlyph(id: string): string {
  const r = secretById.get(id);
  const main = r ? (Object.entries(r.needs).sort((a, b) => (b[1] ?? 0) - (a[1] ?? 0))[0]?.[0] ?? "") : "";
  const by: Record<string, string[]> = {
    flour: ["flour", "decor-pie-tin", "jar"],
    meat: ["meat", "pot", "jar"],
    fish: ["fish", "pot", "basket"],
    produce: ["produce", "basket", "pot"],
    sugar: ["sugar", "decor-pie-tin", "jar"],
  };
  const options = by[main] ?? ["jar", "pot", "basket"];
  return options[pickOf(id, options.length)]!;
}

/** A shop pet's look in a listing: a coat and an accessory of its own, so two of a kind don't look alike. */
export function petLook(p: SqPet): { coat: string; accessory: string } {
  const coats = ["natural", "natural", "pale", "dark", "red", "gold"];
  const accessories = ["none", "bandana", "collar", "goggles", "tophat", "none"];
  return { coat: p.variant ? "natural" : coats[pickOf(`${p.id}|coat`, coats.length)]!, accessory: accessories[pickOf(`${p.id}|acc`, accessories.length)]! };
}

/** Every shop listing there could be. */
function catalog(): Listing[] {
  const out: Listing[] = [];
  for (const d of squatchDecor()) {
    const s = DECOR_SELLER[d.id];
    if (s) out.push({ who: s.seller, title: d.name, body: s.blurb, item: `decor:${d.id}`, price: d.price, week: s.week });
  }
  for (const p of SQ_PETS) out.push({ who: p.seller, title: `${p.name}, ${PETS[p.species].name.toLowerCase()}, needs a home`, body: p.blurb, item: `pet:${p.id}`, price: p.price, week: p.week });
  for (const r of SECRET_RECIPES) {
    const s = RECIPE_SELLER[r.id];
    if (s) out.push({ who: s.seller, title: `Secret recipe: ${r.food}`, body: r.blurb, item: `recipe:${r.id}`, price: s.price, week: s.week });
  }
  return out;
}

/** Squatchslist's weeks (Mondays, Eastern): a new batch of things each week (squatch-gen.server.ts). */
export const sqWeek = (day: number) => Math.floor((day + 3) / 7);

/** How many of each go up a day (each stays up two days). */
export const SHOP_A_DAY = { decor: 3, pet: 3, recipe: 3 };

/**
 * The shop listings that go up on a day: a few of each kind (decor, pets, recipes), taken in turn
 * from each kind's list, so today's are never yesterday's (still up) and everything comes round.
 * This week's new things go up first, every day of their week. The same for everyone.
 */
export function shopListingsOn(day: number): Listing[] {
  const all = catalog();
  const week = sqWeek(day);
  const pick = (prefix: string, n: number) => {
    const list = all.filter((l) => l.item.startsWith(prefix));
    const fresh = list.filter((l) => l.week === week);
    const old = list.filter((l) => l.week !== week).sort((a, b) => pickOf(a.item, 997) - pickOf(b.item, 997));
    // The next few in turn (wrapping), never more than half the list, so two days running don't share any.
    const take = Math.min(n, Math.floor(old.length / 2) || old.length);
    const rest = Array.from({ length: take }, (_, i) => old[(((day * take + i) % old.length) + old.length) % old.length]!);
    return [...fresh, ...rest]
      .filter((l, i, a) => a.findIndex((x) => x.item === l.item) === i)
      .slice(0, Math.max(n, fresh.length))
      // Each worded its own way today (and a different way the next time it's up).
      .map((l, i) => ({ ...l, title: titleFor(l.item, day + i) ?? l.title }));
  };
  return [...pick("decor:", SHOP_A_DAY.decor), ...pick("pet:", SHOP_A_DAY.pet), ...pick("recipe:", SHOP_A_DAY.recipe)];
}

// --- Live packs (content.ts: kind "squatch"; squatch/rules.mjs): new sellers and their things, made
// each week by squatch-gen.server.ts or by hand, added on top of the built-in ones.

const BASE = { sellers: SELLERS.length, pets: SQ_PETS.length };
const baseDecorSeller = new Set(Object.keys(DECOR_SELLER));
const baseRecipeSeller = new Set(Object.keys(RECIPE_SELLER));

export function setLiveSquatch(bodies: unknown[]) {
  // Back to the built-in ones first.
  for (const s of SELLERS.splice(BASE.sellers)) sellerByHandle.delete(s.handle.toLowerCase());
  for (const p of SQ_PETS.splice(BASE.pets)) sqPetById.delete(p.id);
  for (const k of Object.keys(DECOR_SELLER)) if (!baseDecorSeller.has(k)) delete DECOR_SELLER[k];
  for (const k of Object.keys(RECIPE_SELLER)) if (!baseRecipeSeller.has(k)) delete RECIPE_SELLER[k];
  // And the live furniture and recipes from last time out of the lists, so a second look (the
  // manifest changed again: a picture drawn) finds them new again instead of skipping them as known.
  setSquatchDecor([]);
  setLiveRecipes([]);
  const decor: { id: string; name: string; emoji: string; slot: DecorSlot; comfort: number; price: number }[] = [];
  const recipes: { id: string; food: string; needs: Record<string, number>; effect: SecretEffect; blurb: string; fail: string }[] = [];
  for (const body of bodies) {
    const { pack } = checkSquatchPack(body);
    if (!pack) continue;
    const week = pack.week ?? undefined;
    for (const s of pack.sellers) {
      if (sellerByHandle.has(s.handle.toLowerCase())) continue;
      const seller: Seller = { handle: s.handle, name: s.name, emoji: s.emoji, bio: s.bio, sells: s.sells, live: true };
      SELLERS.push(seller);
      sellerByHandle.set(s.handle.toLowerCase(), seller);
    }
    const known = (h: string) => sellerByHandle.has(h.toLowerCase());
    for (const d of pack.decor) {
      if (!known(d.seller) || DECOR.some((x) => x.id === d.id) || decor.some((x) => x.id === d.id)) continue;
      decor.push({ id: d.id, name: d.name, emoji: d.emoji, slot: d.slot, comfort: d.comfort, price: d.price });
      DECOR_SELLER[d.id] = { seller: sellerByHandle.get(d.seller.toLowerCase())!.handle, blurb: d.blurb, week };
    }
    for (const p of pack.pets) {
      if (!known(p.seller) || sqPetById.has(p.id)) continue;
      const pet: SqPet = { id: p.id, name: p.name, species: p.species, breed: p.breed, variant: p.variant, quirk: p.quirk, price: p.price, seller: sellerByHandle.get(p.seller.toLowerCase())!.handle, blurb: p.blurb, week };
      SQ_PETS.push(pet);
      sqPetById.set(p.id, pet);
    }
    for (const r of pack.recipes) {
      if (!known(r.seller) || secretById.has(r.id) || recipes.some((x) => x.id === r.id)) continue;
      recipes.push({ id: r.id, food: r.food, needs: r.needs, effect: r.effect, blurb: r.blurb, fail: r.fail });
      RECIPE_SELLER[r.id] = { seller: sellerByHandle.get(r.seller.toLowerCase())!.handle, price: r.price, week };
    }
  }
  setSquatchDecor(decor);
  setLiveRecipes(recipes);
}
