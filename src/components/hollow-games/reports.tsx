/**
 * Consumer Squatch Reports, on the magazine rack at Hal's and the truck stop: every brand of a kind of
 * gear rated in filled-in circles for photos, how it holds up, and value (what it does for your photos
 * against what it costs today). The knockoff gets an Avoid.
 */
import { useState } from "react";
import { useWallet } from "@/lib/hunt-wallet";
import { brandsFor, gearClearX, gearValue, KNOCKOFF } from "@/lib/brands";
import { CLEAR_CHANCE } from "@/lib/cryptid-photo";
import { GameFrame, INK, MUTED } from "@/components/hollow-games/frame";
import { allKinds, isKit, kindName, priceOf, shortName, type Kind, type Make } from "@/components/hollow-games/shop-data";

const RED = "#b0302a";
const NOTES: Partial<Record<Kind, string>> = {
  "trail-cam": "A Probably Waterproof cam sat in a creek for a week and kept shooting.",
  binoculars: "Our Squatchmastr pair looked just like the real thing. Broke on day two.",
  tripod: "The Wobbleton wobbles. They say so on the box.",
  "night-vision": "Night Owl is nearly as good for a lot less.",
  "plaster-kit": "Pete's sets in half the time. Pete told us so, then we checked.",
};

function Ball({ n, label }: { n: number; label: string }) {
  const d = Math.max(0, Math.min(4, Math.round(n))) * 90;
  return <span role="img" aria-label={label} className="justify-self-center rounded-full border-2" style={{ width: 20, height: 20, borderColor: INK, background: `conic-gradient(${INK} 0 ${d}deg, transparent ${d}deg)` }} />;
}

export function Reports({ onBack }: { onBack: () => void }) {
  const wallet = useWallet((s) => s.wallet);
  const [at, setAt] = useState<Kind>("binoculars");
  type Row = { m: Make; q: number; w: number; fake: boolean };
  const makes: Row[] = [
    { m: "plain" as Make, q: 1, w: 1, fake: false },
    ...brandsFor(at).map((b): Row => ({ m: b.id, q: b.quality, w: b.wear, fake: false })),
    ...(KNOCKOFF.makes.includes(at) ? [{ m: KNOCKOFF.id, q: KNOCKOFF.quality, w: KNOCKOFF.wear, fake: true } as Row] : []),
  ].filter((x: Row) => wallet && priceOf(wallet, at, x.m));
  // Value: for bag gear, what you pay per clear photo (counting that cheap gear fails and good gear lasts); for kit, how well it works for the money.
  const value = (x: (typeof makes)[number]) => {
    if (x.fake) return 0;
    const price = priceOf(wallet!, at, x.m) ?? 1;
    return isKit(at) ? gearClearX(x.q) / price : 1 / gearValue(price, x.q, CLEAR_CHANCE.common).perClear;
  };
  const top = Math.max(...makes.map(value), 0.0001);
  const best = makes.filter((x) => !x.fake).sort((a, b) => value(b) - value(a))[0]?.m;
  const rows = [...makes].sort((a, b) => b.q - a.q || a.w - b.w);
  return (
    <GameFrame title="On the magazine rack" sub="At Hal's and the truck stop · free to read" keeper={{ who: "Consumer Squatch Reports", says: "Every brand rated by people who break things for a living.", mark: "C", tint: RED }} onBack={onBack}>
      <main className="mx-2 mb-2 flex min-h-0 flex-1 flex-col" style={{ background: "#fffef9", boxShadow: "0 3px 10px rgba(0,0,0,.25)" }}>
        <div className="shrink-0 px-3 py-2.5 text-white" style={{ background: RED }}>
          <p className="font-serif text-[23px] leading-none font-semibold">Consumer Squatch Reports</p>
          <p className="mt-1 text-[11.5px] opacity-90">This month · We buy every one ourselves. Then we break them.</p>
        </div>
        <div role="tablist" aria-label="What's rated" className="flex shrink-0 gap-1.5 overflow-x-auto border-b px-2.5 py-2 [scrollbar-width:none]" style={{ borderColor: "#e3d8c2" }}>
          {allKinds.map((k) => (
            <button key={k} type="button" role="tab" aria-selected={at === k} onClick={() => setAt(k)} className="h-8 shrink-0 rounded-full border-[1.5px] px-3 text-[12.5px] font-semibold" style={{ borderColor: INK, background: at === k ? INK : "transparent", color: at === k ? "#fff" : INK }}>
              {kindName(k)}
            </button>
          ))}
        </div>
        <div className="min-h-0 flex-1 overflow-y-auto px-3 py-2">
          <div className="grid grid-cols-[1fr_52px_52px_52px] items-center border-b-2 pb-1 text-[11px]" style={{ borderColor: INK, color: MUTED }}>
            <span>Brand</span>
            <span className="text-center">Photos</span>
            <span className="text-center">Holds up</span>
            <span className="text-center">Value</span>
          </div>
          {rows.map((x) => {
            const photos = (x.q - 0.65) / 0.16;
            const holds = (1.4 - x.w) / 0.22;
            const v = (4 * value(x)) / top;
            const badge = x.m === best ? "Best buy" : x.fake ? "Avoid" : null;
            return (
              <div key={x.m} className="grid grid-cols-[1fr_52px_52px_52px] items-center border-b py-1.5" style={{ borderColor: "#e3d8c2" }}>
                <span className="text-[13.5px] leading-tight font-semibold">
                  {shortName(x.m)}
                  <span className="block text-[11px] font-normal" style={{ color: MUTED }}>
                    ${priceOf(wallet!, at, x.m)}
                    {badge ? (
                      <>
                        {" · "}
                        <b style={{ color: badge === "Avoid" ? RED : "#2f5a3a" }}>{badge}</b>
                      </>
                    ) : null}
                  </span>
                </span>
                <Ball n={photos} label={`Photos ${Math.round(photos)} of 4`} />
                <Ball n={holds} label={`Holds up ${Math.round(holds)} of 4`} />
                <Ball n={v} label={`Value ${Math.round(v)} of 4`} />
              </div>
            );
          })}
          <p className="mt-2 text-[11px]" style={{ color: MUTED }}>
            A full circle is best. Prices are today's.{NOTES[at] ? ` Our tester's note: ${NOTES[at]}` : ""}
          </p>
        </div>
      </main>
    </GameFrame>
  );
}
