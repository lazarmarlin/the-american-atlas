/**
 * The Exchange (Basecamp → Money): the hunt's stock market. Every price comes from the clock
 * (exchange.ts), so it moves through the day and is the same on every phone. Your gear, food and
 * the things you build sell here at the live price.
 */
import { useEffect, useMemo, useState } from "react";
import { bureauNotice, loadDemand, loadPortfolio, loadSales, loadTax, useExchange } from "@/lib/exchange-store";
import { askCents, bidCents, MAX_SHARES, TAX_OFFICIAL, TAX_TERM_DAYS } from "@/lib/stocks";
import { createPortal } from "react-dom";
import { Minus, Plus, X } from "lucide-react";
import {
  fieldIndexAt,
  fieldIndexPrev,
  fieldIntraday,
  fiveDay,
  goodOf,
  headlines,
  history,
  intraday,
  marketMinute,
  marketOpen,
  OPEN_MIN,
  priceAt,
  quote,
  SECTOR_NAMES,
  PERK_TIERS,
  perkText,
  saleLimit,
  sellValue,
  tierOf,
  tickerBySym,
  TICKERS,
  yearRange,
  type Crafted,
  type Quote,
  type Sector,
} from "@/lib/exchange";
import { GEAR_GLYPHS, GEAR_NAMES, type GearKind } from "@/lib/hunt-supplies";
import { INGREDIENT_GLYPHS, INGREDIENT_NAMES, type Ingredient } from "@/lib/hunt-recipes";
import { useWallet } from "@/lib/hunt-wallet";
import { useGadgets } from "@/lib/hunt-gadgets";
import { useTrailCams } from "@/lib/trail-cams";
import { useBackClose } from "@/lib/sheet-back";
import type { HuntBag } from "@/lib/hunt";

const UP = "#4caf6e";
const DOWN = "#e2553f";
const usd = (n: number) => `$${n.toFixed(2)}`;
const pctText = (p: number) => `${p >= 0 ? "+" : "−"}${Math.abs(p).toFixed(2)}%`;
const big = (n: number) => (n >= 1e9 ? `${(n / 1e9).toFixed(2)}B` : n >= 1e6 ? `${(n / 1e6).toFixed(2)}M` : n >= 1e3 ? `${(n / 1e3).toFixed(1)}K` : String(Math.round(n)));
const CRAFT_NAMES: Record<Crafted, [string, string]> = { lens: ["Clear lens", "🔍"], radar: ["Cryptid radar", "📡"], rig: ["Trail cam rig", "📹"] };

/** A re-render every few seconds, so prices move while you watch. */
export function useNow(ms = 10_000) {
  const [now, setNow] = useState(() => Date.now());
  // The players' pushes on prices: fetched once a day; prices redraw when they arrive.
  const version = useExchange((s) => s.version);
  useEffect(() => {
    void loadDemand();
  }, []);
  useEffect(() => {
    setNow(Date.now());
  }, [version]);
  useEffect(() => {
    // Nothing to redraw (or fetch on the next tick) with the app in the background.
    const t = window.setInterval(() => document.visibilityState !== "hidden" && setNow(Date.now()), ms);
    const onShow = () => document.visibilityState === "visible" && setNow(Date.now());
    document.addEventListener("visibilitychange", onShow);
    return () => {
      window.clearInterval(t);
      document.removeEventListener("visibilitychange", onShow);
    };
  }, [ms]);
  return now;
}

function clockText(now: number) {
  const m = marketMinute(now);
  const h = Math.floor(m / 60);
  return `${((h + 11) % 12) + 1}:${String(m % 60).padStart(2, "0")} ${h < 12 ? "AM" : "PM"} ET`;
}

function Spark({ values, up, w = 64, h = 22, base }: { values: number[]; up: boolean; w?: number; h?: number; base?: number }) {
  if (values.length < 2) return <svg width={w} height={h} aria-hidden className="shrink-0" />;
  const lo = Math.min(...values, base ?? Infinity);
  const hi = Math.max(...values, base ?? -Infinity);
  const y = (v: number) => h - 2 - ((v - lo) / Math.max(1e-9, hi - lo)) * (h - 4);
  const pts = values.map((v, i) => `${((i / (values.length - 1)) * w).toFixed(1)},${y(v).toFixed(1)}`).join(" ");
  return (
    <svg width={w} height={h} viewBox={`0 0 ${w} ${h}`} aria-hidden className="shrink-0">
      {base != null ? <line x1="0" x2={w} y1={y(base)} y2={y(base)} stroke="currentColor" strokeDasharray="2 2" className="text-faint" strokeWidth="1" /> : null}
      <polyline points={pts} fill="none" stroke={up ? UP : DOWN} strokeWidth="1.5" strokeLinejoin="round" />
    </svg>
  );
}

