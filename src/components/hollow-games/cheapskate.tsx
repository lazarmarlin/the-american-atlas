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
  // What you can see in the bin before you dig: a jumble of today's stock, the same all day.
  const heap: Kind[] = (() => {
    const r = seeded(`heap|${day}`);
    const kinds = [...new Set(stock.map(([k]) => k))];
    for (let i = kinds.length - 1; i > 0; i--) {
      const j = Math.floor(r() * (i + 1));
      [kinds[i], kinds[j]] = [kinds[j]!, kinds[i]!];
    }
    return kinds.slice(0, 9);
  })();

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
          <BargainBin
            heap={heap}
            finds={binFinds.map(([k, m]) => ({ k, m, price: priceOf(wallet, k, m)!, why: cantBuy(wallet, k, m) }))}
            dug={dug}
            shake={shake}
            busy={busy}
            onDig={dig}
            onBuy={(k, m) => void buy(k, m)}
          />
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

/**
 * The bargain bin: a wire basket by the door, today's jumble of stock showing through the mesh, a
 * cardboard sign in marker, and what you pulled out laid on top with masking-tape prices.
 */
function BargainBin({
  heap,
  finds,
  dug,
  shake,
  busy,
  onDig,
  onBuy,
}: {
  heap: Kind[];
  finds: { k: Kind; m: Make; price: number; why: string | null }[];
  dug: number;
  shake: boolean;
  busy: boolean;
  onDig: () => void;
  onBuy: (k: Kind, m: Make) => void;
}) {
  const WIRE = "#4a4a42";
  // Where each thing sits in the heap (left %, bottom px, turn, size), so it reads as a jumble.
  const spots = [
    [8, 46, -24, 40], [24, 58, 12, 44], [41, 50, -8, 42], [58, 60, 20, 46], [74, 48, -16, 40],
    [16, 30, 30, 36], [34, 36, -30, 38], [52, 34, 8, 38], [68, 30, -4, 36],
  ] as const;
  const left = 2 - dug;
  return (
    <div className="flex h-full flex-col overflow-y-auto [scrollbar-width:none]" style={{ background: "linear-gradient(#e6dcc6 0 62%, #cfc2a4 62%)" }}>
      <div className="relative mx-auto mt-4 w-[290px] shrink-0">
        {/* The sign, taped to a stick in the bin. */}
        <div className="relative z-[3] mx-auto w-[210px] -rotate-[4deg]">
          <div
            className="px-4 pt-2.5 pb-3 text-center"
            style={{ background: "#c9a877", color: RED, clipPath: "polygon(1% 3%, 22% 0, 48% 2%, 74% 0, 99% 4%, 100% 52%, 98% 97%, 70% 100%, 41% 98%, 14% 100%, 0 96%, 2% 50%)", boxShadow: "inset 0 0 0 1px rgba(90,64,30,.25)" }}
          >
            <p className="font-hand text-[25px] leading-[.95]">Whatever's in the bin,</p>
            <p className="font-hand text-[25px] leading-[.95]">it's in the bin!</p>
          </div>
          <span aria-hidden className="absolute -top-1.5 left-6 h-4 w-11 rotate-[-8deg]" style={{ background: "rgba(240,228,190,.85)" }} />
          <span aria-hidden className="absolute -top-1.5 right-6 h-4 w-11 rotate-[10deg]" style={{ background: "rgba(240,228,190,.85)" }} />
          <span aria-hidden className="mx-auto block h-5 w-1.5" style={{ background: "#8a6438" }} />
        </div>

        {/* The basket: the back rim, the heap inside, then the front mesh over it. */}
        <div aria-hidden className={"relative -mt-1 h-[150px] " + (shake ? "motion-safe:animate-[dig_.35s_ease_2]" : "")}>
          <svg viewBox="0 0 290 150" className="absolute inset-0 size-full">
            <path d="M18 28 L272 28 L252 18 L38 18 Z" fill="#6b6858" opacity=".35" />
            <path d="M38 18 L252 18 L272 28 L18 28 Z" fill="none" stroke={WIRE} strokeWidth="2.5" strokeLinejoin="round" />
          </svg>
          <div className="absolute inset-x-[22px] top-[12px] bottom-[14px] overflow-hidden">
            {heap.map((k, i) => {
              const [x, y, turn, size] = spots[i % spots.length]!;
              return (
                <span key={`${k}${i}`} className="absolute" style={{ left: `${x}%`, bottom: y - 26, transform: `rotate(${turn}deg)`, filter: "drop-shadow(0 2px 1px rgba(42,38,32,.25))" }}>
                  <Glyph name={k} emoji={kindGlyph(k)} size={size} paper />
                </span>
              );
            })}
          </div>
          <svg viewBox="0 0 290 150" className="absolute inset-0 size-full">
            <defs>
              <clipPath id="bin-front">
                <path d="M18 28 L272 28 L256 136 Q256 142 250 142 L40 142 Q34 142 34 136 Z" />
              </clipPath>
            </defs>
            <g clipPath="url(#bin-front)" stroke={WIRE} strokeWidth="1.4" opacity=".85">
              {Array.from({ length: 15 }, (_, i) => (
                <line key={`v${i}`} x1={18 + i * 18.2} y1="28" x2={34 + i * 15.8} y2="142" />
              ))}
              {Array.from({ length: 7 }, (_, i) => (
                <line key={`h${i}`} x1="0" y1={44 + i * 16} x2="290" y2={44 + i * 16} />
              ))}
            </g>
            <path d="M18 28 L272 28 L256 136 Q256 142 250 142 L40 142 Q34 142 34 136 Z" fill="none" stroke={WIRE} strokeWidth="3" strokeLinejoin="round" />
            <path d="M16 28 L274 28" stroke="#2f2f29" strokeWidth="4" strokeLinecap="round" />
            <ellipse cx="145" cy="146" rx="118" ry="4" fill="rgba(42,38,32,.18)" />
          </svg>
        </div>
      </div>

      {/* What you pulled out, laid on the rim with masking-tape prices. */}
      {finds.length ? (
        <div className="mt-3 flex shrink-0 justify-center gap-2.5 px-2">
          {finds.map(({ k, m, price, why }, i) => (
            <button
              key={i}
              type="button"
              disabled={busy || Boolean(why)}
              onClick={() => onBuy(k, m)}
              aria-label={`${makeName(m)} ${kindName(k)}, $${price}${why ? `: ${why}` : ""}`}
              className="relative w-[104px] rounded-[6px] px-1.5 pt-2.5 pb-2 text-center disabled:opacity-60"
              style={{ background: CARD, boxShadow: "0 2px 0 rgba(42,38,32,.12), 0 3px 8px rgba(42,38,32,.15)", transform: `rotate(${(i - 1) * 2}deg)` }}
            >
              <span aria-hidden className="absolute -top-2 left-1/2 -translate-x-1/2 rotate-[-3deg] px-2 py-0.5 font-hand text-[17px] leading-none font-bold" style={{ background: "rgba(240,228,190,.95)", color: RED, boxShadow: "0 1px 1px rgba(42,38,32,.15)" }}>
                ${price}
              </span>
              <span className="grid h-10 place-items-center">
                <Glyph name={k} emoji={kindGlyph(k)} size={34} paper />
              </span>
              <span className="mt-0.5 block text-[11.5px] leading-tight font-semibold">{itemName(k, m)}</span>
              <span className="mt-0.5 block text-[10.5px] leading-tight" style={{ color: why ? RED : MUTED }}>
                {why ?? "Tap to take it"}
              </span>
            </button>
          ))}
        </div>
      ) : (
        <p className="mt-3 px-6 text-center text-[13px]" style={{ color: MUTED }}>
          Rhonda tips a new box in every morning. Reach in and see what turns up.
        </p>
      )}

      <div className="mt-auto flex shrink-0 justify-center px-3 pt-4 pb-4">
        <button
          type="button"
          disabled={left <= 0}
          onClick={onDig}
          className="h-[46px] rounded-full px-6 font-bold disabled:opacity-60"
          style={{ background: left <= 0 ? "#b9ad92" : INK, color: left <= 0 ? "#5a5446" : "#f5eede" }}
        >
          {left <= 0 ? "That's it till tomorrow" : `Dig in · ${left} dig${left === 1 ? "" : "s"} left today`}
        </button>
      </div>
    </div>
  );
}
