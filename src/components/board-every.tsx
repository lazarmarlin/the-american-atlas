/**
 * The Every ___ in ___ board: every state park in Pennsylvania, every lighthouse in Michigan, every
 * World's Largest in Ohio… in one road trip. From where you are, it finds the nearest one, puts the
 * rest in a driving order that doesn't double back, gets the drive by road, and splits it into days
 * (so many hours at the wheel, so long at each stop). A map with the stops numbered, and each day with
 * its stops and a Google Maps link. The stops are the board's items, so they tick off as you visit.
 */
import { useEffect, useMemo, useRef, useState } from "react";
import { Check, LocateFixed, Navigation, Route as RouteIcon } from "lucide-react";
import type { BoardApi } from "@/components/board-kinds";
import { Card, Pill } from "@/components/board-kinds";
import { Picker } from "@/components/picker";
import { COLLECTIONS } from "@/components/board-collect";
import { useFix, useKindLabels } from "@/components/board-place-list";
import { PLACE_TAGS, tagById } from "@/lib/place-tags";
import { loadKinds, withTag, type LatLon, type PoolPlace } from "@/lib/board-places";
import { hoursWords, mapsLinks, orderStops, planDays, routeStops, type Leg, type Stop } from "@/lib/every-route";
import type { BoardItem } from "@/lib/boards";
import { WikiCard, type WikiPlace } from "@/components/wiki-card";

/** The most stops one board holds. */
const MAX_STOPS = 400;
const HOURS = [4, 6, 8, 10];
const STOP_MIN = [30, 60, 120];
/** Sets first in the list. "set:statepark" is the parks that aren't national; the rest as Collections. */
const FIRST: { id: string; label: string }[] = [
  { id: "set:statepark", label: "🌲 State parks" },
  { id: "kind:roadside", label: "🗿 Roadside attractions" },
  { id: "kind:waterfall", label: "💧 Waterfalls" },
  { id: "kind:lighthouse", label: "🗼 Lighthouses" },
  { id: "kind:winery", label: "🍷 Wineries" },
  { id: "kind:brewery", label: "🍺 Breweries" },
  { id: "kind:diner", label: "🍳 Diners" },
  { id: "kind:museum", label: "🖼️ Museums" },
];

/** Every place of the set in the state. */
async function placesFor(what: string, where: string): Promise<PoolPlace[]> {
  const [how, id] = what.split(":") as ["set" | "kind" | "tag", string];
  let all: PoolPlace[];
  if (how === "set" && id === "statepark") all = (await loadKinds(["park"])).filter((p) => !/national/i.test(p.name));
  else if (how === "tag") {
    const tag = tagById.get(id) ?? null;
    const { kindsForTag } = await import("@/lib/place-tags");
    all = tag ? withTag(tag, await loadKinds(kindsForTag(tag))) : [];
  } else all = await loadKinds([id]);
  // One of each (a place can be in more than one kind's list).
  const seen = new Set<string>();
  return all.filter((p) => p.state === where && !seen.has(p.id) && (seen.add(p.id), true));
}

type Shape = { abbr: string; name: string; rings: [number, number][][] };
let shapesJob: Promise<Shape[]> | null = null;
function stateShapes(): Promise<Shape[]> {
  shapesJob ??= fetch("/atlas/states.geojson")
    .then((r) => r.json())
    .then((g: { features: { properties: { abbr: string; name: string }; geometry: { type: string; coordinates: unknown } }[] }) =>
      g.features.map((f) => ({
        abbr: f.properties.abbr,
        name: f.properties.name,
        rings: (f.geometry.type === "Polygon" ? (f.geometry.coordinates as [number, number][][]) : (f.geometry.coordinates as [number, number][][][]).flat()) as [number, number][][],
      })),
    )
    .catch(() => []);
  return shapesJob;
}

