import { createPortal } from "react-dom";
import { STICKERS } from "@/lib/stickers";
import { useBackClose } from "@/lib/sheet-back";

/** The sky reactions, round a wheel that opens where you held the chat's empty background.
 *  Tap one, or slide your finger onto one and let go, to send it; tap off the wheel to put it away. */
export const SKY_PICKS = STICKERS.filter((s) => s.set === "sky");

const INNER = 8;
const R_IN = 64;
const R_OUT = 116;
const SIZE = 2 * (R_OUT + 26);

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
      <div className="sky-wheel absolute" style={{ left: at.x - SIZE / 2, top: at.y - SIZE / 2, width: SIZE, height: SIZE }}>
        <div aria-hidden className="pointer-events-none absolute inset-0 rounded-full" style={{ background: "radial-gradient(circle, color-mix(in srgb, var(--color-surface) 58%, transparent) 0 62%, color-mix(in srgb, var(--color-surface) 40%, transparent) 63% 100%)", backdropFilter: "blur(3px)", WebkitBackdropFilter: "blur(3px)", boxShadow: "0 12px 40px rgba(0,0,0,.18), inset 0 0 0 1px color-mix(in srgb, var(--color-surface) 60%, transparent)" }} />
        {/* The middle names the one under your finger. */}
        <p aria-live="polite" className="pointer-events-none absolute top-1/2 left-1/2 w-[76px] -translate-x-1/2 -translate-y-1/2 text-center text-[11.5px] leading-tight font-semibold text-ink">
          {named ? named.label : "Send to the sky"}
        </p>
        {SKY_PICKS.map((s, i) => {
          const inner = i < INNER;
          const k = inner ? i : i - INNER;
          const of = inner ? INNER : SKY_PICKS.length - INNER;
          const a = (k / of) * Math.PI * 2 - Math.PI / 2 + (inner ? 0 : Math.PI / of);
          const r = inner ? R_IN : R_OUT;
          const on = hover === s.id;
          const d = inner ? 42 : 44;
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
                fontSize: on ? 28 : 23,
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
    </div>,
    document.body,
  );
}
