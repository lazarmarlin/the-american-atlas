/**
 * The Along my route board: a drive from one town (or where you are) to another, and the places near
 * the road, in the order you'll pass them, with about how long each side trip adds. Narrow it by tag
 * and by how far off the road you'll go; keep the ones you want, then drive it in Google Maps with
 * them as stops, or put them on one of your trips. The road comes from OSRM's public router; without
 * it, a straight line (and it says so).
 */
import { useEffect, useMemo, useState } from "react";
import { ArrowDownUp, ArrowUpRight, LocateFixed, MapPin, Navigation } from "lucide-react";
import type { BoardApi } from "@/components/board-kinds";
import { Card, Pill } from "@/components/board-kinds";
import { Picker } from "@/components/picker";
import { usePlaceOpen } from "@/lib/place-open";
import { PLACE_TAGS, tagById } from "@/lib/place-tags";
import { detourMinutes, drivingRoute, findTowns, kindsFor, loadKinds, loadTowns, minutesWords, placesAlong, withTag, type Along, type Drive, type Town } from "@/lib/board-places";
import { KeptCard, PlaceList, toHit, useFix } from "@/components/board-place-list";

type End = { name: string; lat: number; lon: number };
type Sort = "along" | "detour" | "pts";
const CORRIDORS = [5, 10, 25];

/** A start or end, kept with the board as three plain values ("fromName", "fromLat", "fromLon"). */
const endOf = (extra: Record<string, unknown>, which: "from" | "to"): End | null => {
  const name = extra[`${which}Name`];
  const lat = Number(extra[`${which}Lat`]);
  const lon = Number(extra[`${which}Lon`]);
  return typeof name === "string" && name && Number.isFinite(lat) && Number.isFinite(lon) && extra[`${which}Lat`] != null ? { name, lat, lon } : null;
};
const endExtra = (which: "from" | "to", e: End | null) => ({ [`${which}Name`]: e?.name ?? null, [`${which}Lat`]: e?.lat ?? null, [`${which}Lon`]: e?.lon ?? null });

