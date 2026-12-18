/**
 * SIGHTINGS, the cryptid card game: the first set (80 cards).
 *
 * The cryptids come from the Hunt's catalog (their drawing, home, habitats, the hour they're about
 * and the weather they like are the real ones); the rest are the hunter's Gear, the Weather, Hoaxes
 * and regional Bait. Rules: rules.ts (the engine) and RULES below (the rulebook, word for word).
 *
 * Cost/stat budget (checked by tests/sightings-test.mts): a cryptid's Power + Grit is about
 * 2 × cost + 1, a little less when its trait or ability is strong, a little more for Legendaries
 * (which give the other player a Proof when they're Scared Off).
 */
import type { HuntKind } from "@/lib/cryptids";
import { WAVE2 } from "@/lib/sightings/cards-wave2";
import DRAWN from "@/lib/sightings/drawn.json";

export type Body = "biped" | "beast" | "hound" | "serpent" | "winged" | "small" | "glow" | "hopper";
export type Hour = "day" | "dusk" | "night";
export type Sky = "clear" | "fog" | "rain" | "storm" | "snow" | "wind" | "moon";
export type Region = "appalachia" | "northwest" | "lakes" | "south" | "northeast" | "southwest" | "plains" | "islands";
/** A card's tier: what it gets (TIERS), tied closely (not exactly) to how rare the cryptid is in the Hunt. */
export type Tier = "common" | "uncommon" | "rare" | "ultra" | "legendary" | "sacred";
export type Rarity = Tier;
export const TIERS: Record<Tier, { name: string; gets: string }> = {
  common: { name: "Common", gets: "Its body's trait." },
  uncommon: { name: "Uncommon", gets: "A perk." },
  rare: { name: "Rare", gets: "An ability." },
  ultra: { name: "Ultra Rare", gets: "A big ability and a perk." },
  legendary: { name: "Legendary", gets: "Its own ability and a perk. One a deck; Scaring it Off gives your rival a Proof." },
  sacred: { name: "Sacred", gets: "A figure from a living tradition, with a great ability of its own and a perk. One a deck; Scaring it Off gives your rival a Proof. Anyone can choose to play without them." },
};
export const TIER_ORDER: Tier[] = ["common", "uncommon", "rare", "ultra", "legendary", "sacred"];
/** One of a card a deck, and a Proof to your rival when it's Scared Off. */
export const isLegend = (card: Card) => card.rarity === "legendary" || card.rarity === "sacred";
export const isSacred = (id: string) => CARD_BY_ID.get(id)?.rarity === "sacred";

/** Small, always-on extras (Uncommons, Ultra Rares and Legendaries carry one). */
export type Perk = "thickHide" | "element" | "weatherwise" | "lightSleeper" | "localLegend" | "tracker" | "scavenger" | "stubborn" | "shy" | "lookout";
export const PERKS: Record<Perk, { name: string; text: string }> = {
  thickHide: { name: "Thick Hide", text: "Gear and Weather deal it 1 less Wound." },
  element: { name: "In Its Element", text: "+1 Grit while the Clock is its hour." },
  weatherwise: { name: "Weatherwise", text: "+1 Grit while the Sky is its weather." },
  lightSleeper: { name: "Light Sleeper", text: "Ambushes deal it no damage." },
  localLegend: { name: "Local Legend", text: "Costs 1 less if you played Bait this turn." },
  tracker: { name: "Tracker", text: "When it Roams, look at the enemy Rumor at its new Haunt." },
  scavenger: { name: "Scavenger", text: "When another cryptid is Scared Off at its Haunt, 1 Wound washes off it." },
  stubborn: { name: "Stubborn", text: "Enemy cards can't move it or send it back to a hand." },
  shy: { name: "Shy", text: "Enemy cryptids' \"when it arrives\" abilities can't pick it." },
  lookout: { name: "Lookout", text: "Enemy Gear and Weather can't look at your Rumors at its Haunt and next to it." },
};

/** The trait each kind of body brings (printed on the card). */
export const TRAITS: Record<Body, { name: string; text: string }> = {
  biped: { name: "Sturdy", text: "Takes 1 less damage in Clashes." },
  beast: { name: "Charge", text: "+1 Power when it Prowls into a Clash." },
  hound: { name: "Pack", text: "+1 Power while you have another Hound in play." },
  serpent: { name: "Dive", text: "Its action can be to go face-down as a Rumor (its Wounds wash off). When it Ambushes, it stays." },
  winged: { name: "Flight", text: "Can Prowl into any Haunt." },
  small: { name: "Slip", text: "Prowling into a cryptid with 4+ Power, it can make a Sighting instead." },
  glow: { name: "Peek", text: "When it arrives, look at an enemy Rumor." },
  hopper: { name: "Swift", text: "Can act the turn it arrives." },
};

export const HOURS: Record<Hour, string> = { day: "Day", dusk: "Dusk", night: "Night" };
export const SKIES: Record<Sky, string> = { clear: "Clear", fog: "Fog", rain: "Rain", storm: "Storm", snow: "Snow", wind: "Wind", moon: "Full Moon" };
export const HAUNTS: Record<HuntKind, string> = {
  woods: "Trailhead",
  high: "Overlook",
  water: "Water's Edge",
  park: "Park",
  graves: "Cemetery",
  ruins: "Ruins",
  bridge: "Footbridge",
  library: "Library",
};
export const HAUNT_KINDS = Object.keys(HAUNTS) as HuntKind[];
/** What each Haunt does at the table, for whoever is there. */
export const HAUNT_RULES: Record<HuntKind, string> = {
  woods: "Lure a cryptid here for 1 less Lure (never below 1).",
  high: "A cryptid here gets +1 Power when it Prowls (it charges downhill).",
  water: "Serpents here get +1 Grit.",
  park: "At the start of your turn, a cryptid of yours here heals 1 Wound.",
  graves: "The first cryptid of yours Scared Off here each game goes back to your hand.",
  ruins: "Confirming a Rumor here costs 1 less.",
  bridge: "Prowling into the Footbridge costs 1 Wound first (the troll's toll).",
  library: "When you Lure a cryptid here, draw a card.",
};
/** The Fearsome Critters of the old logging camps: they get +1 Power with another in play. */
export const FEARSOME = new Set<string>(["gumberoo", "slide-rock-bolter", "wapaloosie", "agropelter", "splinter-cat", "squonk", "sidehill-gouger", "hide-behind", "hugag", "upland-trout", "teakettler", "axehandle-hound", "goofus-bird", "gillygaloo", "whirling-whimpus", "cactus-cat", "snoligoster", "rumptifusel", "tripodero", "tote-road-shagamaw"]);
export const REGIONS: Record<Region, { name: string; states: string[] }> = {
  appalachia: { name: "Appalachia", states: ["WV", "KY", "TN", "NC", "VA", "PA", "MD"] },
  northwest: { name: "the Pacific Northwest", states: ["WA", "OR", "CA", "ID", "AK", "MT"] },
  lakes: { name: "the Great Lakes", states: ["MI", "WI", "MN", "OH", "IL", "IN", "IA"] },
  south: { name: "the South", states: ["TX", "LA", "FL", "GA", "AL", "MS", "SC", "AR", "OK"] },
  northeast: { name: "the Northeast", states: ["NJ", "NY", "VT", "MA", "CT", "ME", "NH", "RI", "DE"] },
  southwest: { name: "the Southwest", states: ["AZ", "NM", "NV", "UT", "CO"] },
  plains: { name: "the Plains and Rockies", states: ["MT", "WY", "ND", "SD", "NE", "KS", "MO"] },
  islands: { name: "the Islands", states: ["HI", "PR"] },
};

/** What a card's ability does (the engine's switch); its words are `text`. */
export type Ability =
  | "firstStrike"
  | "stuckHere"
  | "peek"
  | "nightLights"
  | "cameraShy"
  | "burnBack"
  | "howl"
  | "swarm"
  | "stench"
  | "drain"
  | "curse"
  | "toll"
  | "fearless"
  | "unseen"
  | "tears"
  | "omen"
  | "hellfire"
  | "wand"
  | "fumes"
  | "spikes"
  | "mimic"
  | "film"
  | "siege"
  | "thirdTime"
  | "thunder"
  | "sightingDraw"
  | "arriveDraw"
  // Rares (the second wave).
  | "lunge"
  | "lureSong"
  | "undertow"
  | "snatch"
  | "haunting"
  | "pounce"
  // Ultra Rares.
  | "stampede"
  | "mend"
  | "ward"
  | "panic"
  | "callWild"
  | "eclipse"
  // The second wave's Legendaries.
  | "bounce"
  | "trees"
  | "longNeck"
  | "settlers"
  | "washbowl"
  | "talons"
  | "nextAisle"
  | "denied"
  | "tipCanoe"
  | "coast"
  | "fogWalker"
  | "scan"
  | "rounds"
  // The sacred figures.
  | "fogShape"
  | "fromDeep"
  | "darkPath"
  | "peakSpirit"
  | "thunderWings"
  | "byMorning"
  | "guardian"
  | "nightMarch"
  | "bluffPainting"
  | "trickster"
  | "moundKeeper"
  | "hunger"
  | "flood"
  | "astray"
  | "giant";

