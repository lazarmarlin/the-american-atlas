/**
 * The Squatchmaster Pro Shop, the new place on Main: one piece at a time under a spotlight in a glass
 * case, the rest in small cases along the bottom, Brock steering you up to the dearer model, and a demo
 * booth that shows what the piece does for your photos against plain gear.
 */
import { useEffect, useState } from "react";
import { Glyph } from "@/components/glyph";
import { useWallet } from "@/lib/hunt-wallet";
import { brandById, gearClearX, gearValue, SHOPS, type BrandId } from "@/lib/brands";
import { CLEAR_CHANCE } from "@/lib/cryptid-photo";
import { useBackClose } from "@/lib/sheet-back";
import { GameFrame, INK, Toast } from "@/components/hollow-games/frame";
import { allKinds, buyOne, cantBuy, isKit, kindGlyph, kindName, kindWhat, makeName, priceOf, itemName, shortName, type Kind } from "@/components/hollow-games/shop-data";
import * as sfx from "@/lib/sfx";

const CHROME = "#b9bec6";
const GILT = "#e2c06a";

export function ProShop({ onBack }: { onBack: () => void }) {
  const wallet = useWallet((s) => s.wallet);
  const shop = SHOPS.find((s) => s.id === "pro")!;
  const cases: [Kind, BrandId][] = allKinds.flatMap((k) => shop.brands.filter((b): b is BrandId => b !== "plain" && brandById.get(b as BrandId)!.makes.includes(k)).map((b) => [k, b] as [Kind, BrandId])).filter(([k, b]) => wallet && priceOf(wallet, k, b));
  const [at, setAt] = useState<string | null>(null);
  const [booth, setBooth] = useState(false);
  const [busy, setBusy] = useState(false);
  const [toast, setToast] = useState<string | null>(null);
  useEffect(() => {
    if (!toast) return;
    const t = window.setTimeout(() => setToast(null), 2600);
    return () => window.clearTimeout(t);
  }, [toast]);
  const cur = cases.find(([k, b]) => `${k}|${b}` === at) ?? cases.find(([k, b]) => k === "thermal" && b === "nightowl") ?? cases[0];
  const [fk, fb] = cur ?? (["thermal", "nightowl"] as [Kind, BrandId]);
  const brand = brandById.get(fb)!;
  const price = wallet ? priceOf(wallet, fk, fb) : null;
  const why = wallet ? cantBuy(wallet, fk, fb) : "…";
  const better = fb !== "squatchmaster" && cases.some(([k, b]) => k === fk && b === "squatchmaster");
  const buy = async () => {
    if (busy) return;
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
    <GameFrame title="The Pro Shop" sub="Squatchmaster · the new place on Main" keeper={{ who: "Brock, Senior Gear Consultant", says: "Hey, chief. You look like someone who's tired of blurry photos. Let's fix that.", mark: "B", tint: "#1a1d22" }} onBack={onBack}>
      <main className="relative mx-2 mb-2 flex min-h-0 flex-1 flex-col overflow-hidden rounded-[10px]" style={{ background: "radial-gradient(120% 60% at 50% 0%, #2c3038 0%, #121418 70%)", color: "#eef0f2" }}>
        <div className="relative flex min-h-0 flex-1 flex-col items-center justify-end pb-3.5">
          <span aria-hidden className="absolute top-0 left-1/2 h-full w-[220px] -translate-x-1/2" style={{ background: "linear-gradient(rgba(255,244,214,.22), rgba(255,244,214,0) 85%)", clipPath: "polygon(42% 0, 58% 0, 100% 100%, 0 100%)" }} />
          <span className="relative" style={{ filter: "drop-shadow(0 10px 12px rgba(0,0,0,.6))" }}>
            <Glyph name={fk} emoji={kindGlyph(fk)} size={84} />
          </span>
          <span aria-hidden className="relative mt-1.5 h-[18px] w-[150px] rounded-[50%]" style={{ background: "radial-gradient(#3a1018, #1a060a)", boxShadow: `0 0 0 2px #8a8f98` }} />
          <span aria-hidden className="relative h-[54px] w-[130px]" style={{ background: "linear-gradient(90deg, #6a6f78, #c9ced6 30%, #8a8f98 60%, #5a5f68)" }} />
          <div className="relative mt-2.5 px-4 text-center">
            <p className="text-[11px] tracking-[.14em] uppercase" style={{ color: brand.color }}>
              {brand.name}
            </p>
            <p className="font-serif text-[22px] font-semibold">{kindName(fk)}</p>
            <p className="text-[13px] italic" style={{ color: CHROME }}>
              {brand.tagline}
            </p>
          </div>
        </div>
        <div className="flex shrink-0 gap-2 overflow-x-auto border-t p-2.5 [scrollbar-width:none]" style={{ background: "#0c0d10", borderColor: "#2a2e36" }}>
          {cases.map(([k, b]) => {
            const on = k === fk && b === fb;
            const p = priceOf(wallet!, k, b);
            return (
              <button key={`${k}|${b}`} type="button" onClick={() => setAt(`${k}|${b}`)} aria-pressed={on} aria-label={`${makeName(b)} ${kindName(k)}, $${p}`} className="w-[70px] shrink-0 rounded-md px-0.5 pt-1 pb-1.5" style={{ background: "linear-gradient(rgba(220,235,245,.08), rgba(220,235,245,.02))", border: `1px solid ${on ? GILT : "#3a3f48"}`, boxShadow: on ? "0 0 0 2px rgba(226,192,106,.35)" : undefined }}>
                <span className="grid h-[34px] place-items-center">
                  <Glyph name={k} emoji={kindGlyph(k)} size={26} />
                </span>
                <span className="block truncate text-[10px]" style={{ color: CHROME }}>
                  {shortName(b)}
                </span>
                <span className="block text-[11.5px] font-bold">${p}</span>
              </button>
            );
          })}
        </div>
        {better && !booth && wallet ? (
          <button type="button" onClick={() => setAt(`${fk}|squatchmaster`)} className="absolute inset-x-2.5 top-2.5 flex items-center gap-2 rounded-lg border px-2.5 py-2 text-left text-[12px]" style={{ borderColor: "#c9a54a", background: "rgba(20,18,12,.92)", color: "#f3e2b0" }}>
            <span aria-hidden className="grid size-7 shrink-0 place-items-center rounded-full font-serif font-bold" style={{ background: "#c9a54a", color: "#1a1408" }}>
              B
            </span>
            <span className="flex-1">
              You could get the {shortName(fb)}. Or you could get serious: the Squatchmaster, ${priceOf(wallet, fk, "squatchmaster")}.
            </span>
            <b className="shrink-0">See it</b>
          </button>
        ) : null}
        {booth ? <Booth kind={fk} brand={fb} price={price ?? 0} plain={wallet ? (priceOf(wallet, fk, "plain") ?? null) : null} onClose={() => setBooth(false)} /> : null}
      </main>
      <p className="mx-3 mb-1.5 shrink-0 text-center text-[12px]" style={{ color: "#4a4438" }}>
        {why && why !== "…" ? why : kindWhat(fk)}
      </p>
      <div className="flex shrink-0 gap-2 px-2.5">
        <button type="button" onClick={() => setBooth(true)} className="h-[50px] flex-1 rounded-full border-2 font-semibold" style={{ borderColor: INK }}>
          Try it in the booth
        </button>
        <button type="button" disabled={busy || Boolean(why)} onClick={() => void buy()} className="h-[50px] flex-[1.2] rounded-full font-bold disabled:opacity-50" style={{ background: "linear-gradient(#e2c06a, #b08a32)", color: "#1a1408" }}>
          {busy ? "Wrapping…" : `Buy · $${price ?? "—"}`}
        </button>
      </div>
      <Toast text={toast} />
    </GameFrame>
  );
}

