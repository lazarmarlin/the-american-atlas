/**
 * The Squatchmaster Pro Shop's glass cases: the dear brands (Squatchmaster, Night Owl, Spooky Signals,
 * Pete's), one lit case each, a row of cases for each kind of gear. Tap a case and its card says what it
 * does and, in one line each, how it stacks up against plain gear: clear photos, what a clear photo costs
 * you, how often it breaks. Brock steers you up to the Squatchmaster when there is one.
 */
import { useEffect, useMemo, useState } from "react";
import { X } from "lucide-react";
import { useBackClose } from "@/lib/sheet-back";
import { Glyph } from "@/components/glyph";
import { useWallet } from "@/lib/hunt-wallet";
import { brandById, gearClearX, gearValue, SHOPS, type BrandId } from "@/lib/brands";
import { CLEAR_CHANCE } from "@/lib/cryptid-photo";
import { GameFrame, INK, MUTED, CARD, Toast } from "@/components/hollow-games/frame";
import { AISLES, buyOne, cantBuy, isKit, kindGlyph, kindName, kindWhat, priceOf, itemName, shortName, type Kind } from "@/components/hollow-games/shop-data";
import * as sfx from "@/lib/sfx";

const GILT = "#c9a54a";
const GLASS = "linear-gradient(160deg, rgba(255,255,255,.75), rgba(214,226,230,.55) 45%, rgba(190,205,210,.6))";
const key = (k: Kind, b: BrandId) => `${k}|${b}`;
const BROCK_FACE = "/hollow-creek/portrait-brock.webp";

/** How often a brand's gear breaks, in words. */
const breaks = (wear: number) => (wear < 0.8 ? "rarely" : wear > 1.1 ? "often" : "sometimes");

