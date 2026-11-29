/**
 * Cryptid Hunt: the creatures, and where and when they show up.
 *
 * Spawns are worked out the same way on every phone and on the server, from
 * a hunt spot (a trailhead, overlook, pier, park… from OpenStreetMap) and the
 * two-hour window: nothing is stored until someone catches one.
 *
 * The creature list is the MVP set, picked from the catalog sheet until the
 * team's review settles it.
 */

/** What kind of public place a hunt spot is (from OpenStreetMap). */
export type HuntKind = "woods" | "high" | "water" | "park" | "graves" | "ruins" | "bridge" | "library";

/** [id, kind, name, lat, lon] */
export type HuntSpot = [string, HuntKind, string, number, number];

export const HUNT_KIND_NAMES: Record<HuntKind, string> = {
  woods: "Trailhead",
  high: "Overlook",
  water: "Water's edge",
  park: "Park",
  graves: "Cemetery",
  ruins: "Ruins",
  bridge: "Footbridge",
  library: "Library",
};

export type Tier = "common" | "regional" | "legendary";
/** day: 7am–6pm · dusk: 5–9pm and 5–8am · evening: 7–11pm (local sun time). */
export type When = "any" | "day" | "dusk" | "evening";
export type Body = "biped" | "beast" | "serpent" | "winged" | "small" | "glow" | "hound" | "hopper";

export type Creature = {
  id: string;
  name: string;
  tier: Tier;
  habitats: HuntKind[];
  /** Regionals: the states it lives in. */
  states?: string[];
  /** Legendaries: its one real spot [lat, lon]; it shows up at the hunt spot nearest it (within LEGEND_MILES). */
  point?: [number, number];
  when: When;
  body: Body;
  color: string;
  legend: string;
};

export const CREATURES: Creature[] = [
  // Legendaries
  { id: "jackalope", name: "Jackalope", tier: "legendary", habitats: [], point: [42.7597, -105.3822], when: "dusk", body: "hopper", color: "#b08a5a", legend: "Antlered jackrabbit that sings in cowboy voices. Douglas, Wyoming is its capital." },
  { id: "mothman", name: "Mothman", tier: "legendary", habitats: [], point: [38.8445, -82.1371], when: "evening", body: "winged", color: "#5a4a4a", legend: "Red-eyed winged man seen around Point Pleasant in 1966." },
  { id: "jersey-devil", name: "Jersey Devil", tier: "legendary", habitats: [], point: [39.6427, -74.6466], when: "evening", body: "winged", color: "#6b3b2e", legend: "Mother Leeds' 13th child, hooved and winged, flew up the chimney into the Pine Barrens." },
  // Regional legends
  { id: "bigfoot", name: "Bigfoot", tier: "regional", habitats: ["woods", "high"], states: ["WA", "OR", "CA", "ID"], when: "any", body: "biped", color: "#6d5238", legend: "The big one, seen across the forested Northwest." },
  { id: "skunk-ape", name: "Skunk Ape", tier: "regional", habitats: ["water", "woods"], states: ["FL"], when: "dusk", body: "biped", color: "#5f6b3a", legend: "Stinking swamp ape of the Florida backcountry." },
  { id: "fouke", name: "Fouke Monster", tier: "regional", habitats: ["woods", "water"], states: ["AR"], when: "evening", body: "biped", color: "#4e3b2c", legend: "Hairy creature of Boggy Creek, near Fouke." },
  { id: "champ", name: "Champ", tier: "regional", habitats: ["water"], states: ["VT", "NY"], when: "day", body: "serpent", color: "#3f6b6a", legend: "Long-necked monster of Lake Champlain." },
  { id: "hodag", name: "Hodag", tier: "regional", habitats: ["woods", "park"], states: ["WI"], when: "any", body: "beast", color: "#3c4a2e", legend: "Horned, spiked lumber-camp beast first 'caught' in Rhinelander." },
  { id: "lizard-man", name: "Lizard Man", tier: "regional", habitats: ["water", "woods"], states: ["SC"], when: "evening", body: "biped", color: "#3f7a3a", legend: "Green, three-toed lizard man of Scape Ore Swamp." },
  { id: "dogman", name: "Dogman", tier: "regional", habitats: ["woods"], states: ["MI"], when: "evening", body: "hound", color: "#3a3330", legend: "Seven-foot dog-headed man of northern Michigan." },
  { id: "snallygaster", name: "Snallygaster", tier: "regional", habitats: ["high", "woods"], states: ["MD"], when: "dusk", body: "winged", color: "#4b5a6b", legend: "One-eyed dragon-bird of Frederick County. Hex signs keep it off barns." },
  { id: "mogollon", name: "Mogollon Monster", tier: "regional", habitats: ["woods", "high"], states: ["AZ"], when: "evening", body: "biped", color: "#5a4636", legend: "Arizona's foul-smelling Bigfoot of the Mogollon Rim." },
  { id: "honey-island", name: "Honey Island Swamp Monster", tier: "regional", habitats: ["water", "woods"], states: ["LA"], when: "dusk", body: "biped", color: "#6a6a5a", legend: "Gray-haired, yellow-eyed swamp ape near Slidell." },
  // Commons (original creatures)
  { id: "tick-mite", name: "Trailhead Tick-Mite", tier: "common", habitats: ["woods"], when: "day", body: "small", color: "#8a6d3b", legend: "Hitchhikes on your boot. Harmless. Annoying." },
  { id: "swamp-glim", name: "Swamp Glim", tier: "common", habitats: ["water"], when: "dusk", body: "glow", color: "#6fd18a", legend: "A floating green glow-light that blinks in patterns." },
  { id: "grave-hound", name: "Grave Hound", tier: "common", habitats: ["graves"], when: "day", body: "hound", color: "#9a9a9a", legend: "A polite ghost-dog that guards old cemeteries." },
  { id: "culvert-grub", name: "Culvert Grub", tier: "common", habitats: ["bridge", "water"], when: "any", body: "serpent", color: "#7a6a52", legend: "Lives under bridges and in drainpipes. Hums when trucks pass." },
  { id: "shusher", name: "Library Shusher", tier: "common", habitats: ["library"], when: "day", body: "small", color: "#7a5a8a", legend: "Tiny, dusty, very strict about noise." },
  { id: "canyon-echo", name: "Canyon Echo", tier: "common", habitats: ["high", "ruins"], when: "any", body: "glow", color: "#c9a26b", legend: "Repeats what you said, slightly wrong." },
  { id: "bench-gremlin", name: "Bench Gremlin", tier: "common", habitats: ["park"], when: "day", body: "small", color: "#5a7a8a", legend: "Lives under park benches and steals the last crumb." },
];

