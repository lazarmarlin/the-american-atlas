/**
 * The local paper: every other day, a short report of a creature seen around town, with a grainy
 * photo, and a tip (put a trail cam out there, or go yourself at the right time with the right gear).
 *
 * Made on the phone from the hunt spots it already has and the spawns every phone works out the same
 * way, so a report is true: the creature really does turn up at that spot at that time. A creature
 * migrating through or straying over from next door makes the front page first; otherwise one that
 * lives here. The next issue is written ahead, so its notification can go out at 8 in the morning.
 */
import { useEffect, useState } from "react";
import { creatureById, feetBetween, spawnsFor, statesNow, straysNow, viaNow, WHEN_NAMES, WINDOW_MS, windowOf, type Creature, type HuntSpot, type Spawn } from "@/lib/cryptids";
import { MIGRATION } from "@/lib/cryptid-migration";
import { creatureSprite, seeded } from "@/lib/cryptid-sprite";
import { gearFor, gearWords } from "@/lib/hunt-supplies";
import { kvStore } from "@/lib/idb-kv";
import { scheduleHuntNotes } from "@/lib/hunt-notify";
import { STATE_NAMES } from "@/lib/state-names";
import { BYLINE_LEVEL, savedLevel } from "@/lib/hunt-level";

export type Issue = {
  /** The day it's for (yyyy-mm-dd, local). */
  id: string;
  /** When it comes out (8 AM local). */
  at: number;
  paper: string;
  town: string;
  kind: string;
  spot: string;
  /** The kind of spot (newer issues). */
  spotKind?: HuntSpot[1];
  lat: number;
  lon: number;
  /** Where it was written from (newer issues; older ones: the spot). */
  center?: { lat: number; lon: number };
  /** An extra paper, picked up on arriving somewhere new (not the every-other-day one). */
  extra?: boolean;
  /** When it'll be back at the spot (the start of that window). */
  back: number;
  headline: string;
  body: string;
  tip: string;
  photo?: string;
  read?: boolean;
  /** From level 5: a short piece about one of your own recent catches. */
  byline?: { headline: string; body: string };
};

/** You, for the paper to write about: your name, level and recent catches. */
export type Hunter = { name: string; level: number; recent: { kind: string; spot: string; at: number; first: boolean }[] };

const store = kvStore("newspapers");
const listeners = new Set<(issues: Issue[]) => void>();
let cache: Issue[] | null = null;

/** How far around you the paper covers. */
const AREA_MILES = 3;
/** Farther than this from your last paper is somewhere new: its own paper (miles). */
export const NEW_PAPER_MILES = 25;
/** Extra papers a day at most, from arriving somewhere new. */
const EXTRAS_A_DAY = 3;
const PAPER_NAMES = ["Courier", "Gazette", "Herald", "Ledger", "Sentinel", "Tribune", "Examiner", "Bugle"];

const dayId = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
/** 8 AM local on a day `plus` days from `ms`. */
const morningOf = (ms: number, plus = 0) => {
  const d = new Date(ms);
  d.setDate(d.getDate() + plus);
  d.setHours(8, 0, 0, 0);
  return d.getTime();
};
/** Every other day there's a paper. */
const issueDay = (ms: number) => Math.floor(morningOf(ms) / 86_400_000) % 2 === 0;

export async function loadIssues(): Promise<Issue[]> {
  if (cache) return cache;
  // Throws when the phone can't be read (never "no papers", which would be saved over them).
  cache = (await store.read<Issue[]>("issues")) ?? [];
  return cache;
}

async function saveIssues(next: Issue[]) {
  cache = next;
  await store.put("issues", next).catch(() => {});
  listeners.forEach((fn) => fn(next));
}

/** The papers that are out (newest first). */
export function useIssues(): Issue[] | null {
  const [issues, setIssues] = useState<Issue[] | null>(cache);
  useEffect(() => {
    let live = true;
    void loadIssues().then((i) => live && setIssues(i)).catch(() => undefined);
    listeners.add(setIssues);
    return () => {
      live = false;
      listeners.delete(setIssues);
    };
  }, []);
  return issues;
}

export const outNow = (issues: Issue[] | null, now = Date.now()) => (issues ?? []).filter((i) => i.at <= now).sort((a, b) => b.at - a.at);
export const unreadIssues = (issues: Issue[] | null, now = Date.now()) => outNow(issues, now).filter((i) => !i.read).length;

export async function markRead(id: string) {
  const issues = await loadIssues();
  await saveIssues(issues.map((i) => (i.id === id ? { ...i, read: true } : i)));
}

