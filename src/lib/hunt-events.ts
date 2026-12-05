/**
 * Cryptid Hunt's seasonal events: a stretch of the year (the ice going out, peepers, fireflies,
 * the leaves turning, the long nights) when certain catches count toward a limited sticker; and
 * Hanukkah's eight nights, a candle lit for each night you catch something after dark. Progress is
 * worked out by the server from your catches in the event's dates (hunt-events-api.ts); nothing
 * about which creatures turn up changes. Shared by the phone and the server.
 */
import { sunHour } from "@/lib/cryptids";

export type EventRule =
  /** Catches at these kinds of spot. */
  | { kind: "spots"; spots: string[]; night?: boolean }
  /** Catches after dark, anywhere. */
  | { kind: "night" }
  /** Catches of these creatures. */
  | { kind: "creatures"; ids: string[] }
  /** Any catch. */
  | { kind: "any" }
  /** Hanukkah: a candle for each night with a catch after dark. */
  | { kind: "candles" };

export type EventReward = { at: number; sticker?: string; icon?: string };
export type HuntEvent = {
  id: string;
  name: string;
  /** What's going on, in a line. */
  line: string;
  /** What counts, in words. */
  goal: string;
  emoji: string;
  /** Colours for the banner: background and ink. */
  tint: string;
  ink: string;
  rule: EventRule;
  rewards: EventReward[];
  /** Month and day it starts and ends (inclusive), every year. Hanukkah's come from HANUKKAH instead. */
  from?: [number, number];
  to?: [number, number];
};

/** The first candle (the evening it's lit), year by year. */
export const HANUKKAH: Record<number, [number, number]> = {
  2026: [12, 4],
  2027: [12, 24],
  2028: [12, 12],
  2029: [12, 1],
  2030: [12, 20],
};

export const EVENTS: HuntEvent[] = [
  {
    id: "deep-freeze",
    name: "Deep Freeze",
    line: "The coldest stretch of the year. Whatever's out in this is tough.",
    goal: "Catch 8 of anything",
    emoji: "🥶",
    tint: "#dbe9f4",
    ink: "#1d3b5a",
    rule: { kind: "any" },
    rewards: [{ at: 8, sticker: "ev-deep-freeze" }],
    from: [1, 10],
    to: [1, 31],
  },
  {
    id: "ice-out",
    name: "Ice Out",
    line: "The lakes are thawing, and the things that winter under the ice are waking up hungry.",
    goal: "Catch 5 at water",
    emoji: "🧊",
    tint: "#d6eef0",
    ink: "#18484f",
    rule: { kind: "spots", spots: ["water"] },
    rewards: [{ at: 5, sticker: "ev-ice-out" }],
    from: [3, 15],
    to: [3, 31],
  },
  {
    id: "peepers",
    name: "Spring Peepers",
    line: "The frogs are singing all night, and not everything singing is a frog.",
    goal: "Catch 5 after dark",
    emoji: "🐸",
    tint: "#e2f0d6",
    ink: "#2d4a1a",
    rule: { kind: "night" },
    rewards: [{ at: 5, sticker: "ev-peepers" }],
    from: [4, 10],
    to: [4, 30],
  },
  {
    id: "fireflies",
    name: "Firefly Nights",
    line: "The parks light up after dark. Some of those lights are watching you back.",
    goal: "Catch 5 at parks after dark",
    emoji: "✨",
    tint: "#2b3a24",
    ink: "#f4e9a8",
    rule: { kind: "spots", spots: ["park"], night: true },
    rewards: [{ at: 5, sticker: "ev-fireflies" }],
    from: [6, 15],
    to: [7, 10],
  },
  {
    id: "dog-days",
    name: "Dog Days",
    line: "Heat shimmer on the high ground. The things up there don't mind it.",
    goal: "Catch 5 up high",
    emoji: "🌵",
    tint: "#f6e2c4",
    ink: "#6a3a12",
    rule: { kind: "spots", spots: ["high"] },
    rewards: [{ at: 5, sticker: "ev-dog-days" }],
    from: [7, 20],
    to: [8, 20],
  },
  {
    id: "harvest-moon",
    name: "Harvest Moon",
    line: "Big orange moon over the fields and orchards. The fall ones are out.",
    goal: "Catch 3 of the fall ones",
    emoji: "🌕",
    tint: "#f7dcc0",
    ink: "#6b2f0c",
    rule: { kind: "creatures", ids: ["corn-maze-walker", "orchard-moaner", "leaf-pile-lump", "cranberry-bog-goblin", "albatwitch"] },
    rewards: [{ at: 3, sticker: "ev-harvest-moon" }],
    from: [9, 15],
    to: [10, 5],
  },
  {
    id: "leaf-peeping",
    name: "Leaf Peeping",
    line: "The woods are red and gold, and something big is walking through the leaves.",
    goal: "Catch 5 in the woods",
    emoji: "🍁",
    tint: "#f4d9c6",
    ink: "#6a240e",
    rule: { kind: "spots", spots: ["woods"] },
    rewards: [{ at: 5, sticker: "ev-leaf-peeping" }],
    from: [10, 8],
    to: [10, 26],
  },
  {
    id: "long-nights",
    name: "Long Nights",
    line: "Meteor season and the longest dark of the year. Look up from the high places.",
    goal: "Catch 5 up high after dark",
    emoji: "☄️",
    tint: "#1f2a4d",
    ink: "#dcd6ff",
    rule: { kind: "spots", spots: ["high"], night: true },
    rewards: [{ at: 5, sticker: "ev-long-nights" }],
    from: [11, 13],
    to: [11, 23],
  },
  {
    id: "hanukkah",
    name: "Hanukkah",
    line: "Eight nights of light. Catch something after dark each night to light that night's candle.",
    goal: "Light all 8 candles",
    emoji: "🕎",
    tint: "#1f3a6e",
    ink: "#f6e7a8",
    rule: { kind: "candles" },
    rewards: [
      { at: 4, sticker: "ev-latkes" },
      { at: 8, sticker: "ev-menorah", icon: "dreidel" },
    ],
  },
];