export function EveryBoard({ api }: { api: BoardApi }) {
  const { board, canEdit } = api;
  const extra = board.doc.extra ?? {};
  const what = String(extra.what ?? "") || "set:statepark";
  const where = String(extra.where ?? "") || "";
  const hours = Number(extra.hours) || 6;
  const stopMin = Number(extra.stopMin) || 60;
  const roads = extra.roads !== false;
  const start: (LatLon & { name: string }) | null =
    extra.startLat != null && Number.isFinite(Number(extra.startLat)) ? { lat: Number(extra.startLat), lon: Number(extra.startLon), name: String(extra.startName ?? "Your start") } : null;
  const where_ = useFix();
  const kindLabel = useKindLabels();
  const [shapes, setShapes] = useState<Shape[]>([]);
  const [count, setCount] = useState<number | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [line, setLine] = useState<LatLon[] | null>(null);
  const stopRef = useRef<AbortController | null>(null);
  const [reading, setReading] = useState<WikiPlace | null>(null);
  // The year John Margolies photographed a stop (some of the roadside ones), so old ones read as old.
  const [shotIn, setShotIn] = useState<Map<string, string>>(new Map());

  useEffect(() => void stateShapes().then(setShapes), []);
  const states = useMemo(() => shapes.map((s) => ({ abbr: s.abbr, name: s.name })).sort((a, b) => a.name.localeCompare(b.name)), [shapes]);
  const stateName = states.find((s) => s.abbr === where)?.name ?? where;
  const whatLabel = (FIRST.find((f) => f.id === what)?.label ?? COLLECTIONS.find((c) => c.id === what)?.label ?? (what.startsWith("tag:") ? tagById.get(what.slice(4))?.label : kindLabel(what.slice(5))) ?? what).replace(/^\S+\s/, "");

  // How many there are, before you make the route.
  useEffect(() => {
    if (!where) return setCount(null);
    let live = true;
    setCount(null);
    void placesFor(what, where).then((p) => live && setCount(p.length));
    return () => {
      live = false;
    };
  }, [what, where]);

  const stops = board.doc.items.filter((i) => i.place && i.place.lat != null);
  const anyMrg = stops.some((s) => /:mrg\d+$/.test(s.place!.id));
  useEffect(() => {
    if (anyMrg) void import("@/lib/margolies").then((m) => m.margoliesYears()).then(setShotIn);
  }, [anyMrg]);
  const legs: Leg[] = stops.map((i) => ({ miles: Number(i.meta?.mi) || 0, minutes: Number(i.meta?.min) || 0 }));
  const days = planDays(legs, hours, stopMin);
  const lineKey = `every-line:${board.id}:${stops.map((s) => s.id).join(",").length}:${String(extra.builtAt ?? "")}`;

  // The road's line, kept on this phone (the board keeps only the stops and each leg's miles).
  useEffect(() => {
    try {
      const kept = localStorage.getItem(lineKey);
      setLine(kept ? (JSON.parse(kept) as [number, number][]).map(([lat, lon]) => ({ lat, lon })) : null);
    } catch {
      setLine(null);
    }
  }, [lineKey]);

  async function make() {
    if (!canEdit || !where) return;
    stopRef.current?.abort();
    const ctrl = new AbortController();
    stopRef.current = ctrl;
    try {
      setBusy("Finding them all…");
      const found = await placesFor(what, where);
      if (!found.length) return setBusy(null);
      const list: Stop[] = found.slice(0, MAX_STOPS).map((p) => ({ id: p.id, name: p.name, state: p.state, category: p.category, lat: p.lat, lon: p.lon }));
      // From where you are, if we know it (or can find out); otherwise from one end of the state.
      const fix = where_.fix ?? (await where_.locate());
      setBusy(`Putting ${list.length} stops in order…`);
      await new Promise((r) => setTimeout(r, 30));
      const order = orderStops(list, fix);
      const ordered = order.map((i) => list[i]!);
      const points: LatLon[] = [...(fix ? [fix] : []), ...ordered];
      setBusy("Working out the drive by road…");
      const routed = await routeStops(points, (done, of) => setBusy(`Working out the drive by road… ${done} of ${of}`), ctrl.signal);
      // The legs: the first is from your start (none without one).
      const legsFor = fix ? routed.legs : [{ miles: 0, minutes: 0 }, ...routed.legs];
      const items: BoardItem[] = ordered.map((s, i) => ({
        id: `bi-${Math.random().toString(36).slice(2, 12).padEnd(8, "0")}`,
        text: s.name,
        note: "",
        done: false,
        place: { id: s.id, name: s.name, state: s.state, lat: s.lat, lon: s.lon, category: s.category },
        meta: { mi: Math.round((legsFor[i]?.miles ?? 0) * 10) / 10, min: Math.round(legsFor[i]?.minutes ?? 0) },
      }));
      const builtAt = new Date().toISOString();
      api.setItems(items);
      api.setExtra({ roads: routed.roads, builtAt, startLat: fix?.lat ?? null, startLon: fix?.lon ?? null, startName: fix ? "Where you were" : null, more: Math.max(0, found.length - MAX_STOPS) });
      try {
        // Thin the line for keeping: every point within ~200 m of the last is dropped.
        const thin: [number, number][] = [];
        for (const p of routed.line) {
          const last = thin[thin.length - 1];
          if (!last || Math.abs(last[0] - p.lat) + Math.abs(last[1] - p.lon) > 0.002) thin.push([+p.lat.toFixed(4), +p.lon.toFixed(4)]);
        }
        localStorage.setItem(`every-line:${board.id}:${items.map((s) => s.id).join(",").length}:${builtAt}`, JSON.stringify(thin));
      } catch {
        // Too big to keep: the map draws straight lines between stops.
      }
    } finally {
      if (stopRef.current === ctrl) setBusy(null);
    }
  }

  const visitedOf = (i: BoardItem) => i.done;
  const total = legs.reduce((s, l) => ({ miles: s.miles + l.miles, minutes: s.minutes + l.minutes }), { miles: 0, minutes: 0 });
  const doneCount = stops.filter(visitedOf).length;
  const dayCount = days.length ? days[days.length - 1]! : 0;
  const shape = shapes.find((s) => s.abbr === where) ?? null;
  const built = stops.length > 0;
  const options = [
    ...FIRST.map((f) => ({ value: f.id, label: f.label })),
    ...COLLECTIONS.filter((c) => !FIRST.some((f) => f.id === c.id)).map((c) => ({ value: c.id, label: `${c.emoji} ${c.label}` })),
    ...PLACE_TAGS.filter((t) => !COLLECTIONS.some((c) => c.id === `tag:${t.id}`)).map((t) => ({ value: `tag:${t.id}`, label: `${t.emoji} ${t.label}`, sub: "Tag" })),
  ];

  return (
    <>
      <Card>
        {/* Every ___ in ___ */}
        <p className="flex flex-wrap items-center gap-x-2 gap-y-2 font-serif text-[22px] leading-tight">
          <span>Every</span>
          <Picker
            label="Every"
            value={what}
            onChange={(v) => canEdit && v !== what && (api.setItems([]), api.setExtra({ what: v, builtAt: null }))}
            options={options}
            className="h-10 min-w-0 rounded-full border border-line bg-bg px-3 font-sans text-[15px]"
          />
          <span>in</span>
          <Picker
            label="In"
            value={where}
            onChange={(v) => canEdit && v !== where && (api.setItems([]), api.setExtra({ where: v, builtAt: null }))}
            options={[{ value: "", label: "Pick a state" }, ...states.map((s) => ({ value: s.abbr, label: s.name, sub: s.abbr }))]}
            className="h-10 min-w-0 rounded-full border border-line bg-bg px-3 font-sans text-[15px]"
          />
        </p>
        {where ? (
          <p className="mt-2 text-sm text-muted" data-testid="every-count">
            {count === null ? "Counting…" : count ? `${count.toLocaleString()} ${whatLabel.toLowerCase()} in ${stateName}${count > MAX_STOPS ? ` (the trip takes the first ${MAX_STOPS})` : ""}.` : `None in ${stateName} in the atlas yet.`}
          </p>
        ) : (
          <p className="mt-2 text-sm text-muted">Pick a state, and it plans a road trip to every one of them, starting from the nearest to you.</p>
        )}

        <div className="mt-3">
          <p className="text-xs text-faint">Driving a day</p>
          <div className="mt-1 flex gap-1.5">
            {HOURS.map((h) => (
              <Pill key={h} on={hours === h} onClick={() => canEdit && api.setExtra({ hours: h })} disabled={!canEdit}>
                {h} h
              </Pill>
            ))}
          </div>
          <p className="mt-2 text-xs text-faint">At each stop</p>
          <div className="mt-1 flex gap-1.5">
            {STOP_MIN.map((m) => (
              <Pill key={m} on={stopMin === m} onClick={() => canEdit && api.setExtra({ stopMin: m })} disabled={!canEdit}>
                {m < 60 ? `${m} min` : `${m / 60} h`}
              </Pill>
            ))}
          </div>
        </div>

        {canEdit && where && count ? (
          <button
            type="button"
            onClick={() => void make()}
            disabled={!!busy}
            className="mt-4 flex h-11 w-full items-center justify-center gap-2 rounded-full bg-ink text-sm font-semibold text-bg disabled:opacity-60"
          >
            <RouteIcon className="size-4" aria-hidden />
            {busy ?? (built ? "Make the route again" : `Plan the route to all ${Math.min(count, MAX_STOPS)}`)}
          </button>
        ) : null}
        {!where_.fix && !built ? (
          <button type="button" onClick={() => void where_.locate()} disabled={where_.locating} className="mt-2 flex h-10 items-center gap-2 rounded-full border border-line px-3 text-sm">
            <LocateFixed className="size-4" aria-hidden />
            {where_.locating ? "Finding you…" : "Start from where I am"}
          </button>
        ) : null}
        {where_.note ? <p className="mt-2 text-xs text-muted">{where_.note}</p> : null}
      </Card>

      {built ? (
        <>
          <Card>
            <dl className="grid grid-cols-4 gap-2 text-center" data-testid="every-summary">
              {[
                [stops.length.toLocaleString(), "stops"],
                [Math.round(total.miles).toLocaleString(), "miles"],
                [(total.minutes / 60).toFixed(1), "hrs driving"],
                [String(dayCount), dayCount === 1 ? "day" : "days"],
              ].map(([n, l]) => (
                <div key={l} className="rounded-xl bg-elevated px-1 py-2">
                  <dd className="font-serif text-[20px] leading-tight">{n}</dd>
                  <dt className="text-[12px] text-muted">{l}</dt>
                </div>
              ))}
            </dl>
            <p className="mt-2 text-xs text-muted">
              {start ? "From where you were when you made it, to the nearest one first." : "From one end of the state (no location)."} {doneCount ? `${doneCount} of ${stops.length} visited.` : ""}
              {!roads ? " The road router couldn't be reached, so miles and times are estimates from straight lines." : ""}
              {Number(extra.more) ? ` ${Number(extra.more)} more didn't fit on one trip.` : ""}
            </p>
            <RouteMap shape={shape} stops={stops} start={start} line={line} />
          </Card>

          {Array.from({ length: dayCount }, (_, d) => {
            const idx = stops.map((_, i) => i).filter((i) => days[i] === d + 1);
            const dayLegs = idx.map((i) => legs[i]!);
            const miles = dayLegs.reduce((s, l) => s + l.miles, 0);
            const mins = dayLegs.reduce((s, l) => s + l.minutes, 0);
            const prev = idx[0]! > 0 ? stops[idx[0]! - 1]!.place! : start;
            const pts = [...(prev ? [{ lat: prev.lat!, lon: prev.lon! }] : []), ...idx.map((i) => ({ lat: stops[i]!.place!.lat!, lon: stops[i]!.place!.lon! }))];
            const links = mapsLinks(pts);
            const allDone = idx.every((i) => stops[i]!.done);
            return (
              <Card key={d} className="!mt-3">
                <details open={d === 0 || undefined}>
                  <summary className="flex cursor-pointer list-none items-center gap-2">
                    <span className={"grid size-8 shrink-0 place-items-center rounded-full text-[13px] font-bold " + (allDone ? "bg-[#8fb47c] text-white" : "bg-ink text-bg")}>{allDone ? <Check className="size-4" /> : d + 1}</span>
                    <span className="min-w-0 flex-1">
                      <span className="block font-semibold">Day {d + 1}</span>
                      <span className="block text-[12.5px] text-muted">
                        {idx.length} stop{idx.length === 1 ? "" : "s"} · {Math.round(miles)} mi · {hoursWords(mins)} driving
                      </span>
                    </span>
                  </summary>
                  <ol className="mt-2">
                    {idx.map((i) => {
                      const s = stops[i]!;
                      return (
                        <li key={s.id} className="flex items-center gap-2.5 border-t border-line py-2">
                          <span className={"grid size-7 shrink-0 place-items-center rounded-full text-[12px] font-bold " + (s.done ? "bg-[#8fb47c] text-white" : "border border-line")}>{s.done ? <Check className="size-3.5" /> : i + 1}</span>
                          <span className="min-w-0 flex-1">
                            <button
                              type="button"
                              onClick={() => setReading({ id: s.place!.id, name: s.place!.name, lat: s.place!.lat ?? null, lon: s.place!.lon ?? null, state: s.place!.state, category: s.place!.category })}
                              className={"block max-w-full truncate text-left text-[14.5px] " + (s.done ? "text-muted line-through" : "")}
                            >
                              {s.text}
                            </button>
                            <span className="block text-[12px] text-faint">
                              {i === 0 && !start ? "Start here" : `${Math.round(legs[i]!.miles)} mi · ${hoursWords(legs[i]!.minutes)} from ${i === 0 ? "you" : "the last"}`}
                              {shotIn.get(s.place!.id) ? ` · photographed ${shotIn.get(s.place!.id)}, may be gone` : ""}
                            </span>
                          </span>
                          {canEdit ? (
                            <button type="button" aria-label={s.done ? `Not visited: ${s.text}` : `Visited: ${s.text}`} onClick={() => api.update(s.id, { done: !s.done, doneOn: s.done ? null : new Date().toISOString().slice(0, 10) })} className="grid size-9 shrink-0 place-items-center rounded-full border border-line">
                              <Check className={"size-4 " + (s.done ? "text-[#8fb47c]" : "text-faint")} />
                            </button>
                          ) : null}
                        </li>
                      );
                    })}
                  </ol>
                  {links.map((href, k) => (
                    <a key={href} href={href} target="_blank" rel="noreferrer" className="mt-2 flex h-10 items-center justify-center gap-2 rounded-full border border-line text-sm font-medium">
                      <Navigation className="size-4" aria-hidden />
                      {links.length > 1 ? `Drive part ${k + 1} in Google Maps` : "Drive this day in Google Maps"}
                    </a>
                  ))}
                </details>
              </Card>
            );
          })}
        </>
      ) : null}
      {reading ? <WikiCard place={reading} onClose={() => setReading(null)} /> : null}
    </>
  );
}