// --- The town's name.

/** A paper's home: named once (from the town there) and kept, so moving across town doesn't rename
 *  it ("The Erie Examiner" stays that, even in Harborcreek). Anywhere within NEW_PAPER_MILES of one
 *  reads that paper. */
type Area = { lat: number; lon: number; town: string; paper: string };

async function areaFor(center: { lat: number; lon: number }, fallbackTown: () => Promise<string>): Promise<Area> {
  let areas = (await townStore.get<Area[]>("areas").catch(() => undefined)) ?? null;
  if (!areas) {
    // From before areas were kept: the papers you already have name theirs.
    areas = [];
    for (const i of [...(await loadIssues())].sort((a, b) => a.at - b.at)) {
      const at = i.center ?? { lat: i.lat, lon: i.lon };
      if (!areas.some((a) => a.paper === i.paper || milesBetween(a, at) <= NEW_PAPER_MILES)) areas.push({ ...at, town: i.town, paper: i.paper });
    }
  }
  const near = areas.filter((a) => milesBetween(a, center) <= NEW_PAPER_MILES).sort((a, b) => milesBetween(a, center) - milesBetween(b, center))[0];
  if (near) {
    void townStore.put("areas", areas).catch(() => {});
    return near;
  }
  const town = await townOf(center.lat, center.lon, fallbackTown);
  const paperName = PAPER_NAMES[Math.floor(seeded(town)() * PAPER_NAMES.length)]!;
  const area = { lat: center.lat, lon: center.lon, town, paper: `The ${town} ${paperName}` };
  await townStore.put("areas", [...areas, area].slice(-60)).catch(() => {});
  return area;
}

const milesBetween = (a: { lat: number; lon: number }, b: { lat: number; lon: number }) => feetBetween(a.lat, a.lon, b.lat, b.lon) / 5280;
/** Where an issue was written from. */
const centerOf = (i: Issue) => i.center ?? { lat: i.lat, lon: i.lon };

const townStore = kvStore("newspaper-towns");
/** The town you're in: from OpenStreetMap (kept, by area), else the county, else the state. */
async function townOf(lat: number, lon: number, fallback: () => Promise<string>): Promise<string> {
  const key = `${(Math.round(lat * 20) / 20).toFixed(2)},${(Math.round(lon * 20) / 20).toFixed(2)}`;
  const kept = await townStore.get<string>(key).catch(() => undefined);
  if (kept) return kept;
  try {
    const res = await fetch(`https://nominatim.openstreetmap.org/reverse?format=jsonv2&zoom=10&lat=${lat}&lon=${lon}`, { headers: { Accept: "application/json" } });
    if (res.ok) {
      const data = (await res.json()) as { address?: Record<string, string> };
      const a = data.address ?? {};
      const town = a.city || a.town || a.village || a.hamlet || a.municipality;
      if (town) {
        void townStore.put(key, town).catch(() => {});
        return town;
      }
    }
  } catch {
    // Offline: the county.
  }
  return fallback();
}

// --- What makes the news.

type Story = { spawn: Spawn; why: "stray" | "passing" | "migrated" | "regional" | "common"; from?: string };

function storyFor(spawn: Spawn, state: string | null, ms: number): Story {
  const c = spawn.creature;
  if (!c.states || !state) return { spawn, why: c.tier === "regional" ? "regional" : "common" };
  const where = statesNow(c, ms) ?? [];
  if (!where.includes(state)) {
    if (viaNow(c, ms).includes(state)) return { spawn, why: "passing", from: where.map((s) => STATE_NAMES[s] ?? s).join(" and ") };
    if (straysNow(c, ms).includes(state)) return { spawn, why: "stray", from: where.map((s) => STATE_NAMES[s] ?? s).join(" and ") };
  }
  if (where.join() !== c.states.join() && where.includes(state)) return { spawn, why: "migrated" };
  return { spawn, why: "regional" };
}

const RANK: Record<Story["why"], number> = { stray: 0, passing: 0, migrated: 1, regional: 2, common: 3 };

function clock(ms: number) {
  return new Date(ms).toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit" });
}
function partOfDay(ms: number) {
  const h = new Date(ms).getHours();
  if (h < 5) return "overnight";
  if (h < 12) return "this morning";
  if (h < 17) return "this afternoon";
  if (h < 21) return "this evening";
  return "tonight";
}