function Change({ q, solid }: { q: Pick<Quote, "pct">; solid?: boolean }) {
  const up = q.pct >= 0;
  return solid ? (
    <span className="inline-block min-w-[4.5rem] rounded-md px-1.5 py-0.5 text-right text-[13px] font-semibold text-white tabular-nums" style={{ background: up ? UP : DOWN }}>
      {pctText(q.pct)}
    </span>
  ) : (
    <span className="tabular-nums" style={{ color: up ? UP : DOWN }}>
      {up ? "▲" : "▼"} {pctText(q.pct)}
    </span>
  );
}

// --- What you hold: bag gear and food, and the things you've built.

export type Holding = { item: string; name: string; emoji: string; n: number; sym: string; each: number; /** How many more you can sell today. */ left: number };

export function useHoldings(bag: HuntBag | null, now: number): Holding[] {
  const gadgets = useGadgets();
  const cams = useTrailCams();
  const sales = useExchange((s) => s.sales);
  useEffect(() => {
    void loadSales();
  }, []);
  return useMemo(() => {
    const out: Holding[] = [];
    const add = (item: string, name: string, emoji: string, n: number) => {
      const g = goodOf(item);
      const each = sellValue(item, now);
      const left = Math.max(0, saleLimit(item, sales?.yesterday[item] ?? 0, now) - (sales?.today[item] ?? 0));
      if (g && each != null && n > 0) out.push({ item, name, emoji, n, sym: g.sym, each, left });
    };
    for (const [k, n] of Object.entries(bag?.gear ?? {})) add(`gear:${k}`, GEAR_NAMES[k as GearKind], GEAR_GLYPHS[k as GearKind], n ?? 0);
    for (const [k, n] of Object.entries(bag?.ingredients ?? {})) add(`ing:${k}`, INGREDIENT_NAMES[k as Ingredient], INGREDIENT_GLYPHS[k as Ingredient], n ?? 0);
    for (const [k, n] of Object.entries(bag?.specials ?? {})) add(`spec:${k}`, k, "⭐", n);
    for (const [k, n] of Object.entries(bag?.bait ?? {})) add(`bait:${k}`, `${k} (cooked)`, "🍲", n);
    add("craft:lens", CRAFT_NAMES.lens[0], CRAFT_NAMES.lens[1], gadgets?.lens.ready ?? 0);
    add("craft:radar", CRAFT_NAMES.radar[0], CRAFT_NAMES.radar[1], gadgets?.radar.ready ?? 0);
    add("craft:rig", CRAFT_NAMES.rig[0], CRAFT_NAMES.rig[1], cams?.ready ?? 0);
    return out.sort((a, b) => b.each * b.n - a.each * a.n);
  }, [bag, gadgets, cams, now, sales]);
}

async function sell(h: Holding, n: number): Promise<{ paid: number; bag?: HuntBag }> {
  const bounty = await import("@/lib/bounty");
  if (h.item.startsWith("craft:")) {
    const kind = h.item.slice(6) as Crafted;
    const g = await import("@/lib/hunt-gadgets");
    const c = await import("@/lib/trail-cams");
    let paid = 0;
    for (let i = 0; i < n; i++) {
      const took = kind === "rig" ? await c.takeReadyCam() : await g.takeGadget(kind);
      if (!took) break;
      try {
        const res = await bounty.sellCrafted({ data: { kind } });
        useWallet.getState().set(res.wallet);
        paid += res.paid;
      } catch (err) {
        if (kind === "rig") await c.returnReadyCam();
        else await g.returnGadget(kind);
        if (!paid || bureauNotice(err)) throw err;
        break;
      }
    }
    void loadSales();
    return { paid };
  }
  const res = await bounty.sellGoods({ data: { item: h.item, n } });
  useWallet.getState().set(res.wallet);
  void loadSales();
  const { huntBag } = await import("@/lib/hunt");
  return { paid: res.paid, bag: await huntBag() };
}

function SellRow({ h, onSold, busy, setBusy }: { h: Holding; onSold: (msg: string, bag?: HuntBag) => void; busy: boolean; setBusy: (b: boolean) => void }) {
  const go = async (n: number) => {
    setBusy(true);
    try {
      const res = await sell(h, n);
      onSold(`Sold ${n > 1 ? `${n} × ` : ""}${h.name} for $${res.paid}.`, res.bag);
    } catch (err) {
      const notice = bureauNotice(err);
      if (notice) {
        useExchange.getState().setNotice(notice);
        void loadSales();
        onSold("");
      } else onSold(err instanceof Error ? err.message : "The Exchange didn't take it.");
    } finally {
      setBusy(false);
    }
  };
  return (
    <li className="flex min-w-0 items-center gap-2 py-1.5">
      <span className="w-6 shrink-0 text-center text-lg" aria-hidden>
        {h.emoji}
      </span>
      <span className="min-w-0 flex-1">
        <span className="block truncate text-[14px]">
          {h.name} <span className="text-muted">× {h.n}</span>
        </span>
        <span className="block text-xs text-muted">
          ${h.each} each · {h.sym} · {h.left ? `${h.left} more today` : <span className="text-accent">limit reached today</span>}
        </span>
      </span>
      <button type="button" disabled={busy} onClick={() => void go(1)} className="h-9 shrink-0 rounded-full border border-line px-3 text-[13px] disabled:opacity-50">
        Sell ${h.each}
      </button>
      {h.n > 1 && h.left > 1 ? (
        <button type="button" disabled={busy} onClick={() => void go(Math.min(50, h.n, h.left))} className="h-9 shrink-0 rounded-full bg-accent px-3 text-[13px] font-medium text-accent-ink disabled:opacity-50">
          {h.left < h.n ? `${Math.min(50, h.left)} for` : "All"} ${h.each * Math.min(50, h.n, h.left)}
        </button>
      ) : null}
    </li>
  );
}

