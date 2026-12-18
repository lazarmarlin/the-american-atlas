/**
 * "Not sure where to go?" on a Trip plan: how long you've got, what you're into, and where you'd
 * start, and it suggests a few destinations: areas with several places you haven't been, close
 * enough for the time, weighted toward the kinds of places you keep going to and states you
 * haven't been to yet. Works on the phone with no AI (the AI, when asked, only picks among these
 * and says why: trip-ideas-ai.ts).
 */
import { milesBetween, type LatLon, type PoolPlace } from "@/lib/board-places";

/** How long the trip is: how far you'd drive one way, and how big an area a destination is. */
export const TRIP_LENGTHS = [
  { id: "afternoon", label: "An afternoon", days: 0, oneWay: 60, spread: 10 },
  { id: "day", label: "A day trip", days: 1, oneWay: 120, spread: 15 },
  { id: "weekend", label: "A weekend", days: 2, oneWay: 270, spread: 30 },
  { id: "long", label: "3 or 4 days", days: 4, oneWay: 420, spread: 45 },
  { id: "week", label: "A week", days: 7, oneWay: 660, spread: 70 },
  { id: "two", label: "Two weeks", days: 14, oneWay: 1200, spread: 110 },
] as const;
export type TripLength = (typeof TRIP_LENGTHS)[number];
export type TripLengthId = TripLength["id"];

/** The length that fits a trip's dates (its number of days). */
export function lengthForDays(days: number | null): TripLengthId {
  if (!days || days < 1) return "weekend";
  if (days === 1) return "day";
  if (days <= 2) return "weekend";
  if (days <= 4) return "long";
  if (days <= 9) return "week";
  return "two";
}

/** What you might be into, and the kinds of place that go with it. */
export const INTERESTS = [
  { id: "outdoors", label: "Parks and nature", emoji: "🌲", kinds: ["park", "forest", "refuge", "peak", "geo", "highpoint", "railtrail", "cave"] },
  { id: "water", label: "Waterfalls, beaches, lakes", emoji: "🌊", kinds: ["waterfall", "beach", "lake", "seashore", "hotspring", "lighthouse"] },
  { id: "history", label: "History", emoji: "🏛️", kinds: ["fort", "battlefield", "president", "capitol", "ship", "railroad", "unesco"] },
  { id: "odd", label: "Roadside oddities", emoji: "🗿", kinds: ["roadside", "landmark", "drivein", "lost"] },
  { id: "eerie", label: "Ghost towns and ruins", emoji: "🏚️", kinds: ["ghost", "ruins", "cemetery", "lost"] },
  { id: "food", label: "Food and drink", emoji: "🍽️", kinds: ["diner", "winery", "brewery", "distillery"] },
  { id: "museums", label: "Museums", emoji: "🖼️", kinds: ["museum", "aviation", "space", "observatory"] },
  { id: "fun", label: "Rides and family fun", emoji: "🎢", kinds: ["amusement", "zoo", "garden", "ski"] },
  { id: "views", label: "Big views and big builds", emoji: "🌉", kinds: ["bridge", "dam", "span", "tunnel", "pass", "peak"] },
  { id: "cryptids", label: "Cryptid country", emoji: "👣", kinds: ["cryptid"] },
] as const;
export type InterestId = (typeof INTERESTS)[number]["id"];

/** Every kind any interest asks for (what to load when nothing's picked: all of it). */
export const IDEA_KINDS = [...new Set(INTERESTS.flatMap((i) => i.kinds as readonly string[]))].filter((k) => k !== "cryptid");

