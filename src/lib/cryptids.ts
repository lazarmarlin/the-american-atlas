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
import { HAUNT_PER_MILLE, hauntedHour, isHaunt } from "@/lib/haunted";
import { CATALOG } from "@/lib/cryptid-catalog";
import { MIGRATION } from "@/lib/cryptid-migration";
import { ICE_RATE, skyWeight, spawnRate, tileWeatherFor, type SkyNow } from "@/lib/hunt-sky";
import { STATE_NEIGHBORS } from "@/lib/state-neighbors";
import { LAIR_MILES, LAIR_PER_MILLE, roamAt, type Roam } from "@/lib/roamer";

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
  /** Legendaries: the state its spot is in. */
  state?: string | null;
  /** Weather it shows up in (fog, rain, storm, snow…). Not checked yet. */
  weather?: string[];
  /** Only in these months (1–12), if set. */
  months?: number[];
  /** Where the story comes from: Folklore, Modern sighting, Tall tale, Indigenous, Original… */
  origin?: string;
  /** A traditional figure of a living culture: told with credit to its people and met, not caught
   *  (no rolled traits or nicknames, no bait, no trading). */
  sacred?: boolean;
  /** Whose tradition, for sacred figures ("Tlingit", "Hawaiian"…). */
  tradition?: string;
  /** Made up for the game. */
  original?: boolean;
  /** Its home, in words. */
  home?: string;
  /** Gear that helps (round two). */
  gear?: string;
  /** Regional food that draws it (round two). */
  bait?: string;
  /** First reported. */
  first?: string;
  /** Has a hard night-forest variant (round two). */
  nightVariant?: boolean;
  /** New and not released yet: only the test app sees it (and the server, when the test app asks). */
  preview?: boolean;
};

/** The team-approved catalog (generated from the sheet: see cryptid-catalog.ts). */
export const CREATURES: Creature[] = CATALOG;

export const creatureById = new Map(CREATURES.map((c) => [c.id, c]));

/** The test app (Atlas Test): it also gets creatures that aren't released yet (preview). */
export const TEST_APP = import.meta.env?.VITE_UPDATE_CHANNEL === "test";
/** The creatures this app shows: released ones, and (in the test app) new ones not released yet. */
export const SHOWN_CREATURES: Creature[] = TEST_APP ? CREATURES : CREATURES.filter((c) => !c.preview);

export const WINDOW_MS = 2 * 60 * 60 * 1000;
/** The window a time falls in (shared by everyone). */
export const windowOf = (ms: number) => Math.floor(ms / WINDOW_MS);
/** Legendaries turn up for hunters from this level; creatures passing through or straying over from this one. */
export const LEGEND_LEVEL = 5;
export const PASSING_LEVEL = 3;
/** How close a sighting has to be (the hunt's own; City squares' "I'm here" is CARD_REACH_FEET). */
export const SIGHT_FEET = 100;
/**
 * With binoculars, from this far (feet): for a spot you can't walk to (the end of a fenced-off dock,
 * across water, private land). One pair of binoculars, on top of the gear it takes. As far as the
 * close-up tracks show (cryptid-hunt.tsx trackMark): see fresh tracks, and the binoculars reach.
 */
export const FAR_FEET = 800;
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

/** In season: no months set, or this month (local to the spot, near enough) is one of them. */
export function monthOk(months: number[] | undefined, ms: number) {
  return !months?.length || months.includes(new Date(ms).getUTCMonth() + 1);
}

/**
 * Where a regional creature is this month: its home states, or the states it travels to in this
 * part of the year (cryptid-migration.ts). Undefined: it's everywhere.
 */
export function statesNow(c: Creature, ms: number): string[] | undefined {
  if (!c.states) return undefined;
  const month = new Date(ms).getUTCMonth() + 1;
  return MIGRATION[c.id]?.find((leg) => leg.months.includes(month))?.states ?? c.states;
}