/** The state, the road, and the stops numbered in order (visited ones ticked green). */
function RouteMap({ shape, stops, start, line }: { shape: Shape | null; stops: BoardItem[]; start: (LatLon & { name: string }) | null; line: LatLon[] | null }) {
  const pts = stops.map((s) => ({ lat: s.place!.lat!, lon: s.place!.lon!, done: s.done }));
  const all: [number, number][] = [...(shape?.rings.flat() ?? []), ...pts.map((p) => [p.lon, p.lat] as [number, number]), ...(start ? [[start.lon, start.lat] as [number, number]] : [])];
  if (!all.length) return null;
  const lons = all.map((p) => p[0]);
  const lats = all.map((p) => p[1]);
  const [x0, x1, y0, y1] = [Math.min(...lons), Math.max(...lons), Math.min(...lats), Math.max(...lats)];
  const k = Math.cos((((y0 + y1) / 2) * Math.PI) / 180);
  const W = 1000;
  const scale = W / Math.max(1e-6, (x1 - x0) * k);
  const H = Math.max(200, Math.min(1400, (y1 - y0) * scale));
  const pad = 26;
  const sx = (W - pad * 2) / W;
  const X = (lon: number) => pad + (lon - x0) * k * scale * sx;
  const Y = (lat: number) => pad + (y1 - lat) * scale * sx;
  const road = line && line.length > 1 ? line : [...(start ? [start] : []), ...pts];
  const big = pts.length <= 60;
  return (
    <svg viewBox={`0 0 ${W} ${H * sx + pad * 2}`} className="mt-3 w-full rounded-xl bg-[#eef1ea]" role="img" aria-label={`Map of the route: ${pts.length} stops`} data-testid="every-map">
      {shape?.rings.map((ring, i) => (
        <path key={i} d={ring.map(([lon, lat], j) => `${j ? "L" : "M"}${X(lon).toFixed(1)} ${Y(lat).toFixed(1)}`).join(" ") + "Z"} fill="#fbfaf5" stroke="#9aa594" strokeWidth="3" strokeLinejoin="round" />
      ))}
      <polyline points={road.map((p) => `${X(p.lon).toFixed(1)},${Y(p.lat).toFixed(1)}`).join(" ")} fill="none" stroke="#c4432f" strokeWidth={big ? 5 : 3.5} strokeLinejoin="round" strokeLinecap="round" opacity=".8" />
      {start ? <rect x={X(start.lon) - 9} y={Y(start.lat) - 9} width="18" height="18" transform={`rotate(45 ${X(start.lon)} ${Y(start.lat)})`} fill="#2a2620" /> : null}
      {pts.map((p, i) => (
        <g key={i}>
          <circle cx={X(p.lon)} cy={Y(p.lat)} r={big ? 15 : 8} fill={p.done ? "#8fb47c" : i === 0 ? "#2f8a4c" : "#2a2620"} stroke="#fff" strokeWidth={big ? 3 : 2} />
          {big ? (
            <text x={X(p.lon)} y={Y(p.lat) + 5} textAnchor="middle" fontSize="15" fontWeight="700" fill="#fff">
              {i + 1}
            </text>
          ) : null}
        </g>
      ))}
    </svg>
  );
}
