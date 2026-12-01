/**
 * The Bureau research tree (Basecamp → Station): points from what you've done, and three
 * branches to spend them on (research.ts). Shows where each node won't stack with your pets or
 * changes what it does because of your kit.
 */
import { useEffect, useState } from "react";
import { Check, Lock } from "lucide-react";
import { BRANCHES, canLearn, NODES, type NodeId } from "@/lib/research";
import { loadDen, useDen } from "@/lib/hunt-den";
import type { ResearchView } from "@/lib/research-api";

export function ResearchTree() {
  const [v, setV] = useState<ResearchView | null>(null);
  const [busy, setBusy] = useState<NodeId | null>(null);
  const [note, setNote] = useState<string | null>(null);
  const [open, setOpen] = useState(false);
  const kit = useDen((s) => s.den?.researchKit);
  useEffect(() => {
    let live = true;
    void import("@/lib/research-api")
      .then(({ myResearch }) => myResearch())
      .then((r) => live && setV(r))
      .catch(() => {});
    return () => {
      live = false;
    };
  }, []);
  if (!v) return null;
  const learn = async (id: NodeId) => {
    setBusy(id);
    setNote(null);
    try {
      const { learnResearch } = await import("@/lib/research-api");
      setV(await learnResearch({ data: { id } }));
      // The den carries what you know to the hunt (boosts and capstones).
      void loadDen();
      setNote(`Learned: ${NODES.find((n) => n.id === id)?.name}.`);
    } catch (e) {
      setNote(e instanceof Error ? e.message : "That didn't go through.");
    } finally {
      setBusy(null);
    }
  };
  const swapped = (id: NodeId) => (id === "steady" && kit?.tripod) || (id === "watch" && kit?.nightWatch);
  return (
    <div className="rounded-card border border-line bg-surface p-3" role="region" aria-label="Bureau research">
      <button type="button" aria-expanded={open} onClick={() => setOpen((o) => !o)} className="flex w-full min-w-0 items-baseline justify-between gap-2 text-left">
        <span className="min-w-0">
          <span className="block text-xs font-semibold tracking-wide text-muted uppercase">Bureau research</span>
          <span className="block text-xs text-muted">{v.have.length} of {NODES.length} learned · {open ? "tap to close" : "tap to open"}</span>
        </span>
        <span className="font-serif text-lg leading-none">
          {v.points} <span className="text-xs text-muted">points</span>
        </span>
      </button>
      {open ? (
        <>
      <p className="mt-1 text-xs text-muted">
        Earned by hunting: 3 per new kind caught ({v.from.kinds}), 5 per case closed ({v.from.cases}), 2 per specimen jar ({v.from.jars}), 1 per two clear photos ({v.from.clear}), 1 per night recording that heard something ({v.from.heard}).
      </p>
      <p className="mt-1 text-xs text-muted">Research that does what a pet does doesn't stack with your pets: you get whichever is stronger.</p>
      <div className="mt-3 grid gap-3">
        {BRANCHES.map((b) => (
          <div key={b.id}>
            <p className="text-[13px] font-semibold">{b.name}</p>
            <ol className="mt-1 grid gap-1.5">
              {NODES.filter((n) => n.branch === b.id).map((n) => {
                const have = v.have.includes(n.id);
                const why = have ? null : canLearn(n.id, v.have, v.level, v.points);
                const locked = !have && Boolean(why) && !/research points/.test(why ?? "");
                return (
                  <li key={n.id} className={"min-w-0 rounded-lg border px-2.5 py-2 " + (have ? "border-[#4caf6e]/60 bg-[#4caf6e]/8" : "border-line") + (locked ? " opacity-60" : "")}>
                    <div className="flex min-w-0 items-center gap-2">
                      {have ? <Check className="size-4 shrink-0 text-[#4caf6e]" aria-label="Learned" /> : locked ? <Lock className="size-4 shrink-0 text-faint" aria-label="Locked" /> : null}
                      <span className="min-w-0 flex-1 truncate text-[14px] font-medium">
                        {n.name}
                        {n.level ? <span className="ml-1 text-[11px] text-muted">· level {n.level}</span> : null}
                      </span>
                      {!have ? (
                        <button type="button" disabled={Boolean(why) || busy === n.id} onClick={() => void learn(n.id)} className="h-8 shrink-0 rounded-full border border-ink px-3 text-[12px] font-semibold disabled:border-line disabled:text-faint">
                          Learn · {n.cost}
                        </button>
                      ) : null}
                    </div>
                    <p className="mt-0.5 text-[12px] leading-snug text-muted">{swapped(n.id) && n.swap ? <span className="text-[#c9a54a]">{n.swap}</span> : n.text}</p>
                    {!have && n.swap && !swapped(n.id) ? <p className="mt-0.5 text-[11px] text-faint">{n.swap}</p> : null}
                    {!have && why && locked ? <p className="mt-0.5 text-[11px] text-faint">{why}</p> : null}
                  </li>
                );
              })}
            </ol>
          </div>
        ))}
      </div>
        </>
      ) : null}
      {note ? <p className="mt-2 text-[12px] text-muted">{note}</p> : null}
    </div>
  );
}
