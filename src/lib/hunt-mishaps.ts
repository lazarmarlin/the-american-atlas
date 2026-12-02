/**
 * Bad luck. Gear breaks and gets lost, now and then, and much more in bad
 * weather (the real weather where you are, from Open-Meteo): "You lost your
 * tripod in the snow." Trail cams out in the field go through the weather
 * where they are, hour by hour: lightning, drifts, floods, and the odd bear.
 * You buy things again at the outfitters (Bag > Money).
 *
 * Decided on the phone (it only ever costs you) and told to the server, which
 * takes the item out of your bag. A rain cover keeps rain, snow and ice off your
 * gear; trail cam housings do the same for cams. Nothing stops lightning.
 */
import type { HuntKind } from "@/lib/cryptids";
import { kindOfCode, type WeatherKind } from "@/lib/weather-ahead";
import { GEAR_NAMES, type GearKind } from "@/lib/hunt-supplies";
import { KIT, type KitKind } from "@/lib/photo-market";
import { loadWallet, useWallet } from "@/lib/hunt-wallet";
import { seededRandom } from "@/lib/cryptids";
import { brandOfOne, kitQ, petAlong } from "@/lib/hunt-kit";
import { brandById, survivesChance, worksChance, type BrandId } from "@/lib/brands";
import { ravenX } from "@/lib/station";

export type Mishap = { at: number; text: string };

const LOG_KEY = "hunt-mishaps";
const LAST_KEY = "hunt-mishap-last";
/** At most one piece of bad luck an hour (in the field). */
const GAP_MS = 60 * 60_000;
/** The chance something goes wrong when you raise the camera, in fair weather. */
export const BASE_CHANCE = 0.025;
export const WEATHER_X: Record<WeatherKind, number> = { clear: 1, cloud: 1, fog: 1.5, rain: 2.5, snow: 3, ice: 3, storm: 4 };
const WET: WeatherKind[] = ["rain", "snow", "ice"];

export function mishapLog(): Mishap[] {
  try {
    return (JSON.parse(localStorage.getItem(LOG_KEY) ?? "[]") as Mishap[]).slice(0, 30);
  } catch {
    return [];
  }
}

function logMishap(text: string) {
  try {
    localStorage.setItem(LOG_KEY, JSON.stringify([{ at: Date.now(), text }, ...mishapLog()].slice(0, 30)));
  } catch {
    /* not kept */
  }
}

// --- The weather where you are (and at a trail cam).

const nowCache = new Map<string, { at: number; kind: WeatherKind }>();

/** The weather at a spot right now (asked at most every 15 minutes per ~10 miles); clear when unknown. */
export async function weatherNow(lat: number, lon: number): Promise<WeatherKind> {
  const key = `${Math.round(lat * 7)}:${Math.round(lon * 7)}`;
  const kept = nowCache.get(key);
  if (kept && Date.now() - kept.at < 15 * 60_000) return kept.kind;
  try {
    const url = new URL("https://api.open-meteo.com/v1/forecast");
    url.searchParams.set("latitude", lat.toFixed(3));
    url.searchParams.set("longitude", lon.toFixed(3));
    url.searchParams.set("current", "weather_code");
    const res = await fetch(url, { signal: AbortSignal.timeout(6000) });
    const json = (await res.json()) as { current?: { weather_code?: number } };
    const code = json.current?.weather_code;
    const kind = typeof code === "number" ? kindOfCode(code) : "clear";
    nowCache.set(key, { at: Date.now(), kind });
    return kind;
  } catch {
    return "clear";
  }
}

/** The weather hour by hour at a spot, the last three days: [hour start, kind, rain/snow mm]. */
export async function weatherHours(lat: number, lon: number): Promise<[number, WeatherKind, number][]> {
  try {
    const url = new URL("https://api.open-meteo.com/v1/forecast");
    url.searchParams.set("latitude", lat.toFixed(3));
    url.searchParams.set("longitude", lon.toFixed(3));
    url.searchParams.set("hourly", "weather_code,precipitation");
    url.searchParams.set("past_days", "3");
    url.searchParams.set("forecast_days", "1");
    url.searchParams.set("timezone", "GMT");
    const res = await fetch(url, { signal: AbortSignal.timeout(8000) });
    const json = (await res.json()) as { hourly?: { time?: string[]; weather_code?: number[]; precipitation?: (number | null)[] } };
    const h = json.hourly;
    if (!h?.time?.length || !h.weather_code) return [];
    return h.time.map((t, i) => [Date.parse(`${t}:00Z`), kindOfCode(Number(h.weather_code![i])), Number(h.precipitation?.[i] ?? 0)] as [number, WeatherKind, number]);
  } catch {
    return [];
  }
}

// --- In the field

type Item = { item: string; name: string };

