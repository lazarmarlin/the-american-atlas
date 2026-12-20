/**
 * The Living sky's extras, worked out (chat-sky.tsx draws them): the sky's colors from the sun's real
 * height, where the sun and moon sit, the land on the horizon, the full moon's name, Venus and
 * Jupiter, the northern lights, and when something walks the ridge. Close enough to the real sky
 * to look right; not an almanac.
 */
import { moonPhase, sunHeight, type SkyWeather } from "@/lib/sky";

const rad = Math.PI / 180;
const clamp = (v: number, a: number, b: number) => Math.min(b, Math.max(a, v));

/** Hours of the sun's own clock where you are (noon: the sun at its highest). */
export function solarHour(lon: number, at = new Date()) {
  return (((at.getUTCHours() + at.getUTCMinutes() / 60 + lon / 15) % 24) + 24) % 24;
}

// The sky top to bottom at each height of the sun (degrees above the horizon).
const KEYS: [number, [string, string, string]][] = [
  [-18, ["#070b1f", "#111836", "#1b2142"]],
  [-10, ["#121a42", "#252f60", "#373a66"]],
  [-5, ["#2a3365", "#6d5a8c", "#c98468"]],
  [-1, ["#3b477a", "#b9879d", "#f0a874"]],
  [3, ["#5f8cc4", "#e2bd96", "#f4b17c"]],
  [9, ["#78acdf", "#c4dbef", "#f0d9b5"]],
  [20, ["#6aa8e3", "#b2d5f1", "#e3eef6"]],
  [60, ["#5096dc", "#a3cdf0", "#dbeaf5"]],
];
const hex = (c: string) => [1, 3, 5].map((i) => parseInt(c.slice(i, i + 2), 16));
const toHex = (v: number[]) => "#" + v.map((x) => Math.round(clamp(x, 0, 255)).toString(16).padStart(2, "0")).join("");
export function mix(a: string, b: string, t: number) {
  const x = hex(a);
  const y = hex(b);
  return toHex(x.map((v, i) => v + (y[i]! - v) * t));
}

/** The sky's three colors (top, middle, bottom) for the sun at `h` degrees, dulled by weather. */
export function skyColors(h: number, weather: SkyWeather): [string, string, string] {
  let i = KEYS.findIndex(([k]) => k > h);
  if (i <= 0) i = i === 0 ? 1 : KEYS.length - 1;
  const [k0, c0] = KEYS[i - 1]!;
  const [k1, c1] = KEYS[i]!;
  const t = clamp((h - k0) / (k1 - k0), 0, 1);
  let out = c0.map((c, j) => mix(c, c1[j]!, t)) as [string, string, string];
  if (weather !== "clear") {
    const grey = h > -4 ? "#8b93a1" : "#1c2029";
    const amount = weather === "cloudy" ? 0.35 : weather === "fog" ? 0.55 : weather === "snow" ? 0.45 : 0.5;
    out = out.map((c) => mix(c, grey, amount)) as [string, string, string];
  }
  return out;
}

/** Where the sun sits (percent across and down) and how high it is; null below the horizon. */
export function sunSpot(lat: number, lon: number, at = new Date()) {
  const h = sunHeight(lat, lon, at);
  if (h < -4) return null;
  const hour = solarHour(lon, at);
  return { x: clamp(((hour - 6) / 12) * 100, -8, 108), y: clamp(84 - (h / 65) * 78, 6, 92), h };
}

/** Where the moon sits: it crosses the sky about 50 minutes later each day, full at midnight. */
export function moonSpot(lon: number, at = new Date()) {
  const phase = moonPhase(at);
  const transit = (12 + phase * 24) % 24;
  let ha = solarHour(lon, at) - transit;
  if (ha > 12) ha -= 24;
  if (ha < -12) ha += 24;
  const alt = Math.cos(ha * 15 * rad) * 62 - 4;
  if (alt < 0) return null;
  return { x: clamp(50 + (ha / 6) * 44, -6, 106), y: clamp(84 - (alt / 62) * 72, 6, 90), phase, alt };
}

const MOON_NAMES = ["Wolf", "Snow", "Worm", "Pink", "Flower", "Strawberry", "Buck", "Sturgeon", "Harvest", "Hunter's", "Beaver", "Cold"];
/** The full moon's old name, within a day or so of full. */
export function fullMoonName(at = new Date()): string | null {
  const p = moonPhase(at);
  return Math.abs(p - 0.5) < 0.035 ? `${MOON_NAMES[at.getMonth()]} Moon` : null;
}