export function ProShop({ onBack, start }: { onBack: () => void; start?: BrandId }) {
  const wallet = useWallet((s) => s.wallet);
  const shop = SHOPS.find((s) => s.id === "pro")!;
  const brands = shop.brands.filter((b): b is BrandId => b !== "plain");
  // A cabinet for each brand, its cases in the order of Hal's aisles (Squatchmaster's is the big one).
  const cabinets = useMemo(
    () =>
      brands
        .map((b) => ({ b, kinds: AISLES.flatMap((a) => a.kinds).filter((k) => brandById.get(b)!.makes.includes(k) && wallet && priceOf(wallet, k, b)) }))
        .filter((c) => c.kinds.length),
    [brands, wallet],
  );
  // Nothing's out on the counter until you point at it (a brand you were sent for opens its cabinet's first).
  const [at, setAt] = useState<string | null>(null);
  useEffect(() => {
    if (!start || at) return;
    const c = cabinets.find((x) => x.b === start);
    if (c) setAt(key(c.kinds[0]!, start));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [start, cabinets.length]);
  // Back puts the card away before it leaves the shop.
  useBackClose(() => setAt(null), Boolean(at));
  const [busy, setBusy] = useState(false);
  const [toast, setToast] = useState<string | null>(null);
  useEffect(() => {
    if (!toast) return;
    const t = window.setTimeout(() => setToast(null), 2600);
    return () => window.clearTimeout(t);
  }, [toast]);

  const sel = at;
  const [fk, fb] = (sel?.split("|") ?? []) as [Kind | undefined, BrandId | undefined];
  const brand = fb ? brandById.get(fb) : undefined;
  const price = wallet && fk && fb ? priceOf(wallet, fk, fb) : null;
  const plain = wallet && fk ? priceOf(wallet, fk, "plain") : null;
  const why = wallet && fk && fb ? cantBuy(wallet, fk, fb) : "…";
  const upsell = fk && fb && fb !== "squatchmaster" && cabinets.find((c) => c.b === "squatchmaster")?.kinds.includes(fk) ? priceOf(wallet!, fk, "squatchmaster") : null;

  const buy = async () => {
    if (busy || !fk || !fb) return;
    setBusy(true);
    try {
      await buyOne("pro", fk, fb);
      sfx.cash();
      setToast(`Brock gift-wraps it. ${itemName(fk, fb)}, yours.`);
    } catch (e) {
      setToast(e instanceof Error ? e.message : "That didn't go through.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <GameFrame
      title="The Pro Shop"
      sub="Top-end gear: the best, at a price"
      keeper={{ who: "Brock, Senior Gear Consultant", says: "Hey, chief. You look like someone who's tired of blurry photos. Let's fix that.", mark: "B", tint: "#1f2328" }}
      onBack={onBack}
    >
      <main className="mx-2.5 min-h-0 flex-1 overflow-y-auto rounded-[12px] px-2.5 pt-1 pb-4 [scrollbar-width:none]" style={{ background: "#e9e4d8", boxShadow: "inset 0 0 0 2px #cfc6b2" }}>
        {!wallet ? <p className="p-6 text-center text-sm" style={{ color: MUTED }}>Brock's polishing the glass…</p> : null}
        {cabinets.map(({ b, kinds }) => {
          const bb = brandById.get(b)!;
          const top = b === "squatchmaster";
          return (
            <section key={b} className="mt-3 overflow-hidden rounded-[10px]" aria-label={bb.name} style={{ background: top ? "linear-gradient(#2a241a, #1a150e)" : "#d9d2c2", boxShadow: top ? `0 0 0 2px ${GILT}, 0 8px 20px rgba(42,38,32,.3)` : "inset 0 0 0 1px #c3baa6" }}>
              {/* The cabinet's brass plate: the brand, its line, how many cases. */}
              <div className="flex items-baseline gap-2 px-3 pt-2.5 pb-1.5">
                <span className="font-serif text-[18px] leading-tight font-semibold" style={{ color: top ? GILT : INK }}>
                  {bb.name}
                </span>
                <span className="min-w-0 flex-1 truncate text-[12px] italic" style={{ color: top ? "#d9caa0" : MUTED }}>
                  {bb.tagline}
                </span>
              </div>
              <div className="grid grid-cols-3 gap-2 px-2.5 pb-3">
                {kinds.map((k) => {
                  const id = key(k, b);
                  const on = id === sel;
                  const p = priceOf(wallet!, k, b)!;
                  return (
                    <button
                      key={k}
                      type="button"
                      onClick={() => setAt(on ? null : id)}
                      aria-pressed={on}
                      aria-label={`${shortName(b)} ${kindName(k)}, $${p}`}
                      className="relative min-w-0 text-center"
                    >
                      {/* The case: a lit glass box on a gilt plinth. */}
                      <span
                        className="relative block aspect-square overflow-hidden rounded-t-[6px] border"
                        style={{ background: GLASS, borderColor: on ? GILT : "#b9c2c6", boxShadow: on ? `0 0 0 2px ${GILT}, 0 6px 14px rgba(201,165,74,.45)` : "0 2px 4px rgba(42,38,32,.12)" }}
                      >
                        <span aria-hidden className="absolute inset-x-3 top-0 h-full" style={{ background: "linear-gradient(rgba(255,244,214,.7), rgba(255,244,214,0) 80%)", clipPath: "polygon(35% 0, 65% 0, 100% 100%, 0 100%)" }} />
                        <span aria-hidden className="absolute top-1 left-1.5 h-[70%] w-1.5 -skew-x-12 rounded-full bg-white/60" />
                        <span className="relative grid h-full place-items-center">
                          <Glyph name={k} emoji={kindGlyph(k)} size={46} paper />
                        </span>
                      </span>
                      <span className="block rounded-b-[4px] px-1 py-1" style={{ background: "linear-gradient(#3a3226, #231d14)", color: "#f5eede" }}>
                        <span className="block truncate text-[11px] leading-tight">{kindName(k)}</span>
                        <span className="block text-[13px] leading-tight font-bold" style={{ color: GILT }}>
                          ${p}
                        </span>
                      </span>
                    </button>
                  );
                })}
              </div>
            </section>
          );
        })}
      </main>

      {/* The card for the case you're looking at: put it away with the ×, the case again, or back. */}
      {fk && fb && brand ? (
        <div className="mx-2.5 mt-2 shrink-0 rounded-[12px] p-1.5" style={{ background: "#3a3226" }}>
          <div className="rounded-[8px] p-3" style={{ background: CARD }}>
            <div className="flex items-start gap-3">
              <div className="min-w-0 flex-1">
                <p className="font-serif text-[18px] leading-tight font-semibold">{itemName(fk, fb)}</p>
                <p className="text-[12.5px] italic" style={{ color: MUTED }}>
                  {isKit(fk) ? "Kit, kept at your station" : `Bag gear · ${wallet?.gear[fk] ?? 0} of ${wallet?.gearCap ?? 0} in your bag`}
                </p>
              </div>
              <button
                type="button"
                disabled={busy || Boolean(why)}
                onClick={() => void buy()}
                className="h-11 shrink-0 rounded-full px-4 text-[15px] font-bold disabled:opacity-50"
                style={{ background: "linear-gradient(#e2c06a, #b08a32)", color: "#1a1408", boxShadow: "0 2px 0 #8a6a22" }}
              >
                {busy ? "Wrapping…" : `Buy · $${price ?? "—"}`}
              </button>
              <button type="button" aria-label="Put it back" onClick={() => setAt(null)} className="-mt-1 -mr-1 grid size-9 shrink-0 place-items-center rounded-full" style={{ color: MUTED }}>
                <X className="size-5" aria-hidden />
              </button>
            </div>
            <p className="mt-1 text-[12.5px] leading-snug">{kindWhat(fk)}</p>
            <Compare kind={fk} brand={fb} price={price} plain={plain} />
            {why && why !== "…" ? (
              <p className="mt-1.5 text-[12px] font-semibold" style={{ color: "#8a3b2e" }}>
                {why}
              </p>
            ) : null}
            {upsell ? (
              <button type="button" onClick={() => setAt(key(fk, "squatchmaster"))} className="mt-2 flex w-full items-center gap-2 rounded-[10px] border px-2.5 py-1.5 text-left text-[12.5px]" style={{ borderColor: GILT, background: "#fbf3dc" }}>
                <img src={BROCK_FACE} alt="" aria-hidden width={28} height={28} className="size-7 shrink-0 rounded-full object-cover" style={{ boxShadow: `0 0 0 1.5px ${GILT}` }} />
                <span className="flex-1">
                  You could get the {shortName(fb)}. Or you could get serious: the Squatchmaster, ${upsell}.
                </span>
                <b className="shrink-0" style={{ color: INK }}>
                  See it
                </b>
              </button>
            ) : null}
          </div>
        </div>
      ) : null}
      <Toast text={toast} />
    </GameFrame>
  );
}

/** How it stacks up against plain gear: one line each. */
function Compare({ kind, brand, price, plain }: { kind: Kind; brand: BrandId; price: number | null; plain: number | null }) {
  const b = brandById.get(brand)!;
  const bag = !isKit(kind);
  const x = bag ? gearClearX(b.quality) : b.quality;
  const mine = bag && price ? gearValue(price, b.quality, CLEAR_CHANCE.common) : null;
  const base = bag && plain ? gearValue(plain, 1, CLEAR_CHANCE.common) : null;
  const row = "flex items-baseline justify-between gap-3 py-0.5";
  return (
    <dl className="mt-2 border-t pt-1.5 text-[12.5px]" style={{ borderColor: "#e2d9c4" }} aria-label="Next to plain gear">
      <div className={row}>
        <dt style={{ color: MUTED }}>{bag ? "Clear photos" : "How well it works"}</dt>
        <dd>
          <b>{x.toFixed(1)}×</b> <span style={{ color: MUTED }}>plain gear</span>
        </dd>
      </div>
      {mine && base ? (
        <div className={row}>
          <dt style={{ color: MUTED }}>Per clear photo</dt>
          <dd>
            <b>≈ ${Math.round(mine.perClear)}</b> <span style={{ color: MUTED }}>(plain ≈ ${Math.round(base.perClear)})</span>
          </dd>
        </div>
      ) : null}
      <div className={row}>
        <dt style={{ color: MUTED }}>Breaks</dt>
        <dd>
          <b>{breaks(b.wear)}</b> <span style={{ color: MUTED }}>(plain: sometimes)</span>
        </dd>
      </div>
    </dl>
  );
}
