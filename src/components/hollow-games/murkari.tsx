/**
 * Lurkari, the app on your phone for selling what you make or find (a parody of the resale apps):
 * cooked bait, local specialties, ingredients, gear you built or picked up, and pet coats and
 * accessories. Two ways to sell:
 *  - Sell now: today's price from the Exchange, money right away (within its daily limit).
 *  - List it: your price. Townsfolk look every hour; a fair price usually goes within a few hours,
 *    and some of them make offers (squatch-market.ts). What doesn't sell comes back when you take
 *    it down.
 * Photos aren't sold here: they go through the darkroom and the photo desk.
 */
import { useCallback, useEffect, useMemo, useState } from "react";
import { ArrowLeft, Minus, Plus } from "lucide-react";
import { sell, useHoldings, useNow, type Holding } from "@/components/hunt-exchange";
import { bureauNotice, loadSales } from "@/lib/exchange-store";
import { useWallet, loadWallet } from "@/lib/hunt-wallet";
import { useBackClose } from "@/lib/sheet-back";
import { STYLE_ITEMS } from "@/lib/station";
import type { HuntBag } from "@/lib/hunt";
import type { Listing, MurkariListing } from "@/lib/bounty";
import * as sfx from "@/lib/sfx";

/** Lurkari's colours: bog water, mud and lily-pad green. */
const BOG = "#1f4a43";
const POND = "#2f6b5e";
const LILY = "#b9d98a";
const MUD = "#5a4632";
const SCREEN = "#f6f3ea";
const INK = "#1f2421";
const MUTED = "#69706b";
const RULE = "#e2dccd";
/** What the town pays over the Exchange's price (squatch-market.ts MURKARI_X). */
const TOWN_X = 1.3;

type Thing = { item: string; name: string; emoji: string; n: number; each: number; left: number; group: Group; holding?: Holding };
type Group = "Food" | "Gear" | "Ingredients and specialties" | "Pet goods";
const GROUPS: Group[] = ["Food", "Gear", "Ingredients and specialties", "Pet goods"];
const groupOf = (item: string): Group => (item.startsWith("bait:") ? "Food" : item.startsWith("gear:") || item.startsWith("craft:") ? "Gear" : "Ingredients and specialties");

const ago = (ms: number) => {
  const m = Math.max(1, Math.round((Date.now() - ms) / 60_000));
  return m < 60 ? `${m} min ago` : m < 48 * 60 ? `${Math.round(m / 60)} hr ago` : `${Math.round(m / 1440)} days ago`;
};

function Logo() {
  // A bubble rising out of the bog: the "o" of the app.
  return (
    <svg viewBox="0 0 40 40" className="size-10 shrink-0" aria-hidden>
      <rect width="40" height="40" rx="11" fill={POND} />
      <path d="M6 28c5-3 9 3 14 0s9-3 14 0v6H6z" fill={BOG} />
      <circle cx="21" cy="17" r="7.5" fill="none" stroke={LILY} strokeWidth="3" />
      <circle cx="28.5" cy="9.5" r="2.5" fill={LILY} />
    </svg>
  );
}