type Base = { id: string; no: number; name: string; rarity: Rarity; cost: number; text?: string };
export type CryptidCard = Base & {
  type: "cryptid";
  /** The Hunt creature (drawing, legend, home). */
  art: string;
  body: Body;
  power: number;
  grit: number;
  /** Null: about at any hour (never fits the hour, never misses it). */
  hour: Hour | null;
  habitats: HuntKind[];
  sky?: Sky;
  states: string[];
  ability?: Ability;
  /** The ability's name, as printed. */
  abilityName?: string;
  /** Its flavor line, when the Hunt's legend doesn't suit a card. */
  flavor?: string;
  perk?: Perk;
  /** A field variant: the card it's a version of (sharing its copy limit), and when it's strong. */
  of?: string;
  field?: Field;
};
/** When a field variant is at its best: a Sky, or a season (real months). */
export type Field =
  | { kind: "weather"; sky: Sky }
  | { kind: "season"; season: Season }
  /** A real trip from the Hunt: its months, where it goes, and the Hunt's note on it. */
  | { kind: "trip"; months: number[]; states: string[]; note: string }
  /** A made-up trip: where it ended up. */
  | { kind: "stray"; where: string; note: string };
export type Season = "spring" | "summer" | "autumn" | "winter";
export const SEASONS: Record<Season, { name: string; months: number[]; span: string }> = {
  spring: { name: "Spring", months: [3, 4, 5], span: "Mar–May" },
  summer: { name: "Summer", months: [6, 7, 8], span: "Jun–Aug" },
  autumn: { name: "Autumn", months: [9, 10, 11], span: "Sep–Nov" },
  winter: { name: "Winter", months: [12, 1, 2], span: "Dec–Feb" },
};
export const seasonOfMonth = (month: number): Season => (Object.keys(SEASONS) as Season[]).find((s) => SEASONS[s].months.includes(month))!;
/** A field variant's words, as printed. */
const MONTH_NAMES = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
/** "Jan–Feb", "Jul", "Dec–Feb". */
export const monthSpan = (months: number[]) => (months.length === 1 ? MONTH_NAMES[months[0]! - 1]! : `${MONTH_NAMES[months[0]! - 1]}–${MONTH_NAMES[months.at(-1)! - 1]}`);
export function fieldText(f: Field): { name: string; text: string } {
  if (f.kind === "trip") return { name: `On the road (${monthSpan(f.months)})`, text: `During its trip (the real months): +1 Power, and it counts as from ${f.states.join(", ")} for Bait. Out of those months it's lost: −1 Power, but it costs 1 less.` };
  if (f.kind === "stray") return { name: `Stray in ${f.where}`, text: `Far from home: it counts as from ${f.where} for Bait.` };
  if (f.kind === "weather") return { name: `In the ${SKIES[f.sky]}`, text: `While the Sky is ${SKIES[f.sky]}: +1 Power and +1 Grit. Under any other Sky: −1 Power.` };
  const s = SEASONS[f.season];
  return { name: `${s.name} (${s.span})`, text: `In its season (the real months): +1 Power and +1 Grit. Out of season: −1 Power.` };
}
export type GearCard = Base & { type: "gear"; gear: "trailcam" | "thermal" | "nightvision" | "plaster" | "binoculars" | "newspaper" | "lantern" | "saltline" | "recorder" | "drone" | "emf" | "spotlight" | "blind" | "journal" | "feeder" | "debunk" | "skeptic" | "unreliable" | "retraction" | "witness" | "haunt" | "hoaxhunter";
  /** A Witness card: when it gives you a Witness (gear "witness"). */
  when?: "sighting" | "nightSighting" | "atHome" | "scare" | "always";
  /** A Haunt card: what the Haunt becomes (gear "haunt"). */
  becomes?: HuntKind;
};
/** Weather sets the Sky; `fx` names what a second card of the same Sky does instead. */
export type WeatherCard = Base & { type: "weather"; sky: Sky; fx?: "hail" | "blizzard" | "dust" | "drizzle" | "harvest" | "mist" | "bluebird" };
export type HoaxCard = Base & { type: "hoax"; hoax: "suit" | "footprints" | "photo" | "decoy" | "balloon" | "mask" | "puppet" | "blurry" | "hair" | "tale" | "viral" | "contest" };
export type BaitCard = Base & { type: "bait"; region: Region; food: string };
export type Card = CryptidCard | GearCard | WeatherCard | HoaxCard | BaitCard;

const c = (
  no: number,
  art: string,
  name: string,
  rarity: Rarity,
  body: Body,
  cost: number,
  power: number,
  grit: number,
  hour: Hour | null,
  habitats: HuntKind[],
  states: string[],
  extra: Partial<Pick<CryptidCard, "sky" | "ability" | "abilityName" | "text" | "flavor" | "perk">> = {},
): CryptidCard => ({ id: art, no, art, name, rarity, type: "cryptid", body, cost, power, grit, hour, habitats, states, ...extra });

