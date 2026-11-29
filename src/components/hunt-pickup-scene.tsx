/**
 * Picking something up: a pop-up with a goofy little shop (a hardware store, a bakery, a ranger
 * station…) while the seconds count down: the sign swings, the clerk bobs in the window, the door
 * flaps, and what you're getting flies out into your bag. Then: got it.
 */
import { useEffect, useState } from "react";
import { createPortal } from "react-dom";
import { GEAR_GLYPHS, isIngredient, type GearKind, type Supply } from "@/lib/hunt-supplies";
import { INGREDIENT_GLYPHS } from "@/lib/hunt-recipes";

type Store = { kind: string; sign: string; awning: [string, string]; wall: string; lines: string[] };

const STORES: Record<string, Store> = {
  "plaster-kit": { kind: "Hardware store", sign: "HARDWARE", awning: ["#c2410c", "#fff7ed"], wall: "#8c6a4f", lines: ["Asking where the plaster is…", "Aisle 7. No, aisle 12.", "Politely declining a leaf blower…"] },
  binoculars: { kind: "Visitor center", sign: "VISITORS", awning: ["#15803d", "#f0fdf4"], wall: "#7c6f5a", lines: ["Grabbing a trail map too…", "Watching a slideshow about moss…", "The ranger insists on a sticker."] },
  "night-vision": { kind: "Ranger station", sign: "RANGERS", awning: ["#3f6212", "#ecfccb"], wall: "#6b5a3e", lines: ["Signing the logbook…", "The ranger lowers his voice…", "\"We don't talk about the lake.\""] },
  thermal: { kind: "Fire station", sign: "STATION 3", awning: ["#b91c1c", "#fef2f2"], wall: "#8a3b2f", lines: ["Petting the station dog…", "Borrowing the good camera…", "Promising to bring it back. Maybe."] },
  "trail-cam": { kind: "Outdoor store", sign: "OUTFITTERS", awning: ["#78350f", "#fef3c7"], wall: "#6f5236", lines: ["Comparing camo patterns…", "Fending off a flannel salesman…", "Finding batteries…"] },
  newspaper: { kind: "Post office", sign: "POST OFFICE", awning: ["#1d4ed8", "#eff6ff"], wall: "#7a7a72", lines: ["Waiting in line…", "Still waiting in line…", "Digging through old papers…"] },
  flour: { kind: "Bakery", sign: "BAKERY", awning: ["#db2777", "#fdf2f8"], wall: "#a07a5a", lines: ["Resisting a cinnamon roll…", "Failing to resist a cinnamon roll…", "Dusting off the flour…"] },
  meat: { kind: "Diner", sign: "DINER", awning: ["#dc2626", "#fff1f2"], wall: "#7d5a50", lines: ["Chatting up the cook…", "\"You hunting that thing too?\"", "Wrapping it to go…"] },
  fish: { kind: "Seafood shack", sign: "SEAFOOD", awning: ["#0369a1", "#f0f9ff"], wall: "#6a7b80", lines: ["Picking the smelliest one…", "Holding your breath…", "Wrapping it in yesterday's paper…"] },
  produce: { kind: "Market", sign: "MARKET", awning: ["#16a34a", "#f0fdf4"], wall: "#8a7356", lines: ["Squeezing the tomatoes…", "Getting told off for squeezing the tomatoes…", "Bagging it up…"] },
  sugar: { kind: "Café", sign: "CAFÉ", awning: ["#92400e", "#fffbeb"], wall: "#7a5c46", lines: ["Swiping sugar packets…", "Ordering something with a long name…", "Spelling your name for the cup…"] },
};

const glyphOf = (kind: Supply[1]) => (isIngredient(kind) ? INGREDIENT_GLYPHS[kind] : kind === "plaster-kit" ? "🧱" : GEAR_GLYPHS[kind as GearKind]);

