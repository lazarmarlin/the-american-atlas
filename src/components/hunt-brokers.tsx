/**
 * Money › Markets › Brokers: bet against things (brokers.ts). Two brokers who hate each other: sit
 * down with one, short something (picking how much risk to take) or buy a put, and see your positions.
 */
import { useCallback, useEffect, useMemo, useState } from "react";
import { Glyph } from "@/components/glyph";
import { Picker } from "@/components/picker";
import { useNow } from "@/components/hunt-exchange";
import {
  ASSETS,
  BROKERS,
  MARGIN_CALL,
  PUT_DAYS,
  RISKS,
  STRIKES,
  assetName,
  assetPrice,
  brokerById,
  putPremium,
  triggerPrice,
  type BrokerId,
  type PutDays,
  type Risk,
  type StrikeKind,
} from "@/lib/brokers";
import { castById } from "@/lib/cast";
import { marketOpen } from "@/lib/exchange";
import { loadWallet } from "@/lib/hunt-wallet";
import type { Desk } from "@/lib/broker-desk";

const usd = (n: number) => `${n < 0 ? "−" : ""}$${Math.abs(n).toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
const btn = "h-10 shrink-0 rounded-lg border border-line px-3 text-sm font-semibold disabled:text-faint";
const primary = "h-11 w-full rounded-full bg-accent px-3 text-sm font-semibold text-accent-ink disabled:opacity-50";

function Face({ who, size = 44 }: { who: "vance" | "bernard"; size?: number }) {
  const p = castById.get(who)!;
  return (
    <span className="grid shrink-0 place-items-center overflow-hidden rounded-full bg-[#f3ecdc]" style={{ width: size, height: size }}>
      <Glyph name={`cast-${who}`} emoji={p.emoji} size={size} paper />
    </span>
  );
}

function Says({ who, children }: { who: "vance" | "bernard"; children: React.ReactNode }) {
  return (
    <div className="flex items-start gap-2">
      <Face who={who} size={36} />
      <p className="min-w-0 rounded-2xl rounded-tl-sm bg-elevated px-3 py-2 text-sm leading-snug">{children}</p>
    </div>
  );
}

export function Brokers() {
  const [desk, setDesk] = useState<Desk | null>(null);
  const [at, setAt] = useState<BrokerId | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const reload = useCallback(() => {
    void import("@/lib/broker-desk")
      .then(({ myDesk }) => myDesk())
      .then(setDesk)
      .catch((e) => setErr(e instanceof Error ? e.message : "Couldn't reach the brokers."));
  }, []);
  useEffect(reload, [reload]);
  const act = async (fn: () => Promise<Desk>) => {
    setBusy(true);
    setErr(null);
    try {
      setDesk(await fn());
      void loadWallet();
      return true;
    } catch (e) {
      setErr(e instanceof Error ? e.message : "That didn't work.");
      return false;
    } finally {
      setBusy(false);
    }
  };
  const owing = desk ? (Object.entries(desk.debt) as [BrokerId, number][]).filter(([, d]) => d > 0) : [];
  return (
    <div className="grid gap-3">
      <p className="px-1 text-sm text-muted">Bet against things: short a ticker or a hedge fund, or buy a put. Two brokers in town. They do not get along.</p>
      <div className="grid grid-cols-2 gap-2" role="tablist" aria-label="Brokers">
        {BROKERS.map((b) => (
          <button
            key={b.id}
            type="button"
            role="tab"
            aria-selected={at === b.id}
            onClick={() => setAt(at === b.id ? null : b.id)}
            className={"rounded-card border p-3 text-left " + (at === b.id ? "border-accent bg-surface" : "border-line bg-surface")}
          >
            <div className="flex items-center gap-2">
              <Face who={b.who} size={40} />
              <div className="min-w-0">
                <p className="font-serif text-base leading-tight">{b.name}</p>
                <p className="text-xs text-muted">{castById.get(b.who)!.name}</p>
              </div>
            </div>
            <ul className="mt-2 grid gap-0.5 text-xs text-muted">
              <li>{b.commission ? `$${b.commission} a trade` : "Zero commission!"}</li>
              <li>{b.slip ? `Fills ${Math.round(b.slip * 100)}% worse` : "Fills at the market price"}</li>
              <li>Borrow {(b.borrow * 100).toFixed(1)}% a day</li>
            </ul>
          </button>
        ))}
      </div>
      {desk?.note.map((n, i) => (
        <p key={i} className="rounded-xl bg-elevated px-3 py-2 text-sm" role="status">
          📣 {n}
        </p>
      ))}
      {owing.map(([b, d]) => (
        <div key={b} className="flex items-center gap-2 rounded-xl border border-line bg-surface p-3 text-sm" role="alert">
          <span className="min-w-0 flex-1">
            You owe {brokerById.get(b)!.name} <b>{usd(d)}</b>. No new trades anywhere until it's paid.
          </span>
          <button type="button" className={btn} disabled={busy} onClick={() => void act(async () => (await import("@/lib/broker-desk")).payBroker({ data: { broker: b } }))}>
            Pay
          </button>
        </div>
      ))}
      {at ? <DeskView id={at} busy={busy} act={act} /> : null}
      {err ? (
        <p className="rounded-xl bg-elevated px-3 py-2 text-sm" role="alert">
          {err}
        </p>
      ) : null}
      {desk ? <Positions desk={desk} busy={busy} act={act} /> : <p className="px-1 text-sm text-muted">Loading…</p>}
    </div>
  );
}

function DeskView({ id, busy, act }: { id: BrokerId; busy: boolean; act: (fn: () => Promise<Desk>) => Promise<boolean> }) {
  const b = brokerById.get(id)!;
  const rival = BROKERS.find((x) => x.id !== id)!;
  const now = useNow(15_000);
  const [mode, setMode] = useState<"short" | "put">("short");
  const [asset, setAsset] = useState("F:ponzi");
  const [units, setUnits] = useState(10);
  const [risk, setRisk] = useState<Risk | null>(null);
  const [strike, setStrike] = useState<StrikeKind>("atm");
  const [days, setDays] = useState<PutDays>(7);
  const wont = b.wont.find((w) => w.asset === asset);
  const price = useMemo(() => assetPrice(asset, now), [asset, now]);
  const open = marketOpen(now);
  const entry = price * (1 - b.slip);
  const collateral = risk ? entry * units * RISKS[risk].up : 0;
  const trig = risk ? triggerPrice(entry, collateral, units, risk) : null;
  const premium = putPremium(asset, price, strike, days) * (1 + b.slip) * units;
  const strikePrice = price * STRIKES[strike];
  const options = ASSETS.map((a) => ({ value: a.key, label: a.fund ? `${a.sym} ${assetName(a.key)} (hedge fund)` : `${a.sym} · ${assetName(a.key)}` }));
  return (
    <section className="grid gap-3 rounded-card border border-line bg-surface p-3" aria-label={`At ${b.name}`}>
      <div className="flex items-center gap-2">
        <Glyph name={`broker-${b.id}`} emoji={b.emoji} size={40} />
        <div className="min-w-0">
          <p className="font-serif text-lg leading-tight">{b.name}</p>
          <p className="text-xs text-muted">{b.tagline}</p>
        </div>
      </div>
      <Says who={b.who}>{b.hello}</Says>
      <Says who={b.who}>
        <span className="text-muted">About {castById.get(rival.who)!.name.split(" ")[0]}: </span>
        {b.aboutRival}
      </Says>
      <div className="grid grid-cols-2 gap-1 rounded-full border border-line p-1" role="tablist" aria-label="What to do">
        {(["short", "put"] as const).map((m) => (
          <button key={m} type="button" role="tab" aria-selected={mode === m} onClick={() => setMode(m)} className={"h-9 rounded-full text-sm font-semibold " + (mode === m ? "bg-accent text-accent-ink" : "text-muted")}>
            {m === "short" ? "Short it" : "Buy a put"}
          </button>
        ))}
      </div>
      <Picker label="Bet against" value={asset} onChange={setAsset} options={options} className="h-11 w-full rounded-lg border border-line bg-bg px-3 text-left text-sm" />
      {wont ? (
        <Says who={b.who}>{wont.line}</Says>
      ) : (
        <>
          <div className="flex items-center justify-between text-sm">
            <span className="text-muted">Price now</span>
            <span className="font-mono">{usd(price)}</span>
          </div>
          <label className="flex items-center gap-2 text-sm">
            <span className="flex-1 text-muted">{asset.startsWith("F:") ? "Units" : "Shares"}</span>
            <button type="button" className={btn} aria-label="Fewer" onClick={() => setUnits((u) => Math.max(1, u - (u > 10 ? 10 : 1)))}>
              −
            </button>
            <input
              inputMode="numeric"
              aria-label="How many"
              value={units}
              onChange={(e) => setUnits(Math.max(1, Math.min(100, Math.floor(Number(e.target.value) || 1))))}
              className="h-10 w-16 rounded-lg border border-line bg-transparent text-center font-mono"
            />
            <button type="button" className={btn} aria-label="More" onClick={() => setUnits((u) => Math.min(100, u + (u >= 10 ? 10 : 1)))}>
              +
            </button>
          </label>
          {mode === "short" ? (
            <>
              <p className="text-xs font-semibold uppercase tracking-wide text-muted">How much risk?</p>
              <div className="grid gap-2" role="radiogroup" aria-label="How much risk">
                {([1, 2, 3] as Risk[]).map((r) => (
                  <button key={r} type="button" role="radio" aria-checked={risk === r} onClick={() => setRisk(r)} className={"rounded-xl border p-2.5 text-left text-sm " + (risk === r ? "border-accent bg-elevated" : "border-line")}>
                    <span className="font-semibold">
                      {r}. {RISKS[r].name}
                    </span>{" "}
                    <span className="text-muted">({Math.round(RISKS[r].up * 100)}% up front)</span>
                    <span className="mt-0.5 block text-xs leading-snug">“{RISKS[r].line}”</span>
                  </button>
                ))}
              </div>
              {risk ? (
                <dl className="grid grid-cols-2 gap-x-3 gap-y-1 rounded-xl bg-elevated p-2.5 text-xs">
                  <dt className="text-muted">You sell at</dt>
                  <dd className="text-right font-mono">{usd(entry)}</dd>
                  <dt className="text-muted">Up front</dt>
                  <dd className="text-right font-mono">{usd(collateral + b.commission)}</dd>
                  <dt className="text-muted">Borrow</dt>
                  <dd className="text-right font-mono">{usd(b.borrow * entry * units)}/day</dd>
                  <dt className="text-muted">{risk === 1 ? "Margin call at" : risk === 2 ? "Closes at" : "Closes"}</dt>
                  <dd className="text-right font-mono">{trig != null ? usd(trig) : "never"}</dd>
                  <dt className="col-span-2 mt-1 text-muted">
                    {risk === 1
                      ? `If it climbs to ${usd(trig!)}, ${castById.get(b.who)!.name.split(" ")[0]} closes you out with ${Math.round((1 - MARGIN_CALL) * 100)}% of your collateral left.`
                      : risk === 2
                        ? `The most you can lose is what you put up.`
                        : `No limit: every dollar it climbs is ${usd(units)} more you owe.`}
                  </dt>
                </dl>
              ) : null}
              <button
                type="button"
                className={primary}
                disabled={busy || !risk || !open}
                onClick={() => void act(async () => (await import("@/lib/broker-desk")).openShort({ data: { broker: id, asset, units, risk: risk! } }))}
              >
                {!open ? "Market's closed" : risk ? `Short ${units} at ${b.name}` : "Pick how much risk"}
              </button>
            </>
          ) : (
            <>
              <div className="grid grid-cols-2 gap-1 rounded-full border border-line p-1" role="radiogroup" aria-label="Strike">
                {(Object.keys(STRIKES) as StrikeKind[]).map((k) => (
                  <button key={k} type="button" role="radio" aria-checked={strike === k} onClick={() => setStrike(k)} className={"h-9 rounded-full text-xs font-semibold " + (strike === k ? "bg-accent text-accent-ink" : "text-muted")}>
                    {k === "atm" ? "At today's price" : "10% under"}
                  </button>
                ))}
              </div>
              <div className="grid grid-cols-3 gap-1 rounded-full border border-line p-1" role="radiogroup" aria-label="Expires in">
                {PUT_DAYS.map((d) => (
                  <button key={d} type="button" role="radio" aria-checked={days === d} onClick={() => setDays(d)} className={"h-9 rounded-full text-xs font-semibold " + (days === d ? "bg-accent text-accent-ink" : "text-muted")}>
                    {d} days
                  </button>
                ))}
              </div>
              <dl className="grid grid-cols-2 gap-x-3 gap-y-1 rounded-xl bg-elevated p-2.5 text-xs">
                <dt className="text-muted">Strike</dt>
                <dd className="text-right font-mono">{usd(strikePrice)}</dd>
                <dt className="text-muted">Premium</dt>
                <dd className="text-right font-mono">{usd(premium + b.commission)}</dd>
                <dt className="text-muted">Pays off under</dt>
                <dd className="text-right font-mono">{usd(strikePrice - premium / units)}</dd>
                <dt className="col-span-2 mt-1 text-muted">
                  At the close in {days} days: if it's under {usd(strikePrice)}, you get the difference on each. If not, the premium's gone. That's the most you can lose.
                </dt>
              </dl>
              <button type="button" className={primary} disabled={busy || !open} onClick={() => void act(async () => (await import("@/lib/broker-desk")).buyPut({ data: { broker: id, asset, units, strike, days } }))}>
                {!open ? "Market's closed" : `Buy the put for ${usd(premium + b.commission)}`}
              </button>
            </>
          )}
        </>
      )}
    </section>
  );
}

function Positions({ desk, busy, act }: { desk: Desk; busy: boolean; act: (fn: () => Promise<Desk>) => Promise<boolean> }) {
  const shorts = desk.shorts.filter((s) => !s.closed);
  const puts = desk.puts.filter((p) => !p.settled);
  const done = [...desk.shorts.filter((s) => s.closed), ...desk.puts.filter((p) => p.settled)];
  if (!shorts.length && !puts.length && !done.length) return <p className="px-1 text-sm text-muted">No bets yet. Sit down with a broker above.</p>;
  return (
    <section className="grid gap-2" aria-label="Your bets">
      <h3 className="px-1 font-serif text-lg">Your bets</h3>
      <ul className="divide-y divide-line rounded-card border border-line bg-surface">
        {shorts.map((s) => {
          const pnl = s.value - s.collateral;
          return (
            <li key={s.id} className="p-3 text-sm" aria-label={`Short ${s.name}`}>
              <div className="flex items-center gap-2">
                <span className="min-w-0 flex-1">
                  <b>Short</b> {s.units} {s.name}
                  <span className="block text-xs text-muted">
                    {brokerById.get(s.broker)!.name} · {RISKS[s.risk].name} · sold at {usd(s.entry)}, now {usd(s.price)}
                    {s.trigger != null ? ` · closes at ${usd(s.trigger)}` : ""}
                  </span>
                </span>
                <span className={"font-mono text-sm " + (pnl >= 0 ? "text-[#3f9c6b]" : "text-[#e2553f]")}>{usd(pnl)}</span>
              </div>
              <button type="button" className={btn + " mt-2 w-full"} disabled={busy} onClick={() => void act(async () => (await import("@/lib/broker-desk")).closeShort({ data: { id: s.id } }))}>
                Close it ({s.value >= 0 ? `get back ${usd(s.value)}` : `owe ${usd(-s.value)}`})
              </button>
            </li>
          );
        })}
        {puts.map((p) => (
          <li key={p.id} className="p-3 text-sm" aria-label={`Put on ${p.name}`}>
            <div className="flex items-center gap-2">
              <span className="min-w-0 flex-1">
                <b>Put</b> {p.units} {p.name}
                <span className="block text-xs text-muted">
                  {brokerById.get(p.broker)!.name} · strike {usd(p.strike)}, now {usd(p.price)} · paid {usd(p.premium)}
                </span>
              </span>
              <span className="font-mono text-sm">{usd(p.worth)}</span>
            </div>
          </li>
        ))}
        {done.slice(0, 8).map((x) =>
          "entry" in x ? (
            <li key={x.id} className="p-3 text-xs text-muted">
              Short {x.units} {x.name}: {x.closed!.how}, {usd(x.closed!.returned - x.collateral)}
            </li>
          ) : (
            <li key={x.id} className="p-3 text-xs text-muted">
              Put {x.units} {x.name}: {x.settled!.paid > 0 ? `paid ${usd(x.settled!.paid)}` : "expired worthless"} (cost {usd(x.premium)})
            </li>
          ),
        )}
      </ul>
    </section>
  );
}
