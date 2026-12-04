/**
 * Cryptid Hunt bait recipes: each bait is cooked from common ingredients (flour, meat, fish,
 * produce, sugar: picked up at places to eat by what they serve) and, for a regional food, one
 * local specialty that only turns up at places to eat in that food's region.
 */
export type Ingredient = "flour" | "meat" | "fish" | "produce" | "sugar";
export const INGREDIENTS: Ingredient[] = ["flour", "meat", "fish", "produce", "sugar"];

export const INGREDIENT_NAMES: Record<Ingredient, string> = {
  flour: "Flour",
  meat: "Meat",
  fish: "Fish",
  produce: "Produce",
  sugar: "Sugar",
};

export const INGREDIENT_GLYPHS: Record<Ingredient, string> = { flour: "🌾", meat: "🥩", fish: "🐟", produce: "🥕", sugar: "🍬" };

/** Where each turns up, in words. */
export const INGREDIENT_WHERE: Record<Ingredient, string> = {
  flour: "At bakeries",
  meat: "At restaurants, delis and butchers",
  fish: "At seafood places, fish markets and piers",
  produce: "At markets, grocers and supermarkets",
  sugar: "At cafes, ice cream and candy shops",
};

export type Recipe = { special: string | null; needs: Partial<Record<Ingredient, number>> };

const r = (special: string | null, ...needs: Ingredient[]): Recipe => {
  const out: Partial<Record<Ingredient, number>> = {};
  for (const n of needs) out[n] = (out[n] ?? 0) + 1;
  return { special, needs: out };
};

