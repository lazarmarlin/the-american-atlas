// The Market tab of the Cards screen: the counter at the Trading Post (sell cards, buy today's stock
// and packs) and cards other hunters have listed, in the Hunt's Bounty Bucks.
import { useEffect, useState } from "react";
import { createPortal } from "react-dom";
import { ArrowLeftRight, MapPin, Store, Tag, X } from "lucide-react";
import { FieldSwap, TradeStarter } from "@/components/sightings/sightings-trade";
import { cardOf, nameWithVariant } from "@/lib/sightings/cards";
import { PACK, townValue } from "@/lib/sightings/market-prices";
import type { MarketView } from "@/lib/sightings/market";
import { useBackClose } from "@/lib/sheet-back";
import { CardPic, CardZoom } from "@/components/sightings/sightings-card";

/** A listing's name and picture: a card, or an unopened pack. */
const nameOf = (id: string) => (id === PACK ? "An unopened pack" : nameWithVariant(id));
const picOf = (id: string) => (id === PACK ? "back" : id);
const money = (n: number) => `$${Math.floor(n).toLocaleString("en-US")}`;
const ago = (at: number) => {
  const h = Math.round((Date.now() - at) / 3_600_000);
  return h < 1 ? "just now" : h < 24 ? `${h}h ago` : `${Math.round(h / 24)}d ago`;
};