/** The first set's 80 cards. */
export const BASE_CARDS: Card[] = [
  // --- Legendaries (one copy a deck; Scaring one Off gives the other player a Proof).
  c(1, "mothman", "Mothman", "legendary", "winged", 5, 4, 5, "night", ["ruins", "water", "park"], ["WV"], { ability: "omen", abilityName: "Omen", text: "At the start of your turn, if it's Night, deal 1 Wound to each enemy cryptid." }),
  c(2, "jersey-devil", "Jersey Devil", "legendary", "winged", 5, 5, 4, "night", ["water", "woods"], ["NJ"], { sky: "fog", ability: "hellfire", abilityName: "Hellfire", text: "When it arrives, deal 2 Wounds to an enemy cryptid." }),
  c(3, "loveland-frog", "Loveland Frog", "legendary", "hopper", 4, 4, 4, "night", ["bridge", "water", "high"], ["OH"], { sky: "rain", ability: "wand", abilityName: "Sparking Wand", text: "When it arrives, an enemy cryptid becomes Stuck." }),
  c(4, "flatwoods-monster", "Flatwoods Monster", "legendary", "biped", 6, 6, 7, "night", ["woods", "high", "park"], ["WV"], { ability: "fumes", abilityName: "Fumes", text: "Enemy cryptids at its Haunt and the Haunts next to it have −1 Power." }),
  c(5, "hodag", "Hodag", "legendary", "beast", 5, 5, 6, null, ["water", "woods"], ["WI"], { ability: "spikes", abilityName: "Spikes", text: "When it takes Wounds in a Clash, the other cryptid takes 1 more Wound." }),
  c(6, "jackalope", "Jackalope", "legendary", "hopper", 3, 3, 3, "dusk", ["park"], ["WY"], { ability: "mimic", abilityName: "Cowboy Voices", text: "When it makes a Sighting, draw a card." }),
  c(7, "bigfoot-bluff-creek", "Bigfoot of Bluff Creek", "legendary", "biped", 6, 7, 7, "day", ["water", "woods", "high"], ["CA"], { ability: "film", abilityName: "The Film", text: "When it arrives, gain 1 Proof." }),
  c(8, "kelly-hopkinsville-goblins", "Kelly–Hopkinsville Goblins", "legendary", "small", 4, 3, 3, "night", ["park"], ["KY"], { ability: "siege", abilityName: "Farmhouse Siege", text: "When it arrives, put the top card of your deck face-down as a Rumor in each of your empty slots." }),
  c(9, "black-dog-of-the-hanging-hills", "Black Dog of the Hanging Hills", "legendary", "hound", 4, 4, 4, null, ["high", "park"], ["CT"], { ability: "thirdTime", abilityName: "The Third Time", text: "When it's Scared Off in a Clash, the cryptid that did it is Scared Off too." }),
  c(10, "mesa-thunder-lizard", "Mesa Thunder Lizard", "legendary", "beast", 6, 6, 6, null, ["high"], [], { sky: "storm", ability: "thunder", abilityName: "Thunder", text: "When it arrives, set the Sky to Storm and deal 1 Wound to each other cryptid.", flavor: "Ranchers on the high mesas swear the thunder out there isn't always weather." }),

  // --- Rares, Uncommons and Ultra Rares (the first set's regionals, graded by what they do).
  c(11, "snallygaster", "Snallygaster", "rare", "winged", 4, 4, 4, "night", ["woods", "high"], ["MD"], { ability: "firstStrike", abilityName: "Dive Bomb", text: "When it Prowls into a Clash, it strikes first: if the other is Scared Off, it takes no damage." }),
  c(12, "wampus-cat", "Wampus Cat", "rare", "hound", 3, 4, 3, "night", ["woods", "high"], ["TN", "NC", "KY"], { ability: "stuckHere", abilityName: "Gaze", text: "When it arrives, the enemy cryptid at its Haunt becomes Stuck." }),
  c(13, "sheepsquatch", "Sheepsquatch", "uncommon", "biped", 4, 4, 5, "night", ["water", "woods"], ["WV", "VA", "KY"]),
  c(14, "not-deer", "Not Deer", "rare", "beast", 3, 3, 3, "night", ["water", "woods", "high", "park"], ["PA", "WV", "VA", "NC", "TN"], { ability: "peek", abilityName: "Uncanny", text: "When it arrives, look at an enemy Rumor." }),
  c(15, "brown-mountain-lights", "Brown Mountain Lights", "ultra", "glow", 2, 1, 3, "night", ["high"], ["NC"], { ability: "nightLights", abilityName: "Lights on the Ridge", text: "At Night, your other cryptids have +1 Power." }),
  c(16, "bigfoot", "Bigfoot", "ultra", "biped", 5, 5, 6, null, ["woods"], ["WA", "OR", "CA", "ID"], { ability: "cameraShy", abilityName: "Camera-Shy", text: "Enemy Gear can't target it." }),
  c(17, "batsquatch", "Batsquatch", "uncommon", "winged", 5, 5, 4, "night", ["woods", "high"], ["WA"]),
  c(18, "cadborosaurus", "Cadborosaurus", "uncommon", "serpent", 4, 4, 5, "day", ["water"], ["WA", "AK"]),
  c(19, "char-man", "Char-Man", "rare", "biped", 3, 4, 3, "night", ["bridge", "woods"], ["CA"], { ability: "burnBack", abilityName: "Burning Grudge", text: "When it's Scared Off in a Clash, deal 2 Wounds to the cryptid that did it." }),
  c(20, "dogman", "Dogman", "uncommon", "hound", 4, 5, 4, "night", ["woods"], ["MI"]),
  c(21, "beast-of-bray-road", "Beast of Bray Road", "rare", "hound", 4, 4, 4, "night", ["park"], ["WI"], { sky: "moon", ability: "howl", abilityName: "Howl", text: "When it arrives, if it's Night, draw a card." }),
  c(22, "bessie", "Bessie", "uncommon", "serpent", 3, 3, 4, "day", ["water"], ["OH"]),
  c(23, "ohio-grassman", "Ohio Grassman", "uncommon", "biped", 3, 3, 4, "night", ["woods", "high"], ["OH"]),
  c(24, "melon-heads", "Melon Heads", "rare", "small", 2, 2, 2, "night", ["park"], ["OH", "MI", "CT"], { ability: "swarm", abilityName: "Swarm", text: "When it arrives, put the top card of your deck face-down as a Rumor in one of your empty slots." }),
  c(25, "skunk-ape", "Skunk Ape", "rare", "biped", 4, 4, 5, "night", ["water"], ["FL"], { sky: "rain", ability: "stench", abilityName: "Stench", text: "Cryptids in a Clash with it have −1 Power." }),
  c(26, "chupacabra", "Chupacabra", "rare", "hound", 3, 4, 2, "night", ["high", "park"], ["TX", "FL"], { ability: "drain", abilityName: "Drain", text: "When it Scares Off a cryptid in a Clash, its own Wounds wash off." }),
  c(27, "lizard-man", "Lizard Man", "uncommon", "biped", 4, 5, 4, "night", ["water", "park"], ["SC"]),
  c(28, "rougarou", "Rougarou", "ultra", "hound", 5, 5, 5, "night", ["water"], ["LA"], { sky: "moon", ability: "curse", abilityName: "The Curse", text: "When it's Scared Off, return it to your hand instead." }),
  c(29, "honey-island", "Honey Island Swamp Monster", "uncommon", "serpent", 4, 4, 4, "night", ["water", "woods"], ["LA"], { sky: "fog" }),
  c(30, "goatman-of-old-alton-bridge", "Goatman of Old Alton Bridge", "rare", "biped", 3, 3, 3, "night", ["bridge", "high"], ["TX"], { ability: "toll", abilityName: "Toll", text: "Enemy cryptids Prowling into its Haunt have −1 Power." }),
  c(31, "dover-demon", "Dover Demon", "rare", "small", 2, 2, 2, "night", ["park"], ["MA"], { ability: "fearless", abilityName: "Stare", text: "Gear and Weather can't Wound it." }),
  c(32, "champ", "Champ", "uncommon", "serpent", 5, 4, 7, "day", ["water"], ["VT", "NY"], { sky: "clear" }),
  c(33, "cassie", "Cassie", "uncommon", "serpent", 2, 2, 3, "day", ["water"], ["ME"]),
  c(34, "hide-behind", "Hide-Behind", "rare", "beast", 3, 3, 3, null, ["woods"], ["WI", "MI", "MN", "ME"], { ability: "unseen", abilityName: "Always Behind You", text: "Enemy Gear and Weather can't target it." }),
  c(35, "squonk", "Squonk", "rare", "beast", 2, 1, 2, "dusk", ["woods"], ["PA"], { ability: "tears", abilityName: "Pool of Tears", text: "When it's Scared Off, draw 2 cards." }),

  // --- Commons.
  c(36, "black-dog", "Black Dog", "common", "hound", 2, 3, 2, "night", ["graves", "park"], []),
  c(37, "lady-in-white", "Lady in White", "common", "glow", 2, 2, 3, "night", ["park"], []),
  c(38, "will-o-the-wisp", "Will-o'-the-Wisp", "common", "glow", 1, 1, 2, "night", ["water"], [], { sky: "fog" }),
  c(39, "hook-man", "Hook-Man", "common", "biped", 3, 4, 3, "night", ["park"], []),
  c(40, "covered-bridge-troll", "Covered Bridge Troll", "common", "biped", 3, 3, 4, null, ["bridge", "high"], []),
  c(41, "grave-hound", "Grave Hound", "common", "hound", 2, 2, 3, "dusk", ["graves"], []),
  c(42, "cemetery-angel", "Cemetery Angel", "common", "beast", 4, 3, 6, "dusk", ["graves"], []),
  c(43, "shusher", "Shusher", "common", "small", 1, 1, 2, "day", ["library"], []),
  c(44, "library-bookworm", "Library Bookworm", "uncommon", "beast", 2, 2, 2, "day", ["library"], [], { ability: "sightingDraw", abilityName: "Overdue", text: "When it makes a Sighting, draw a card." }),
  c(45, "campfire-whisperer", "Campfire Whisperer", "uncommon", "glow", 2, 1, 2, "night", ["woods"], [], { ability: "arriveDraw", abilityName: "Ghost Story", text: "When it arrives, draw a card." }),
  c(46, "tent-flap-peeker", "Tent-Flap Peeker", "common", "beast", 2, 3, 2, "night", ["woods"], []),
  c(47, "fog-bank-figure", "Fog Bank Figure", "common", "biped", 3, 3, 4, null, ["water", "high"], [], { sky: "fog" }),
  c(48, "storm-strider", "Storm Strider", "common", "biped", 4, 4, 5, null, ["park"], [], { sky: "storm" }),
  c(49, "pier-lurker", "Pier Lurker", "common", "serpent", 2, 2, 3, "dusk", ["water"], []),
  c(50, "overlook-owl", "Overlook Owl", "common", "winged", 2, 2, 2, "dusk", ["high"], []),
  c(51, "ghost-town-tumbler", "Ghost Town Tumbler", "common", "glow", 1, 1, 2, null, ["ruins", "park"], [], { sky: "wind" }),
  c(52, "cave-lantern-fish", "Cave Lantern Fish", "common", "glow", 2, 2, 2, null, ["ruins"], []),
  c(53, "culvert-crawler", "Culvert Crawler", "common", "beast", 3, 4, 3, "night", ["bridge", "water", "park"], []),
  c(54, "hay-bale-hopper", "Hay-Bale Hopper", "common", "hopper", 1, 1, 1, "dusk", ["park"], []),
  c(55, "alien-big-cat", "Alien Big Cat", "common", "hound", 3, 4, 3, "dusk", ["woods"], []),

  // --- Gear (the hunter's kit).
  { id: "trail-camera", no: 56, name: "Trail Camera", rarity: "common", type: "gear", gear: "trailcam", cost: 1, text: "Look at an enemy Rumor. If it isn't a cryptid, discard it." },
  { id: "thermal-camera", no: 57, name: "Thermal Camera", rarity: "common", type: "gear", gear: "thermal", cost: 2, text: "Deal 2 Wounds to an enemy cryptid." },
  { id: "night-vision", no: 58, name: "Night Vision", rarity: "common", type: "gear", gear: "nightvision", cost: 1, text: "Your cryptids have +1 Power this turn (+2 if it's Night)." },
  { id: "plaster-cast-kit", no: 59, name: "Plaster Cast Kit", rarity: "common", type: "gear", gear: "plaster", cost: 1, text: "Put a cryptid from your discard pile into your hand." },
  { id: "binoculars", no: 60, name: "Binoculars", rarity: "common", type: "gear", gear: "binoculars", cost: 2, text: "Draw 2 cards." },
  { id: "old-newspaper", no: 61, name: "Old Newspaper", rarity: "uncommon", type: "gear", gear: "newspaper", cost: 2, text: "Search your deck for a Legendary cryptid and put it into your hand. Shuffle your deck." },
  { id: "lantern", no: 62, name: "Lantern", rarity: "uncommon", type: "gear", gear: "lantern", cost: 2, text: "One of your spent cryptids (acted, or Stuck) can act again this turn. Not one that arrived this turn." },
  { id: "salt-line", no: 63, name: "Salt Line", rarity: "common", type: "gear", gear: "saltline", cost: 1, text: "Choose one of your slots. Until your next turn, enemy cryptids can't Prowl into it." },

  // --- Weather (sets the Sky until other Weather is played).
  { id: "clear-skies", no: 64, name: "Clear Skies", rarity: "common", type: "weather", sky: "clear", cost: 1, text: "Draw a card." },
  { id: "fog-rolls-in", no: 65, name: "Fog Rolls In", rarity: "common", type: "weather", sky: "fog", cost: 0, text: "You can Spread one more Rumor this turn." },
  { id: "rain", no: 66, name: "Rain", rarity: "common", type: "weather", sky: "rain", cost: 1, text: "Look at an enemy Rumor." },
  { id: "thunderstorm", no: 67, name: "Thunderstorm", rarity: "uncommon", type: "weather", sky: "storm", cost: 2, text: "Deal 1 Wound to every cryptid." },
  { id: "snowfall", no: 68, name: "Snowfall", rarity: "common", type: "weather", sky: "snow", cost: 1, text: "An enemy cryptid becomes Stuck." },
  { id: "high-wind", no: 69, name: "High Wind", rarity: "common", type: "weather", sky: "wind", cost: 1, text: "Move an enemy cryptid to an empty slot on its side." },
  { id: "full-moon", no: 70, name: "Full Moon", rarity: "uncommon", type: "weather", sky: "moon", cost: 1, text: "The next cryptid you Lure this turn costs 1 less." },

  // --- Hoaxes (only ever played face-down, as Rumors; they go off when an enemy cryptid Prowls into them).
  { id: "guy-in-a-suit", no: 71, name: "Guy in a Suit", rarity: "common", type: "hoax", hoax: "suit", cost: 0, text: "The cryptid that Prowled into it takes 3 Wounds." },
  { id: "fake-footprints", no: 72, name: "Fake Footprints", rarity: "common", type: "hoax", hoax: "footprints", cost: 0, text: "The cryptid that Prowled into it becomes Stuck." },
  { id: "doctored-photo", no: 73, name: "Doctored Photo", rarity: "uncommon", type: "hoax", hoax: "photo", cost: 0, text: "The player who Prowled into it loses 1 Proof." },
  { id: "decoy-call", no: 74, name: "Decoy Call", rarity: "common", type: "hoax", hoax: "decoy", cost: 0, text: "The cryptid that Prowled into it goes back to its owner's hand." },
  { id: "weather-balloon", no: 75, name: "Weather Balloon", rarity: "common", type: "hoax", hoax: "balloon", cost: 0, text: "You draw 2 cards." },

  // --- Bait (regional food: Lure for the cryptids that live there).
  { id: "pepperoni-roll", no: 76, name: "Pepperoni Roll", rarity: "common", type: "bait", region: "appalachia", food: "Pepperoni roll", cost: 0, text: "Gain 1 Lure this turn, or 2 if you have a cryptid from Appalachia in play." },
  { id: "smoked-salmon", no: 77, name: "Smoked Salmon", rarity: "common", type: "bait", region: "northwest", food: "Smoked salmon", cost: 0, text: "Gain 1 Lure this turn, or 2 if you have a cryptid from the Pacific Northwest in play." },
  { id: "cheese-curds", no: 78, name: "Cheese Curds", rarity: "common", type: "bait", region: "lakes", food: "Cheese curds", cost: 0, text: "Gain 1 Lure this turn, or 2 if you have a cryptid from the Great Lakes in play." },
  { id: "hushpuppies", no: 79, name: "Hushpuppies", rarity: "common", type: "bait", region: "south", food: "Hushpuppies", cost: 0, text: "Gain 1 Lure this turn, or 2 if you have a cryptid from the South in play." },
  { id: "pork-roll", no: 80, name: "Pork Roll", rarity: "common", type: "bait", region: "northeast", food: "Pork roll", cost: 0, text: "Gain 1 Lure this turn, or 2 if you have a cryptid from the Northeast in play." },
];

