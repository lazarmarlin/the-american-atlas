/**
 * Cheapskate Outdoors, inside the truck stop: blister packs on a pegboard with star price stickers, a
 * bargain bin to dig through (twice a day: whatever's turned up in it, the same for everyone that day),
 * and the "Squatchmastr" behind the register. Nobody says it's a knockoff. It says "positivly" on the box.
 */
import { useEffect, useState } from "react";
import { Glyph } from "@/components/glyph";
import { useWallet } from "@/lib/hunt-wallet";
import { marketDay } from "@/lib/photo-market";
import { brandById, SHOPS, type BrandId } from "@/lib/brands";
import { CARD, GameFrame, INK, MUTED, Toast } from "@/components/hollow-games/frame";
import { allKinds, buyOne, cantBuy, isKit, kindGlyph, kindName, makeColor, makeName, priceOf, itemName, lower, shortName, type Kind, type Make } from "@/components/hollow-games/shop-data";
import * as sfx from "@/lib/sfx";

const RED = "#c41e3a";
/** Rhonda's honest-ish word on each brand. */
const RHONDA: Partial<Record<BrandId, string>> = {
  cheapskate: "Works till it doesn't.",
  blurrytech: "Every photo is evidence of something.",
  grainy: "Clarity is overrated, says the box.",
  hoaxmart: "Fools most people. Most.",
  squatchmastr: "Don't ask me why it's so cheap. I don't know why.",
};
const ON_PEGS: BrandId[] = ["cheapskate", "blurrytech", "grainy", "hoaxmart"];

function seeded(seed: string) {
  let h = 2166136261;
  for (const c of seed) h = Math.imul(h ^ c.charCodeAt(0), 16777619);
  return () => {
    h = Math.imul(h ^ (h >>> 15), 2246822507);
    h = Math.imul(h ^ (h >>> 13), 3266489909);
    return ((h ^= h >>> 16) >>> 0) / 4294967296;
  };
}

const DIGS_KEY = "hollow-bin-digs";
function digsToday(day: number): number {
  try {
    const [d, n] = (localStorage.getItem(DIGS_KEY) ?? "").split(":").map(Number);
    return d === day ? (n ?? 0) : 0;
  } catch {
    return 0;
  }
}

