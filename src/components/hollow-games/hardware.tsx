/**
 * Brandt Hardware, the Ridgeway Outfitters dealer: aisle signs to walk between, each brand a different
 * box on the same shelf with Hal's note on it, two boxes side by side to compare, and a basket you
 * check out at the counter (a paper receipt: your shareholder stamp, and how full your bag gets).
 */
import { useEffect, useState } from "react";
import { Glyph } from "@/components/glyph";
import { useWallet } from "@/lib/hunt-wallet";
import { loadPortfolio, useExchange } from "@/lib/exchange-store";
import { useBackClose } from "@/lib/sheet-back";
import { CARD, GameFrame, GOLD, INK, MUTED, Toast } from "@/components/hollow-games/frame";
import { AISLES, buyOne, cantBuy, isKit, kindGlyph, kindName, kindWhat, makeColor, makeName, makesAt, priceOf, shareholder, stars, itemName, shortName, type Kind, type Make } from "@/components/hollow-games/shop-data";
import * as sfx from "@/lib/sfx";
import { STATIONS, STATION_KINDS, STATION_LEVEL, type StationLook } from "@/lib/photo-market";
import { HOME_HOLDS } from "@/lib/station";

/** Hal's note on each box. */
const HAL: Partial<Record<Make, string>> = { plain: "Does the job", abominable: "Plain, nicer box", wobbleton: "Cheap. Wobbles.", probably: "Tough as boots", rumor: "Juicier reading" };
const dots = (n: number) => "●".repeat(n) + "○".repeat(5 - n);
const key = (k: Kind, m: Make) => `${k}|${m}`;
const split = (id: string) => id.split("|") as [Kind, Make];