// --- The board.

export function Exchange({ bag, onBag }: { bag: HuntBag | null; onBag?: (bag: HuntBag) => void }) {
  const now = useNow();
  const [sector, setSector] = useState<Sector | "all" | "yours">("all");
  const [open, setOpen] = useState<string | null>(null);
  const [note, setNote] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const holdings = useHoldings(bag, now);
  const worth = holdings.reduce((a, h) => a + h.each * h.n, 0);
  const portfolio = useExchange((s) => s.portfolio);
  useEffect(() => {
    void loadPortfolio();
    void loadTax();
  }, []);
  const stocks = (portfolio?.holdings ?? []).filter((h) => tickerBySym.has(h.sym));
  const stockWorth = stocks.reduce((a, h) => a + priceAt(tickerBySym.get(h.sym)!, now) * h.shares, 0);
  const fld = fieldIndexAt(now);
  const fldPrev = fieldIndexPrev(now);
  const news = headlines(now);
  const isOpen = marketOpen(now);
  const quotes = TICKERS.filter((t) => sector === "all" || sector === "yours" || t.sector === sector).map((t) => quote(t, now));
  const heldSyms = new Set([...holdings.map((h) => h.sym), ...stocks.map((h) => h.sym)]);
  const rows = sector === "yours" ? quotes.filter((q) => heldSyms.has(q.t.sym)) : quotes;
  const onSold = (msg: string, next?: HuntBag) => {
    setNote(msg);
    if (next) onBag?.(next);
  };
  return (
    <div className="min-w-0 rounded-card border border-line bg-surface p-3">
      <div className="flex min-w-0 items-start justify-between gap-3">
        <div className="min-w-0 flex-1">
          <p className="text-xs font-semibold tracking-wide text-muted uppercase">The Exchange · Field Index</p>
          <p className="mt-1 font-serif text-2xl tabular-nums">
            {fld.toFixed(2)} <span className="font-sans text-sm"><Change q={{ pct: (fld / fldPrev - 1) * 100 }} /></span>
          </p>
          <p className="text-xs text-muted">
            <span className="mr-1 inline-block size-2 rounded-full align-middle" style={{ background: isOpen ? UP : "#888" }} />
            {isOpen ? `Open · ${clockText(now)}` : `Closed · opens ${OPEN_MIN / 60} AM ET`}
          </p>
        </div>
        <Spark values={fieldIntraday(now)} up={fld >= fldPrev} base={fldPrev} w={92} h={40} />
      </div>
      {news.length ? <NewsTape news={news.slice(0, 4)} /> : null}
      <div className="-mx-1 mt-3 flex gap-1.5 overflow-x-auto px-1 pb-1" role="tablist" aria-label="Sector">
        {(["all", "gear", "brands", "food", "film", "pets", "yours"] as const).map((s) => (
          <button key={s} type="button" role="tab" aria-selected={sector === s} onClick={() => setSector(s)} className={"h-8 shrink-0 rounded-full px-3 text-[13px] " + (sector === s ? "bg-ink font-medium text-bg" : "border border-line text-muted")}>
            {s === "all" ? "All" : s === "yours" ? `Yours${holdings.length + stocks.length ? ` · ${holdings.length + stocks.length}` : ""}` : SECTOR_NAMES[s]}
          </button>
        ))}
      </div>
      {sector === "yours" && stocks.length ? (
        <div className="mt-2">
          <p className="text-sm">
            Your stocks are worth <b>{usd(stockWorth)}</b>
            {(() => {
              const spent = stocks.reduce((a, h) => a + h.spent, 0);
              const gain = stockWorth - spent;
              return spent ? (
                <span style={{ color: gain >= 0 ? UP : DOWN }}>
                  {" "}
                  ({gain >= 0 ? "+" : "−"}${Math.abs(gain).toFixed(2)})
                </span>
              ) : null;
            })()}
            .
          </p>
          <ul className="mt-1 divide-y divide-line">
            {stocks.map((h) => {
              const t = tickerBySym.get(h.sym)!;
              const value = priceAt(t, now) * h.shares;
              const gain = value - h.spent;
              return (
                <li key={h.sym}>
                  <button type="button" onClick={() => setOpen(h.sym)} className="flex w-full min-w-0 items-center gap-2 py-1.5 text-left">
                    <span className="w-12 shrink-0 font-mono text-[14px] font-semibold">{h.sym}</span>
                    <span className="min-w-0 flex-1 truncate text-[13px] text-muted">
                      {h.shares} share{h.shares > 1 ? "s" : ""}
                    </span>
                    <span className="shrink-0 text-right text-[13px] tabular-nums">
                      {usd(value)}
                      <span className="block text-[11px]" style={{ color: gain >= 0 ? UP : DOWN }}>
                        {gain >= 0 ? "+" : "−"}${Math.abs(gain).toFixed(2)}
                      </span>
                    </span>
                  </button>
                </li>
              );
            })}
          </ul>
        </div>
      ) : null}
      {sector === "yours" ? (
        <div className="mt-2">
          {holdings.length ? (
            <>
              <p className="text-sm">
                Your goods are worth <b>${worth}</b> at the bid.
              </p>
              <ul className="mt-1 divide-y divide-line">
                {holdings.map((h) => (
                  <SellRow key={h.item} h={h} onSold={onSold} busy={busy} setBusy={setBusy} />
                ))}
              </ul>
            </>
          ) : (
            <p className="text-sm text-muted">{stocks.length ? "No goods to sell right now." : "Nothing here yet. Buy shares from any ticker's page; gear and food you pick up, bait you cook and things you build sell here too."}</p>
          )}
        </div>
      ) : null}
      {note ? <p className="mt-2 text-xs text-muted">{note}</p> : null}
      <ul className="mt-2 divide-y divide-line" aria-label="Tickers">
        {rows.map((q) => (
          <li key={q.t.sym}>
            <button type="button" onClick={() => setOpen(q.t.sym)} className="flex w-full min-w-0 items-center gap-2 py-2 text-left">
              <span className="min-w-0 flex-1">
                <span className="block font-mono text-[14px] font-semibold">{q.t.sym}</span>
                <span className="block truncate text-xs text-muted">{q.t.name}</span>
              </span>
              <Spark values={intraday(q.t, now, 20)} up={q.pct >= 0} base={q.prevClose} />
              <span className="w-[4.5rem] shrink-0 text-right text-[14px] tabular-nums">{usd(q.price)}</span>
              <Change q={q} solid />
            </button>
          </li>
        ))}
      </ul>
      <p className="mt-2 text-[11px] leading-snug text-faint">Prices move all day and are the same for everyone. Goods sell at the bid, a little under the price. Film here is the film counter's price.</p>
      {open ? <TickerSheet sym={open} holdings={holdings} onSold={onSold} onClose={() => setOpen(null)} /> : null}
      <BureauNotice />
    </div>
  );
}