/** Wave 1: more Gear, Weather, Hoaxes and Bait (numbered after the cryptids). */
const n0 = BASE_CARDS.length + WAVE2.length;
export const WAVE1_KIT: Card[] = [
  { id: "audio-recorder", no: n0 + 1, name: "Audio Recorder", rarity: "common", type: "gear", gear: "recorder", cost: 1, text: "Draw a card. If it's a cryptid, draw another." },
  { id: "camera-drone", no: n0 + 2, name: "Camera Drone", rarity: "uncommon", type: "gear", gear: "drone", cost: 2, text: "Look at every enemy Rumor." },
  { id: "emf-meter", no: n0 + 3, name: "EMF Meter", rarity: "common", type: "gear", gear: "emf", cost: 1, text: "Deal 2 Wounds to an enemy Glow cryptid, or look at an enemy Rumor." },
  { id: "spotlight", no: n0 + 4, name: "Spotlight", rarity: "common", type: "gear", gear: "spotlight", cost: 1, text: "An enemy cryptid has −2 Power this turn (−3 at Night)." },
  { id: "hunting-blind", no: n0 + 5, name: "Hunting Blind", rarity: "common", type: "gear", gear: "blind", cost: 1, text: "Until your next turn, enemy Gear and Weather can't target one of your cryptids." },
  { id: "field-journal", no: n0 + 6, name: "Field Journal", rarity: "uncommon", type: "gear", gear: "journal", cost: 1, text: "Draw a card for each Proof you're behind (at least 1)." },
  { id: "game-feeder", no: n0 + 7, name: "Game Feeder", rarity: "common", type: "gear", gear: "feeder", cost: 1, text: "The next cryptid you Lure this turn costs 1 less, or 2 less if it's a Beast." },
  { id: "hail", no: n0 + 8, name: "Hail", rarity: "common", type: "weather", sky: "storm", fx: "hail", cost: 1, text: "Deal 1 Wound to each Winged cryptid." },
  { id: "blizzard", no: n0 + 9, name: "Blizzard", rarity: "rare", type: "weather", sky: "snow", fx: "blizzard", cost: 2, text: "Every cryptid at an Overlook or a Trailhead becomes Stuck." },
  { id: "dust-devil", no: n0 + 10, name: "Dust Devil", rarity: "common", type: "weather", sky: "wind", fx: "dust", cost: 1, text: "Move one of your cryptids to another of your slots. If one's there, they swap." },
  { id: "drizzle", no: n0 + 11, name: "Drizzle", rarity: "common", type: "weather", sky: "rain", fx: "drizzle", cost: 0, text: "Discard a card from your hand, then draw 2." },
  { id: "harvest-moon", no: n0 + 12, name: "Harvest Moon", rarity: "uncommon", type: "weather", sky: "moon", fx: "harvest", cost: 1, text: "Your Hounds have +1 Power this turn." },
  { id: "morning-mist", no: n0 + 13, name: "Morning Mist", rarity: "uncommon", type: "weather", sky: "fog", fx: "mist", cost: 1, text: "Confirm one of your cryptid Rumors for free (not one Spread this turn)." },
  { id: "rubber-mask", no: n0 + 14, name: "Rubber Mask", rarity: "common", type: "hoax", hoax: "mask", cost: 0, text: "The cryptid that Prowled into it takes 2 Wounds. The mask goes back to your hand." },
  { id: "fishing-line-puppet", no: n0 + 15, name: "Fishing-Line Puppet", rarity: "uncommon", type: "hoax", hoax: "puppet", cost: 0, text: "The cryptid that Prowled into it becomes Stuck, and its owner discards a card at random." },
  { id: "blurry-video", no: n0 + 16, name: "Blurry Video", rarity: "common", type: "hoax", hoax: "blurry", cost: 0, text: "The player who Prowled into it can't Spread a Rumor on their next turn." },
  { id: "planted-hair-sample", no: n0 + 17, name: "Planted Hair Sample", rarity: "uncommon", type: "hoax", hoax: "hair", cost: 0, text: "The player who Prowled into it discards a Gear card from their hand, at random, if they have one." },
  { id: "tall-tale", no: n0 + 18, name: "Tall Tale", rarity: "common", type: "hoax", hoax: "tale", cost: 0, text: "You gain 2 extra Lure on your next turn." },
  { id: "green-chile-stew", no: n0 + 19, name: "Green Chile Stew", rarity: "common", type: "bait", region: "southwest", food: "Green chile stew", cost: 0, text: "Gain 1 Lure this turn, or 2 if you have a cryptid from the Southwest in play." },
  { id: "runza", no: n0 + 20, name: "Runza", rarity: "common", type: "bait", region: "plains", food: "Runza", cost: 0, text: "Gain 1 Lure this turn, or 2 if you have a cryptid from the Plains and Rockies in play." },
  { id: "spam-musubi", no: n0 + 21, name: "Spam Musubi", rarity: "common", type: "bait", region: "islands", food: "Spam musubi", cost: 0, text: "Gain 1 Lure this turn, or 2 if you have a cryptid from the Islands in play." },
  { id: "clam-chowder", no: n0 + 22, name: "Clam Chowder", rarity: "common", type: "bait", region: "northeast", food: "Clam chowder", cost: 0, text: "Gain 1 Lure this turn, or 2 if you have a cryptid from the Northeast in play." },
  { id: "shoofly-pie", no: n0 + 23, name: "Shoofly Pie", rarity: "common", type: "bait", region: "appalachia", food: "Shoofly pie", cost: 0, text: "Gain 1 Lure this turn, or 2 if you have a cryptid from Appalachia in play." },
];

/**
 * Wave 2: field variants. The same cryptid caught in a certain weather or season, stronger when it
 * fits and weaker when it doesn't. A field variant shares its card's copy limit in a deck.
 */