/** A spot with no name, described: "a park on the north side of town". */
function describeSpot(spot: HuntSpot, center: { lat: number; lon: number }) {
  const kinds: Partial<Record<HuntSpot[1], string>> = {
    woods: "a trailhead",
    park: "a park",
    water: "the water",
    high: "an overlook",
    graves: "a cemetery",
    ruins: "some old ruins",
    bridge: "a footbridge",
    library: "the library",
  };
  const dy = spot[3] - center.lat;
  const dx = (spot[4] - center.lon) * Math.cos((center.lat * Math.PI) / 180);
  const side = ["north", "northeast", "east", "southeast", "south", "southwest", "west", "northwest"][Math.round((((Math.atan2(dx, dy) * 180) / Math.PI + 360) % 360) / 45) % 8];
  return `${kinds[spot[1]] ?? "a quiet spot"} on the ${side} side of town`;
}

function write(story: Story, town: string, rand: () => number, center: { lat: number; lon: number }) {
  const c: Creature = story.spawn.creature;
  const spot = story.spawn.spot[2] || describeSpot(story.spawn.spot, center);
  const pick = <T,>(list: T[]) => list[Math.floor(rand() * list.length)]!;
  const leg = MIGRATION[c.id]?.find((l) => l.months.includes(new Date().getMonth() + 1));
  const lines: Record<Story["why"], { headline: string; body: string }> = {
    stray: {
      headline: pick([`${c.name} strays into ${town}?`, `Long way from home: ${c.name} reported near ${spot}`]),
      body: `Residents near ${spot} say they've seen what looks like a ${c.name}, well outside its usual haunts in ${story.from}. Those who track these things think it wandered over the state line.`,
    },
    passing: {
      headline: pick([`${c.name} passing through ${town}`, `Just visiting? ${c.name} spotted near ${spot}`]),
      body: `A ${c.name} has been reported near ${spot}, apparently on its way to ${story.from}. ${leg?.note ?? ""} It may not stay long.`,
    },
    migrated: {
      headline: pick([`${c.name} back for the season`, `They're back: ${c.name} seen near ${spot}`]),
      body: `${leg?.note ?? "It's that time of year again."} Folks near ${spot} report the ${c.name} has turned up right on schedule.`,
    },
    regional: {
      headline: pick([`${c.name} seen near ${spot}`, `Another ${c.name} sighting in ${town}`, `Locals buzzing over ${c.name} near ${spot}`]),
      body: `Another reported sighting of the ${c.name}, this time near ${spot}. Old-timers say it's been around these parts for generations.`,
    },
    common: {
      headline: pick([`Strange visitor near ${spot}`, `What was that? ${c.name} reported in ${town}`]),
      body: `A ${c.name} was reported near ${spot}. A neighbor got a photo, though as usual it didn't come out very well.`,
    },
  };
  return lines[story.why];
}

/** The day's paper (or null: nothing to report around here). */
async function makeIssue(id: string, at: number, center: { lat: number; lon: number }, spots: HuntSpot[], stateOf: (lat: number, lon: number) => string | null, preview: boolean, fallbackTown: () => Promise<string>, hunter?: Hunter): Promise<Issue | null> {
  const near = spots.filter((s) => feetBetween(center.lat, center.lon, s[3], s[4]) <= AREA_MILES * 5280);
  if (!near.length) return null;
  const rand = seeded(`${id}|${center.lat.toFixed(2)}|${center.lon.toFixed(2)}`);
  const state = stateOf(center.lat, center.lon);
  const stories: Story[] = [];
  // The day from when it comes out: what'll be where.
  for (let w = windowOf(at); w < windowOf(at + 16 * 3_600_000); w++) {
    for (const spawn of spawnsFor(near, w, stateOf, undefined, preview, savedLevel())) if (!spawn.creature.sacred) stories.push(storyFor(spawn, state, w * WINDOW_MS));
  }
  if (!stories.length) return null;
  const best = Math.min(...stories.map((s) => RANK[s.why]));
  const pool = stories.filter((s) => RANK[s.why] === best);
  const story = pool[Math.floor(rand() * pool.length)]!;
  const { creature, spot, window } = story.spawn;
  const area = await areaFor(center, fallbackTown);
  const town = area.town;
  const back = window * WINDOW_MS;
  const { headline, body } = write(story, town, rand, center);
  const gear = gearFor(creature);
  const miles = feetBetween(center.lat, center.lon, spot[3], spot[4]) / 5280;
  const tip =
    `Our sources say it'll be back near ${spot[2] || "the same spot"} ${partOfDay(back)}, around ${clock(back)} (${miles < 0.2 ? "just around the corner" : `${miles.toFixed(1)} mi away`}). ` +
    (gear.length ? `Anyone heading out should bring ${gearWords(gear)}. ` : "") +
    `Can't make it? Set a trail cam out there.` +
    (creature.weather?.length ? ` It's said to like ${creature.weather.join(" and ")}.` : "") +
    (creature.when !== "any" ? ` Best seen: ${WHEN_NAMES[creature.when].toLowerCase()}.` : "");
  return { id, at, paper: area.paper, town, center: { lat: center.lat, lon: center.lon }, kind: creature.id, spot: spot[2] || describeSpot(spot, center), spotKind: spot[1], lat: spot[3], lon: spot[4], back, headline, body, tip, byline: bylineFor(hunter, at, rand) };
}