/** The wealth tax: a quick fortune on the Exchange, and a newly elected official who noticed. Shown on every Money screen. */
export function WealthTax() {
  const tax = useExchange((s) => s.tax);
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState<string | null>(null);
  if (!tax || (tax.state !== "due" && !done)) return null;
  const decide = async (pay: boolean) => {
    setBusy(true);
    try {
      const st = await import("@/lib/stocks");
      if (pay) {
        const r = await st.payTax();
        setDone(`Paid $${r.paid}. ${TAX_OFFICIAL.title} ${TAX_OFFICIAL.name} thanks you for your contribution to the common good.`);
        useExchange.setState({ tax: null });
      } else {
        const t = await st.waitOutTax();
        useExchange.setState({ tax: t });
        setDone(`You're waiting it out. Trading's frozen until ${t?.until ? new Date(t.until).toLocaleString("en-US", { weekday: "long", hour: "numeric", minute: "2-digit" }) : "the term ends"}.`);
      }
      const { loadWallet } = await import("@/lib/hunt-wallet");
      void loadWallet();
    } catch (e) {
      setDone(e instanceof Error ? e.message : "Something went wrong at City Hall.");
    } finally {
      setBusy(false);
    }
  };
  return createPortal(
    <div role="dialog" aria-label="Wealth tax" className="journal hollow-paper fixed inset-0 z-[90] grid place-items-center bg-black/60 p-5">
      <div className="w-full max-w-sm overflow-hidden rounded-card border border-line bg-surface shadow-2xl">
        <div className="bg-[#9b2a1e] px-4 py-2 text-center text-[12px] font-black tracking-[0.2em] text-white uppercase">Breaking news</div>
        <div className="p-5">
          {done ? (
            <>
              <p className="text-[15px] leading-snug">{done}</p>
              <button type="button" onClick={() => setDone(null)} className="mt-4 h-11 w-full rounded-full bg-accent text-sm font-semibold text-accent-ink">
                Okay
              </button>
            </>
          ) : (
            <>
              <p className="font-serif text-2xl leading-tight">
                {TAX_OFFICIAL.name} of {TAX_OFFICIAL.party} wins the special election
              </p>
              <p className="mt-2 text-[14px] leading-snug text-muted">
                Her first act as {TAX_OFFICIAL.title}: a <b className="text-ink">50% wealth tax</b> on anyone who got rich quick on the Exchange. You made ${tax.gains} in a day. Folks noticed.
              </p>
              <p className="mt-3 text-[15px]">
                You owe <b>${tax.due}</b>, half your cash.
              </p>
              <div className="mt-4 grid gap-2">
                <button type="button" disabled={busy} onClick={() => void decide(true)} className="h-11 rounded-full bg-accent text-sm font-semibold text-accent-ink disabled:opacity-50">
                  Pay ${tax.due}
                </button>
                <button type="button" disabled={busy} onClick={() => void decide(false)} className="h-11 rounded-full border border-line text-sm disabled:opacity-50">
                  Wait out her term ({TAX_TERM_DAYS} days, no trading)
                </button>
              </div>
            </>
          )}
        </div>
      </div>
    </div>,
    document.body,
  );
}