const FIELD_LIST: [string, string, string, Field][] = [
  ["champ-clear", "champ", "Champ on a Clear Day", { kind: "weather", sky: "clear" }],
  ["bessie-clear", "bessie", "Bessie on a Clear Day", { kind: "weather", sky: "clear" }],
  ["honey-island-fog", "honey-island", "Honey Island Swamp Monster in the Fog", { kind: "weather", sky: "fog" }],
  ["cadborosaurus-fog", "cadborosaurus", "Cadborosaurus in the Fog", { kind: "weather", sky: "fog" }],
  ["skunk-ape-rain", "skunk-ape", "Skunk Ape in the Rain", { kind: "weather", sky: "rain" }],
  ["loveland-frog-rain", "loveland-frog", "Loveland Frog in the Rain", { kind: "weather", sky: "rain" }],
  ["mothman-storm", "mothman", "Mothman in the Storm", { kind: "weather", sky: "storm" }],
  ["batsquatch-storm", "batsquatch", "Batsquatch in the Storm", { kind: "weather", sky: "storm" }],
  ["bigfoot-snowbound", "bigfoot", "Snowbound Bigfoot", { kind: "weather", sky: "snow" }],
  ["wampus-cat-snow", "wampus-cat", "Wampus Cat in the Snow", { kind: "weather", sky: "snow" }],
  ["jersey-devil-wind", "jersey-devil", "Jersey Devil on the Wind", { kind: "weather", sky: "wind" }],
  ["hide-behind-wind", "hide-behind", "Hide-Behind in the Wind", { kind: "weather", sky: "wind" }],
  ["beast-of-bray-road-moon", "beast-of-bray-road", "Beast of Bray Road under the Full Moon", { kind: "weather", sky: "moon" }],
  ["rougarou-moon", "rougarou", "Rougarou under the Full Moon", { kind: "weather", sky: "moon" }],
  ["not-deer-spring", "not-deer", "Not Deer in Spring", { kind: "season", season: "spring" }],
  ["squonk-spring", "squonk", "Squonk in Spring", { kind: "season", season: "spring" }],
  ["lizard-man-summer", "lizard-man", "Lizard Man in Summer", { kind: "season", season: "summer" }],
  ["ohio-grassman-summer", "ohio-grassman", "Ohio Grassman in Summer", { kind: "season", season: "summer" }],
  ["goatman-autumn", "goatman-of-old-alton-bridge", "Goatman on Halloween", { kind: "season", season: "autumn" }],
  ["black-dog-autumn", "black-dog", "Black Dog in Autumn", { kind: "season", season: "autumn" }],
  ["hodag-winter", "hodag", "Hodag in Winter", { kind: "season", season: "winter" }],
  ["sheepsquatch-winter", "sheepsquatch", "Sheepsquatch in Winter", { kind: "season", season: "winter" }],
];
/** Wave 3: real trips from the Hunt (cryptid-migration.ts), and made-up strays. */
const TRIP_LIST: [string, string, string, Field][] = [
  ["bigfoot-florida", "bigfoot", "Bigfoot, Snowbird in Florida", { kind: "trip", months: [1, 2], states: ["FL"], note: "Winters in Florida like any snowbird." }],
  ["route-66-road-coyote-chicago", "route-66-road-coyote", "Route 66 Road Coyote in Chicago", { kind: "trip", months: [1], states: ["IL"], note: "Starts the year in Chicago and drives Route 66 one stretch a month." }],
  ["skunk-ape-carolinas", "skunk-ape", "Skunk Ape up the Coast", { kind: "trip", months: [6, 7, 8], states: ["GA", "SC", "NC"], note: "Too hot even for a skunk ape: summers up the coast visiting cousins." }],
  ["tahoe-tessie-havasu", "tahoe-tessie", "Tahoe Tessie at Lake Havasu", { kind: "trip", months: [12, 1, 2], states: ["AZ"], note: "Winters at Lake Havasu, where the water's warmer." }],
  ["ozark-bigfoot-spring-break", "ozark-bigfoot", "Ozark Bigfoot on Spring Break", { kind: "trip", months: [3], states: ["TX"], note: "Goes to spring break in South Padre. Nobody asks." }],
  ["champ-florida-springs", "champ", "Champ in the Florida Springs", { kind: "trip", months: [12, 1, 2], states: ["FL"], note: "Lake Champlain freezes, so Champ winters with the manatees." }],
  ["gloucester-sea-serpent-maine", "gloucester-sea-serpent", "Gloucester Sea Serpent in Maine", { kind: "trip", months: [7, 8], states: ["ME"], note: "Summers up in Maine, like everyone else from Boston." }],
  ["smoky-mountain-bigfoot-myrtle-beach", "smoky-mountain-bigfoot", "Smoky Mountain Bigfoot at Myrtle Beach", { kind: "trip", months: [7], states: ["SC"], note: "Takes a beach week at Myrtle Beach every July." }],
  ["maryland-goatman-reunion", "maryland-goatman", "Maryland Goatman at the Reunion", { kind: "trip", months: [10], states: ["TX"], note: "Every October: the goatman family reunion at Old Alton Bridge, Texas." }],
  ["dogman-deer-season", "dogman", "Dogman in Deer Season", { kind: "trip", months: [11], states: ["WI", "OH"], note: "Follows deer season into Wisconsin and Ohio every November." }],
  ["bluegrass-fiddle-cricket-convention", "bluegrass-fiddle-cricket", "Fiddle Cricket at the Convention", { kind: "trip", months: [8], states: ["NC", "VA"], note: "Plays the summer fiddlers' conventions in Virginia and North Carolina." }],
  ["paul-bunyans-babe-out-west", "paul-bunyans-babe", "Babe the Blue Ox Out West", { kind: "trip", months: [5, 6, 7, 8], states: ["OR", "WA"], note: "Hauls logs out West every summer, then walks home across the plains." }],
  ["champ-city-fountain", "champ", "Champ in a City Fountain", { kind: "stray", where: "NY", note: "Nobody knows how it got into the fountain." }],
  ["mothman-vegas-chapel", "mothman", "Mothman in Las Vegas", { kind: "stray", where: "NV", note: "Seen at a wedding chapel. Nobody's saying whose." }],
  ["jackalope-times-square", "jackalope", "Jackalope in Times Square", { kind: "stray", where: "NY", note: "A long way from Wyoming." }],
  ["dover-demon-mardi-gras", "dover-demon", "Dover Demon at Mardi Gras", { kind: "stray", where: "LA", note: "Caught a parade and stayed for the beads." }],
  ["hodag-santa-monica", "hodag", "Hodag in Santa Monica", { kind: "stray", where: "CA", note: "Wisconsin's beast, on the pier at sunset." }],
  ["lizard-man-alaska", "lizard-man", "Lizard Man in Alaska", { kind: "stray", where: "AK", note: "Cold-blooded, and very far north." }],
];
/** A stray's perk, from where it ended up. */
/** Wave 3 balance (2,500 games): the few that won or lost too often. */
const FIELD_TUNE: Record<string, Partial<CryptidCard>> = {
  "champ-city-fountain": { grit: 5 },
  "dogman-deer-season": { grit: 3 },
  "route-66-road-coyote-chicago": { grit: 4 },
  "rougarou-moon": { grit: 4 },
};
const STRAY_PERK: Record<string, Perk> = {
  "champ-city-fountain": "stubborn",
  "mothman-vegas-chapel": "lookout",
  "jackalope-times-square": "shy",
  "dover-demon-mardi-gras": "lightSleeper",
  "hodag-santa-monica": "scavenger",
  "lizard-man-alaska": "thickHide",
};
const n1 = n0 + WAVE1_KIT.length;
export const FIELD_VARIANTS: CryptidCard[] = [...FIELD_LIST, ...TRIP_LIST].map(([id, of, name, field], i) => {
  const base = [...BASE_CARDS, ...WAVE2].find((c) => c.id === of) as CryptidCard;
  if (field.kind === "stray") {
    // Far from home: cheaper and smaller (−1 cost, Power and Grit), its ability left behind, a perk from its new place.
    const { ability: _a, abilityName: _n, text: _t, ...rest } = base;
    return { ...rest, id, no: n1 + 1 + i, name, of, field, cost: Math.max(1, base.cost - 1), power: Math.max(1, base.power - 1), grit: Math.max(1, base.grit - 1), states: [field.where], habitats: ["park"], perk: STRAY_PERK[id], flavor: field.note, ...FIELD_TUNE[id] };
  }
  if (field.kind === "trip") return { ...base, id, no: n1 + 1 + i, name, of, field, flavor: field.note, ...FIELD_TUNE[id] };
  // Its weather is the one it's caught in; the rest is the card's own.
  return { ...base, id, no: n1 + 1 + i, name, of, field, ...(field.kind === "weather" ? { sky: field.sky } : {}), ...FIELD_TUNE[id] };
});