/** Every bait food: its local specialty (null for foods from anywhere) and the common ingredients it takes. */
export const RECIPES: Record<string, Recipe> = {
  "Aplets & Cotlets": r("Washington apples", "sugar", "produce"),
  "Apple butter": r("Pennsylvania Dutch apples", "sugar", "produce"),
  "Apple cider": r("Orchard apples", "produce", "sugar"),
  "Apple cider donut": r("Cider mill cider", "flour", "sugar"),
  Artichoke: r("Castroville artichokes", "produce", "produce"),
  Bagel: r("New York water", "flour", "flour"),
  "Bait shrimp": r("Coastal shrimp", "fish", "fish"),
  "Basque chorizo": r("Basque pimentón", "meat", "meat"),
  Beignets: r("New Orleans chicory", "flour", "sugar"),
  "Boiled peanuts": r("Green peanuts", "produce", "produce"),
  Boudin: r("Cajun rice", "meat", "produce"),
  "Bourbon balls": r("Kentucky bourbon", "sugar", "sugar"),
  Bratwurst: r(null, "meat", "flour"),
  "Breakfast taco": r("Fresh tortillas", "meat", "produce"),
  Brisket: r("Post oak wood", "meat", "meat"),
  Buckeyes: r("Ohio peanut butter", "sugar", "sugar"),
  "Buffalo wings": r("Buffalo hot sauce", "meat", "produce"),
  Burgoo: r("Kentucky mutton", "meat", "produce", "produce"),
  Cheerwine: r("Salisbury cherry syrup", "sugar", "produce"),
  "Cheese curds": r("Wisconsin curds", "flour", "meat"),
  "Cheese dip": r("Arkansas Velveeta", "produce", "flour"),
  "Chicken-fried steak": r("Ranch beef", "meat", "flour"),
  Chimichanga: r("Sonoran tortillas", "meat", "produce"),
  Chislic: r("South Dakota lamb", "meat", "meat"),
  "Cincinnati chili": r("Cincinnati spice blend", "meat", "flour"),
  "Clam chowder": r("Littleneck clams", "fish", "produce"),
  Clams: r("Tidal flat clams", "fish", "fish"),
  "Coney dog": r("Detroit coney sauce", "meat", "flour"),
  Cornbread: r("Stone-ground cornmeal", "flour", "sugar"),
  "Crab cake": r("Blue crab", "fish", "flour", "produce"),
  Cranberries: r("Bog cranberries", "produce", "sugar"),
  Crawfish: r("Mudbug crawfish", "fish", "produce"),
  "Fish fry": r("Lake perch", "fish", "flour"),
  "Fish taco": r("Baja corn tortillas", "fish", "produce"),
  Flapjacks: r("Logging camp buttermilk", "flour", "flour", "sugar"),
  Fluffernutter: r("Marshmallow creme", "flour", "sugar"),
  "French fries": r(null, "produce", "produce"),
  "Fried catfish": r("Delta catfish", "fish", "flour"),
  "Fried green tomatoes": r("Green tomatoes", "produce", "flour"),
  "Fried okra": r("Garden okra", "produce", "flour"),
  "Fried shrimp po'boy": r("Gulf shrimp", "fish", "flour"),
  "Frito pie": r("Texas chili", "meat", "produce"),
  "Fry sauce fries": r("Utah fry sauce", "produce", "produce"),
  "Garbage plate": r("Rochester hot sauce", "meat", "produce", "flour"),
  "Gas station hot dog": r(null, "meat", "flour"),
  "Green chile": r("Pueblo chiles", "produce", "produce"),
  "Green chile stew": r("Hatch chiles", "produce", "meat"),
  "Ham biscuit": r("Virginia country ham", "meat", "flour"),
  "Horseshoe sandwich": r("Springfield cheese sauce", "meat", "flour", "produce"),
  "Hot Brown": r("Louisville turkey", "meat", "flour"),
  "Hot chicken": r("Nashville cayenne", "meat", "flour"),
  "Hot cocoa": r(null, "sugar", "sugar"),
  "Huckleberry milkshake": r("Wild huckleberries", "sugar", "sugar"),
  "Huckleberry pie": r("Mountain huckleberries", "flour", "sugar"),
  Hushpuppies: r("Carolina cornmeal", "flour", "fish"),
  "Italian beef": r("Chicago giardiniera", "meat", "flour"),
  "Key lime pie": r("Key limes", "sugar", "flour"),
  "Knoephla soup": r("Dakota dumplings", "flour", "produce"),
  Kolache: r("Czech poppy seed", "flour", "sugar"),
  "Lobster roll": r("Maine lobster", "fish", "flour"),
  "Loose-meat sandwich": r("Iowa beef", "meat", "flour"),
  "Maple creemee": r("Vermont maple", "sugar", "sugar"),
  "Maple syrup": r("Sugar maple sap", "sugar"),
  "Marionberry pie": r("Marionberries", "flour", "sugar"),
  Mofongo: r("Green plantains", "produce", "meat"),
  "Moon Pie": r("Chattanooga marshmallow", "flour", "sugar"),
  "Mutton barbecue": r("Owensboro mutton", "meat", "meat"),
  "Navajo taco": r("Frybread dough", "flour", "meat", "produce"),
  "Neon diner pie": r("Route 66 diner crust", "flour", "sugar"),
  "New Haven pizza": r("Coal-oven dough", "flour", "produce"),
  "Old Bay fries": r("Old Bay seasoning", "produce", "produce"),
  Pancakes: r("Northwoods buttermilk", "flour", "sugar"),
  Pasty: r("Mine country rutabaga", "flour", "meat", "produce"),
  "Peach cobbler": r("Georgia peaches", "flour", "sugar"),
  "Pepperoni roll": r("Mountaineer pepperoni", "flour", "meat"),
  "Perch sandwich": r("Lake Erie perch", "fish", "flour"),
  Persimmons: r("Wild persimmons", "produce", "sugar"),
  Pie: r(null, "flour", "sugar"),
  Pierogi: r("Rust Belt potatoes", "flour", "produce"),
  "Pork roll": r("Trenton pork roll", "meat", "flour"),
  "Pork steak": r("St. Louis barbecue sauce", "meat", "meat"),
  "Pork tenderloin": r("Hoosier pork", "meat", "flour"),
  Pretzel: r(null, "flour", "flour"),
  "Raspberry shake": r("Bear Lake raspberries", "sugar", "sugar"),
  "Reindeer sausage": r("Alaska reindeer", "meat", "flour"),
  Runza: r("Nebraska cabbage", "flour", "meat", "produce"),
  "Sauerkraut balls": r("Akron sauerkraut", "meat", "flour"),
  Scrapple: r("Delaware cornmeal mush", "meat", "flour"),
  "Shoofly pie": r("Blackstrap molasses", "flour", "sugar"),
  Shrimp: r("Gulf shrimp boat catch", "fish", "fish"),
  "Shrimp and grits": r("Lowcountry grits", "fish", "flour"),
  Slushie: r(null, "sugar", "sugar"),
  "Smith Island cake": r("Smith Island layer batter", "flour", "sugar", "sugar"),
  "Smoked salmon": r("Wild sockeye", "fish", "fish"),
  "Sourdough bread": r("Gold Rush starter", "flour", "flour"),
  "Sourwood honey": r("Sourwood blossoms", "sugar"),
  "Steamed cheeseburger": r("Meriden steamed cheddar", "meat", "flour"),
  "Sweet corn": r("Corn Belt sweet corn", "produce", "produce"),
  "Toasted ravioli": r("St. Louis ravioli", "flour", "meat"),
  "Trail mix": r("Sierra nuts", "produce", "sugar"),
  "Tri-tip": r("Santa Maria red oak", "meat", "meat"),
  "Truck stop coffee": r(null, "sugar"),
  "Vending machine snack": r(null, "sugar", "flour"),
  Walleye: r("Northwoods walleye", "fish", "flour"),
  "White BBQ sauce chicken": r("Alabama white sauce", "meat", "produce"),
};

