/**
 * City squares modifier cards. Now and then a new square deals you a card,
 * and until you've done what it says you can't collect any more squares
 * (anything you pass through meanwhile doesn't count). Each card is checked
 * by the app itself:
 *
 *   cats:  go to a place of one of these kinds inside the game's area. When
 *          a game starts, the places of each kind inside it are listed (the
 *          deck); only cards with somewhere to go are dealt, the card shows
 *          the nearest. It's done when you stop there, open the card and tap
 *          "I'm here": the phone checks you're within 300 feet of one (a place
 *          you've been before counts; in one game each place does one card)
 *   photo: add a photo
 *   county: get a county (a new one)
 *   wait:  sit it out this many minutes
 *   wild:  nothing to do
 *   osm:   go to an everyday place of this kind (a library, a water tower…),
 *          from OpenStreetMap: the server looks up what's inside the area once
 *          when the game starts (the game's "spots"); checked like cats
 *   grid:  something the grid itself can check, so there's always a deck even
 *          in a town with almost nothing in the atlas: a corner square, the
 *          middle, the edge, the far side, back to the start, five new squares
 *          in a straight run, a hole in your squares, a new square after dark,
 *          or (in a race) a square a friend has; an edge of the map (north,
 *          south, east or west), a square marked with an X near you, a round
 *          trip (three new squares, then back where you got the card), or five
 *          new squares inside ten minutes. The phone spots it as you go and the
 *          server checks it (you have to be standing in the square).
 *   gift:  a lucky break: this many empty squares next to yours are yours.
 *
 * The colors are a deck's four (and black for wild ones).
 */
export type CardColor = "red" | "yellow" | "green" | "blue" | "wild";

/** What a grid card asks for (see above). */
export type GridRule = "corner" | "middle" | "edge" | "far" | "start" | "run" | "hole" | "dark" | "ink" | "side" | "target" | "loop" | "rush";

export type SquareCard = {
  id: string;
  name: string;
  /** What to do, as the card says it. */
  task: string;
  color: CardColor;
  cats?: string[];
  photo?: boolean;
  county?: boolean;
  wait?: number;
  wild?: boolean;
  osm?: string;
  grid?: GridRule;
  /** A lucky break: this many empty squares next to yours are yours (done as soon as it's dealt). */
  gift?: number;
  /** Dropped from the deck in a Hard game once half the area is done. */
  easy?: boolean;
};

