/**
 * The Long Road, played outside (claude/long-road-outdoors.md): one leg is one outing of 4 to 6 real
 * places near you, ending at a landmark. You get to each by going there (within 100 feet, at a walk:
 * 15 mph or less), and every stop costs a gallon of gas. The road is a thin layer over the Hunt: its
 * stakeouts are Hunt spots with something out (caught with the Hunt camera, as normal catches), its
 * diners and shops are the Hunt's pickup places.
 *
 * Gas: a leg starts with some free (on foot 2, by bike 1, by car none: a car already covers the miles),
 * then comes from real miles covered and roadside shops. Tapping never earns gas.
 *
 * Kept on the phone (localStorage); the catches themselves are the Hunt's, on the server.
 */
import type { StopKind } from "@/lib/long-road/road";
import type { HuntSpot } from "@/lib/cryptids";
import type { Supply } from "@/lib/hunt-supplies";

export type Mode = "foot" | "bike" | "car";
export const MODES: Record<Mode, { name: string; free: number; miles: number; perGas: number; note: string }> = {
  foot: { name: "On foot", free: 2, miles: 1.25, perGas: 0.5, note: "Short and close: 2 gallons to start, one more every half mile you walk." },
  bike: { name: "By bike", free: 1, miles: 2, perGas: 1.5, note: "1 gallon to start, one more every mile and a half." },
  car: { name: "By car", free: 2, miles: 2, perGas: 2, note: "2 gallons to start, one more every 2 miles you drive. Park and walk the last 100 feet: nothing works above 15 mph." },
};
/** Close enough to count as there (a little slack for a fuzzy fix). */
export const ARRIVE_FEET = 150;
export const ARRIVE_MPH = 15;

export type OutStop = {
  id: string;
  kind: StopKind;
  name: string;
  lat: number;
  lon: number;
  /** A Hunt spot (stakeouts, haunts, the landmark, lookouts, witnesses at a library). */
  spot?: string;
  tile?: string;
  /** What's out there now (a stakeout's creature), by name. */
  creature?: string;
  /** No ideal place in range: a stand-in that can do the job. */
  sub: boolean;
  /** A lead that points on down the road (a witness's tip, your trail cam's catch). */
  lead?: string;
  /** A stakeout's game of Sightings, played first: won (steadier, clearer) or lost (skittish). */
  game?: "won" | "lost";
  /** The landmark tonight is the legend version (a full moon, a sky event, real fog). */
  legend?: boolean;
  /** Arrived (paid its gas) and finished, with what happened. */
  here?: number;
  done?: number;
  line?: string;
};
export type OutLeg = {
  v: 1;
  id: string;
  mode: Mode;
  made: number;
  stops: OutStop[];
  gas: number;
  miles: number;
  milesPaid: number;
  done?: number;
  log: string[];
  /** Walked with friends (long-road/shared.ts): one tank on the server, and who else is on it. */
  shared?: { id: string; code: string; with: string[] };
};

export type NearSpot = { spot: HuntSpot; tile: string; miles: number; creature: { name: string; tier: string; gear: number } | null };
export type NearSupply = { sup: Supply; tile: string; miles: number };

const FOOD = new Set(["flour", "meat", "fish", "produce", "sugar"]);
const HAUNT_KINDS = new Set(["graves", "ruins", "bridge"]);