const pick = <T,>(list: T[], r: () => number) => list[Math.floor(r() * list.length)]!;

const BY_WEATHER: Partial<Record<WeatherKind, ((n: string) => string)[]>> = {
  snow: [(n) => `You lost your ${n} in the snow.`, (n) => `Your ${n} is somewhere under a snowdrift now.`],
  rain: [(n) => `Your ${n} got soaked and quit working.`, (n) => `Rain got into your ${n}. It's done.`],
  ice: [(n) => `You slipped on the ice and landed on your ${n}.`, (n) => `Your ${n} froze solid and cracked.`],
  storm: [(n) => `Lightning cracked close by and you dropped your ${n}. It didn't make it.`, (n) => `The wind took your ${n}. It's two counties over by now.`],
  fog: [(n) => `You set your ${n} down in the fog and never found it again.`],
};

const BY_SPOT: Partial<Record<HuntKind, ((n: string) => string)[]>> = {
  water: [(n) => `Your ${n} slid off a rock into the water.`],
  woods: [(n) => `A branch snagged your ${n} and snapped it.`],
  high: [(n) => `Your ${n} rolled off the overlook.`],
  park: [(n) => `A dog ran off with your ${n}.`],
  graves: [(n) => `You set your ${n} on a headstone. When you turned back, it was gone.`],
  ruins: [(n) => `Your ${n} fell through a gap in the floor.`],
  bridge: [(n) => `Your ${n} went over the railing.`],
  library: [(n) => `Your ${n} got shelved somewhere. Nobody can find it.`],
};

const ANYWHERE: ((n: string) => string)[] = [(n) => `You sat on your ${n}.`, (n) => `Your ${n} fell out of your bag somewhere back there.`];

/** What you're carrying that could break: kit you take out (not the cam housings) and bag gear. */
function carried(): Item[] {
  const w = useWallet.getState().wallet;
  if (!w) return [];
  const kit: Item[] = w.kit.filter((k) => k !== "cam-housing" && k !== "rain-cover").map((k) => ({ item: `kit:${k}`, name: KIT[k].name.toLowerCase() }));
  const gear: Item[] = Object.entries(w.gear)
    .filter(([, n]) => n > 0)
    .map(([g]) => ({ item: `gear:${g}`, name: GEAR_NAMES[g as GearKind]?.toLowerCase() ?? g }));
  return [...kit, ...gear];
}

/** Gone, or (insured, and it was the weather) replaced: returns true if Sasquatch Mutual replaced it. */
async function lose(item: string, why: string, weather = false, brand: string | null = null): Promise<boolean> {
  try {
    const { breakItem } = await import("@/lib/bounty");
    const w = await breakItem({ data: { item, why, weather, brand } });
    useWallet.getState().set(w);
    logMishap(w.replaced ? `${why} Sasquatch Mutual replaced it.` : why);
    return Boolean(w.replaced);
  } catch {
    /* offline: it's still gone from the log's point of view; the server catches up next time */
    logMishap(why);
    return false;
  }
}

/**
 * Raising the camera: maybe something goes wrong. Returns what happened, to show (or null).
 * `random` is for tests.
 */
export async function fieldMishap(input: { lat: number; lon: number; spotKind: HuntKind | null }, random: () => number = Math.random): Promise<string | null> {
  try {
    if (Date.now() - Number(localStorage.getItem(LAST_KEY) ?? 0) < GAP_MS) return null;
  } catch {
    /* no storage: no limit */
  }
  // What you're carrying right now (a rain cover just bought counts).
  await loadWallet();
  const items = carried();
  if (!items.length) return null;
  const weather = await weatherNow(input.lat, input.lon);
  // A raven along (fed) knows the weather: fewer accidents.
  const raven = petAlong("raven");
  if (random() >= BASE_CHANCE * WEATHER_X[weather] * (raven ? ravenX(raven) : 1)) return null;
  try {
    localStorage.setItem(LAST_KEY, String(Date.now()));
  } catch {
    /* fine */
  }
  const kit = useWallet.getState().wallet?.kit ?? [];
  // A storm can take the rain cover itself.
  if (weather === "storm" && kit.includes("rain-cover") && random() < 0.4) {
    const text = "The storm ripped your rain cover away.";
    return (await lose("kit:rain-cover", text, true)) ? `${text} Sasquatch Mutual replaced it.` : text;
  }
  const victim = pick(items, random);
  // Its brand: a tough one sometimes takes the hit and survives (brands.ts).
  const kind = victim.item.split(":")[1]!;
  const total = victim.item.startsWith("gear:") ? (useWallet.getState().wallet?.gear[kind] ?? 1) : 1;
  const brandId = victim.item.startsWith("kit:") ? (Object.keys(useWallet.getState().wallet?.brands?.[kind] ?? {})[0] as BrandId | undefined) ?? null : brandOfOne(kind, total, random());
  const brand = brandId ? brandById.get(brandId) : null;
  // A rain cover keeps the wet off, if it's a good one (a cheap brand sometimes lets it in).
  if (WET.includes(weather) && kit.includes("rain-cover") && random() < worksChance(kitQ("rain-cover"))) {
    const text = `Your rain cover kept your ${victim.name} dry. Good call.`;
    logMishap(text);
    return text;
  }
  const byWeather = weather in BY_WEATHER && random() < 0.75;
  const lines = byWeather ? BY_WEATHER[weather]! : [...(input.spotKind ? (BY_SPOT[input.spotKind] ?? []) : []), ...ANYWHERE];
  const named = brand ? `${brand.name} ${victim.name}` : victim.name;
  if (brand && random() < survivesChance(brand.wear)) {
    const text = `Your ${named} took a tumble and survived. Built tough.`;
    logMishap(text);
    return text;
  }
  // A knockoff gives itself away when it goes (brands.ts KNOCKOFF).
  const fake = brand?.fakeOf ? ` Look closer: it says ${brand.name}. It was a knockoff the whole time.` : "";
  const text = pick(lines, random)(named) + fake;
  // The weather's doing: covered, if you're insured. Kit that isn't goes to the repair bench.
  if (await lose(victim.item, text, byWeather, brandId)) return `${text} Sasquatch Mutual replaced it.`;
  return victim.item.startsWith("kit:") ? `${text} It's on the repair bench (Money › Shops › Brand desk).` : text;
}

