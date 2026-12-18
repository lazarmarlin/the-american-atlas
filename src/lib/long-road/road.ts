/**
 * The Long Road (the RPG, "Sightings: The Long Road"): a chapter is three legs of road out of Hollow Creek,
 * each a branching map of stops ending at a landmark, the last at the region's legend. You pick the next
 * stop from the two or three ahead. Encounters are games of Sightings against the computer; everything
 * else (diners, motels, witnesses, strange events) resolves here.
 *
 * All of it runs on the phone and is saved in localStorage: no server, so nothing here touches the Hunt's
 * balance. This file is the rules only; the screen is components/long-road.tsx.
 */
import { CARDS, isLegend, regionsOf, type CryptidCard, type Region } from "@/lib/sightings/cards";
import type { AiLevel } from "@/lib/sightings/ai";
import type { HuntKind } from "@/lib/cryptids";
import type { Sightings } from "@/lib/sightings/rules";

export type StopKind = "stakeout" | "haunt" | "witness" | "darkroom" | "diner" | "motel" | "shop" | "strange" | "lookout" | "landmark" | "legend";

export const STOP_INFO: Record<StopKind, { name: string; what: string; why: string }> = {
  stakeout: { name: "Stakeout", what: "Wait, get close, get the shot: a game of Sightings.", why: "Photos, money, credibility" },
  haunt: { name: "Haunt", what: "A harder stakeout at a named place, with that place on the table.", why: "Rarer cryptids, better photos" },
  witness: { name: "Witness", what: "Someone who saw something. Talk them into telling you.", why: "A lead: your next encounter starts with a Witness" },
  darkroom: { name: "Darkroom", what: "Develop the leg’s film and fix your best shot.", why: "One photo a grade better" },
  diner: { name: "Diner", what: "Rest, eat, overhear a rumor.", why: "Fear back, a tip" },
  motel: { name: "Motel", what: "Sleep. The clock goes to morning.", why: "All your Fear back" },
  shop: { name: "Roadside shop", what: "Film and gas, for a price.", why: "Fill a gap in the bag" },
  strange: { name: "Strange event", what: "A short story with a choice.", why: "Risk for a reward" },
  lookout: { name: "Lookout", what: "See every stop on the rest of the leg.", why: "Plan the road" },
  landmark: { name: "Landmark", what: "The end of the leg: a tough stakeout at a famous place.", why: "A big photo, and the next leg" },
  legend: { name: "The legend", what: "The chapter’s legend. One shot at it.", why: "The cover of the paper" },
};

/** The four lights a day goes through; every stop moves the clock one on. */
export const CLOCK = ["morning", "day", "dusk", "night"] as const;
export type Clock = (typeof CLOCK)[number];

export const GRADES = ["Blurry", "Partial", "Clear", "Iconic"] as const;
export type Grade = (typeof GRADES)[number];

export type RoadStop = {
  id: string;
  row: number;
  /** 0..1 across the map. */
  col: number;
  kind: StopKind;
  /** Rows ahead it connects to. */
  next: string[];
  /** Encounters: who's been seen here. */
  cryptid?: string;
  /** Haunts and landmarks: the place, and its Haunt on the table. */
  place?: string;
  haunt?: HuntKind;
  /** Strange events: which one. */
  event?: string;
};

export type RoadLeg = { title: string; landmark: string; stops: RoadStop[] };

export type RoadPhoto = { cryptid: string; grade: Grade; where: string; leg: number; at: number };

export type RoadRun = {
  v: 1;
  region: Region;
  /** Your camera bag: the Sightings deck you play encounters with. */
  deck: { name: string; cards: string[] };
  seed: number;
  leg: number;
  legs: RoadLeg[];
  /** Where you are (a stop id); null at the start of a leg. */
  at: string | null;
  visited: string[];
  clock: number;
  day: number;
  gas: number;
  film: number;
  fear: number;
  cash: number;
  /** A Witness's lead: the next encounter starts with one Witness. */
  lead: boolean;
  /** A lookout: the whole leg is visible. */
  scouted: boolean;
  photos: RoadPhoto[];
  log: string[];
  /** Encounter in progress (the stop id), so a closed app picks it back up. */
  pending: string | null;
  over: null | "home" | "won";
  started: number;
};