/** Dec 18: answers to a Rumor and to a rival who's nearly made their case (numbered after everything else). */
const n2 = n1 + FIELD_VARIANTS.length;
export const DISCREDIT_KIT: Card[] = [
  { id: "debunk", no: n2 + 1, name: "Debunk", rarity: "uncommon", type: "gear", gear: "debunk", cost: 1, text: "Discard an enemy Rumor you've looked at. If you haven't, look at it instead." },
  { id: "unreliable-witness", no: n2 + 2, name: "Unreliable Witness", rarity: "common", type: "gear", gear: "unreliable", cost: 1, text: "Your rival loses a Witness." },
  { id: "skeptics-report", no: n2 + 3, name: "Skeptic's Report", rarity: "uncommon", type: "gear", gear: "skeptic", cost: 3, text: "Your rival loses 1 Proof (a Photo if they have one)." },
  { id: "retraction", no: n2 + 4, name: "Retraction", rarity: "rare", type: "gear", gear: "retraction", cost: 2, text: "Play only when your rival is 1 Proof from making their case. They lose 2 Proof (Photos first)." },
];

/**
 * Dec 18, filling the gaps: Witness cards (the rarest kind of Proof had almost no source), Haunt cards
 * (nothing could change the board), an answer to Hoaxes, a second Bait for the regions with one, a
 * second Clear sky, rare Hoaxes, and strays to fill out the Islands and the Southwest.
 */
const n3 = n2 + DISCREDIT_KIT.length;
const GAP_KIT: Card[] = [
  { id: "night-shift-trucker", no: n3 + 1, name: "Night-Shift Trucker", rarity: "common", type: "gear", gear: "witness", when: "nightSighting", cost: 1, text: "If you made a Sighting this turn and it's Night, gain a Witness." },
  { id: "sheriffs-deputy", no: n3 + 2, name: "Sheriff's Deputy", rarity: "uncommon", type: "gear", gear: "witness", when: "sighting", cost: 2, text: "If you made a Sighting this turn, gain a Witness." },
  { id: "old-timer", no: n3 + 3, name: "Old-Timer", rarity: "common", type: "gear", gear: "witness", when: "atHome", cost: 2, text: "If one of your cryptids is at a Haunt it likes, gain a Witness." },
  { id: "hunting-party", no: n3 + 4, name: "Hunting Party", rarity: "uncommon", type: "gear", gear: "witness", when: "scare", cost: 2, text: "If you Scared Off an enemy cryptid this turn, gain a Witness." },
  { id: "local-reporter", no: n3 + 5, name: "Local Reporter", rarity: "rare", type: "gear", gear: "witness", when: "always", cost: 4, text: "Gain a Witness." },
  { id: "flash-flood", no: n3 + 6, name: "Flash Flood", rarity: "common", type: "gear", gear: "haunt", becomes: "water", cost: 1, text: "A Haunt becomes a Water's Edge." },
  { id: "unmarked-graves", no: n3 + 7, name: "Unmarked Graves", rarity: "uncommon", type: "gear", gear: "haunt", becomes: "graves", cost: 1, text: "A Haunt becomes a Cemetery." },
  { id: "bookmobile", no: n3 + 8, name: "Bookmobile", rarity: "common", type: "gear", gear: "haunt", becomes: "library", cost: 1, text: "A Haunt becomes a Library." },
  { id: "new-footbridge", no: n3 + 9, name: "New Footbridge", rarity: "common", type: "gear", gear: "haunt", becomes: "bridge", cost: 0, text: "A Haunt becomes a Footbridge." },
  { id: "ghost-town", no: n3 + 10, name: "Ghost Town", rarity: "uncommon", type: "gear", gear: "haunt", becomes: "ruins", cost: 1, text: "A Haunt becomes Ruins." },
  { id: "hoax-hunter", no: n3 + 11, name: "Hoax Hunter", rarity: "uncommon", type: "gear", gear: "hoaxhunter", cost: 2, text: "Look at every enemy Rumor. Any Hoax among them is discarded." },
  { id: "bluebird-day", no: n3 + 12, name: "Bluebird Day", rarity: "uncommon", type: "weather", sky: "clear", fx: "bluebird", cost: 1, text: "Each of your cryptids heals 1 Wound." },
  { id: "viral-video", no: n3 + 13, name: "Viral Video", rarity: "rare", type: "hoax", hoax: "viral", cost: 0, text: "The player who Prowled into it loses 1 Proof (a Photo first), and you draw a card." },
  { id: "costume-contest", no: n3 + 14, name: "Bigfoot Costume Contest", rarity: "rare", type: "hoax", hoax: "contest", cost: 0, text: "Every enemy cryptid takes 1 Wound." },
  { id: "burnt-ends", no: n3 + 15, name: "Burnt Ends", rarity: "common", type: "bait", region: "plains", food: "Burnt ends", cost: 0, text: "Gain 1 Lure this turn, or 2 if you have a cryptid from the Plains in play." },
  { id: "sopaipillas", no: n3 + 16, name: "Sopaipillas", rarity: "common", type: "bait", region: "southwest", food: "Sopaipillas with honey", cost: 0, text: "Gain 1 Lure this turn, or 2 if you have a cryptid from the Southwest in play." },
  { id: "boiled-peanuts", no: n3 + 17, name: "Boiled Peanuts", rarity: "common", type: "bait", region: "south", food: "Boiled peanuts", cost: 0, text: "Gain 1 Lure this turn, or 2 if you have a cryptid from the South in play." },
  { id: "pasty", no: n3 + 18, name: "Pasty", rarity: "common", type: "bait", region: "lakes", food: "A Yooper pasty", cost: 0, text: "Gain 1 Lure this turn, or 2 if you have a cryptid from the Great Lakes in play." },
  { id: "marionberry-pie", no: n3 + 19, name: "Marionberry Pie", rarity: "common", type: "bait", region: "northwest", food: "Marionberry pie", cost: 0, text: "Gain 1 Lure this turn, or 2 if you have a cryptid from the Northwest in play." },
  { id: "malasadas", no: n3 + 20, name: "Malasadas", rarity: "common", type: "bait", region: "islands", food: "Malasadas", cost: 0, text: "Gain 1 Lure this turn, or 2 if you have a cryptid from the Islands in play." },
];
/** Strays to the Islands and the Southwest (built like Wave 3's: −1 all round, a perk from the new place). */
const GAP_STRAYS: [string, string, string, string, Perk, string][] = [
  ["bigfoot-big-island", "bigfoot", "Bigfoot on the Big Island", "HI", "thickHide", "Came for the hiking. Stayed for the shave ice."],
  ["mothman-kilauea", "mothman", "Mothman over Kīlauea", "HI", "lookout", "Drawn to the glow of the lava, like a moth."],
  ["phantom-kangaroo-maui", "phantom-kangaroo", "Phantom Kangaroo on Maui", "HI", "shy", "Hops the beach at dawn and is gone by the tourists."],
  ["skunk-ape-san-juan", "skunk-ape", "Skunk Ape in San Juan", "PR", "localLegend", "Followed the humidity south."],
  ["lizard-man-el-yunque", "lizard-man", "Lizard Man in El Yunque", "PR", "scavenger", "Finally, a place with enough rain."],
  ["jersey-devil-roswell", "jersey-devil", "Jersey Devil in Roswell", "NM", "tracker", "Asked about the aliens. Nobody would talk."],
  ["dover-demon-sedona", "dover-demon", "Dover Demon in Sedona", "AZ", "lightSleeper", "Says the vortex feels like home."],
  ["loveland-frog-lake-mead", "loveland-frog", "Loveland Frog at Lake Mead", "NV", "stubborn", "Ohio's frog, sunning on the houseboats."],
  ["wampus-cat-moab", "wampus-cat", "Wampus Cat in Moab", "UT", "lookout", "Watches the arches at night."],
];
const nStray = n3 + GAP_KIT.length;
const GAP_STRAY_CARDS: CryptidCard[] = GAP_STRAYS.map(([id, of, name, where, perk, note], i) => {
  const base = [...BASE_CARDS, ...WAVE2].find((c) => c.id === of) as CryptidCard;
  const { ability: _a, abilityName: _n, text: _t, ...rest } = base;
  const field: Field = { kind: "stray", where, note };
  // A perk is an extra, and Commons have none: a stray from a Common is Uncommon.
  const rarity = base.rarity === "common" ? "uncommon" : base.rarity;
  const tune: Partial<CryptidCard> = id === "loveland-frog-lake-mead" ? { grit: 4 } : {};
  return { ...tune, ...rest, id, no: nStray + 1 + i, name, of, field, rarity, cost: Math.max(1, base.cost - 1), power: Math.max(1, base.power - 1), grit: Math.max(1, base.grit - 1), states: [where], habitats: ["park"], perk, flavor: note, ...tune };
});

/**
 * Haunts that fit their stories (Dec 18: only 3 cryptids liked the Cemetery, 6 the Library, 10 the
 * Footbridge). Cards only: the Hunt's catalog keeps its own habitats.
 */
const MORE_HAUNTS: Record<string, HuntKind[]> = {
  "lady-in-white": ["graves", "bridge"],
  "ghost-town-tumbler": ["graves"],
  "sandhills-crane-ghost": ["graves"],
  "tombstone-thunderbird": ["graves"],
  "southern-swamp-ghost": ["graves"],
  "lamplit-miner": ["graves"],
  "mall-ghoul": ["graves"],
  "trail-cam-ghost": ["graves"],
  "mailbox-mimic": ["library"],
  "schoolhouse-bell": ["library", "graves"],
  glawackus: ["library"],
  mothman: ["bridge"],
  "maryland-goatman": ["bridge"],
  "phantom-hitchhiker": ["bridge"],
};
for (const c of [...BASE_CARDS, ...WAVE2, ...FIELD_VARIANTS]) {
  const more = c.type === "cryptid" && !(c.field?.kind === "stray") ? MORE_HAUNTS[c.of ?? c.id] : undefined;
  if (more && c.type === "cryptid") c.habitats = [...c.habitats, ...more.filter((h) => !c.habitats.includes(h))];
}

