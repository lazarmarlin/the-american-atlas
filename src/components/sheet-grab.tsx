/**
 * The one rule for leaving a screen in the Hunt and the town: a full screen has a back arrow, first
 * in its header (the `screen-back` class); a sheet that slides up has a grab bar you can tap, or drag
 * down, to put it away.
 */
import { useRef, type PointerEvent } from "react";

/** Drag a sheet down to close it (more than 70px, mostly downward). Spread on the sheet's panel. */
export function useSwipeDown(onClose: () => void) {
  const from = useRef<{ x: number; y: number } | null>(null);
  return {
    onPointerDown: (e: PointerEvent) => {
      from.current = { x: e.clientX, y: e.clientY };
    },
    onPointerUp: (e: PointerEvent) => {
      const f = from.current;
      from.current = null;
      if (!f) return;
      const dy = e.clientY - f.y;
      // Not while the sheet's own content is scrolled down (that drag is a scroll).
      const scroller = (e.target as HTMLElement).closest("[data-sheet-scroll]");
      if (scroller && scroller.scrollTop > 0) return;
      if (dy > 70 && Math.abs(e.clientX - f.x) < dy * 0.6) onClose();
    },
  };
}

/** The grab bar at the top of a sheet: tap it (or drag the sheet down) to close. */
export function SheetGrab({ onClose, label = "Close", dark }: { onClose: () => void; label?: string; dark?: boolean }) {
  return (
    <button type="button" aria-label={label} onClick={onClose} className="mx-auto -mt-1 mb-1 grid h-6 w-20 shrink-0 place-items-center">
      <span aria-hidden className="block h-1.5 w-11 rounded-full" style={{ background: dark ? "rgba(255,255,255,.35)" : "rgba(42,38,32,.28)" }} />
    </button>
  );
}
