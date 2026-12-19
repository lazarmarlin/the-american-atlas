/**
 * Picking something up: a pop-up with the place's naturalist plate (a hardware store, a bakery, a
 * ranger station…: art/stores, shipped as public/hunt-stores) slowly drawing you in while the
 * seconds count down, a goofy line about what you're up to, and what you're getting flying into
 * your bag. Then: got it.
 */
import { useEffect, useState } from "react";
import { createPortal } from "react-dom";
import { GEAR_GLYPHS, isIngredient, type GearKind, type Supply } from "@/lib/hunt-supplies";
import { INGREDIENT_GLYPHS } from "@/lib/hunt-recipes";
import { plateFor } from "@/lib/store-plate-for";
import { Glyph } from "@/components/glyph";

type Store = { kind: string; lines: string[] };

const STORES: Record<string, Store> = {
  "plaster-kit": { kind: "Hardware store", lines: ["Asking where the plaster is…", "Aisle 7. No, aisle 12.", "Politely declining a leaf blower…"] },
  binoculars: { kind: "Visitor center", lines: ["Grabbing a trail map too…", "Watching a slideshow about moss…", "The ranger insists on a sticker."] },
  "night-vision": { kind: "Ranger station", lines: ["Signing the logbook…", "The ranger lowers his voice…", "\"We don't talk about the lake.\""] },
  thermal: { kind: "Fire station", lines: ["Petting the station dog…", "Borrowing the good camera…", "Promising to bring it back. Maybe."] },
  "trail-cam": { kind: "Outdoor store", lines: ["Comparing camo patterns…", "Fending off a flannel salesman…", "Finding batteries…"] },
  newspaper: { kind: "Post office", lines: ["Waiting in line…", "Still waiting in line…", "Digging through old papers…"] },
  flour: { kind: "Bakery", lines: ["Resisting a cinnamon roll…", "Failing to resist a cinnamon roll…", "Dusting off the flour…"] },
  meat: { kind: "Diner", lines: ["Chatting up the cook…", "\"You hunting that thing too?\"", "Wrapping it to go…"] },
  fish: { kind: "Seafood shack", lines: ["Picking the smelliest one…", "Holding your breath…", "Wrapping it in yesterday's paper…"] },
  produce: { kind: "Market", lines: ["Squeezing the tomatoes…", "Getting told off for squeezing the tomatoes…", "Bagging it up…"] },
  sugar: { kind: "Café", lines: ["Swiping sugar packets…", "Ordering something with a long name…", "Spelling your name for the cup…"] },
};

const glyphOf = (kind: Supply[1]) => (isIngredient(kind) ? INGREDIENT_GLYPHS[kind] : kind === "plaster-kit" ? "🧱" : GEAR_GLYPHS[kind as GearKind]);
/** The naturalist basket the things you pick up fly into (art/glyphs/basket.png). */
const BASKET = "/hunt-glyphs/basket.webp";

export function PickupScene({ sup, left, total, got, onHide }: { sup: Supply; left: number; total: number; got: string | null; onHide: () => void }) {
  const store = STORES[sup[1]] ?? STORES["trail-cam"]!;
  const [line, setLine] = useState(0);
  useEffect(() => {
    const t = window.setInterval(() => setLine((n) => n + 1), 3200);
    return () => window.clearInterval(t);
  }, []);
  const glyph = glyphOf(sup[1]);
  const plate = plateFor(sup);
  return createPortal(
    <div role="dialog" aria-label={`Picking up at ${sup[2] || store.kind}`} className="journal hollow-paper fixed inset-0 z-[70] grid place-items-center bg-black/60 p-5" onClick={onHide}>
      <style>{`
        @keyframes ps-drift { from { transform: scale(1) translate(0, 0) } to { transform: scale(1.12) translate(-1.5%, -1%) } }
        @keyframes ps-fly { 0% { transform: translate(0,0) rotate(0) scale(0.6); opacity: 0 } 15% { opacity: 1 } 55% { transform: translate(60px,-60px) rotate(200deg) scale(1.1) } 100% { transform: translate(118px,18px) rotate(360deg) scale(0.75); opacity: 0.9 } }
        @keyframes ps-bag { 0%,85%,100% { transform: scale(1) } 92% { transform: scale(1.14,0.88) } }
        @keyframes ps-pop { 0% { transform: scale(0.2) rotate(-20deg) } 70% { transform: scale(1.25) rotate(8deg) } 100% { transform: scale(1) rotate(0) } }
        @keyframes ps-spark { from { transform: translate(0,0) scale(1); opacity: 1 } to { transform: translate(var(--dx), var(--dy)) scale(0.2); opacity: 0 } }
      `}</style>
      <div className="w-full max-w-sm overflow-hidden rounded-[18px] border border-[#cdbb93] bg-[#f3ead6] text-[#2a241c] shadow-2xl" onClick={(e) => e.stopPropagation()}>
        <div className="relative aspect-[3/2] overflow-hidden">
          <img
            src={`/hunt-stores/${plate}.webp`}
            alt={`An engraving of the ${store.kind.toLowerCase()}`}
            className="absolute inset-0 size-full object-cover"
            style={{ animation: got ? undefined : `ps-drift ${Math.max(4, total)}s ease-out forwards` }}
          />
          {!got ? (
            <span className="absolute bottom-[22%] left-[44%] drop-shadow" style={{ animation: "ps-fly 1.8s ease-in infinite" }} aria-hidden>
              <Glyph name={sup[1]} emoji={glyph} size={40} paper />
            </span>
          ) : null}
          <img src={BASKET} alt="" aria-hidden className="absolute right-2 bottom-1 w-16 drop-shadow-[0_2px_3px_rgba(0,0,0,0.35)]" style={{ animation: "ps-bag 1.8s ease-in infinite", transformOrigin: "50% 100%" }} />
        </div>
        <div className="px-4 pt-3 pb-4 text-center">
          {got ? (
            <>
              <div className="relative mx-auto grid size-16 place-items-center" style={{ animation: "ps-pop 0.5s ease-out" }}>
                <Glyph name={sup[1]} emoji={glyph} size={64} paper />
                {[...Array(8)].map((_, i) => (
                  <span
                    key={i}
                    className="absolute size-2 rounded-full bg-[#b45309]"
                    style={{ animation: "ps-spark 0.7s ease-out forwards", ["--dx" as string]: `${Math.cos((i / 8) * Math.PI * 2) * 44}px`, ["--dy" as string]: `${Math.sin((i / 8) * Math.PI * 2) * 44}px` }}
                  />
                ))}
              </div>
              <p className="mt-1 font-serif text-xl">Got {got}!</p>
            </>
          ) : (
            <>
              <p className="font-serif text-lg leading-tight">{sup[2] || store.kind}</p>
              {sup[5] ? <p className="text-xs opacity-60">for {sup[5]}</p> : null}
              <p className="mt-0.5 min-h-5 text-sm italic opacity-75">{store.lines[line % store.lines.length]}</p>
              <div className="mt-3 h-2 overflow-hidden rounded-full bg-[#2a241c]/15">
                <div className="h-full rounded-full bg-[#b45309] transition-[width] duration-1000 ease-linear" style={{ width: `${Math.min(100, ((total - left) / total) * 100)}%` }} />
              </div>
              <p className="mt-1.5 text-xs opacity-55">{Math.ceil(left)}s · stay close · tap outside to hide</p>
            </>
          )}
        </div>
      </div>
    </div>,
    document.body,
  );
}
