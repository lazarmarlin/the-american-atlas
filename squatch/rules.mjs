/**
 * The rules for a Squatchslist pack (squatch/README.md): new sellers, furniture, pets and secret
 * recipes, made each week by an AI (src/lib/squatch-gen.server.ts) or written by hand and put in
 * this folder. Plain JavaScript so the build script, the server and the phone can all use it.
 *
 * checkSquatchPack(body) → { pack, problems }: pack is the cleaned-up pack (or null), problems what's
 * wrong in words. A pack with problems in some items keeps the good ones (and says what it dropped).
 *
 * The lists below must match the game's (src/lib/station.ts PETS, QUIRKS, VARIANTS, BREEDS;
 * hunt-recipes.ts INGREDIENTS). squatch-shops.ts checks that they do.
 */

export const SPECIES = ["hound", "cat", "raven", "owl", "ferret", "bat", "tortoise", "possum", "raccoon", "skunk", "goat", "pig", "jackalope", "parrot"];
export const BREEDS = {
  hound: ["bloodhound", "beagle", "coonhound", "shepherd", "retriever", "collie", "husky", "corgi", "dachshund", "chihuahua"],
  cat: ["barn-cat", "black-cat", "orange-tabby", "calico", "tuxedo", "siamese", "maine-coon", "sphynx"],
};
export const QUIRK_IDS = ["dog-at-heart", "haggler", "pack-rat", "lucky", "kitchen-help", "knows-the-way", "moon-howler", "tall-tales", "storm-chaser", "night-vision"];
export const VARIANT_IDS = ["albino", "melanistic", "moonlit", "aurora", "ember"];
export const INGREDIENT_IDS = ["flour", "meat", "fish", "produce", "sugar"];
export const EFFECTS = ["any", "rare", "sometimes", "dud"];
export const SLOTS = ["wall", "floor", "desk"];
export const SELLS = ["decor", "pets", "recipes"];
/** What a piece may cost, by its comfort (so nothing's a bargain or a rip-off). */
export const DECOR_PRICE = { 1: [15, 45], 2: [40, 100], 3: [90, 160] };
export const PET_PRICE = { plain: [90, 180], rare: [200, 320] };
export const RECIPE_PRICE = [10, 70];

const SLUG = /^[a-z0-9]+(-[a-z0-9]+)*$/;
const HANDLE = /^[A-Za-z][A-Za-z0-9_]{2,23}$/;
const text = (v, max) => String(v ?? "").replace(/\s+/g, " ").trim().slice(0, max);
// The same short list as the Squatchslist filter (squatch.ts): an AI shouldn't write these, but if it does…
const BAD = /\b(fuck|shit|bitch|cunt|dick|pussy|cock|nigg|fag|retard|whore|slut|rape|porn|nude|suicide|kill yourself)\w*/i;
const LINKY = /(https?:\/\/|www\.|@[a-z0-9.-]+\.[a-z]{2,}|\b\d{3}[\s.-]?\d{3}[\s.-]?\d{4}\b)/i;
const clean = (s) => !BAD.test(s) && !LINKY.test(s);
const inRange = (n, [lo, hi]) => Number.isFinite(n) && n >= lo && n <= hi;