/** Every card: the first set, a card for every other Hunt cryptid (cards-wave2.ts), Wave 1's kit, Wave 2's field variants, the Discredit kit, the gap fillers. */
export const CARDS: Card[] = [...BASE_CARDS, ...WAVE2, ...WAVE1_KIT, ...FIELD_VARIANTS, ...DISCREDIT_KIT, ...GAP_KIT, ...GAP_STRAY_CARDS];
/** The card a field variant is a version of (the deck's copy limit goes by it). */
export const familyOf = (id: string) => {
  const c = CARD_BY_ID.get(id);
  return c && c.type === "cryptid" && c.of ? c.of : id;
};

export const CARD_BY_ID = new Map(CARDS.map((card) => [card.id, card]));
export const cardOf = (id: string): Card => {
  const card = CARD_BY_ID.get(id) ?? CARD_BY_ID.get(baseOf(id));
  if (!card) throw new Error(`No card ${id}`);
  return card;
};

// ---------------------------------------------------------------- print variants

/**
 * Print variants: rare looks of a card, pulled from packs now and then. They play exactly like the
 * card (a deck counts one as the card itself); only the look and the value change. A variant copy's
 * id is the card's id, "~", and the variant: `black-dog~shimmer`.
 */
export type Variant = "shimmer" | "nightvision" | "photo" | "gold";
/**
 * `odds`: the chance a card in a pack comes out this way (Field Photo and Gold Cast roll on the Rare
 * slot only, and only for the cards they come in: `of`).
 */
export const VARIANTS: Record<Variant, { name: string; mult: number; odds: number; cryptidsOnly: boolean; blurb: string }> = {
  shimmer: { name: "Shimmer", mult: 3, odds: 0.04, cryptidsOnly: false, blurb: "A foil sheen that catches the light." },
  nightvision: { name: "Night Vision", mult: 6, odds: 0.01, cryptidsOnly: true, blurb: "The whole card through night-vision goggles." },
  photo: { name: "Field Photo", mult: 10, odds: 0.04, cryptidsOnly: true, blurb: "Full art: the whole scene, caught on a trail cam." },
  gold: { name: "Gold Cast", mult: 25, odds: 1 / 300, cryptidsOnly: true, blurb: "A gold plaster-cast frame and a serial number: only 25 of each card, across everyone." },
};
/** How many Gold Casts of each card there will ever be. */
export const GOLD_PER_CARD = 25;
/** Field Photo: the cards with full art (the Legendaries and the Sacred cards, for now). */
/** Field Photo: Rare and up, once the card has its full-art scene (so it grows as scenes land). */
export const photoOk = (card: Card) => card.type === "cryptid" && !card.of && card.rarity !== "common" && card.rarity !== "uncommon" && (DRAWN.scene as string[]).includes(card.id);
/** Gold Cast: Ultra Rare and up. */
export const goldOk = (card: Card) => card.type === "cryptid" && !card.of && (card.rarity === "ultra" || card.rarity === "legendary" || card.rarity === "sacred");
/** A Gold Cast's serial, from its id ("mothman~gold~7" → 7), or null. */
export const goldSerial = (id: string): number | null => {
  const [, v, n] = id.split("~");
  const k = Number(n);
  return v === "gold" && Number.isInteger(k) && k >= 1 && k <= GOLD_PER_CARD ? k : null;
};
export const VARIANT_IDS = Object.keys(VARIANTS) as Variant[];
export const baseOf = (id: string) => id.split("~")[0]!;
export const variantOf = (id: string): Variant | null => {
  const v = id.split("~")[1];
  return v && v in VARIANTS ? (v as Variant) : null;
};
export const variantId = (id: string, v: Variant) => `${id}~${v}`;
/** A card or variant id the set knows. */
export const isCardId = (id: string) => {
  if (CARD_BY_ID.has(id)) return true;
  const card = CARD_BY_ID.get(baseOf(id));
  const v = variantOf(id);
  if (!card || !v) return false;
  if (v === "gold") return goldOk(card) && goldSerial(id) !== null;
  if (id.split("~").length !== 2) return false;
  if (v === "photo") return photoOk(card);
  return !VARIANTS[v].cryptidsOnly || card.type === "cryptid";
};
/** "Shimmer Black Dog", or the card's name. */
export const nameWithVariant = (id: string) => {
  const v = variantOf(id);
  if (v === "gold") return `Gold Cast ${cardOf(id).name}${goldSerial(id) ? ` #${goldSerial(id)}` : ""}`;
  return v ? `${VARIANTS[v].name} ${cardOf(id).name}` : cardOf(id).name;
};

/** The regions a cryptid is from (by its home states). */
export function regionsOf(card: CryptidCard): Region[] {
  return (Object.keys(REGIONS) as Region[]).filter((r) => card.states.some((s) => REGIONS[r].states.includes(s)));
}

/** Deck rules: 30 cards, up to 2 of a card, 1 of each Legendary. */
export const DECK_SIZE = 30;
export function deckProblem(ids: string[]): string | null {
  if (ids.length !== DECK_SIZE) return `A deck is ${DECK_SIZE} cards (this has ${ids.length}).`;
  const count = new Map<string, number>();
  for (const id of ids) {
    const card = CARD_BY_ID.get(id);
    if (!card) return "There's a card in it that isn't in the set.";
    // A field variant counts as the card it's a version of.
    count.set(familyOf(id), (count.get(familyOf(id)) ?? 0) + 1);
  }
  for (const [id, n] of count) {
    const card = cardOf(id);
    if (isLegend(card) && n > 1) return `Only one ${card.name} in a deck.`;
    if (n > 2) return `Up to two of a card (${card.name}).`;
  }
  if (![...count.keys()].some((id) => cardOf(id).type === "cryptid")) return "A deck needs cryptids.";
  return null;
}

const twice = (ids: string[]) => ids.flatMap((id) => [id, id]);
/** Two starter decks everyone has (Commons, Uncommons and a few Rares; no Legendaries). */
export const STARTERS: { id: string; name: string; blurb: string; cards: string[] }[] = [
  {
    id: "night-woods",
    name: "Night in the Woods",
    blurb: "Hounds and things in the trees, strongest after dark.",
    cards: [
      ...twice(["black-dog", "grave-hound", "alien-big-cat", "tent-flap-peeker", "hook-man", "campfire-whisperer", "culvert-crawler", "ohio-grassman", "dogman"]),
      ...twice(["night-vision", "thermal-camera", "guy-in-a-suit"]),
      "trail-camera", "cheese-curds", "cheese-curds", "fake-footprints", "snowfall", "binoculars",
    ],
  },
  {
    id: "fog-water",
    name: "Fog on the Water",
    blurb: "Serpents and lights in the fog: Rumors, Dives and Ambushes.",
    cards: [
      ...twice(["pier-lurker", "cassie", "bessie", "cadborosaurus", "honey-island", "fog-bank-figure", "covered-bridge-troll", "lady-in-white"]),
      "will-o-the-wisp", "skunk-ape",
      ...twice(["fog-rolls-in", "guy-in-a-suit", "smoked-salmon"]),
      "trail-camera", "decoy-call", "salt-line", "thermal-camera", "hushpuppies", "rain",
    ],
  },
];