export function AlongBoard({ api }: { api: BoardApi }) {
  const { board, canEdit } = api;
  const extra = board.doc.extra ?? {};
  const from = endOf(extra, "from");
  const to = endOf(extra, "to");
  const corridor = CORRIDORS.includes(Number(extra.corridor)) ? Number(extra.corridor) : 10;
  const tagId = String(extra.tag ?? "");
  const tag = tagById.get(tagId) ?? null;
  const sort = (["along", "detour", "pts"].includes(String(extra.sort)) ? String(extra.sort) : "along") as Sort;
  const where = useFix();
  const placeCtx = usePlaceOpen();
  const [drive, setDrive] = useState<Drive | null>(null);
  const [near, setNear] = useState<Along[] | null>(null);
  const [busy, setBusy] = useState(false);

  // The road.
  useEffect(() => {
    let live = true;
    setDrive(null);
    if (!from || !to) return;
    setBusy(true);
    drivingRoute(from, to)
      .then((d) => live && setDrive(d))
      .finally(() => live && setBusy(false));
    return () => {
      live = false;
    };
  }, [from?.lat, from?.lon, to?.lat, to?.lon]);

  // The places near it.
  useEffect(() => {
    let live = true;
    setNear(null);
    if (!drive) return;
    void (async () => {
      const pool = withTag(tag, await loadKinds(kindsFor(tag)));
      if (live) setNear(placesAlong(drive.line, pool, corridor));
    })().catch(() => live && setNear([]));
    return () => {
      live = false;
    };
  }, [drive, corridor, tagId]);

  const hits = useMemo(() => {
    const list = (near ?? []).map((p) => ({ ...toHit(p, where.fix), off: p.off, at: p.at }));
    const by = sort === "detour" ? (a: (typeof list)[0], b: (typeof list)[0]) => a.off - b.off : sort === "pts" ? (a: (typeof list)[0], b: (typeof list)[0]) => b.pts - a.pts || a.at - b.at : (a: (typeof list)[0], b: (typeof list)[0]) => a.at - b.at;
    return list.sort(by);
  }, [near, sort, where.fix]);
  const byId = useMemo(() => new Map(hits.map((h) => [h.id, h])), [hits]);

  // The kept places, in the order you'd pass them, as stops in Google Maps (it takes up to nine).
  const kept = board.doc.items.filter((i) => i.place && i.place.lat != null && i.place.lon != null);
  const [keptAt, setKeptAt] = useState<Map<string, number>>(new Map());
  useEffect(() => {
    if (!drive) return;
    const pts = kept.map((i) => ({ id: i.place!.id, name: i.place!.name, category: i.place!.category, state: i.place!.state, lat: i.place!.lat!, lon: i.place!.lon!, pts: 0 }));
    setKeptAt(new Map(placesAlong(drive.line, pts, 200).map((p) => [p.id, p.at])));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [drive, kept.map((i) => i.id).join(",")]);
  const stops = kept
    .filter((i) => !i.done)
    .sort((a, b) => (keptAt.get(a.place!.id) ?? 0) - (keptAt.get(b.place!.id) ?? 0))
    .slice(0, 9);
  const gmaps =
    from && to
      ? `https://www.google.com/maps/dir/?api=1&origin=${from.lat.toFixed(5)},${from.lon.toFixed(5)}&destination=${to.lat.toFixed(5)},${to.lon.toFixed(5)}&travelmode=driving${stops.length ? `&waypoints=${encodeURIComponent(stops.map((s) => `${s.place!.lat!.toFixed(5)},${s.place!.lon!.toFixed(5)}`).join("|"))}` : ""}`
      : null;

  async function fromHere() {
    const f = where.fix ?? (await where.locate());
    if (f) api.setExtra(endExtra("from", { name: "Where I am", lat: f.lat, lon: f.lon }));
  }

  return (
    <>
      <Card>
        <TownField label="From" value={from} canEdit={canEdit} onPick={(t) => api.setExtra(endExtra("from", t))} />
        <div className="my-1.5 flex items-center gap-2">
          {canEdit ? (
            <button type="button" onClick={() => void fromHere()} disabled={where.locating} className="flex h-9 items-center gap-1.5 rounded-full border border-line px-3 text-xs">
              <LocateFixed className="size-3.5" />
              {where.locating ? "Finding you…" : "Start where I am"}
            </button>
          ) : null}
          {canEdit && (from || to) ? (
            <button type="button" onClick={() => api.setExtra({ ...endExtra("from", to), ...endExtra("to", from) })} aria-label="Swap start and end" className="ml-auto grid size-9 place-items-center rounded-full border border-line">
              <ArrowDownUp className="size-4" />
            </button>
          ) : null}
        </div>
        <TownField label="To" value={to} canEdit={canEdit} onPick={(t) => api.setExtra(endExtra("to", t))} />
        {where.note ? <p className="mt-2 text-xs text-muted">{where.note}</p> : null}

        <div className="mt-3 flex flex-wrap items-center gap-1.5" role="group" aria-label="How far off the road">
          {CORRIDORS.map((c) => (
            <Pill key={c} on={corridor === c} disabled={!canEdit} onClick={() => api.setExtra({ corridor: c })}>
              {c === 5 ? "Right off the road" : `Within ${c} mi`}
            </Pill>
          ))}
        </div>
        <div className="mt-2 flex flex-wrap items-center gap-1.5" role="group" aria-label="Order">
          {(["along", "detour", "pts"] as Sort[]).map((s) => (
            <Pill key={s} on={sort === s} disabled={!canEdit} onClick={() => api.setExtra({ sort: s })}>
              {s === "along" ? "In order" : s === "detour" ? "Shortest detour" : "Most points"}
            </Pill>
          ))}
        </div>
        <div className="mt-2 flex gap-1.5 overflow-x-auto pb-1" role="group" aria-label="Tags">
          {PLACE_TAGS.map((t) => (
            <Pill key={t.id} on={tagId === t.id} disabled={!canEdit} onClick={() => api.setExtra({ tag: tagId === t.id ? "" : t.id })}>
              <span aria-hidden="true">{t.emoji}</span> {t.label}
            </Pill>
          ))}
        </div>

        <p className="mt-3 text-sm text-muted" aria-live="polite" data-testid="drive-line">
          {!from || !to
            ? "Pick where you're starting and where you're going."
            : busy || !drive
              ? "Finding the road…"
              : `${Math.round(drive.miles).toLocaleString()} mi · about ${minutesWords(drive.minutes)} · ${near === null ? "looking along it…" : `${hits.length.toLocaleString()} ${hits.length === 1 ? "place" : "places"}${tag ? ` tagged ${tag.label}` : ""} within ${corridor} mi of the road`}`}
        </p>
        {drive && !drive.roads ? <p className="mt-1 text-xs text-muted">Couldn't reach the road map, so this follows a straight line between the two. Distances are a guess.</p> : null}
      </Card>

      <PlaceList
        api={api}
        places={hits}
        fix={where.fix}
        label="Along the way"
        right={(h) => {
          const a = byId.get(h.id);
          return a ? (
            <>
              {a.off < 0.5 ? "On the way" : `+${minutesWords(detourMinutes(a.off))}`}
              <span className="block text-[11px] text-faint">{Math.round(a.at).toLocaleString()} mi in</span>
            </>
          ) : null;
        }}
      />

      <KeptCard api={api} fix={where.fix} empty="Tap a place, then Keep. Kept places become stops when you drive it.">
        {kept.length && gmaps ? (
          <div className="mt-3 flex flex-wrap gap-2">
            <a href={gmaps} target="_blank" rel="noreferrer" className="flex h-10 items-center gap-1.5 rounded-full bg-ink px-3 text-sm font-semibold text-bg">
              <Navigation className="size-4" />
              Drive it in Google Maps{stops.length ? ` (${stops.length} stop${stops.length === 1 ? "" : "s"})` : ""}
              <ArrowUpRight className="size-4" />
            </a>
            {placeCtx ? <AddToTrip ids={kept.map((i) => i.place!.id)} /> : null}
          </div>
        ) : null}
        {kept.filter((i) => !i.done).length > 9 ? <p className="mt-2 text-xs text-muted">Google Maps takes nine stops at a time: the first nine along the way are in.</p> : null}
      </KeptCard>
    </>
  );
}

/** A town to start or end at: type, pick from the towns that match. */
function TownField({ label, value, canEdit, onPick }: { label: string; value: End | null; canEdit: boolean; onPick: (t: End) => void }) {
  const [typed, setTyped] = useState("");
  const [editing, setEditing] = useState(false);
  const [all, setAll] = useState<Town[]>([]);
  useEffect(() => {
    if (editing && !all.length) void loadTowns().then(setAll);
  }, [editing, all.length]);
  const matches = editing ? findTowns(all, typed) : [];
  return (
    <div className="relative">
      <label className="flex h-11 items-center gap-2 rounded-full border border-line bg-bg px-3 focus-within:border-muted/60">
        <MapPin className="size-4 shrink-0 text-faint" />
        <span className="w-10 shrink-0 text-xs text-muted">{label}</span>
        <input
          value={editing ? typed : (value?.name ?? "")}
          onFocus={() => {
            if (!canEdit) return;
            setEditing(true);
            setTyped("");
          }}
          onBlur={() => window.setTimeout(() => setEditing(false), 200)}
          onChange={(e) => setTyped(e.target.value)}
          readOnly={!canEdit}
          placeholder="A town or city"
          aria-label={label}
          className="min-w-0 flex-1 bg-transparent text-base outline-none placeholder:text-faint"
        />
      </label>
      {matches.length ? (
        <ul className="absolute inset-x-0 top-12 z-20 overflow-hidden rounded-2xl border border-line bg-surface shadow-xl" aria-label={`${label} towns`}>
          {matches.map((t) => (
            <li key={`${t.name}-${t.state}-${t.lat}`}>
              <button
                type="button"
                onMouseDown={(e) => e.preventDefault()}
                onClick={() => {
                  onPick({ name: `${t.name}, ${t.state}`, lat: t.lat, lon: t.lon });
                  setEditing(false);
                }}
                className="flex w-full items-center justify-between px-4 py-2.5 text-left text-sm"
              >
                <span>
                  {t.name}, {t.state}
                </span>
                {t.pop ? <span className="text-xs text-faint">{t.pop.toLocaleString()}</span> : null}
              </button>
            </li>
          ))}
        </ul>
      ) : null}
    </div>
  );
}

/** Put the kept places on one of your trips. */
function AddToTrip({ ids }: { ids: string[] }) {
  const [trips, setTrips] = useState<{ id: string; name: string; stops: { poiId: string }[] }[]>([]);
  const [done, setDone] = useState<string | null>(null);
  useEffect(() => {
    void import("@/lib/trips").then(({ listTrips }) => listTrips().then(setTrips).catch(() => undefined));
  }, []);
  if (!trips.length) return null;
  async function add(tripId: string) {
    const { setTripStop } = await import("@/lib/trips");
    const have = new Set(trips.find((t) => t.id === tripId)?.stops.map((s) => s.poiId) ?? []);
    for (const poiId of ids) if (!have.has(poiId)) await setTripStop({ data: { tripId, poiId, on: true } });
    setDone(trips.find((t) => t.id === tripId)?.name ?? "the trip");
  }
  return (
    <>
      <Picker
        label="Add to a trip"
        value=""
        onChange={(v) => v && void add(v)}
        options={[{ value: "", label: "Add to a trip…" }, ...trips.map((t) => ({ value: t.id, label: t.name || "Untitled trip" }))]}
        className="h-10 min-w-0 rounded-full border border-line bg-bg px-3 text-sm"
      />
      {done ? <p className="w-full text-xs text-muted">Added to {done}.</p> : null}
    </>
  );
}
