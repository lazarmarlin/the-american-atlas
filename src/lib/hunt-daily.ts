/**
 * The daily heads-up: one notification around 5:30 in the evening, for the next three days,
 * scheduled on the phone whenever Cryptid Hunt opens (so it needs nothing from the server).
 * It says the most interesting thing about the night ahead where you last were:
 *   - a sky event (full moon, a meteor shower peak, Friday the 13th);
 *   - the weather forecast for the evening, and a creature around you that likes it
 *     ("Fog tonight near you: the Will-o'-the-wisp likes it");
 *   - film cheap at the store ($6 or less), and new wanted posters on Mondays.
 * Days with nothing worth saying get no notification. It can be switched off (Money tab).
 */
import { SHOWN_CREATURES, statesNow, type Creature } from "@/lib/cryptids";
import { cancelHuntNotes, scheduleHuntNotes } from "@/lib/hunt-notify";
import { skyEvents } from "@/lib/hunt-sky";
import { filmPrice, marketDay, money } from "@/lib/photo-market";
import { kindOfCode, type WeatherKind } from "@/lib/weather-ahead";

const OFF_KEY = "hunt-daily-off";
const DAYS = 3;

export function dailyOn() {
  try {
    return localStorage.getItem(OFF_KEY) !== "1";
  } catch {
    return true;
  }
}

const keyFor = (at: number) => `daily:${new Date(at).toDateString()}`;

/** The next few evenings at 5:30 (local). */
function evenings(now = Date.now()) {
  const out: number[] = [];
  for (let i = 0; i < DAYS + 1 && out.length < DAYS; i++) {
    const d = new Date(now);
    d.setDate(d.getDate() + i);
    d.setHours(17, 30, 0, 0);
    if (d.getTime() > now + 60_000) out.push(d.getTime());
  }
  return out;
}

export async function setDaily(on: boolean, fix?: { lat: number; lon: number } | null, state?: string) {
  try {
    if (on) localStorage.removeItem(OFF_KEY);
    else localStorage.setItem(OFF_KEY, "1");
  } catch {
    /* fine */
  }
  if (!on) await cancelHuntNotes(evenings().map(keyFor));
  else if (fix) await scheduleDaily(fix, state ?? "");
}

/** The evening weather (6pm to midnight) for the next days: the worst kind each evening. */
async function eveningWeather(lat: number, lon: number): Promise<Map<string, WeatherKind>> {
  const out = new Map<string, WeatherKind>();
  try {
    const url = new URL("https://api.open-meteo.com/v1/forecast");
    url.searchParams.set("latitude", lat.toFixed(2));
    url.searchParams.set("longitude", lon.toFixed(2));
    url.searchParams.set("hourly", "weather_code");
    url.searchParams.set("forecast_days", String(DAYS + 1));
    url.searchParams.set("timezone", "auto");
    const res = await fetch(url, { signal: AbortSignal.timeout(8000) });
    const json = (await res.json()) as { hourly?: { time?: string[]; weather_code?: number[] } };
    const rank: Record<WeatherKind, number> = { clear: 0, cloud: 1, rain: 2, fog: 3, snow: 4, ice: 4, storm: 5 };
    (json.hourly?.time ?? []).forEach((t, i) => {
      const hour = Number(t.slice(11, 13));
      if (hour < 18) return;
      const day = new Date(t).toDateString();
      const kind = kindOfCode(Number(json.hourly!.weather_code![i]));
      if ((rank[kind] ?? 0) > (rank[out.get(day) ?? "clear"] ?? 0)) out.set(day, kind);
    });
  } catch {
    /* no forecast: the other things still count */
  }
  return out;
}

const LIKE_WORDS: Partial<Record<WeatherKind, string[]>> = { fog: ["fog"], rain: ["rain"], storm: ["storm", "thunder"], snow: ["snow"], ice: ["snow"] };
const WORDS: Partial<Record<WeatherKind, string>> = { fog: "Fog", rain: "Rain", storm: "Storms", snow: "Snow", ice: "Freezing rain" };

/** A creature around here that likes this weather. */
function lover(kind: WeatherKind, state: string, at: number): Creature | null {
  const words = LIKE_WORDS[kind];
  if (!words) return null;
  const fits = SHOWN_CREATURES.filter(
    (c) => !c.sacred && c.tier !== "legendary" && c.weather?.some((w) => words.some((x) => w.toLowerCase().includes(x))) && (!c.states || (state && (statesNow(c, at) ?? []).includes(state))),
  );
  return fits.sort((a, b) => (a.tier === "regional" ? -1 : 0) - (b.tier === "regional" ? -1 : 0))[0] ?? null;
}

/** What to say for an evening (null: nothing worth a notification). */
export function dailyLine(at: number, weather: WeatherKind | undefined, state: string, haunt?: string | null): string | null {
  const parts: string[] = [];
  const sky = skyEvents(at + 4 * 3_600_000);
  if (sky.length) parts.push(sky[0]!.line);
  // Tonight's road: a night worth going out for, and a haunt near you to build a Long Road leg around.
  if (haunt && (sky.length || weather === "fog")) parts.push(`${haunt} would make a good Haunt on a Long Road leg tonight.`);
  if (weather && WORDS[weather]) {
    const c = lover(weather, state, at);
    parts.push(c ? `${WORDS[weather]} tonight near you: the ${c.name} likes it.` : `${WORDS[weather]} tonight near you: the ones that like it will be out.`);
  }
  const film = filmPrice(marketDay(at));
  if (film <= 6) parts.push(`Film's cheap today (${money(film)} a roll).`);
  if (new Date(at).getDay() === 1) parts.push("New wanted posters are up.");
  return parts.length ? parts.slice(0, 2).join(" ") : null;
}

/** Schedule the next evenings' heads-ups (replacing any already scheduled). */
export async function scheduleDaily(fix: { lat: number; lon: number }, state: string, haunt?: string | null) {
  if (!dailyOn()) return;
  const times = evenings();
  const weather = await eveningWeather(fix.lat, fix.lon);
  await cancelHuntNotes(times.map(keyFor));
  const notes = times
    .map((at) => ({ at, line: dailyLine(at, weather.get(new Date(at).toDateString()), state, haunt) }))
    .filter((n): n is { at: number; line: string } => Boolean(n.line))
    .map((n) => ({ key: keyFor(n.at), at: n.at, title: "Tonight's hunt", body: n.line, open: { open: "hunt" as const } }));
  if (notes.length) await scheduleHuntNotes(notes);
}
