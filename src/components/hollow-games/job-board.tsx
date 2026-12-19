/**
 * The Bureau's job board: this week's contracts pinned up as paper notices on cork. Pull one down to
 * read it (the steps as a checklist), take it with the stamp, drop it, or turn it in when it's done.
 */
import { useEffect, useState } from "react";
import { Glyph } from "@/components/glyph";
import { decorById } from "@/lib/station";
import { money } from "@/lib/photo-market";
import { loadWallet } from "@/lib/hunt-wallet";
import { useBackClose } from "@/lib/sheet-back";
import type { ContractView } from "@/lib/contract-api";
import { CARD, GameFrame, INK, MUTED, Toast } from "@/components/hollow-games/frame";
import * as sfx from "@/lib/sfx";

type Board = { week: number; level: number; contracts: ContractView[] };
const PINS = ["#c0392b", "#2f6a9a", "#e2b15a", "#3f5a3c", "#8e5bb5", "#d97aa0"];
const SPOTS = [
  { x: 4, y: 3, r: -3 },
  { x: 52, y: 6, r: 2.5 },
  { x: 8, y: 37, r: 1.5 },
  { x: 50, y: 40, r: -2 },
  { x: 26, y: 70, r: 2 },
  { x: 56, y: 72, r: -1.5 },
];
const left = (until: number, now = Date.now()) => {
  const h = Math.max(0, Math.round((until - now) / 3_600_000));
  return h >= 48 ? `${Math.round(h / 24)} days left this week` : h >= 1 ? `${h} hours left this week` : "the week ends soon";
};

