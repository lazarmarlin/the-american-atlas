/**
 * Robbin' Hood, the stocks app on your phone (a parody of the zero-commission trading apps): black
 * screen, neon gains, one big number. The Hollow Creek Exchange in your pocket. What your shares are worth and
 * how they did today, every ticker with its day so far, the movers and the news. Tap a stock to buy or sell
 * (the same trades as the ticker board at First Bank) or open its chart.
 */
import { useEffect, useMemo, useState } from "react";
import { ArrowLeft } from "lucide-react";
import { TickerSheet, TradePanel, useNow } from "@/components/hunt-exchange";
import { fieldIndexAt, fieldIndexPrev, fieldIntraday, headlines, intraday, marketOpen, OPEN_MIN, quote, SECTOR_NAMES, TICKERS, type Quote } from "@/lib/exchange";
import { loadPortfolio, useExchange } from "@/lib/exchange-store";
import { useBackClose } from "@/lib/sheet-back";
import { SheetGrab, useSwipeDown } from "@/components/sheet-grab";

const UP = "#3ddc5c";
const DOWN = "#ff5a36";
const INK = "#f2f5ef";
const MUTED = "#8d968b";
const SCREEN = "#0b0d0a";
const RULE = "#1f2520";
/** A raised dark card. */
const CARD = "#161a16";

/** Robbin' Hood's mark: a raccoon's bandit mask (the woods' own robber). */
function Mask({ size = 30 }: { size?: number }) {
  return (
    <svg viewBox="0 0 40 40" width={size} height={size} aria-hidden className="shrink-0">
      <path d="M4 17c5-6 11-6 16-2 5-4 11-4 16 2-1 6-5 9-10 8-3 0-4-2-6-2s-3 2-6 2C9 26 5 23 4 17z" fill={UP} />
      <circle cx="13" cy="18" r="3" fill={SCREEN} />
      <circle cx="27" cy="18" r="3" fill={SCREEN} />
    </svg>
  );
}

