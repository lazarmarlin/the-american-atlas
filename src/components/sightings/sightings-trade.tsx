// Sightings trades between friends, on the game card in a chat: one offer at a time, card for card.
// Only cards from packs or the market can be traded (the server checks both sides when it's accepted).
import { useEffect, useMemo, useState } from "react";
import { createPortal } from "react-dom";
import { ArrowLeftRight, X } from "lucide-react";
import { CARDS, nameWithVariant } from "@/lib/sightings/cards";
import type { SightingsBoard, SightingsMove } from "@/lib/sightings/game";
import { TRADE_MAX } from "@/lib/sightings/game";
import { useBackClose } from "@/lib/sheet-back";
import { CardPic, CardZoom } from "@/components/sightings/sightings-card";
import { SG } from "@/components/sightings/sightings-theme";

const pill = "h-10 rounded-full px-4 text-sm font-semibold disabled:opacity-40";

/** Cards in an offer: tap one to see it big. */
function OfferCards({ ids, width }: { ids: string[]; width: number }) {
  const [zoom, setZoom] = useState<string | null>(null);
  return (
    <>
      <div className="flex flex-wrap gap-1.5">
        {ids.map((id, i) => (
          <button key={`${id}-${i}`} type="button" onClick={() => setZoom(id)} aria-label={`${nameWithVariant(id)}: see the card`} className="rounded-[6%/4.3%] transition-transform active:scale-95" data-testid="sg-offer-card">
            <CardPic id={id} width={width} label={nameWithVariant(id)} />
          </button>
        ))}
      </div>
      {zoom ? (
        <CardZoom id={zoom} onClose={() => setZoom(null)}>
          <p className="font-serif text-lg">{nameWithVariant(zoom)}</p>
        </CardZoom>
      ) : null}
    </>
  );
}

/** The offer itself: who gives what, and the buttons. */
function Offer({ t, me, busy, name, send, big = false }: { t: NonNullable<SightingsBoard["trade"]>; me: string; busy: boolean; name: (id: string | undefined) => string; send: (m: SightingsMove) => void; big?: boolean }) {
  const mine = t.from === me;
  const width = big ? 92 : 56;
  return (
    <>
      <div className={big ? "flex items-start justify-center gap-3" : ""}>
        <div className={big ? "min-w-0 flex-1" : ""}>
          <p className="mb-1 text-xs" style={{ color: SG.mist }}>
            {mine ? "You give" : `${name(t.from ?? undefined)} gives`}
          </p>
          <OfferCards ids={t.give} width={width} />
        </div>
        {big ? <ArrowLeftRight aria-hidden className="mt-[4.2rem] size-5 shrink-0" style={{ color: SG.brass }} /> : null}
        <div className={big ? "min-w-0 flex-1" : "mt-2"}>
          <p className="mb-1 text-xs" style={{ color: SG.mist }}>
            {mine ? "You get" : "For your"}
          </p>
          <OfferCards ids={t.get} width={width} />
        </div>
      </div>
      <div className="mt-3 flex gap-2">
        {mine ? (
          <button type="button" disabled={busy} onClick={() => send({ t: "sg-trade-no" })} className={pill} style={{ border: "1px solid rgba(239,228,200,0.35)" }} data-testid="sg-trade-back">
            Take it back
          </button>
        ) : (
          <>
            <button type="button" disabled={busy} onClick={() => send({ t: "sg-trade-ok" })} className={pill + (big ? " flex-1" : "")} style={{ background: SG.brass, color: "#1d2a1f" }} data-testid="sg-trade-ok">
              Trade
            </button>
            <button type="button" disabled={busy} onClick={() => send({ t: "sg-trade-no" })} className={pill} style={{ border: "1px solid rgba(239,228,200,0.35)" }} data-testid="sg-trade-no">
              No thanks
            </button>
          </>
        )}
      </div>
    </>
  );
}

const lastTrade = (traded: string) => (traded === "done" ? "Traded. The cards are in your collections." : `Last offer: ${traded}.`);

/**
 * A game card that's only a trade so far (sent from your collection, no decks picked): just the trade,
 * with the cards big. "Play a game" opens the rest of the table.
 */
