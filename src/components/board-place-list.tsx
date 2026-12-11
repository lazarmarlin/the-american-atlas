/**
 * What the place boards share on screen (Collections, Along my route, Within reach, Today's picks):
 * where you are, the kinds' names, a list of places (the Place finder's rows: tap for the write-up,
 * Keep, On the map, Directions), and the board's kept list.
 */
import { useEffect, useMemo, useState, type ReactNode } from "react";
import { ChevronDown, LocateFixed } from "lucide-react";
import type { BoardPlace } from "@/lib/boards";
import type { BoardApi } from "@/components/board-kinds";
import { Card } from "@/components/board-kinds";
import { FinderRow, KeptRow, milesBetween, type Hit } from "@/components/board-finder";
import { usePlaceOpen } from "@/lib/place-open";
import { tagsFor } from "@/lib/place-tags";
import type { PoolPlace } from "@/lib/board-places";

export type Fix = { lat: number; lon: number };

/** Where you are: the last fix to start with, and the phone's location on asking. */
export function useFix() {
  const [fix, setFix] = useState<Fix | null>(null);
  const [locating, setLocating] = useState(false);
  const [note, setNote] = useState<string | null>(null);
  useEffect(() => {
    void import("@/lib/nearby").then(({ lastKnownFix }) => {
      const last = lastKnownFix();
      if (last) setFix((cur) => cur ?? { lat: last.lat, lon: last.lon });
    });
  }, []);
  async function locate() {
    setLocating(true);
    setNote(null);
    try {
      const { readDeviceLocation } = await import("@/lib/nearby");
      const f = await readDeviceLocation();
      setFix({ lat: f.lat, lon: f.lon });
      return { lat: f.lat, lon: f.lon };
    } catch (e) {
      setNote(e instanceof Error ? e.message : "Couldn't read your location.");
      return null;
    } finally {
      setLocating(false);
    }
  }
  return { fix, locate, locating, note };
}

/** "Find me" when there's no fix yet. */
export function LocateButton({ fix, locate, locating, note, words = "Use where I am" }: ReturnType<typeof useFix> & { words?: string }) {
  if (fix) return null;
  return (
    <>
      <button type="button" onClick={() => void locate()} disabled={locating} className="mt-3 flex h-10 items-center gap-2 rounded-full border border-line px-3 text-sm">
        <LocateFixed className="size-4" />
        {locating ? "Finding you…" : words}
      </button>
      {note ? <p className="mt-2 text-xs text-muted">{note}</p> : null}
    </>
  );
}

/** Each kind's name ("Waterfalls"), from the atlas's list. */
export function useKindLabels() {
  const [labels, setLabels] = useState<Record<string, string>>({});
  useEffect(() => {
    void import("@/lib/atlas-model").then(async ({ loadMeta }) => {
      const meta = await loadMeta();
      setLabels(Object.fromEntries(meta.categories.map((c) => [c.id, c.label])));
    });
  }, []);
  return (id: string) => labels[id] ?? id;
}

export const toHit = (p: PoolPlace, fix: Fix | null): Hit => ({ ...p, miles: fix ? milesBetween(fix.lat, fix.lon, p.lat, p.lon) : null, tags: tagsFor(p) });

/** A list of places, a page at a time. `right`: what each row shows on the right (instead of the distance). */
export function PlaceList({ api, places, fix, label, right, page = 30 }: { api: BoardApi; places: Hit[]; fix: Fix | null; label: string; right?: (h: Hit) => ReactNode; page?: number }) {
  const place = usePlaceOpen();
  const kindLabel = useKindLabels();
  const [shown, setShown] = useState(page);
  const [open, setOpen] = useState<string | null>(null);
  useEffect(() => setShown(page), [places, page]);
  const keptIds = useMemo(() => new Set(api.board.doc.items.filter((i) => i.place).map((i) => i.place!.id)), [api.board.doc.items]);
  function keep(h: Hit) {
    if (keptIds.has(h.id)) return;
    const p: BoardPlace = { id: h.id, name: h.name, state: h.state, lat: h.lat, lon: h.lon, category: h.category };
    api.add(h.name, { place: p, note: "", meta: { pts: h.pts } });
  }
  if (!places.length) return null;
  return (
    <>
      <ul className="mx-4 mt-3 grid gap-2" aria-label={label}>
        {places.slice(0, shown).map((h) => (
          <FinderRow
            key={h.id}
            hit={h}
            kindLabel={kindLabel(h.category)}
            open={open === h.id}
            onOpen={() => setOpen((cur) => (cur === h.id ? null : h.id))}
            from={fix}
            kept={keptIds.has(h.id)}
            been={place?.visited.has(h.id) ?? false}
            onKeep={api.canEdit ? () => keep(h) : null}
            onMap={place ? () => place.open({ id: h.id, name: h.name, category: h.category, state: h.state, lat: h.lat, lon: h.lon, points: h.pts }) : null}
            right={right?.(h)}
          />
        ))}
      </ul>
      {places.length > shown ? (
        <button type="button" onClick={() => setShown((n) => n + page)} className="mx-4 mt-2 flex h-11 w-[calc(100%-2rem)] items-center justify-center gap-1.5 rounded-full border border-line text-sm">
          <ChevronDown className="size-4" />
          Show {Math.min(page, places.length - shown)} more
        </button>
      ) : null}
    </>
  );
}

/** The board's kept places. `children`: anything more under the list (a drive in Google Maps, add to a trip). */
export function KeptCard({ api, fix, empty, children }: { api: BoardApi; fix: Fix | null; empty: string; children?: ReactNode }) {
  const place = usePlaceOpen();
  const kindLabel = useKindLabels();
  const kept = api.board.doc.items.filter((i) => i.place);
  return (
    <Card>
      <p className="text-xs font-semibold tracking-wide text-muted uppercase">Kept ({kept.length})</p>
      {kept.length ? (
        <ul className="mt-2 grid gap-1.5" aria-label="Kept places">
          {kept.map((item) => (
            <KeptRow
              key={item.id}
              item={item}
              from={fix}
              kindLabel={kindLabel(item.place!.category)}
              canEdit={api.canEdit}
              onRemove={() => api.remove(item.id)}
              onMap={place ? () => place.open({ id: item.place!.id, name: item.place!.name, category: item.place!.category, state: item.place!.state, lat: item.place!.lat, lon: item.place!.lon, points: Number(item.meta?.pts) || 0 }) : null}
            />
          ))}
        </ul>
      ) : (
        <p className="mt-1 text-sm text-muted">{empty}</p>
      )}
      {children}
    </Card>
  );
}
