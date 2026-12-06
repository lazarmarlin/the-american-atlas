/**
 * The Exchange's tickers (exchange.ts has the prices and everything else). Kept on their own so a
 * chat can tell a real $TICKER without loading the market.
 */
export type Sector = "gear" | "food" | "film" | "pets" | "brands";
export type Ticker = {
  sym: string;
  name: string;
  sector: Sector;
  /** Its long-run price, $. */
  base: number;
  /** Daily volatility (log). */
  vol: number;
  /** How much it moves with the market. */
  beta: number;
  /** Shares out, millions (for the market cap). */
  shares: number;
  about: string;
};

export const TICKERS: Ticker[] = [
  { sym: "BINO", name: "Farsight Optical", sector: "gear", base: 42, vol: 0.018, beta: 0.9, shares: 120, about: "Binoculars for birders, hunters and people who are definitely just birders." },
  { sym: "NITE", name: "Owl-Eye Night Systems", sector: "gear", base: 88, vol: 0.026, beta: 1.2, shares: 64, about: "Night vision. Sales spike every full moon and nobody at the company will say why." },
  { sym: "THRM", name: "Heatseeker Thermal", sector: "gear", base: 131, vol: 0.031, beta: 1.4, shares: 40, about: "Thermal cameras. Its quarterly reports are mostly photos of warm raccoons." },
  { sym: "TCAM", name: "Stakeout Camera Corp", sector: "gear", base: 57, vol: 0.022, beta: 1.0, shares: 90, about: "Trail cameras that catch deer, raccoons and, allegedly, other things." },
  { sym: "PLST", name: "Cast & Co. Plaster", sector: "gear", base: 23, vol: 0.015, beta: 0.7, shares: 210, about: "Plaster of Paris, by the bag. A steady dividend and a lot of footprint casts." },
  { sym: "NEWS", name: "Yesterday's News Inc.", sector: "gear", base: 6, vol: 0.035, beta: 0.5, shares: 800, about: "Old newspapers. A penny stock with a loyal following among people who line drawers." },
  { sym: "LENS", name: "Clearview Lensworks", sector: "gear", base: 64, vol: 0.024, beta: 1.1, shares: 75, about: "Hand-ground clear lenses, built one at a time at hardware stores across the country." },
  { sym: "RDAR", name: "Pingback Radar", sector: "gear", base: 39, vol: 0.033, beta: 1.3, shares: 110, about: "Cryptid radar. Has never found a cryptid. Has never been sued for it either." },
  { sym: "RIGS", name: "Backwoods Rigging", sector: "gear", base: 71, vol: 0.021, beta: 1.0, shares: 70, about: "Homemade trail cam rigs: bungee cords, a camera and optimism." },
  { sym: "FLOR", name: "Prairie Mills Flour", sector: "food", base: 18, vol: 0.012, beta: 0.4, shares: 400, about: "Flour from the plains. As boring as stocks get, which is the point." },
  { sym: "MEAT", name: "Butcher's Block Holdings", sector: "food", base: 47, vol: 0.017, beta: 0.6, shares: 150, about: "Meat for diners, delis and bait. Rumored to be Bigfoot's favorite supplier." },
  { sym: "FISH", name: "Great Lakes Fish Co.", sector: "food", base: 34, vol: 0.019, beta: 0.6, shares: 180, about: "Fish from five lakes, one of which may contain a monster." },
  { sym: "PROD", name: "Roadside Produce Partners", sector: "food", base: 15, vol: 0.016, beta: 0.5, shares: 300, about: "Fruit stands and farm stands, rolled up into one company with a lot of tables." },
  { sym: "SUGR", name: "Sweet Tooth Refining", sector: "food", base: 21, vol: 0.014, beta: 0.5, shares: 260, about: "Sugar. Every bait recipe in America seems to need it." },
  { sym: "SPEC", name: "Local Specialties Trust", sector: "food", base: 52, vol: 0.02, beta: 0.7, shares: 95, about: "A trust that owns a little of every regional food you can't get anywhere else." },
  { sym: "BAIT", name: "American Bait & Supper", sector: "food", base: 76, vol: 0.023, beta: 0.9, shares: 85, about: "Cooked bait: worth more than what went into it, especially on a foggy weekend." },
  { sym: "FILM", name: "Silver Halide Film Co.", sector: "film", base: 10, vol: 0.05, beta: 0.6, shares: 500, about: "35mm film, still. Its price is the film counter's price, every day." },
  { sym: "DOGS", name: "Good Boy Kennels", sector: "pets", base: 61, vol: 0.016, beta: 0.6, shares: 140, about: "Dogs of every breed. Has never had a down year in public opinion." },
  { sym: "CATS", name: "Nine Lives Cattery", sector: "pets", base: 55, vol: 0.021, beta: 0.7, shares: 150, about: "Cats. The board meets whenever it feels like it." },
  { sym: "BIRD", name: "Feather & Talon", sector: "pets", base: 44, vol: 0.024, beta: 0.8, shares: 100, about: "Ravens and owls for the discerning cryptid hunter." },
  { sym: "CRTR", name: "Critter Rescue Group", sector: "pets", base: 29, vol: 0.027, beta: 0.9, shares: 160, about: "Ferrets, possums, raccoons (reformed), skunks, bats and one very slow tortoise." },
  { sym: "FARM", name: "Hobby Farm Holdings", sector: "pets", base: 37, vol: 0.02, beta: 0.6, shares: 120, about: "Pygmy goats and truffle pigs, mostly for people with a big backyard." },
  { sym: "JACK", name: "Jackalope Ventures", sector: "pets", base: 120, vol: 0.06, beta: 1.8, shares: 20, about: "Jackalopes. A meme stock. Analysts are divided on whether the product exists." },
  // Equipment brands (brands.ts): their stock moves their gear's price at the shops.
  { sym: "SQCH", name: "Squatchmaster", sector: "brands", base: 148, vol: 0.022, beta: 1.1, shares: 45, about: "Premium everything. The logo is a footprint; the price tag is also a footprint, a large one." },
  { sym: "BLUR", name: "Blurrytech", sector: "brands", base: 12, vol: 0.04, beta: 1.3, shares: 600, about: "Budget optics. Its annual report is one photo, and nobody can tell what it's of." },
  { sym: "WOBL", name: "Wobbleton Tripod Co.", sector: "brands", base: 26, vol: 0.028, beta: 0.9, shares: 180, about: "Tripods, since 1974. The stock wobbles too, which the company calls on-brand." },
  { sym: "DAMP", name: "Probably Waterproof Co.", sector: "brands", base: 33, vol: 0.02, beta: 0.7, shares: 140, about: "Rain covers and housings. Rallies every storm, sinks every sunny week." },
  { sym: "HOOT", name: "Night Owl & Associates", sector: "brands", base: 96, vol: 0.027, beta: 1.2, shares: 55, about: "Night vision and spotlights. The board only meets after 10 PM." },
  { sym: "PETE", name: "Plastercast Pete's", sector: "brands", base: 28, vol: 0.018, beta: 0.6, shares: 160, about: "Plaster kits and coolers. Pete is a real guy, and he'd like you to know that." },
  { sym: "GRNY", name: "Grainy Images Inc.", sector: "brands", base: 9, vol: 0.045, beta: 1.4, shares: 700, about: "Cheap trail cams and lenses. A favorite of hoaxers and very trusting people." },
  { sym: "ABOM", name: "Abominable Supply Co.", sector: "brands", base: 54, vol: 0.016, beta: 0.8, shares: 120, about: "Makes a bit of everything, all of it fine. The safest stock in the sector." },
  { sym: "HOAX", name: "Hoaxmart", sector: "brands", base: 41, vol: 0.05, beta: 1.6, shares: 90, about: "Costumes and ghillie suits. The SEC has questions. So does everyone else." },
  { sym: "SPKY", name: "Spooky Signals Ltd.", sector: "brands", base: 62, vol: 0.034, beta: 1.3, shares: 70, about: "Mics and EMF meters. Quarterly calls are mostly static, which investors find reassuring." },
  { sym: "SKAT", name: "Cheapskate Outdoors", sector: "brands", base: 7, vol: 0.03, beta: 1, shares: 900, about: "Discount gear. Its stock is cheap too, but nobody's sure it's a bargain." },
  { sym: "RUMR", name: "The Weekly Rumor", sector: "brands", base: 18, vol: 0.038, beta: 0.8, shares: 220, about: "A newspaper of sightings. Sells best right after nobody can confirm anything." },
];
export const tickerBySym = new Map(TICKERS.map((t) => [t.sym, t]));

/** A "$jack" or "$JACK" in a message: the ticker it is, if it's a real one. */
export function tickerIn(word: string): string | null {
  const m = /^\$([A-Za-z]{3,4})$/.exec(word);
  const sym = m?.[1]?.toUpperCase();
  return sym && tickerBySym.has(sym) ? sym : null;
}
