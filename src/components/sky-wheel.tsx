import { createPortal } from "react-dom";
import { STICKERS } from "@/lib/stickers";
import { useBackClose } from "@/lib/sheet-back";

/** The sky reactions, round a wheel that opens where you held the chat's empty background.
 *  Tap one, or slide your finger onto one and let go, to send it; tap off the wheel to put it away. */
export const SKY_PICKS = STICKERS.filter((s) => s.set === "sky");

// Three rings, the first ones in the middle: 7, then 12, then the rest round the outside.
const RINGS = [
  { count: 7, r: 56, d: 36 },
  { count: 12, r: 103, d: 40 },
  { count: 99, r: 150, d: 42 },
];
const SIZE = 2 * (150 + 24);
function ringOf(i: number) {
  let start = 0;
  for (const ring of RINGS) {
    if (i < start + ring.count) return { ...ring, k: i - start, of: Math.min(ring.count, SKY_PICKS.length - start) };
    start += ring.count;
  }
  return { ...RINGS[2]!, k: 0, of: 1 };
}

/** The wheel always opens in the middle of the screen, whichever spot you held. */
export function wheelCentre(_x: number, _y: number) {
  return { x: window.innerWidth / 2, y: window.innerHeight / 2 };
}

/** The reaction under a point on screen (for a finger sliding onto the wheel). */
export const pickAt = (x: number, y: number) => (document.elementFromPoint(x, y)?.closest("[data-sky-pick]") as HTMLElement | null)?.dataset.skyPick ?? null;

export function SkyWheel({ at, hover, onPick, onClose }: { at: { x: number; y: number }; hover: string | null; onPick: (id: string) => void; onClose: () => void }) {
  useBackClose(onClose);
  const named = SKY_PICKS.find((s) => s.id === hover);
  return createPortal(
    <div className="fixed inset-0 z-[85]" role="dialog" aria-label="Sky reactions" onPointerDown={(e) => e.target === e.currentTarget && onClose()}>
      <div aria-hidden className="sky-wheel-dim pointer-events-none absolute inset-0" />
      <div className="absolute" style={{ left: at.x - SIZE / 2, top: at.y - SIZE / 2, width: SIZE, height: SIZE, transform: `scale(${Math.min(1, (window.innerWidth - 12) / SIZE)})` }}>
      <div className="sky-wheel absolute inset-0">
        <div aria-hidden className="pointer-events-none absolute inset-0 rounded-full" style={{ background: "radial-gradient(circle, color-mix(in srgb, var(--color-surface) 58%, transparent) 0 62%, color-mix(in srgb, var(--color-surface) 40%, transparent) 63% 100%)", backdropFilter: "blur(3px)", WebkitBackdropFilter: "blur(3px)", boxShadow: "0 12px 40px rgba(0,0,0,.18), inset 0 0 0 1px color-mix(in srgb, var(--color-surface) 60%, transparent)" }} />
        {/* The middle names the one under your finger. */}
        <p aria-live="polite" className="pointer-events-none absolute top-1/2 left-1/2 w-[64px] -translate-x-1/2 -translate-y-1/2 text-center text-[11px] leading-tight font-semibold text-ink">
          {named ? named.label : "Send to the sky"}
        </p>
        {SKY_PICKS.map((s, i) => {
          const { k, of, r, d } = ringOf(i);
          const a = (k / of) * Math.PI * 2 - Math.PI / 2 + (r > 60 ? Math.PI / of : 0);
          const on = hover === s.id;
          return (
            <button
              key={s.id}
              type="button"
              data-sky-pick={s.id}
              aria-label={s.label}
              onClick={() => onPick(s.id)}
              className="sky-wheel-pick absolute grid place-items-center rounded-full"
              style={{
                left: SIZE / 2 + Math.cos(a) * r - d / 2,
                top: SIZE / 2 + Math.sin(a) * r - d / 2,
                width: d,
                height: d,
                fontSize: on ? 27 : d > 38 ? 22 : 19,
                background: on ? "var(--color-accent)" : "color-mix(in srgb, var(--color-surface) 55%, transparent)",
                transform: on ? "scale(1.18)" : undefined,
                transition: "transform .12s, background .12s",
                animationDelay: `${i * 14}ms`,
              }}
            >
              <span aria-hidden>{s.emoji}</span>
            </button>
          );
        })}
      </div>
      </div>
    </div>,
    document.body,
  );
}