/** The Federal Bureau of Resale Oversight's notice: you've sold your limit of something today. */
function BureauNotice() {
  const notice = useExchange((s) => s.notice);
  const close = () => useExchange.getState().setNotice(null);
  if (!notice) return null;
  const name = itemName(notice.item);
  const no = 10000 + Math.floor((Date.now() / 1000) % 89999);
  return createPortal(
    <div role="dialog" aria-label="Federal Bureau of Resale Oversight" className="journal hollow-paper fixed inset-0 z-[90] grid place-items-center bg-black/60 p-5" onClick={close}>
      <div className="relative w-full max-w-sm rotate-[-0.6deg] rounded-sm border-2 border-[#3a2f1e] bg-[#efe6cf] p-5 text-[#2a2216] shadow-2xl" onClick={(e) => e.stopPropagation()} style={{ fontFamily: "ui-serif, Georgia, serif" }}>
        <p className="text-center text-[10px] font-bold tracking-[0.25em] uppercase">Federal Bureau of Resale Oversight</p>
        <p className="text-center text-[10px] tracking-[0.15em] uppercase opacity-70">Division of Suspicious Surplus · Form 27-B</p>
        <hr className="my-3 border-[#3a2f1e]/50" />
        <p className="text-lg leading-snug font-bold">NOTICE OF EXCESSIVE {name.toUpperCase()} LIQUIDATION</p>
        <p className="mt-2 text-[14px] leading-snug">
          Our records show you have sold <b>{notice.sold}</b> {name.toLowerCase()}
          {notice.sold === 1 ? "" : " units"} today, meeting your personal daily allowance of <b>{notice.limit}</b>. Further sales of this item are suspended until tomorrow, pending review of where exactly you are getting all of these.
        </p>
        <p className="mt-2 text-[12px] leading-snug opacity-80">Allowances are set each day by the item's going price, how its stock is trading, and how much you unloaded yesterday. The Bureau thanks you for your cooperation, and is watching.</p>
        <div className="mt-4 flex items-end justify-between gap-3">
          <p className="text-[10px] opacity-60">Case no. {no}</p>
          <span className="rotate-[-8deg] rounded border-2 border-[#9b2a1e] px-2 py-0.5 text-[13px] font-black tracking-widest text-[#9b2a1e] uppercase">Denied</span>
        </div>
        <button type="button" onClick={close} className="mt-4 h-11 w-full rounded-sm bg-[#2a2216] text-[14px] font-semibold text-[#efe6cf]">
          Understood
        </button>
      </div>
    </div>,
    document.body,
  );
}

function itemName(item: string) {
  const [kind, ...rest] = item.split(":");
  const k = rest.join(":");
  if (kind === "craft") return CRAFT_NAMES[k as Crafted]?.[0] ?? k;
  if (kind === "gear") return GEAR_NAMES[k as GearKind] ?? k;
  if (kind === "ing") return INGREDIENT_NAMES[k as Ingredient] ?? k;
  return kind === "bait" ? `${k} (cooked)` : k;
}

function NewsTape({ news }: { news: ReturnType<typeof headlines> }) {
  const line = news.map((n) => `${n.up ? "▲" : "▼"} ${n.sym}: ${n.text}`).join("     •     ");
  return (
    <div className="mt-3 overflow-hidden rounded-md bg-elevated py-1.5 text-[12px]" aria-label="Market news">
      <style>{`@keyframes ex-tape{from{transform:translateX(0)}to{transform:translateX(-50%)}}@media (prefers-reduced-motion: reduce){.ex-tape{animation:none!important}}`}</style>
      <div className="ex-tape flex w-max whitespace-nowrap" style={{ animation: `ex-tape ${Math.max(20, line.length / 5)}s linear infinite` }}>
        <span className="px-3">{line}</span>
        <span className="px-3" aria-hidden>
          {line}
        </span>
      </div>
    </div>
  );
}