export function Cheapskate({ onBack }: { onBack: () => void }) {
  const wallet = useWallet((s) => s.wallet);
  const day = marketDay();
  const [tab, setTab] = useState<"peg" | "bin" | "reg">("peg");
  const [sel, setSel] = useState<string | null>(null);
  const [dug, setDug] = useState(() => digsToday(day));
  const [shake, setShake] = useState(false);
  const [busy, setBusy] = useState(false);
  const [toast, setToast] = useState<string | null>(null);
  useEffect(() => {
    if (!toast) return;
    const t = window.setTimeout(() => setToast(null), 2600);
    return () => window.clearTimeout(t);
  }, [toast]);

  const shop = SHOPS.find((s) => s.id === "cheapskate")!;
  const stock: [Kind, Make][] = allKinds.flatMap((k) => shop.brands.filter((b): b is BrandId => b !== "plain" && brandById.get(b as BrandId)!.makes.includes(k)).map((b) => [k, b] as [Kind, Make])).filter(([k, m]) => wallet && priceOf(wallet, k, m));
  const pegs = stock.filter(([, m]) => ON_PEGS.includes(m as BrandId));
  const fakes = stock.filter(([, m]) => m === "squatchmastr");
  // The bin: what turned up today, three per dig, the same for everyone.
  const finds = (n: number) => {
    const r = seeded(`bin|${day}|${n}`);
    return [0, 1, 2].map(() => stock[Math.floor(r() * stock.length)]!).filter(Boolean);
  };
  const binFinds = dug > 0 ? finds(dug) : [];

  const buy = async (k: Kind, m: Make) => {
    if (busy) return;
    setBusy(true);
    try {
      await buyOne("cheapskate", k, m);
      sfx.cash();
      setToast(`Rhonda rings it up: ${itemName(k, m)}.`);
      setSel(null);
    } catch (e) {
      setToast(e instanceof Error ? e.message : "That didn't go through.");
    } finally {
      setBusy(false);
    }
  };
  const dig = () => {
    if (dug >= 2) return;
    const n = dug + 1;
    setDug(n);
    try {
      localStorage.setItem(DIGS_KEY, `${day}:${n}`);
    } catch {
      /* private mode */
    }
    sfx.swoosh();
    setShake(true);
    window.setTimeout(() => setShake(false), 700);
  };
  const [sk, sm] = (sel ?? "|").split("|") as [Kind, Make];
  const selPrice = sel && wallet ? priceOf(wallet, sk, sm) : null;

  return (
    <GameFrame title="Cheapskate Outdoors" sub="Inside the truck stop · open 24 hours" keeper={{ who: "Rhonda, register", says: "Bin's on the left. Good stuff's behind me. Don't ask what makes it good.", mark: "R", tint: RED }} onBack={onBack}>
      <div role="tablist" aria-label="Where to look" className="flex shrink-0 gap-1.5 px-2.5 pb-2">
        {(
          [
            ["peg", "Pegboard"],
            ["bin", "Bargain bin"],
            ["reg", "By the register"],
          ] as const
        ).map(([id, name]) => (
          <button key={id} type="button" role="tab" aria-selected={tab === id} onClick={() => (setTab(id), setSel(null))} className="h-[38px] flex-1 rounded-full border-2 text-[13px] font-semibold" style={{ borderColor: tab === id ? RED : INK, background: tab === id ? RED : "transparent", color: tab === id ? "#fff" : INK }}>
            {name}
          </button>
        ))}
      </div>
      <main className="relative mx-2.5 mb-2 min-h-0 flex-1 overflow-hidden rounded-md" style={{ backgroundColor: "#d8cdb4", backgroundImage: "radial-gradient(circle, #8f8570 2px, transparent 2.6px)", backgroundSize: "18px 18px", boxShadow: "inset 0 0 0 3px #b9ad92" }}>
        {!wallet ? <p className="p-6 text-center text-sm">Rhonda's finding the lights…</p> : null}
        {wallet && tab === "peg" ? (
          <div className="grid h-full grid-cols-3 content-start gap-x-2 gap-y-3.5 overflow-y-auto p-2 pt-3 [scrollbar-width:none]">
            {pegs.map(([k, m], i) => {
              const id = `${k}|${m}`;
              const on = sel === id;
              const price = priceOf(wallet, k, m)!;
              return (
                <button
                  key={id}
                  type="button"
                  onClick={() => setSel(on ? null : id)}
                  aria-pressed={on}
                  aria-label={`${makeName(m)} ${kindName(k)}, $${price}`}
                  className="relative rounded text-center transition-transform"
                  style={{ background: CARD, boxShadow: "0 3px 5px rgba(0,0,0,.25)", transform: `rotate(${((i % 3) - 1) * 1.5}deg) translateY(${on ? -6 : 0}px)`, outline: on ? `3px solid ${RED}` : undefined, outlineOffset: 2 }}
                >
                  <span aria-hidden className="mx-auto mt-0.5 mb-0.5 block h-2 w-3.5 rounded-t-full border-2 border-b-0" style={{ borderColor: "#8f8570" }} />
                  <span className="block truncate py-0.5 text-[9px] font-extrabold tracking-wide text-white uppercase" style={{ background: makeColor(m) }}>
                    {shortName(m)}
                  </span>
                  <span aria-hidden className="mx-auto my-1.5 grid h-11 w-[50px] place-items-center rounded-[14px]" style={{ background: "rgba(255,255,255,.55)", boxShadow: "inset 0 0 0 1.5px rgba(255,255,255,.9), 0 2px 3px rgba(0,0,0,.15)" }}>
                    <Glyph name={k} emoji={kindGlyph(k)} size={28} paper />
                  </span>
                  <span className="block px-1 pb-1.5 text-[10.5px] leading-tight font-semibold">{kindName(k)}</span>
                  <span aria-hidden className="absolute top-[18px] right-0.5 z-[1] grid size-10 rotate-12 place-items-center text-[11px] font-extrabold" style={{ background: "#ffe03a", color: RED, clipPath: "polygon(50% 0,61% 30%,95% 25%,70% 50%,95% 75%,61% 70%,50% 100%,39% 70%,5% 75%,30% 50%,5% 25%,39% 30%)" }}>
                    ${price}
                  </span>
                </button>
              );
            })}
          </div>
        ) : null}
        {wallet && tab === "bin" ? (
          <div className="flex h-full flex-col items-center justify-center gap-3 p-3" style={{ background: "#cfc3a8" }}>
            <p className="font-hand -rotate-3 text-[28px] leading-none" style={{ color: RED }}>
              Whatever's in the bin, it's in the bin!!
            </p>
            <div aria-hidden className={"relative h-[120px] w-[240px] rounded-[4px_4px_20px_20px] border-4 " + (shake ? "motion-safe:animate-[dig_.35s_ease_2]" : "")} style={{ borderColor: "#5a5a52", background: "repeating-linear-gradient(90deg, transparent 0 14px, #5a5a52 14px 16px), repeating-linear-gradient(0deg, transparent 0 14px, #5a5a52 14px 16px), #9a8e74", boxShadow: "0 6px 0 #3a3a34" }}>
              <span className="absolute inset-x-2.5 top-3 flex flex-wrap justify-center gap-0.5 text-[28px] leading-none">{dug ? "🧤🔋🥾🪢" : "🧤🔭🔋🥾🎥🦍🪢🧱📷"}</span>
            </div>
            {binFinds.length ? (
              <div className="flex gap-2">
                {binFinds.map(([k, m], i) => {
                  const price = priceOf(wallet, k, m)!;
                  const why = cantBuy(wallet, k, m);
                  return (
                    <button key={i} type="button" disabled={busy || Boolean(why)} onClick={() => void buy(k, m)} aria-label={`${makeName(m)} ${kindName(k)}, $${price}${why ? `: ${why}` : ""}`} className="w-[98px] rounded-md border-2 px-1 py-2 disabled:opacity-60" style={{ borderColor: INK, background: CARD }}>
                      <Glyph name={k} emoji={kindGlyph(k)} size={26} paper />
                      <span className="block text-[11.5px] leading-tight font-semibold">
                        {itemName(k, m)}
                      </span>
                      <span className="block font-extrabold" style={{ color: RED }}>
                        ${price}
                      </span>
                      <span className="block text-[10.5px]" style={{ color: MUTED }}>
                        {why ?? "Grab it"}
                      </span>
                    </button>
                  );
                })}
              </div>
            ) : null}
            <button type="button" disabled={dug >= 2} onClick={dig} className="h-[46px] rounded-full px-5 font-bold disabled:opacity-60" style={{ background: dug >= 2 ? "#b9ad92" : INK, color: dug >= 2 ? "#5a5446" : "#f5eede" }}>
              {dug >= 2 ? "That's it till tomorrow" : `Dig in · ${2 - dug} dig${2 - dug === 1 ? "" : "s"} left today`}
            </button>
          </div>
        ) : null}
        {wallet && tab === "reg" ? (
          <div className="flex h-full flex-col justify-end" style={{ background: "linear-gradient(#e8e2d0 0 40%, #b9ad92 40%)" }}>
            <div className="mx-3 flex max-h-full flex-col gap-2 overflow-y-auto rounded-t-md p-3" style={{ background: "linear-gradient(rgba(220,240,250,.6), rgba(180,210,225,.35))", boxShadow: "inset 0 0 0 2px rgba(255,255,255,.8)" }}>
              {fakes.map(([k, m]) => {
                const price = priceOf(wallet, k, m)!;
                const real = priceOf(wallet, k, "squatchmaster");
                const why = cantBuy(wallet, k, m);
                return (
                  <div key={k} className="flex items-center gap-3">
                    <span aria-hidden className="flex h-[60px] w-[74px] shrink-0 flex-col overflow-hidden rounded" style={{ background: INK, boxShadow: "0 3px 6px rgba(0,0,0,.35)" }}>
                      <span className="py-0.5 text-center text-[8.5px] font-extrabold tracking-wide" style={{ background: brandById.get("squatchmastr")!.color, color: "#2a1a08" }}>
                        SQUATCHMASTR
                      </span>
                      <span className="grid flex-1 place-items-center">
                        <Glyph name={k} emoji={kindGlyph(k)} size={26} />
                      </span>
                    </span>
                    <div className="min-w-0 flex-1">
                      <p className="font-serif text-[16px] leading-tight font-semibold">Squatchmastr {lower(kindName(k))}</p>
                      <p className="text-[12px]">
                        {real ? <s style={{ color: MUTED }}>${real}</s> : null} <b className="text-[16px]" style={{ color: RED }}>${price}</b>
                      </p>
                    </div>
                    <button type="button" disabled={busy || Boolean(why)} onClick={() => void buy(k, m)} className="h-10 shrink-0 rounded-full px-3 text-[12.5px] font-semibold disabled:opacity-50" style={{ background: INK, color: "#f5eede" }}>
                      {why ? (why.startsWith("You already") ? "Got one" : "Can't") : "Buy it"}
                    </button>
                  </div>
                );
              })}
              <p className="pt-1 text-[11.5px]" style={{ color: "#3a4a52" }}>
                Behind the glass, not on the pegs. Rhonda won't meet your eye.{" "}
                {RHONDA.squatchmastr}
              </p>
            </div>
          </div>
        ) : null}
      </main>
      {tab === "peg" && sel && selPrice ? (
        <div className="mx-2.5 mb-1 flex shrink-0 items-center gap-2.5 rounded-md px-3 py-2.5" style={{ background: CARD, boxShadow: "0 2px 6px rgba(0,0,0,.2)" }}>
          <div className="min-w-0 flex-1">
            <p className="font-serif text-[17px] leading-tight font-semibold">
              {itemName(sk, sm)}
            </p>
            <p className="text-[12px]" style={{ color: "#4a4438" }}>
              {RHONDA[sm as BrandId] ?? ""} {isKit(sk) ? "Kit: goes to your station." : `In your bag: ${wallet!.gear[sk] ?? 0} of ${wallet!.gearCap}.`}
            </p>
            {cantBuy(wallet!, sk, sm) ? (
              <p className="text-[11px]" style={{ color: RED }}>
                {cantBuy(wallet!, sk, sm)}
              </p>
            ) : null}
          </div>
          <button type="button" disabled={busy || Boolean(cantBuy(wallet!, sk, sm))} onClick={() => void buy(sk, sm)} className="h-[50px] w-[86px] shrink-0 rounded-md text-[12px] leading-tight font-bold text-white disabled:opacity-50" style={{ background: RED }}>
            Grab it
            <br />
            <b className="text-[16px]">${selPrice}</b>
          </button>
        </div>
      ) : null}
      <Toast text={toast} />
    </GameFrame>
  );
}
