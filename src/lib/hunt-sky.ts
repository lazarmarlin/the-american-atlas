/**
 * What the sky is doing, for Cryptid Hunt's spawns: the real weather over each
 * map tile (asked of Open-Meteo by the server, kept per tile per two-hour
 * window so every phone and the server agree), and sky events worked out from
 * the date alone: full moons, meteor showers, Friday the 13th.
 *
 * Creatures that like a weather ("likes fog") turn up far more in it and less
 * out of it; a full moon brings out hounds and beasts at night; meteor showers
 * bring the glowing and winged ones; Friday the 13th, more of everything.
 */
import type { Body, Creature } from "@/lib/cryptids";

export type SkyWeather = "clear" | "cloud" | "fog" | "rain" | "storm" | "snow" | "ice";
/** The weather over a tile: its kind, and whether it's windy (over about 20 mph). */
export type SkyNow = {
  kind: SkyWeather;
  windy: boolean;
  /** Winter: an inch or more of snow on the ground (tracks show farther and last into the next window). */
  snowCover?: boolean;
  /** Winter: highs at or below FREEZE_F for FREEZE_DAYS days running: the lakes are frozen (lake monsters under the ice). */
  frozen?: boolean;
};

export const FREEZE_DAYS = 3;
export const FREEZE_F = 32;
/** Snow on the ground (or falling): tracks show this much farther… */
export const SNOW_TRACKS_X = 1.5;
/** …and last this long into the next window (the server takes a catch from the window before, too). */
export const SNOW_GRACE_MIN = 40;
/** Frozen water: this many more spots in a thousand have something, and lake monsters are this much likelier. */
export const ICE_RATE = 120;
export const ICE_SERPENT_X = 4;
export const snowOnGround = (now: SkyNow | null | undefined) => Boolean(now && (now.snowCover || now.kind === "snow"));
/** A lake monster: a serpent that lives in the water. */
export const isLakeMonster = (c: Creature) => c.body === "serpent" && c.habitats.includes("water");

export type SkyEvent = { id: "full-moon" | "meteors" | "friday13"; name: string; line: string; night: boolean };

/** Days since a known new moon, mod the synodic month: 0 new, ~14.77 full. */
export function moonAge(ms: number) {
  const SYN = 29.530588853;
  const ref = Date.UTC(2000, 0, 6, 18, 14); // a new moon
  const days = (ms - ref) / 86_400_000;
  return ((days % SYN) + SYN) % SYN;
}

export const isFullMoon = (ms: number) => Math.abs(moonAge(ms) - 14.765) <= 1.1;

/** The big annual showers, by peak nights (month, first day, last day). */
const SHOWERS: [string, number, number, number][] = [
  ["Quadrantids", 1, 3, 4],
  ["Lyrids", 4, 21, 22],
  ["Eta Aquariids", 5, 5, 6],
  ["Perseids", 8, 11, 13],
  ["Orionids", 10, 20, 22],
  ["Leonids", 11, 16, 18],
  ["Geminids", 12, 13, 15],
];

/** US Eastern-ish calendar date for date-based events (they last the local day). */
function usDate(ms: number) {
  const d = new Date(ms - 5 * 3_600_000);
  return { y: d.getUTCFullYear(), m: d.getUTCMonth() + 1, day: d.getUTCDate(), dow: d.getUTCDay() };
}

/** Today's sky events. */
export function skyEvents(ms = Date.now()): SkyEvent[] {
  const out: SkyEvent[] = [];
  const { m, day, dow } = usDate(ms);
  if (isFullMoon(ms)) out.push({ id: "full-moon", name: "Full moon", line: "Full moon tonight: hounds and beasts are out after dark.", night: true });
  const shower = SHOWERS.find(([, sm, a, b]) => sm === m && day >= a && day <= b);
  if (shower) out.push({ id: "meteors", name: `${shower[0]} meteor shower`, line: `The ${shower[0]} peak tonight: glowing and winged things follow the meteors.`, night: true });
  if (day === 13 && dow === 5) out.push({ id: "friday13", name: "Friday the 13th", line: "Friday the 13th: more of everything, all day.", night: false });
  return out;
}

const NIGHT = (hour: number) => hour >= 19.5 || hour < 5.5;

/** How many in a thousand spots have something this window (the usual is `base`). */
export function spawnRate(base: number, ms: number, hour: number) {
  let rate = base;
  const ev = skyEvents(ms);
  if (ev.some((e) => e.id === "friday13")) rate = Math.max(rate, 500);
  if (NIGHT(hour) && ev.some((e) => e.id === "full-moon" || e.id === "meteors")) rate += 70;
  return Math.min(rate, 600);
}

const MOON_BODIES: Body[] = ["hound", "beast"];
const METEOR_BODIES: Body[] = ["glow", "winged"];

/** Does the weather (or the sky) fit what the catalog says a creature likes? null: can't tell (calm water, low tide). */
function fits(like: string, now: SkyNow | null, ms: number, hour: number): boolean | null {
  const k = now?.kind ?? "clear";
  if (like.includes("full moon")) return isFullMoon(ms) && NIGHT(hour);
  if (like.includes("fog")) return k === "fog";
  if (like.includes("storm") || like.includes("thunder")) return k === "storm";
  if (like.includes("rain")) return k === "rain" || k === "storm";
  if (like.includes("snow")) return k === "snow" || k === "ice";
  if (like.includes("wind")) return Boolean(now?.windy);
  if (like === "clear") return k === "clear";
  return null;
}

/** A creature's weight multiplier from the weather at the spot and the sky. */
export function skyWeight(c: Creature, now: SkyNow | null | undefined, ms: number, hour: number, spotKind?: string) {
  let x = 1;
  // Frozen lakes: the ones under the ice come up at the fishing holes.
  if (now?.frozen && spotKind === "water") x *= isLakeMonster(c) ? ICE_SERPENT_X : 0.7;
  if (c.weather?.length) {
    const said = c.weather.map((w) => fits(w.toLowerCase(), now ?? null, ms, hour)).filter((v) => v !== null);
    if (said.length) x *= said.some(Boolean) ? 4 : 0.4;
  }
  if (NIGHT(hour)) {
    const ev = skyEvents(ms);
    if (ev.some((e) => e.id === "full-moon") && MOON_BODIES.includes(c.body)) x *= 3;
    if (ev.some((e) => e.id === "meteors") && METEOR_BODIES.includes(c.body)) x *= 3;
  }
  return x;
}

// --- The weather over each tile (the phone's copy, from the server)

const tileWeather = new Map<string, SkyNow>();

export function setTileWeather(tile: string, win: number, now: SkyNow) {
  tileWeather.set(`${tile}|${win}`, now);
}

export function tileWeatherFor(tile: string, win: number): SkyNow | null {
  return tileWeather.get(`${tile}|${win}`) ?? null;
}

export const WEATHER_WORDS: Record<SkyWeather, string> = { clear: "Clear", cloud: "Cloudy", fog: "Fog", rain: "Rain", storm: "Storms", snow: "Snow", ice: "Freezing rain" };