/** The states a migrating creature passes through this month, on its way: it turns up there now and then. */
export function viaNow(c: Creature, ms: number): string[] {
  if (!c.states) return [];
  const month = new Date(ms).getUTCMonth() + 1;
  return MIGRATION[c.id]?.find((leg) => leg.months.includes(month))?.via ?? [];
}

/** The states bordering where a creature is this month (wherever it's migrated to): it strays over now and then. */
export function straysNow(c: Creature, ms: number): string[] {
  const where = statesNow(c, ms);
  if (!where) return [];
  const out = new Set<string>();
  for (const st of where) for (const n of STATE_NEIGHBORS[st] ?? []) if (!where.includes(n)) out.add(n);
  return [...out];
}

export const WHEN_NAMES: Record<When, string> = { any: "Any time", day: "Daytime", dusk: "Dusk and dawn", evening: "Evenings (7–11pm)" };

/** How likely each is to be the one at a spot: a common, a regional at home, and one just passing through (rare). */
const COMMON_WEIGHT = 12;
const REGIONAL_WEIGHT = 8;
const PASSING_WEIGHT = 1;
const PASSING_EVERY = 8;

/** Spawns a spot gets: about a third of spots have something in a window. */
const SPAWN_PER_MILLE = 350;
const LEGEND_PER_MILLE = 600;

export type Spawn = { creature: Creature; spot: HuntSpot; window: number };

/** Legendaries that can go wandering: released, with a home point, and not sacred figures. */
export const WANDERERS: string[] = CREATURES.filter((c) => c.tier === "legendary" && c.point && !c.preview && !c.sacred).map((c) => c.id);

/** Where this month's wandering legendary is (roamer.ts). */
export function wandererAt(at: number): Roam | null {
  return roamAt(at, WANDERERS);
}

/** A ghost: something that glows and keeps to ruins or cemeteries (not the sacred ones, and no legendaries). */
export function isGhost(c: Creature) {
  return c.tier !== "legendary" && !c.sacred && c.body === "glow" && (c.habitats.includes("ruins") || c.habitats.includes("graves"));
}

/**
 * What's at each spot in a window. `stateOf` says which state a spot is in
 * (regionals only show up in theirs). Legendaries take the spot nearest
 * their point.
 */