const money = (v: number) => `${v < 0 ? "−" : ""}$${Math.abs(v).toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
const signed = (v: number) => `${v >= 0 ? "+" : "−"}$${Math.abs(v).toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
const pctOf = (p: number) => `${p >= 0 ? "+" : "−"}${Math.abs(p).toFixed(2)}%`;

type View = "yours" | "all" | "movers";

export function PhoneStocks({ onBack }: { onBack: () => void }) {
  const now = useNow(15_000);
  const portfolio = useExchange((s) => s.portfolio);
  useEffect(() => void loadPortfolio(), []);
  const held = useMemo(() => new Map((portfolio?.holdings ?? []).map((h) => [h.sym, h])), [portfolio]);
  const [view, setView] = useState<View | null>(null);
  const [open, setOpen] = useState<string | null>(null);
  const [chart, setChart] = useState<string | null>(null);
  useBackClose(onBack);

  const quotes = TICKERS.map((t) => quote(t, now));
  const mine = quotes.filter((q) => held.has(q.t.sym));
  const shown = view ?? (mine.length ? "yours" : "all");
  const rows = shown === "yours" ? mine : shown === "movers" ? [...quotes].sort((a, b) => Math.abs(b.pct) - Math.abs(a.pct)).slice(0, 8) : quotes;

  // Your shares: worth now, how they did today, and against what you paid.
  const worth = mine.reduce((s, q) => s + q.price * held.get(q.t.sym)!.shares, 0);
  const today = mine.reduce((s, q) => s + q.change * held.get(q.t.sym)!.shares, 0);
  const spent = mine.reduce((s, q) => s + held.get(q.t.sym)!.spent, 0);
  const isOpen = marketOpen(now);
  // Your shares' day, point by point (the big line under the big number).
  const yourDay = useMemo(() => {
    const lines = mine.map((q) => ({ v: intraday(q.t, now), n: held.get(q.t.sym)!.shares }));
    const len = Math.min(...lines.map((l) => l.v.length), Infinity);
    return Number.isFinite(len) ? Array.from({ length: len }, (_, i) => lines.reduce((sum, l) => sum + l.v[i]! * l.n, 0)) : [];
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [now, portfolio]);
  const idx = fieldIndexAt(now);
  const idxPct = (idx / fieldIndexPrev(now) - 1) * 100;
  const news = headlines(now).slice(0, 3);
  const sel = open ? quotes.find((q) => q.t.sym === open) : null;

  return (
    <div role="dialog" aria-label="Robbin' Hood" className="fixed inset-0 z-[70] flex flex-col font-sans" style={{ background: SCREEN, color: INK }}>
      <header className="safe-top flex shrink-0 items-center gap-2.5 px-4 pt-4 pb-2">
        <Mask />
        <div className="min-w-0 flex-1">
          <h2 className="text-[19px] leading-tight font-extrabold tracking-tight" style={{ fontFamily: "inherit" }}>
            Robbin’ Hood
          </h2>
          <p className="text-[12px] font-semibold" style={{ color: isOpen ? UP : MUTED }}>
            {isOpen ? "Market open · trade from the woods" : `Market closed · opens ${OPEN_MIN / 60} AM`}
          </p>
        </div>
        <button type="button" aria-label="Close Robbin' Hood" onClick={onBack} className="grid size-10 shrink-0 place-items-center rounded-full" style={{ background: CARD, color: INK }}>
          <ArrowLeft className="size-5" aria-hidden />
        </button>
      </header>

      <div className="min-h-0 flex-1 overflow-y-auto px-4 pb-8 [scrollbar-width:none]">
        {/* Your shares. */}
        <section aria-label="Your shares" className="pt-2 pb-1">
          <p className="text-[13px]" style={{ color: MUTED }}>Investing</p>
          <p className="text-[40px] leading-tight font-extrabold tracking-tight tabular-nums">{money(worth)}</p>
          {mine.length ? (
            <div className="mt-1 flex flex-wrap gap-x-4 gap-y-0.5 text-[13px] tabular-nums">
              <span>
                <span className="opacity-70">Today </span>
                <b style={{ color: today >= 0 ? UP : DOWN }}>
                  {signed(today)} ({pctOf(worth - today > 0 ? (today / (worth - today)) * 100 : 0)})
                </b>
              </span>
              <span>
                <span className="opacity-70">All time </span>
                <b style={{ color: worth - spent >= 0 ? UP : DOWN }}>{signed(worth - spent)}</b>
              </span>
            </div>
          ) : (
            <p className="mt-1 text-[13px]" style={{ color: MUTED }}>
              No shares yet. Tap a stock to buy your first. It’s free!*
            </p>
          )}
          {mine.length ? (
            <div className="mt-2" aria-hidden>
              <Spark values={yourDay} up={today >= 0} w={340} h={110} fluid />
            </div>
          ) : null}
          <div className="mt-2 flex items-center justify-between rounded-[14px] px-3.5 py-2.5 text-[14px]" style={{ background: CARD }}>
            <span style={{ color: MUTED }}>Buying power</span>
            <b className="tabular-nums">{money(portfolio?.cash ?? 0)}</b>
          </div>
        </section>

        {/* The index. */}
        <div className="mt-3 flex items-center gap-3 rounded-[14px] px-3.5 py-2.5" style={{ background: CARD }}>
          <div className="min-w-0 flex-1">
            <p className="text-[14px] font-semibold">Hollow Creek Index</p>
            <p className="text-[12px] tabular-nums" style={{ color: MUTED }}>
              {idx.toFixed(1)}
            </p>
          </div>
          <Spark values={fieldIntraday(now)} up={idxPct >= 0} w={84} h={30} />
          <Pill pct={idxPct} />
        </div>

        {/* Yours, all, movers. */}
        <div role="tablist" aria-label="Which stocks" className="mt-4 flex rounded-full p-1" style={{ background: CARD }}>
          {(["yours", "all", "movers"] as const).map((v) => (
            <button
              key={v}
              type="button"
              role="tab"
              aria-selected={shown === v}
              onClick={() => setView(v)}
              className="h-9 flex-1 rounded-full text-[13.5px] font-semibold"
              style={shown === v ? { background: UP, color: SCREEN } : { color: MUTED }}
            >
              {v === "yours" ? `Yours${mine.length ? ` · ${mine.length}` : ""}` : v === "all" ? "All" : "Movers"}
            </button>
          ))}
        </div>

        <ul className="mt-1" aria-label="Stocks">
          {rows.length === 0 ? (
            <li className="py-6 text-center text-[14px]" style={{ color: MUTED }}>
              <p>You don't own any shares yet.</p>
              <button type="button" onClick={() => setView("all")} className="mt-3 h-11 rounded-full px-5 text-[14px] font-bold" style={{ background: UP, color: SCREEN }}>
                Browse every stock
              </button>
            </li>
          ) : null}
          {rows.map((q) => {
            const h = held.get(q.t.sym);
            return (
              <li key={q.t.sym} style={{ borderBottom: `1px solid ${RULE}` }}>
                <button
                  type="button"
                  onClick={() => setOpen(q.t.sym)}
                  aria-label={`${q.t.name}, $${q.price.toFixed(2)}, ${q.pct >= 0 ? "up" : "down"} ${Math.abs(q.pct).toFixed(1)} percent${h ? `, you own ${h.shares}` : ""}`}
                  className="flex min-h-[60px] w-full items-center gap-3 py-2 text-left"
                >
                  <span className="min-w-0 flex-1">
                    <span className="block text-[16px] leading-tight font-bold">{q.t.sym}</span>
                    <span className="block truncate text-[12.5px]" style={{ color: MUTED }}>
                      {h ? `${h.shares} share${h.shares === 1 ? "" : "s"} · ${money(h.shares * q.price)}` : q.t.name}
                    </span>
                  </span>
                  <Spark values={intraday(q.t, now)} up={q.pct >= 0} base={q.prevClose} />
                  <span className="w-[86px] shrink-0 text-right">
                    <span className="block text-[15px] font-semibold tabular-nums">{q.price.toFixed(2)}</span>
                    <Pill pct={q.pct} small />
                  </span>
                </button>
              </li>
            );
          })}
        </ul>

        {news.length ? (
          <section className="mt-6" aria-label="News">
            <h3 className="text-[18px] font-bold" style={{ fontFamily: "inherit" }}>News</h3>
            <ul className="mt-1">
              {news.map((n) => (
                <li key={`${n.at}${n.sym}`} style={{ borderBottom: `1px solid ${RULE}` }}>
                  <button type="button" onClick={() => setChart(n.sym)} className="w-full py-2.5 text-left">
                    <span className="block text-[12px] font-semibold" style={{ color: n.up ? UP : DOWN }}>
                      {n.sym} · {new Date(n.at).toLocaleTimeString([], { hour: "numeric", minute: "2-digit" })}
                    </span>
                    <span className="block text-[14px] leading-snug">{n.text}</span>
                  </button>
                </li>
              ))}
            </ul>
          </section>
        ) : null}
        <p className="mt-8 text-[11px] leading-snug" style={{ color: MUTED }}>
          *Trades are commission-free. Robbin’ Hood is paid in other ways, mostly by Bernard Pines. Past performance is no guarantee of anything, and neither is Bernard. Not a bank. Not FDIC anything. Raccoons are not licensed brokers.
        </p>
      </div>

      {sel ? <Detail q={sel} now={now} holding={held.get(sel.t.sym)} open={isOpen} onChart={() => setChart(sel.t.sym)} onClose={() => setOpen(null)} /> : null}
      {chart ? <TickerSheet sym={chart} holdings={[]} onSold={() => {}} onClose={() => setChart(null)} /> : null}
    </div>
  );
}

/** One stock: its day, what you hold of it, and buy or sell. */
function Detail({ q, now, holding, open, onChart, onClose }: { q: Quote; now: number; holding?: { shares: number; spent: number }; open: boolean; onChart: () => void; onClose: () => void }) {
  useBackClose(onClose);
  const swipe = useSwipeDown(onClose);
  const worth = holding ? holding.shares * q.price : 0;
  return (
    <div className="fixed inset-0 z-[71] flex items-end" style={{ background: "rgba(0,0,0,.55)" }} onClick={onClose}>
      <div
        role="dialog"
        aria-label={q.t.name}
        data-sheet-scroll
        {...swipe}
        className="max-h-[90dvh] w-full overflow-y-auto rounded-t-[22px] font-sans px-4 pt-3 pb-[calc(env(safe-area-inset-bottom)+20px)]"
        style={{ background: SCREEN, color: INK }}
        onClick={(e) => e.stopPropagation()}
      >
        <SheetGrab onClose={onClose} />
        <div className="flex items-start gap-3">
          <div className="min-w-0 flex-1">
            <p className="text-[12.5px]" style={{ color: MUTED }}>
              {q.t.sym} · {SECTOR_NAMES[q.t.sector]}
            </p>
            <p className="text-[21px] leading-tight font-bold">{q.t.name}</p>
            <p className="mt-1 text-[28px] leading-tight font-bold tabular-nums">
              ${q.price.toFixed(2)}{" "}
              <span className="text-[15px]" style={{ color: q.pct >= 0 ? UP : DOWN }}>
                {signed(q.change)} ({pctOf(q.pct)})
              </span>
            </p>
          </div>
        </div>
        <div className="mt-2" style={{ color: "#3a423b" }}>
          <Spark values={intraday(q.t, now)} up={q.pct >= 0} base={q.prevClose} w={340} h={96} fluid />
        </div>
        <dl className="mt-1 grid grid-cols-3 gap-2 text-[12.5px]">
          {[
            ["Open", q.open == null ? "—" : q.open.toFixed(2)],
            ["High", q.high.toFixed(2)],
            ["Low", q.low.toFixed(2)],
          ].map(([k, v]) => (
            <div key={k} className="rounded-[10px] px-2.5 py-1.5" style={{ background: CARD }}>
              <dt style={{ color: MUTED }}>{k}</dt>
              <dd className="font-semibold tabular-nums">{v}</dd>
            </div>
          ))}
        </dl>
        {holding ? (
          <div className="mt-3 rounded-[14px] px-3.5 py-2.5" style={{ background: CARD }} aria-label="What you own">
            <p className="text-[13px]" style={{ color: MUTED }}>
              You own {holding.shares} share{holding.shares === 1 ? "" : "s"}
            </p>
            <p className="text-[18px] font-bold tabular-nums">
              {money(worth)}{" "}
              <span className="text-[13.5px]" style={{ color: worth - holding.spent >= 0 ? UP : DOWN }}>
                {signed(worth - holding.spent)} all time
              </span>
            </p>
          </div>
        ) : null}
        {/* The order ticket: a paper slip on the dark screen, in dark ink. */}
        <div style={{ color: "#1f1d1a" }}>
          <TradePanel sym={q.t.sym} price={q.price} open={open} />
        </div>
        <button type="button" onClick={onChart} className="mt-2 h-11 w-full rounded-full text-[14px] font-semibold" style={{ background: CARD, color: INK }}>
          Chart and news
        </button>
      </div>
    </div>
  );
}

function Pill({ pct, small }: { pct: number; small?: boolean }) {
  return (
    <span
      className={"inline-block rounded-[7px] text-right font-semibold text-white tabular-nums " + (small ? "mt-0.5 min-w-[64px] px-1.5 py-px text-[12px]" : "min-w-[70px] px-2 py-1 text-[13px]")}
      style={{ background: pct >= 0 ? UP : DOWN }}
    >
      {pctOf(pct)}
    </span>
  );
}

/** A day's line, dashed at yesterday's close. */
function Spark({ values, up, base, w = 64, h = 28, fluid }: { values: number[]; up: boolean; base?: number; w?: number; h?: number; fluid?: boolean }) {
  if (values.length < 2) return <svg width={fluid ? "100%" : w} height={h} aria-hidden className="shrink-0" />;
  const lo = Math.min(...values, base ?? Infinity);
  const hi = Math.max(...values, base ?? -Infinity);
  const y = (v: number) => h - 2 - ((v - lo) / Math.max(1e-9, hi - lo)) * (h - 4);
  const pts = values.map((v, i) => `${((i / (values.length - 1)) * w).toFixed(1)},${y(v).toFixed(1)}`).join(" ");
  const color = up ? UP : DOWN;
  return (
    <svg width={fluid ? "100%" : w} height={h} viewBox={`0 0 ${w} ${h}`} preserveAspectRatio="none" aria-hidden className="shrink-0">
      {base != null ? <line x1="0" x2={w} y1={y(base)} y2={y(base)} stroke="currentColor" strokeDasharray="3 3" strokeWidth="1" vectorEffect="non-scaling-stroke" style={{ color: "#3a423b" }} /> : null}
      {fluid ? <polygon points={`0,${h} ${pts} ${w},${h}`} fill={color} opacity=".1" /> : null}
      <polyline points={pts} fill="none" stroke={color} strokeWidth={fluid ? 2 : 1.6} strokeLinejoin="round" vectorEffect="non-scaling-stroke" />
    </svg>
  );
}