export const SQUARE_CARDS: SquareCard[] = [
  { id: "historic", name: "Historical marker", task: "Visit a historic site or marker.", color: "red", cats: ["historic", "register", "landmark", "president", "capitol"] },
  { id: "hungry", name: "Hungry", task: "Eat somewhere local.", color: "yellow", cats: ["food", "diner", "market"] },
  { id: "grass", name: "Touch grass", task: "Visit a park or a garden.", color: "green", cats: ["park", "garden", "forest", "refuge"] },
  { id: "museum", name: "Museum day", task: "Visit a museum.", color: "blue", cats: ["museum", "observatory", "space"] },
  { id: "cheers", name: "Cheers", task: "Stop at a brewery, winery or distillery.", color: "yellow", cats: ["brewery", "winery", "distillery"] },
  { id: "splash", name: "Make a splash", task: "Get to a lake, beach, waterfall or hot spring.", color: "blue", cats: ["lake", "beach", "waterfall", "hotspring", "seashore"] },
  { id: "bridge", name: "Bridge it", task: "Cross a famous bridge, tunnel, dam or ferry.", color: "blue", cats: ["bridge", "tunnel", "span", "dam", "ferry"] },
  { id: "weird", name: "Roadside weird", task: "Find a roadside attraction.", color: "red", cats: ["roadside", "drivein", "amusement"] },
  { id: "spooky", name: "Spooky", task: "Visit a cemetery or a ghost town.", color: "green", cats: ["cemetery", "ghost"] },
  { id: "chain", name: "Drive-thru", task: "Stop at a chain restaurant.", color: "red", cats: ["chain"], easy: true },
  { id: "rails", name: "All aboard", task: "Visit a railroad site.", color: "yellow", cats: ["railroad"] },
  { id: "battle", name: "History buff", task: "Visit a fort or a battlefield.", color: "red", cats: ["fort", "battlefield"] },
  { id: "gameday", name: "Game day", task: "Go to a stadium or an arena.", color: "red", cats: ["stadium"] },
  { id: "zoo", name: "Wild side", task: "Visit a zoo or an aquarium.", color: "green", cats: ["zoo"] },
  { id: "campus", name: "Campus tour", task: "Set foot on a college campus.", color: "blue", cats: ["college"] },
  { id: "light", name: "Keeper of the light", task: "Find a lighthouse.", color: "yellow", cats: ["lighthouse"] },
  { id: "cave", name: "Underground", task: "Visit a cave.", color: "green", cats: ["cave"] },
  { id: "mall", name: "Mall rat", task: "Go to a mall.", color: "yellow", cats: ["mall"], easy: true },
  { id: "planes", name: "Plane spotting", task: "Get to an airport or an air and space museum.", color: "blue", cats: ["airport", "aviation"] },
  { id: "summit", name: "Summit", task: "Get to a peak, a high point or a mountain pass.", color: "red", cats: ["peak", "highpoint", "pass"] },
  { id: "line", name: "Straddle the line", task: "Stand on a state line.", color: "yellow", cats: ["stateline"] },
  { id: "ships", name: "All hands on deck", task: "Visit a museum ship.", color: "blue", cats: ["ship"] },
  { id: "photo", name: "Photo op", task: "Take a photo in the app.", color: "yellow", photo: true },
  { id: "five", name: "Take five", task: "Take a 10-minute break.", color: "blue", wait: 10, easy: true },
  { id: "skip", name: "Skip", task: "Sit out for 20 minutes.", color: "red", wait: 20 },
  { id: "wild", name: "Wild", task: "Lucky you. Nothing to do.", color: "wild", wild: true, easy: true },
  { id: "wild2", name: "Wild", task: "Free pass. Keep going.", color: "wild", wild: true, easy: true },
  // Everyday places (OpenStreetMap, looked up when the game starts).
  { id: "library", name: "Library", task: "Go to the public library.", color: "blue", osm: "library" },
  { id: "church", name: "Sunday best", task: "Stop at a church.", color: "yellow", osm: "church" },
  { id: "school", name: "Drop off", task: "Go by a school.", color: "red", osm: "school" },
  { id: "hall", name: "City hall", task: "Go to the town hall or the courthouse.", color: "blue", osm: "hall" },
  { id: "post", name: "Postage", task: "Stop at the post office.", color: "red", osm: "post" },
  { id: "grocery", name: "Groceries", task: "Go to a supermarket.", color: "green", osm: "grocery" },
  { id: "fuel", name: "Fill up", task: "Stop at a gas station.", color: "yellow", osm: "fuel" },
  { id: "ball", name: "Play ball", task: "Get to a ball field or a playground.", color: "green", osm: "ball" },
  { id: "tower", name: "The tower", task: "Find a water tower.", color: "blue", osm: "tower" },
  { id: "graves", name: "Local graves", task: "Visit a cemetery.", color: "green", osm: "graves" },
  { id: "creek", name: "Over the creek", task: "Stand on a bridge.", color: "blue", osm: "bridge" },
  { id: "tracks", name: "The tracks", task: "Get to a railroad crossing.", color: "yellow", osm: "crossing" },
  { id: "coffee", name: "Coffee run", task: "Stop at a coffee shop.", color: "yellow", osm: "cafe", easy: true },
  { id: "sweet", name: "Sweet tooth", task: "Get ice cream.", color: "red", osm: "icecream" },
  { id: "books", name: "Bookworm", task: "Browse a bookstore.", color: "blue", osm: "books" },
  { id: "art", name: "Street art", task: "Find a mural, a statue or other public art.", color: "red", osm: "art" },
  { id: "wish", name: "Make a wish", task: "Find a fountain.", color: "blue", osm: "fountain" },
  { id: "dogs", name: "Good boy", task: "Stop by a dog park.", color: "green", osm: "dogpark" },
  { id: "view", name: "The view", task: "Get to a scenic overlook.", color: "green", osm: "view" },
  { id: "picnic", name: "Picnic", task: "Find a picnic spot.", color: "green", osm: "picnic" },
  { id: "putt", name: "Hole in one", task: "Go to a mini golf course.", color: "green", osm: "minigolf" },
  { id: "bowl", name: "Strike", task: "Go to a bowling alley.", color: "red", osm: "bowling" },
  { id: "arcade", name: "Insert coin", task: "Find an arcade.", color: "yellow", osm: "arcade" },
  { id: "thrift", name: "Thrift it", task: "Stop at a thrift or secondhand store.", color: "yellow", osm: "thrift" },
  { id: "wash", name: "Squeaky clean", task: "Go through a car wash (or stop at one).", color: "blue", osm: "carwash" },
  { id: "pizza", name: "Pizza party", task: "Stop at a pizza place.", color: "red", osm: "pizza" },
  { id: "donut", name: "Donut stop", task: "Get a donut.", color: "yellow", osm: "donut" },
  { id: "bread", name: "Fresh bread", task: "Stop at a bakery.", color: "yellow", osm: "bakery" },
  // The grid checks these itself.
  { id: "corner", name: "Four corners", task: "Get to the corner square shown.", color: "red", grid: "corner" },
  { id: "middle", name: "Middle of town", task: "Get to the center square.", color: "yellow", grid: "middle" },
  { id: "edge", name: "The edge", task: "Get to any square on the outline.", color: "green", grid: "edge" },
  { id: "far", name: "Far side", task: "Get to the empty square farthest from you.", color: "blue", grid: "far" },
  { id: "start", name: "Back where you started", task: "Go back to your first square.", color: "yellow", grid: "start" },
  { id: "run", name: "A straight run", task: "Five new squares in a row, touching, in a straight line.", color: "red", grid: "run" },
  { id: "hole", name: "Fill a hole", task: "Get to an empty square with yours on at least three sides.", color: "green", grid: "hole" },
  { id: "dark", name: "After dark", task: "A new square, after sunset.", color: "blue", grid: "dark" },
  { id: "ink", name: "Their ink", task: "Stand in a square a friend already has.", color: "red", grid: "ink" },
  { id: "side", name: "Head for the edge", task: "Get to the side of the map that's lit up.", color: "blue", grid: "side" },
  { id: "x", name: "X marks the spot", task: "Get to the square marked on the map.", color: "yellow", grid: "target" },
  { id: "loop", name: "Round trip", task: "Three new squares, then back to the square where you got this card.", color: "green", grid: "loop" },
  { id: "rush", name: "Beat the clock", task: "Five new squares inside ten minutes.", color: "red", grid: "rush" },
  { id: "gift", name: "Lucky break", task: "Three empty squares next to yours are yours. Keep going.", color: "wild", wild: true, gift: 3 },
];