export const MAX = { gas: 9, film: 12, fear: 10 };
export const FILM_PER_SHOT = 3;
export const PRICES = { film: 15, gas: 10 };

/** Chapters (regions) and their legs. Phase 1: Appalachia. */
export const CHAPTERS: Partial<Record<Region, { title: string; legs: { title: string; landmark: string; place: string; haunt: HuntKind; cryptid: string }[]; legend: string }>> = {
  appalachia: {
    title: "Chapter 1: The Red Eyes",
    legs: [
      { title: "Into the hollows", landmark: "Flatwoods, WV", place: "The hilltop at Flatwoods", haunt: "high", cryptid: "flatwoods-monster" },
      { title: "The TNT Area", landmark: "Point Pleasant, WV", place: "The TNT bunkers", haunt: "ruins", cryptid: "kelly-hopkinsville-goblins" },
      { title: "The Silver Bridge", landmark: "The Silver Bridge", place: "The Silver Bridge", haunt: "bridge", cryptid: "mothman" },
    ],
    legend: "mothman",
  },
};

export const STRANGE: Record<string, { title: string; text: string; choices: { label: string; result: string; fx: Partial<Pick<RoadRun, "gas" | "film" | "fear" | "cash">> & { lead?: boolean; grade?: boolean } }[] }> = {
  hitchhiker: {
    title: "The hitchhiker",
    text: "A pale woman in white stands at the shoulder, asking for a ride to the bridge.",
    choices: [
      { label: "Give her a ride", result: "She says nothing the whole way. When you look over, the seat is empty, and there’s a map on it with an X.", fx: { gas: -1, lead: true } },
      { label: "Drive on", result: "You keep the gas. In the mirror, she isn’t there.", fx: { fear: -1 } },
    ],
  },
  zoo: {
    title: "The roadside zoo",
    text: "A cage marked “REAL JACKALOPE, $2.” It’s a rabbit with glued-on antlers.",
    choices: [
      { label: "Photograph it anyway", result: "The Courier runs it under “LOCAL MAN FOOLED.” The man is you.", fx: { film: -1, cash: -5 } },
      { label: "Check the field behind it", result: "Something with real antlers watches you from the tall grass, then it’s gone. Your best photo looks better already.", fx: { grade: true } },
    ],
  },
  booth: {
    title: "The diner booth",
    text: "A man in a good suit offers twice what the Bureau pays for your film, undeveloped.",
    choices: [
      { label: "Sell him a roll", result: "He pays in crisp bills and leaves a business card: Ponzi Pines Capital. Bernard Pines remembers who says yes.", fx: { film: -3, cash: 30 } },
      { label: "No thanks", result: "He smiles like he’s writing your name down.", fx: {} },
    ],
  },
  radio: {
    title: "The radio",
    text: "The car radio drifts off the station into a voice reading numbers. Then: your license plate.",
    choices: [
      { label: "Turn it up", result: "The numbers are coordinates. You write them down.", fx: { fear: -2, lead: true } },
      { label: "Turn it off", result: "It turns itself back on at the next mile marker. You drive faster.", fx: { gas: -1 } },
    ],
  },
  flat: {
    title: "A flat tire",
    text: "Pop, then a thump. Miles from anywhere, and the woods are very quiet.",
    choices: [
      { label: "Change it yourself", result: "Done in twenty minutes. Something watched the whole time.", fx: { fear: -2 } },
      { label: "Flag down a trucker", result: "Nancy’s cousin, it turns out. He won’t take your money, but he takes your film for “safekeeping.”", fx: { film: -2 } },
    ],
  },
};

// A small seeded random number generator, so a road is the same road if you leave and come back.
function rng(seed: number) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** A region's cryptids for encounters (plain cards, no sacred figures, no legends). */
export function roadCryptids(r: Region): CryptidCard[] {
  return CARDS.filter((c): c is CryptidCard => c.type === "cryptid" && !c.of && c.rarity !== "sacred" && !isLegend(c) && regionsOf(c).includes(r));
}