export function MarketTab({ onChanged, onPacks }: { onChanged: () => void; onPacks: () => void }) {
  const [view, setView] = useState<MarketView | null>(null);
  const [busy, setBusy] = useState(false);
  const [trading, setTrading] = useState(false);
  const [fielding, setFielding] = useState(false);
  const [note, setNote] = useState<{ text: string; bad?: boolean; packs?: boolean } | null>(null);
  const [zoom, setZoom] = useState<string | null>(null);
  const [listing, setListing] = useState<string | null>(null);

  useEffect(() => {
    let live = true;
    import("@/lib/sightings/market")
      .then((m) => m.cardMarket())
      .then((v) => live && setView(v))
      .catch((err: unknown) => live && setNote({ text: err instanceof Error ? err.message : "The market didn't load.", bad: true }));
    return () => {
      live = false;
    };
  }, []);

  async function act(run: (m: typeof import("@/lib/sightings/market")) => Promise<MarketView & { note?: string }>, packs = false) {
    setBusy(true);
    setNote(null);
    try {
      const m = await import("@/lib/sightings/market");
      const v = await run(m);
      setView(v);
      setNote(v.note ? { text: v.note, packs } : null);
      onChanged();
      // The Hunt's wallet shows the same money.
      void import("@/lib/hunt-wallet").then((w) => w.loadWallet()).catch(() => {});
    } catch (err) {
      setNote({ text: err instanceof Error ? err.message : "That didn't work.", bad: true });
    } finally {
      setBusy(false);
    }
  }

  if (!view) return <p className="px-4 py-10 text-center text-sm text-muted">{note?.text ?? "Opening the market…"}</p>;
  const spares = view.sellable.reduce((n, s) => n + s.spare, 0);
  const sparesWorth = view.sellable.reduce((n, s) => n + s.spare * s.price, 0);
  const btn = "h-9 shrink-0 rounded-full px-4 text-sm font-medium disabled:opacity-40";

  return (
    <div className="mx-auto max-w-prose space-y-5 px-4 pb-10" data-testid="sg-market">
      <div className="flex items-end justify-between gap-3">
        <div>
          <p className="text-sm text-muted">Your Bounty Bucks</p>
          <p className="font-serif text-3xl leading-none" data-testid="sg-cash">
            {money(view.cash)}
          </p>
        </div>
        <p className="max-w-[12rem] text-right text-xs text-muted">The Hunt's money: earned selling cryptid photos. Prices change every day.</p>
      </div>
      {note ? (
        <p className={"rounded-xl px-3 py-2 text-sm " + (note.bad ? "bg-[#f3d9cf] text-[#7a2a1c]" : "bg-elevated")} role="status" data-testid="sg-market-note">
          {note.text}{" "}
          {note.packs ? (
            <button type="button" onClick={onPacks} className="font-semibold underline">
              Open it
            </button>
          ) : null}
        </p>
      ) : null}

      {/* The counter */}
      <section className="rounded-2xl border border-line bg-surface p-4" data-testid="sg-counter">
        <div className="flex items-center gap-2">
          <Store className="size-5 text-muted" />
          <p className="font-serif text-xl">The counter at the Trading Post</p>
        </div>
        <p className="mt-0.5 text-sm text-muted">Today's cards. One of each per hunter, new stock every morning.</p>
        <div className="-mx-4 mt-3 flex gap-3 overflow-x-auto px-4 pb-1">
          {view.stock.map((s) => (
            <div key={s.id} className="w-[104px] shrink-0 text-center">
              <button type="button" onClick={() => setZoom(s.id)} aria-label={nameOf(s.id)}>
                <CardPic id={s.id} width={104} dim={s.bought} />
              </button>
              <button
                type="button"
                disabled={busy || s.bought || view.cash < s.price}
                onClick={() => void act((m) => m.buyFromCounter({ data: { card: s.id } }))}
                className="mt-1.5 h-8 w-full rounded-full bg-ink text-xs font-medium text-bg disabled:opacity-40"
                aria-label={`Buy ${nameOf(s.id)} for ${money(s.price)}`}
                data-testid="sg-buy-stock"
              >
                {s.bought ? "Bought" : money(s.price)}
              </button>
            </div>
          ))}
        </div>
        <div className="mt-4 flex items-center gap-3 rounded-xl bg-elevated p-3">
          <CardPic id="back" width={44} />
          <div className="min-w-0 flex-1">
            <p className="font-medium">A pack of 5</p>
            <p className="text-xs text-muted">{view.pack.left ? `${money(view.pack.price)} today. ${view.pack.left} left for you today.` : "That's today's two. More tomorrow."}</p>
          </div>
          <button type="button" disabled={busy || !view.pack.left || view.cash < view.pack.price} onClick={() => void act((m) => m.buyPack(), true)} className={btn + " bg-ink text-bg"} data-testid="sg-buy-pack">
            Buy
          </button>
        </div>
      </section>

      {/* Selling */}
      <section className="rounded-2xl border border-line bg-surface p-4" data-testid="sg-sell">
        <p className="font-serif text-xl">Sell your cards</p>
        <p className="mt-0.5 text-sm text-muted">Cards from packs and the market. Starter decks and the cryptids you've caught stay yours. A spare is a copy past what a deck can use.</p>
        {view.packs.have ? (
          <div className="mt-3 flex items-center gap-3 rounded-xl bg-elevated p-3" data-testid="sg-sell-packs">
            <CardPic id="back" width={44} />
            <div className="min-w-0 flex-1">
              <p className="font-medium">
                {view.packs.have} unopened pack{view.packs.have === 1 ? "" : "s"}
              </p>
              <p className="text-xs text-muted">Opened, a pack's cards are usually worth more. Sell it as it is for a quick {money(view.packs.sell)}, or list it.</p>
            </div>
            <button type="button" disabled={busy} onClick={() => setListing(PACK)} className={btn + " border border-line"} aria-label="List an unopened pack for other hunters">
              <Tag className="inline size-3.5" />
            </button>
            <button type="button" disabled={busy} onClick={() => void act((m) => m.sellPack())} className={btn + " bg-ink text-bg"} aria-label={`Sell an unopened pack for ${money(view.packs.sell)}`} data-testid="sg-sell-pack">
              {money(view.packs.sell)}
            </button>
          </div>
        ) : null}
        {spares ? (
          <button type="button" disabled={busy} onClick={() => void act((m) => m.sellSpares())} className="mt-3 h-11 w-full rounded-full bg-ink text-sm font-medium text-bg disabled:opacity-40" data-testid="sg-sell-spares">
            Sell all {spares} spare{spares === 1 ? "" : "s"} for {money(sparesWorth)}
          </button>
        ) : null}
        {view.sellable.length ? (
          <ul className="mt-3 divide-y divide-line">
            {view.sellable.map((s) => (
              <li key={s.id} className="flex items-center gap-3 py-2" data-testid="sg-sellable">
                <button type="button" onClick={() => setZoom(s.id)} aria-label={nameOf(s.id)}>
                  <CardPic id={s.id} width={44} />
                </button>
                <div className="min-w-0 flex-1">
                  <p className="truncate font-medium">{nameOf(s.id)}</p>
                  <p className="text-xs text-muted">
                    {s.count} to sell{s.spare ? `, ${s.spare} spare` : ""}. You have {s.owned} in all.
                  </p>
                </div>
                <button type="button" disabled={busy} onClick={() => setListing(s.id)} className={btn + " border border-line"} aria-label={`List ${nameOf(s.id)} for other hunters`}>
                  <Tag className="inline size-3.5" />
                </button>
                <button type="button" disabled={busy} onClick={() => void act((m) => m.sellCards({ data: { card: s.id, n: 1 } }))} className={btn + " bg-ink text-bg"} aria-label={`Sell one ${nameOf(s.id)} for ${money(s.price)}`} data-testid="sg-sell-one">
                  {money(s.price)}
                </button>
              </li>
            ))}
          </ul>
        ) : (
          <p className="mt-3 text-sm text-muted">Nothing to sell yet. Open packs (or buy cards here) first.</p>
        )}
      </section>

      <button type="button" onClick={() => setTrading(true)} className="flex h-12 w-full items-center justify-center gap-2 rounded-2xl border border-line bg-surface font-medium" data-testid="sg-market-trade">
        <ArrowLeftRight className="size-4" /> Trade with a friend
      </button>
      <button type="button" onClick={() => setFielding(true)} className="flex h-12 w-full items-center justify-center gap-2 rounded-2xl border border-line bg-surface font-medium" data-testid="sg-market-field">
        <MapPin className="size-4" /> Field swap with someone here
      </button>
      {trading ? <TradeStarter onClose={() => setTrading(false)} /> : null}
      {fielding ? <FieldSwap onClose={() => setFielding(false)} /> : null}

      {/* Gold Casts pulled lately, by everyone */}
      {view.goldNews.length ? (
        <section className="rounded-2xl border border-[#c9a24a] bg-surface p-4" data-testid="sg-gold-news">
          <p className="font-serif text-xl">Gold Casts pulled lately</p>
          <p className="text-xs text-muted">Only 25 of each card will ever exist.</p>
          <ul className="mt-2 divide-y divide-line">
            {view.goldNews.map((g) => (
              <li key={g.card} className="flex items-center gap-3 py-2">
                <button type="button" onClick={() => setZoom(g.card)} aria-label={nameOf(g.card)}>
                  <CardPic id={g.card} width={44} />
                </button>
                <div className="min-w-0 flex-1">
                  <p className="truncate font-medium">{nameOf(g.card)}</p>
                  <p className="text-xs text-muted">
                    {g.by}, {ago(g.at)}
                    {g.last ? ". The last one there will ever be" : ""}
                  </p>
                </div>
              </li>
            ))}
          </ul>
        </section>
      ) : null}

      {/* Other hunters */}
      <section className="rounded-2xl border border-line bg-surface p-4" data-testid="sg-listings">
        <p className="font-serif text-xl">From other hunters</p>
        {view.listings.length ? (
          <ul className="mt-2 divide-y divide-line">
            {view.listings.map((l) => (
              <li key={l.id} className="flex items-center gap-3 py-2">
                <button type="button" onClick={() => l.card !== PACK && setZoom(l.card)} aria-label={nameOf(l.card)}>
                  <CardPic id={picOf(l.card)} width={44} />
                </button>
                <div className="min-w-0 flex-1">
                  <p className="truncate font-medium">{nameOf(l.card)}</p>
                  <p className="text-xs text-muted">
                    {l.seller}, {ago(l.at)}
                    {view.goldBy[l.card] ? `. Pulled by ${view.goldBy[l.card]}` : ""}
                  </p>
                </div>
                <button type="button" disabled={busy || view.cash < l.price} onClick={() => void act((m) => m.buyListing({ data: { id: l.id } }))} className={btn + " bg-ink text-bg"} aria-label={`Buy ${nameOf(l.card)} for ${money(l.price)}`} data-testid="sg-buy-listing">
                  {money(l.price)}
                </button>
              </li>
            ))}
          </ul>
        ) : (
          <p className="mt-1 text-sm text-muted">Nothing listed right now. Tap the tag next to one of your cards to list it.</p>
        )}
      </section>

      {/* Yours */}
      {view.mine.length ? (
        <section className="rounded-2xl border border-line bg-surface p-4" data-testid="sg-my-listings">
          <p className="font-serif text-xl">Your listings</p>
          <p className="mt-0.5 text-xs text-muted">The market keeps {Math.round(view.fee * 100)}% of a sale. Townsfolk sometimes buy a card priced at or under what they think it's worth.</p>
          <ul className="mt-2 divide-y divide-line">
            {view.mine.map((l) => (
              <li key={l.id} className="flex items-center gap-3 py-2">
                <CardPic id={picOf(l.card)} width={36} />
                <div className="min-w-0 flex-1">
                  <p className="truncate font-medium">{nameOf(l.card)}</p>
                  <p className="text-xs text-muted">
                    {l.soldTo ? `Sold to ${l.soldTo} for ${money(l.price)}. You got ${money(Math.floor(l.price * (1 - view.fee)))}.` : l.closed ? "Taken down." : `Up for ${money(l.price)}, ${ago(l.at)}.`}
                  </p>
                </div>
                {!l.soldTo && !l.closed ? (
                  <button type="button" disabled={busy} onClick={() => void act((m) => m.unlistCard({ data: { id: l.id } }))} className={btn + " border border-line"}>
                    Take down
                  </button>
                ) : null}
              </li>
            ))}
          </ul>
        </section>
      ) : null}

      {zoom ? <CardZoom id={zoom} onClose={() => setZoom(null)} /> : null}
      {listing ? (
        <ListSheet
          card={listing}
          counter={listing === PACK ? view.packs.sell : (view.sellable.find((s) => s.id === listing)?.price ?? 1)}
          town={listing === PACK ? view.packs.town : townValue(listing)}
          busy={busy}
          onClose={() => setListing(null)}
          onList={(price) => {
            setListing(null);
            void act((m) => m.listCard({ data: { card: listing, price } }));
          }}
        />
      ) : null}
    </div>
  );
}

