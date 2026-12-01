/**
 * The weather over hunt map tiles, on the server (hunt-sky.ts says what it does to spawns).
 * Asked of Open-Meteo once per tile per two-hour window and kept, so the phone (huntWeather)
 * and the server checking a catch work from the same weather.
 */
import { createServerFn } from "@tanstack/react-start";
import { authMiddleware } from "@/lib/auth/middleware";
import { huntTileBox, windowOf } from "@/lib/cryptids";
import { FREEZE_DAYS, FREEZE_F, type SkyNow, type SkyWeather } from "@/lib/hunt-sky";

type Sql = Awaited<ReturnType<typeof import("@/lib/db").getSql>>;
const TILE_RE = /^\d{1,5}\/\d{1,5}$/;

function kindOf(code: number): SkyWeather {
  if (code >= 95) return "storm";
  if (code === 56 || code === 57 || code === 66 || code === 67) return "ice";
  if ((code >= 71 && code <= 77) || code === 85 || code === 86) return "snow";
  if ((code >= 51 && code <= 65) || (code >= 80 && code <= 82)) return "rain";
  if (code === 45 || code === 48) return "fog";
  if (code === 2 || code === 3) return "cloud";
  return "clear";
}

async function ask(tile: string): Promise<SkyNow | null> {
  const [s, w, n, e] = huntTileBox(tile);
  const url = new URL(process.env.OPEN_METEO_URL || "https://api.open-meteo.com/v1/forecast");
  url.searchParams.set("latitude", ((s + n) / 2).toFixed(3));
  url.searchParams.set("longitude", ((w + e) / 2).toFixed(3));
  url.searchParams.set("current", "weather_code,wind_speed_10m,snow_depth");
  url.searchParams.set("wind_speed_unit", "mph");
  // Winter: the last few days' highs, to tell whether the lakes have frozen over.
  url.searchParams.set("daily", "temperature_2m_max");
  url.searchParams.set("temperature_unit", "fahrenheit");
  url.searchParams.set("past_days", String(FREEZE_DAYS));
  url.searchParams.set("forecast_days", "1");
  try {
    const res = await fetch(url, { signal: AbortSignal.timeout(5000) });
    const json = (await res.json()) as { current?: { weather_code?: number; wind_speed_10m?: number; snow_depth?: number }; daily?: { temperature_2m_max?: (number | null)[] } };
    if (typeof json.current?.weather_code !== "number") return null;
    const highs = (json.daily?.temperature_2m_max ?? []).slice(0, FREEZE_DAYS).filter((t): t is number => typeof t === "number");
    return {
      kind: kindOf(json.current.weather_code),
      windy: Number(json.current.wind_speed_10m ?? 0) >= 20,
      // An inch or more on the ground (Open-Meteo gives meters).
      snowCover: Number(json.current.snow_depth ?? 0) >= 0.025,
      frozen: highs.length === FREEZE_DAYS && highs.every((t) => t <= FREEZE_F),
    };
  } catch {
    return null;
  }
}

/** The weather over a tile in a window: kept, or asked now (only for the current window). */
export async function weatherOver(sql: Sql, tile: string, win: number): Promise<SkyNow | null> {
  const kept = await sql<{ kind: string; windy: boolean; snow_cover: boolean; frozen: boolean }>`select kind, windy, snow_cover, frozen from hunt_weather where tile = ${tile} and win = ${win}`;
  if (kept[0]) return { kind: kept[0].kind as SkyWeather, windy: Boolean(kept[0].windy), snowCover: Boolean(kept[0].snow_cover), frozen: Boolean(kept[0].frozen) };
  if (win !== windowOf(Date.now())) return null;
  const now = await ask(tile);
  if (!now) return null;
  await sql`insert into hunt_weather (tile, win, kind, windy, snow_cover, frozen) values (${tile}, ${win}, ${now.kind}, ${now.windy}, ${Boolean(now.snowCover)}, ${Boolean(now.frozen)}) on conflict do nothing`;
  if (Math.random() < 0.01) await sql`delete from hunt_weather where at < now() - interval '3 days'`.catch(() => {});
  return now;
}

/** The weather over these tiles this window (for the phone's spawns). */
export const huntWeather = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator((input: unknown) => {
    const tiles = (input as { tiles?: unknown } | null)?.tiles;
    if (!Array.isArray(tiles)) throw new Error("Tiles?");
    return tiles.map(String).filter((t) => TILE_RE.test(t)).slice(0, 12);
  })
  .handler(async ({ data: tiles }) => {
    const { getSql } = await import("@/lib/db");
    const sql = await getSql();
    const win = windowOf(Date.now());
    const out: Record<string, SkyNow | null> = {};
    for (const t of tiles) out[t] = await weatherOver(sql, t, win);
    return { win, weather: out };
  });