/** The demo booth: look through it, and the numbers next to plain gear. */
function Booth({ kind, brand, price, plain, onClose }: { kind: Kind; brand: BrandId; price: number; plain: number | null; onClose: () => void }) {
  useBackClose(onClose);
  const b = brandById.get(brand)!;
  const x = gearClearX(b.quality);
  const bag = !isKit(kind);
  const mine = bag ? gearValue(price, b.quality, CLEAR_CHANCE.common) : null;
  const base = bag && plain ? gearValue(plain, 1, CLEAR_CHANCE.common) : null;
  return (
    <div role="dialog" aria-label="The demo booth" className="absolute inset-0 flex flex-col gap-3 p-3.5" style={{ background: "#07080a" }}>
      <p className="text-[11px] tracking-[.14em] uppercase" style={{ color: "#8a8f98" }}>
        Demo booth · {b.name} {kindName(kind)}
      </p>
      <div aria-hidden className="relative min-h-0 flex-1 overflow-hidden rounded-[50%/38%]" style={{ background: "radial-gradient(circle at 60% 55%, #3a4a32 0 8%, #1c2618 30%, #0c120a 70%)", boxShadow: "inset 0 0 40px 20px #000" }}>
        <span className="absolute inset-y-0 left-1/2 w-px" style={{ background: "rgba(200,255,200,.35)" }} />
        <span className="absolute inset-x-0 top-1/2 h-px" style={{ background: "rgba(200,255,200,.35)" }} />
        <span className="absolute top-[40%] left-[58%] h-[60px] w-[34px] rounded-[16px_16px_6px_6px]" style={{ background: "rgba(20,14,8,.9)", filter: `blur(${Math.max(0, 6 - x * 3).toFixed(1)}px)` }} />
      </div>
      <div className="grid grid-cols-[1fr_auto_auto] items-baseline gap-x-3.5 gap-y-1.5 text-[13px]">
        <span />
        <b className="text-[11px]" style={{ color: "#8a8f98" }}>
          THIS
        </b>
        <b className="text-[11px]" style={{ color: "#8a8f98" }}>
          PLAIN
        </b>
        <span style={{ color: CHROME }}>{isKit(kind) ? "How well it works" : "Clear photo odds"}</span>
        <b>{(isKit(kind) ? b.quality : x).toFixed(1)}×</b>
        <span style={{ color: "#8a8f98" }}>1×</span>
        {mine && base ? (
          <>
            <span style={{ color: CHROME }}>Cost per clear photo</span>
            <b>≈ ${Math.round(mine.perClear)}</b>
            <span style={{ color: "#8a8f98" }}>≈ ${Math.round(base.perClear)}</span>
          </>
        ) : null}
        <span style={{ color: CHROME }}>Breaks in bad luck</span>
        <b>{b.wear < 0.8 ? "Rarely" : b.wear > 1.1 ? "Often" : "Sometimes"}</b>
        <span style={{ color: "#8a8f98" }}>Sometimes</span>
      </div>
      <button type="button" onClick={onClose} className="h-11 rounded-full border font-semibold" style={{ borderColor: "#8a8f98", color: "#eef0f2" }}>
        Step out of the booth
      </button>
    </div>
  );
}
