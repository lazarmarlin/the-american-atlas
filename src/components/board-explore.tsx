/**
 * The Explorer board: ghost towns, ruins, lost landmarks, old rail lines and abandoned buildings
 * within a drive of you, places you're allowed to go first; for each, what's known (whether you can
 * go and why, its story) and where to dig into its history (old photos, old newspapers, old maps);
 * and the board's plan: the places kept, how far along each one is (want to go, researched,
 * permission asked, went) and notes everyone on the board can add to.
 */
import { useEffect, useMemo, useState } from "react";
import { ArrowUpRight, BookOpen, Camera, Check, ChevronDown, Map as MapIcon, MapPin, Newspaper, Plus, ShieldCheck, Trash2, View } from "lucide-react";
import type { BoardItem, BoardPlace } from "@/lib/boards";
import type { BoardApi } from "@/components/board-kinds";
import { Card, Pill } from "@/components/board-kinds";
import { compass, milesBetween, milesWords } from "@/components/board-finder";
import { LocateButton, useFix } from "@/components/board-place-list";
import { usePlaceOpen } from "@/lib/place-open";
import { ACCESS, EXPLORER_KINDS, explorerFacts, storyLines, type Access, type ExplorerFacts } from "@/lib/explorer";
import { categoryName } from "@/lib/place-kinds";
import { STATE_NAMES } from "@/lib/state-names";
import { WikiCard } from "@/components/wiki-card";

type Found = { id: string; name: string; category: string; state: string; lat: number; lon: number; pts: number; acc: Access; miles: number | null };

const RADII = [25, 50, 100, 250, 500];
const KIND_WORDS: Record<string, string> = { ghost: "Ghost towns", ruins: "Ruins", lost: "Lost landmarks", railtrail: "Rail lines", derelict: "Abandoned buildings" };
/** Who can go: places you can walk into (and see from the road), those plus the unknowns, or everything. */
const ACCESS_SETS: { id: string; label: string; has: Access[] }[] = [
  { id: "open", label: "Allowed to go", has: ["public", "tours", "road", "gone"] },
  { id: "check", label: "Plus check first", has: ["public", "tours", "road", "gone", "check"] },
  { id: "all", label: "Everything", has: ["public", "tours", "road", "gone", "check", "private"] },
];
export const STEPS: { id: string; label: string }[] = [
  { id: "want", label: "Want to go" },
  { id: "research", label: "Researched" },
  { id: "ask", label: "Asked permission" },
  { id: "went", label: "Went" },
];
const PAGE = 30;

/** Where to dig into a place's history: its article, old photos and newspapers, old maps, the street today. */
export function researchLinks(p: { name: string; state: string; lat: number; lon: number }, facts: ExplorerFacts | null) {
  const where = `${p.name} ${STATE_NAMES[p.state] ?? p.state}`;
  const q = encodeURIComponent(where);
  return [
    {
      id: "wiki",
      icon: BookOpen,
      label: facts?.wp ? "Wikipedia" : "Search Wikipedia",
      href: facts?.wp ? `https://en.wikipedia.org/wiki/${encodeURIComponent(facts.wp.replace(/ /g, "_"))}` : `https://en.wikipedia.org/w/index.php?search=${q}`,
    },
    { id: "photos", icon: Camera, label: "Old photos (Library of Congress)", href: `https://www.loc.gov/photos/?q=${q}` },
    { id: "papers", icon: Newspaper, label: "Old newspapers (Chronicling America)", href: `https://www.loc.gov/collections/chronicling-america/?q=${encodeURIComponent(p.name)}&fa=location_state:${encodeURIComponent((STATE_NAMES[p.state] ?? p.state).toLowerCase())}` },
    { id: "maps", icon: MapIcon, label: "Old maps (USGS topoView)", href: `https://ngmdb.usgs.gov/topoview/viewer/#15/${p.lat.toFixed(5)}/${p.lon.toFixed(5)}` },
    { id: "street", icon: View, label: "Street View now", href: `https://www.google.com/maps/@?api=1&map_action=pano&viewpoint=${p.lat.toFixed(6)},${p.lon.toFixed(6)}` },
  ];
}

