/**
 * The Collections board: a set of places to get to them all (every state capitol, every World's
 * Largest, Vermont's covered bridges, every Park Service site…), across the country or in one state.
 * How many you've been to, the nearest ones still to go, and a medal when it's done. The places you've
 * been come from your atlas, so it fills in by itself as you travel.
 */
import { useEffect, useMemo, useState } from "react";
import { Check, Medal } from "lucide-react";
import type { BoardApi } from "@/components/board-kinds";
import { Card } from "@/components/board-kinds";
import { Picker } from "@/components/picker";
import { usePlaceOpen } from "@/lib/place-open";
import { PLACE_TAGS, tagById, type PlaceTag } from "@/lib/place-tags";
import { loadKinds, withTag, type PoolPlace } from "@/lib/board-places";
import { KeptCard, LocateButton, PlaceList, toHit, useFix, useKindLabels } from "@/components/board-place-list";

const US = "US";
/** Sets worth collecting, first in the list. "tag:…" is a tag across every kind it fits; "kind:…" one kind of place. */
export const COLLECTIONS: { id: string; label: string; emoji: string }[] = [
  { id: "kind:capitol", label: "State capitols", emoji: "🏛️" },
  { id: "tag:largest", label: "World's Largest", emoji: "🏆" },
  { id: "tag:nps", label: "National Park Service sites", emoji: "🏞️" },
  { id: "kind:highpoint", label: "State high points", emoji: "⛰️" },
  { id: "tag:coveredbridges", label: "Covered bridges", emoji: "🌉" },
  { id: "kind:lighthouse", label: "Lighthouses", emoji: "🗼" },
  { id: "kind:unesco", label: "World Heritage Sites", emoji: "🌐" },
  { id: "kind:president", label: "Presidential sites", emoji: "🎩" },
  { id: "tag:route66", label: "Route 66", emoji: "🛣️" },
  { id: "kind:cave", label: "Caves", emoji: "🦇" },
  { id: "kind:battlefield", label: "Battlefields", emoji: "⚔️" },
  { id: "kind:hotspring", label: "Hot springs", emoji: "♨️" },
  { id: "kind:drivein", label: "Drive-ins", emoji: "🎬" },
  { id: "tag:castles", label: "Castles", emoji: "🏰" },
  { id: "tag:ufos", label: "UFO spots", emoji: "🛸" },
  { id: "tag:cryptids", label: "Cryptid spots", emoji: "👣" },
  { id: "kind:space", label: "Space sites", emoji: "🚀" },
  { id: "kind:ghost", label: "Ghost towns", emoji: "👻" },
  { id: "kind:lost", label: "Lost landmarks", emoji: "🏚️" },
  { id: "kind:ruins", label: "Ruins", emoji: "🧱" },
  { id: "kind:railtrail", label: "Rail trails & old lines", emoji: "🛤️" },
];

const MILESTONES: [number, string][] = [
  [0.25, "A quarter of the way"],
  [0.5, "Halfway there"],
  [0.75, "Three quarters done"],
];

