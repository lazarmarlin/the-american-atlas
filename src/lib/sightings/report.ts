// The weekly field report: one Sky for the whole week, picked by the season, and cryptids of that
// weather get +1 Power in every game started that week (not the guided game or the Road Trip). Your
// first win under it each week earns a pack.
import type { Sky } from "@/lib/sightings/cards";

export type Report = { week: string; sky: Sky; title: string; line: string };

/** The Monday of a date's week, as YYYY-MM-DD (the report's id). */
export function weekOf(d = new Date()): string {
  const x = new Date(Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()));
  x.setUTCDate(x.getUTCDate() - ((x.getUTCDay() + 6) % 7));
  return x.toISOString().slice(0, 10);
}

const BY_SEASON: Record<"winter" | "spring" | "summer" | "fall", Sky[]> = {
  winter: ["snow", "wind", "fog", "moon", "snow", "clear"],
  spring: ["rain", "fog", "storm", "clear", "rain", "wind"],
  summer: ["storm", "clear", "moon", "fog", "storm", "rain"],
  fall: ["fog", "wind", "moon", "rain", "fog", "clear"],
};
const TITLES: Record<Sky, [string, string]> = {
  clear: ["Clear skies all week", "Long views and nowhere to hide."],
  fog: ["Fog all week", "Valleys full of it every morning."],
  rain: ["Rain all week", "Creeks up, tracks everywhere."],
  storm: ["Storms all week", "Lightning on the ridges every afternoon."],
  snow: ["Snow all week", "Fresh tracks every morning."],
  wind: ["Wind all week", "Things in the treetops."],
  moon: ["Full Moon week", "Bright nights. Everyone's out."],
};

export function reportFor(d = new Date()): Report {
  const m = d.getMonth() + 1;
  const season = m === 12 || m <= 2 ? "winter" : m <= 5 ? "spring" : m <= 8 ? "summer" : "fall";
  const week = weekOf(d);
  const n = Math.floor(new Date(week).getTime() / (7 * 864e5));
  const list = BY_SEASON[season];
  const sky = list[((n % list.length) + list.length) % list.length]!;
  const [title, flavor] = TITLES[sky];
  return { week, sky, title, line: `${flavor} Every game starts under this Sky, and its cryptids get +1 Power. Your first win this week earns a pack.` };
}