export function JobBoard({ onBack, onWanted }: { onBack: () => void; onWanted: () => void }) {
  const [board, setBoard] = useState<Board | null>(null);
  const [open, setOpen] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [toast, setToast] = useState<string | null>(null);
  useEffect(() => {
    let live = true;
    void import("@/lib/contract-api")
      .then(({ myContracts }) => myContracts())
      .then((b) => live && setBoard(b))
      .catch(() => live && setToast("The board's being re-pinned. Try again in a bit."));
    return () => {
      live = false;
    };
  }, []);
  useEffect(() => {
    if (!toast) return;
    const t = window.setTimeout(() => setToast(null), 2800);
    return () => window.clearTimeout(t);
  }, [toast]);
  const act = async (key: string, what: "take" | "drop" | "claim") => {
    setBusy(true);
    try {
      const api = await import("@/lib/contract-api");
      if (what === "claim") {
        const r = await api.claimContract({ data: { key } });
        setBoard(r.board);
        void loadWallet();
        sfx.cash();
        setToast(`Paid ${money(r.pay)}. The ${decorById.get(r.trophy)?.name ?? "trophy"} is in your room.`);
        setOpen(null);
      } else {
        setBoard(await (what === "take" ? api.takeContract : api.dropContract)({ data: { key } }));
        if (what === "take") sfx.cardPlace();
      }
    } catch (e) {
      setToast(e instanceof Error ? e.message : "That didn't go through.");
    } finally {
      setBusy(false);
    }
  };
  const taken = board?.contracts.filter((c) => c.state === "taken" || c.state === "done").length ?? 0;
  const sel = board?.contracts.find((c) => c.key === open) ?? null;
  return (
    <GameFrame
      title="Job board"
      sub={board?.contracts.length ? `The Bureau · ${left(board.contracts[0]!.until)}` : "The Bureau"}
      keeper={{ who: "Dr. Eleanor Halvorsen", says: "New ones went up this morning. Pull one down and read it properly before you sign.", mark: "H", tint: "#2f4a5a" }}
      onBack={onBack}
    >
      <main className="relative mx-2.5 mb-2 min-h-0 flex-1 overflow-y-auto rounded-md border-[7px] [scrollbar-width:none]" style={{ borderColor: "#6e4f2c", backgroundColor: "#b98a56", backgroundImage: "radial-gradient(circle at 30% 40%, rgba(90,60,30,.25) 0 1.4px, transparent 2px), radial-gradient(circle at 70% 70%, rgba(255,240,210,.2) 0 1px, transparent 2px)", backgroundSize: "21px 17px, 27px 23px", boxShadow: "inset 0 2px 8px rgba(0,0,0,.3)" }}>
        {!board ? <p className="p-6 text-center text-sm">Pinning things up…</p> : null}
        {board && !board.contracts.length ? <p className="p-6 text-center text-sm">Nothing pinned up this week. Check back Monday.</p> : null}
        <div className="relative min-h-[520px]">
          {board?.contracts.map((c, i) => {
            const at = SPOTS[i % SPOTS.length]!;
            const stepsDone = c.steps.filter((s) => s.doneAt).length;
            const stamp = c.state === "taken" ? `Yours · ${stepsDone}/${c.steps.length}` : c.state === "done" ? "Ready to turn in" : c.state === "paid" ? "Paid" : c.state === "locked" ? `Level ${c.level}+` : c.state === "expired" ? "Ran out" : null;
            return (
              <button
                key={c.key}
                type="button"
                onClick={() => setOpen(c.key)}
                aria-label={`${c.title}, for ${c.client}, ${money(c.pay)}${stamp ? `, ${stamp}` : ""}`}
                className="absolute w-[44%] px-3 pt-3.5 pb-2.5 text-left"
                style={{ left: `${at.x}%`, top: `${at.y}%`, transform: `rotate(${at.r}deg)`, background: CARD, boxShadow: "1px 3px 6px rgba(0,0,0,.35)", opacity: c.state === "paid" || c.state === "expired" ? 0.65 : 1 }}
              >
                <span aria-hidden className="absolute -top-1.5 left-1/2 size-3 -translate-x-1/2 rounded-full" style={{ background: PINS[i % PINS.length], boxShadow: "0 2px 2px rgba(0,0,0,.4)" }} />
                <span className="block font-serif text-[17px] leading-tight font-semibold">{c.title}</span>
                <span className="block text-[11px]" style={{ color: MUTED }}>
                  for {c.client}
                </span>
                <span className="font-hand mt-1 block text-[16px] leading-none" style={{ color: "#1f2a44" }}>
                  {c.steps.length} step{c.steps.length === 1 ? "" : "s"}
                </span>
                <span className="mt-1.5 flex items-center justify-between">
                  <b className="text-[15px]">{money(c.pay)}</b>
                  <Glyph name={`decor-${c.trophy}`} emoji={decorById.get(c.trophy)?.emoji ?? "🏆"} size={18} paper />
                </span>
                {stamp ? (
                  <span className="absolute right-2 bottom-8 -rotate-[8deg] rounded-[3px] border-2 px-1 text-[10.5px] font-bold uppercase" style={{ borderColor: c.state === "done" ? "#3f7a3a" : "#b0302a", color: c.state === "done" ? "#3f7a3a" : "#b0302a" }}>
                    {stamp}
                  </span>
                ) : null}
              </button>
            );
          })}
        </div>
      </main>
      <button type="button" onClick={onWanted} className="mx-2.5 h-10 shrink-0 rounded-full border-2 text-[13px] font-semibold" style={{ borderColor: INK }}>
        Wanted posters, on the other wall
      </button>
      {sel ? <Contract c={sel} busy={busy} taken={taken} onClose={() => setOpen(null)} onAct={(what) => void act(sel.key, what)} /> : null}
      <Toast text={toast} />
    </GameFrame>
  );
}