export function Lurkari({ onBack }: { onBack: () => void }) {
  useBackClose(onBack);
  const now = useNow(30_000);
  const [bag, setBag] = useState<HuntBag | null>(null);
  const wallet = useWallet((s) => s.wallet);
  const [tab, setTab] = useState<"sell" | "listings">("sell");
  const [board, setBoard] = useState<{ open: MurkariListing[]; sold: Listing[] } | null>(null);
  const [note, setNote] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [listing, setListing] = useState<Thing | null>(null);

  const refreshBag = useCallback(async () => {
    const { huntBag } = await import("@/lib/hunt");
    setBag(await huntBag().catch(() => null));
  }, []);
  const refreshBoard = useCallback(async () => {
    const { murkariBoard } = await import("@/lib/bounty");
    setBoard(await murkariBoard().catch(() => ({ open: [], sold: [] })));
  }, []);
  useEffect(() => {
    void refreshBag();
    void refreshBoard();
    void loadWallet();
    void loadSales();
    const t = window.setInterval(() => document.visibilityState !== "hidden" && void refreshBoard(), 60_000);
    return () => window.clearInterval(t);
  }, [refreshBag, refreshBoard]);
  useEffect(() => {
    if (!note) return;
    const t = window.setTimeout(() => setNote(null), 4000);
    return () => window.clearTimeout(t);
  }, [note]);

  const holdings = useHoldings(bag, now);
  const things = useMemo<Thing[]>(() => {
    const out: Thing[] = holdings.map((h) => ({ item: h.item, name: h.name, emoji: h.emoji, n: h.n, each: h.each, left: h.left, group: groupOf(h.item), holding: h }));
    for (const st of STYLE_ITEMS) {
      const n = wallet?.styles?.[st.item] ?? 0;
      if (n > 0) out.push({ item: st.item, name: st.name, emoji: st.emoji, n, each: wallet?.sellPrices?.[st.item] ?? 1, left: n, group: "Pet goods" });
    }
    return out;
  }, [holdings, wallet]);

  const sellNow = async (t: Thing, n: number) => {
    setBusy(true);
    try {
      if (t.holding) {
        const r = await sell(t.holding, n);
        if (r.bag) setBag(r.bag);
        else void refreshBag();
        setNote(`Sold ${n > 1 ? `${n} × ` : ""}${t.name} for $${r.paid}.`);
      } else {
        const { sellItem } = await import("@/lib/bounty");
        useWallet.getState().set(await sellItem({ data: { item: t.item } }));
        setNote(`Sold ${t.name} for $${t.each}.`);
      }
      sfx.cash();
    } catch (err) {
      const notice = bureauNotice(err);
      setNote(notice ? `That’s all the ${t.name.toLowerCase()} the Exchange takes from you today (${notice.limit}). List the rest: the town buys it.` : err instanceof Error ? err.message : "That didn’t sell.");
      void loadSales();
    } finally {
      setBusy(false);
    }
  };

  const take = async (offerId: string, yes: boolean) => {
    setBusy(true);
    try {
      const { sqOffer } = await import("@/lib/squatch-desk");
      const r = await sqOffer({ data: { id: offerId, take: yes } });
      setNote(r.note ?? (yes ? "Sold." : "Turned down."));
      if (yes) sfx.cash();
      await Promise.all([refreshBoard(), loadWallet()]);
    } catch (err) {
      setNote(err instanceof Error ? err.message : "That didn’t go through.");
    } finally {
      setBusy(false);
    }
  };
  const takeDown = async (id: string) => {
    setBusy(true);
    try {
      const { sqTakeDown } = await import("@/lib/squatch-desk");
      await sqTakeDown({ data: { id } });
      setNote("Taken down. It’s back in your bag.");
      await Promise.all([refreshBoard(), refreshBag(), loadWallet()]);
    } catch (err) {
      setNote(err instanceof Error ? err.message : "That didn’t go through.");
    } finally {
      setBusy(false);
    }
  };

  const openCount = board?.open.length ?? 0;
  const offers = board?.open.reduce((n, l) => n + l.offers.length, 0) ?? 0;

  return (
    <div role="dialog" aria-label="Lurkari" className="fixed inset-0 z-[70] flex flex-col font-sans" style={{ background: SCREEN, color: INK }}>
      <header className="safe-top flex shrink-0 items-center gap-3 px-4 pt-3.5 pb-2.5" style={{ background: BOG, color: "#f2f6ec" }}>
        <Logo />
        <div className="min-w-0 flex-1">
          <h2 className="text-[28px] leading-none font-extrabold tracking-tight" style={{ fontFamily: "inherit" }}>Lurkari</h2>
          <p className="mt-0.5 text-[12px] opacity-75">What the woods left behind · local marketplace</p>
        </div>
        <button type="button" aria-label="Close Lurkari" onClick={onBack} className="grid size-10 shrink-0 place-items-center rounded-full" style={{ background: "rgba(255,255,255,.12)" }}>
          <ArrowLeft className="size-5" aria-hidden />
        </button>
      </header>
      <div role="tablist" aria-label="Lurkari" className="flex shrink-0 gap-1 px-4 pt-3">
        {(["sell", "listings"] as const).map((t) => (
          <button
            key={t}
            type="button"
            role="tab"
            aria-selected={tab === t}
            onClick={() => {
              setTab(t);
              if (t === "listings") void refreshBoard();
            }}
            className="relative h-10 flex-1 rounded-full text-[14px] font-bold"
            style={tab === t ? { background: POND, color: "#fff" } : { background: "#ebe6d8", color: INK }}
          >
            {t === "sell" ? "Sell" : `Your listings${openCount ? ` · ${openCount}` : ""}`}
            {t === "listings" && offers ? <span className="absolute -top-1 right-2 grid h-5 min-w-5 place-items-center rounded-full bg-[#c4432f] px-1 text-[11px] text-white">{offers}</span> : null}
          </button>
        ))}
      </div>

      <div className="min-h-0 flex-1 overflow-y-auto px-4 pt-3 pb-10 [scrollbar-width:none]">
        {tab === "sell" ? (
          !bag ? (
            <p className="py-10 text-center text-[14px]" style={{ color: MUTED }}>
              Checking your bag…
            </p>
          ) : !things.length ? (
            <p className="py-10 text-center text-[14px]" style={{ color: MUTED }}>
              Nothing to sell yet. Cook some bait, build a lens, or pick up a local specialty.
            </p>
          ) : (
            GROUPS.map((g) => {
              const rows = things.filter((t) => t.group === g);
              if (!rows.length) return null;
              return (
                <section key={g} aria-label={g} className="mb-4">
                  <h3 className="mb-1.5 text-[13px] font-bold" style={{ color: MUD, fontFamily: "inherit" }}>
                    {g}
                  </h3>
                  <ul className="grid gap-2">
                    {rows.map((t) => {
                      const built = t.item.startsWith("craft:");
                      return (
                        <li key={t.item} className="rounded-[16px] bg-white p-3" style={{ boxShadow: `0 0 0 1px ${RULE}` }}>
                          <div className="flex items-center gap-3">
                            <span className="grid size-12 shrink-0 place-items-center rounded-[12px] text-[26px]" style={{ background: "#eef3e6" }} aria-hidden>
                              {t.emoji}
                            </span>
                            <span className="min-w-0 flex-1">
                              <span className="block truncate text-[15.5px] font-bold">{t.name}</span>
                              <span className="block text-[12.5px]" style={{ color: MUTED }}>
                                You have {t.n} · now ${t.each}
                              </span>
                              <span className="mt-0.5 inline-flex items-center gap-1 text-[11px] font-medium" style={{ color: MUD }}>
                                <span className="size-1.5 rounded-full" style={{ background: LILY }} /> Hollow Creek · local
                              </span>
                            </span>
                          </div>
                          <div className="mt-2.5 flex gap-2">
                            <button type="button" disabled={busy || !t.left} onClick={() => void sellNow(t, 1)} className="h-10 flex-1 rounded-full text-[14px] font-bold text-white disabled:opacity-45" style={{ background: POND }}>
                              {t.left ? `Sell now · $${t.each}` : "Sold out for today"}
                            </button>
                            {t.n > 1 && t.left > 1 && t.holding ? (
                              <button type="button" disabled={busy} onClick={() => void sellNow(t, Math.min(50, t.n, t.left))} className="h-10 shrink-0 rounded-full px-3.5 text-[14px] font-bold disabled:opacity-45" style={{ background: "#e3ecd6", color: BOG }}>
                                {Math.min(50, t.n, t.left)} for ${t.each * Math.min(50, t.n, t.left)}
                              </button>
                            ) : null}
                            {built ? null : (
                              <button type="button" disabled={busy} onClick={() => setListing(t)} className="h-10 shrink-0 rounded-full px-4 text-[14px] font-bold disabled:opacity-45" style={{ boxShadow: `inset 0 0 0 1.5px ${POND}`, color: POND }}>
                                List it
                              </button>
                            )}
                          </div>
                        </li>
                      );
                    })}
                  </ul>
                </section>
              );
            })
          )
        ) : !board ? (
          <p className="py-10 text-center text-[14px]" style={{ color: MUTED }}>
            Opening your listings…
          </p>
        ) : !board.open.length && !board.sold.length ? (
          <p className="py-10 text-center text-[14px]" style={{ color: MUTED }}>
            Nothing listed. List something from Sell: the town looks every hour.
          </p>
        ) : (
          <>
            {board.open.length ? (
              <ul aria-label="Listed" className="grid gap-2">
                {board.open.map((l) => {
                  const st = STYLE_ITEMS.find((x) => x.item === l.item);
                  const name = st?.name ?? itemLabel(l.item ?? "");
                  const high = l.price > l.fair * 1.1;
                  return (
                    <li key={l.id} className="rounded-[16px] bg-white p-3" style={{ boxShadow: `0 0 0 1px ${RULE}` }}>
                      <div className="flex items-baseline gap-2">
                        <span className="min-w-0 flex-1 truncate text-[15.5px] font-bold">
                          {(l.qty ?? 1) > 1 ? `${l.qty} × ` : ""}
                          {name}
                        </span>
                        <span className="shrink-0 text-[17px] font-extrabold" style={{ color: POND }}>
                          ${l.price.toLocaleString()}
                        </span>
                      </div>
                      <p className="text-[12.5px]" style={{ color: high ? "#a3402e" : MUTED }}>
                        Listed {ago(l.at)} · {high ? `high (town ~$${l.fair})` : "town is looking"}
                      </p>
                      {l.offers.map((o) => (
                        <div key={o.id} className="mt-2 flex items-center gap-2 rounded-[12px] px-2.5 py-2" style={{ background: "#f1f5ea" }}>
                          <span className="text-lg" aria-hidden>
                            {o.emoji}
                          </span>
                          <span className="min-w-0 flex-1 text-[13.5px] leading-tight">
                            <b>{o.name}</b> offers <b>${o.price}</b>
                          </span>
                          <button type="button" disabled={busy} onClick={() => void take(o.id, true)} className="h-9 shrink-0 rounded-full px-3 text-[13px] font-bold text-white disabled:opacity-45" style={{ background: POND }}>
                            Accept
                          </button>
                          <button type="button" disabled={busy} onClick={() => void take(o.id, false)} className="h-9 shrink-0 rounded-full px-2.5 text-[13px] font-semibold disabled:opacity-45" style={{ color: MUTED }}>
                            No
                          </button>
                        </div>
                      ))}
                      <button type="button" disabled={busy} onClick={() => void takeDown(l.id)} className="mt-2 text-[13px] font-semibold underline underline-offset-2 disabled:opacity-45" style={{ color: MUTED }}>
                        Take it down
                      </button>
                    </li>
                  );
                })}
              </ul>
            ) : null}
            {board.sold.length ? (
              <section aria-label="Sold this week" className="mt-5">
                <h3 className="mb-1.5 text-[13px] font-bold" style={{ color: MUD, fontFamily: "inherit" }}>
                  Sold this week
                </h3>
                <ul className="grid gap-1">
                  {board.sold.map((l) => (
                    <li key={l.id} className="flex items-baseline gap-2 border-b py-2 text-[14px]" style={{ borderColor: RULE }}>
                      <span className="min-w-0 flex-1 truncate">
                        {(l.qty ?? 1) > 1 ? `${l.qty} × ` : ""}
                        {STYLE_ITEMS.find((x) => x.item === l.item)?.name ?? itemLabel(l.item ?? "")} <span style={{ color: MUTED }}>to {l.soldTo}</span>
                      </span>
                      <b className="shrink-0">${l.price.toLocaleString()}</b>
                    </li>
                  ))}
                </ul>
              </section>
            ) : null}
          </>
        )}
      </div>

      {note ? (
        <p role="status" className="pointer-events-none fixed inset-x-6 bottom-[max(1.5rem,env(safe-area-inset-bottom))] z-[71] rounded-xl px-4 py-3 text-center text-sm font-medium shadow-lg" style={{ background: BOG, color: "#f2f6ec" }}>
          {note}
        </p>
      ) : null}
      {listing ? (
        <ListSheet
          thing={listing}
          onClose={() => setListing(null)}
          onListed={async (msg) => {
            setListing(null);
            setNote(msg);
            setTab("listings");
            await Promise.all([refreshBoard(), refreshBag(), loadWallet()]);
          }}
        />
      ) : null}
    </div>
  );
}