const ROWS = 7; // stops before the landmark

function pickKind(row: number, r: () => number): StopKind {
  const bag: [StopKind, number][] = [
    ["stakeout", 32],
    ["haunt", row >= 2 ? 12 : 0],
    ["witness", 11],
    ["diner", row >= 1 ? 9 : 0],
    ["motel", row >= 3 ? 7 : 0],
    ["shop", 8],
    ["strange", 11],
    ["lookout", row <= 3 ? 5 : 0],
    ["darkroom", row >= 3 ? 6 : 0],
  ];
  const total = bag.reduce((n, [, w]) => n + w, 0);
  let x = r() * total;
  for (const [k, w] of bag) if ((x -= w) < 0) return k;
  return "stakeout";
}

/** One leg: seven rows of two or three stops, every stop reachable, each joined to one or two ahead, then the landmark. */
export function makeLeg(region: Region, leg: number, seed: number): RoadLeg {
  const ch = CHAPTERS[region]!;
  const def = ch.legs[leg]!;
  const r = rng(seed + leg * 7919);
  const pool = roadCryptids(region);
  const common = pool.filter((c) => c.rarity === "common" || c.rarity === "uncommon");
  const rare = pool.filter((c) => c.rarity !== "common" && c.rarity !== "uncommon");
  const pick = <T,>(xs: T[]) => xs[Math.floor(r() * xs.length)]!;
  const events = Object.keys(STRANGE);
  const rows: RoadStop[][] = [];
  for (let row = 0; row < ROWS; row++) {
    const n = row === 0 ? 2 + Math.round(r()) : 2 + Math.round(r());
    const cols = n === 2 ? [0.3, 0.7] : [0.18, 0.5, 0.82];
    rows.push(
      cols.map((col, i) => {
        const kind = pickKind(row, r);
        const s: RoadStop = { id: `${leg}-${row}-${i}`, row, col: Math.min(0.9, Math.max(0.1, col + (r() - 0.5) * 0.1)), kind, next: [] };
        if (kind === "stakeout") s.cryptid = pick(common.length ? common : pool).id;
        if (kind === "haunt") {
          s.cryptid = pick(rare.length ? rare : pool).id;
          s.haunt = pick<HuntKind>(["woods", "ruins", "graves", "bridge", "water", "high"]);
          s.place = HAUNT_PLACES[s.haunt];
        }
        if (kind === "strange") s.event = pick(events);
        return s;
      }),
    );
  }
  const landmark: RoadStop = { id: `${leg}-L`, row: ROWS, col: 0.5, kind: leg === ch.legs.length - 1 ? "legend" : "landmark", next: [], cryptid: def.cryptid, place: def.place, haunt: def.haunt };
  // Join each row to the next: every stop goes to the nearest one or two ahead, and every stop ahead is reached.
  for (let row = 0; row < ROWS - 1; row++) {
    const here = rows[row]!;
    const ahead = rows[row + 1]!;
    for (const s of here) {
      const byDist = [...ahead].sort((a, b) => Math.abs(a.col - s.col) - Math.abs(b.col - s.col));
      s.next = [byDist[0]!.id];
      if (byDist[1] && Math.abs(byDist[1].col - s.col) < 0.45 && r() < 0.6) s.next.push(byDist[1].id);
    }
    for (const a of ahead) {
      if (!here.some((s) => s.next.includes(a.id))) {
        const nearest = [...here].sort((x, y) => Math.abs(x.col - a.col) - Math.abs(y.col - a.col))[0]!;
        nearest.next.push(a.id);
      }
    }
  }
  for (const s of rows[ROWS - 1]!) s.next = [landmark.id];
  return { title: def.title, landmark: def.landmark, stops: [...rows.flat(), landmark] };
}

export const HAUNT_PLACES: Record<HuntKind, string> = {
  woods: "A logging road at night",
  high: "A fire tower",
  water: "The river landing",
  park: "A roadside park",
  graves: "An old family cemetery",
  ruins: "A shut-down mine",
  bridge: "A covered bridge",
  library: "The county library",
};

