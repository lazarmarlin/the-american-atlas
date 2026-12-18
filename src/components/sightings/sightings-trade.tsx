// Sightings trades between friends, on the game card in a chat: one offer at a time, card for card.
// Only cards from packs or the market can be traded (the server checks both sides when it's accepted).
import { useEffect, useMemo, useState } from "react";
import { createPortal } from "react-dom";
import { ArrowLeftRight, X } from "lucide-react";
import { CARDS, nameWithVariant } from "@/lib/sightings/cards";
import type { SightingsBoard, SightingsMove } from "@/lib/sightings/game";
import { TRADE_MAX } from "@/lib/sightings/game";
import { useBackClose } from "@/lib/sheet-back";
import { CardPic } from "@/components/sightings/sightings-card";
import { SG } from "@/components/sightings/sightings-theme";

const pill = "h-10 rounded-full px-4 text-sm font-semibold disabled:opacity-40";

export function TradePanel({ game, me, busy, name, send }: { game: SightingsBoard; me: string; busy: boolean; name: (id: string | undefined) => string; send: (m: SightingsMove) => void }) {
  const [open, setOpen] = useState(false);
  const t = game.trade;
  const row = (ids: string[]) => (
    <div className="flex flex-wrap gap-1.5">
      {ids.map((id, i) => (
        <CardPic key={`${id}-${i}`} id={id} width={44} label={nameWithVariant(id)} />
      ))}
    </div>
  );
  return (
    <div className="mt-3" data-testid="sg-trade">
      {t ? (
        <div className="rounded-xl p-3" style={{ background: "rgba(239,228,200,0.08)", color: SG.bone }}>
          <p className="text-sm font-semibold">{t.from === me ? "Your offer" : `${name(t.from ?? undefined)} offers a trade`}</p>
          <p className="mt-2 text-xs" style={{ color: SG.mist }}>
            {t.from === me ? "You give" : "They give"}
          </p>
          {row(t.give)}
          <p className="mt-2 text-xs" style={{ color: SG.mist }}>
            {t.from === me ? "You get" : "For your"}
          </p>
          {row(t.get)}
          <div className="mt-3 flex gap-2">
            {t.from === me ? (
              <button type="button" disabled={busy} onClick={() => send({ t: "sg-trade-no" })} className={pill} style={{ border: "1px solid rgba(239,228,200,0.35)" }} data-testid="sg-trade-back">
                Take it back
              </button>
            ) : (
              <>
                <button type="button" disabled={busy} onClick={() => send({ t: "sg-trade-ok" })} className={pill} style={{ background: SG.brass, color: "#1d2a1f" }} data-testid="sg-trade-ok">
                  Trade
                </button>
                <button type="button" disabled={busy} onClick={() => send({ t: "sg-trade-no" })} className={pill} style={{ border: "1px solid rgba(239,228,200,0.35)" }} data-testid="sg-trade-no">
                  No thanks
                </button>
              </>
            )}
          </div>
        </div>
      ) : (
        <button type="button" onClick={() => setOpen(true)} className="flex h-9 items-center gap-1.5 rounded-full px-3 text-xs whitespace-nowrap" style={{ background: "rgba(239,228,200,0.08)", color: SG.bone }} data-testid="sg-trade-start">
          <ArrowLeftRight className="size-3.5" /> Trade cards
        </button>
      )}
      {!t && game.traded ? (
        <p className="mt-1 text-xs" style={{ color: SG.mist }}>
          {game.traded === "done" ? "Last trade: done. The cards are in your collections." : `Last offer: ${game.traded}.`}
        </p>
      ) : null}
      {open ? <TradeSheet onClose={() => setOpen(false)} onSend={(give, get) => (send({ t: "sg-trade", give, get }), setOpen(false))} /> : null}
    </div>
  );
}