/** Builds a leg from the places around you, nearest first, ending at the landmark. Or why it can't. */
export function planLeg(mode: Mode, at: { lat: number; lon: number }, spots: NearSpot[], supplies: NearSupply[], night: boolean, cams: { n: number; lat: number; lon: number; caught: string | null }[] = []): OutLeg | { why: string } {
  const r = MODES[mode].miles;
  const inRange = spots.filter((s) => s.miles <= r);
  const out = inRange.filter((s) => s.creature);
  if (!out.length) return { why: "Nothing’s out near you right now. Check the forecast and try again in a bit." };
  const used = new Set<string>();
  const stops: OutStop[] = [];
  const fromSpot = (s: NearSpot, kind: StopKind, sub = false): OutStop => {
    used.add(s.spot[0]);
    return { id: `${kind}-${s.spot[0]}`, kind, name: s.spot[2] || placeWord(s.spot[1]), lat: s.spot[3], lon: s.spot[4], spot: s.spot[0], tile: s.tile, creature: kind === "stakeout" || kind === "haunt" || kind === "landmark" ? s.creature?.name : undefined, sub };
  };
  // The landmark: the best thing out (legendary, then regional), farthest away within reach.
  const rank = (s: NearSpot) => (s.creature!.tier === "legendary" ? 2 : s.creature!.tier === "regional" ? 1 : 0);
  const landmark = [...out].sort((a, b) => rank(b) - rank(a) || b.miles - a.miles)[0]!;
  used.add(landmark.spot[0]);
  // Stakeouts: things out now, the ones that need no gear first.
  for (const s of [...out].filter((x) => !used.has(x.spot[0])).sort((a, b) => a.creature!.gear - b.creature!.gear || a.miles - b.miles).slice(0, 2)) stops.push(fromSpot(s, "stakeout"));
  // A haunt: a cemetery, ruins or an old bridge (after dark, any quiet spot will do).
  const haunt = inRange.find((s) => !used.has(s.spot[0]) && HAUNT_KINDS.has(s.spot[1])) ?? (night ? inRange.find((s) => !used.has(s.spot[0]) && (s.spot[1] === "park" || s.spot[1] === "woods")) : undefined);
  if (haunt) stops.push(fromSpot(haunt, "haunt", !HAUNT_KINDS.has(haunt.spot[1])));
  // A witness at the library; a lookout up high.
  const library = inRange.find((s) => !used.has(s.spot[0]) && s.spot[1] === "library");
  if (library) stops.push(fromSpot(library, "witness"));
  const high = inRange.find((s) => !used.has(s.spot[0]) && s.spot[1] === "high");
  if (high) stops.push(fromSpot(high, "lookout"));
  // A diner (a place to eat), and a roadside shop (a hardware store stands in for a gas station).
  const near = supplies.filter((s) => s.miles <= r && s.sup[2]);
  const diner = near.find((s) => FOOD.has(s.sup[1]));
  if (diner) stops.push({ id: `diner-${diner.sup[0]}`, kind: "diner", name: diner.sup[2], lat: diner.sup[3], lon: diner.sup[4], tile: diner.tile, sub: !/diner/i.test(diner.sup[2]) });
  const shop = near.find((s) => s.sup[1] === "plaster-kit");
  if (shop) stops.push({ id: `shop-${shop.sup[0]}`, kind: "shop", name: shop.sup[2], lat: shop.sup[3], lon: shop.sup[4], tile: shop.tile, sub: true });
  // Your trail cam caught something since you were last out: it's a stop, and the start of a lead.
  const cam = cams.find((c) => c.caught && Math.hypot((c.lat - at.lat) * 69, (c.lon - at.lon) * 69 * Math.cos((at.lat * Math.PI) / 180)) <= r);
  if (cam) stops.push({ id: `cam-${cam.n}`, kind: "witness", name: `Your trail cam #${cam.n}`, lat: cam.lat, lon: cam.lon, sub: false, lead: `Your trail cam caught a ${cam.caught} here. Check it in Cams, and look for its tracks.` });
  // A trailhead if there's room: Bigfoot's snack.
  const woods = inRange.find((s) => !used.has(s.spot[0]) && s.spot[1] === "woods");
  if (woods && stops.length < 4) stops.push(fromSpot(woods, "trailhead"));
  // 3 to 5 before the landmark, in the order you'd walk them (nearest next), the landmark last.
  const path: OutStop[] = [];
  let from = at;
  const left = stops.slice(0, 5);
  while (left.length) {
    left.sort((a, b) => dist(from, a) - dist(from, b));
    const next = left.shift()!;
    path.push(next);
    from = next;
  }
  path.push(fromSpot(landmark, "landmark"));
  // Witnesses point on down the road: at what's out at the next encounter.
  path.forEach((s, i) => {
    if (s.kind !== "witness" || s.lead) return;
    const ahead = path.slice(i + 1).find((x) => x.creature);
    if (ahead) s.lead = `Someone saw a ${ahead.creature} out by ${ahead.name}. That's your next lead.`;
  });
  if (path.length < 2) return { why: "Not enough places near you for a leg. Try by bike or car, or somewhere with more around." };
  return { v: 1, id: `leg-${Date.now().toString(36)}`, mode, made: Date.now(), stops: path, gas: MODES[mode].free, miles: 0, milesPaid: 0, log: [] };
}

const placeWord = (k: string) => ({ woods: "The woods", high: "A high point", water: "The water", park: "The park", graves: "The cemetery", ruins: "The ruins", bridge: "The old bridge", library: "The library" })[k] ?? "A spot";
const dist = (a: { lat: number; lon: number }, b: { lat: number; lon: number }) => Math.hypot(a.lat - b.lat, (a.lon - b.lon) * Math.cos((a.lat * Math.PI) / 180));

/** Where you're headed: the first stop not done yet. */
export const nextStop = (leg: OutLeg) => leg.stops.find((s) => !s.done) ?? null;