export function TradeCard({ game, me, busy, name, send, onPlay }: { game: SightingsBoard; me: string; busy: boolean; name: (id: string | undefined) => string; send: (m: SightingsMove) => void; onPlay: () => void }) {
  const t = game.trade;
  const [open, setOpen] = useState(false);
  return (
    <div className="rounded-2xl p-4 shadow-[0_10px_30px_rgba(0,0,0,0.35)]" style={{ background: "linear-gradient(#26301f, #1a2016)", color: SG.bone }} data-testid="sg-trade-card-only">
      <div data-testid="sg-trade">
      <p className="text-[11px] font-semibold tracking-[.14em] uppercase" style={{ color: SG.mist }}>
        Sightings · card trade
      </p>
      <p className="mt-1 font-serif text-xl leading-tight">{t ? (t.from === me ? "Your offer" : `${name(t.from ?? undefined)} offers a trade`) : "A card trade"}</p>
      <div className="mt-3">
        {t ? <Offer t={t} me={me} busy={busy} name={name} send={send} big /> : null}
        {!t && game.traded ? <p className="text-sm" style={{ color: SG.mist }}>{lastTrade(game.traded)}</p> : null}
        {!t ? (
          <button type="button" onClick={() => setOpen(true)} className="mt-3 flex h-10 items-center gap-1.5 rounded-full px-4 text-sm font-semibold" style={{ background: SG.brass, color: "#1d2a1f" }} data-testid="sg-trade-start">
            <ArrowLeftRight className="size-4" /> Offer another trade
          </button>
        ) : null}
      </div>
      {open ? <TradeSheet onClose={() => setOpen(false)} onSend={(give, get) => (send({ t: "sg-trade", give, get }), setOpen(false))} /> : null}
      </div>
      <button type="button" onClick={onPlay} className="mt-3 text-xs underline underline-offset-2" style={{ color: SG.mist }} data-testid="sg-trade-play">
        Play a game of Sightings instead
      </button>
    </div>
  );
}

export function TradePanel({ game, me, busy, name, send }: { game: SightingsBoard; me: string; busy: boolean; name: (id: string | undefined) => string; send: (m: SightingsMove) => void }) {
  const [open, setOpen] = useState(false);
  const t = game.trade;
  return (
    <div className="mt-3" data-testid="sg-trade">
      {t ? (
        <div className="rounded-xl p-3" style={{ background: "rgba(239,228,200,0.08)", color: SG.bone }}>
          <p className="text-sm font-semibold">{t.from === me ? "Your offer" : `${name(t.from ?? undefined)} offers a trade`}</p>
          <div className="mt-2">
            <Offer t={t} me={me} busy={busy} name={name} send={send} />
          </div>
        </div>
      ) : (
        <button type="button" onClick={() => setOpen(true)} className="flex h-9 items-center gap-1.5 rounded-full px-3 text-xs whitespace-nowrap" style={{ background: "rgba(239,228,200,0.08)", color: SG.bone }} data-testid="sg-trade-start">
          <ArrowLeftRight className="size-3.5" /> Trade cards
        </button>
      )}
      {!t && game.traded ? (
        <p className="mt-1 text-xs" style={{ color: SG.mist }}>
          {lastTrade(game.traded)}
        </p>
      ) : null}
      {open ? <TradeSheet onClose={() => setOpen(false)} onSend={(give, get) => (send({ t: "sg-trade", give, get }), setOpen(false))} /> : null}
    </div>
  );
}

