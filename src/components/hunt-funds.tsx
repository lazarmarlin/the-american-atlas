/**
 * Hedge funds (Money, under the Exchange): the house funds to put money in, Ponzi Pines among them,
 * your own fund (from level 8) and your friends' funds. Rules: hedge-funds.ts; server: funds.ts.
 */
import { Picker } from "@/components/picker";
import { useConfirm } from "@/components/sheet";
import { useEffect, useState } from "react";
import { Glyph } from "@/components/glyph";
import { fundById, LOCK_DAYS, MIN_IN, type FundId } from "@/lib/hedge-funds";
import { TICKERS } from "@/lib/exchange";
import { money } from "@/lib/photo-market";
import { useWallet } from "@/lib/hunt-wallet";
import type { FundsBoard, HouseFund, PlayerFund } from "@/lib/funds";

const stakesOf = (b: FundsBoard) => [...b.house.filter((h) => h.mine).map((h) => ({ key: h.key, units: h.mine!.units })), ...b.old.map((o) => ({ key: o.key, units: o.units }))];
const pct = (x: number) => `${x >= 0 ? "+" : ""}${(x * 100).toFixed(1)}%`;
const cents = (x: number) => `$${x.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
const when = (ms: number) => new Date(ms).toLocaleString("en-US", { weekday: "short", hour: "numeric", minute: "2-digit" });
const dayName = (day: number) => new Date(day * 86_400_000 + 17 * 3_600_000).toLocaleDateString("en-US", { weekday: "long", month: "short", day: "numeric" });
const btn = "h-10 shrink-0 rounded-lg border border-line px-3 text-sm font-semibold disabled:text-faint";
const primary = "h-10 shrink-0 rounded-lg bg-accent px-3 text-sm font-semibold text-accent-ink disabled:opacity-50";
const input = "h-10 min-w-0 flex-1 rounded-lg border border-line bg-transparent px-3 text-sm";

function Spark({ values, up }: { values: number[]; up: boolean }) {
  if (values.length < 2) return null;
  const lo = Math.min(...values);
  const hi = Math.max(...values);
  const pts = values.map((v, i) => `${(i / (values.length - 1)) * 80},${22 - ((v - lo) / (hi - lo || 1)) * 20}`).join(" ");
  return (
    <svg viewBox="0 0 80 24" className="h-5 w-12 shrink-0" aria-hidden>
      <polyline points={pts} fill="none" stroke={up ? "#3f9c6b" : "#e2553f"} strokeWidth="1.5" />
    </svg>
  );
}

/** Fund alerts, on or off (off to start). */
export function FundAlertsToggle({ stakes }: { stakes?: { key: string; units: number }[] }) {
  const [on, setOn] = useState(false);
  useEffect(() => {
    void import("@/lib/fund-alerts").then(({ fundAlertsOn }) => setOn(fundAlertsOn()));
  }, []);
  return (
    <label className="flex items-center gap-3 rounded-card border border-line bg-surface p-3 text-sm">
      <span className="min-w-0 flex-1">
        <span className="block font-medium">Fund alerts</span>
        <span className="block text-xs text-muted">A notification when a hedge fund you're in drops 3% or more on the day, and, if you're in Ponzi Pines, when people start talking and when it pauses redemptions.</span>
      </span>
      <input
        type="checkbox"
        aria-label="Fund alerts"
        checked={on}
        onChange={(e) => {
          const next = e.target.checked;
          setOn(next);
          void (async () => {
            const { setFundAlerts } = await import("@/lib/fund-alerts");
            const list = stakes ?? (await (await import("@/lib/funds")).myFundStakes());
            await setFundAlerts(next, list);
          })().catch(() => {});
        }}
        className="size-5 shrink-0 accent-accent"
      />
    </label>
  );
}

export function HedgeFunds() {
  const [board, setBoard] = useState<FundsBoard | null>(null);
  const [open, setOpen] = useState<string | null>(null);
  const [amount, setAmount] = useState("");
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState<string | null>(null);
  const [fundName, setFundName] = useState("");
  const [trade, setTrade] = useState({ sym: "BINO", n: "1" });
  const confirm = useConfirm();
  const api = () => import("@/lib/funds");
  async function load() {
    try {
      const b = await (await api()).fundsBoard();
      setBoard(b);
      void import("@/lib/fund-alerts").then(({ fundAlertsOn, scheduleFundAlerts }) => (fundAlertsOn() ? scheduleFundAlerts(stakesOf(b)) : undefined)).catch(() => {});
    } catch {
      /* not signed in, or offline */
    }
  }
  useEffect(() => {
    void load();
    const t = window.setInterval(() => void load(), 60_000);
    return () => window.clearInterval(t);
  }, []);
  if (!board) return null;
  async function run(what: () => Promise<FundsBoard | { board: FundsBoard; paid: number; fee: number; trophy?: string }>, done?: string | ((r: { paid: number; fee: number; trophy?: string }) => string)) {
    if (busy) return;
    setBusy(true);
    setNote(null);
    try {
      const r = await what();
      const b = "board" in r ? r.board : r;
      setBoard(b);
      void import("@/lib/fund-alerts").then(({ fundAlertsOn, scheduleFundAlerts }) => (fundAlertsOn() ? scheduleFundAlerts(stakesOf(b)) : undefined)).catch(() => {});
      setAmount("");
      const { myWallet } = await import("@/lib/bounty");
      useWallet.getState().set(await myWallet());
      if (done) setNote(typeof done === "string" ? done : "board" in r ? done(r) : null);
    } catch (err) {
      setNote(err instanceof Error ? err.message : "That didn't go through.");
    } finally {
      setBusy(false);
    }
  }
  const paidNote = (r: { paid: number; fee: number; trophy?: string }) => `Cashed out: ${cents(r.paid)}${r.fee > 0 ? ` (after ${cents(r.fee)} in fees)` : ""}.${r.trophy ? ` 🏆 New trophy: ${r.trophy}! It's in your room (Station).` : ""}`;
  const amt = Math.floor(Number(amount));
  const stake = (m: NonNullable<HouseFund["mine"]>) => (
    <p className="text-xs text-muted">
      Your stake: <b className="text-ink">{cents(m.value)}</b> ({pct(m.value / m.cost - 1)} on {cents(m.cost)}){m.lockedUntil > Date.now() ? ` · locked till ${when(m.lockedUntil)}` : ""}
    </p>
  );
  const investRow = (label: string, go: () => void, disabled = false) => (
    <div className="mt-2 flex gap-2">
      <input inputMode="numeric" aria-label="Amount to put in" placeholder={`$ ${MIN_IN} or more`} value={amount} onChange={(e) => setAmount(e.target.value.replace(/\D/g, ""))} className={input} />
      <button type="button" disabled={busy || disabled || amt < MIN_IN || amt > board.cash} onClick={go} className={primary}>
        {label}
      </button>
    </div>
  );

  const house = (h: HouseFund) => {
    const f = fundById.get(h.id)!;
    const change = h.nav / h.prevNav - 1;
    const isOpen = open === h.key;
    const shut = h.ponzi?.shut;
    return (
      <li key={h.key} data-fund={h.id} className="py-2.5">
        <button type="button" aria-expanded={isOpen} onClick={() => setOpen(isOpen ? null : h.key)} className="flex w-full items-center gap-3 text-left">
          <Glyph name={`fund-${h.id}`} emoji={f.emoji} size={36} />
          <span className="min-w-0 flex-1">
            <span className="block text-[15px] leading-tight font-semibold">{h.name}</span>
            <span className="block truncate text-xs text-muted">{shut ? "Closed: the Bureau is looking into it" : `${f.manager}`}</span>
          </span>
          <Spark values={[...h.history.map((x) => x.nav), h.nav]} up={change >= 0} />
          <span className="w-16 shrink-0 text-right">
            <span className="block font-mono text-sm">{cents(h.nav)}</span>
            <span className={"block font-mono text-xs " + (change >= 0 ? "text-[#3f9c6b]" : "text-[#e2553f]")}>{pct(change)}</span>
          </span>
        </button>
        {h.mine ? <div className="mt-1 pl-12">{stake(h.mine)}</div> : null}
        {isOpen ? (
          <div className="mt-2 rounded-lg bg-elevated p-2.5 text-sm">
            <p className="italic">"{f.pitch}"</p>
            <p className="mt-1 text-xs text-muted">{f.how}</p>
            <p className="mt-1 text-xs text-faint">
              Fees: {(f.mgmt * 100).toFixed(1).replace(".0", "")}% a year (in the price) + {Math.round(f.perf * 100)}% of your profit when you cash out. Money's locked in for {LOCK_DAYS} days.
            </p>
            {shut ? (
              <p className="mt-2 text-sm">Shut while the Bureau asks questions. Reopens {h.ponzi?.reopens ? dayName(h.ponzi.reopens) : "soon"}, with a new numeral.</p>
            ) : h.ponzi?.gated ? (
              <p className="mt-2 text-sm">Redemptions and new money are "paused" today while the fund "rebalances."</p>
            ) : (
              investRow("Put in", () => void run(async () => (await api()).investHouse({ data: { id: h.id, amount: amt } }), `You're in ${h.name}.`))
            )}
            {h.mine && !shut ? (
              <button type="button" disabled={busy || h.mine.lockedUntil > Date.now() || h.ponzi?.gated} onClick={() => void run(async () => (await api()).redeemHouse({ data: { key: h.key } }), paidNote)} className={btn + " mt-2 w-full"}>
                Cash out {cents(h.mine.value)}
              </button>
            ) : null}
          </div>
        ) : null}
      </li>
    );
  };

  const friendFund = (f: PlayerFund, i: number) => {
    const isOpen = open === f.id;
    return (
      <li key={f.id} data-pfund={f.id} className="py-2.5">
        <button type="button" aria-expanded={isOpen} onClick={() => setOpen(isOpen ? null : f.id)} className="flex w-full items-center gap-3 text-left">
          <span className="w-5 shrink-0 text-center font-mono text-xs text-faint">{i + 1}</span>
          <span className="min-w-0 flex-1">
            <span className="block truncate text-[15px] font-semibold">{f.name}</span>
            <span className="block truncate text-xs text-muted">
              {f.manager} · {money(Math.round(f.aum))} · {f.investors} in it
            </span>
          </span>
          <span className={"font-mono text-sm " + (f.ret >= 0 ? "text-[#3f9c6b]" : "text-[#e2553f]")}>{pct(f.ret)}</span>
        </button>
        {f.mine ? <div className="mt-1 pl-8">{stake(f.mine)}</div> : null}
        {isOpen ? (
          <div className="mt-2 rounded-lg bg-elevated p-2.5">
            <p className="text-xs text-muted">A unit's {cents(f.nav)} (they started at $10). {f.manager} keeps 20% of your profit when you cash out.</p>
            {investRow("Put in", () => void run(async () => (await api()).investFund({ data: { id: f.id, amount: amt } }), `You're in ${f.name}.`))}
            {f.mine ? (
              <button type="button" disabled={busy || f.mine.lockedUntil > Date.now()} onClick={() => void run(async () => (await api()).redeemFund({ data: { id: f.id } }), paidNote)} className={btn + " mt-2 w-full"}>
                Cash out {cents(f.mine.value)}
              </button>
            ) : null}
          </div>
        ) : null}
      </li>
    );
  };

  const my = board.myFund;
  return (
    <div className="rounded-card border border-line bg-surface" role="region" aria-label="Hedge funds">
      <p className="flex items-center gap-2 px-3 pt-3 text-xs font-semibold tracking-wide text-muted uppercase">
        <Glyph name="hedge-funds" emoji="🏦" size={26} /> Hedge funds
      </p>
      <p className="px-3 text-xs text-muted">Let a pro trade the Exchange for you. Some are better pros than others. They all post on Critter.</p>
      <ul className="divide-y divide-line px-3">{board.house.map(house)}</ul>
      <div className="px-3 pb-3">
        <FundAlertsToggle stakes={stakesOf(board)} />
      </div>

      {board.old.length ? (
        <div className="border-t border-line px-3 py-2.5">
          {board.old.map((o) => (
            <div key={o.key} className="flex items-center gap-3">
              <Glyph name="fund-ponzi" emoji="🌲" size={28} />
              <span className="min-w-0 flex-1 text-sm">
                <b>{o.name}</b> <span className="text-xs text-[#e2553f]">collapsed</span>
                <span className="block text-xs text-muted">
                  What's left of your {cents(o.cost)}: {cents(o.value)}
                </span>
              </span>
              <button type="button" disabled={busy} onClick={() => void run(async () => (await api()).redeemHouse({ data: { key: o.key } }), paidNote)} className={btn}>
                Take it
              </button>
            </div>
          ))}
        </div>
      ) : null}

      {/* Your fund */}
      <div className="border-t border-line px-3 py-3" data-section="my-fund">
        <p className="text-xs font-semibold tracking-wide text-muted uppercase">Your fund</p>
        {my ? (
          <div className="mt-1">
            <p className="text-[15px] font-semibold">{my.name}</p>
            <p className="text-xs text-muted">
              {money(Math.round(my.aum))} under management · {my.investors} in it · {pct(my.ret)} since it started · cash {cents(my.cash)}
            </p>
            <p className="mt-1 text-xs text-faint">You trade the pool; you keep 20% of your friends' profit when they cash out. Cashing out sells a slice of everything if the cash isn't there.</p>
            {my.holdings.length ? (
              <ul className="mt-2 divide-y divide-line rounded-lg bg-elevated px-2.5">
                {my.holdings.map((h) => (
                  <li key={h.sym} className="flex items-center justify-between py-1.5 text-sm">
                    <span className="font-mono">{h.sym}</span>
                    <span className="text-xs text-muted">{h.shares} sh</span>
                    <span className="font-mono">{cents(h.value)}</span>
                    <span className={"font-mono text-xs " + (h.value >= h.spent ? "text-[#3f9c6b]" : "text-[#e2553f]")}>{pct(h.value / h.spent - 1)}</span>
                  </li>
                ))}
              </ul>
            ) : null}
            <div className="mt-2 flex gap-2">
              <Picker
                label="Ticker"
                value={trade.sym}
                onChange={(sym) => setTrade({ ...trade, sym })}
                options={TICKERS.filter((t) => t.sym !== "FILM").map((t) => ({ value: t.sym, label: t.sym, sub: t.name, group: t.sector[0]!.toUpperCase() + t.sector.slice(1) }))}
                className="h-10 w-24 shrink-0 rounded-lg border border-line bg-surface px-2 font-mono text-sm"
              />
              <input inputMode="numeric" aria-label="Shares" value={trade.n} onChange={(e) => setTrade({ ...trade, n: e.target.value.replace(/\D/g, "") })} className={input + " w-16 flex-none"} />
              <button type="button" disabled={busy || !Number(trade.n)} onClick={() => void run(async () => (await api()).tradeFund({ data: { id: my.id, sym: trade.sym, n: Number(trade.n), side: "buy" } }), `Bought ${trade.n} ${trade.sym} for the fund.`)} className={primary}>
                Buy
              </button>
              <button type="button" disabled={busy || !Number(trade.n)} onClick={() => void run(async () => (await api()).tradeFund({ data: { id: my.id, sym: trade.sym, n: Number(trade.n), side: "sell" } }), `Sold ${trade.n} ${trade.sym} from the fund.`)} className={btn}>
                Sell
              </button>
            </div>
            {open === "my" ? investRow("Put in", () => void run(async () => (await api()).investFund({ data: { id: my.id, amount: amt } }), "Your own money's in.")) : null}
            <div className="mt-2 flex gap-2">
              <button type="button" onClick={() => setOpen(open === "my" ? null : "my")} className={btn + " flex-1"}>
                {my.mine ? `Your stake ${cents(my.mine.value)}` : "Put your own money in"}
              </button>
              <button
                type="button"
                disabled={busy}
                onClick={() =>
                  confirm.ask(`Close ${my.name}?`, { body: "Everything the fund holds is sold, and everyone in it is paid out (your friends less your 20% of any profit). This can't be undone.", ok: "Close the fund", danger: true }, () =>
                    void run(async () => (await api()).closeFund(), "Fund closed. Everyone's been paid out."),
                  )
                }
                className={btn}
              >
                Close fund
              </button>
            </div>
          </div>
        ) : board.level >= board.needLevel ? (
          <div className="mt-1">
            <p className="text-sm text-muted">Start a fund: your friends put money in, you trade it on the Exchange, and you keep 20% of what you make them.</p>
            <div className="mt-2 flex gap-2">
              <input aria-label="Fund name" maxLength={32} placeholder="Fund name (make it sound trustworthy)" value={fundName} onChange={(e) => setFundName(e.target.value)} className={input} />
              <button type="button" disabled={busy || fundName.trim().length < 3} onClick={() => void run(async () => (await api()).createFund({ data: { name: fundName } }), "Your fund's open. Tell your friends.")} className={primary}>
                Start
              </button>
            </div>
          </div>
        ) : (
          <p className="mt-1 text-sm text-muted">
            Run your own fund at hunter level {board.needLevel} (you're {board.level}). Your friends put money in; you trade it; you keep 20% of what you make them.
          </p>
        )}
      </div>

      {/* Friends' funds */}
      {board.friends.length ? (
        <div className="border-t border-line px-3 pt-3 pb-1" data-section="friend-funds">
          <p className="text-xs font-semibold tracking-wide text-muted uppercase">Friends' funds</p>
          <ul className="divide-y divide-line">{board.friends.map(friendFund)}</ul>
        </div>
      ) : null}
      {note ? <p className="mx-3 mb-3 rounded-xl bg-elevated px-3 py-2 text-sm">{note}</p> : null}
      {confirm.sheet}
    </div>
  );
}
export type { FundId };