export function CollectBoard({ api }: { api: BoardApi }) {
  const { board, canEdit } = api;
  const extra = board.doc.extra ?? {};
  const set = String(extra.set ?? "") || "kind:capitol";
  const scope = String(extra.scope ?? "") || US;
  const placeCtx = usePlaceOpen();
  const visited = placeCtx?.visited ?? new Set<string>();
  const where = useFix();
  const kindLabel = useKindLabels();
  const [states, setStates] = useState<{ abbr: string; name: string }[]>([]);
  const [rows, setRows] = useState<PoolPlace[] | null>(null);

  const [how, what] = set.split(":") as ["tag" | "kind", string];
  const tag: PlaceTag | null = how === "tag" ? (tagById.get(what) ?? null) : null;
  const preset = COLLECTIONS.find((c) => c.id === set);
  const title = preset?.label ?? (tag ? tag.label : kindLabel(what));

  useEffect(() => {
    void import("@/lib/atlas-model").then(async ({ loadMeta }) => {
      const meta = await loadMeta();
      setStates(meta.states.map((s) => ({ abbr: s.abbr, name: s.name })).sort((a, b) => a.name.localeCompare(b.name)));
    });
  }, []);

  useEffect(() => {
    let live = true;
    setRows(null);
    void (async () => {
      const { kindsForTag } = await import("@/lib/place-tags");
      const kinds = how === "tag" ? (tag ? kindsForTag(tag) : []) : [what];
      const all = withTag(tag, await loadKinds(kinds));
      if (live) setRows(scope === US ? all : all.filter((p) => p.state === scope));
    })().catch(() => live && setRows([]));
    return () => {
      live = false;
    };
  }, [set, scope]);

  const done = useMemo(() => (rows ?? []).filter((p) => visited.has(p.id)), [rows, visited]);
  const left = useMemo(() => {
    const list = (rows ?? []).filter((p) => !visited.has(p.id)).map((p) => toHit(p, where.fix));
    return list.sort((a, b) => (a.miles != null && b.miles != null ? a.miles - b.miles : a.name.localeCompare(b.name)));
  }, [rows, visited, where.fix]);
  const total = rows?.length ?? 0;
  const share = total ? done.length / total : 0;
  const milestone = [...MILESTONES].reverse().find(([at]) => share >= at)?.[1] ?? null;
  const stateName = scope === US ? "across the country" : `in ${states.find((s) => s.abbr === scope)?.name ?? scope}`;
  const allTags = PLACE_TAGS.filter((t) => !COLLECTIONS.some((c) => c.id === `tag:${t.id}`));

  return (
    <>
      <Card>
        <div className="grid grid-cols-2 gap-2">
          <Picker
            label="Collection"
            value={set}
            onChange={(v) => canEdit && api.setExtra({ set: v })}
            options={[
              ...COLLECTIONS.map((c) => ({ value: c.id, label: `${c.emoji} ${c.label}` })),
              ...allTags.map((t) => ({ value: `tag:${t.id}`, label: `${t.emoji} ${t.label}`, sub: "Tag" })),
            ]}
            className="h-11 min-w-0 rounded-full border border-line bg-bg px-3 text-sm"
          />
          <Picker
            label="Where"
            value={scope}
            onChange={(v) => canEdit && api.setExtra({ scope: v })}
            options={[{ value: US, label: "Whole country" }, ...states.map((s) => ({ value: s.abbr, label: s.name, sub: s.abbr }))]}
            className="h-11 min-w-0 rounded-full border border-line bg-bg px-3 text-sm"
          />
        </div>
        {rows === null ? (
          <p className="mt-4 text-sm text-muted">Counting…</p>
        ) : total ? (
          <div className="mt-4" data-testid="collection-progress">
            <p className="font-serif text-2xl leading-tight">
              {done.length} of {total.toLocaleString()}
            </p>
            <p className="text-sm text-muted">
              {title} {stateName} · {Math.floor(share * 100)}%
            </p>
            <div className="mt-2 h-2.5 overflow-hidden rounded-full bg-elevated" role="progressbar" aria-valuenow={done.length} aria-valuemin={0} aria-valuemax={total} aria-label={`${title} collected`}>
              <div className="h-full rounded-full bg-[#e2a04a] transition-[width]" style={{ width: `${Math.max(share * 100, done.length ? 2 : 0)}%` }} />
            </div>
            {done.length === total ? (
              <p className="mt-3 flex items-center gap-2 rounded-xl bg-[#e2a04a]/15 px-3 py-2 text-sm font-semibold text-[#b9782a]">
                <Medal className="size-5" aria-hidden="true" /> Collection complete. Every one of them.
              </p>
            ) : milestone ? (
              <p className="mt-2 text-xs font-semibold text-[#b9782a]">{milestone}</p>
            ) : null}
            {left.length && left[0]!.miles != null ? (
              <p className="mt-2 text-sm">
                Nearest still to go: <span className="font-medium">{left[0]!.name}</span>, {Math.round(left[0]!.miles!).toLocaleString()} mi
              </p>
            ) : null}
          </div>
        ) : (
          <p className="mt-4 text-sm text-muted">None of these {stateName}. Try the whole country.</p>
        )}
        <LocateButton {...where} words="Show the nearest ones to me" />
      </Card>

      {left.length ? <p className="mx-4 mt-4 text-xs font-semibold tracking-wide text-muted uppercase">Still to go ({left.length.toLocaleString()})</p> : null}
      <PlaceList api={api} places={left} fix={where.fix} label="Still to go" page={25} />

      {done.length ? (
        <Card>
          <details>
            <summary className="cursor-pointer text-xs font-semibold tracking-wide text-muted uppercase">Been there ({done.length})</summary>
            <ul className="mt-2 grid gap-1 text-sm" aria-label="Been there">
              {done.map((p) => (
                <li key={p.id} className="flex items-center gap-2">
                  <Check className="size-4 shrink-0 text-[#8fb47c]" aria-hidden="true" />
                  <span className="min-w-0 truncate">{p.name}</span>
                  <span className="ml-auto shrink-0 text-xs text-faint">{p.state}</span>
                </li>
              ))}
            </ul>
          </details>
        </Card>
      ) : null}
      <KeptCard api={api} fix={where.fix} empty="Keep the ones you're going for next. They tick off when you get there." />
    </>
  );
}
