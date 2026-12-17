/**
 * The real sky somewhere, for a chat's living background: how high the sun is, the moon's phase,
 * meteor-shower nights, the season, and the weather (Open-Meteo, no key; checked at most every
 * half hour per spot).
 */
const rad = Math.PI / 180;

/** The sun's height above the horizon, in degrees. */
export function sunHeight(lat: number, lon: number, at = new Date()): number {
  const day = (at.getTime() - Date.UTC(at.getUTCFullYear(), 0, 0)) / 86400_000;
  const decl = -23.44 * Math.cos(rad * (360 / 365) * (day + 10));
  const hours = at.getUTCHours() + at.getUTCMinutes() / 60 + lon / 15;
  const hourAngle = (hours - 12) * 15;
  const sin = Math.sin(lat * rad) * Math.sin(decl * rad) + Math.cos(lat * rad) * Math.cos(decl * rad) * Math.cos(hourAngle * rad);
  return Math.asin(Math.max(-1, Math.min(1, sin))) / rad;
}

/** 0 new, 0.5 full, back to 1. */
export function moonPhase(at = new Date()): number {
  const days = (at.getTime() - Date.UTC(2000, 0, 6, 18, 14)) / 86400_000;
  const p = (days / 29.530588853) % 1;
  return p < 0 ? p + 1 : p;
}

/** A named meteor shower peaking tonight, or null. */
export function meteorShower(at = new Date()): string | null {
  const m = at.getMonth() + 1;
  const d = at.getDate();
  const peaks: [number, number, number, string][] = [
    [1, 2, 4, "Quadrantids"],
    [4, 21, 23, "Lyrids"],
    [5, 5, 7, "Eta Aquariids"],
    [8, 11, 13, "Perseids"],
    [10, 20, 22, "Orionids"],
    [11, 16, 18, "Leonids"],
    [12, 13, 15, "Geminids"],
  ];
  return peaks.find(([pm, a, b]) => pm === m && d >= a && d <= b)?.[3] ?? null;
}

export type SkyTime = "night" | "dawn" | "dusk" | "golden" | "day";
export function skyTime(lat: number, lon: number, at = new Date()): SkyTime {
  const h = sunHeight(lat, lon, at);
  if (h < -7) return "night";
  if (h < 1) return at.getHours() < 12 ? "dawn" : "dusk";
  if (h < 9) return "golden";
  return "day";
}

export type SkyWeather = "clear" | "cloudy" | "fog" | "rain" | "snow" | "storm";
export type SkyNow = { weather: SkyWeather; wind: number };

function kindOf(code: number): SkyWeather {
  if (code >= 95) return "storm";
  if ((code >= 71 && code <= 77) || code === 85 || code === 86) return "snow";
  if ((code >= 51 && code <= 67) || (code >= 80 && code <= 82)) return "rain";
  if (code === 45 || code === 48) return "fog";
  if (code >= 2) return "cloudy";
  return "clear";
}

const KEEP = "atlas-sky";
const MAX_AGE = 30 * 60_000;
const asking = new Map<string, Promise<SkyNow | null>>();

/** The weather at a spot (rounded to about 10 miles), from the phone's store when fresh. */
export function weatherAt(lat: number, lon: number): Promise<SkyNow | null> {
  const key = `${lat.toFixed(1)},${lon.toFixed(1)}`;
  try {
    const kept = (JSON.parse(localStorage.getItem(KEEP) || "{}") as Record<string, SkyNow & { t: number }>)[key];
    if (kept && Date.now() - kept.t < MAX_AGE) return Promise.resolve({ weather: kept.weather, wind: kept.wind });
  } catch {
    /* ask again */
  }
  const going = asking.get(key);
  if (going) return going;
  const ask = fetch(`https://api.open-meteo.com/v1/forecast?latitude=${lat.toFixed(2)}&longitude=${lon.toFixed(2)}&current=weather_code,wind_speed_10m&wind_speed_unit=mph`)
    .then((r) => (r.ok ? (r.json() as Promise<{ current?: { weather_code?: number; wind_speed_10m?: number } }>) : null))
    .then((data) => {
      if (!data?.current) return null;
      const now: SkyNow = { weather: kindOf(Number(data.current.weather_code ?? 0)), wind: Number(data.current.wind_speed_10m ?? 0) };
      try {
        const all = JSON.parse(localStorage.getItem(KEEP) || "{}") as Record<string, SkyNow & { t: number }>;
        all[key] = { ...now, t: Date.now() };
        for (const k of Object.keys(all)) if (Date.now() - all[k]!.t > 6 * 3600_000) delete all[k];
        localStorage.setItem(KEEP, JSON.stringify(all));
      } catch {
        /* fine */
      }
      return now;
    })
    .catch(() => null)
    .finally(() => asking.delete(key));
  asking.set(key, ask);
  return ask;
}

/** Somewhere to start when the phone hasn't said where it is: the middle of its time zone. */
export function guessSpot(): { lat: number; lon: number } {
  return { lat: 39, lon: -new Date().getTimezoneOffset() / 4 };
}
