import { Footprints, MapPinned } from "lucide-react";
import type { CSSProperties } from "react";
import { createPortal } from "react-dom";

/** The way between the Atlas and the Hunt: a circle of the other world opens from the badge you tapped,
 *  names where you're going, and lifts away. "in" is the field journal's paper; "out" is the Atlas. */
export type Door = { dir: "in" | "out"; x: number; y: number; n: number };

/** How long the cover takes: the world underneath is swapped once it's covered. */
export const DOOR_COVER_MS = 430;

export const doorMotion = () => typeof window !== "undefined" && !window.matchMedia("(prefers-reduced-motion: reduce)").matches;

export function HuntDoor({ door, onDone }: { door: Door; onDone: () => void }) {
  const into = door.dir === "in";
  // Over everything, the Hunt's own layers included.
  return createPortal(
    <div
      key={door.n}
      aria-hidden
      className={`hunt-door pointer-events-none fixed inset-0 z-[95] grid place-items-center ${into ? "hunt-door-paper" : "hunt-door-atlas"}`}
      style={{ "--x": `${door.x}px`, "--y": `${door.y}px` } as CSSProperties}
      onAnimationEnd={(e) => {
        if (e.target === e.currentTarget && e.animationName === "hunt-door-lift") onDone();
      }}
    >
      <div className="hunt-door-sign flex flex-col items-center gap-3">
        <span
          className="grid size-16 place-items-center rounded-full"
          style={
            into
              ? { background: "#f8f2e3", color: "#2a2620", boxShadow: "0 0 0 3px #6b4a2a, 0 0 0 5px #4a3018, 0 6px 16px rgba(74,48,24,.35)" }
              : { background: "var(--color-accent)", color: "var(--color-accent-ink)", boxShadow: "0 6px 16px rgba(0,0,0,.18)" }
          }
        >
          {into ? <Footprints className="size-8" /> : <MapPinned className="size-8" />}
        </span>
        <span className={into ? "font-serif text-[22px] font-semibold text-[#2a2620]" : "text-[20px] font-semibold text-ink"}>{into ? "Into the field" : "Back to the Atlas"}</span>
      </div>
    </div>,
    document.body,
  );
}