/** Venus: an evening star in the west after sunset, or a morning star in the east before sunrise. */
export function venus(at = new Date()): { when: "evening" | "morning"; high: number } | null {
  // Inferior conjunction (between us and the sun), March 23, 2025; it comes round every 583.92 days.
  const p = ((((at.getTime() - Date.UTC(2025, 2, 23)) / 86400_000) / 583.92) % 1 + 1) % 1;
  if (p > 0.04 && p < 0.46) return { when: "morning", high: Math.sin(((p - 0.04) / 0.42) * Math.PI) };
  if (p > 0.54 && p < 0.96) return { when: "evening", high: Math.sin(((p - 0.54) / 0.42) * Math.PI) };
  return null;
}

/** Jupiter at night: up all night near opposition (Jan 10, 2026, every 398.88 days), lower in the west after. */
export function jupiter(lon: number, at = new Date()): { x: number; y: number } | null {
  const p = ((((at.getTime() - Date.UTC(2026, 0, 10)) / 86400_000) / 398.88) % 1 + 1) % 1;
  // Hidden near the sun (conjunction, about halfway round).
  if (p > 0.42 && p < 0.58) return null;
  // Highest at midnight on opposition; earlier each month after it, later before it.
  const transit = (24 + p * 24) % 24;
  let ha = solarHour(lon, at) - transit;
  if (ha > 12) ha -= 24;
  if (ha < -12) ha += 24;
  const alt = Math.cos(ha * 15 * rad) * 55 - 5;
  if (alt < 4) return null;
  return { x: clamp(50 + (ha / 6) * 44, 4, 96), y: clamp(80 - (alt / 55) * 66, 8, 78) };
}

/** Northern lights: seen this far south at that Kp (a rough rule of thumb), at night. */
export function auroraLikely(lat: number, kp: number) {
  return kp >= 4 && lat >= 66 - 2.5 * kp;
}

export type Land = "mountains" | "desert" | "coast" | "plains" | "hills" | "gulf" | "town";
/** The land on the horizon, from where you are (the lower 48, roughly; elsewhere, hills). */
export function landAt(lat: number, lon: number): Land {
  if (lon < -122.5 || (lon < -117 && lat < 34.5)) return "coast";
  if (lon < -103 && lat < 37.5 && lon > -117.5) return "desert";
  if (lon < -104) return "mountains";
  if (lon < -95.5) return "plains";
  if (lat < 30.8 && lon > -98) return "gulf";
  if (lon > -77.5 && lat > 38.5) return "town";
  return "hills";
}

export type Season = "spring" | "summer" | "fall" | "winter";
export function seasonOf(at = new Date(), lat = 40): Season {
  let m = at.getMonth() + 1;
  if (lat < 0) m = ((m + 5) % 12) + 1;
  return m >= 3 && m <= 5 ? "spring" : m >= 6 && m <= 8 ? "summer" : m >= 9 && m <= 11 ? "fall" : "winter";
}
/** December lights: December 1 to January 6. */
export function holidayLights(at = new Date()) {
  const m = at.getMonth() + 1;
  return m === 12 || (m === 1 && at.getDate() <= 6);
}

/** A small, steady number from text (the same all day, for the same chat). */
export function seeded(text: string) {
  let h = 2166136261;
  for (let i = 0; i < text.length; i++) h = Math.imul(h ^ text.charCodeAt(i), 16777619);
  // Stir it well, so neighbouring texts ("x|1", "x|2") come out far apart.
  h ^= h >>> 16;
  h = Math.imul(h, 0x85ebca6b);
  h ^= h >>> 13;
  h = Math.imul(h, 0xc2b2ae35);
  h ^= h >>> 16;
  return (h >>> 0) / 4294967296;
}

/** Something on the ridge: now and then at dusk or night, for about 40 seconds in a 12-minute stretch. */
export const CAMEO_MS = 40_000;
export function cameoNow(seed: string, at = Date.now()): { start: number; kind: "walker" | "eyes"; x: number } | null {
  const block = Math.floor(at / 720_000);
  const r = seeded(`${seed}|${block}`);
  if (r > 0.22) return null;
  const start = block * 720_000 + Math.floor(seeded(`${seed}|${block}|t`) * 600_000);
  if (at < start || at > start + CAMEO_MS) return null;
  return { start, kind: seeded(`${seed}|${block}|k`) < 0.5 ? "walker" : "eyes", x: 12 + seeded(`${seed}|${block}|x`) * 60 };
}