/** A piece about one of your catches from the two days before the paper: a rare one, or the first of its kind. */
function bylineFor(hunter: Hunter | undefined, at: number, rand: () => number): Issue["byline"] {
  if (!hunter || hunter.level < BYLINE_LEVEL) return undefined;
  const first = hunter.name.split(" ")[0] || "A local hunter";
  const recent = hunter.recent.filter((r) => r.at <= at && at - r.at < 2 * 86_400_000);
  const notable = recent.find((r) => creatureById.get(r.kind)?.tier === "legendary") ?? recent.find((r) => r.first) ?? recent.find((r) => creatureById.get(r.kind)?.tier === "regional");
  if (!notable) return undefined;
  const c = creatureById.get(notable.kind);
  if (!c) return undefined;
  const where = notable.spot ? ` near ${notable.spot}` : "";
  const quote = [`"I knew it was out there,"`, `"You just have to be patient,"`, `"Nobody believed me,"`, `"It looked right at me,"`][Math.floor(rand() * 4)];
  return {
    headline: `Local hunter ${first} spots a ${c.name}`,
    body: `${first} got a look at a ${c.name}${where} ${new Date(notable.at).toLocaleDateString("en-US", { weekday: "long" })}. ${quote} ${first} told us.${notable.first ? " It's the first one they've ever logged." : ""}`,
  };
}

/** A newspaper photo: grainy, halftoned, blurry. */
export async function drawPaperPhoto(issue: Issue, creature: Creature): Promise<string> {
  const W = 480;
  const H = 320;
  const rand = seeded(issue.id);
  const scene = document.createElement("canvas");
  scene.width = W;
  scene.height = H;
  const sc = scene.getContext("2d")!;
  // Trees and ground, out of focus.
  const g = sc.createLinearGradient(0, 0, 0, H);
  g.addColorStop(0, "#9a9a9a");
  g.addColorStop(0.6, "#6b6b6b");
  g.addColorStop(1, "#3c3c3c");
  sc.fillStyle = g;
  sc.fillRect(0, 0, W, H);
  sc.fillStyle = "#2c2c2c";
  for (let i = 0; i < 9; i++) sc.fillRect(rand() * W, 0, 8 + rand() * 18, H);
  const sprite = await creatureSprite(creature);
  const ih = H * (0.5 + rand() * 0.25);
  const iw = (ih * (sprite.width || 1)) / (sprite.height || 1);
  sc.filter = "grayscale(1) blur(3px)";
  sc.drawImage(sprite, W * (0.3 + rand() * 0.4) - iw / 2, H * 0.92 - ih, iw, ih);
  sc.filter = "none";
  // Halftone: one dot per cell, sized by how dark it is.
  const cell = 5;
  const lo = document.createElement("canvas");
  lo.width = W / cell;
  lo.height = H / cell;
  const lc = lo.getContext("2d")!;
  lc.drawImage(scene, 0, 0, lo.width, lo.height);
  const px = lc.getImageData(0, 0, lo.width, lo.height).data;
  const out = document.createElement("canvas");
  out.width = W;
  out.height = H;
  const ctx = out.getContext("2d")!;
  ctx.fillStyle = "#e9e3d3";
  ctx.fillRect(0, 0, W, H);
  ctx.fillStyle = "#1d1b17";
  for (let y = 0; y < lo.height; y++) {
    for (let x = 0; x < lo.width; x++) {
      const i = (y * lo.width + x) * 4;
      const dark = 1 - (px[i]! * 0.3 + px[i + 1]! * 0.59 + px[i + 2]! * 0.11) / 255;
      const r = (cell / 2) * Math.sqrt(dark) * 1.15;
      if (r < 0.3) continue;
      ctx.beginPath();
      ctx.arc(x * cell + cell / 2, y * cell + cell / 2, r, 0, Math.PI * 2);
      ctx.fill();
    }
  }
  return out.toDataURL("image/jpeg", 0.8);
}

