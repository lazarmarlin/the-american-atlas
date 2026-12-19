/**
 * The Big Book: Abominable Supply Co.'s mail-order catalog, on your station's coffee table and at the
 * Courier. Tabbed sections down the side, catalog numbers and plain descriptions, and an order card you
 * fill in and mail. Everything they make, plain gear for the rest, and one thing you can only get by
 * mail: last week's weekend collab, a few of which came back unopened (one each).
 */
import { useEffect, useState } from "react";
import { Glyph } from "@/components/glyph";
import { useWallet } from "@/lib/hunt-wallet";
import { marketDay } from "@/lib/photo-market";
import { brandById, type BrandId } from "@/lib/brands";
import { dropOf, weekOf } from "@/lib/brand-events";
import { useBackClose } from "@/lib/sheet-back";
import { CARD, GameFrame, INK, MUTED, Toast } from "@/components/hollow-games/frame";
import { AISLES, cantBuy, isKit, itemName, kindGlyph, kindName, kindWhat, priceOf, type Kind, type Make } from "@/components/hollow-games/shop-data";
import { collectMail, orderByMail, useMail, whenArrives } from "@/components/hollow-games/mail";
import * as sfx from "@/lib/sfx";

const BLUE = "#24475a";
const TAB_TINTS = ["#e8c56a", "#b9d3c2", "#e3b7a6", "#c4cfe0", "#d8cfa8", "#cdb8d8"];
type Line = { k: Kind; m: Make; no: string; rare?: boolean };