/** The rulebook, as printed (and shown in the app). */
export const RULES: { title: string; body: string[] }[] = [
  {
    title: "The idea",
    body: [
      "You and a rival are on the trail of cryptids. Lure them out, set Rumors and Hoaxes, and send your cryptids prowling to be seen. Every Sighting, every set of tracks and every witness is Proof. Make your case first and you win.",
    ],
  },
  {
    title: "What you need",
    body: [
      "Each player: a deck of exactly 30 cards (up to 2 of any card, only 1 of each Legendary).",
      "The 8 Haunt cards, the Clock card, and something to count Proof, Lure and Wounds (coins or dice).",
    ],
  },
  {
    title: "Setting up",
    body: [
      "Shuffle the 8 Haunts and deal 3 face-up in a row between you. Each Haunt has one slot on your side and one on your rival's: 3 slots each.",
      "Set the Clock to Night (it moves to Day as the first turn starts) and the Sky to Clear.",
      "Shuffle your deck and draw 5. Each player may redraw once: shuffle your hand back in and draw 5 again.",
      "Pick who goes first. They skip their first draw.",
    ],
  },
  {
    title: "Your turn",
    body: [
      "1. The Clock moves on: Day, then Dusk, then Night, then Day again. It moves at the start of every turn, yours and your rival's.",
      "2. Your Camp grows by 1 (up to 6), and your Lure refills to your Camp. Unspent Lure doesn't carry over.",
      "3. Your cryptids get ready. A Stuck cryptid stays spent this turn, then it's free.",
      "4. Draw a card (2 with Fast draw). If your deck is empty, your rival gains 1 Proof instead. Then, if you have fewer than 3 cards in hand, draw up to 3.",
      "5. Then, in any order: Lure cryptids, Spread a Rumor, Confirm Rumors, play Gear, Weather and Bait, and act with your cryptids.",
      "6. End your turn. If you have more than 7 cards, discard down to 7.",
      "Fast draw is an option for a game: whoever starts it turns it on before decks are in (or before playing the computer). Then every player draws 2 a turn.",
    ],
  },
  {
    title: "Cryptids",
    body: [
      "Lure: pay its cost in Lure and put it face-up in an empty slot on your side. It's new: it can't act this turn (unless it's Swift).",
      "Each cryptid can act once a turn: Prowl, or Roam (move to another empty slot on your side), or, for serpents, Dive.",
      "Power is the damage it deals; Grit is how much it can take. Wounds stay on it. When its Wounds reach its Grit, it's Scared Off: it goes to its owner's discard pile.",
    ],
  },
  {
    title: "Fit: the real hour, place and sky",
    body: [
      "A cryptid gets +1 Power for each of these that fits it: the Clock matches its hour (Day, Dusk or Night; cryptids about at any hour never get this one), its Haunt is one of its habitats, and the Sky matches its weather.",
      "These are the real creature's habits: Mothman is out at Night, Bessie by day on the water.",
    ],
  },
  {
    title: "Night",
    body: [
      "Night is the dangerous hour. Night cryptids get +1 Grit at Night (on top of their +1 Power for the hour). Day cryptids get −1 Power at Night: they're out of their element.",
    ],
  },
  {
    title: "Haunts",
    body: [
      "Each Haunt does something for whoever's cryptid is there. Tap a Haunt at the table to see what. A Haunt card (Flash Flood, Bookmobile…) changes one for the rest of the game.",
      ...Object.entries(HAUNT_RULES).map(([k, t]) => `${HAUNTS[k as HuntKind]}: ${t}`),
    ],
  },
  {
    title: "Pairings",
    body: [
      "Some cryptids are stronger together, while both are in play:",
      "Fearsome Critters (the logging-camp tall tales, like the Squonk and the Hide-Behind): +1 Power each.",
      "Lake monsters (serpents of the water): +1 Grit each.",
      "Two cryptids from the same state: +1 Grit each.",
      "Hounds already run in packs: +1 Power with another Hound.",
    ],
  },
  {
    title: "Prowling",
    body: [
      "A ready cryptid Prowls into the enemy slot at its own Haunt (Flight: any Haunt). What it finds there:",
      "Nothing: it's a Sighting. You gain 1 Proof.",
      "An enemy cryptid: a Clash. Each deals its Power as Wounds to the other, at the same time.",
      "A Rumor: flip it over. A cryptid Ambushes: it deals its printed Power to your cryptid and then goes to the discard pile (it was only a rumor), unless it's a serpent, which stays face-up. A Hoax goes off and is discarded. Anything else is discarded and it's a Sighting after all.",
      "Scaring Off a Legendary or Sacred card also gains you 1 Proof.",
    ],
  },
  {
    title: "Rumors",
    body: [
      "Once a turn you may Spread a Rumor: put any card from your hand face-down in an empty slot on your side. It costs nothing.",
      "From your next turn on you can Confirm a cryptid Rumor: pay its cost minus 1 (at least 1) and flip it face-up. It's new.",
      "You can also Scrap one of your Rumors (discard it) at any time on your turn.",
      "Hoaxes can only be played as Rumors.",
    ],
  },
  {
    title: "Gear, Weather and Bait",
    body: [
      "Pay the cost, do what it says, discard it. Weather also sets the Sky, which stays until other Weather is played.",
      "Stuck: the cryptid stays spent on its owner's next turn.",
      "Bait is regional food: it gives extra Lure if you have a cryptid from that region in play.",
    ],
  },
  {
    title: "Tiers",
    body: [
      "Each card's tier is printed at its foot, with a mark: Common (dot), Uncommon (diamond), Rare (triangle), Ultra Rare (sun), Legendary (star) or Sacred (ring).",
      "Commons have only their body's trait. Uncommons add a perk. Rares have an ability. Ultra Rares have an ability and a perk. Legendary and Sacred cards have their own ability and a perk.",
      "Legendary and Sacred cards: only 1 of each in a deck, and Scaring one Off gains you 1 Proof (on top of anything else that happens).",
      "Print variants (Shimmer, Night Vision) are rare looks of a card: they play exactly as the card and count as it for the deck rules.",
      "Weather and season variants (Snowbound Bigfoot, say) are versions of a card with their own rule: +1 Power and +1 Grit while their weather is the Sky, or in their season by the real calendar; −1 Power otherwise. They count as their card for the deck rules: up to 2 in all, or 1 of a Legendary.",
    ],
  },
  {
    title: "Perks",
    body: [
      "A perk is a small extra that's always on, printed in bold under the trait. Thick Hide: Gear and Weather deal it 1 less Wound. In Its Element: +1 Grit while the Clock is its hour. Weatherwise: +1 Grit while the Sky is its weather.",
      "Light Sleeper: Ambushes deal it no damage. Local Legend: it costs 1 less to Lure if you've played Bait this turn. Tracker: when it Roams, look at the enemy Rumor at its new Haunt.",
      "Scavenger: when another cryptid (either side's) is Scared Off at its Haunt, 1 Wound comes off it. Stubborn: enemy cards and Hoaxes can't move it or send it back to a hand. Shy: an enemy cryptid's \"when it arrives\" ability can't pick it. Lookout: enemy Gear and Weather can't look at or discard your Rumors at its Haunt or the Haunts next to it.",
      "Extra Grit counts only while the perk's condition holds. If a cryptid's Wounds reach its Grit when the condition ends, it's Scared Off then.",
    ],
  },
  {
    title: "Sacred figures",
    body: [
      "Some cryptids are figures from the living traditions of Native nations and Native Hawaiians. Their cards are the Sacred tier.",
      "People feel differently about playing with them, so it's each player's choice. In the app it's a setting in Play, on unless you turn it off. If either player has it off, neither can use Sacred cards in that game. With printed cards, agree before you start: if either player would rather not, both leave them out.",
    ],
  },
  {
    title: "Variants",
    body: [
      "Field variants are versions of a cryptid caught somewhere or sometime special. Each counts as that cryptid for the 2-copy limit. What it needs is printed on the card. Weather and season variants get +1 Power and +1 Grit when their sky or season fits, and −1 Power when it doesn't.",
      "Migration variants (Bigfoot in Florida) get +1 Power during their trip months, and Bait counts them as from the states they're visiting. Out of those months they're lost: −1 Power, but they cost 1 less Lure. Strays are cryptids far from home: their printed cost, Power and Grit are already 1 lower, they have no ability, they get a perk from their new place, and Bait counts them as from where they strayed.",
      "Print variants (Shimmer, Night Vision, Field Photo, Gold Cast) only change the look and the value. They play exactly like the card.",
    ],
  },
  {
    title: "Winning",
    body: [
      "Proof comes in three kinds. A Photo: each Sighting. A Footprint: Scaring Off a Legendary or Sacred card, and your second enemy Scare Off (Tracks, once a game; the ghost counter shows how close you are). A Witness: Confirming a Rumor at a Haunt it likes, a Witness card (one a turn), or your rival running out of cards.",
      "You win at once with 5 Proof of at least two kinds, or a full case file (a Photo, a Footprint and a Witness) with 4 Proof in all, or 7 Proof of any kind.",
      "If both make their case at the same moment, the player whose turn it is wins. The guided first game keeps it simple: 5 Proof of any kind.",
    ],
  },
];

// ---------------------------------------------------------------- card backs

/** Card backs: the first is everyone's; the rest come with a collection goal (shown only to you). */
export const CARD_BACKS = [
  { id: "classic", name: "Pine Watch", goal: null, bg: "#1d3024", pine: "#264032", line: "#b8975a", eye: "#d9b86c" },
  { id: "storm", name: "Storm Front", goal: "field:weather", bg: "#1f2a36", pine: "#2c3b4b", line: "#8fa9c2", eye: "#cfe2f2" },
  { id: "harvest", name: "Harvest", goal: "field:season", bg: "#3b2316", pine: "#4d2e1c", line: "#c7843f", eye: "#eab36a" },
  { id: "road", name: "Open Road", goal: "field:trip", bg: "#4a3324", pine: "#5c4130", line: "#d9a066", eye: "#f2c690" },
  { id: "night", name: "Night Shift", goal: "variant:nightvision", bg: "#0f1f12", pine: "#17301b", line: "#5fd47a", eye: "#9cf5ae" },
  { id: "foil", name: "Foil", goal: "variant:shimmer", bg: "#2a2440", pine: "#363052", line: "#b3a6e6", eye: "#e2dbff" },
  { id: "gold", name: "Gold Cast", goal: "variant:gold", bg: "#16130c", pine: "#241f14", line: "#d6b15a", eye: "#f6d57e" },
  { id: "champion", name: "Champion", goal: "ladder:champion", bg: "#3a0f14", pine: "#4d1620", line: "#e7c35c", eye: "#ffe08a" },
] as const;
export type CardBack = (typeof CARD_BACKS)[number]["id"];
export const backOf = (id: string) => CARD_BACKS.find((b) => b.id === id) ?? CARD_BACKS[0];