/**
 * Bring the papers up to date from where you are (called by the hunt, which has the spots, once
 * you've stopped somewhere a while: see settledAt).
 *
 * - The first paper ever: right away.
 * - Today's, on a paper day (every other day, 8 AM), for where you are.
 * - Somewhere new (over NEW_PAPER_MILES from your last paper): that area's paper, right away (a few a
 *   day at most).
 * - The next paper day's, written ahead with its 8 AM notification; if you're somewhere new by
 *   then, it's written again for here (and the notification with it).
 */
export async function refreshPapers(input: {
  center: { lat: number; lon: number };
  spots: HuntSpot[];
  stateOf: (lat: number, lon: number) => string | null;
  preview: boolean;
  fallbackTown: () => Promise<string>;
  hunter?: Hunter;
}) {
  const issues = await loadIssues();
  const now = Date.now();
  const byId = new Map(issues.map((i) => [i.id, i]));
  const changed: Issue[] = [];
  const put = async (id: string, at: number, extra = false) => {
    const issue = await makeIssue(id, at, input.center, input.spots, input.stateOf, input.preview, input.fallbackTown, input.hunter).catch(() => null);
    if (!issue) return false;
    const next = extra ? { ...issue, extra: true } : issue;
    byId.set(id, next);
    changed.push(next);
    return true;
  };
  const here = (i: Issue) => milesBetween(centerOf(i), input.center) <= NEW_PAPER_MILES;
  const out = issues.filter((i) => i.at <= now).sort((a, b) => b.at - a.at);
  const today = dayId(new Date(now));

  if (!out.length && !issues.some((i) => i.at > now)) {
    // The first one ever: out now.
    await put(today, now - 1000);
  } else {
    // Today's paper, on a paper day.
    if (issueDay(now) && now >= morningOf(now) && !byId.has(today)) await put(today, morningOf(now));
    // Somewhere new since your last paper: the paper here.
    const latest = [...byId.values()].filter((i) => i.at <= now).sort((a, b) => b.at - a.at)[0];
    const extrasToday = [...byId.values()].filter((i) => i.extra && dayId(new Date(i.at)) === today).length;
    if (latest && !here(latest) && extrasToday < EXTRAS_A_DAY) {
      let n = 2;
      while (byId.has(`${today}~${n}`)) n++;
      await put(`${today}~${n}`, now - 1000, true);
    }
  }
  // The next paper day, ahead of time; again, for here, if it was written somewhere else.
  for (let plus = 1; plus <= 2; plus++) {
    const at = morningOf(now, plus);
    if (!issueDay(at)) continue;
    const id = dayId(new Date(at));
    const ahead = byId.get(id);
    if (!ahead || (!here(ahead) && ahead.at > now)) await put(id, at);
    break;
  }
  if (!changed.length) return;
  await saveIssues([...byId.values()].sort((a, b) => b.at - a.at).slice(0, 30));
  // Notifications for the ones still to come out (a rewritten one replaces its old one).
  void scheduleHuntNotes(changed.map((i) => ({ key: `paper:${i.id}`, at: i.at, title: i.paper, body: i.headline, open: { open: "newspaper", issue: i.id } })));
}

// --- Stopped somewhere (the paper only changes once you've been in one place a while).

/** How long you've to be in one place before the paper catches up with you. */
export const SETTLE_MS = 60 * 60_000;
/** Moving farther than this from where you stopped starts the clock again (miles). */
const SETTLE_MILES = 1;
const SETTLE_KEY = "paper-settled";

/**
 * Note where you are; returns since when you've been here (ms). Seen whenever the hunt has your
 * position: moving on (a drive) starts it again, so the paper doesn't update along the way.
 */
export function settledAt(lat: number, lon: number, now = Date.now()): number {
  let kept: { lat: number; lon: number; since: number } | null = null;
  try {
    kept = JSON.parse(localStorage.getItem(SETTLE_KEY) ?? "null");
  } catch {
    kept = null;
  }
  if (kept && milesBetween(kept, { lat, lon }) <= SETTLE_MILES) return kept.since;
  try {
    localStorage.setItem(SETTLE_KEY, JSON.stringify({ lat, lon, since: now }));
  } catch {
    // Not kept: counts from now.
  }
  return now;
}

/** Its photo (drawn once, then kept). */
export async function keepPaperPhoto(id: string, photo: string) {
  const issues = await loadIssues();
  await saveIssues(issues.map((i) => (i.id === id ? { ...i, photo } : i)));
}