export const creatureById = new Map(CREATURES.map((c) => [c.id, c]));

export const WINDOW_MS = 2 * 60 * 60 * 1000;
/** The window a time falls in (shared by everyone). */
export const windowOf = (ms: number) => Math.floor(ms / WINDOW_MS);
/** How close a sighting has to be: the same 100 feet as "I'm here". */
export const SIGHT_FEET = 100;
/** Tracks show up this far out. */
export const TRACKS_MILES = 0.5;
/** A legendary shows up at the hunt spot nearest its point, if one is this close. */
export const LEGEND_MILES = 1.5;
/** No sightings above this speed. */
export const HUNT_MAX_MPH = 15;
/** Catches of one kind a day. */
export const DAILY_CAP: Record<Tier, number> = { common: 10, regional: 5, legendary: 2 };

/** FNV-1a: a quick, stable hash, the same on every phone and the server. */
export function hash(text: string): number {
  let h = 0x811c9dc5;
  for (let i = 0; i < text.length; i++) {
    h ^= text.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return h >>> 0;
}

export function feetBetween(lat1: number, lon1: number, lat2: number, lon2: number) {
  const r = 20_902_231; // the Earth's radius in feet
  const dLat = ((lat2 - lat1) * Math.PI) / 180;
  const dLon = ((lon2 - lon1) * Math.PI) / 180;
  const a = Math.sin(dLat / 2) ** 2 + Math.cos((lat1 * Math.PI) / 180) * Math.cos((lat2 * Math.PI) / 180) * Math.sin(dLon / 2) ** 2;
  return 2 * r * Math.asin(Math.min(1, Math.sqrt(a)));
}

/** The sun's hour at a place (from its longitude), near enough for day and night. */
export function sunHour(ms: number, lon: number) {
  const h = (ms / 3_600_000 + lon / 15) % 24;
  return h < 0 ? h + 24 : h;
}

export function whenOk(when: When, hour: number) {
  if (when === "any") return true;
  if (when === "day") return hour >= 7 && hour < 18;
  if (when === "dusk") return (hour >= 17 && hour < 21) || (hour >= 5 && hour < 8);
  return hour >= 19 && hour < 23;
}

export const WHEN_NAMES: Record<When, string> = { any: "Any time", day: "Daytime", dusk: "Dusk and dawn", evening: "Evenings (7–11pm)" };

/** Spawns a spot gets: about a third of spots have something in a window. */
const SPAWN_PER_MILLE = 350;
const LEGEND_PER_MILLE = 600;

export type Spawn = { creature: Creature; spot: HuntSpot; window: number };

/**
 * What's at each spot in a window. `stateOf` says which state a spot is in
 * (regionals only show up in theirs). Legendaries take the spot nearest
 * their point.
 */
export function spawnsFor(spots: HuntSpot[], window: number, stateOf: (lat: number, lon: number) => string | null, now = window * WINDOW_MS + WINDOW_MS / 2): Spawn[] {
  const out: Spawn[] = [];
  const legendAt = new Map<string, Creature>();
  for (const creature of CREATURES) {
    if (creature.tier !== "legendary" || !creature.point) continue;
    const [plat, plon] = creature.point;
    let best: HuntSpot | null = null;
    let bestFeet = LEGEND_MILES * 5280;
    for (const spot of spots) {
      const feet = feetBetween(plat, plon, spot[3], spot[4]);
      if (feet < bestFeet) {
        bestFeet = feet;
        best = spot;
      }
    }
    if (!best) continue;
    if (!whenOk(creature.when, sunHour(now, best[4]))) continue;
    if (hash(`${creature.id}|${window}`) % 1000 >= LEGEND_PER_MILLE) continue;
    legendAt.set(best[0], creature);
  }
  for (const spot of spots) {
    const legend = legendAt.get(spot[0]);
    if (legend) {
      out.push({ creature: legend, spot, window });
      continue;
    }
    const h = hash(`${spot[0]}|${window}`);
    if (h % 1000 >= SPAWN_PER_MILLE) continue;
    const hour = sunHour(now, spot[4]);
    let state: string | null | undefined;
    const fits = CREATURES.filter((c) => {
      if (c.tier === "legendary" || !c.habitats.includes(spot[1]) || !whenOk(c.when, hour)) return false;
      if (c.tier === "common") return true;
      state ??= stateOf(spot[3], spot[4]);
      return Boolean(state && c.states?.includes(state));
    });
    if (!fits.length) continue;
    const weights = fits.map((c) => (c.tier === "regional" ? 4 : 6));
    let pick = hash(`${spot[0]}|${window}|pick`) % weights.reduce((a, b) => a + b, 0);
    let chosen = fits[0]!;
    for (let i = 0; i < fits.length; i++) {
      pick -= weights[i]!;
      if (pick < 0) {
        chosen = fits[i]!;
        break;
      }
    }
    out.push({ creature: chosen, spot, window });
  }
  return out;
}

/** Where its tracks are drawn: an area near (not on) the spot, so you have to look. */
export function tracksArea(spawn: Spawn): { lat: number; lon: number; feet: number } {
  const h = hash(`${spawn.spot[0]}|${spawn.window}|tracks`);
  const angle = ((h % 3600) / 3600) * Math.PI * 2;
  const off = 150 + ((h >>> 12) % 450); // 150–600 feet off
  const lat = spawn.spot[3] + (off * Math.cos(angle)) / 364_000;
  const lon = spawn.spot[4] + (off * Math.sin(angle)) / (364_000 * Math.cos((spawn.spot[3] * Math.PI) / 180));
  return { lat, lon, feet: 900 };
}

/** z10 map tiles (about 24 miles across, 18–20 in most of the US): hunt spots are looked up (by a phone) and kept a tile at a time. */
export const HUNT_TILE_ZOOM = 10;
export function huntTile(lat: number, lon: number) {
  const n = 2 ** HUNT_TILE_ZOOM;
  const x = Math.floor(((lon + 180) / 360) * n);
  const r = (lat * Math.PI) / 180;
  const y = Math.floor(((1 - Math.log(Math.tan(r) + 1 / Math.cos(r)) / Math.PI) / 2) * n);
  return `${x}/${y}`;
}
export function huntTileBox(tile: string): [number, number, number, number] {
  const [x, y] = tile.split("/").map(Number) as [number, number];
  const n = 2 ** HUNT_TILE_ZOOM;
  const lonOf = (tx: number) => (tx / n) * 360 - 180;
  const latOf = (ty: number) => (Math.atan(Math.sinh(Math.PI * (1 - (2 * ty) / n))) * 180) / Math.PI;
  return [latOf(y + 1), lonOf(x), latOf(y), lonOf(x + 1)];
}
/** The tiles within a mile of a fix (one, or up to four near a corner). */
export function huntTilesNear(lat: number, lon: number): string[] {
  const dLat = 1 / 69;
  const dLon = 1 / (69 * Math.cos((lat * Math.PI) / 180));
  return [...new Set([huntTile(lat, lon), huntTile(lat + dLat, lon + dLon), huntTile(lat - dLat, lon - dLon), huntTile(lat + dLat, lon - dLon), huntTile(lat - dLat, lon + dLon)])];
}

// --- Specimens

export type Traits = { size: string; markings: string; temperament: string };
export type Notable = { kind: "Giant" | "Albino" | "Odd-marked"; nickname: string } | null;

export type Specimen = {
  id: string;
  kind: string;
  form: string;
  /** The hunt spot and two-hour window it was caught in (one catch per spot per window). */
  spotId: string;
  win: number;
  /** Caught in the test app's lab (doesn't count, and the real app doesn't show it). */
  test?: boolean;
  spotName: string;
  spotKind: HuntKind;
  state: string;
  county: string;
  lat: number;
  lon: number;
  traits: Traits;
  notable: Notable;
  caughtAt: number;
};

const SIZES: [string, number][] = [["Runt", 10], ["Small", 25], ["Average", 35], ["Large", 22], ["Huge", 8]];
const MARKINGS = ["Plain", "Striped", "Spotted", "Scarred", "Two-tone", "Speckled"];
const TEMPERS = ["Shy", "Curious", "Grumpy", "Playful", "Sleepy", "Bold"];
const NICK_A = ["Old", "Big", "Little", "Mossy", "Muddy", "Crooked", "Midnight", "Lucky", "Grim", "Sweet"];
const NICK_B = ["Pete", "Mae", "Hank", "Lou", "Gus", "Dot", "Earl", "June", "Buck", "Pearl"];

/** Rolls a catch's traits (on the server, from a random number source). */
export function rollTraits(random: () => number): { traits: Traits; notable: Notable } {
  const pickWeighted = (list: [string, number][]) => {
    let r = random() * list.reduce((a, [, w]) => a + w, 0);
    for (const [v, w] of list) {
      r -= w;
      if (r < 0) return v;
    }
    return list[list.length - 1]![0];
  };
  const pick = (list: string[]) => list[Math.floor(random() * list.length)]!;
  const traits = { size: pickWeighted(SIZES), markings: pick(MARKINGS), temperament: pick(TEMPERS) };
  // About 1 in 50 is someone.
  if (random() >= 1 / 50) return { traits, notable: null };
  const kind = pick(["Giant", "Albino", "Odd-marked"]) as "Giant" | "Albino" | "Odd-marked";
  if (kind === "Giant") traits.size = "Giant";
  return { traits, notable: { kind, nickname: `${pick(NICK_A)} ${pick(NICK_B)}` } };
}

/** How good a specimen is, for "best on top": notables, then size. */
export function specimenRank(s: Specimen) {
  const sizes = ["Runt", "Small", "Average", "Large", "Huge", "Giant"];
  return (s.notable ? 100 : 0) + sizes.indexOf(s.traits.size);
}

// --- Badges (the Cryptids group, in the badge list)

export type CryptidBadge = { id: string; group: "Cryptids"; name: string; detail: string; have: number; total: number; earned: boolean };

export function cryptidBadges(specimens: { kind: string; state: string; notable: unknown }[]): CryptidBadge[] {
  const kinds = new Set(specimens.map((s) => s.kind));
  const legends = new Set(specimens.filter((s) => creatureById.get(s.kind)?.tier === "legendary").map((s) => s.kind));
  const regionals = CREATURES.filter((c) => c.tier === "regional");
  const states = new Set(specimens.map((s) => s.state).filter(Boolean));
  const notables = specimens.filter((s) => s.notable).length;
  const defs: [string, string, string, number, number][] = [
    ["cryptid:first", "First sighting", "Catch your first cryptid.", specimens.length, 1],
    ["cryptid:10", "Field researcher", "Catch 10 cryptids.", specimens.length, 10],
    ["cryptid:50", "Case closed", "Catch 50 cryptids.", specimens.length, 50],
    ["cryptid:kinds:5", "Five of a kind… five kinds", "Catch 5 different kinds.", kinds.size, 5],
    ["cryptid:regional:3", "Out of your range", "Catch 3 different regional legends.", regionals.filter((c) => kinds.has(c.id)).length, 3],
    ["cryptid:states:5", "Monster road trip", "Catch cryptids in 5 states.", states.size, 5],
    ["cryptid:legend:1", "Legend hunter", "Catch a legendary.", legends.size, 1],
    ["cryptid:legend:all", "Every legendary", "Catch every legendary.", legends.size, CREATURES.filter((c) => c.tier === "legendary").length],
    ["cryptid:notable", "Somebody special", "Catch a notable individual (a giant, an albino or an odd-marked one).", notables, 1],
  ];
  return defs.map(([id, name, detail, have, total]) => ({ id, group: "Cryptids", name, detail, have: Math.min(have, total), total, earned: have >= total }));
}