/** How long bait takes to cook. */
export const COOK_MS = 20 * 60_000;
/** The most you can carry of each ingredient and each specialty. */
export const INGREDIENT_CAP = 9;

/**
 * Secret recipes: sold only on Squatchslist (squatch-shops.ts), one copy each. Some work, some don't,
 * and the listing won't tell you which:
 *  - any: calls whatever could turn up at that spot (habitat, hour, season, state), whatever it eats.
 *  - rare: the same, but only regional creatures come.
 *  - sometimes: like "any", half the time. The other half, nothing comes (and the bait's gone).
 *  - dud: nothing comes, ever (and the bait's gone).
 * Cook them like any bait (Crafting), once you've learned one ("recipe:<id>" in your bag).
 */
export type SecretEffect = "any" | "rare" | "sometimes" | "dud";
export type SecretRecipe = { id: string; food: string; needs: Partial<Record<Ingredient, number>>; effect: SecretEffect; blurb: string; fail: string };
export const SECRET_RECIPES: SecretRecipe[] = [
  { id: "midnight-meatloaf", food: "Marge's Midnight Meatloaf", needs: { meat: 1, flour: 1, produce: 1 }, effect: "any", blurb: "Grandma's. Brought every creature in the county to the back porch in '79.", fail: "" },
  { id: "hex-pie", food: "Huckleberry Hex Pie", needs: { flour: 1, sugar: 1, produce: 1 }, effect: "rare", blurb: "Family recipe. Only the unusual ones come for it. Don't ask how we know.", fail: "" },
  { id: "potluck-casserole", food: "Hollow Creek Potluck Casserole", needs: { meat: 1, flour: 1, sugar: 1 }, effect: "any", blurb: "Won the church potluck 11 years running. Something always shows up for seconds.", fail: "" },
  { id: "gas-station-gumbo", food: "Gas Station Gumbo", needs: { fish: 1, meat: 1, produce: 1 }, effect: "sometimes", blurb: "From the Route 9 Gas-N-Go. Works great. Mostly. Depends on the day.", fail: "Something sniffed the gumbo, thought better of it, and left. It happens with gas station gumbo." },
  { id: "cant-miss-jerky", food: "Dale's Can't-Miss Trail Jerky", needs: { meat: 2 }, effect: "sometimes", blurb: "Dale swears by it. Dale swears a lot of things.", fail: "Nothing came for the jerky. Dale says you did it wrong." },
  { id: "kale-chips", food: "Organic Cryptid Kale Chips", needs: { produce: 2 }, effect: "dud", blurb: "Clean eating for the discerning cryptid. Gluten free, guilt free, monster approved!", fail: "You set out the kale chips. Nothing came. Nothing was ever going to come. They're kale chips." },
  { id: "bigfoot-chili", food: "Bigfoot's Own Chili (as told to me)", needs: { meat: 1, produce: 1 }, effect: "dud", blurb: "He told me himself. At a campfire. He was very tall and I was very tired.", fail: "The chili sat there all night. Whoever told them this recipe, it wasn't Bigfoot." },
  { id: "plaster-pancakes", food: "Pete's Plaster Pancakes", needs: { flour: 2 }, effect: "dud", blurb: "Pete's breakfast. He says they 'set up nice.' Highly attractive to cryptids, says Pete.", fail: "The pancakes set up nice. Like plaster. Nothing will eat them. Pete's not answering." },
  { id: "lamp-oil-glaze", food: "Moth-Light Glazed Salmon", needs: { fish: 1, sugar: 1 }, effect: "rare", blurb: "The glaze catches the porch light just right. Some things can't resist it.", fail: "" },
  { id: "diner-surprise", food: "Luann's Blue Plate Surprise", needs: { meat: 1, produce: 1, sugar: 1 }, effect: "sometimes", blurb: "Off the old menu. The surprise is whether it works.", fail: "Surprise: nothing came. Luann says it was always more of a lunch thing." },
];
export const secretById = new Map(SECRET_RECIPES.map((r) => [r.id, r]));
export const secretByFood = new Map(SECRET_RECIPES.map((r) => [r.food, r]));
const BASE_SECRETS = SECRET_RECIPES.length;
/** Secret recipes from live Squatchslist packs (squatch-shops.ts setLiveSquatch), after the built-in ones. */
export function setLiveRecipes(list: SecretRecipe[]) {
  for (const r of SECRET_RECIPES.splice(BASE_SECRETS)) {
    secretById.delete(r.id);
    secretByFood.delete(r.food);
  }
  for (const r of list) {
    if (secretById.has(r.id) || secretByFood.has(r.food)) continue;
    SECRET_RECIPES.push(r);
    secretById.set(r.id, r);
    secretByFood.set(r.food, r);
  }
}
