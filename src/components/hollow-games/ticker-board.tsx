/**
 * The Exchange, as the brass ticker board on First Bank's wall: every stock on flip letters, brass
 * plates for the sectors, a tape running along the bottom. Tap a stock and your passbook slides up
 * over the board to buy or sell (the same trading the classic Exchange has), with its chart a tap away.
 */
import { useEffect, useState } from "react";
import { TickerSheet, TradePanel, useNow } from "@/components/hunt-exchange";
import { fieldIndexAt, fieldIndexPrev, marketOpen, OPEN_MIN, quote, SECTOR_NAMES, TICKERS, type Sector } from "@/lib/exchange";
import { loadPortfolio, useExchange } from "@/lib/exchange-store";
import { useBackClose } from "@/lib/sheet-back";
import { CARD, GameFrame, INK, MUTED } from "@/components/hollow-games/frame";

const UP = "#9be08f";
const DOWN = "#f08a72";
const BRASS = "#d8b25a";

type Plate = Sector | "all" | "yours";
const PLATES: Plate[] = ["all", "gear", "food", "film", "pets", "brands", "yours"];

export function TickerBoard({ onBack, onClassic }: { onBack: () => void; onClassic: () => void }) {
  const now = useNow(15_000);
  const [plate, setPlate] = useState<Plate>("all");
  const [sort, setSort] = useState<"sector" | "move">("sector");
  const [open, setOpen] = useState<string | null>(null);
  const [chart, setChart] = useState<string | null>(null);
  const portfolio = useExchange((s) => s.portfolio);
  useEffect(() => void loadPortfolio(), []);
  const held = new Map((portfolio?.holdings ?? []).map((h) => [h.sym, h.shares]));
  const all = TICKERS.map((t) => quote(t, now));
  let rows = all.filter((q) => plate === "all" || (plate === "yours" ? held.has(q.t.sym) : q.t.sector === plate));
  if (sort === "move") rows = [...rows].sort((a, b) => Math.abs(b.pct) - Math.abs(a.pct));
  const count = (p: Plate) => (p === "all" ? all.length : p === "yours" ? held.size : all.filter((q) => q.t.sector === p).length);
  const fld = fieldIndexAt(now);
  const fldPct = (fld / fieldIndexPrev(now) - 1) * 100;
  const isOpen = marketOpen(now);
  const tape = all.map((q) => `${q.t.sym} ${q.price.toFixed(2)} ${q.pct >= 0 ? "▲" : "▼"}${Math.abs(q.pct).toFixed(1)}`).join("    ·    ");
  const sel = open ? all.find((q) => q.t.sym === open) : null;

  return (
    <GameFrame
      title="The Exchange"
      sub="First Bank · the ticker board"
      keeper={{ who: "Vance Kettle, broker", says: `${TICKERS.length} stocks and every one of them a sure thing. Tap one.`, mark: "V", tint: "#2b3946" }}
      onBack={onBack}
    >
      <main className="relative mx-2 mb-1 flex min-h-0 flex-1 flex-col rounded-lg p-[7px]" style={{ background: "linear-gradient(#7a5630, #4e3519)", boxShadow: `inset 0 0 0 2px ${BRASS}, inset 0 0 0 5px #6a4a26, 0 3px 8px rgba(0,0,0,.35)` }}>
        <div className="flex shrink-0 items-center justify-between px-1 pb-1.5">
          <span className="font-serif text-[14px] font-semibold tracking-wide" style={{ color: "#f6dc9a" }}>
            Hollow Creek Exchange
          </span>
          <span className="font-mono text-[13px] font-bold" style={{ color: "#f6dc9a" }}>
            {isOpen ? "Index" : `Closed · opens ${OPEN_MIN / 60} AM`} {fld.toFixed(1)} <span style={{ color: fldPct >= 0 ? UP : DOWN }}>{fldPct >= 0 ? "▲" : "▼"}{Math.abs(fldPct).toFixed(1)}%</span>
          </span>
        </div>
        <div role="tablist" aria-label="Sectors" className="flex shrink-0 gap-1 overflow-x-auto pb-1.5 [scrollbar-width:none]">
          {PLATES.map((p) => {
            const on = plate === p;
            return (
              <button
                key={p}
                type="button"
                role="tab"
                aria-selected={on}
                onClick={() => setPlate(p)}
                className="h-10 min-w-12 flex-1 shrink-0 rounded px-1 text-[12px] leading-tight font-bold"
                style={{ border: `1px solid ${on ? "#fff0b8" : "#8a6a30"}`, background: on ? "linear-gradient(#f6dc9a, #c9993f)" : "linear-gradient(#5e4224, #4a3219)", color: on ? "#2a1a08" : "#e8cf8e" }}
              >
                {p === "all" ? "All" : p === "yours" ? "Yours" : SECTOR_NAMES[p]}
                <span className="block text-[9.5px] font-semibold opacity-75">{count(p)}</span>
              </button>
            );
          })}
        </div>
        <div className="flex min-h-0 flex-1 flex-col rounded" style={{ background: "#15130f", boxShadow: "inset 0 2px 6px #000" }}>
          <div className="flex shrink-0 items-center gap-1.5 border-b px-2 pt-1.5 pb-1 text-[12px]" style={{ borderColor: "#3a352a", color: "#a8916a" }}>
            <button type="button" onClick={() => setSort("sector")} className={sort === "sector" ? "underline" : ""} style={{ color: sort === "sector" ? "#f6dc9a" : undefined }}>
              Stock
            </button>
            <span className="flex-1" />
            <span className="w-[58px] text-right">Price</span>
            <button type="button" onClick={() => setSort("move")} className={"w-[62px] text-right " + (sort === "move" ? "underline" : "")} style={{ color: sort === "move" ? "#f6dc9a" : undefined }}>
              Today
            </button>
          </div>
          <ul className="min-h-0 flex-1 overflow-y-auto px-1 py-0.5 [scrollbar-width:none]" aria-label="Stocks">
            {rows.length === 0 ? <li className="px-3 py-6 text-center text-[13px]" style={{ color: "#c4b89c" }}>You don't own any shares yet. Tap a stock to buy some.</li> : null}
            {rows.map((q, i) => {
              const head = sort === "sector" && plate === "all" && q.t.sector !== rows[i - 1]?.t.sector ? SECTOR_NAMES[q.t.sector] : null;
              const up = q.pct >= 0;
              return (
                <li key={q.t.sym}>
                  {head ? (
                    <p className="mx-1 mt-2 mb-1 flex items-center gap-2 text-[12px] font-bold tracking-wider uppercase" style={{ color: BRASS }}>
                      {head}
                      <span className="h-px flex-1" style={{ background: "#4a3f2a" }} />
                    </p>
                  ) : null}
                  <button
                    type="button"
                    onClick={() => setOpen(q.t.sym)}
                    aria-label={`${q.t.name}, ${q.price.toFixed(2)}, ${up ? "up" : "down"} ${Math.abs(q.pct).toFixed(1)} percent${held.get(q.t.sym) ? `, you own ${held.get(q.t.sym)}` : ""}`}
                    className="flex min-h-[34px] w-full items-center rounded-[3px] px-1"
                    style={open === q.t.sym ? { background: "#3a3222", boxShadow: `inset 0 0 0 1.5px ${BRASS}` } : undefined}
                  >
                    <span aria-hidden className="flex gap-0.5">
                      {q.t.sym.split("").map((c, k) => (
                        <span key={k} className="grid h-[21px] w-[15px] place-items-center rounded-[2px] font-mono text-[14px] font-bold" style={{ background: "linear-gradient(#2e2a21 50%, #25221b 50%)", color: "#f3e6c4" }}>
                          {c}
                        </span>
                      ))}
                    </span>
                    <span className="min-w-0 flex-1 truncate pl-2 text-left text-[12px]" style={{ color: "#c4b89c" }}>
                      {q.t.name}
                      {held.get(q.t.sym) ? <span style={{ color: BRASS }}> · {held.get(q.t.sym)}</span> : null}
                    </span>
                    <span className="w-[58px] text-right font-mono text-[14px] font-bold tabular-nums" style={{ color: "#f3e6c4" }}>
                      {q.price.toFixed(2)}
                    </span>
                    <span className="w-[62px] text-right font-mono text-[12.5px] font-bold tabular-nums" style={{ color: up ? UP : DOWN }}>
                      {up ? "▲" : "▼"}
                      {Math.abs(q.pct).toFixed(1)}%
                    </span>
                  </button>
                </li>
              );
            })}
          </ul>
          <div aria-hidden className="shrink-0 overflow-hidden border-t py-1.5 whitespace-nowrap" style={{ borderColor: "#3a352a" }}>
            <span className="inline-block pl-[100%] font-mono text-[12px] motion-safe:animate-[tape_60s_linear_infinite]" style={{ color: BRASS }}>
              {tape}
            </span>
          </div>
        </div>
        <button type="button" onClick={onClassic} className="mt-1.5 h-9 shrink-0 rounded-full text-[12.5px] font-semibold" style={{ background: "#4a3219", color: "#e8cf8e", border: "1px solid #8a6a30" }}>
          The teller's window: sell what you make, the index, funds and brokers
        </button>
        {sel ? <Passbook sym={sel.t.sym} name={sel.t.name} sector={SECTOR_NAMES[sel.t.sector]} price={sel.price} pct={sel.pct} open={isOpen} onChart={() => setChart(sel.t.sym)} onClose={() => setOpen(null)} /> : null}
      </main>
      {chart ? <TickerSheet sym={chart} holdings={[]} onSold={() => {}} onClose={() => setChart(null)} /> : null}
    </GameFrame>
  );
}

/** Your passbook for one stock: slides up over the board. */
function Passbook({ sym, name, sector, price, pct, open, onChart, onClose }: { sym: string; name: string; sector: string; price: number; pct: number; open: boolean; onChart: () => void; onClose: () => void }) {
  useBackClose(onClose);
  return (
    <div role="dialog" aria-label={`${name}: your passbook`} className="absolute inset-x-1 bottom-1 max-h-[88%] overflow-y-auto rounded-t-md rounded-b px-3.5 pt-3 pb-3.5" style={{ background: CARD, color: INK, boxShadow: "0 -6px 20px rgba(0,0,0,.5)" }}>
      <div className="flex items-start gap-2.5">
        <div className="min-w-0 flex-1">
          <p className="text-[12px]" style={{ color: MUTED }}>
            Your passbook · {sym} · {sector}
          </p>
          <p className="font-serif text-[20px] leading-tight font-semibold">{name}</p>
          <p className="mt-0.5 font-mono text-[20px] font-bold tabular-nums">
            ${price.toFixed(2)}{" "}
            <span className="text-[14px]" style={{ color: pct >= 0 ? "#3f7a3a" : "#b0402a" }}>
              {pct >= 0 ? "▲" : "▼"}
              {Math.abs(pct).toFixed(1)}%
            </span>
          </p>
        </div>
        <button type="button" onClick={onClose} aria-label="Close your passbook" className="grid size-9 shrink-0 place-items-center rounded-full border-[1.5px] text-base" style={{ borderColor: INK }}>
          ✕
        </button>
      </div>
      <TradePanel sym={sym} price={price} open={open} />
      <button type="button" onClick={onChart} className="mt-2 h-10 w-full rounded-full border-2 text-[13px] font-semibold" style={{ borderColor: INK }}>
        The chart and the news
      </button>
    </div>
  );
}
