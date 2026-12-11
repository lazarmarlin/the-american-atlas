/**
 * The Today's picks board: the weather where you are today (Open-Meteo), and the kinds of places it's
 * good for, nearest first, places you haven't been: museums and caves in the rain, waterfalls after
 * it, views on a clear day, caves and beaches in the heat, hot springs in the cold, the stars on a
 * clear night. From wherever whoever's looking is.
 */
import { useEffect, useMemo, useState } from "react";
import { CloudRain, Moon, Snowflake, Sun, Thermometer } from "lucide-react";
import type { BoardApi } from "@/components/board-kinds";
import { Card, Pill } from "@/components/board-kinds";
import { usePlaceOpen } from "@/lib/place-open";
import { tagById, tagFits } from "@/lib/place-tags";
import { loadKinds, milesBetween, todayWeather, type PoolPlace, type Today } from "@/lib/board-places";
import { kindOfCode, type WeatherKind } from "@/lib/weather-ahead";
import { KeptCard, LocateButton, PlaceList, toHit, useFix } from "@/components/board-place-list";

type Theme = { id: string; title: string; why: string; kinds: string[]; tag?: string };

const THEMES: Record<string, Theme> = {
  indoors: { id: "indoors", title: "Indoors and dry", why: "Somewhere with a roof.", kinds: ["museum", "aviation", "space", "cave", "zoo", "brewery", "winery", "distillery", "diner", "railroad", "ship"] },
  falls: { id: "falls", title: "The waterfalls are running", why: "After the rain, they're at their best.", kinds: ["waterfall"] },
  views: { id: "views", title: "Clear skies for the views", why: "You'll see for miles.", kinds: ["landmark", "highpoint", "peak", "pass", "geo", "lighthouse", "park"], tag: "views" },
  heat: { id: "heat", title: "Beat the heat", why: "Caves stay cool all year; or get in the water.", kinds: ["cave", "beach", "lake", "seashore"] },
  snow: { id: "snow", title: "Snow day", why: "Make the most of it.", kinds: ["ski", "hotspring", "museum"] },
  warm: { id: "warm", title: "Warm up", why: "A cold one: hot springs and somewhere cozy.", kinds: ["hotspring", "museum", "diner", "distillery", "brewery"] },
  stars: { id: "stars", title: "Clear night for the stars", why: "Observatories, high places and drive-ins.", kinds: ["observatory", "highpoint", "drivein"] },
  outside: { id: "outside", title: "A good day to be outside", why: "Parks, gardens and the roadside.", kinds: ["park", "garden", "zoo", "forest", "refuge", "battlefield", "fort", "roadside", "amusement"] },
  wild: { id: "wild", title: "Wild and windy", why: "Dramatic coasts and big skies; skip the peaks.", kinds: ["lighthouse", "seashore", "museum"] },
};

const SKY: Record<WeatherKind, string> = { clear: "clear", cloud: "cloudy", fog: "foggy", rain: "raining", storm: "stormy", snow: "snowing", ice: "icy" };

/** What today is good for, best first (up to three), and anything to skip. */
export function themesFor(w: Today): { themes: Theme[]; skip: string | null; line: string } {
  const sky = kindOfCode(w.code);
  const wet = sky === "rain" || sky === "storm" || w.rainChance >= 60 || w.rainToday >= 0.25;
  const snowy = sky === "snow" || sky === "ice";
  const clear = sky === "clear" || (sky === "cloud" && w.code <= 2);
  const out: Theme[] = [];
  let skip: string | null = null;
  if (snowy) out.push(THEMES.snow!, THEMES.warm!);
  if (wet) out.push(THEMES.indoors!);
  if (w.rainLately >= 0.4 || (wet && sky !== "storm")) out.push(THEMES.falls!);
  if (!w.isDay && clear) out.push(THEMES.stars!);
  if (w.highF >= 90) out.push(THEMES.heat!);
  else if (w.highF <= 38 && !snowy) out.push(THEMES.warm!);
  if (w.windMph >= 25 && !wet) out.push(THEMES.wild!);
  if (clear && w.isDay && !wet) out.push(THEMES.views!);
  if (!wet && !snowy && w.highF > 50 && w.highF < 90) out.push(THEMES.outside!);
  if (!out.length) out.push(THEMES.indoors!);
  if (sky === "storm") skip = "Storms today: skip the peaks, beaches and open water.";
  else if (wet) skip = "Rain today: trails and viewpoints will be wet and gray.";
  else if (w.highF >= 95) skip = "Very hot: go early, and bring water for anything outdoors.";
  const line = `${w.tempF}° and ${SKY[sky]}${w.isDay ? ` · high ${w.highF}°` : ""}${w.rainLately >= 0.2 ? ` · ${w.rainLately.toFixed(1)} in of rain the last two days` : ""}`;
  const seen = new Set<string>();
  return { themes: out.filter((t) => !seen.has(t.id) && seen.add(t.id)).slice(0, 3), skip, line };
}