export function TradeSheet({ onClose, onSend, initialGive = [], title = "Offer a trade" }: { onClose: () => void; onSend: (give: string[], get: string[]) => void; initialGive?: string[]; title?: string }) {
  useBackClose(onClose);
  const [mine, setMine] = useState<{ id: string; count: number }[] | null>(null);
  const [give, setGive] = useState<string[]>(initialGive);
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
        <p className="min-w-0 flex-1 truncate font-serif text-xl">{title}</p>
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

/**
 * A trade with a friend, started anywhere (a card in your collection, the Market): pick the friend,
 * then the cards. It goes to your chat with them as a Sightings card holding the offer.
 */
export function TradeStarter({ card, onClose }: { card?: string; onClose: () => void }) {
  const [friends, setFriends] = useState<{ id: string; name: string }[] | null>(null);
  const [friend, setFriend] = useState<{ id: string; name: string } | null>(null);
  const [state, setState] = useState<"pick" | "cards" | "sending" | "sent" | string>("pick");
  useBackClose(state === "cards" ? () => setState("pick") : onClose);
  useEffect(() => {
    void import("@/lib/friends")
      .then((m) => m.listFriends())
      .then((rows) => setFriends(rows.map((r) => ({ id: r.id, name: r.name }))))
      .catch(() => setFriends([]));
  }, []);
  async function send(give: string[], get: string[]) {
    if (!friend) return;
    setState("sending");
    try {
      const boards = await import("@/lib/boards");
      const made = await boards.createBoard({ data: { kind: "sightings" } });
      await boards.sendBoardTo({ data: { id: made.id, thread: { kind: "friend", id: friend.id }, role: "check" } });
      const { playGame } = await import("@/lib/board-play");
      const r = (await playGame({ data: { id: made.id, move: { t: "sg-trade", give, get } } })) as { error?: string };
      setState(r?.error ? r.error : "sent");
    } catch (err) {
      setState(err instanceof Error ? err.message : "Couldn't send it.");
    }
  }
  if (state === "cards" && friend) return <TradeSheet title={`Trade with ${friend.name}`} initialGive={card ? [card] : []} onClose={() => setState("pick")} onSend={(g, w) => void send(g, w)} />;
  return createPortal(
    <div role="dialog" aria-label="Trade with a friend" className="fixed inset-0 z-[90] flex flex-col bg-bg" data-testid="sg-trade-starter">
      <div className="flex items-center gap-2 border-b border-line px-4 pt-[max(env(safe-area-inset-top),0.75rem)] pb-3">
        <p className="flex-1 font-serif text-xl">Trade with a friend</p>
        <button type="button" onClick={onClose} aria-label="Close" className="grid size-10 place-items-center rounded-full bg-elevated">
          <X className="size-5" />
        </button>
      </div>
      <div className="flex-1 overflow-y-auto px-4 py-3">
        {state === "sent" ? (
          <div className="py-10 text-center" data-testid="sg-trade-sent">
            <p className="font-serif text-xl">Offer sent</p>
            <p className="mt-1 text-sm text-muted">It's in your chat with {friend?.name}. The cards move when they accept.</p>
            <button type="button" onClick={onClose} className="mt-5 h-11 rounded-full bg-ink px-6 text-bg">Done</button>
          </div>
        ) : state === "sending" ? (
          <p className="py-10 text-center text-sm text-muted">Sending…</p>
        ) : (
          <>
            {state !== "pick" ? <p className="mb-3 text-sm text-[#a23a2c]">{state}</p> : null}
            <p className="text-sm text-muted">Who do you want to trade with?</p>
            {friends === null ? <p className="mt-3 text-sm text-muted">Loading your friends…</p> : !friends.length ? <p className="mt-3 text-sm text-muted">Add a friend first, in Chats.</p> : null}
            <ul className="mt-2 divide-y divide-line">
              {(friends ?? []).map((f) => (
                <li key={f.id}>
                  <button type="button" onClick={() => (setFriend(f), setState("cards"))} className="flex h-12 w-full items-center text-left font-medium" data-testid="sg-trade-friend">
                    {f.name}
                  </button>
                </li>
              ))}
            </ul>
          </>
        )}
      </div>
    </div>,
    document.body,
  );
}

/**
 * Field swap: everyone here (within 200 m) who has this open. Pick someone, pick a card to offer;
 * when they offer you one back, the cards change hands.
 */
export function FieldSwap({ onClose }: { onClose: () => void }) {
  useBackClose(onClose);
  const [people, setPeople] = useState<{ id: string; name: string; offerToMe: string | null; myOffer: string | null }[] | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [done, setDone] = useState<{ gave: string; got: string } | null>(null);
  const [choosing, setChoosing] = useState<{ id: string; name: string } | null>(null);
  const [mine, setMine] = useState<{ id: string; count: number }[] | null>(null);
  useEffect(() => {
    let dead = false;
    let fix: { lat: number; lon: number } | null = null;
    const tick = async () => {
      try {
        if (!fix) {
          const { readDeviceLocation } = await import("@/lib/nearby");
          fix = await readDeviceLocation();
        }
        const { fieldHere } = await import("@/lib/sightings/field-swap");
        const r = await fieldHere({ data: { lat: fix.lat, lon: fix.lon } });
        if (dead) return;
        setPeople(r.people);
        if (r.swapped) setDone(r.swapped);
        setErr(null);
      } catch (e) {
        if (!dead) setErr(e instanceof Error ? e.message : "Couldn't look around.");
      }
    };
    void tick();
    const t = window.setInterval(() => void tick(), 3000);
    void import("@/lib/sightings/market")
      .then((m) => m.cardMarket())
      .then((v) => !dead && setMine(v.sellable.map((s) => ({ id: s.id, count: s.count }))))
      .catch(() => setMine([]));
    return () => {
      dead = true;
      window.clearInterval(t);
    };
  }, []);
  const offer = async (to: string, card: string | null) => {
    const { fieldOffer } = await import("@/lib/sightings/field-swap");
    const r = await fieldOffer({ data: { to, card } });
    if (r.error) setErr(r.error);
    if (r.done) setDone(r.done);
    setChoosing(null);
    setPeople((ps) => ps?.map((p) => (p.id === to ? { ...p, myOffer: r.done ? null : card } : p)) ?? ps);
  };
  return createPortal(
    <div role="dialog" aria-label="Field swap" className="fixed inset-0 z-[90] flex flex-col bg-bg" data-testid="sg-field-swap">
      <div className="flex items-center gap-2 border-b border-line px-4 pt-[max(env(safe-area-inset-top),0.75rem)] pb-3">
        <div className="min-w-0 flex-1">
          <p className="font-serif text-xl">Field swap</p>
          <p className="text-xs text-muted">For hunters standing together. Each offers one card; when both have, they swap.</p>
        </div>
        <button type="button" onClick={onClose} aria-label="Close" className="grid size-10 place-items-center rounded-full bg-elevated">
          <X className="size-5" />
        </button>
      </div>
      <div className="flex-1 overflow-y-auto px-4 py-3">
        {done ? (
          <div className="mb-4 rounded-xl bg-elevated p-3 text-center" data-testid="sg-field-done">
            <p className="font-medium">Swapped!</p>
            <div className="mt-2 flex items-center justify-center gap-3">
              <CardPic id={done.gave} width={70} />
              <ArrowLeftRight className="size-5 text-muted" />
              <CardPic id={done.got} width={70} />
            </div>
            <p className="mt-2 text-xs text-muted">You gave {nameWithVariant(done.gave)} and got {nameWithVariant(done.got)}.</p>
          </div>
        ) : null}
        {err ? <p className="mb-2 text-sm text-[#a23a2c]">{err}</p> : null}
        {people === null ? <p className="text-sm text-muted">Looking around…</p> : !people.length ? <p className="text-sm text-muted">No one here yet. Ask them to open Field swap too: you'll see each other within a few seconds.</p> : null}
        <ul className="divide-y divide-line">
          {(people ?? []).map((p) => (
            <li key={p.id} className="py-3" data-testid="sg-field-person">
              <div className="flex items-center gap-3">
                <p className="min-w-0 flex-1 truncate font-medium">{p.name}</p>
                <button type="button" onClick={() => setChoosing(p)} className="h-9 rounded-full bg-ink px-3 text-sm text-bg" data-testid="sg-field-offer">
                  {p.myOffer ? "Change offer" : "Offer a card"}
                </button>
              </div>
              <div className="mt-2 flex gap-4 text-xs text-muted">
                <span className="flex items-center gap-2">They offer: {p.offerToMe ? <CardPic id={p.offerToMe} width={40} /> : "nothing yet"}</span>
                <span className="flex items-center gap-2">You offer: {p.myOffer ? <CardPic id={p.myOffer} width={40} /> : "nothing yet"}</span>
              </div>
            </li>
          ))}
        </ul>
      </div>
      {choosing ? (
        <div className="border-t border-line bg-bg px-4 pt-3 pb-[max(env(safe-area-inset-bottom),0.75rem)]" data-testid="sg-field-pick">
          <p className="mb-2 text-sm font-medium">Offer {choosing.name} one card</p>
          {!mine?.length ? <p className="text-sm text-muted">Only cards from packs and the market can be swapped.</p> : null}
          <div className="flex gap-2 overflow-x-auto pb-2">
            {(mine ?? []).map((m) => (
              <button key={m.id} type="button" onClick={() => void offer(choosing.id, m.id)} aria-label={`Offer ${nameWithVariant(m.id)}`}>
                <CardPic id={m.id} width={60} />
              </button>
            ))}
          </div>
          <button type="button" onClick={() => setChoosing(null)} className="h-10 w-full rounded-full border border-line text-sm">
            Cancel
          </button>
        </div>
      ) : null}
    </div>,
    document.body,
  );
}