export function spawnsFor(
  spots: HuntSpot[],
  window: number,
  stateOf: (lat: number, lon: number) => string | null,
  now = window * WINDOW_MS + WINDOW_MS / 2,
  /** With creatures not released yet (the test app, and the server checking a test app's catch). */
  preview = false,
  /** The hunter's level: legendaries and creatures passing through or straying over wait for higher levels. */
  level = 99,
  /**
   * The weather at a spot (hunt-sky.ts): by default the phone's copy for the spot's tile; the server
   * passes its own. `false`: the rules from before weather and sky events (the server, for older apps).
   */
  weather?: ((spot: HuntSpot) => SkyNow | null) | false,
  /**
   * Your Atlas road trips (atlas-hunt.ts): for a spot's state, the other states your routes link it
   * to. Their regionals can turn up there now and then, like ones passing through.
   */
  corridors?: Record<string, string[]>,
): Spawn[] {
  const legacy = weather === false;
  const weatherAt = weather === false ? () => null : (weather ?? ((spot: HuntSpot) => tileWeatherFor(huntTile(spot[3], spot[4]), window)));
  const pool = preview ? CREATURES : CREATURES.filter((c) => !c.preview);
  const out: Spawn[] = [];
  const legendAt = new Map<string, Creature>();
  const roam = legacy ? null : wandererAt(now);
  for (const creature of pool) {
    if (creature.tier !== "legendary" || !creature.point || level < LEGEND_LEVEL) continue;
    // This month's Wanderer has left home: it turns up near its lair instead.
    const roaming = roam?.id === creature.id;
    const [plat, plon] = roaming ? roam.lair : creature.point;
    let best: HuntSpot | null = null;
    let bestFeet = (roaming ? LAIR_MILES : LEGEND_MILES) * 5280;
    for (const spot of spots) {
      const feet = feetBetween(plat, plon, spot[3], spot[4]);
      if (feet < bestFeet) {
        bestFeet = feet;
        best = spot;
      }
    }
    if (!best) continue;
    if (roaming) {
      // On the road it keeps its hours but not its months, and shows itself less.
      if (!whenOk(creature.when, sunHour(now, best[4]))) continue;
      if (hash(`${creature.id}|${window}|roam`) % 1000 >= LAIR_PER_MILLE) continue;
    } else {
      if (!whenOk(creature.when, sunHour(now, best[4])) || !monthOk(creature.months, now)) continue;
      if (hash(`${creature.id}|${window}`) % 1000 >= LEGEND_PER_MILLE) continue;
    }
    legendAt.set(best[0], creature);
  }
  // Where each creature is this window: its states (migrated or home), and where it strays or passes through.
  const reach = new Map(pool.map((c) => [c.id, { where: statesNow(c, now), extra: new Set([...viaNow(c, now), ...straysNow(c, now)]) }]));
  for (const spot of spots) {
    const legend = legendAt.get(spot[0]);
    if (legend) {
      out.push({ creature: legend, spot, window });
      continue;
    }
    const h = hash(`${spot[0]}|${window}`);
    const hour = sunHour(now, spot[4]);
    const sky = legacy ? null : weatherAt(spot);
    const iced = Boolean(sky?.frozen) && spot[1] === "water";
    // A ghost town after dark: haunted. Ghosts only, any hour of the night, and far more often.
    const haunted = isHaunt(spot) && hauntedHour(hour);
    if (h % 1000 >= (haunted ? HAUNT_PER_MILLE : legacy ? SPAWN_PER_MILLE : spawnRate(SPAWN_PER_MILLE, now, hour) + (iced ? ICE_RATE : 0))) continue;
    let state: string | null | undefined;
    // Passing through on its way somewhere: it can turn up, but rarely.
    const passing = new Set<string>();
    const fits = pool.filter((c) => {
      if (haunted) {
        if (!isGhost(c) || !monthOk(c.months, now)) return false;
      } else if (c.tier === "legendary" || !c.habitats.includes(spot[1]) || !whenOk(c.when, hour) || !monthOk(c.months, now)) return false;
      // Everywhere (commons, and the few regionals with no states), or only in its states (this month's, as it migrates).
      const r = reach.get(c.id)!;
      if (!r.where) return true;
      state ??= stateOf(spot[3], spot[4]);
      if (!state) return false;
      if (r.where.includes(state)) return true;
      // Passing through on its way, or straying over the line from a state next door: only now and then
      // (one window in PASSING_EVERY at a spot), and even then a long shot.
      if (level >= PASSING_LEVEL && r.extra.has(state) && hash(`${spot[0]}|${window}|${c.id}|passing`) % PASSING_EVERY === 0) {
        passing.add(c.id);
        return true;
      }
      // Along a route you've driven from its home state: a road-trip traveler, just as rare.
      const linked = corridors?.[state];
      if (level >= PASSING_LEVEL && linked && c.tier === "regional" && r.where.some((w) => linked.includes(w)) && hash(`${spot[0]}|${window}|${c.id}|road`) % PASSING_EVERY === 0) {
        passing.add(c.id);
        return true;
      }
      return false;
    });
    if (!fits.length) continue;
    // Weights in tenths, so the weather's and sky's multipliers stay whole numbers.
    const weights = fits.map((c) => {
      const w = passing.has(c.id) ? PASSING_WEIGHT : c.tier === "regional" ? REGIONAL_WEIGHT : COMMON_WEIGHT;
      return legacy ? w : Math.max(1, Math.round(w * 10 * skyWeight(c, sky, now, hour, spot[1])));
    });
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
  /** A specimen found along with this catch (its creature's id), for the Shelf. */
  found?: string | null;
  /** Your pet along leveled up with this catch. */
  petUp?: { name: string; level: number } | null;
  caughtAt: number;
};

const SIZES: [string, number][] = [["Runt", 10], ["Small", 25], ["Average", 35], ["Large", 22], ["Huge", 8]];
const MARKINGS = ["Plain", "Striped", "Spotted", "Scarred", "Two-tone", "Speckled"];
const TEMPERS = ["Shy", "Curious", "Grumpy", "Playful", "Sleepy", "Bold"];
const NICK_A = ["Old", "Big", "Little", "Mossy", "Muddy", "Crooked", "Midnight", "Lucky", "Grim", "Sweet"];
const NICK_B = ["Pete", "Mae", "Hank", "Lou", "Gus", "Dot", "Earl", "June", "Buck", "Pearl"];

/** The seed a catch's traits are rolled from: the same creature at the same spot in the same window
 *  is the same individual (so the camera can show its size before the catch). */
export function catchSeed(spotId: string, win: number, kind: string) {
  return `${spotId}|${win}|${kind}`;
}

/** A repeatable random number source from a seed (0 ≤ n < 1). */
export function seededRandom(seed: string): () => number {
  let h = 2166136261;
  for (let i = 0; i < seed.length; i++) h = Math.imul(h ^ seed.charCodeAt(i), 16777619);
  let a = h >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** The size trait the creature will have (what the camera shows), or "" for a sacred figure. */
export function sizeTraitFor(creature: Creature, seed: string | undefined): string {
  if (!seed || creature.sacred) return "";
  return rollTraits(seededRandom(seed)).traits.size;
}

/** Rolls a catch's traits (on the server, from a random number source; seeded, see catchSeed). */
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

type CryptidBadge = { id: string; group: "Cryptids"; name: string; detail: string; have: number; total: number; earned: boolean };

export function cryptidBadges(specimens: { kind: string; state: string; notable: unknown; form?: string }[]): CryptidBadge[] {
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
    ["cryptid:legend:all", "Every legendary", "Catch every legendary.", legends.size, CREATURES.filter((c) => c.tier === "legendary" && c.point).length],
    ["cryptid:group", "Expedition", "Catch something with friends on a group hunt.", specimens.filter((s) => s.form === "group").length, 1],
    ["cryptid:notable", "Somebody special", "Catch a notable individual (a giant, an albino or an odd-marked one).", notables, 1],
  ];
  return defs.map(([id, name, detail, have, total]) => ({ id, group: "Cryptids", name, detail, have: Math.min(have, total), total, earned: have >= total }));
}

// --- Group hunts: two or more friends at the same hunt spot (checked in within GROUP_MINUTES)
// may draw a legendary there for the group (GROUP_DRAW: not every spot, not every window); three
// of you, maybe one of the rarest. One group legendary a day each (GROUP_PER_DAY, hunt.ts).

export const GROUP_MINUTES = 20;
/** A group legendary is a team photo: everyone gathered has this long after the first shot to get theirs. */
export const TEAM_SHOT_MS = 60_000;
/** The chance a spot draws one out this window: two of you, and three or more. */
export const GROUP_DRAW = { two: 0.25, three: 0.35 };
/** Group legendaries each person can catch in a day (a rolling 24 hours). */
export const GROUP_PER_DAY = 1;

/** What turns up for a group at a spot this window, if anything: a legendary, the rarer ones for three or more. */
export function groupCreature(spotId: string, win: number, size: number, preview = false): Creature | null {
  const legends = (preview ? CREATURES : CREATURES.filter((c) => !c.preview)).filter((c) => c.tier === "legendary" && !c.sacred);
  if (size < 2 || !legends.length) return null;
  // Most spots, most windows: nothing (the same for everyone there; hash01-style roll).
  const roll = (hash(`${spotId}|${win}|group-draw|${size >= 3 ? 3 : 2}`) % 10_000) / 10_000;
  if (roll >= (size >= 3 ? GROUP_DRAW.three : GROUP_DRAW.two)) return null;
  // The rarer half (by catalog order, which runs famous to obscure) needs three.
  const pool = size >= 3 ? legends : legends.slice(0, Math.ceil(legends.length / 2));
  return pool[hash(`${spotId}|${win}|group|${size >= 3 ? 3 : 2}`) % pool.length]!;
}
