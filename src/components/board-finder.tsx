/**
 * The Place finder board: search a state, or the whole country, for a kind of place (roadside
 * attractions, waterfalls, museums…) or by name; see how far each is from you and which way, what
 * it is (a Wikipedia summary where there is one), and keep the ones you like on the board's list.
 * The search is kept with the board, so whoever it's shared with sees the same one.
 */
import { useEffect, useMemo, useState, type ReactNode } from "react";
import { ArrowUpRight, Check, ChevronDown, LocateFixed, MapPin, Plus, Search, Trash2, Trophy } from "lucide-react";
import type { BoardItem, BoardPlace } from "@/lib/boards";
import type { BoardApi } from "@/components/board-kinds";
import { Card, Pill } from "@/components/board-kinds";
import { Picker } from "@/components/picker";
import { usePlaceOpen } from "@/lib/place-open";
import { PLACE_TAGS, kindsForTag, tagById, tagFits, tagsFor, type PlaceTag } from "@/lib/place-tags";
import { SOURCE_LABEL, type WriteUp } from "@/lib/write-up";
import { AiNote, WikiCard } from "@/components/wiki-card";

type Sort = "near" | "far" | "name" | "pts";
export type Hit = { id: string; name: string; category: string; state: string; lat: number; lon: number; pts: number; miles: number | null; tags: PlaceTag[] };

const PAGE = 40;
const US = "US";