export function Catalog({ onBack }: { onBack: () => void }) {
  const wallet = useWallet((s) => s.wallet);
  const mail = useMail((s) => s.mail);
  const collab = dropOf(weekOf(marketDay()) - 1);
  const [at, setAt] = useState(0);
  const [picked, setPicked] = useState<string[]>([]);
  const [card, setCard] = useState(false);
  const [toast, setToast] = useState<string | null>(null);
  useEffect(() => void collectMail(), []);
  useEffect(() => {
    if (!toast) return;
    const t = window.setTimeout(() => setToast(null), 3000);
    return () => window.clearTimeout(t);
  }, [toast]);
  // The sections: the shop's aisles, and the page of things only sold by mail.
  const sections: { name: string; lines: Line[] }[] = [
    ...AISLES.map((a, i) => ({
      name: a.name,
      lines: a.kinds.map((k, j) => ({ k, m: (brandById.get("abominable")!.makes.includes(k) ? "abominable" : "plain") as Make, no: `${12 + i * 6}-${101 + j * 13}` })),
    })),
    { name: "Hard to find", lines: collab.makes.map((k, j) => ({ k: k as Kind, m: collab.id as BrandId, no: `42-${901 + j}`, rare: true })) },
  ];
  const sec = sections[at]!;
  const key = (l: Line) => `${l.k}|${l.m}`;
  const all = sections.flatMap((s) => s.lines);
  const ticked = all.filter((l) => picked.includes(key(l)));
  const total = wallet ? ticked.reduce((s, l) => s + (priceOf(wallet, l.k, l.m) ?? 0), 0) : 0;

  return (
    <GameFrame title="The Big Book" sub="Abominable Supply Co. · mail order" keeper={{ who: "Abominable Supply Co.", says: "Everything we make, plus a few things nobody else has. Tick what you want and mail the card.", mark: "A", tint: BLUE }} onBack={onBack}>
      <main className="relative mx-2 mb-2 flex min-h-0 flex-1">
        <div className="flex min-w-0 flex-1 flex-col rounded-l-sm px-3 pt-3 pb-2" style={{ background: "linear-gradient(#fbf6e6, #f4ecd2)", boxShadow: "0 3px 10px rgba(0,0,0,.3), inset -8px 0 10px -6px rgba(0,0,0,.15)" }}>
          <div className="flex shrink-0 items-baseline justify-between border-b-2 pb-1" style={{ borderColor: BLUE }}>
            <span className="font-serif text-[19px] font-semibold" style={{ color: BLUE }}>
              {sec.name}
            </span>
            <span className="text-[11px]" style={{ color: MUTED }}>
              Winter · p. {12 + at * 6}
            </span>
          </div>
          {at === sections.length - 1 ? (
            <p className="mt-2 text-[12px] leading-snug" style={{ color: "#4a4438" }}>
              Last weekend's {collab.name} drop. A few came back unopened. One each, by mail only.
            </p>
          ) : null}
          <div className="flex min-h-0 flex-1 flex-col gap-2.5 overflow-y-auto pt-2.5 [scrollbar-width:none]">
            {!wallet ? <p className="text-sm">Turning to the page…</p> : null}
            {wallet
              ? sec.lines.map((l) => {
                  const price = priceOf(wallet, l.k, l.m);
                  if (!price) return null;
                  const on = picked.includes(key(l));
                  const why = cantBuy(wallet, l.k, l.m);
                  const blocked = Boolean(why) && why !== "Not enough cash.";
                  return (
                    <div key={key(l)} className="flex gap-2.5">
                      <span className="grid size-[78px] shrink-0 place-items-center border" style={{ background: "#e9e0c4", borderColor: "#cdbf98" }}>
                        <Glyph name={l.k} emoji={kindGlyph(l.k)} size={44} paper />
                      </span>
                      <div className="min-w-0 flex-1">
                        <p className="font-serif text-[15.5px] leading-tight font-semibold">
                          {l.m === "plain" ? kindName(l.k) : itemName(l.k, l.m)}
                          {l.rare ? (
                            <span className="ml-1.5 px-1 align-[2px] font-sans text-[10px] font-bold" style={{ background: "#8a3b2e", color: "#fff8f2" }}>
                              ONLY BY MAIL
                            </span>
                          ) : null}
                        </p>
                        <p className="mt-0.5 text-[12px] leading-snug" style={{ color: "#4a4438" }}>
                          {l.rare ? brandById.get(l.m as BrandId)!.tagline : kindWhat(l.k)}
                        </p>
                        <div className="mt-1 flex items-center justify-between">
                          <span className="text-[11px]" style={{ color: MUTED }}>
                            No. {l.no} · <b className="text-[14px]" style={{ color: INK }}>${price}</b>
                          </span>
                          <button type="button" disabled={blocked} onClick={() => setPicked((p) => (on ? p.filter((x) => x !== key(l)) : [...p, key(l)]))} aria-pressed={on} aria-label={`${on ? "Untick" : "Tick"} ${itemName(l.k, l.m)}`} className="h-8 rounded-full border-[1.5px] px-3 text-[12px] font-semibold disabled:opacity-40" style={{ borderColor: BLUE, background: on ? BLUE : "transparent", color: on ? "#fff" : BLUE }}>
                            {blocked ? (isKit(l.k) ? "You have one" : "Bag's full") : on ? "✓ Ticked" : "Tick"}
                          </button>
                        </div>
                      </div>
                    </div>
                  );
                })
              : null}
          </div>
        </div>
        <div role="tablist" aria-label="Sections" className="flex w-[34px] shrink-0 flex-col gap-[3px] pt-2.5">
          {sections.map((s, i) => (
            <button key={s.name} type="button" role="tab" aria-selected={at === i} onClick={() => setAt(i)} className="flex flex-[1_0_auto] items-center justify-center rounded-r-lg py-2" style={{ background: at === i ? BLUE : TAB_TINTS[i % TAB_TINTS.length], color: at === i ? "#fff" : INK }}>
              <span className="text-[11px] font-bold whitespace-nowrap [writing-mode:vertical-rl]">{s.name}</span>
            </button>
          ))}
        </div>
      </main>
      {mail?.length ? (
        <p className="mx-3 mb-1 shrink-0 text-center text-[12px]" style={{ color: MUTED }}>
          📦 {mail.length} in the mail · the next on your porch {whenArrives(mail[0]!.arrives)}
        </p>
      ) : null}
      <button type="button" disabled={!ticked.length} onClick={() => setCard(true)} className="mx-2.5 h-[46px] shrink-0 rounded-full font-semibold disabled:opacity-50" style={{ background: INK, color: "#f5eede" }}>
        Fill out the order card · {ticked.length} ticked
      </button>
      {card ? (
        <OrderCard
          lines={ticked}
          total={total}
          onClose={() => setCard(false)}
          onMailed={(sent, left, why) => {
            setPicked(left.map(key));
            setCard(false);
            if (sent) sfx.cash();
            setToast(left.length ? `Mailed ${sent}. ${why}` : `Mailed. On your porch ${whenArrives(useMail.getState().mail?.at(-1)?.arrives ?? Date.now())}.`);
          }}
        />
      ) : null}
      <Toast text={toast} />
    </GameFrame>
  );
}