// --- One ticker, up close.

const RANGES = [
  ["1D", 0],
  ["5D", 5],
  ["1M", 30],
  ["6M", 182],
  ["1Y", 365],
] as const;

function Chart({ values, base, up }: { values: number[]; base?: number; up: boolean }) {
  const w = 340;
  const h = 170;
  if (values.length < 2) return <div className="grid h-[170px] place-items-center text-sm text-muted">Pre-market: trading opens at 6 AM ET.</div>;
  const lo = Math.min(...values, base ?? Infinity);
  const hi = Math.max(...values, base ?? -Infinity);
  const pad = (hi - lo) * 0.08 || 1;
  const y = (v: number) => h - 4 - ((v - (lo - pad)) / (hi - lo + 2 * pad)) * (h - 8);
  const pts = values.map((v, i) => `${((i / (values.length - 1)) * w).toFixed(1)},${y(v).toFixed(1)}`);
  const color = up ? UP : DOWN;
  return (
    <svg viewBox={`0 0 ${w} ${h}`} className="h-[170px] w-full" role="img" aria-label={`Chart, ${usd(values[0]!)} to ${usd(values.at(-1)!)}`}>
      <defs>
        <linearGradient id="ex-fill" x1="0" x2="0" y1="0" y2="1">
          <stop offset="0" stopColor={color} stopOpacity="0.28" />
          <stop offset="1" stopColor={color} stopOpacity="0" />
        </linearGradient>
      </defs>
      {[0.25, 0.5, 0.75].map((f) => (
        <line key={f} x1="0" x2={w} y1={h * f} y2={h * f} stroke="currentColor" className="text-line" strokeWidth="0.5" />
      ))}
      {base != null ? <line x1="0" x2={w} y1={y(base)} y2={y(base)} stroke="currentColor" strokeDasharray="3 3" className="text-faint" strokeWidth="1" /> : null}
      <polygon points={`0,${h} ${pts.join(" ")} ${w},${h}`} fill="url(#ex-fill)" />
      <polyline points={pts.join(" ")} fill="none" stroke={color} strokeWidth="2" strokeLinejoin="round" />
      <circle cx={w} cy={y(values.at(-1)!)} r="3.5" fill={color} />
    </svg>
  );
}