function TradeSheet({ onClose, onSend }: { onClose: () => void; onSend: (give: string[], get: string[]) => void }) {
  useBackClose(onClose);
  const [mine, setMine] = useState<{ id: string; count: number }[] | null>(null);
  const [give, setGive] = useState<string[]>([]);
  const [get, setGet] = useState<string[]>([]);
  const [q, setQ] = useState("");
  useEffect(() => {
    void import("@/lib/sightings/market")
      .then((m) => m.cardMarket())
      .then((v) => setMine(v.sellable.map((s) => ({ id: s.id, count: s.count }))))
      .catch(() => setMine([]));
  }, []);
  const found = useMemo(() => {
    const s = q.trim().toLowerCase();
    return s.length < 2 ? [] : CARDS.filter((c) => c.name.toLowerCase().includes(s)).slice(0, 24);
  }, [q]);
  const add = (list: string[], set: (v: string[]) => void, id: string, max: number) => list.length < max && set([...list, id]);
  const left = (id: string) => (mine?.find((m) => m.id === id)?.count ?? 0) - give.filter((x) => x === id).length;
  return createPortal(
    <div role="dialog" aria-label="Offer a trade" className="fixed inset-0 z-[90] flex flex-col bg-bg" data-testid="sg-trade-sheet">
      <div className="flex items-center gap-2 border-b border-line px-4 pt-[max(env(safe-area-inset-top),0.75rem)] pb-3">
        <p className="flex-1 font-serif text-xl">Offer a trade</p>
        <button type="button" onClick={onClose} aria-label="Close" className="grid size-10 place-items-center rounded-full bg-elevated">
          <X className="size-5" />
        </button>
      </div>
      <div className="flex-1 overflow-y-auto px-4 pb-24">
        <p className="mt-3 text-sm font-medium">You give (up to {TRADE_MAX})</p>
        <p className="text-xs text-muted">Cards from packs and the market. Tap to add, tap again below to take one off.</p>
        <div className="mt-2 flex flex-wrap gap-1.5">
          {give.map((id, i) => (
            <button key={`${id}-${i}`} type="button" onClick={() => setGive(give.filter((_, j) => j !== i))} aria-label={`Take ${nameWithVariant(id)} off`}>
              <CardPic id={id} width={52} />
            </button>
          ))}
        </div>
        {mine === null ? <p className="mt-2 text-sm text-muted">Loading your cards…</p> : !mine.length ? <p className="mt-2 text-sm text-muted">No cards from packs yet: open a pack first.</p> : null}
        <div className="mt-2 flex flex-wrap gap-1.5" data-testid="sg-trade-mine">
          {(mine ?? []).map((m) => (
            <button key={m.id} type="button" disabled={left(m.id) <= 0 || give.length >= TRADE_MAX} onClick={() => add(give, setGive, m.id, TRADE_MAX)} className="relative disabled:opacity-35" aria-label={`Give ${nameWithVariant(m.id)}`}>
              <CardPic id={m.id} width={52} />
              <span className="absolute top-0.5 right-0.5 rounded-full bg-black/75 px-1 text-[10px] font-bold text-white">×{left(m.id)}</span>
            </button>
          ))}
        </div>
        <p className="mt-5 text-sm font-medium">You'd like (up to {TRADE_MAX})</p>
        <div className="mt-2 flex flex-wrap gap-1.5">
          {get.map((id, i) => (
            <button key={`${id}-${i}`} type="button" onClick={() => setGet(get.filter((_, j) => j !== i))} aria-label={`Take ${nameWithVariant(id)} off`}>
              <CardPic id={id} width={52} />
            </button>
          ))}
        </div>
        <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search for a card by name" aria-label="Search for a card" className="mt-2 h-11 w-full rounded-xl border border-line bg-surface px-3 text-sm" data-testid="sg-trade-search" />
        <div className="mt-2 flex flex-wrap gap-1.5">
          {found.map((c) => (
            <button key={c.id} type="button" disabled={get.length >= TRADE_MAX} onClick={() => add(get, setGet, c.id, TRADE_MAX)} className="disabled:opacity-35" aria-label={`Ask for ${c.name}`}>
              <CardPic id={c.id} width={52} />
            </button>
          ))}
        </div>
      </div>
      <div className="fixed inset-x-0 bottom-0 border-t border-line bg-bg px-4 pt-3 pb-[max(env(safe-area-inset-bottom),0.75rem)]">
        <button type="button" disabled={!give.length || !get.length} onClick={() => onSend(give, get)} className="h-12 w-full rounded-full bg-ink text-bg disabled:opacity-40" data-testid="sg-trade-send">
          Send the offer
        </button>
      </div>
    </div>,
    document.body,
  );
}