function Contract({ c, busy, taken, onClose, onAct }: { c: ContractView; busy: boolean; taken: number; onClose: () => void; onAct: (what: "take" | "drop" | "claim") => void }) {
  useBackClose(onClose);
  const trophy = decorById.get(c.trophy);
  const active = c.state === "taken" || c.state === "done";
  return (
    <div className="fixed inset-0 z-[70] flex items-center justify-center p-5" style={{ background: "rgba(42,38,32,.5)" }} onClick={onClose}>
      <div role="dialog" aria-label={c.title} onClick={(e) => e.stopPropagation()} className="relative max-h-full w-full max-w-[360px] overflow-y-auto px-4.5 py-4" style={{ background: CARD, color: INK, boxShadow: "0 10px 30px rgba(0,0,0,.4)", transform: "rotate(-.6deg)" }}>
        <p className="text-[10.5px] font-bold tracking-[.1em]" style={{ color: MUTED }}>
          BUREAU OF CRYPTOZOOLOGY · CONTRACT
        </p>
        <p className="mt-1 font-serif text-[24px] leading-tight font-semibold">{c.title}</p>
        <p className="text-[12px]" style={{ color: MUTED }}>
          for {c.client}
        </p>
        <p className="mt-2 text-[13.5px] leading-snug">{c.blurb}</p>
        <ol className="mt-2.5 grid gap-1">
          {c.steps.map((s, i) => (
            <li key={i} className="font-hand flex items-start gap-2 text-[20px] leading-tight" style={{ color: "#1f2a44" }}>
              <span aria-label={s.doneAt ? "Done" : "Not yet"} className="mt-0.5 grid size-5 shrink-0 place-items-center rounded-[3px] border-2 font-sans text-[13px] leading-none" style={{ borderColor: "#1f2a44" }}>
                {s.doneAt ? "✓" : ""}
              </span>
              <span className={s.doneAt ? "line-through opacity-70" : ""}>
                {s.text}
                {active && !s.doneAt && s.need > 1 && s.have > 0 ? ` (${s.have} of ${s.need})` : ""}
              </span>
            </li>
          ))}
        </ol>
        <p className="mt-2.5 flex items-center gap-1.5 text-[13px]">
          Pays <b>{money(c.pay)}</b> and the <Glyph name={`decor-${c.trophy}`} emoji={trophy?.emoji ?? "🏆"} size={18} paper /> {trophy?.name ?? "trophy"}.
        </p>
        {c.state === "taken" ? (
          <p className="mt-1 text-[12px]" style={{ color: MUTED }}>
            In progress. The steps go in order.
          </p>
        ) : null}
        <div className="mt-3.5 flex gap-2">
          <button type="button" onClick={onClose} className="h-[46px] flex-1 rounded-full border-2 font-semibold" style={{ borderColor: INK }}>
            Pin it back
          </button>
          {c.state === "open" ? (
            <button type="button" disabled={busy} onClick={() => onAct("take")} className="h-[46px] flex-[1.3] -rotate-2 rounded border-[3px] text-[15px] font-extrabold tracking-wide uppercase disabled:opacity-50" style={{ borderColor: "#b0302a", color: "#b0302a" }}>
              {taken ? "Take this instead" : "Take the job"}
            </button>
          ) : c.state === "taken" ? (
            <button type="button" disabled={busy} onClick={() => onAct("drop")} className="h-[46px] flex-1 rounded-full border-2 font-semibold disabled:opacity-50" style={{ borderColor: MUTED, color: MUTED }}>
              Drop it
            </button>
          ) : c.state === "done" ? (
            <button type="button" disabled={busy} onClick={() => onAct("claim")} className="h-[46px] flex-[1.3] rounded-full font-semibold disabled:opacity-50" style={{ background: "#3f7a3a", color: "#fff" }}>
              Turn it in · {money(c.pay)}
            </button>
          ) : (
            <span className="flex flex-[1.3] items-center justify-center text-center text-[12.5px]" style={{ color: MUTED }}>
              {c.state === "locked" ? `For hunters at level ${c.level} and up` : c.state === "paid" ? "Done and paid" : "Ran out"}
            </span>
          )}
        </div>
      </div>
    </div>
  );
}