/**
 * About one new square in this many deals a card, by square size: bigger squares take longer to
 * cross, so they deal more often (about one card per mile or so of new ground, whatever the size).
 */
const CARD_EVERY_BY_ZOOM: Record<number, number> = { 18: 8, 17: 5, 16: 3, 15: 2, 14: 1.5 };
/** rate: the game's card density (CARD_RATES): 2 deals twice as often, 0.5 half as often. */
export function cardEvery(zoom: number, rate = 1) {
  return Math.max(1, (CARD_EVERY_BY_ZOOM[zoom] ?? 5) / (rate > 0 ? rate : 1));
}
/** The card density slider's stops, rarest first. */
export const CARD_RATES = [
  { rate: 0.4, name: "Rare" },
  { rate: 0.7, name: "Fewer" },
  { rate: 1, name: "Normal" },
  { rate: 1.5, name: "More" },
  { rate: 2.5, name: "Lots" },
] as const;
/** The nearest stop to a stored rate (anything odd: Normal). */
export function cardRateOf(v: unknown): number {
  const n = Number(v);
  if (!Number.isFinite(n) || n <= 0) return 1;
  return CARD_RATES.reduce((best, s) => (Math.abs(s.rate - n) < Math.abs(best - n) ? s.rate : best), 1 as number);
}
/** No card for this many times the usual number of new squares: the next new square deals one. */
export const CARD_SURE_AFTER = 2.5;
/** Cards each player can swap for another in a game (one that can't be done nearby). */
export const CARD_SWAPS = 3;