/** Kind words for "4 waterfalls", "a ghost town". */
const KIND_WORDS: Record<string, [string, string]> = {
  park: ["park", "parks"], forest: ["forest", "forests"], refuge: ["wildlife refuge", "wildlife refuges"], peak: ["peak", "peaks"], geo: ["natural wonder", "natural wonders"],
  highpoint: ["state high point", "state high points"], railtrail: ["rail trail", "rail trails"], cave: ["cave", "caves"], waterfall: ["waterfall", "waterfalls"], beach: ["beach", "beaches"],
  lake: ["lake", "lakes"], seashore: ["seashore", "seashores"], hotspring: ["hot spring", "hot springs"], lighthouse: ["lighthouse", "lighthouses"], fort: ["fort", "forts"],
  battlefield: ["battlefield", "battlefields"], president: ["presidential site", "presidential sites"], capitol: ["capitol", "capitols"], ship: ["historic ship", "historic ships"],
  railroad: ["historic railroad", "historic railroads"], unesco: ["World Heritage site", "World Heritage sites"], roadside: ["roadside oddity", "roadside oddities"], landmark: ["landmark", "landmarks"],
  drivein: ["drive-in", "drive-ins"], lost: ["lost place", "lost places"], ghost: ["ghost town", "ghost towns"], ruins: ["ruin", "ruins"], cemetery: ["old cemetery", "old cemeteries"],
  diner: ["diner", "diners"], winery: ["winery", "wineries"], brewery: ["brewery", "breweries"], distillery: ["distillery", "distilleries"], museum: ["museum", "museums"],
  aviation: ["aviation museum", "aviation museums"], space: ["space site", "space sites"], observatory: ["observatory", "observatories"], amusement: ["amusement park", "amusement parks"],
  zoo: ["zoo", "zoos"], garden: ["garden", "gardens"], ski: ["ski area", "ski areas"], bridge: ["bridge", "bridges"], dam: ["dam", "dams"], span: ["big span", "big spans"],
  tunnel: ["tunnel", "tunnels"], pass: ["mountain pass", "mountain passes"], cryptid: ["cryptid haunt", "cryptid haunts"],
};
export const kindWords = (kind: string, n: number) => {
  const w = KIND_WORDS[kind] ?? [kind, `${kind}s`];
  return n === 1 ? `a ${w[0]}` : `${n} ${w[1]}`;
};

/** What you've done before: the states you've been to, and how many places of each kind. */
export type TripHistory = { states: ReadonlySet<string>; kinds: ReadonlyMap<string, number> };

export type IdeaPlace = PoolPlace & { miles: number; weight: number };
export type TripIdea = {
  id: string;
  /** "Moab, UT" (the biggest town in the area), or the best place's name with no town near. */
  name: string;
  state: string;
  lat: number;
  lon: number;
  /** About how long the drive is, one way, in minutes. */
  driveMin: number;
  /** The best places there you haven't been (up to 6), and how many in all. */
  places: IdeaPlace[];
  count: number;
  /** How many of each kind there are, in all. */
  kinds: Record<string, number>;
  /** Why it came up, a few short lines. */
  why: string[];
  score: number;
};

/** About how long a drive is, from the straight-line distance (as Within reach: roads a quarter longer, about 50 mph). */
export const driveMinutesFor = (crow: number) => Math.round(((crow * 1.25) / 50) * 60 + (crow < 15 ? 5 : 0));

/**
 * The destinations: places you haven't been that fit, gathered into areas the size the trip
 * allows, each scored by what's there (more points, kinds you like, kinds you keep going to), with a
 * bit extra for a state you've never been to; the best few, spread out so they're different trips.
 */