export function PickupScene({ sup, left, total, got, onHide }: { sup: Supply; left: number; total: number; got: string | null; onHide: () => void }) {
  const store = STORES[sup[1]] ?? STORES["trail-cam"]!;
  const [line, setLine] = useState(0);
  useEffect(() => {
    const t = window.setInterval(() => setLine((n) => n + 1), 3200);
    return () => window.clearInterval(t);
  }, []);
  const sign = sup[2] && sup[2].length <= 14 ? sup[2].toUpperCase() : store.sign;
  const glyph = glyphOf(sup[1]);
  const [a, b] = store.awning;
  const stripes = Array.from({ length: 10 }, (_, i) => i);
  return createPortal(
    <div role="dialog" aria-label={`Picking up at ${sup[2] || store.kind}`} className="fixed inset-0 z-[70] grid place-items-center bg-black/55 p-6" onClick={onHide}>
      <style>{`
        @keyframes ps-swing { from { transform: rotate(-7deg) } to { transform: rotate(7deg) } }
        @keyframes ps-bob { 0%,100% { transform: translateY(0) } 50% { transform: translateY(-7px) } }
        @keyframes ps-blink { 0%,92%,100% { transform: scaleY(1) } 95% { transform: scaleY(0.1) } }
        @keyframes ps-door { 0%,60%,100% { transform: scaleX(1) } 70%,90% { transform: scaleX(0.35) } }
        @keyframes ps-fly { 0% { transform: translate(0,0) rotate(0) scale(0.6); opacity: 0 } 15% { opacity: 1 } 55% { transform: translate(55px,-70px) rotate(200deg) scale(1.1) } 100% { transform: translate(110px,10px) rotate(360deg) scale(0.8); opacity: 0.9 } }
        @keyframes ps-bag { 0%,85%,100% { transform: scale(1) } 92% { transform: scale(1.12,0.9) } }
        @keyframes ps-pop { 0% { transform: scale(0.2) rotate(-20deg) } 70% { transform: scale(1.25) rotate(8deg) } 100% { transform: scale(1) rotate(0) } }
        @keyframes ps-spark { from { transform: translate(0,0) scale(1); opacity: 1 } to { transform: translate(var(--dx), var(--dy)) scale(0.2); opacity: 0 } }
      `}</style>
      <div className="w-full max-w-xs overflow-hidden rounded-[22px] border border-line bg-surface shadow-2xl" onClick={(e) => e.stopPropagation()}>
        <svg viewBox="0 0 300 230" className="block w-full" aria-hidden>
          <rect width="300" height="230" fill="#bfe3f2" />
          <circle cx="250" cy="38" r="18" fill="#fde68a" />
          <rect y="196" width="300" height="34" fill="#9a8f7a" />
          {/* building */}
          <rect x="40" y="62" width="190" height="136" fill={store.wall} />
          <rect x="34" y="54" width="202" height="12" fill="#3d2f24" />
          {/* awning */}
          {stripes.map((i) => (
            <rect key={i} x={40 + i * 19} y="96" width="19" height="22" fill={i % 2 ? b : a} />
          ))}
          {stripes.map((i) => (
            <circle key={`c${i}`} cx={49.5 + i * 19} cy="118" r="9.5" fill={i % 2 ? b : a} />
          ))}
          {/* window with the clerk */}
          <rect x="58" y="134" width="74" height="48" fill="#dbeafe" stroke="#3d2f24" strokeWidth="3" />
          <g style={{ animation: "ps-bob 1.4s ease-in-out infinite", transformOrigin: "95px 170px" }}>
            <circle cx="95" cy="165" r="15" fill="#f4c99a" />
            <rect x="78" y="176" width="34" height="10" rx="4" fill={a} />
            <g style={{ animation: "ps-blink 3.5s infinite", transformOrigin: "95px 162px" }}>
              <circle cx="89" cy="162" r="2.4" fill="#222" />
              <circle cx="101" cy="162" r="2.4" fill="#222" />
            </g>
            <path d="M89 170 q6 5 12 0" stroke="#222" strokeWidth="2" fill="none" />
          </g>
          {/* door */}
          <rect x="152" y="132" width="50" height="64" fill="#2b2119" />
          <g style={{ animation: "ps-door 2.2s ease-in-out infinite", transformOrigin: "152px 164px" }}>
            <rect x="152" y="132" width="50" height="64" fill="#5c4130" stroke="#2b2119" strokeWidth="2" />
            <rect x="160" y="140" width="34" height="22" fill="#cfe8f5" />
            <circle cx="194" cy="168" r="2.5" fill="#e2b15a" />
          </g>
          {/* sign, swinging */}
          <g style={{ animation: "ps-swing 1.6s ease-in-out infinite alternate", transformOrigin: "135px 66px" }}>
            <line x1="100" y1="66" x2="100" y2="76" stroke="#3d2f24" strokeWidth="2" />
            <line x1="170" y1="66" x2="170" y2="76" stroke="#3d2f24" strokeWidth="2" />
            <rect x="72" y="74" width="126" height="22" rx="3" fill="#f3e9d2" stroke="#3d2f24" strokeWidth="2" />
            <text x="135" y="90" textAnchor="middle" fontSize={sign.length > 11 ? 10 : 12} fontWeight="bold" fill="#3d2f24" fontFamily="Georgia, serif">
              {sign}
            </text>
          </g>
          {/* what you're getting flies out to your bag */}
          {!got ? (
            <text x="172" y="182" fontSize="22" style={{ animation: "ps-fly 1.8s ease-in infinite" }}>
              {glyph}
            </text>
          ) : null}
          <g style={{ animation: "ps-bag 1.8s ease-in infinite", transformOrigin: "272px 205px" }}>
            <path d="M252 180 h40 l-4 30 h-32 z" fill="#c8a27a" stroke="#8a6a48" strokeWidth="2" />
            <path d="M262 180 q10 -12 20 0" stroke="#8a6a48" strokeWidth="2" fill="none" />
          </g>
        </svg>
        <div className="px-4 pt-3 pb-4 text-center">
          {got ? (
            <>
              <div className="relative mx-auto grid size-16 place-items-center text-5xl" style={{ animation: "ps-pop 0.5s ease-out" }}>
                {glyph}
                {[...Array(8)].map((_, i) => (
                  <span
                    key={i}
                    className="absolute size-2 rounded-full bg-accent"
                    style={{ animation: "ps-spark 0.7s ease-out forwards", ["--dx" as string]: `${Math.cos((i / 8) * Math.PI * 2) * 44}px`, ["--dy" as string]: `${Math.sin((i / 8) * Math.PI * 2) * 44}px` }}
                  />
                ))}
              </div>
              <p className="mt-1 font-serif text-xl">Got {got}!</p>
            </>
          ) : (
            <>
              <p className="font-serif text-lg leading-tight">{sup[2] || store.kind}</p>
              <p className="mt-0.5 min-h-5 text-sm text-muted">{store.lines[line % store.lines.length]}</p>
              <div className="mt-3 h-2 overflow-hidden rounded-full bg-elevated">
                <div className="h-full rounded-full bg-accent transition-[width] duration-1000 ease-linear" style={{ width: `${Math.min(100, ((total - left) / total) * 100)}%` }} />
              </div>
              <p className="mt-1.5 text-xs text-faint">{Math.ceil(left)}s · stay close · tap outside to hide</p>
            </>
          )}
        </div>
      </div>
    </div>,
    document.body,
  );
}