/** A bag item's name without its kind ("bait:Pasty" → "Pasty (cooked)"). */
function itemLabel(item: string) {
  const [kind, ...rest] = item.split(":");
  const name = rest.join(":");
  if (kind === "bait") return `${name} (cooked)`;
  if (kind === "ing") return name.replace(/^./, (c) => c.toUpperCase());
  if (kind === "gear") return name.replace(/-/g, " ").replace(/^./, (c) => c.toUpperCase());
  return name;
}

/** List it: how many, and your price (with what the town usually pays). */
function ListSheet({ thing, onClose, onListed }: { thing: Thing; onClose: () => void; onListed: (msg: string) => void }) {
  useBackClose(onClose);
  const [n, setN] = useState(1);
  const fairEach = thing.group === "Pet goods" ? Math.round(thing.each / 0.85 * 0.8) : Math.max(1, Math.round(thing.each * TOWN_X));
  const [price, setPrice] = useState(String(fairEach));
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  useEffect(() => setPrice(String(fairEach * n)), [n, fairEach]);
  const asked = Math.round(Number(price));
  const go = async () => {
    setBusy(true);
    setErr(null);
    try {
      const { listGoods } = await import("@/lib/bounty");
      useWallet.getState().set(await listGoods({ data: { item: thing.item, n, price: asked } }));
      sfx.tap();
      onListed(`Listed ${n > 1 ? `${n} × ` : ""}${thing.name} for $${asked}. The town looks every hour.`);
    } catch (e) {
      setErr(e instanceof Error ? e.message : "That didn’t list.");
    } finally {
      setBusy(false);
    }
  };
  return (
    <div className="fixed inset-0 z-[72] flex flex-col justify-end bg-black/40" onClick={onClose}>
      <section role="dialog" aria-label={`List ${thing.name}`} onClick={(e) => e.stopPropagation()} className="rounded-t-[24px] px-5 pt-4 pb-[max(1.5rem,env(safe-area-inset-bottom))]" style={{ background: SCREEN, color: INK }}>
        <div className="mx-auto mb-3 h-1.5 w-10 rounded-full" style={{ background: RULE }} />
        <h3 className="text-[21px] font-extrabold" style={{ fontFamily: "inherit" }}>List {thing.name}</h3>
        <p className="mt-0.5 text-[13px]" style={{ color: MUTED }}>
          The town pays about ${fairEach} each. Price it there or under and it usually goes within a few hours; higher and it may only get offers.
        </p>
        <div className="mt-4 flex items-center justify-between gap-3">
          <span className="text-[15px] font-bold">How many</span>
          <div className="flex items-center gap-3">
            <button type="button" aria-label="One fewer" disabled={n <= 1} onClick={() => setN(n - 1)} className="grid size-10 place-items-center rounded-full disabled:opacity-40" style={{ background: "#e3ecd6" }}>
              <Minus className="size-4" aria-hidden />
            </button>
            <span className="w-8 text-center text-[18px] font-extrabold tabular-nums">{n}</span>
            <button type="button" aria-label="One more" disabled={n >= Math.min(50, thing.n)} onClick={() => setN(n + 1)} className="grid size-10 place-items-center rounded-full disabled:opacity-40" style={{ background: "#e3ecd6" }}>
              <Plus className="size-4" aria-hidden />
            </button>
          </div>
        </div>
        <label className="mt-3 flex items-center justify-between gap-3">
          <span className="text-[15px] font-bold">Your price</span>
          <span className="flex h-11 w-36 items-center rounded-full bg-white px-4" style={{ boxShadow: `inset 0 0 0 1.5px ${RULE}` }}>
            <span className="text-[16px] font-bold" style={{ color: MUTED }}>
              $
            </span>
            <input inputMode="numeric" aria-label="Your price" value={price} onChange={(e) => setPrice(e.target.value.replace(/[^0-9]/g, ""))} className="min-w-0 flex-1 bg-transparent pl-1 text-[17px] font-extrabold outline-none" />
          </span>
        </label>
        {err ? <p className="mt-2 text-[13px] text-[#a3402e]">{err}</p> : null}
        <button type="button" disabled={busy || !(asked >= 1)} onClick={() => void go()} className="mt-4 h-12 w-full rounded-full text-[16px] font-extrabold text-white disabled:opacity-45" style={{ background: POND }}>
          {busy ? "Listing…" : `List ${n > 1 ? `${n} ` : ""}for $${asked || 0}`}
        </button>
      </section>
    </div>
  );
}