export function ExploreBoard({ api }: { api: BoardApi }) {
  const { board, canEdit } = api;
  const extra = board.doc.extra ?? {};
  const radius = RADII.includes(Number(extra.radius)) ? Number(extra.radius) : 100;
  const kinds = String(extra.kinds ?? "")
    .split(",")
    .filter((k) => (EXPLORER_KINDS as readonly string[]).includes(k));
  const far = extra.order === "far";
  const accessSet = ACCESS_SETS.find((a) => a.id === extra.access) ?? ACCESS_SETS[1]!;
  const where = useFix();
  const { fix } = where;
  const place = usePlaceOpen();

  const [pool, setPool] = useState<Omit<Found, "miles">[] | null>(null);
  const [shown, setShown] = useState(PAGE);
  const [open, setOpen] = useState<string | null>(null);
  useEffect(() => {
    let live = true;
    void (async () => {
      const [{ usPlaces }, { accessIndex }] = await Promise.all([import("@/lib/atlas-model"), import("@/lib/explorer")]);
      const access = await accessIndex().catch(() => ({}) as Record<string, Access>);
      // One kind's list missing (not shipped yet) doesn't stop the rest.
      const lists = await Promise.all(EXPLORER_KINDS.map(async (k) => ({ k, rows: await usPlaces(k).catch(() => []) })));
      const out: Omit<Found, "miles">[] = [];
      for (const { k, rows } of lists)
        for (const p of rows) if (p.lat != null && p.lon != null) out.push({ id: p.id, name: p.name, category: k, state: p.state, lat: p.lat, lon: p.lon, pts: p.pts || 0, acc: access[p.id] ?? "check" });
      if (live) setPool(out);
    })().catch(() => live && setPool([]));
    return () => {
      live = false;
    };
  }, []);

  const found = useMemo<Found[]>(() => {
    if (!pool || !fix) return [];
    return pool
      .filter((p) => (!kinds.length || kinds.includes(p.category)) && accessSet.has.includes(p.acc))
      .map((p) => ({ ...p, miles: milesBetween(fix.lat, fix.lon, p.lat, p.lon) }))
      .filter((p) => p.miles <= radius)
      // Places you can go first, then the nearest (or the farthest, still inside the radius).
      .sort((a, b) => Number(a.acc === "check" || a.acc === "private") - Number(b.acc === "check" || b.acc === "private") || (far ? b.miles! - a.miles! : a.miles! - b.miles!));
  }, [pool, fix, radius, kinds.join(","), accessSet.id, far]);
  useEffect(() => setShown(PAGE), [radius, kinds.join(","), accessSet.id, far]);

  const kept = board.doc.items.filter((i) => i.place);
  const keptIds = useMemo(() => new Set(kept.map((i) => i.place!.id)), [kept]);
  function keep(f: Found) {
    if (keptIds.has(f.id)) return;
    const p: BoardPlace = { id: f.id, name: f.name, state: f.state, lat: f.lat, lon: f.lon, category: f.category };
    api.add(f.name, { place: p, note: "", meta: { pts: f.pts, step: "want" } });
  }
  const toggleKind = (k: string) => {
    const next = kinds.includes(k) ? kinds.filter((x) => x !== k) : [...kinds, k];
    api.setExtra({ kinds: next.join(",") });
  };
  const openOnMap = (p: { id: string; name: string; category: string; state: string; lat: number; lon: number; pts: number }) =>
    place?.open({ id: p.id, name: p.name, category: p.category, state: p.state, lat: p.lat, lon: p.lon, points: p.pts });

  return (
    <>
      <Card>
        <p className="text-sm text-muted">Places you're allowed to go come first. A lot of what's abandoned is someone's property: look for signs, ask first, and never go in alone.</p>
        <p className="mt-3 text-xs font-semibold tracking-wide text-muted uppercase">How far</p>
        <div className="mt-1.5 flex flex-wrap gap-1.5" role="group" aria-label="How far">
          {RADII.map((r) => (
            <Pill key={r} on={radius === r} disabled={!canEdit} onClick={() => api.setExtra({ radius: r })}>
              {r} mi
            </Pill>
          ))}
        </div>
        <div className="mt-2 flex flex-wrap gap-1.5" role="group" aria-label="Order">
          <Pill on={!far} disabled={!canEdit} onClick={() => api.setExtra({ order: "near" })}>
            Nearest first
          </Pill>
          <Pill on={far} disabled={!canEdit} onClick={() => api.setExtra({ order: "far" })}>
            Farthest first
          </Pill>
        </div>
        <p className="mt-3 text-xs font-semibold tracking-wide text-muted uppercase">What</p>
        <div className="mt-1.5 flex flex-wrap gap-1.5" role="group" aria-label="What">
          <Pill on={!kinds.length} disabled={!canEdit} onClick={() => api.setExtra({ kinds: "" })}>
            All of it
          </Pill>
          {EXPLORER_KINDS.map((k) => (
            <Pill key={k} on={kinds.includes(k)} disabled={!canEdit} onClick={() => toggleKind(k)}>
              {KIND_WORDS[k] ?? k}
            </Pill>
          ))}
        </div>
        <p className="mt-3 text-xs font-semibold tracking-wide text-muted uppercase">Who can go</p>
        <div className="mt-1.5 flex flex-wrap gap-1.5" role="group" aria-label="Who can go">
          {ACCESS_SETS.map((a) => (
            <Pill key={a.id} on={accessSet.id === a.id} disabled={!canEdit} onClick={() => api.setExtra({ access: a.id })}>
              {a.label}
            </Pill>
          ))}
        </div>
        <LocateButton {...where} words="Find places near me" />
        <p className="mt-3 text-sm text-muted" aria-live="polite">
          {!fix
            ? "Where are you? Find places near you to start."
            : !pool
              ? "Looking…"
              : found.length
                ? `${found.length.toLocaleString()} within ${radius} miles · ${found.filter((f) => f.acc !== "check" && f.acc !== "private").length.toLocaleString()} you can go to`
                : `Nothing within ${radius} miles. Try farther, or more kinds.`}
        </p>
      </Card>

      {found.length ? (
        <ul className="mx-4 mt-3 grid gap-2" aria-label="Places to explore">
          {found.slice(0, shown).map((f) => (
            <li key={f.id} className="rounded-2xl border border-line bg-surface">
              <button type="button" onClick={() => setOpen((cur) => (cur === f.id ? null : f.id))} aria-expanded={open === f.id} className="flex w-full items-start gap-3 px-3 py-2.5 text-left">
                <span className="min-w-0 flex-1">
                  <span className="block font-medium leading-snug">
                    {f.name}
                    {place?.visited.has(f.id) ? <Check className="ml-1 inline size-4 text-[#8fb47c]" aria-label="Been there" /> : null}
                  </span>
                  <span className="mt-0.5 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-muted">
                    <span className="inline-flex items-center rounded-full px-2 py-0.5 text-[11px] font-semibold text-white" style={{ background: ACCESS[f.acc].color }}>
                      {ACCESS[f.acc].label}
                    </span>
                    <span>
                      {categoryName(f.category, f.name)} · {f.state}
                    </span>
                  </span>
                </span>
                {f.miles != null && fix ? (
                  <span className="shrink-0 text-right text-sm tabular-nums">
                    {milesWords(f.miles)}
                    <span className="block text-[11px] text-faint">{f.miles >= 0.2 ? compass(fix.lat, fix.lon, f.lat, f.lon) : ""}</span>
                  </span>
                ) : null}
              </button>
              {open === f.id ? (
                <ExploreDetails
                  place={f}
                  kept={keptIds.has(f.id)}
                  onKeep={canEdit ? () => keep(f) : null}
                  onMap={place ? () => openOnMap(f) : null}
                />
              ) : null}
            </li>
          ))}
        </ul>
      ) : null}
      {found.length > shown ? (
        <button type="button" onClick={() => setShown((n) => n + PAGE)} className="mx-4 mt-2 flex h-11 w-[calc(100%-2rem)] items-center justify-center gap-1.5 rounded-full border border-line text-sm">
          <ChevronDown className="size-4" />
          Show {Math.min(PAGE, found.length - shown)} more
        </button>
      ) : null}

      <Card>
        <p className="text-xs font-semibold tracking-wide text-muted uppercase">The plan ({kept.length})</p>
        {kept.length ? (
          <ul className="mt-2 grid gap-2" aria-label="The plan">
            {kept.map((item) => (
              <PlanRow key={item.id} item={item} api={api} onMap={place ? () => openOnMap({ ...item.place!, lat: item.place!.lat ?? 0, lon: item.place!.lon ?? 0, pts: Number(item.meta?.pts) || 0 }) : null} />
            ))}
          </ul>
        ) : (
          <p className="mt-1 text-sm text-muted">Tap a place above, then Keep, to plan it here: research it, ask permission, and tick it off when you go.</p>
        )}
        <p className="mt-3 flex items-start gap-1.5 text-xs text-muted">
          <ShieldCheck className="mt-0.5 size-3.5 shrink-0" aria-hidden />
          Going in? Check in with a friend from the place's card first (On the map), and save the map around it in case there's no signal.
        </p>
      </Card>
    </>
  );
}