function OrderCard({ lines, total, onClose, onMailed }: { lines: Line[]; total: number; onClose: () => void; onMailed: (sent: number, left: Line[], why: string) => void }) {
  useBackClose(onClose);
  const wallet = useWallet((s) => s.wallet)!;
  const [busy, setBusy] = useState(false);
  const mailIt = async () => {
    setBusy(true);
    const left: Line[] = [];
    let sent = 0;
    let why = "";
    for (const l of lines) {
      try {
        await orderByMail("catalog", l.k, l.m);
        sent++;
      } catch (e) {
        left.push(l);
        why ||= e instanceof Error ? e.message : "That didn't go through.";
      }
    }
    setBusy(false);
    onMailed(sent, left, why);
  };
  return (
    <div className="fixed inset-0 z-[70] flex items-center justify-center p-4" style={{ background: "rgba(42,38,32,.5)" }} onClick={onClose}>
      <div role="dialog" aria-label="Order card" onClick={(e) => e.stopPropagation()} className="relative w-full max-w-[360px] -rotate-1 border-2 border-dashed px-4 py-3.5" style={{ background: "#fffaf0", borderColor: "#8a7f68", boxShadow: "0 10px 30px rgba(0,0,0,.4)", color: INK }}>
        <p className="text-[11px] font-bold tracking-[.1em]" style={{ color: BLUE }}>
          ABOMINABLE SUPPLY CO. · ORDER CARD
        </p>
        <p className="mt-1.5 text-[12px]" style={{ color: MUTED }}>
          Ship to:{" "}
          <span className="font-hand text-[20px]" style={{ color: "#1f2a44" }}>
            Your station, Hollow Creek
          </span>
        </p>
        {lines.map((l) => (
          <p key={`${l.k}|${l.m}`} className="font-hand my-0.5 flex justify-between border-b text-[20px]" style={{ borderColor: "#e3d8c2", color: "#1f2a44" }}>
            <span className="min-w-0 truncate">
              {l.no} {l.m === "plain" ? kindName(l.k) : itemName(l.k, l.m)}
            </span>
            <span>${priceOf(wallet, l.k, l.m)}</span>
          </p>
        ))}
        <p className="mt-1.5 flex justify-between font-bold">
          <span>Total, postage paid</span>
          <span>${total}</span>
        </p>
        <div className="mt-3 flex gap-2">
          <button type="button" onClick={onClose} className="h-11 flex-1 rounded-full border-2 font-semibold" style={{ borderColor: INK, background: CARD }}>
            Not yet
          </button>
          <button type="button" disabled={busy || total > wallet.cash} onClick={() => void mailIt()} className="h-11 flex-[1.4] rounded-full font-semibold text-white disabled:opacity-50" style={{ background: BLUE }}>
            {busy ? "Licking the stamp…" : total > wallet.cash ? "Not enough cash" : "Drop it in the mailbox"}
          </button>
        </div>
      </div>
    </div>
  );
}