export function newRun(deck: { name: string; cards: string[] }, region: Region = "appalachia", seed = (Math.random() * 2 ** 31) >>> 0): RoadRun {
  const ch = CHAPTERS[region]!;
  return {
    v: 1,
    region,
    deck,
    seed,
    leg: 0,
    legs: ch.legs.map((_, i) => makeLeg(region, i, seed)),
    at: null,
    visited: [],
    clock: 0,
    day: 1,
    gas: MAX.gas,
    film: MAX.film,
    fear: MAX.fear,
    cash: 40,
    lead: false,
    scouted: false,
    photos: [],
    log: ["You fill the tank at Nancy’s and turn onto the highway."],
    pending: null,
    over: null,
    started: Date.now(),
  };
}

export const legOf = (run: RoadRun) => run.legs[run.leg]!;
export const stopOf = (run: RoadRun, id: string) => legOf(run).stops.find((s) => s.id === id) ?? null;

/** The stops you can go to next. */
export function choices(run: RoadRun): RoadStop[] {
  const leg = legOf(run);
  if (run.over) return [];
  if (!run.at) return leg.stops.filter((s) => s.row === 0);
  const here = stopOf(run, run.at);
  return (here?.next ?? []).map((id) => stopOf(run, id)!).filter(Boolean);
}

/** What you can see: two rows ahead of you, the landmark always, everything after a lookout. */
export function visible(run: RoadRun, s: RoadStop): boolean {
  if (run.scouted || s.kind === "landmark" || s.kind === "legend") return true;
  const row = run.at ? stopOf(run, run.at)!.row : -1;
  return s.row <= row + 2;
}

export const clockOf = (run: RoadRun): Clock => CLOCK[run.clock % 4]!;
export const isEncounter = (k: StopKind) => k === "stakeout" || k === "haunt" || k === "landmark" || k === "legend";

const say = (run: RoadRun, line: string) => {
  run.log = [...run.log, line].slice(-30);
};

/** Driving to a stop: gas, the clock, and (out of gas) walking, which costs Fear. */
export function driveTo(prev: RoadRun, id: string): RoadRun {
  const run: RoadRun = structuredClone(prev);
  const s = stopOf(run, id);
  if (!s || !choices(prev).some((c) => c.id === id)) return prev;
  run.at = id;
  run.visited = [...run.visited, id];
  if (run.gas > 0) run.gas -= 1;
  else {
    run.fear = Math.max(0, run.fear - 2);
    say(run, "Out of gas: you walk the last miles in the dark. (Fear −2)");
  }
  run.clock += 1;
  if (run.clock % 4 === 0) run.day += 1;
  if (isEncounter(s.kind)) run.pending = id;
  return homeIfBroken(run);
}

function homeIfBroken(run: RoadRun) {
  if (run.fear <= 0 && !run.over) {
    run.over = "home";
    say(run, "That’s enough for one trip. You turn the car around and head home to Hollow Creek.");
  }
  return run;
}