export function TickerSheet({ sym, holdings, onSold, onClose }: { sym: string; holdings: Holding[]; onSold: (msg: string, bag?: HuntBag) => void; onClose: () => void }) {
  useBackClose(onClose);
  const now = useNow(5_000);
  const t = tickerBySym.get(sym)!;
  const [range, setRange] = useState<(typeof RANGES)[number][0]>("1D");
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState<string | null>(null);
  const q = quote(t, now);
  const days = RANGES.find((r) => r[0] === range)![1];
  const values = range === "1D" ? intraday(t, now, 5) : range === "5D" ? fiveDay(t, now) : history(t, days, now);
  const first = range === "1D" ? q.prevClose : values[0]!;
  const rangeUp = q.price >= first;
  const yr = yearRange(t, now);
  const mine = holdings.filter((h) => h.sym === sym);
  const news = headlines(now).filter((n) => n.sym === sym);
  const stats: [string, string][] = [
    ["Open", q.open != null ? usd(q.open) : "—"],
    ["Prev close", usd(q.prevClose)],
    ["Day high", usd(q.high)],
    ["Day low", usd(q.low)],
    ["Volume", big(q.volume)],
    ["Mkt cap", `$${big(q.price * t.shares * 1e6)}`],
    ["52-wk high", usd(yr.high)],
    ["52-wk low", usd(yr.low)],
    ["Beta", t.beta.toFixed(2)],
    ["Sector", SECTOR_NAMES[t.sector]],
  ];
  return createPortal(
    <div role="dialog" aria-label={`${t.sym} ${t.name}`} className="journal hollow-paper fixed inset-0 z-[82] flex flex-col overflow-x-hidden overflow-y-auto journal-screen bg-bg text-ink">
      <div className="safe-top flex items-center gap-3 border-b border-line px-4 py-3">
        <div className="min-w-0 flex-1">
          <h2 className="font-mono text-xl font-semibold">{t.sym}</h2>
          <p className="truncate text-sm text-muted">{t.name}</p>
        </div>
        <button type="button" aria-label="Close" onClick={onClose} className="grid size-10 place-items-center rounded-full border border-line">
          <X className="size-5" />
        </button>
      </div>
      <div className="mx-auto w-full max-w-md px-4 pb-10">
        <p className="mt-4 font-serif text-4xl tabular-nums">{usd(q.price)}</p>
        <p className="mt-1 text-sm">
          <span style={{ color: q.pct >= 0 ? UP : DOWN }} className="tabular-nums">
            {q.change >= 0 ? "+" : "−"}${Math.abs(q.change).toFixed(2)} ({pctText(q.pct)})
          </span>{" "}
          <span className="text-muted">today · {q.open_ ? clockText(now) : "at the close"}</span>
        </p>
        <div className="mt-3">
          <Chart values={values} base={range === "1D" ? q.prevClose : undefined} up={rangeUp} />
        </div>
        <div className="mt-1 flex gap-1" role="tablist" aria-label="Range">
          {RANGES.map(([r]) => (
            <button key={r} type="button" role="tab" aria-selected={range === r} onClick={() => setRange(r)} className={"h-8 flex-1 rounded-full text-[13px] " + (range === r ? "bg-ink font-medium text-bg" : "text-muted")}>
              {r}
            </button>
          ))}
        </div>
        <TradePanel sym={sym} price={q.price} open={q.open_} />
        {mine.length ? (
          <section className="mt-5 rounded-card border border-line bg-surface p-3">
            <p className="text-xs font-semibold tracking-wide text-muted uppercase">You hold</p>
            <ul className="mt-1 divide-y divide-line">
              {mine.map((h) => (
                <SellRow
                  key={h.item}
                  h={h}
                  busy={busy}
                  setBusy={setBusy}
                  onSold={(msg, bag) => {
                    setNote(msg);
                    onSold(msg, bag);
                  }}
                />
              ))}
            </ul>
            {note ? <p className="mt-1 text-xs text-muted">{note}</p> : null}
          </section>
        ) : null}
        <dl className="mt-5 grid grid-cols-2 gap-x-6 gap-y-2 text-sm">
          {stats.map(([k, v]) => (
            <div key={k} className="flex min-w-0 justify-between gap-2 border-b border-line pb-1.5">
              <dt className="text-muted">{k}</dt>
              <dd className="truncate tabular-nums">{v}</dd>
            </div>
          ))}
        </dl>
        <section className="mt-5">
          <p className="text-xs font-semibold tracking-wide text-muted uppercase">About</p>
          <p className="mt-1 text-sm">{t.about}</p>
        </section>
        {news.length ? (
          <section className="mt-5">
            <p className="text-xs font-semibold tracking-wide text-muted uppercase">News today</p>
            <ul className="mt-1 grid gap-2">
              {news.map((n) => (
                <li key={n.at} className="text-sm">
                  <span className="text-xs text-muted">{clockText(n.at)} · </span>
                  {n.text}
                </li>
              ))}
            </ul>
          </section>
        ) : null}
      </div>
    </div>,
    document.body,
  );
}

