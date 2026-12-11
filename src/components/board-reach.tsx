/**
 * The Within reach board: how much driving you've got (there and back), and the places you haven't
 * been that fit, in rings by how long it takes to get there, the most points for the drive first.
 * Drive times are a guess from the straight-line distance (roads run about a quarter longer, at about
 * 50 mph; slower close in). From wherever whoever's looking is.
 */
import { useEffect, useMemo, useState } from "react";
import type { BoardApi } from "@/components/board-kinds";
import { Card, Pill } from "@/components/board-kinds";
import { usePlaceOpen } from "@/lib/place-open";
import { PLACE_TAGS, tagById } from "@/lib/place-tags";
import { driveMinutes, kindsFor, loadKinds, milesBetween, minutesWords, withTag, type PoolPlace } from "@/lib/board-places";
import { KeptCard, LocateButton, PlaceList, toHit, useFix } from "@/components/board-place-list";
import type { Hit } from "@/components/board-finder";

const BUDGETS: [number, string][] = [
  [1, "1 hour"],
  [2, "2 hours"],
  [3, "3 hours"],
  [4, "Half a day"],
  [6, "6 hours"],
  [8, "A whole day"],
];

type Reach = Hit & { min: number; perMile: number };

export function ReachBoard({ api }: { api: BoardApi }) {
  const { board, canEdit } = api;
  const extra = board.doc.extra ?? {};
  const hours = BUDGETS.some(([h]) => h === Number(extra.hours)) ? Number(extra.hours) : 3;
  const tagId = String(extra.tag ?? "");
  const tag = tagById.get(tagId) ?? null;
  const where = useFix();
  const visited = usePlaceOpen()?.visited ?? new Set<string>();
  const [pool, setPool] = useState<PoolPlace[] | null>(null);

  useEffect(() => {
    let live = true;
    setPool(null);
    void loadKinds(kindsFor(tag))
      .then((all) => live && setPool(withTag(tag, all)))
      .catch(() => live && setPool([]));
    return () => {
      live = false;
    };
  }, [tagId]);

  // Half the time each way.
  const oneWay = (hours * 60) / 2;
  const reach = useMemo<Reach[]>(() => {
    if (!pool || !where.fix) return [];
    const fix = where.fix;
    const maxCrow = (oneWay / 60) * 50 / 1.25 + 5;
    const out: Reach[] = [];
    for (const p of pool) {
      if (visited.has(p.id) || Math.abs(p.lat - fix.lat) > maxCrow / 69 + 0.1) continue;
      const crow = milesBetween(fix, p);
      if (crow > maxCrow) continue;
      const min = driveMinutes(crow);
      if (min > oneWay) continue;
      out.push({ ...toHit(p, fix), min, perMile: (p.pts || 1) / Math.max(3, crow * 1.25) });
    }
    return out;
  }, [pool, where.fix, oneWay, visited]);

  // Rings of half an hour (an hour, past three hours each way).
  const step = oneWay > 180 ? 60 : 30;
  const rings = useMemo(() => {
    const out: { from: number; to: number; places: Reach[] }[] = [];
    for (let from = 0; from < oneWay; from += step) {
      const to = Math.min(oneWay, from + step);
      const places = reach.filter((r) => r.min > from && r.min <= to).sort((a, b) => b.perMile - a.perMile || a.min - b.min);
      if (places.length) out.push({ from, to, places });
    }
    return out;
  }, [reach, oneWay, step]);
  const best = useMemo(() => [...reach].sort((a, b) => b.perMile - a.perMile).slice(0, 5), [reach]);
  const ringName = (from: number, to: number) => (from === 0 ? `Under ${minutesWords(to)}` : `${minutesWords(from)} to ${minutesWords(to)}`);

  return (
    <>
      <Card>
        <p className="text-xs font-semibold tracking-wide text-muted uppercase">How much driving, there and back</p>
        <div className="mt-2 flex flex-wrap gap-1.5" role="group" aria-label="Driving time">
          {BUDGETS.map(([h, words]) => (
            <Pill key={h} on={hours === h} disabled={!canEdit} onClick={() => api.setExtra({ hours: h })}>
              {words}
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
        <LocateButton {...where} words="Use where I am" />
        <p className="mt-3 text-sm text-muted" aria-live="polite" data-testid="reach-line">
          {!where.fix
            ? "Where are you starting from? Use where you are."
            : pool === null
              ? "Looking around…"
              : reach.length
                ? `${reach.length.toLocaleString()} ${reach.length === 1 ? "place" : "places"} you haven't been${tag ? ` tagged ${tag.label}` : ""}, up to about ${minutesWords(oneWay)} away`
                : `Nothing new within about ${minutesWords(oneWay)}. Try more time, or another tag.`}
        </p>
        {where.fix && reach.length ? <p className="mt-1 text-xs text-faint">Drive times are a guess from the distance.</p> : null}
      </Card>

      {best.length > 2 ? (
        <>
          <p className="mx-4 mt-4 text-xs font-semibold tracking-wide text-muted uppercase">Most points for the drive</p>
          <PlaceList api={api} places={best} fix={where.fix} label="Most points for the drive" right={(h) => <TimeAway r={h as Reach} />} page={5} />
        </>
      ) : null}
      {rings.map((ring) => (
        <section key={ring.from}>
          <p className="mx-4 mt-4 text-xs font-semibold tracking-wide text-muted uppercase">
            {ringName(ring.from, ring.to)} ({ring.places.length.toLocaleString()})
          </p>
          <PlaceList api={api} places={ring.places} fix={where.fix} label={ringName(ring.from, ring.to)} right={(h) => <TimeAway r={h as Reach} />} page={6} />
        </section>
      ))}
      <KeptCard api={api} fix={where.fix} empty="Keep the ones that look good. They tick off when you get there." />
    </>
  );
}

function TimeAway({ r }: { r: Reach }) {
  return (
    <>
      {minutesWords(r.min)}
      <span className="block text-[11px] text-faint">{r.pts} pts</span>
    </>
  );
}