function ListSheet({ card, counter, town, busy, onClose, onList }: { card: string; counter: number; town: number; busy: boolean; onClose: () => void; onList: (price: number) => void }) {
  useBackClose(onClose);
  const [price, setPrice] = useState(String(town));
  const n = Math.round(Number(price));
  return createPortal(
    <div className="fixed inset-0 z-[90] flex items-end bg-black/50" onClick={onClose} role="dialog" aria-label="List a card">
      <div className="w-full rounded-t-3xl bg-bg p-5 pb-[max(env(safe-area-inset-bottom),1.25rem)]" onClick={(e) => e.stopPropagation()}>
        <div className="flex items-start gap-3">
          <CardPic id={picOf(card)} width={70} />
          <div className="min-w-0 flex-1">
            <p className="font-serif text-xl">List {card === PACK ? "an unopened pack" : nameWithVariant(card)}</p>
            <p className="mt-1 text-sm text-muted">
              The counter pays {`$${counter}`} today. Townsfolk will pay up to about ${town}; other hunters, whatever they think it's worth.
            </p>
          </div>
          <button type="button" aria-label="Close" onClick={onClose} className="grid size-9 place-items-center">
            <X className="size-5" />
          </button>
        </div>
        <label className="mt-4 flex items-center gap-2 rounded-xl border border-line px-3">
          <span className="text-muted">$</span>
          <input value={price} onChange={(e) => setPrice(e.target.value.replace(/[^0-9]/g, "").slice(0, 4))} inputMode="numeric" className="h-12 flex-1 bg-transparent text-lg outline-none" aria-label="Price in Bounty Bucks" data-testid="sg-list-price" />
        </label>
        <button type="button" disabled={busy || !(n >= 1 && n <= 2000)} onClick={() => onList(n)} className="mt-3 h-12 w-full rounded-full bg-ink font-medium text-bg disabled:opacity-40" data-testid="sg-list-go">
          List it for ${n || 0}
        </button>
        <p className="mt-2 text-center text-xs text-muted">{card === PACK ? "The pack leaves your packs while it's listed." : "The card leaves your collection while it's listed."} Take it down any time to get it back.</p>
      </div>
    </div>,
    document.body,
  );
}