/** A Squatchslist pack: { week?, sellers: [], decor: [], pets: [], recipes: [] }. */
export function checkSquatchPack(body) {
  const problems = [];
  if (!body || typeof body !== "object" || Array.isArray(body)) return { pack: null, problems: ["should be a JSON object { sellers, decor, pets, recipes }"] };
  const b = /** @type {Record<string, unknown>} */ (body);
  const arr = (k) => (Array.isArray(b[k]) ? b[k] : []);
  const pack = { week: Number.isFinite(Number(b.week)) ? Math.floor(Number(b.week)) : null, sellers: [], decor: [], pets: [], recipes: [] };

  for (const [i, row] of arr("sellers").entries()) {
    const r = row ?? {};
    const at = `seller ${i + 1}`;
    const handle = String(r.handle ?? "");
    const name = text(r.name, 40);
    const bio = text(r.bio, 160);
    if (!HANDLE.test(handle)) problems.push(`${at}: handle should be 3-24 letters, numbers or _, starting with a letter`);
    else if (!name || !bio) problems.push(`${at}: needs a name and a bio`);
    else if (!SELLS.includes(r.sells)) problems.push(`${at}: sells should be one of ${SELLS.join(", ")}`);
    else if (!clean(`${name} ${bio}`)) problems.push(`${at}: keep it family friendly, no links or numbers`);
    else pack.sellers.push({ handle, name, emoji: text(r.emoji, 4) || "🧺", bio, sells: r.sells, ...(r.art ? { art: text(r.art, 300) } : {}) });
  }
  const sellerOk = (h) => typeof h === "string" && h.length > 0;

  for (const [i, row] of arr("decor").entries()) {
    const r = row ?? {};
    const at = `decor ${i + 1}`;
    const id = String(r.id ?? "");
    const name = text(r.name, 50);
    const blurb = text(r.blurb, 240);
    const comfort = Math.floor(Number(r.comfort));
    const price = Math.round(Number(r.price));
    if (!SLUG.test(id) || id.length > 50) problems.push(`${at}: id should be lowercase words joined by dashes`);
    else if (!name || !blurb) problems.push(`${at}: needs a name and a blurb`);
    else if (!SLOTS.includes(r.slot)) problems.push(`${at}: slot should be wall, floor or desk`);
    else if (![1, 2, 3].includes(comfort)) problems.push(`${at}: comfort should be 1, 2 or 3`);
    else if (!inRange(price, DECOR_PRICE[comfort])) problems.push(`${at}: comfort ${comfort} costs $${DECOR_PRICE[comfort][0]}-${DECOR_PRICE[comfort][1]}`);
    else if (!sellerOk(r.seller)) problems.push(`${at}: needs a seller`);
    else if (!clean(`${name} ${blurb}`)) problems.push(`${at}: keep it family friendly, no links or numbers`);
    else pack.decor.push({ id, name, emoji: text(r.emoji, 4) || "🪑", slot: r.slot, comfort, price, seller: String(r.seller), blurb, ...(r.art ? { art: text(r.art, 400) } : {}), ...(r.accent ? { accent: text(r.accent, 30) } : {}) });
  }

  for (const [i, row] of arr("pets").entries()) {
    const r = row ?? {};
    const at = `pet ${i + 1}`;
    const id = String(r.id ?? "");
    const name = text(r.name, 20);
    const blurb = text(r.blurb, 240);
    const variant = r.variant == null || r.variant === "" ? null : String(r.variant);
    const breed = r.breed == null || r.breed === "" ? null : String(r.breed);
    const price = Math.round(Number(r.price));
    if (!SLUG.test(id) || id.length > 40) problems.push(`${at}: id should be lowercase words joined by dashes`);
    else if (!name || !blurb) problems.push(`${at}: needs a name and a blurb`);
    else if (!SPECIES.includes(r.species)) problems.push(`${at}: species should be one of ${SPECIES.join(", ")}`);
    else if (breed && !(BREEDS[r.species] ?? []).includes(breed)) problems.push(`${at}: breed: dogs (hound) ${BREEDS.hound.join(", ")}; cats ${BREEDS.cat.join(", ")}; no breed for the rest`);
    else if (!QUIRK_IDS.includes(r.quirk)) problems.push(`${at}: quirk should be one of ${QUIRK_IDS.join(", ")}`);
    else if (variant && !VARIANT_IDS.includes(variant)) problems.push(`${at}: variant should be one of ${VARIANT_IDS.join(", ")} or null`);
    else if (!inRange(price, variant ? PET_PRICE.rare : PET_PRICE.plain)) problems.push(`${at}: ${variant ? "a rare-look" : "a"} pet costs $${(variant ? PET_PRICE.rare : PET_PRICE.plain).join("-")}`);
    else if (!sellerOk(r.seller)) problems.push(`${at}: needs a seller`);
    else if (!clean(`${name} ${blurb}`)) problems.push(`${at}: keep it family friendly, no links or numbers`);
    else pack.pets.push({ id, name, species: r.species, breed, variant, quirk: r.quirk, price, seller: String(r.seller), blurb });
  }

  for (const [i, row] of arr("recipes").entries()) {
    const r = row ?? {};
    const at = `recipe ${i + 1}`;
    const id = String(r.id ?? "");
    const food = text(r.food, 50);
    const blurb = text(r.blurb, 200);
    const fail = text(r.fail, 200);
    const price = Math.round(Number(r.price));
    const needs = {};
    let total = 0;
    let bad = false;
    for (const [k, n] of Object.entries(r.needs ?? {})) {
      const c = Math.floor(Number(n));
      if (!INGREDIENT_IDS.includes(k) || !(c >= 1 && c <= 2)) bad = true;
      else {
        needs[k] = c;
        total += c;
      }
    }
    if (!SLUG.test(id) || id.length > 40) problems.push(`${at}: id should be lowercase words joined by dashes`);
    else if (!food || !blurb) problems.push(`${at}: needs a food and a blurb`);
    else if (bad || total < 2 || total > 3) problems.push(`${at}: needs 2 or 3 ingredients from ${INGREDIENT_IDS.join(", ")}`);
    else if (!EFFECTS.includes(r.effect)) problems.push(`${at}: effect should be one of ${EFFECTS.join(", ")}`);
    else if ((r.effect === "dud" || r.effect === "sometimes") && !fail) problems.push(`${at}: a ${r.effect} recipe needs a fail line (what happens when nothing comes)`);
    else if (!inRange(price, RECIPE_PRICE)) problems.push(`${at}: a recipe costs $${RECIPE_PRICE.join("-")}`);
    else if (!sellerOk(r.seller)) problems.push(`${at}: needs a seller`);
    else if (!clean(`${food} ${blurb} ${fail}`)) problems.push(`${at}: keep it family friendly, no links or numbers`);
    else pack.recipes.push({ id, food, needs, effect: r.effect, blurb, fail, price, seller: String(r.seller) });
  }

  // Ids and names don't repeat inside a pack.
  const dupe = (list, key, what) => {
    const seen = new Set();
    for (const x of list) {
      const k = String(x[key]).toLowerCase();
      if (seen.has(k)) problems.push(`two ${what} called ${x[key]}`);
      seen.add(k);
    }
  };
  dupe(pack.sellers, "handle", "sellers");
  dupe(pack.decor, "id", "pieces");
  dupe(pack.pets, "id", "pets");
  dupe(pack.recipes, "id", "recipes");
  dupe(pack.recipes, "food", "recipes");
  const count = pack.sellers.length + pack.decor.length + pack.pets.length + pack.recipes.length;
  return { pack: count ? pack : null, problems };
}
