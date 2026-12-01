/**
 * Bureau contracts: bigger, multi-step jobs. Each week (Monday to Sunday, Eastern, as the bounty
 * posters) the Bureau posts three, the same for everyone. Take one at a time; do its steps in
 * order (each step counts only what you do after the step before it was done); finish by Sunday
 * night for a big payout and the contract's own trophy for your station (each one's different,
 * and you keep it). Worked out from the clock; the server checks the steps against what you've
 * really done (contract-api.ts).
 */
import { CREATURES, type Creature, type HuntKind } from "@/lib/cryptids";
import { bountyWeek } from "@/lib/photo-market";

export type Step =
  | { t: "catch"; n: number; kind?: string; tier?: Creature["tier"]; spotKind?: HuntKind; night?: boolean; distinct?: "spot" | "county" | "state" }
  | { t: "photo"; grade: number; kind?: string; tier?: Creature["tier"] }
  | { t: "record" }
  | { t: "cook"; n: number };

export type Template = {
  id: string;
  title: string;
  client: string;
  blurb: string;
  pay: number;
  /** The trophy it earns (station.ts DECOR, how: "contract"). */
  trophy: string;
  /** Hunter level to take it. */
  level?: number;
  steps: (week: number) => Step[];
};

function hash01(s: string) {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619);
  h ^= h >>> 16;
  h = Math.imul(h, 0x85ebca6b);
  h ^= h >>> 13;
  return (h >>> 0) / 4294967296;
}
const pickOf = <T,>(list: T[], seed: string) => list[Math.floor(hash01(seed) * list.length)]!;
const released = () => CREATURES.filter((c) => !c.sacred && !c.preview);
const commonFor = (week: number, key: string, kind?: HuntKind) => {
  const list = released().filter((c) => c.tier === "common" && (!kind || c.habitats.includes(kind)));
  return pickOf(list.length ? list : released().filter((c) => c.tier === "common"), `ct|${key}|${week}`);
};

export const TEMPLATES: Template[] = [
  {
    id: "night-shift",
    title: "The Night Shift",
    client: "Harlan County Sheriff's Office",
    blurb: "Deputies keep hearing things on the overnight. They'd like somebody else to go look.",
    pay: 220,
    trophy: "deputy-flashlight",
    steps: () => [{ t: "record" }, { t: "catch", n: 2, night: true }, { t: "photo", grade: 5 }],
  },
  {
    id: "lake-survey",
    title: "Lake Survey",
    client: "State Department of Fish & Game",
    blurb: "Something's been eating the walleye. Survey the shorelines and bring back proof.",
    pay: 240,
    trophy: "survey-buoy",
    steps: (w) => [{ t: "catch", n: 3, spotKind: "water", distinct: "spot" }, { t: "photo", grade: 6, kind: commonFor(w, "lake", "water").id }],
  },
  {
    id: "museum",
    title: "Specimen Request",
    client: "The Hollingsworth Museum of Natural Curiosities",
    blurb: "Our new hall opens next month and the display case is embarrassingly empty.",
    pay: 200,
    trophy: "museum-letter",
    steps: (w) => {
      const c = commonFor(w, "museum");
      return [{ t: "catch", n: 2, kind: c.id }, { t: "photo", grade: 7, kind: c.id }];
    },
  },
  {
    id: "road-survey",
    title: "Road Survey",
    client: "Bureau Roads & Crossings Division",
    blurb: "Reports are coming in from three counties at once. We need someone with a full tank.",
    pay: 300,
    trophy: "mile-marker",
    steps: () => [{ t: "catch", n: 3, distinct: "county" }, { t: "photo", grade: 5 }],
  },
  {
    id: "high-ground",
    title: "High Ground",
    client: "Fire Lookout Association",
    blurb: "Our watchers swear something moves along the ridgelines at dusk. Go up and see.",
    pay: 230,
    trophy: "lookout-bell",
    steps: () => [{ t: "catch", n: 2, spotKind: "high", distinct: "spot" }, { t: "photo", grade: 6 }],
  },
  {
    id: "pie-problem",
    title: "The Pie Problem",
    client: "Luann's Diner",
    blurb: "Somebody keeps stealing pies off the windowsill. Bait it, catch it, settle it.",
    pay: 180,
    trophy: "pie-tin",
    steps: () => [{ t: "cook", n: 2 }, { t: "catch", n: 3 }],
  },
  {
    id: "regional",
    title: "Regional Report",
    client: "Cryptozoological Authentication Bureau",
    blurb: "Headquarters wants a fresh report on one of the regional legends. Pictures or it didn't happen.",
    pay: 320,
    trophy: "bureau-seal",
    steps: () => [{ t: "catch", n: 1, tier: "regional" }, { t: "photo", grade: 6, tier: "regional" }],
  },
  {
    id: "big-one",
    title: "The Big One",
    client: "An anonymous collector",
    blurb: "Money's no object. I want a legend, and I want a picture good enough to hang.",
    pay: 600,
    trophy: "gilded-cast",
    level: 5,
    steps: () => [{ t: "catch", n: 1, tier: "legendary" }, { t: "photo", grade: 7, tier: "legendary" }],
  },
];
export const templateById = new Map(TEMPLATES.map((t) => [t.id, t]));

export type Contract = Template & { key: string; week: number; list: Step[]; until: number };
export const PER_WEEK = 3;

/** When a bounty week ends (Sunday night, Eastern). */
export function weekEnds(week: number) {
  // bountyWeek(at) = floor((marketDay + 3) / 7); marketDay counts days from the epoch, Eastern (−5h).
  return ((week + 1) * 7 - 3) * 86_400_000 + 5 * 3_600_000;
}

