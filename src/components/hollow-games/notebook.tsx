/**
 * Dr. Halvorsen's field notebook: the research tree as pencil circles on graph paper, one chapter (tab)
 * for each branch, a dotted line from each to the next. Learned ones are inked in. The sticky note at the
 * bottom says what the one you picked does, and has the button to learn it.
 */
import { useEffect, useState } from "react";
import { BRANCHES, canLearn, NODES, type NodeId } from "@/lib/research";
import { loadDen, useDen } from "@/lib/hunt-den";
import type { ResearchView } from "@/lib/research-api";
import { GameFrame, INK, Toast } from "@/components/hollow-games/frame";
import * as sfx from "@/lib/sfx";

/** Where the circles sit on the page (% across, % down). */
const POS = [
  [22, 12],
  [76, 34],
  [24, 58],
  [76, 80],
] as const;
const INKBLUE = "#1f4a8a";

export function Notebook({ onBack }: { onBack: () => void }) {
  const [v, setV] = useState<ResearchView | null>(null);
  const [branch, setBranch] = useState(BRANCHES[0]!.id);
  const [at, setAt] = useState<NodeId | null>(null);
  const [busy, setBusy] = useState(false);
  const [toast, setToast] = useState<string | null>(null);
  const kit = useDen((s) => s.den?.researchKit);
  useEffect(() => {
    let live = true;
    void import("@/lib/research-api")
      .then(({ myResearch }) => myResearch())
      .then((r) => live && setV(r))
      .catch(() => live && setToast("The notebook's at the lab. Try again in a bit."));
    void loadDen();
    return () => {
      live = false;
    };
  }, []);
  const nodes = NODES.filter((n) => n.branch === branch);
  const sel = nodes.find((n) => n.id === at) ?? nodes.find((n) => !v?.have.includes(n.id)) ?? nodes[0]!;
  const have = (id: NodeId) => Boolean(v?.have.includes(id));
  const why = v && !have(sel.id) ? canLearn(sel.id, v.have, v.level, v.points) : null;
  const swapped = (id: NodeId) => (id === "steady" && kit?.tripod) || (id === "watch" && kit?.nightWatch);
  const learn = async () => {
    setBusy(true);
    try {
      const { learnResearch } = await import("@/lib/research-api");
      setV(await learnResearch({ data: { id: sel.id } }));
      void loadDen();
      sfx.cardPlace();
      setToast(`Inked in: ${sel.name}.`);
    } catch (e) {
      setToast(e instanceof Error ? e.message : "That didn't go through.");
    } finally {
      setBusy(false);
      window.setTimeout(() => setToast(null), 2600);
    }
  };
  return (
    <GameFrame
      title="Research"
      sub="Dr. Halvorsen's field notebook"
      keeper={{ who: "Dr. Halvorsen", says: "Every page you fill in here, you'll stop forgetting out there. Pick where to start.", mark: "H", tint: "#3a4a5a" }}
      onBack={onBack}
      right={<span className="flex h-8 shrink-0 items-center rounded-full border px-3 text-[13px] font-semibold tabular-nums" style={{ borderColor: INK }}>{v ? `${v.points} pts` : "…"}</span>}
    >
      <div role="tablist" aria-label="Chapters" className="relative z-[1] flex shrink-0 gap-1 px-3">
        {BRANCHES.map((b) => (
          <button key={b.id} type="button" role="tab" aria-selected={branch === b.id} onClick={() => (setBranch(b.id), setAt(null))} className="h-[38px] flex-1 rounded-t-lg text-[13px] font-semibold" style={{ background: branch === b.id ? "#fbf8ef" : "#d9cfb8", boxShadow: branch === b.id ? "0 -2px 3px rgba(0,0,0,.12)" : "inset 0 -3px 3px rgba(0,0,0,.08)" }}>
            {b.name}
          </button>
        ))}
      </div>
      <main className="relative mx-2.5 mb-1 -mt-px flex min-h-0 flex-1 flex-col rounded-b-md" style={{ background: "#fbf8ef", backgroundImage: "linear-gradient(rgba(120,150,180,.18) 1px, transparent 1px), linear-gradient(90deg, rgba(120,150,180,.18) 1px, transparent 1px)", backgroundSize: "16px 16px", boxShadow: "0 3px 8px rgba(0,0,0,.3), inset 22px 0 0 #efe8d6" }}>
        <span aria-hidden className="absolute top-2.5 bottom-2.5 left-[5px] w-3" style={{ backgroundImage: `radial-gradient(circle, ${INK} 3px, transparent 3.5px)`, backgroundSize: "12px 26px" }} />
        <div className="relative ml-[26px] min-h-[260px] flex-1">
          <svg width="100%" height="100%" viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden className="absolute inset-0">
            <path d="M22 12 C 50 12, 50 34, 76 34 C 50 34, 50 58, 24 58 C 50 58, 50 80, 76 80" fill="none" stroke="#7a7266" strokeWidth="1.6" strokeDasharray="5 4" strokeLinecap="round" vectorEffect="non-scaling-stroke" />
          </svg>
          {nodes.map((n, i) => {
            const got = have(n.id);
            const open = v ? !got && !canLearn(n.id, v.have, v.level, v.points) : false;
            const on = n.id === sel.id;
            const [x, y] = POS[i] ?? POS[3];
            return (
              <button
                key={n.id}
                type="button"
                onClick={() => setAt(n.id)}
                aria-pressed={on}
                aria-label={`${n.name}, ${got ? "learned" : `${n.cost} points${n.level ? `, level ${n.level}` : ""}`}`}
                className="absolute -translate-x-1/2 text-center"
                style={{ left: `${x}%`, top: `${y}%`, transform: "translate(-50%, -23px)" }}
              >
                <span aria-hidden className="font-hand mx-auto grid size-[46px] place-items-center text-[30px]" style={{ borderRadius: "50% 46% 52% 48%", color: INKBLUE, border: got ? `2.5px solid ${INKBLUE}` : open ? `2.5px solid ${INK}` : "2px dashed #9a9080", background: on ? "#fff3a8" : "#fbf8ef", boxShadow: on ? "0 0 0 4px rgba(226,177,90,.5)" : undefined }}>
                  {got ? "✓" : ""}
                </span>
                <span className="font-hand mt-1 block text-[19px] leading-none whitespace-nowrap" style={{ color: "#1f2a44" }}>
                  {n.name}
                </span>
                <span className="block text-[10.5px]" style={{ color: "#6b6455" }}>
                  {got ? "learned" : `${n.cost} pts${n.level ? ` · lvl ${n.level}` : ""}`}
                </span>
              </button>
            );
          })}
        </div>
        <div className="mx-2.5 mb-2.5 ml-8 shrink-0 -rotate-[.6deg] px-3 py-2.5" style={{ background: "#fff7c9", boxShadow: "1px 2px 4px rgba(0,0,0,.25)" }}>
          <p className="font-serif text-[18px] font-semibold">{sel.name}</p>
          <p className="font-hand mt-0.5 text-[19px] leading-tight" style={{ color: "#1f2a44" }}>
            {swapped(sel.id) && sel.swap ? sel.swap : sel.text}
          </p>
          <div className="mt-2 flex items-center gap-2.5">
            <p className="flex-1 text-[12px]" style={{ color: why ? "#8a3b2e" : "#4a4438" }}>
              {!v ? "…" : have(sel.id) ? "Already in your notes." : (why ?? `You have ${v.points} points.`)}
            </p>
            {v && !have(sel.id) ? (
              <button type="button" disabled={busy || Boolean(why)} onClick={() => void learn()} className="h-11 shrink-0 rounded-full px-4 font-semibold disabled:opacity-50" style={{ background: why ? "#cfc6b2" : INK, color: why ? "#6b6455" : "#f5eede" }}>
                Learn · {sel.cost}
              </button>
            ) : null}
          </div>
        </div>
      </main>
      <Toast text={toast} />
    </GameFrame>
  );
}