export function tripIdeas(opts: {
  from: LatLon;
  length: TripLengthId;
  interests: InterestId[];
  pool: PoolPlace[];
  towns: PoolPlace[];
  visited: ReadonlySet<string>;
  history: TripHistory;
  count?: number;
}): TripIdea[] {
  const len = TRIP_LENGTHS.find((l) => l.id === opts.length) ?? TRIP_LENGTHS[2];
  const picked = INTERESTS.filter((i) => opts.interests.includes(i.id));
  const wanted = new Set<string>(picked.length ? picked.flatMap((i) => i.kinds as readonly string[]) : IDEA_KINDS);
  const maxCrow = ((len.oneWay / 60) * 50) / 1.25;
  // On a long trip somewhere right next door isn't the point: the sweet spot is past a third of the way.
  const near = len.days >= 2 ? maxCrow * 0.3 : 0;
  const visitedTotal = [...opts.history.kinds.values()].reduce((a, b) => a + b, 0);
  const affinity = (kind: string) => (visitedTotal >= 5 ? 1 + Math.min(0.8, ((opts.history.kinds.get(kind) ?? 0) / visitedTotal) * 4) : 1);

  // The places that fit, each weighed.
  const cellLat = len.spread / 69;
  const cells = new Map<string, IdeaPlace[]>();
  for (const p of opts.pool) {
    if (!wanted.has(p.category) || opts.visited.has(p.id)) continue;
    if (Math.abs(p.lat - opts.from.lat) > maxCrow / 69 + 0.2) continue;
    const miles = milesBetween(opts.from, p);
    if (miles > maxCrow) continue;
    const weight = (1 + Math.log1p(Math.max(0, p.pts || 0)) / 2) * affinity(p.category);
    const cellLon = cellLat / Math.max(0.3, Math.cos((p.lat * Math.PI) / 180));
    const key = `${Math.floor(p.lat / cellLat)}:${Math.floor(p.lon / cellLon)}`;
    const list = cells.get(key);
    if (list) list.push({ ...p, miles, weight });
    else cells.set(key, [{ ...p, miles, weight }]);
  }

  // Each area: what's there, how far, and a little extra for a new state or a mix of things.
  const areas: TripIdea[] = [];
  for (const [key, list] of cells) {
    if (list.length < (len.days >= 2 ? 3 : 2)) continue;
    list.sort((a, b) => b.weight - a.weight);
    const top = list.slice(0, 12);
    const lat = top.reduce((s, p) => s + p.lat, 0) / top.length;
    const lon = top.reduce((s, p) => s + p.lon, 0) / top.length;
    const crow = milesBetween(opts.from, { lat, lon });
    if (crow < near) continue;
    const stateCount = new Map<string, number>();
    for (const p of list) stateCount.set(p.state, (stateCount.get(p.state) ?? 0) + 1);
    const state = [...stateCount.entries()].sort((a, b) => b[1] - a[1])[0]![0];
    const kinds = new Set(list.map((p) => p.category));
    const newState = opts.history.states.size > 0 && !opts.history.states.has(state);
    // Diminishing returns past a dozen things to see: one trip only fits so much.
    const stuff = top.reduce((s, p) => s + p.weight, 0) + Math.log1p(Math.max(0, list.length - 12));
    const score = stuff * (1 + Math.min(0.4, (kinds.size - 1) * 0.08)) * (newState ? 1.3 : 1);
    const byKind: Record<string, number> = {};
    for (const p of list) byKind[p.category] = (byKind[p.category] ?? 0) + 1;
    areas.push({ id: key, name: "", state, lat, lon, driveMin: driveMinutesFor(crow), places: top.slice(0, 6), count: list.length, kinds: byKind, why: [], score });
  }

  // The best, spread apart so each is its own trip.
  areas.sort((a, b) => b.score - a.score);
  const chosen: TripIdea[] = [];
  for (const a of areas) {
    if (chosen.some((c) => milesBetween(c, a) < len.spread * 2)) continue;
    chosen.push(a);
    if (chosen.length >= (opts.count ?? 6)) break;
  }

  // Names and reasons (a kind you keep going to is said once, on the first place it fits).
  const said = new Set<string>();
  for (const idea of chosen) {
    const town = nearestTown(idea, opts.towns, len.spread * 1.2);
    idea.name = town ? `${town.name}, ${town.state}` : idea.places[0]!.name;
    idea.id = `${idea.state}:${idea.name}`.toLowerCase().replace(/[^a-z0-9:]+/g, "-");
    idea.why = reasonsFor(idea, opts.history, said);
  }
  return chosen;
}

/** The biggest town near the middle of an area (bigger towns win a little extra distance). */
function nearestTown(at: LatLon, towns: PoolPlace[], within: number): PoolPlace | null {
  let best: PoolPlace | null = null;
  let bestScore = Infinity;
  for (const t of towns) {
    if (Math.abs(t.lat - at.lat) > within / 69) continue;
    const d = milesBetween(at, t);
    if (d > within) continue;
    const s = d - Math.min(25, (t.pts || 0) * 0.5);
    if (s < bestScore) {
      bestScore = s;
      best = t;
    }
  }
  return best;
}