// --- Trail cams in the weather

/** Per hour at a cam: the chance the weather wrecks it. */
export const CAM_ODDS = { lightning: 1 / 25, snow: 1 / 60, ice: 1 / 60, flood: 1 / 80, critter: 1 / 600 };
const CRITTERS = [
  "A bear knocked it off the tree.",
  "Raccoons chewed through the strap and made off with it.",
  "A deer kicked it into the brush.",
  "Somebody took it home.",
  "Squirrels packed it full of acorns. It's done.",
];

/** What happened to a trail cam in an hour (null: nothing). Seeded, so it's the same every time it's worked out. */
export function camHour(camId: string, hour: number, kind: WeatherKind, mm: number, housing: boolean): string | null {
  const r = seededRandom(`${camId}|${hour}`);
  const roll = r();
  if (kind === "storm" && roll < CAM_ODDS.lightning) return "Struck by lightning.";
  if (!housing) {
    if (kind === "snow" && roll < CAM_ODDS.snow) return "Buried in a snowdrift.";
    if (kind === "ice" && roll < CAM_ODDS.ice) return "Iced over and cracked.";
    if (kind === "rain" && mm >= 4 && roll < CAM_ODDS.flood) return "Flooded out in the downpour.";
  }
  if (r() < CAM_ODDS.critter) return pick(CRITTERS, r);
  return null;
}

/** Go through the weather at each trail cam that's out, since it was last checked. Returns what broke, to show. */
export async function checkCamsWeather(): Promise<string[]> {
  const { loadCams, breakCam, markCamChecked, camLive } = await import("@/lib/trail-cams");
  const state = await loadCams();
  const housingQ = kitQ("cam-housing");
  const out: string[] = [];
  for (const cam of state.cams) {
    if (!camLive(cam) || cam.broken) continue;
    const from = cam.checked ?? cam.at;
    if (Date.now() - from < 60 * 60_000) continue;
    const hours = await weatherHours(cam.lat, cam.lon);
    if (!hours.length) continue;
    let broke: { at: number; why: string } | null = null;
    let last = from;
    for (const [hour, kind, mm] of hours) {
      if (hour + 3_600_000 <= from || hour > Date.now()) continue;
      last = Math.max(last, Math.min(Date.now(), hour + 3_600_000));
      // Housings do their job, mostly: a cheap brand sometimes lets the weather in.
      const housing = housingQ > 0 && seededRandom(`${cam.id}|${hour}|housing`)() < worksChance(housingQ);
      const why = camHour(cam.id, hour, kind, mm, housing);
      if (why) {
        broke = { at: Math.max(cam.at, hour + Math.floor(seededRandom(`${cam.id}|${hour}|t`)() * 3_600_000)), why };
        break;
      }
    }
    if (broke) {
      await breakCam(cam.id, broke.at, broke.why);
      const text = `Trail cam ${cam.n}${cam.near ? ` by ${cam.near}` : ""}: ${broke.why.charAt(0).toLowerCase()}${broke.why.slice(1)}`;
      logMishap(text);
      out.push(text);
    } else await markCamChecked(cam.id, last);
  }
  return out;
}

export type { KitKind };