/** Buy and sell shares, right on the ticker's page. */
export function TradePanel({ sym, price, open }: { sym: string; price: number; open: boolean }) {
  const portfolio = useExchange((s) => s.portfolio);
  const tax = useExchange((s) => s.tax);
  // To the cent: whole dollars plus pennies from trading.
  const cash = useWallet((s) => (s.wallet ? s.wallet.cash + (s.wallet.cents ?? 0) / 100 : null)) ?? portfolio?.cash ?? 0;
  const [n, setN] = useState(1);
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState<string | null>(null);
  useEffect(() => {
    void loadPortfolio();
  }, []);
  if (sym === "FILM")
    return <p className="mt-5 rounded-card border border-line bg-surface p-3 text-sm text-muted">Film isn't traded as shares: buy and sell rolls at the film counter (Money & markets).</p>;
  const mine = portfolio?.holdings.find((h) => h.sym === sym);
  const owned = mine?.shares ?? 0;
  const frozen = tax?.state === "waiting" && tax.until ? `${TAX_OFFICIAL.title} ${TAX_OFFICIAL.name} is in office until ${new Date(tax.until).toLocaleString("en-US", { weekday: "long", hour: "numeric", minute: "2-digit" })}. Your trading's frozen till then.` : null;
  // Penny prices: buying costs the ask, selling pays the bid (a little under).
  const ask = askCents(price);
  const bid = bidCents(price);
  const buyCost = (ask * n) / 100;
  const sellGet = (bid * Math.min(n, Math.max(owned, 1))) / 100;
  const canAfford = Math.floor(Math.round(cash * 100) / ask);
  const value = owned * price;
  const gain = mine ? value - mine.spent : 0;
  const trade = async (side: "buy" | "sell") => {
    setBusy(true);
    setNote(null);
    try {
      const st = await import("@/lib/stocks");
      const r = side === "buy" ? await st.buyShares({ data: { sym, n } }) : await st.sellShares({ data: { sym, n: Math.min(n, owned) } });
      useExchange.getState().setPortfolio(r.portfolio);
      if (r.tax) useExchange.setState({ tax: r.tax });
      const { loadWallet } = await import("@/lib/hunt-wallet");
      void loadWallet();
      setNote(side === "buy" ? `Bought ${r.n} share${r.n > 1 ? "s" : ""} for ${usd(r.total)}.` : `Sold ${r.n} share${r.n > 1 ? "s" : ""} for ${usd(r.total)}.`);
      setN(1);
    } catch (e) {
      setNote(e instanceof Error ? e.message : "The trade didn't go through.");
    } finally {
      setBusy(false);
    }
  };
  return (
    <section className="mt-5 rounded-card border border-line bg-surface p-3" aria-label="Trade">
      <div className="flex items-baseline justify-between gap-2">
        <p className="text-xs font-semibold tracking-wide text-muted uppercase">Trade</p>
        <p className="text-xs text-muted">Cash {usd(cash)} · buy {usd(ask / 100)} · sell {usd(bid / 100)}</p>
      </div>
      {owned ? (
        <p className="mt-1 text-sm">
          You own <b>{owned}</b> share{owned > 1 ? "s" : ""}, worth {usd(value)}{" "}
          <span style={{ color: gain >= 0 ? UP : DOWN }}>
            ({gain >= 0 ? "+" : "−"}${Math.abs(gain).toFixed(2)})
          </span>
        </p>
      ) : (
        <p className="mt-1 text-sm text-muted">You don't own any {sym} yet.</p>
      )}
      <div className="mt-3 flex items-center gap-2">
        <button type="button" aria-label="Fewer" disabled={n <= 1} onClick={() => setN((v) => Math.max(1, v - 1))} className="grid size-10 place-items-center rounded-full border border-line disabled:opacity-40">
          <Minus className="size-4" />
        </button>
        <label className="min-w-0 flex-1">
          <span className="sr-only">Shares</span>
          <input
            type="number"
            inputMode="numeric"
            min={1}
            max={MAX_SHARES}
            value={n}
            onChange={(e) => setN(Math.max(1, Math.min(MAX_SHARES, Math.floor(Number(e.target.value) || 1))))}
            className="h-10 w-full rounded-lg border border-line bg-bg text-center text-base tabular-nums outline-none"
          />
        </label>
        <button type="button" aria-label="More" disabled={n >= MAX_SHARES} onClick={() => setN((v) => Math.min(MAX_SHARES, v + 1))} className="grid size-10 place-items-center rounded-full border border-line disabled:opacity-40">
          <Plus className="size-4" />
        </button>
      </div>
      <div className="mt-2 flex gap-1.5">
        {[5, 10, 25].map((k) => (
          <button key={k} type="button" onClick={() => setN(k)} className="h-7 flex-1 rounded-full border border-line text-xs">
            {k}
          </button>
        ))}
        <button type="button" disabled={canAfford < 1} onClick={() => setN(Math.max(1, Math.min(MAX_SHARES, canAfford)))} className="h-7 flex-1 rounded-full border border-line text-xs disabled:opacity-40">
          Max
        </button>
        {owned ? (
          <button type="button" onClick={() => setN(Math.min(MAX_SHARES, owned))} className="h-7 flex-1 rounded-full border border-line text-xs">
            All mine
          </button>
        ) : null}
      </div>
      <div className="mt-3 grid grid-cols-2 gap-2">
        <button type="button" disabled={!open || busy || buyCost > cash || Boolean(frozen)} onClick={() => void trade("buy")} className="h-11 rounded-full text-[14px] font-semibold text-white disabled:opacity-40" style={{ background: UP }}>
          Buy {n} · {usd(buyCost)}
        </button>
        <button type="button" disabled={!open || busy || owned < 1 || Boolean(frozen)} onClick={() => void trade("sell")} className="h-11 rounded-full text-[14px] font-semibold text-white disabled:opacity-40" style={{ background: DOWN }}>
          Sell {Math.min(n, Math.max(owned, 1))} · {usd(sellGet)}
        </button>
      </div>
      {perkText(sym, 1) ? (
        <p className="mt-3 rounded-lg bg-elevated px-2.5 py-2 text-xs">
          <b>Shareholder perk</b>
          {tierOf(owned) ? (
            <>
              : {perkText(sym, tierOf(owned))}.{tierOf(owned) < PERK_TIERS.length ? ` At ${PERK_TIERS[tierOf(owned)]} shares: ${perkText(sym, tierOf(owned) + 1)}.` : " That's the most it gives."}
            </>
          ) : (
            <>
              {" "}
              at {PERK_TIERS[0]} shares: {perkText(sym, 1)} (more at {PERK_TIERS[1]} and {PERK_TIERS[2]}).
            </>
          )}
        </p>
      ) : null}
      {frozen ? <p className="mt-2 text-xs text-accent">{frozen}</p> : null}
      <p className="mt-2 text-[11px] text-faint">{open ? "Buys pay a hair over the price and sells a hair under, to the nearest dollar. What players buy and sell today nudges tomorrow's price." : "The market's closed. Trading opens at 6 AM Eastern."}</p>
      {note ? <p className="mt-1 text-xs">{note}</p> : null}
    </section>
  );
}