/** Settle a stop that isn't an encounter. `choice` is a strange event's pick; `buy` is the shop's. */
export function settle(prev: RoadRun, choice?: number, buy?: "film" | "gas"): { run: RoadRun; line: string } {
  const run: RoadRun = structuredClone(prev);
  const s = run.at ? stopOf(run, run.at) : null;
  if (!s) return { run, line: "" };
  let line = "";
  switch (s.kind) {
    case "witness":
      run.lead = true;
      line = WITNESS_LINES[(run.visited.length + run.seed) % WITNESS_LINES.length]!;
      break;
    case "diner": {
      const back = Math.min(3, MAX.fear - run.fear);
      run.fear += back;
      run.cash -= Math.min(run.cash, 5);
      line = `${RUMORS[(run.visited.length + run.seed) % RUMORS.length]!} (Fear +${back}, $5 for the pie)`;
      break;
    }
    case "motel":
      run.fear = MAX.fear;
      run.clock = Math.ceil(run.clock / 4) * 4;
      run.day = Math.floor(run.clock / 4) + 1;
      line = "Clean sheets, a humming ice machine, and no knocking at the window. Mostly. You wake up at dawn. (Fear back to full)";
      break;
    case "shop": {
      if (buy === "film" && run.cash >= PRICES.film && run.film < MAX.film) {
        run.cash -= PRICES.film;
        run.film = Math.min(MAX.film, run.film + 6);
        line = "Two rolls of film, a little old but they’ll do.";
      } else if (buy === "gas" && run.cash >= PRICES.gas && run.gas < MAX.gas) {
        run.cash -= PRICES.gas;
        run.gas = Math.min(MAX.gas, run.gas + 4);
        line = "The pump clicks off at a number you try not to look at.";
      } else line = "You look around and buy nothing.";
      break;
    }
    case "darkroom": {
      const best = bestUpgradable(run);
      if (best) {
        best.grade = GRADES[GRADES.indexOf(best.grade) + 1]!;
        line = `In the red light, your ${nameOf(best.cryptid)} comes up ${best.grade.toLowerCase()}.`;
      } else line = "Nothing on this leg’s film worth fixing. You develop it anyway; it smells great.";
      break;
    }
    case "lookout":
      run.scouted = true;
      line = "From the fire tower you can see the whole road ahead, all the way to the landmark.";
      break;
    case "strange": {
      const ev = STRANGE[s.event ?? "flat"]!;
      const c = ev.choices[choice ?? 0] ?? ev.choices[0]!;
      const fx = c.fx;
      if (fx.gas) run.gas = clamp(run.gas + fx.gas, MAX.gas);
      if (fx.film) run.film = clamp(run.film + fx.film, MAX.film);
      if (fx.fear) run.fear = clamp(run.fear + fx.fear, MAX.fear);
      if (fx.cash) run.cash = Math.max(0, run.cash + fx.cash);
      if (fx.lead) run.lead = true;
      if (fx.grade) {
        const best = bestUpgradable(run);
        if (best) best.grade = GRADES[GRADES.indexOf(best.grade) + 1]!;
      }
      line = c.result;
      break;
    }
    default:
      break;
  }
  say(run, line);
  return { run: homeIfBroken(run), line };
}

const clamp = (n: number, max: number) => Math.max(0, Math.min(max, n));
const nameOf = (id: string) => CARDS.find((c) => c.id === id)?.name ?? id;
function bestUpgradable(run: RoadRun) {
  return [...run.photos].filter((p) => p.grade !== "Iconic").sort((a, b) => GRADES.indexOf(b.grade) - GRADES.indexOf(a.grade))[0] ?? null;
}

const WITNESS_LINES = [
  "An old man on a porch swing: “Comes down the ridge after the first frost. Always the same path.” You have a lead.",
  "A waitress on her smoke break: “Red eyes. Like bicycle reflectors, but they blinked.” You have a lead.",
  "A boy with a fishing pole: “It took my bobber. On purpose.” You have a lead.",
  "A deputy, off the record: “We don’t write those calls down anymore.” You have a lead.",
];
const RUMORS = [
  "Two truckers argue about whether it was an owl. It was not an owl.",
  "Somebody’s cousin saw lights over the ridge, moving against the wind.",
  "The cook says the dumpster gets “organized” some nights. Alphabetically.",
  "A booth of hunters go quiet when you mention the bridge.",
];

/** The encounter at your stop: who you're up against, and what's on the table. */
export function encounterSetup(run: RoadRun, s: RoadStop): { level: AiLevel; who: string; clock: "day" | "dusk" | "night"; haunts?: [HuntKind, HuntKind, HuntKind]; theirHead?: number } {
  const c = clockOf(run);
  const clock = c === "night" ? "night" : c === "dusk" ? "dusk" : "day";
  const level: AiLevel = s.kind === "legend" ? "ranger" : s.kind === "landmark" || s.kind === "haunt" ? (run.leg === 0 ? "rookie" : "ranger") : run.leg === 2 ? "ranger" : "rookie";
  const who = s.kind === "legend" ? `${nameOf(s.cryptid ?? "")} itself` : s.kind === "haunt" || s.kind === "landmark" ? "A rival photographer, staked out first" : "A rival photographer";
  const haunts = s.haunt ? ([s.haunt, "woods", "ruins"].filter((k, i, a) => a.indexOf(k) === i).concat(["park", "water"]).slice(0, 3) as [HuntKind, HuntKind, HuntKind]) : undefined;
  return { level, who, clock, haunts, theirHead: s.kind === "legend" ? 1 : undefined };
}