/** This week's three contracts (one always open to new hunters). */
export function contractsFor(week = bountyWeek()): Contract[] {
  const order = TEMPLATES.map((t) => ({ t, k: hash01(`contract|${week}|${t.id}`) })).sort((a, b) => a.k - b.k).map((x) => x.t);
  const picks = order.slice(0, PER_WEEK);
  if (picks.every((t) => t.level)) picks[PER_WEEK - 1] = order.find((t) => !t.level)!;
  return picks.map((t) => ({ ...t, key: `${week}:${t.id}`, week, list: t.steps(week), until: weekEnds(week) }));
}

export function contractByKey(key: string): Contract | null {
  const [w, id] = key.split(":");
  const week = Number(w);
  return contractsFor(week).find((c) => c.id === id) ?? null;
}

const SPOT_WORDS: Record<HuntKind, string> = { woods: "trailheads", high: "overlooks", water: "spots on the water", park: "parks", graves: "old cemeteries", ruins: "ruins", bridge: "bridges", library: "libraries" };
const nameOf = (id: string) => CREATURES.find((c) => c.id === id)?.name ?? id;
const TIER_WORDS: Record<Creature["tier"], string> = { common: "a common", regional: "a regional legend", legendary: "a legendary" };

export function stepText(s: Step): string {
  if (s.t === "record") return "Make a night recording that picks something up.";
  if (s.t === "cook") return `Cook ${s.n} batches of bait.`;
  if (s.t === "photo") return `File a clear photo${s.kind ? ` of a ${nameOf(s.kind)}` : s.tier ? ` of ${TIER_WORDS[s.tier]}` : ""}, graded ${s.grade} or better.`;
  const what = s.kind ? `${nameOf(s.kind)}${s.n > 1 ? "s" : ""}` : s.tier ? TIER_WORDS[s.tier] : s.n > 1 ? "creatures" : "a creature";
  const where = s.distinct === "county" ? ` in ${s.n} different counties` : s.distinct === "spot" && s.spotKind ? ` at ${s.n} different ${SPOT_WORDS[s.spotKind] ?? "spots"}` : s.spotKind ? ` at ${SPOT_WORDS[s.spotKind]}` : s.distinct === "spot" ? ` at ${s.n} different spots` : "";
  const count = s.n > 1 && !s.distinct ? `${s.n} ` : s.n > 1 && s.kind ? `${s.n} ` : "";
  return `Catch ${count}${what}${where}${s.night ? " after dark" : ""}.`;
}

// --- Checking progress: given what you've done since taking it, how far you've got.

export type Done = {
  catches: { kind: string; tier: Creature["tier"] | null; spot: string; spotKind: string; county: string; state: string; at: number; night: boolean }[];
  photos: { kind: string; tier: Creature["tier"] | null; grade: number | null; clear: boolean; at: number }[];
  recordings: { heard: boolean; at: number }[];
  cooked: { at: number }[];
};

/** For each step, when it was done (in order, each counting only what came after the last), or null. */
export function progress(list: Step[], since: number, done: Done): (number | null)[] {
  let cursor = since;
  const out: (number | null)[] = [];
  for (const s of list) {
    if (cursor < 0) {
      out.push(null);
      continue;
    }
    let at: number | null = null;
    if (s.t === "record") at = done.recordings.filter((r) => r.heard && r.at > cursor).sort((a, b) => a.at - b.at)[0]?.at ?? null;
    else if (s.t === "cook") at = done.cooked.filter((c) => c.at > cursor).sort((a, b) => a.at - b.at)[s.n - 1]?.at ?? null;
    else if (s.t === "photo") at = done.photos.filter((p) => p.at > cursor && p.clear && (p.grade ?? 0) >= s.grade && (!s.kind || p.kind === s.kind) && (!s.tier || p.tier === s.tier)).sort((a, b) => a.at - b.at)[0]?.at ?? null;
    else {
      const fit = done.catches.filter((c) => c.at > cursor && (!s.kind || c.kind === s.kind) && (!s.tier || c.tier === s.tier) && (!s.spotKind || c.spotKind === s.spotKind) && (!s.night || c.night)).sort((a, b) => a.at - b.at);
      const seen = new Set<string>();
      for (const c of fit) {
        const key = s.distinct === "county" ? `${c.state}|${c.county}` : s.distinct === "state" ? c.state : s.distinct === "spot" ? c.spot : String(c.at) + c.spot;
        if (s.distinct === "county" && !c.county) continue;
        seen.add(key);
        if (seen.size >= s.n) {
          at = c.at;
          break;
        }
      }
    }
    out.push(at);
    cursor = at ?? -1;
  }
  return out;
}

/** How many of a step's things you have so far (for "2 of 3"). */
export function stepCount(s: Step, since: number, done: Done): number {
  if (s.t === "record" || s.t === "photo") return 0;
  if (s.t === "cook") return done.cooked.filter((c) => c.at > since).length;
  const fit = done.catches.filter((c) => c.at > since && (!s.kind || c.kind === s.kind) && (!s.tier || c.tier === s.tier) && (!s.spotKind || c.spotKind === s.spotKind) && (!s.night || c.night));
  if (!s.distinct) return fit.length;
  return new Set(fit.filter((c) => s.distinct !== "county" || c.county).map((c) => (s.distinct === "county" ? `${c.state}|${c.county}` : s.distinct === "state" ? c.state : c.spot))).size;
}