const RADII = [30, 60, 120];

export function TodayBoard({ api }: { api: BoardApi }) {
  const { board, canEdit } = api;
  const extra = board.doc.extra ?? {};
  const radius = RADII.includes(Number(extra.radius)) ? Number(extra.radius) : 60;
  const where = useFix();
  const visited = usePlaceOpen()?.visited ?? new Set<string>();
  const [w, setW] = useState<Today | null | undefined>(undefined);
  const [pool, setPool] = useState<PoolPlace[] | null>(null);

  useEffect(() => {
    let live = true;
    if (!where.fix) return;
    setW(undefined);
    void todayWeather(where.fix).then((t) => live && setW(t));
    return () => {
      live = false;
    };
  }, [where.fix?.lat, where.fix?.lon]);

  const picked = useMemo(() => (w ? themesFor(w) : null), [w]);
  useEffect(() => {
    let live = true;
    if (!picked) return;
    setPool(null);
    const kinds = [...new Set(picked.themes.flatMap((t) => t.kinds))];
    void loadKinds(kinds)
      .then((all) => live && setPool(all))
      .catch(() => live && setPool([]));
    return () => {
      live = false;
    };
  }, [picked?.themes.map((t) => t.id).join(",")]);

  const lists = useMemo(() => {
    if (!picked || !pool || !where.fix) return [];
    const fix = where.fix;
    return picked.themes.map((t) => {
      const tag = t.tag ? tagById.get(t.tag) : null;
      const places = pool
        .filter((p) => t.kinds.includes(p.category) && !visited.has(p.id) && Math.abs(p.lat - fix.lat) < radius / 69 + 0.05)
        // The views tag picks the parks worth it for a view; the rest of the kinds count whole.
        .filter((p) => !tag || p.category !== "park" || tagFits(tag, p))
        .filter((p) => milesBetween(fix, p) <= radius)
        .map((p) => toHit(p, fix))
        .sort((a, b) => (a.miles ?? 0) - (b.miles ?? 0));
      return { theme: t, places };
    });
  }, [picked, pool, where.fix, radius, visited]);

  const Icon = !w ? Sun : kindOfCode(w.code) === "snow" || kindOfCode(w.code) === "ice" ? Snowflake : kindOfCode(w.code) === "rain" || kindOfCode(w.code) === "storm" ? CloudRain : !w.isDay ? Moon : w.highF >= 90 || w.highF <= 38 ? Thermometer : Sun;
  return (
    <>
      <Card>
        <LocateButton {...where} words="Use where I am" />
        {where.fix ? (
          w === undefined ? (
            <p className="text-sm text-muted">Checking the weather…</p>
          ) : w === null ? (
            <p className="text-sm text-muted">Couldn't get the weather right now. Try again in a bit.</p>
          ) : (
            <div data-testid="today-weather">
              <p className="flex items-center gap-2 font-serif text-2xl leading-tight">
                <Icon className="size-6 shrink-0 text-[#e2a04a]" aria-hidden="true" />
                {picked?.line.split(" · ")[0]}
              </p>
              <p className="mt-0.5 text-sm text-muted">{picked?.line.split(" · ").slice(1).join(" · ")}</p>
              <p className="mt-2 text-sm">Good today for: {picked?.themes.map((t) => t.title.toLowerCase()).join("; ")}.</p>
              {picked?.skip ? <p className="mt-1 text-xs text-muted">{picked.skip}</p> : null}
            </div>
          )
        ) : null}
        <div className="mt-3 flex flex-wrap gap-1.5" role="group" aria-label="How far">
          {RADII.map((r) => (
            <Pill key={r} on={radius === r} disabled={!canEdit} onClick={() => api.setExtra({ radius: r })}>
              Within {r} mi
            </Pill>
          ))}
        </div>
      </Card>
      {lists.map(({ theme, places }) => (
        <section key={theme.id}>
          <p className="mx-4 mt-4 text-xs font-semibold tracking-wide text-muted uppercase">
            {theme.title} ({places.length})
          </p>
          <p className="mx-4 text-xs text-faint">{theme.why}</p>
          {places.length ? <PlaceList api={api} places={places} fix={where.fix} label={theme.title} page={6} /> : <p className="mx-4 mt-1 text-sm text-muted">Nothing new within {radius} mi. Try farther.</p>}
        </section>
      ))}
      {where.fix && w && pool === null ? <p className="mx-4 mt-4 text-sm text-muted">Looking around…</p> : null}
      <KeptCard api={api} fix={where.fix} empty="Keep the ones you're heading to. They tick off when you get there." />
    </>
  );
}