export function cardById(id: string) {
  return SQUARE_CARDS.find((card) => card.id === id) ?? null;
}

/** How close you have to be to a card's place when you tap "I'm here" (a parking lot or a park's edge counts). */
export const CARD_REACH_FEET = 300;
export const CARD_REACH_MILES = CARD_REACH_FEET / 5280;
/** Places listed per card in a game's deck (spread out if there are more). */
export const DECK_MAX = 300;

/** A game's deck: for each "go to" card (catalog or everyday places), its places inside the area, [id, name, lat, lon]. */
export type Deck = Record<string, [string, string, number, number][]>;

/** What decides which grid cards can be dealt right now. */
export type DealContext = {
  hard?: boolean;
  /** 0 to 1: how much of the area is done. */
  progress?: number;
  race?: boolean;
  /** Squares a friend has (race), empty squares with yours on three sides, your first square. */
  inkSquares?: number;
  holes?: number;
  hasStart?: boolean;
  /** Within a couple of hours of sunset, or after it (and before sunrise). */
  nearDark?: boolean;
  /** A swap in a Hard game: never a Wild. */
  swap?: boolean;
  /** No grid cards: a game only an older app has opened (it couldn't do them). */
  noGrid?: boolean;
  /** Empty squares touching yours (for a lucky break). */
  openNear?: number;
};

/** The cards that can be dealt: "go to" ones only where the deck has somewhere to go, grid ones when they make sense. */
export function dealable(deck: Deck | null, ctx: DealContext = {}): SquareCard[] {
  return SQUARE_CARDS.filter((card) => {
    if (card.county) return false;
    if (card.cats && deck && (deck[card.id]?.length ?? 0) === 0) return false;
    // Everyday places only once the game's spots are in (an older game has none).
    if (card.osm && (deck?.[card.id]?.length ?? 0) === 0) return false;
    if (ctx.hard && card.easy && (ctx.progress ?? 0) >= 0.5) return false;
    if (ctx.hard && ctx.swap && card.wild) return false;
    if (card.grid && ctx.noGrid) return false;
    if (card.grid === "ink" && !(ctx.race && (ctx.inkSquares ?? 0) > 0)) return false;
    if (card.grid === "hole" && !(ctx.holes ?? 0)) return false;
    if (card.grid === "start" && !ctx.hasStart) return false;
    if (card.grid === "dark" && !ctx.nearDark) return false;
    // A lucky break only when there are empty squares next to yours.
    if (card.gift && !(ctx.openNear ?? 0)) return false;
    return true;
  });
}

export function drawCard(not?: string | null, deck: Deck | null = null, ctx: DealContext = {}): SquareCard {
  const deck2 = dealable(deck, ctx);
  const pool = deck2.length > 1 ? deck2.filter((card) => card.id !== not) : deck2;
  return pool[Math.floor(Math.random() * pool.length)] ?? SQUARE_CARDS[0];
}

/** The everyday-place kinds looked up from OpenStreetMap, and what a place of each is called when it has no name. */
export const SPOT_KINDS: Record<string, string> = {
  library: "Library",
  church: "Church",
  school: "School",
  hall: "Town hall",
  post: "Post office",
  grocery: "Supermarket",
  fuel: "Gas station",
  ball: "Ball field",
  tower: "Water tower",
  graves: "Cemetery",
  bridge: "Bridge",
  crossing: "Railroad crossing",
  cafe: "Coffee shop",
  icecream: "Ice cream",
  books: "Bookstore",
  art: "Public art",
  fountain: "Fountain",
  dogpark: "Dog park",
  view: "Overlook",
  picnic: "Picnic spot",
  minigolf: "Mini golf",
  bowling: "Bowling alley",
  arcade: "Arcade",
  thrift: "Thrift store",
  carwash: "Car wash",
  pizza: "Pizza place",
  donut: "Donut shop",
  bakery: "Bakery",
};