/** Start the encounter: a lead from a Witness puts one Witness on your side before the first card. */
export function withLead(g: Sightings, lead: boolean): Sightings {
  if (!lead) return g;
  g.players[0].proof += 1;
  const ev = g.players[0].ev ?? { photo: 0, footprint: 0, witness: 0 };
  g.players[0].ev = { photo: ev.photo ?? 0, footprint: ev.footprint ?? 0, witness: (ev.witness ?? 0) + 1 };
  return g;
}

/** How the shot came out: light, evidence and how many Fear the encounter cost. */
export function gradeShot(run: RoadRun, s: RoadStop, g: Sightings): Grade {
  const light = clockOf(run);
  const big = s.kind === "haunt" || s.kind === "landmark" || s.kind === "legend";
  let n = 1; // Partial
  if (light === "dusk") n += 1; // the best light
  if (light === "night" && big) n += 1; // the most to see, where it lives
  const ev = g.players[0].ev;
  if (ev && (ev.photo ?? 0) > 0 && (ev.footprint ?? 0) > 0 && (ev.witness ?? 0) > 0) n += 1; // the whole case: a Photo, a Footprint and a Witness
  return GRADES[Math.max(0, Math.min(3, n))]!;
}

const PAY: Record<Grade, number> = { Blurry: 5, Partial: 10, Clear: 20, Iconic: 40 };

/** The encounter's result. A win is a photo (if you had film); a loss costs Fear. */
export function finishEncounter(prev: RoadRun, won: boolean, g: Sightings): { run: RoadRun; line: string } {
  const run: RoadRun = structuredClone(prev);
  const s = run.pending ? stopOf(run, run.pending) : null;
  run.pending = null;
  run.lead = false;
  if (!s) return { run, line: "" };
  let line: string;
  if (won && run.film >= FILM_PER_SHOT) {
    run.film -= FILM_PER_SHOT;
    const grade = gradeShot(run, s, g);
    run.photos = [...run.photos, { cryptid: s.cryptid ?? "", grade, where: s.place ?? legOf(run).title, leg: run.leg, at: Date.now() }];
    const pay = PAY[grade] * (s.kind === "legend" ? 3 : s.kind === "landmark" || s.kind === "haunt" ? 2 : 1);
    run.cash += pay;
    line = `You got it: ${nameOf(s.cryptid ?? "")}, ${grade.toLowerCase()}. The Bureau wires you $${pay}.`;
  } else if (won) {
    line = `You win the standoff, but you’re out of film. ${nameOf(s.cryptid ?? "")} walks off into the trees, unphotographed.`;
  } else {
    run.fear = Math.max(0, run.fear - 3);
    line = `It got away, and so did your nerve. (Fear −3)`;
  }
  say(run, line);
  if (s.kind === "landmark" || s.kind === "legend") {
    if (!won) {
      // A landmark lost still opens the next leg: the trip goes on.
      line += " You’ll have to come back for that one.";
    }
    if (s.kind === "legend") {
      run.over = won ? "won" : "home";
      say(run, won ? "The Silver Bridge, the red eyes, the shot. Chapter one is done." : "The red eyes are gone. You drive home with what you’ve got.");
    } else {
      run.leg += 1;
      run.at = null;
      run.scouted = false;
      run.gas = MAX.gas;
      say(run, `On to the next leg: ${legOf(run).title}. You fill up the tank.`);
    }
  }
  return { run: homeIfBroken(run), line };
}

const SAVE = "long-road-run";
export function loadRun(): RoadRun | null {
  try {
    const raw = localStorage.getItem(SAVE);
    const r = raw ? (JSON.parse(raw) as RoadRun) : null;
    return r?.v === 1 ? r : null;
  } catch {
    return null;
  }
}
export function saveRun(run: RoadRun | null) {
  try {
    if (run) localStorage.setItem(SAVE, JSON.stringify(run));
    else localStorage.removeItem(SAVE);
  } catch {
    /* it just won't resume */
  }
}
