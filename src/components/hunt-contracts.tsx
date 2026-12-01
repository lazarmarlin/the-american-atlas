/**
 * Bureau contracts (Basecamp → Money): this week's three multi-step jobs, what you've done of the
 * one you've taken, and turning it in for the pay and its trophy (contracts.ts, contract-api.ts).
 */
import { useEffect, useState } from "react";
import { Check, Circle, Lock } from "lucide-react";
import { Glyph } from "@/components/glyph";
import { decorById } from "@/lib/station";
import { money } from "@/lib/photo-market";
import { loadWallet } from "@/lib/hunt-wallet";
import type { ContractView } from "@/lib/contract-api";

type Board = { week: number; level: number; contracts: ContractView[] };

const left = (until: number, now = Date.now()) => {
  const h = Math.max(0, Math.round((until - now) / 3_600_000));
  return h >= 48 ? `${Math.round(h / 24)} days left` : h >= 1 ? `${h} hours left` : "ends soon";
};

export function ContractsBoard() {
  const [board, setBoard] = useState<Board | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [note, setNote] = useState<{ key: string; text: string; good?: boolean } | null>(null);
  useEffect(() => {
    let live = true;
    void import("@/lib/contract-api")
      .then(({ myContracts }) => myContracts())
      .then((b) => live && setBoard(b))
      .catch(() => {});
    return () => {
      live = false;
    };
  }, []);
  if (!board?.contracts.length) return null;
  const act = async (key: string, what: "take" | "drop" | "claim") => {
    setBusy(key);
    setNote(null);
    try {
      const api = await import("@/lib/contract-api");
      if (what === "claim") {
        const r = await api.claimContract({ data: { key } });
        setBoard(r.board);
        void loadWallet();
        setNote({ key, good: true, text: `Paid ${money(r.pay)}. The ${decorById.get(r.trophy)?.name ?? "trophy"} is in your room.` });
      } else setBoard(await (what === "take" ? api.takeContract : api.dropContract)({ data: { key } }));
    } catch (e) {
      setNote({ key, text: e instanceof Error ? e.message : "That didn't go through." });
    } finally {
      setBusy(null);
    }
  };
  const taken = board.contracts.some((c) => c.state === "taken" || c.state === "done");
  return (
    <div className="min-w-0 rounded-card border border-line bg-surface p-3" aria-label="Bureau contracts" role="region">
      <div className="flex min-w-0 flex-wrap items-center justify-between gap-x-2 gap-y-0.5">
        <p className="text-xs font-semibold tracking-wide text-muted uppercase">Bureau contracts</p>
        <p className="text-xs text-faint">{left(board.contracts[0]!.until)}</p>
      </div>
      <p className="mt-1 text-xs text-muted">Bigger jobs, done step by step. One at a time; finish by Sunday night for the pay and a trophy you can't get anywhere else.</p>
      <ul className="mt-2 grid min-w-0 gap-2">
        {board.contracts.map((c) => {
          const trophy = decorById.get(c.trophy);
          const active = c.state === "taken" || c.state === "done";
          return (
            <li key={c.key} className={"min-w-0 rounded-lg border px-3 py-2.5 " + (active ? "border-[#c9a54a] bg-[#c9a54a]/8" : "border-line") + (c.state === "paid" || c.state === "expired" ? " opacity-60" : "")}>
              <div className="flex min-w-0 items-start gap-3">
                <div className="min-w-0 flex-1">
                  <p className="truncate text-[11px] font-medium tracking-wide text-muted uppercase">{c.client}</p>
                  <p className="font-serif text-lg leading-tight">{c.title}</p>
                </div>
                <div className="shrink-0 text-right">
                  <p className="font-serif text-lg leading-tight">{c.state === "paid" ? "✓" : money(c.pay)}</p>
                  <p className="flex items-center justify-end gap-1 text-[11px] text-muted">
                    <Glyph name={`decor-${c.trophy}`} emoji={trophy?.emoji ?? "🏆"} size={18} /> + trophy
                  </p>
                </div>
              </div>
              <p className="mt-1 text-[13px] leading-snug text-muted">{c.blurb}</p>
              <ol className="mt-2 grid gap-1">
                {c.steps.map((s, i) => (
                  <li key={i} className="flex min-w-0 items-start gap-2 text-[13px] leading-snug">
                    {s.doneAt ? <Check className="mt-0.5 size-4 shrink-0 text-[#4caf6e]" aria-label="Done" /> : <Circle className="mt-0.5 size-4 shrink-0 text-faint" aria-label="Not yet" />}
                    <span className={"min-w-0 flex-1 break-words " + (s.doneAt ? "text-muted line-through" : "")}>
                      {s.text}
                      {active && !s.doneAt && s.need > 1 && s.have > 0 ? <span className="ml-1 text-faint">({s.have} of {s.need})</span> : null}
                    </span>
                  </li>
                ))}
              </ol>
              {trophy ? <p className="mt-2 text-[12px] text-faint">Trophy: {trophy.name}</p> : null}
              <div className="mt-2 flex min-w-0 flex-wrap items-center gap-2">
                {c.state === "open" ? (
                  <button type="button" disabled={busy === c.key} onClick={() => act(c.key, "take")} className="h-9 rounded-full bg-ink px-4 text-[13px] font-medium text-bg disabled:opacity-50">
                    {taken ? "Take this one instead" : "Take the contract"}
                  </button>
                ) : c.state === "taken" ? (
                  <>
                    <span className="text-[12px] text-muted">In progress · steps go in order</span>
                    <button type="button" disabled={busy === c.key} onClick={() => act(c.key, "drop")} className="h-8 rounded-full border border-line px-3 text-[12px] text-muted disabled:opacity-50">
                      Drop it
                    </button>
                  </>
                ) : c.state === "done" ? (
                  <button type="button" disabled={busy === c.key} onClick={() => act(c.key, "claim")} className="h-9 rounded-full bg-accent px-4 text-[13px] font-medium text-white disabled:opacity-50">
                    Turn it in: {money(c.pay)}
                  </button>
                ) : c.state === "locked" ? (
                  <span className="flex items-center gap-1 text-[12px] text-muted">
                    <Lock className="size-3.5" aria-hidden /> For hunters at level {c.level} and up
                  </span>
                ) : c.state === "paid" ? (
                  <span className="text-[12px] text-muted">Done and paid. Trophy's in your room.</span>
                ) : (
                  <span className="text-[12px] text-muted">Ran out.</span>
                )}
              </div>
              {note?.key === c.key ? <p className={"mt-1.5 text-[12px] " + (note.good ? "text-[#4caf6e]" : "text-[#e2553f]")}>{note.text}</p> : null}
            </li>
          );
        })}
      </ul>
    </div>
  );
}