const norm = (s: string) => s.normalize("NFKD").replace(/[̀-ͯ]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();

export function milesBetween(lat1: number, lon1: number, lat2: number, lon2: number) {
  const r = 3958.8;
  const dLat = ((lat2 - lat1) * Math.PI) / 180;
  const dLon = ((lon2 - lon1) * Math.PI) / 180;
  const a = Math.sin(dLat / 2) ** 2 + Math.cos((lat1 * Math.PI) / 180) * Math.cos((lat2 * Math.PI) / 180) * Math.sin(dLon / 2) ** 2;
  return 2 * r * Math.asin(Math.min(1, Math.sqrt(a)));
}

/** Which way it is from you: N, NE, E… */
export function compass(fromLat: number, fromLon: number, toLat: number, toLon: number) {
  const y = Math.sin(((toLon - fromLon) * Math.PI) / 180) * Math.cos((toLat * Math.PI) / 180);
  const x = Math.cos((fromLat * Math.PI) / 180) * Math.sin((toLat * Math.PI) / 180) - Math.sin((fromLat * Math.PI) / 180) * Math.cos((toLat * Math.PI) / 180) * Math.cos(((toLon - fromLon) * Math.PI) / 180);
  const deg = ((Math.atan2(y, x) * 180) / Math.PI + 360) % 360;
  return ["N", "NE", "E", "SE", "S", "SW", "W", "NW"][Math.round(deg / 45) % 8]!;
}

export function milesWords(miles: number) {
  if (miles < 0.2) return "Right here";
  if (miles < 10) return `${miles.toFixed(1)} mi`;
  return `${Math.round(miles).toLocaleString()} mi`;
}

export function FinderBoard({ api }: { api: BoardApi }) {
  const { board, canEdit } = api;
  const extra = board.doc.extra ?? {};
  const scope = String(extra.scope ?? "") || null;
  const kind = String(extra.kind ?? "");
  const query = String(extra.q ?? "");
  // The tag to search by ("big", from before tags, is World's Largest).
  const tagId = String(extra.tag ?? "") || (extra.big === true ? "largest" : "");
  const tag = tagById.get(tagId) ?? null;
  const sort = (["near", "far", "name", "pts"].includes(String(extra.sort)) ? String(extra.sort) : "near") as Sort;
  const place = usePlaceOpen();

  const [states, setStates] = useState<{ abbr: string; name: string; s: number; n: number; w: number; e: number }[]>([]);
  const [kinds, setKinds] = useState<{ id: string; label: string }[]>([]);
  const [fix, setFix] = useState<{ lat: number; lon: number } | null>(null);
  const [locating, setLocating] = useState(false);
  const [rows, setRows] = useState<Omit<Hit, "miles" | "tags">[] | null>(null);
  const [loading, setLoading] = useState(false);
  const [shown, setShown] = useState(PAGE);
  const [open, setOpen] = useState<string | null>(null);
  const [typed, setTyped] = useState(query);
  const [note, setNote] = useState<string | null>(null);

  // States and kinds, and where you are (the last fix, if it's recent).
  useEffect(() => {
    void (async () => {
      const [{ loadMeta }, { lastKnownFix }] = await Promise.all([import("@/lib/atlas-model"), import("@/lib/nearby")]);
      const meta = await loadMeta();
      setStates(meta.states.map((s) => ({ abbr: s.abbr, name: s.name, s: s.s, n: s.n, w: s.w, e: s.e })).sort((a, b) => a.name.localeCompare(b.name)));
      setKinds(meta.categories.filter((c) => c.id !== "county" && c.id !== "road" && c.id !== "food").map((c) => ({ id: c.id, label: c.label })).sort((a, b) => a.label.localeCompare(b.label)));
      const last = lastKnownFix();
      if (last) setFix({ lat: last.lat, lon: last.lon });
      // A new board: start in the state you're in, on roadside attractions.
      if (!scope && canEdit) {
        // Which state you're really in (by its counties: the boxes around states overlap).
        const { stateAtPoint } = await import("@/lib/next-county");
        const here = last ? await stateAtPoint(last.lat, last.lon, meta.states).catch(() => null) : null;
        api.setExtra({ scope: here ?? US, kind: kind || "roadside", sort: "near" });
      }
    })().catch(() => undefined);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const where = scope ?? US;
  // The whole country needs a kind (one list per kind), or a tag (the kinds it fits); a state can be
  // searched for everything.
  const wantKind = where === US && !kind && !tag ? "roadside" : kind;

  useEffect(() => {
    let live = true;
    setLoading(true);
    setShown(PAGE);
    void (async () => {
      const model = await import("@/lib/atlas-model");
      let out: Omit<Hit, "miles" | "tags">[] = [];
      if (where === US) {
        const kinds = wantKind ? [wantKind] : tag ? kindsForTag(tag) : ["roadside"];
        const lists = await Promise.all(kinds.map(async (k) => ({ k, rows: await model.usPlaces(k) })));
        for (const { k, rows: list } of lists) for (const p of list) if (p.lat != null && p.lon != null) out.push({ id: p.id, name: p.name, category: k, state: p.state, lat: p.lat, lon: p.lon, pts: p.pts || 0 });
      } else if (wantKind) {
        out = (await model.loadPlaces(wantKind, where)).filter((p) => p.lat != null && p.lon != null).map((p) => ({ id: p.id, name: p.name, category: wantKind, state: where, lat: p.lat!, lon: p.lon!, pts: p.pts || 0 }));
      } else {
        const byKind = await model.statePlacesByKind(where);
        for (const [cat, list] of Object.entries(byKind)) for (const p of list) if (p.lat != null && p.lon != null) out.push({ id: p.id, name: p.name, category: cat, state: where, lat: p.lat, lon: p.lon, pts: p.pts || 0 });
      }
      if (live) setRows(out);
    })()
      .catch(() => live && setRows([]))
      .finally(() => live && setLoading(false));
    return () => {
      live = false;
    };
  }, [where, wantKind, where === US && !wantKind ? tagId : ""]);

  // Typing settles for a moment before it's kept (and searched).
  useEffect(() => setTyped(query), [query]);
  useEffect(() => {
    if (typed === query || !canEdit) return;
    const t = window.setTimeout(() => api.setExtra({ q: typed.slice(0, 60) }), 350);
    return () => window.clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [typed]);

  const hits = useMemo<Hit[]>(() => {
    if (!rows) return [];
    const q = norm(typed);
    const list = rows
      .filter((r) => !q || norm(r.name).includes(q))
      .filter((r) => !tag || tagFits(tag, r))
      .map((r) => ({ ...r, miles: fix ? milesBetween(fix.lat, fix.lon, r.lat, r.lon) : null, tags: tagsFor(r) }));
    const by = sort === "near" && fix ? (a: Hit, b: Hit) => (a.miles ?? 0) - (b.miles ?? 0) : sort === "far" && fix ? (a: Hit, b: Hit) => (b.miles ?? 0) - (a.miles ?? 0) : sort === "pts" ? (a: Hit, b: Hit) => b.pts - a.pts || a.name.localeCompare(b.name) : (a: Hit, b: Hit) => a.name.localeCompare(b.name);
    return list.sort(by);
  }, [rows, typed, fix, tag, sort]);

  const kept = board.doc.items.filter((i) => i.place);
  const keptIds = useMemo(() => new Set(kept.map((i) => i.place!.id)), [kept]);
  const kindLabel = (id: string) => kinds.find((k) => k.id === id)?.label ?? id;

  async function locate() {
    setLocating(true);
    setNote(null);
    try {
      const { readDeviceLocation } = await import("@/lib/nearby");
      const f = await readDeviceLocation();
      setFix({ lat: f.lat, lon: f.lon });
      if (canEdit && sort !== "near" && sort !== "far") api.setExtra({ sort: "near" });
    } catch (e) {
      setNote(e instanceof Error ? e.message : "Couldn't read your location.");
    } finally {
      setLocating(false);
    }
  }

  function keep(h: Hit) {
    if (keptIds.has(h.id)) return;
    const p: BoardPlace = { id: h.id, name: h.name, state: h.state, lat: h.lat, lon: h.lon, category: h.category };
    api.add(h.name, { place: p, note: "", meta: { pts: h.pts } });
  }

  const nearest = fix && hits.length && (sort === "near" || sort === "far") ? hits[0] : null;
  return (
    <>
      <Card>
        {/* Where and what. */}
        <div className="grid grid-cols-2 gap-2">
          <Picker
            label="Where"
            value={where}
            onChange={(v) => canEdit && api.setExtra({ scope: v, ...(v === US && !kind && !tag ? { kind: "roadside" } : {}) })}
            options={[{ value: US, label: "Whole country", sub: "All 50 states and DC" }, ...states.map((s) => ({ value: s.abbr, label: s.name, sub: s.abbr }))]}
            className="h-11 min-w-0 rounded-full border border-line bg-bg px-3 text-sm"
          />
          <Picker
            label="Kind of place"
            value={wantKind}
            onChange={(v) => canEdit && api.setExtra({ kind: v })}
            options={[...(where === US && !tag ? [] : [{ value: "", label: where === US ? `Everything tagged ${tag?.label ?? ""}` : "Everything" }]), ...kinds.map((k) => ({ value: k.id, label: k.label }))]}
            className="h-11 min-w-0 rounded-full border border-line bg-bg px-3 text-sm"
          />
        </div>
        <div className="mt-2 flex h-11 items-center gap-2 rounded-full border border-line bg-bg px-3 focus-within:border-muted/60">
          <Search className="size-4 shrink-0 text-faint" />
          <input
            value={typed}
            onChange={(e) => setTyped(e.target.value)}
            readOnly={!canEdit}
            placeholder={`Search ${wantKind ? kindLabel(wantKind).toLowerCase() : "places"} by name`}
            enterKeyHint="search"
            aria-label="Search by name"
            className="min-w-0 flex-1 bg-transparent text-base outline-none placeholder:text-faint"
          />
        </div>
        <div className="mt-2 flex flex-wrap items-center gap-1.5">
          {(["near", "far", "name", "pts"] as Sort[]).map((s) => (
            <Pill key={s} on={sort === s} disabled={!canEdit} onClick={() => api.setExtra({ sort: s })}>
              {s === "near" ? "Nearest" : s === "far" ? "Farthest" : s === "name" ? "A to Z" : "Most points"}
            </Pill>
          ))}
        </div>
        {/* By tag: what places are, whatever kind of listing they are. */}
        <div className="mt-2 flex gap-1.5 overflow-x-auto pb-1" role="group" aria-label="Tags">
          {PLACE_TAGS.map((t) => (
            <Pill
              key={t.id}
              on={tagId === t.id}
              disabled={!canEdit}
              onClick={() =>
                api.setExtra(
                  tagId === t.id
                    ? { tag: "", big: false }
                    : // Across the country, a tag searches every kind it fits (unless a kind's picked).
                      { tag: t.id, big: false, ...(where === US && kind === "roadside" && t.id !== "largest" && t.id !== "giants" ? { kind: "" } : {}) },
                )
              }
            >
              <span aria-hidden="true">{t.emoji}</span> {t.label}
            </Pill>
          ))}
        </div>
        {!fix ? (
          <button type="button" onClick={() => void locate()} disabled={locating} className="mt-3 flex h-10 items-center gap-2 rounded-full border border-line px-3 text-sm">
            <LocateFixed className="size-4" />
            {locating ? "Finding you…" : "Show distances from where I am"}
          </button>
        ) : null}
        {note ? <p className="mt-2 text-xs text-muted">{note}</p> : null}
        <p className="mt-3 text-sm text-muted" aria-live="polite">
          {loading || !rows
            ? "Looking…"
            : hits.length
              ? `${hits.length.toLocaleString()} ${hits.length === 1 ? "place" : "places"}${where === US ? " across the country" : ` in ${states.find((s) => s.abbr === where)?.name ?? where}`}${nearest?.miles != null ? ` · ${sort === "far" ? "farthest" : "nearest"} ${milesWords(nearest.miles)}` : ""}`
              : "Nothing matches. Try another kind, or the whole country."}
        </p>
      </Card>

      {/* What it found. */}
      {hits.length ? (
        <ul className="mx-4 mt-3 grid gap-2" aria-label="What it found">
          {hits.slice(0, shown).map((h) => (
            <FinderRow
              key={h.id}
              hit={h}
              kindLabel={kindLabel(h.category)}
              open={open === h.id}
              onOpen={() => setOpen((cur) => (cur === h.id ? null : h.id))}
              from={fix}
              kept={keptIds.has(h.id)}
              been={place?.visited.has(h.id) ?? false}
              onKeep={canEdit ? () => keep(h) : null}
              onMap={place ? () => place.open({ id: h.id, name: h.name, category: h.category, state: h.state, lat: h.lat, lon: h.lon, points: h.pts }) : null}
            />
          ))}
        </ul>
      ) : null}
      {hits.length > shown ? (
        <button type="button" onClick={() => setShown((n) => n + PAGE)} className="mx-4 mt-2 flex h-11 w-[calc(100%-2rem)] items-center justify-center gap-1.5 rounded-full border border-line text-sm">
          <ChevronDown className="size-4" />
          Show {Math.min(PAGE, hits.length - shown)} more
        </button>
      ) : null}

      {/* Kept: the board's list. */}
      <Card>
        <p className="text-xs font-semibold tracking-wide text-muted uppercase">Kept ({kept.length})</p>
        {kept.length ? (
          <ul className="mt-2 grid gap-1.5" aria-label="Kept places">
            {kept.map((item) => (
              <KeptRow key={item.id} item={item} from={fix} kindLabel={kindLabel(item.place!.category)} canEdit={canEdit} onRemove={() => api.remove(item.id)} onMap={place ? () => place.open({ id: item.place!.id, name: item.place!.name, category: item.place!.category, state: item.place!.state, lat: item.place!.lat, lon: item.place!.lon, points: Number(item.meta?.pts) || 0 }) : null} />
            ))}
          </ul>
        ) : (
          <p className="mt-1 text-sm text-muted">Tap a place above, then Keep, to put it here. They tick themselves off when you get there.</p>
        )}
      </Card>
    </>
  );
}

/** One place in a board's results; tap for its write-up and what to do with it. `right`: what to show on the right instead of the distance (a detour, a drive time). */
export function FinderRow({ hit, kindLabel, open, onOpen, from, kept, been, onKeep, onMap, right }: { hit: Hit; kindLabel: string; open: boolean; onOpen: () => void; from: { lat: number; lon: number } | null; kept: boolean; been: boolean; onKeep: (() => void) | null; onMap: (() => void) | null; right?: ReactNode }) {
  return (
    <li className="rounded-2xl border border-line bg-surface">
      <button type="button" onClick={onOpen} aria-expanded={open} className="flex w-full items-start gap-3 px-3 py-2.5 text-left">
        <span className="min-w-0 flex-1">
          <span className="block font-medium leading-snug">
            {hit.name}
            {been ? <Check className="ml-1 inline size-4 text-[#8fb47c]" aria-label="Been there" /> : null}
          </span>
          <span className="mt-0.5 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-muted">
            <span>
              {kindLabel} · {hit.state}
            </span>
            {hit.tags.slice(0, 2).map((t) => (
              <span key={t.id} className={"inline-flex items-center gap-1 rounded-full px-2 py-0.5 " + (t.id === "largest" ? "bg-[#e2a04a]/20 font-semibold text-[#b9782a]" : "bg-elevated text-muted")}>
                <span aria-hidden="true">{t.emoji}</span>
                {t.label}
              </span>
            ))}
          </span>
        </span>
        {right ? (
          <span className="shrink-0 text-right text-sm tabular-nums">{right}</span>
        ) : hit.miles != null && from ? (
          <span className="shrink-0 text-right text-sm tabular-nums">
            {milesWords(hit.miles)}
            <span className="block text-[11px] text-faint">{hit.miles >= 0.2 ? compass(from.lat, from.lon, hit.lat, hit.lon) : ""}</span>
          </span>
        ) : null}
      </button>
      {open ? <FinderDetails hit={hit} kept={kept} onKeep={onKeep} onMap={onMap} /> : null}
    </li>
  );
}

/** What a place is (its write-up: write-up.ts) and what to do with it. */
function FinderDetails({ hit, kept, onKeep, onMap }: { hit: Hit; kept: boolean; onKeep: (() => void) | null; onMap: (() => void) | null }) {
  const [wiki, setWiki] = useState<WriteUp | null | undefined>(undefined);
  const [full, setFull] = useState(false);
  useEffect(() => {
    let live = true;
    void import("@/lib/write-up")
      .then(({ writeUpFor }) => writeUpFor({ id: hit.id, name: hit.name, lat: hit.lat, lon: hit.lon, state: hit.state, category: hit.category, pts: hit.pts }))
      .then((w) => live && setWiki(w))
      .catch(() => live && setWiki(null));
    return () => {
      live = false;
    };
  }, [hit.id]);
  const maps = `https://www.google.com/maps/dir/?api=1&destination=${hit.lat.toFixed(6)},${hit.lon.toFixed(6)}`;
  return (
    <div className="border-t border-line px-3 py-3">
      {wiki === undefined ? <p className="text-sm text-faint">Looking it up…</p> : null}
      {wiki ? (
        // The whole write-up, in a card of its own you can scroll: tap it.
        <button type="button" onClick={() => setFull(true)} aria-label={`Read all about ${hit.name}`} className="flex w-full gap-3 text-left">
          {wiki.image ? <img src={wiki.image} alt="" className="size-20 shrink-0 rounded-lg object-cover" loading="lazy" /> : null}
          <span className="min-w-0">
            <span className="line-clamp-6 block text-sm leading-relaxed">{wiki.text}</span>
            <span className="mt-1 block text-xs font-semibold text-muted underline">
              Read more{wiki.source !== "facts" ? ` · ${SOURCE_LABEL[wiki.source].replace(/^From (the )?/, "")}` : ""}
            </span>
          </span>
        </button>
      ) : wiki === null ? (
        <p className="text-sm text-muted">Couldn't look this place up right now. {hit.pts ? `Worth ${hit.pts} points when you visit.` : ""}</p>
      ) : null}
      {wiki ? <AiNote w={wiki} /> : null}
      {full ? <WikiCard place={{ id: hit.id, name: hit.name, lat: hit.lat, lon: hit.lon, state: hit.state, category: hit.category, pts: hit.pts }} onClose={() => setFull(false)} /> : null}
      {wiki && wiki.source !== "facts" && hit.pts ? <p className="mt-2 text-xs text-muted">Worth {hit.pts} points when you visit.</p> : null}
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

export function KeptRow({ item, from, kindLabel, canEdit, onRemove, onMap }: { item: BoardItem; from: { lat: number; lon: number } | null; kindLabel: string; canEdit: boolean; onRemove: () => void; onMap: (() => void) | null }) {
  const p = item.place!;
  const miles = from && p.lat != null && p.lon != null ? milesBetween(from.lat, from.lon, p.lat, p.lon) : null;
  return (
    <li className="flex items-center gap-2 rounded-xl bg-elevated px-3 py-2">
      <button type="button" onClick={() => onMap?.()} disabled={!onMap} className="min-w-0 flex-1 text-left">
        <span className={"block text-sm font-medium " + (item.done ? "text-muted line-through" : "")}>
          {p.name}
          {tagsFor(p).some((t) => t.id === "largest") ? <Trophy className="ml-1 inline size-3.5 text-[#b9782a]" aria-label="World's Largest" /> : null}
        </span>
        <span className="block text-xs text-muted">
          {kindLabel} · {p.state}
          {item.done ? " · been there" : ""}
          {miles != null && from && p.lat != null && p.lon != null ? ` · ${milesWords(miles)} ${miles >= 0.2 ? compass(from.lat, from.lon, p.lat, p.lon) : ""}` : ""}
        </span>
      </button>
      {canEdit ? (
        <button type="button" onClick={onRemove} aria-label={`Take ${p.name} off the list`} className="grid size-9 place-items-center rounded-full text-faint">
          <Trash2 className="size-4" />
        </button>
      ) : null}
    </li>
  );
}