export const eventById = new Map(EVENTS.map((e) => [e.id, e]));

/** Every sticker and map character an event gives, and which event. */
export const EVENT_REWARDS = new Map<string, string>(EVENTS.flatMap((e) => e.rewards.flatMap((r) => [...(r.sticker ? [[r.sticker, e.id] as [string, string]] : []), ...(r.icon ? [[`icon:${r.icon}`, e.id] as [string, string]] : [])])));

const DAY = 86_400_000;
/** Dates are US dates: an event's day counts from midnight on the east coast to midnight in Hawaii. */
const dayStart = (y: number, m: number, d: number) => Date.UTC(y, m - 1, d, 5);
const dayEnd = (y: number, m: number, d: number) => Date.UTC(y, m - 1, d, 5) + DAY + 5 * 3_600_000;

/** When an event runs in a year (ms), or null. Hanukkah: from the first evening to the end of the eighth night. */
export function eventWindow(e: HuntEvent, year: number): { start: number; end: number } | null {
  if (e.rule.kind === "candles") {
    const first = HANUKKAH[year];
    if (!first) return null;
    // The first candle's evening (from mid-afternoon on the east coast), to the morning after the eighth night.
    const start = Date.UTC(year, first[0] - 1, first[1], 19);
    return { start, end: start + 8 * DAY + 14 * 3_600_000 };
  }
  if (!e.from || !e.to) return null;
  return { start: dayStart(year, e.from[0], e.from[1]), end: dayEnd(year, e.to[0], e.to[1]) };
}

/** The event on now (with its window), or null. */
export function eventNow(now = Date.now()): { event: HuntEvent; start: number; end: number } | null {
  const year = new Date(now).getUTCFullYear();
  for (const y of [year, year - 1]) {
    for (const e of EVENTS) {
      const w = eventWindow(e, y);
      if (w && now >= w.start && now < w.end) return { event: e, ...w };
    }
  }
  return null;
}

/** The next event to come (after `now`). */
export function eventNext(now = Date.now()): { event: HuntEvent; start: number; end: number } | null {
  const year = new Date(now).getUTCFullYear();
  const all = [year, year + 1].flatMap((y) => EVENTS.map((e) => ({ e, w: eventWindow(e, y) })));
  const next = all.filter((x) => x.w && x.w.start > now).sort((a, b) => a.w!.start - b.w!.start)[0];
  return next?.w ? { event: next.e, ...next.w } : null;
}

/** After dark where it was caught. */
export const caughtAtNight = (ms: number, lon: number) => {
  const h = sunHour(ms, lon);
  return h >= 17.5 || h < 6;
};

export type EventCatch = { kind: string; spotKind: string; at: number; lon: number };

/**
 * How far along: how many catches count (or, for Hanukkah, which nights have a candle: 0 is the
 * first night). `start`: the event's start (Hanukkah counts nights from its first evening).
 */
export function eventProgress(e: HuntEvent, catches: EventCatch[], start: number): { count: number; nights: number[] } {
  const rule = e.rule;
  if (rule.kind === "candles") {
    const nights = new Set<number>();
    for (const c of catches) {
      if (!caughtAtNight(c.at, c.lon)) continue;
      // The evening a catch belongs to, by the sun where it was (2 a.m. is still the night before).
      const local = c.at + (c.lon / 15) * 3_600_000 - 12 * 3_600_000;
      const firstEvening = start + (-75 / 15) * 3_600_000 - 12 * 3_600_000;
      const night = Math.floor(local / DAY) - Math.floor(firstEvening / DAY);
      if (night >= 0 && night < 8) nights.add(night);
    }
    const list = [...nights].sort((a, b) => a - b);
    return { count: list.length, nights: list };
  }
  const counts = catches.filter((c) => {
    if (rule.kind === "any") return true;
    if (rule.kind === "night") return caughtAtNight(c.at, c.lon);
    if (rule.kind === "creatures") return rule.ids.includes(c.kind);
    if (rule.kind === "spots") return rule.spots.includes(c.spotKind) && (!rule.night || caughtAtNight(c.at, c.lon));
    return false;
  });
  return { count: counts.length, nights: [] };
}

/** The most an event asks for (its last reward). */
export const eventGoal = (e: HuntEvent) => Math.max(...e.rewards.map((r) => r.at));