function reasonsFor(idea: TripIdea, history: TripHistory, said: Set<string>): string[] {
  const out: string[] = [];
  // What's there, by kind, the most first.
  const kinds = Object.entries(idea.kinds).sort((a, b) => b[1] - a[1]);
  const top = kinds.slice(0, 3).map(([k, n]) => kindWords(k, n));
  out.push(`${idea.count.toLocaleString()} ${idea.count === 1 ? "place" : "places"} you haven't been: ${top.join(", ")}${kinds.length > 3 ? " and more" : ""}`);
  if (history.states.size > 0 && !history.states.has(idea.state)) out.push(`Mostly in ${STATE_NAMES[idea.state] ?? idea.state}, a state you haven't been to yet`);
  // A kind you keep going to (said once).
  const total = [...history.kinds.values()].reduce((a, b) => a + b, 0);
  if (total >= 5) {
    const fav = kinds.map(([k]) => [k, history.kinds.get(k) ?? 0] as const).sort((a, b) => b[1] - a[1])[0];
    if (fav && fav[1] >= 3 && !said.has(fav[0])) {
      said.add(fav[0]);
      out.push(`You keep going to ${(KIND_WORDS[fav[0]] ?? [fav[0], `${fav[0]}s`])[1]}: you've been to ${fav[1]}`);
    }
  }
  return out;
}

const STATE_NAMES: Record<string, string> = {
  AL: "Alabama", AK: "Alaska", AZ: "Arizona", AR: "Arkansas", CA: "California", CO: "Colorado", CT: "Connecticut", DE: "Delaware", DC: "Washington, D.C.", FL: "Florida", GA: "Georgia",
  HI: "Hawaii", ID: "Idaho", IL: "Illinois", IN: "Indiana", IA: "Iowa", KS: "Kansas", KY: "Kentucky", LA: "Louisiana", ME: "Maine", MD: "Maryland", MA: "Massachusetts", MI: "Michigan",
  MN: "Minnesota", MS: "Mississippi", MO: "Missouri", MT: "Montana", NE: "Nebraska", NV: "Nevada", NH: "New Hampshire", NJ: "New Jersey", NM: "New Mexico", NY: "New York",
  NC: "North Carolina", ND: "North Dakota", OH: "Ohio", OK: "Oklahoma", OR: "Oregon", PA: "Pennsylvania", RI: "Rhode Island", SC: "South Carolina", SD: "South Dakota", TN: "Tennessee",
  TX: "Texas", UT: "Utah", VT: "Vermont", VA: "Virginia", WA: "Washington", WV: "West Virginia", WI: "Wisconsin", WY: "Wyoming", PR: "Puerto Rico",
};

/** Cryptid haunts from the Hunt's catalog, as places (where each one's story is set). */
export async function cryptidHaunts(): Promise<PoolPlace[]> {
  const { CATALOG } = await import("@/lib/cryptid-catalog");
  return CATALOG.filter((c) => c.point && c.state && !(c as { sacred?: boolean }).sacred).map((c) => ({
    id: `cryptid:${c.id}`,
    name: `${c.name.replace(/\s*\(.*\)$/, "")}'s haunt${c.home ? ` (${c.home})` : ""}`,
    category: "cryptid",
    state: c.state!,
    lat: c.point![0],
    lon: c.point![1],
    pts: 10,
  }));
}

/** What a visit history says: the states you've been to and how many places of each kind. */
export function historyFrom(marks: { category: string; state: string; visited: boolean }[]): TripHistory {
  const states = new Set<string>();
  const kinds = new Map<string, number>();
  for (const m of marks) {
    if (!m.visited) continue;
    for (const s of m.state.split(/[,/ ]+/)) if (/^[A-Z]{2}$/.test(s)) states.add(s);
    kinds.set(m.category, (kinds.get(m.category) ?? 0) + 1);
  }
  return { states, kinds };
}