/** A stakeout's game is over: what it means for the camera. */
export function stakeoutResult(leg: OutLeg, stopId: string, won: boolean): OutLeg {
  return { ...leg, stops: leg.stops.map((s) => (s.id === stopId ? { ...s, game: won ? "won" : "lost" } : s)), log: [won ? "You won the stakeout: it holds still for you." : "You lost the stakeout: it's skittish now.", ...leg.log].slice(0, 20) };
}
/** A new county on the road: a gallon, once a day. */
export function countyGas(leg: OutLeg, county: string, day = new Date().toDateString()): OutLeg | null {
  try {
    const seen = new Set(JSON.parse(localStorage.getItem("road-counties") ?? "[]") as string[]);
    if (!county || seen.has(county)) return null;
    seen.add(county);
    localStorage.setItem("road-counties", JSON.stringify([...seen].slice(-500)));
    if (localStorage.getItem("road-county-gas") === day) return null;
    localStorage.setItem("road-county-gas", day);
  } catch {
    return null;
  }
  return { ...leg, gas: Math.min(9, leg.gas + 1), log: [`+1 gas: a new county, ${county}`, ...leg.log].slice(0, 20) };
}

/** Real miles covered: gas for every stretch of them (by the leg's way of getting around). */
export function addMiles(leg: OutLeg, miles: number): OutLeg {
  if (leg.done || !(miles > 0) || miles > 2) return leg; // a jump in the fix isn't miles walked
  const total = leg.miles + miles;
  const per = MODES[leg.mode].perGas;
  const earned = Math.floor(total / per) - Math.floor(leg.milesPaid / per);
  return { ...leg, miles: total, milesPaid: earned > 0 ? total : leg.milesPaid, gas: Math.min(9, leg.gas + Math.max(0, earned)), log: earned > 0 ? [`+${earned} gas for the miles`, ...leg.log].slice(0, 20) : leg.log };
}

/** At the next stop (close enough, slow enough): it takes a gallon. A stop that doesn't need the camera finishes now. */
export function arrive(leg: OutLeg, stop: OutStop, now: number, rumor: string | null): { leg: OutLeg; line: string } | { why: string } {
  if (stop.here) return { why: "You’re already here." };
  if (leg.gas < 1) return { why: "Out of gas. Keep moving: real miles fill the tank." };
  let gas = leg.gas - 1;
  let line = "";
  let done: number | undefined;
  switch (stop.kind) {
    case "stakeout":
    case "haunt":
    case "landmark":
      line = stop.legend
        ? `Tonight it's the legend version. ${stop.creature ?? "Something"} is out here: stake it out, then get the shot.`
        : stop.creature
          ? `${stop.creature} is out here. Stake it out with a game of Sightings first if you like, then get the shot.`
          : "Quiet for now. Look for tracks.";
      break;
    case "diner":
      line = rumor ? `Over coffee: ${rumor}` : "Coffee and a slice. Nobody’s seen anything today.";
      done = now;
      break;
    case "shop":
      gas = Math.min(9, gas + 3);
      line = "Filled up: 3 gallons.";
      done = now;
      break;
    case "witness":
      line = stop.lead ?? (rumor ? `The librarian lowers her voice: ${rumor}` : "Nobody at the desk has seen a thing.");
      done = now;
      break;
    case "lookout":
      line = "From up here you can see the whole road ahead.";
      done = now;
      break;
    case "trailhead":
      line = "You leave a snack by the trail marker and back away slowly.";
      done = now;
      break;
    default:
      done = now;
  }
  const stops = leg.stops.map((s) => (s.id === stop.id ? { ...s, here: now, done, line } : s));
  return { leg: { ...leg, gas, stops, log: [`${stop.name}: ${line}`, ...leg.log].slice(0, 20) }, line };
}

/** A stakeout's done: the catch there, or moving on without it. The landmark ends the leg. */
export function finishStop(leg: OutLeg, stopId: string, line: string, now: number): OutLeg {
  const stops = leg.stops.map((s) => (s.id === stopId ? { ...s, done: now, line } : s));
  const last = stops[stops.length - 1]!;
  return { ...leg, stops, done: last.done ? now : undefined, log: [line, ...leg.log].slice(0, 20) };
}

const KEY = "road-outdoor-leg";
export function loadLeg(): OutLeg | null {
  try {
    const raw = localStorage.getItem(KEY);
    const leg = raw ? (JSON.parse(raw) as OutLeg) : null;
    // A leg is one outing: gone after a day.
    return leg?.v === 1 && Date.now() - leg.made < 24 * 3600_000 ? leg : null;
  } catch {
    return null;
  }
}
export function saveLeg(leg: OutLeg | null) {
  try {
    localStorage.setItem("road-ever", "1");
    if (leg) localStorage.setItem(KEY, JSON.stringify(leg));
    else localStorage.removeItem(KEY);
  } catch {
    // Storage off: the leg lasts while the app's open.
  }
  for (const f of listeners) f(leg);
}
const listeners = new Set<(leg: OutLeg | null) => void>();
export function onLeg(f: (leg: OutLeg | null) => void) {
  listeners.add(f);
  return () => void listeners.delete(f);
}
