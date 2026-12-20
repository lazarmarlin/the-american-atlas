/**
 * The Squatchmaster Pro Shop's glass cases: the dear brands (Squatchmaster, Night Owl, Spooky Signals,
 * Pete's), one lit case each, a row of cases for each kind of gear. Tap a case and its card says what it
 * does and, in one line each, how it stacks up against plain gear: clear photos, what a clear photo costs
 * you, how often it breaks. Brock steers you up to the Squatchmaster when there is one.
 */
import { useEffect, useMemo, useState } from "react";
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
  // A row of cases for each kind the shop has today, in the order of Hal's aisles.
  const rows = useMemo(
    () =>
      AISLES.flatMap((a) => a.kinds)
        .map((k) => ({ k, makes: brands.filter((b) => brandById.get(b)!.makes.includes(k) && wallet && priceOf(wallet, k, b)) }))
        .filter((r) => r.makes.length),
    [brands, wallet],
  );
  const first = rows.find((r) => r.k === "thermal" && r.makes.includes(start ?? "nightowl")) ?? rows.find((r) => start && r.makes.includes(start)) ?? rows[0];
  const [at, setAt] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [toast, setToast] = useState<string | null>(null);
  useEffect(() => {
    if (!toast) return;
    const t = window.setTimeout(() => setToast(null), 2600);
    return () => window.clearTimeout(t);
  }, [toast]);

  const fallback = first ? key(first.k, first.makes.includes(start ?? "nightowl") ? (start ?? "nightowl") : first.makes[0]!) : null;
  const sel = at ?? fallback;
  const [fk, fb] = (sel?.split("|") ?? []) as [Kind | undefined, BrandId | undefined];
  const brand = fb ? brandById.get(fb) : undefined;
  const price = wallet && fk && fb ? priceOf(wallet, fk, fb) : null;
  const plain = wallet && fk ? priceOf(wallet, fk, "plain") : null;
  const why = wallet && fk && fb ? cantBuy(wallet, fk, fb) : "…";
  const upsell = fk && fb && fb !== "squatchmaster" && rows.find((r) => r.k === fk)?.makes.includes("squatchmaster") ? priceOf(wallet!, fk, "squatchmaster") : null;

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
      sub="Squatchmaster · the glass cases"
      keeper={{ who: "Brock, Senior Gear Consultant", says: "Hey, chief. You look like someone who's tired of blurry photos. Let's fix that.", mark: "B", tint: "#1f2328" }}
      onBack={onBack}
    >
      <main className="mx-2.5 min-h-0 flex-1 overflow-y-auto rounded-t-[12px] px-2 pb-3 [scrollbar-width:none]" style={{ background: "#e9e4d8", boxShadow: "inset 0 0 0 2px #cfc6b2" }}>
        {!wallet ? <p className="p-6 text-center text-sm" style={{ color: MUTED }}>Brock's polishing the glass…</p> : null}
        {rows.map(({ k, makes }) => (
          <section key={k} className="pt-3" aria-label={kindName(k)}>
            <h2 className="px-1 font-serif text-[15px] leading-tight font-semibold">
              {kindName(k)}
              <span className="ml-1.5 font-sans text-[11.5px] font-normal" style={{ color: MUTED }}>
                {isKit(k) ? "kit, kept at your station" : `bag gear · ${wallet!.gear[k] ?? 0} of ${wallet!.gearCap} in your bag`}
              </span>
            </h2>
            <div className="mt-1.5 flex gap-2.5 overflow-x-auto px-1 pb-1 [scrollbar-width:none]">
              {makes.map((b) => {
                const id = key(k, b);
                const on = id === sel;
                const p = priceOf(wallet!, k, b)!;
                const bb = brandById.get(b)!;
                return (
                  <button
                    key={b}
                    type="button"
                    onClick={() => setAt(id)}
                    aria-pressed={on}
                    aria-label={`${shortName(b)} ${kindName(k)}, $${p}`}
                    className="relative w-[88px] shrink-0 text-center"
                  >
                    {/* The case: a lit glass box on a gilt plinth. */}
                    <span
                      className="relative block h-[74px] overflow-hidden rounded-t-[6px] border"
                      style={{ background: GLASS, borderColor: on ? GILT : "#b9c2c6", boxShadow: on ? `0 0 0 2px ${GILT}, 0 6px 14px rgba(201,165,74,.35)` : "0 2px 4px rgba(42,38,32,.12)" }}
                    >
                      <span aria-hidden className="absolute inset-x-3 top-0 h-full" style={{ background: "linear-gradient(rgba(255,244,214,.7), rgba(255,244,214,0) 80%)", clipPath: "polygon(35% 0, 65% 0, 100% 100%, 0 100%)" }} />
                      <span aria-hidden className="absolute top-1 left-1.5 h-[60px] w-1.5 -skew-x-12 rounded-full bg-white/60" />
                      <span className="relative grid h-full place-items-center">
                        <Glyph name={k} emoji={kindGlyph(k)} size={40} paper />
                      </span>
                    </span>
                    <span className="block rounded-b-[4px] px-1 py-1" style={{ background: "linear-gradient(#3a3226, #231d14)", color: "#f5eede" }}>
                      <span className="block truncate text-[9.5px] leading-tight font-semibold tracking-wide" style={{ color: bb.color === "#1a1a1a" ? GILT : bb.color }}>
                        {shortName(b)}
                      </span>
                      <span className="block text-[12.5px] leading-tight font-bold" style={{ color: GILT }}>
                        ${p}
                      </span>
                    </span>
                  </button>
                );
              })}
            </div>
          </section>
        ))}
      </main>

      {/* The card for the case you're looking at. */}
      {fk && fb && brand ? (
        <div className="mx-2.5 shrink-0 rounded-b-[12px] p-1.5" style={{ background: "#3a3226" }}>
          <div className="rounded-[8px] p-3" style={{ background: CARD }}>
            <div className="flex items-start gap-3">
              <div className="min-w-0 flex-1">
                <p className="font-serif text-[18px] leading-tight font-semibold">{itemName(fk, fb)}</p>
                <p className="text-[12.5px] italic" style={{ color: MUTED }}>
                  {brand.tagline}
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