/** One place, opened: what's known, where to read more, and Keep / On the map / Directions. */
function ExploreDetails({ place, kept, onKeep, onMap }: { place: Found; kept: boolean; onKeep: (() => void) | null; onMap: (() => void) | null }) {
  const [facts, setFacts] = useState<ExplorerFacts | null | undefined>(undefined);
  const [read, setRead] = useState(false);
  useEffect(() => {
    let live = true;
    void explorerFacts(place.id).then((f) => live && setFacts(f), () => live && setFacts(null));
    return () => {
      live = false;
    };
  }, [place.id]);
  const lines = facts ? storyLines(facts, place.category) : [];
  const maps = `https://www.google.com/maps/dir/?api=1&destination=${place.lat.toFixed(6)},${place.lon.toFixed(6)}`;
  return (
    <div className="border-t border-line px-3 py-3" data-testid="explore-details">
      {facts === undefined ? <p className="text-sm text-faint">Looking it up…</p> : null}
      <p className="text-sm leading-snug">{facts?.w ?? ACCESS[place.acc].line}</p>
      {lines.length || facts?.d ? (
        <div className="mt-2 text-sm leading-snug text-muted">
          {lines.map((l) => (
            <p key={l}>{l}</p>
          ))}
          {facts?.d && !lines.length ? <p className="first-letter:uppercase">{facts.d}.</p> : null}
        </div>
      ) : null}
      <button type="button" onClick={() => setRead(true)} className="mt-2 text-xs font-semibold text-muted underline">
        Read about it
      </button>
      {read ? <WikiCard place={{ id: place.id, name: place.name, lat: place.lat, lon: place.lon, state: place.state, category: place.category, pts: place.pts }} onClose={() => setRead(false)} /> : null}
      <p className="mt-3 text-xs font-semibold tracking-wide text-muted uppercase">Dig into its history</p>
      <ul className="mt-1.5 grid gap-1" aria-label="Research">
        {researchLinks(place, facts ?? null).map((l) => (
          <li key={l.id}>
            <a href={l.href} target="_blank" rel="noreferrer" className="flex h-9 items-center gap-2 rounded-lg px-1 text-sm active:bg-elevated">
              <l.icon className="size-4 shrink-0 text-muted" aria-hidden />
              <span className="min-w-0 flex-1 truncate">{l.label}</span>
              <ArrowUpRight className="size-3.5 shrink-0 text-faint" aria-hidden />
            </a>
          </li>
        ))}
      </ul>
      <div className="mt-3 flex flex-wrap gap-2">
        {onKeep ? (
          <button type="button" disabled={kept} onClick={onKeep} className="flex h-10 items-center gap-1.5 rounded-full bg-ink px-3 text-sm font-semibold text-bg disabled:bg-elevated disabled:text-muted">
            {kept ? <Check className="size-4" /> : <Plus className="size-4" />}
            {kept ? "Kept" : "Keep"}
          </button>
        ) : null}
        {onMap ? (
          <button type="button" onClick={onMap} className="flex h-10 items-center gap-1.5 rounded-full border border-line px-3 text-sm">
            <MapPin className="size-4" />
            On the map
          </button>
        ) : null}
        <a href={maps} target="_blank" rel="noreferrer" className="flex h-10 items-center gap-1.5 rounded-full border border-line px-3 text-sm">
          <ArrowUpRight className="size-4" />
          Directions
        </a>
      </div>
    </div>
  );
}