export function Hardware({ onBack }: { onBack: () => void }) {
  const wallet = useWallet((s) => s.wallet);
  const holdings = useExchange((s) => s.portfolio?.holdings);
  const [aisle, setAisle] = useState(0);
  const [sel, setSel] = useState<string[]>([]);
  const [basket, setBasket] = useState<string[]>([]);
  const [receipt, setReceipt] = useState(false);
  const [toast, setToast] = useState<string | null>(null);
  useEffect(() => void loadPortfolio(), []);
  useEffect(() => {
    if (!toast) return;
    const t = window.setTimeout(() => setToast(null), 2600);
    return () => window.clearTimeout(t);
  }, [toast]);
  const pick = (id: string) => setSel((s) => (s.includes(id) ? s.filter((x) => x !== id) : [...s.slice(-1), id]));
  // The last sign: Hal's board of field stations (a bigger home), past the aisles.
  const stationsAisle = aisle === AISLES.length;
  const rows = (AISLES[aisle]?.kinds ?? []).map((k) => ({ k, makes: makesAt("ridgeway", k).filter((m) => wallet && priceOf(wallet, k, m)) })).filter((r) => r.makes.length);
  const info = (id: string) => {
    const [k, m] = split(id);
    return { k, m, name: `${itemName(k, m)}`, price: wallet ? (priceOf(wallet, k, m) ?? 0) : 0, why: wallet ? cantBuy(wallet, k, m) : "…" };
  };
  const c = sel.map(info);

  return (
    <GameFrame title="Brandt Hardware" sub="Everyday gear: the middle of the road" keeper={{ who: "Hal Brandt", says: "Plain gear and the names I trust. I wrote what I think on every box.", mark: "H", tint: "#7d6c4a" }} onBack={onBack}>
      <div role="tablist" aria-label="Aisles" className="flex shrink-0 gap-1.5 overflow-x-auto px-2.5 pb-2 [scrollbar-width:none]">
        {AISLES.map((a, i) => (
          <button
            key={a.name}
            type="button"
            role="tab"
            aria-selected={aisle === i}
            onClick={() => setAisle(i)}
            className="shrink-0 rounded border-2 px-3 py-1 text-left text-[13px] leading-tight font-bold"
            style={{ borderColor: INK, background: aisle === i ? "#2f5a3a" : "transparent", color: aisle === i ? "#f5eede" : INK }}
          >
            <span className="block text-[12px] opacity-80">Aisle {i + 1}</span>
            {a.name}
          </button>
        ))}
        <button
          type="button"
          role="tab"
          aria-selected={stationsAisle}
          onClick={() => setAisle(AISLES.length)}
          className="shrink-0 rounded border-2 px-3 py-1 text-left text-[13px] leading-tight font-bold"
          style={{ borderColor: INK, background: stationsAisle ? "#2f5a3a" : "transparent", color: stationsAisle ? "#f5eede" : INK }}
        >
          <span className="block text-[12px] opacity-80">Out back</span>
          Field stations
        </button>
      </div>
      <main className="mx-2.5 min-h-0 flex-1 overflow-y-auto rounded-t-lg px-2 [scrollbar-width:none]" style={{ background: "#3a2a1a", boxShadow: "inset 0 0 0 4px #5a4128" }}>
        {!wallet ? <p className="p-6 text-center text-sm" style={{ color: "#f3e6cc" }}>Hal's finding the lights…</p> : null}
        {stationsAisle && wallet ? <StationBoard onToast={setToast} /> : null}
        {rows.map(({ k, makes }) => (
          <div key={k} className="pt-2.5">
            <div className="flex min-h-[86px] items-end gap-3 px-1">
              {makes.map((m) => {
                const id = key(k, m);
                const on = sel.includes(id);
                const price = priceOf(wallet!, k, m)!;
                return (
                  <button
                    key={m}
                    type="button"
                    onClick={() => pick(id)}
                    aria-pressed={on}
                    aria-label={`${makeName(m)} ${kindName(k)}, $${price}, ${HAL[m] ?? ""}`}
                    className="relative w-[78px] shrink-0 rounded-[3px] text-center transition-transform"
                    style={{ background: "#d9c49a", boxShadow: "0 2px 0 rgba(0,0,0,.35)", transform: on ? "translateY(-8px)" : undefined, outline: on ? `3px solid ${GOLD}` : undefined, outlineOffset: 2 }}
                  >
                    <span className="block truncate px-1 text-[8.5px] leading-[14px] font-bold tracking-wide" style={{ background: makeColor(m), color: m === "abominable" || m === "plain" || m === "rumor" ? "#24303a" : "#fff" }}>
                      {shortName(m)}
                    </span>
                    <span className="grid h-10 place-items-center">
                      <Glyph name={k} emoji={kindGlyph(k)} size={30} paper />
                    </span>
                    <span aria-hidden className="absolute top-[22px] -right-2.5 rotate-[10deg] rounded-[2px_6px_6px_2px] border px-1.5 text-[12px] font-bold" style={{ background: "#e7c98f", borderColor: "#a8864a", color: "#3a2a1a", boxShadow: "0 1px 2px rgba(0,0,0,.4)" }}>
                      ${price}
                    </span>
                    <span className="font-hand block px-1 pt-0.5 pb-1 text-[15px] leading-none" style={{ background: CARD, color: "#1f2a44" }}>
                      {HAL[m] ?? "Fine"}
                    </span>
                  </button>
                );
              })}
            </div>
            <div className="h-2.5" style={{ background: "#8a6438", boxShadow: "0 4px 0 #5a4128" }} />
            <p className="mt-1.5 mb-1 text-[12px] font-semibold" style={{ color: "#f3e6cc" }}>
              {kindName(k)}{" "}
              <span className="font-normal" style={{ color: "#c9b48a" }}>
                · {isKit(k) ? "kit, kept at your station" : `bag gear · ${wallet!.gear[k] ?? 0} of ${wallet!.gearCap} in your bag`}
              </span>
            </p>
          </div>
        ))}
      </main>
      <div className="mx-2.5 shrink-0 rounded-b-lg p-1.5" style={{ background: "#8a6438", display: stationsAisle && !basket.length ? "none" : undefined }}>
        <div className="rounded p-2.5" style={{ background: CARD }}>
          {c.length === 2 ? (
            <div className="grid grid-cols-[72px_1fr_1fr] items-center gap-y-1 text-[12px]">
              <span />
              <b className="truncate">{shortName(c[0]!.m)}</b>
              <b className="truncate">{shortName(c[1]!.m)}</b>
              <span style={{ color: MUTED }}>Works</span>
              <span aria-label={`${stars(c[0]!.m).works} of 5`}>{dots(stars(c[0]!.m).works)}</span>
              <span aria-label={`${stars(c[1]!.m).works} of 5`}>{dots(stars(c[1]!.m).works)}</span>
              <span style={{ color: MUTED }}>Holds up</span>
              <span aria-label={`${stars(c[0]!.m).holds} of 5`}>{dots(stars(c[0]!.m).holds)}</span>
              <span aria-label={`${stars(c[1]!.m).holds} of 5`}>{dots(stars(c[1]!.m).holds)}</span>
              <span style={{ color: MUTED }}>Price</span>
              <span>${c[0]!.price}</span>
              <span>${c[1]!.price}</span>
              <span />
              <AddButton x={c[0]!} onAdd={(id) => setBasket((b) => [...b, id])} id={sel[0]!} small />
              <AddButton x={c[1]!} onAdd={(id) => setBasket((b) => [...b, id])} id={sel[1]!} small />
            </div>
          ) : c.length === 1 ? (
            <div className="flex items-center gap-2.5">
              <div className="min-w-0 flex-1">
                <p className="font-serif text-[18px] leading-tight font-semibold">
                  {itemName(c[0]!.k, c[0]!.m)}
                </p>
                <p className="mt-0.5 text-[12px] leading-snug" style={{ color: "#4a4438" }}>
                  {kindWhat(c[0]!.k)}
                </p>
                <p className="mt-0.5 text-[12px]" style={{ color: MUTED }}>
                  {c[0]!.why ?? "Tap another box to compare."}
                </p>
              </div>
              <AddButton x={c[0]!} onAdd={(id) => setBasket((b) => [...b, id])} id={sel[0]!} />
            </div>
          ) : (
            <p className="text-[13px]" style={{ color: "#4a4438" }}>
              Tap a box to take it off the shelf. Tap a second to compare.
            </p>
          )}
          <button type="button" disabled={!basket.length} onClick={() => setReceipt(true)} className="mt-2 h-10 w-full rounded-full border-2 text-[13px] font-semibold disabled:opacity-50" style={{ borderColor: INK }}>
            Basket: {basket.length} · Check out at the counter
          </button>
        </div>
      </div>
      {receipt && wallet ? (
        <Receipt
          lines={basket.map(info)}
          holdings={holdings}
          onClose={() => setReceipt(false)}
          onRemove={(i) => setBasket((b) => b.filter((_, j) => j !== i))}
          onPaid={(msg, left) => {
            setBasket(left);
            setReceipt(false);
            setToast(msg);
          }}
        />
      ) : null}
      <Toast text={toast} />
    </GameFrame>
  );
}

function AddButton({ x, id, onAdd, small = false }: { x: { price: number; why: string | null }; id: string; onAdd: (id: string) => void; small?: boolean }) {
  return (
    <button
      type="button"
      disabled={Boolean(x.why)}
      onClick={() => onAdd(id)}
      className={(small ? "mt-1 h-9 text-[12px]" : "h-[52px] w-[92px] text-[12px]") + " shrink-0 rounded-md px-2 leading-tight font-semibold disabled:opacity-40"}
      style={{ background: INK, color: "#f5eede" }}
    >
      Add to basket
      {small ? null : (
        <>
          <br />
          <b className="text-[16px]" style={{ color: GOLD }}>
            ${x.price}
          </b>
        </>
      )}
    </button>
  );
}

type Line = { k: Kind; m: Make; name: string; price: number };

/** The paper receipt at the counter. Paying buys each thing in turn; anything that doesn't go through stays in the basket. */
function Receipt({ lines, holdings, onClose, onRemove, onPaid }: { lines: Line[]; holdings: { sym: string; shares: number }[] | undefined; onClose: () => void; onRemove: (i: number) => void; onPaid: (msg: string, left: string[]) => void }) {
  useBackClose(onClose);
  const wallet = useWallet((s) => s.wallet)!;
  const [busy, setBusy] = useState(false);
  const total = lines.reduce((s, l) => s + l.price, 0);
  const stamps = [...new Set(lines.map((l) => l.m))].map((m) => ({ m, ...shareholder(m, holdings) })).filter((s) => s.off > 0);
  const bagKinds = [...new Set(lines.filter((l) => !isKit(l.k)).map((l) => l.k))];
  const pay = async () => {
    setBusy(true);
    const left: string[] = [];
    let bought = 0;
    let why = "";
    for (const l of lines) {
      try {
        await buyOne("ridgeway", l.k, l.m);
        bought++;
      } catch (e) {
        left.push(`${l.k}|${l.m}`);
        why ||= e instanceof Error ? e.message : "That didn't go through.";
      }
    }
    if (bought) sfx.cash();
    setBusy(false);
    onPaid(left.length ? `Bought ${bought}. ${why}` : `Paid. Hal bags it up: ${bought} thing${bought === 1 ? "" : "s"}.`, left);
  };
  return (
    <div className="fixed inset-0 z-[70] flex items-end justify-center px-4 pb-24" style={{ background: "rgba(42,38,32,.55)" }} onClick={onClose}>
      <div
        role="dialog"
        aria-label="Your receipt"
        onClick={(e) => e.stopPropagation()}
        className="relative w-full max-w-[320px] px-4.5 pt-4 pb-7 font-mono text-[13px]"
        style={{ background: "#fffdf6", color: INK, boxShadow: "0 10px 30px rgba(0,0,0,.4)", mask: "conic-gradient(from -45deg at bottom, #0000, #000 1deg 89deg, #0000 90deg) 50% / 14px 100%", WebkitMask: "conic-gradient(from -45deg at bottom, #0000, #000 1deg 89deg, #0000 90deg) 50% / 14px 100%" }}
      >
        <p className="text-center font-bold">BRANDT HARDWARE</p>
        <p className="mb-2 text-center text-[12px]">Ridgeway Outfitters dealer</p>
        {lines.map((l, i) => (
          <p key={i} className="my-0.5 flex items-center justify-between gap-2">
            <button type="button" onClick={() => onRemove(i)} aria-label={`Take ${l.name} out`} className="shrink-0 text-[12px]" style={{ color: MUTED }}>
              ✕
            </button>
            <span className="min-w-0 flex-1 truncate">{l.name}</span>
            <span>${l.price}</span>
          </p>
        ))}
        <p className="mt-1.5 flex justify-between border-t border-dashed pt-1.5 font-bold" style={{ borderColor: "#8a7f68" }}>
          <span>TOTAL</span>
          <span>${total}</span>
        </p>
        {stamps.length ? (
          <span aria-label="Shareholder prices included" className="absolute top-10 right-3.5 -rotate-12 rounded border-[2.5px] px-1.5 py-0.5 text-center font-sans text-[12px] leading-tight font-bold" style={{ borderColor: "rgba(176,48,42,.85)", color: "rgba(176,48,42,.85)" }}>
            SHAREHOLDER
            {stamps.map((s) => (
              <span key={s.m} className="block">
                {s.shares} {s.sym} · {Math.round(s.off * 100)}% off
              </span>
            ))}
          </span>
        ) : null}
        {bagKinds.length ? (
          <div className="mt-3 font-sans">
            <p className="mb-1 text-[12px] font-semibold">Your bag after this</p>
            {bagKinds.map((k) => {
              const have = wallet.gear[k] ?? 0;
              const adding = lines.filter((l) => l.k === k).length;
              const cap = wallet.gearCap;
              return (
                <div key={k} className="mb-1.5" aria-label={`${kindName(k)}: ${Math.min(cap, have + adding)} of ${cap}`}>
                  <p className="text-[12px]" style={{ color: MUTED }}>
                    {kindName(k)}: {Math.min(cap, have + adding)} of {cap}
                    {have + adding > cap ? " (no room for the rest)" : ""}
                  </p>
                  <div aria-hidden className="flex gap-0.5">
                    {Array.from({ length: cap }, (_, i) => (
                      <span key={i} className="h-3 flex-1 rounded-[2px] border" style={{ borderColor: INK, background: i < have ? "#8a7f68" : i < have + adding ? GOLD : "transparent" }} />
                    ))}
                  </div>
                </div>
              );
            })}
          </div>
        ) : null}
        {lines.some((l) => isKit(l.k)) ? (
          <p className="mt-1 font-sans text-[12px]" style={{ color: MUTED }}>
            Kit goes home to your station. One you already have in another brand goes in your spares.
          </p>
        ) : null}
        <div className="mt-3 flex gap-2 font-sans">
          <button type="button" onClick={onClose} className="h-11 flex-1 rounded-full border-2 font-semibold" style={{ borderColor: INK }}>
            Keep shopping
          </button>
          <button type="button" disabled={busy || !lines.length || total > wallet.cash} onClick={() => void pay()} className="h-11 flex-1 rounded-full font-semibold disabled:opacity-50" style={{ background: INK, color: "#f5eede" }}>
            {busy ? "Ringing up…" : total > wallet.cash ? "Not enough cash" : `Pay $${total}`}
          </button>
        </div>
      </div>
    </div>
  );
}

/** Out back at Hal's: the field stations, a bigger home for your furniture and pets, and moving into one you own. */
function StationBoard({ onToast }: { onToast: (t: string) => void }) {
  const wallet = useWallet((s) => s.wallet)!;
  const [busy, setBusy] = useState<StationLook | null>(null);
  const act = async (st: StationLook, owned: boolean) => {
    if (busy) return;
    setBusy(st);
    try {
      const { buyItem, setStation } = await import("@/lib/bounty");
      if (!owned) {
        useWallet.getState().set(await buyItem({ data: { item: `station:${st}` } }));
        sfx.cash();
      }
      useWallet.getState().set(await setStation({ data: { station: st } }));
      onToast(owned ? `You've moved into the ${STATIONS[st].name.toLowerCase()}.` : `Hal hands you the keys. The ${STATIONS[st].name.toLowerCase()} is your station now.`);
    } catch (e) {
      onToast(e instanceof Error ? e.message : "That didn't go through.");
    } finally {
      setBusy(null);
    }
  };
  return (
    <div className="py-2.5">
      <p className="px-1 pb-2 text-[13px] leading-snug" style={{ color: "#f3e6cc" }}>
        A bigger station is a bigger room: more furniture out, happier pets. Buy one once and move between the ones you own any time.
      </p>
      <ul className="grid gap-2">
        {STATION_KINDS.map((st) => {
          const look = STATIONS[st];
          const owned = st === "tent" || wallet.stations.includes(st);
          const home = wallet.station === st;
          const price = wallet.prices[`station:${st}`] ?? look.price;
          return (
            <li key={st} className="flex items-center gap-3 rounded-[6px] p-2.5" style={{ background: CARD, boxShadow: "0 2px 0 rgba(0,0,0,.35)", outline: home ? `3px solid ${GOLD}` : undefined }}>
              <span className="grid size-14 shrink-0 place-items-center rounded-[6px]" style={{ background: look.bg }}>
                <Glyph name={`station-${st}`} emoji={look.emoji} size={46} />
              </span>
              <span className="min-w-0 flex-1">
                <span className="block font-serif text-[16px] leading-tight font-semibold" style={{ color: INK }}>
                  {look.name}
                </span>
                <span className="block text-[12.5px] leading-snug" style={{ color: MUTED }}>
                  Room for {HOME_HOLDS[st] ?? 8} pieces{STATION_LEVEL[st] > 1 ? ` · hunter level ${STATION_LEVEL[st]}+` : ""}
                </span>
              </span>
              {home ? (
                <span className="shrink-0 rounded-full px-3 py-1.5 text-[13px] font-semibold" style={{ background: "#2f5a3a", color: "#f5eede" }}>
                  Home
                </span>
              ) : (
                <button
                  type="button"
                  disabled={busy !== null || (!owned && wallet.cash < price)}
                  onClick={() => void act(st, owned)}
                  className="h-10 shrink-0 rounded-full px-3.5 text-[14px] font-semibold disabled:opacity-50"
                  style={owned ? { border: `2px solid ${INK}`, color: INK } : { background: INK, color: "#f5eede" }}
                >
                  {busy === st ? "…" : owned ? "Move in" : `Buy · $${price}`}
                </button>
              )}
            </li>
          );
        })}
      </ul>
    </div>
  );
}