/** A kept place: how far along the plan it is, and notes anyone on the board can add to. */
function PlanRow({ item, api, onMap }: { item: BoardItem; api: BoardApi; onMap: (() => void) | null }) {
  const p = item.place!;
  const step = item.done ? "went" : String(item.meta?.step ?? "want");
  const [note, setNote] = useState(item.note ?? "");
  useEffect(() => setNote(item.note ?? ""), [item.note]);
  const facts = useFactsOf(p.id);
  return (
    <li className="rounded-xl bg-elevated px-3 py-2.5" data-testid="plan-row">
      <div className="flex items-start gap-2">
        <button type="button" onClick={() => onMap?.()} disabled={!onMap} className="min-w-0 flex-1 text-left">
          <span className={"block text-sm font-medium " + (step === "went" ? "text-muted" : "")}>{p.name}</span>
          <span className="block text-xs text-muted">
            {categoryName(p.category ?? "", p.name)} · {p.state}
            {facts ? ` · ${ACCESS[facts.a].label}` : ""}
          </span>
        </button>
        {api.canEdit ? (
          <button type="button" onClick={() => api.remove(item.id)} aria-label={`Take ${p.name} off the plan`} className="grid size-9 place-items-center rounded-full text-faint">
            <Trash2 className="size-4" />
          </button>
        ) : null}
      </div>
      <div className="mt-2 flex flex-wrap gap-1" role="group" aria-label={`How far along: ${p.name}`}>
        {STEPS.map((s) => (
          <button
            key={s.id}
            type="button"
            aria-pressed={step === s.id}
            disabled={!api.canEdit}
            onClick={() => api.update(item.id, { meta: { ...(item.meta ?? {}), step: s.id }, done: s.id === "went" })}
            className={"h-8 rounded-full px-2.5 text-xs " + (step === s.id ? "bg-ink text-bg" : "border border-line text-muted")}
          >
            {s.label}
          </button>
        ))}
      </div>
      <textarea
        value={note}
        onChange={(e) => setNote(e.target.value.slice(0, 600))}
        onBlur={() => note !== (item.note ?? "") && api.update(item.id, { note })}
        readOnly={!api.canEdit}
        rows={note ? 3 : 1}
        placeholder="Notes: who owns it, what you found, who to ask"
        aria-label={`Notes on ${p.name}`}
        className="mt-2 w-full resize-none rounded-lg border border-line bg-surface px-2 py-1.5 text-sm outline-none placeholder:text-faint"
      />
    </li>
  );
}

function useFactsOf(id: string) {
  const [facts, setFacts] = useState<ExplorerFacts | null>(null);
  useEffect(() => {
    let live = true;
    void explorerFacts(id).then((f) => live && setFacts(f), () => undefined);
    return () => {
      live = false;
    };
  }, [id]);
  return facts;
}
