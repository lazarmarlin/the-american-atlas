// A SIGHTINGS card on screen: the drawn card (draw-card.ts) as a picture, and a zoomed view.
import { useEffect, useRef, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { X } from "lucide-react";
import { useBackClose } from "@/lib/sheet-back";
import { useCardBack } from "@/lib/sightings/card-back";

/** A card picture; `id` "back" is the card back. Width in CSS pixels (drawn sharper than that). */
export function CardPic({ id: asked, width, className = "", dim = false, label }: { id: string; width: number; className?: string; dim?: boolean; label?: string }) {
  const back = useCardBack();
  const id = asked === "back" && back !== "classic" ? `back~${back}` : asked;
  const [src, setSrc] = useState<string | null>(null);
  // Sharp on any screen, but never bigger than it needs: three sizes cover it (the smallest, for
  // grids, drawn with the small drawings).
  const need = width * (typeof window !== "undefined" ? Math.min(2, window.devicePixelRatio || 1) : 1);
  const px = need > 380 ? 720 : need > 240 ? 380 : 240;
  // Only drawn once it's on screen or nearly: a collection of hundreds draws as you scroll.
  const box = useRef<HTMLSpanElement>(null);
  const [near, setNear] = useState(false);
  useEffect(() => {
    const el = box.current;
    if (!el || near) return;
    if (typeof IntersectionObserver === "undefined") return setNear(true);
    const io = new IntersectionObserver((seen) => seen.some((e) => e.isIntersecting) && setNear(true), { rootMargin: "600px 0px" });
    io.observe(el);
    return () => io.disconnect();
  }, [near]);
  useEffect(() => {
    if (!near) return;
    let dead = false;
    void import("@/lib/sightings/card-images").then(({ cardPicture }) =>
      cardPicture(id, px).then(
        (url) => {
          if (!dead) setSrc(url);
        },
        () => {},
      ),
    );
    return () => {
      dead = true;
    };
  }, [id, px, near]);
  return (
    <span ref={box} className={"relative block shrink-0 overflow-hidden rounded-[6%/4.3%] bg-[#e9dfc6] shadow-sm " + (src && id.endsWith("~shimmer") && !dim ? "sg-shimmer-edge " : "") + className} style={{ width, height: width * 1.4 }} role="img" aria-label={label}>
      {src ? <img src={src} alt="" draggable={false} className={"absolute inset-0 h-full w-full select-none " + (dim ? "opacity-35 grayscale" : "")} /> : null}
      {src && id.endsWith("~shimmer") && !dim ? <span aria-hidden className="sg-sheen pointer-events-none absolute inset-0" /> : null}
    </span>
  );
}

/** A card big, over everything; tap anywhere to close. Extra lines and buttons below it. */
export function CardZoom({ id, onClose, children }: { id: string; onClose: () => void; children?: ReactNode }) {
  useBackClose(onClose);
  const width = Math.min(340, typeof window !== "undefined" ? window.innerWidth - 48 : 340, typeof window !== "undefined" ? (window.innerHeight - 220) / 1.4 : 340);
  return createPortal(
    <div role="dialog" aria-label="Card" className="fixed inset-0 z-[90] flex flex-col items-center justify-center bg-black/75 p-6 backdrop-blur-sm" onClick={onClose}>
      <button type="button" aria-label="Close" className="absolute top-[max(env(safe-area-inset-top),0.75rem)] right-3 grid size-10 place-items-center rounded-full bg-white/10 text-white">
        <X className="size-5" />
      </button>
      <TiltCard shiny={id.endsWith("~shimmer")}>
        <CardPic id={id} width={width} className="shadow-2xl" label="The card" />
      </TiltCard>
      {children ? (
        <div className="mt-4 w-full max-w-sm text-center text-sm text-white/90" onClick={(e) => e.stopPropagation()}>
          {children}
        </div>
      ) : null}
    </div>,
    document.body,
  );
}

/**
 * A zoomed card leans toward your finger (or mouse), and on a Shimmer the foil and a glare follow it.
 * Left alone, it sways a little on its own. Still for anyone who asks for less motion.
 */
function TiltCard({ shiny, children }: { shiny: boolean; children: ReactNode }) {
  const ref = useRef<HTMLDivElement>(null);
  const [live, setLive] = useState(false);
  const move = (e: React.PointerEvent) => {
    const el = ref.current;
    if (!el || window.matchMedia?.("(prefers-reduced-motion: reduce)").matches) return;
    const r = el.getBoundingClientRect();
    const x = Math.min(1, Math.max(0, (e.clientX - r.left) / r.width));
    const y = Math.min(1, Math.max(0, (e.clientY - r.top) / r.height));
    el.style.setProperty("--rx", `${(0.5 - y) * 18}deg`);
    el.style.setProperty("--ry", `${(x - 0.5) * 22}deg`);
    el.style.setProperty("--px", `${x * 100}%`);
    el.style.setProperty("--py", `${y * 100}%`);
    setLive(true);
  };
  return (
    <div
      ref={ref}
      onPointerMove={move}
      onPointerDown={move}
      onPointerLeave={() => setLive(false)}
      onClick={(e) => e.stopPropagation()}
      className={"sg-tilt relative touch-none " + (live ? "sg-tilt-live" : "sg-tilt-idle") + (shiny ? " sg-tilt-shiny" : "")}
      data-testid="sg-tilt"
    >
      {children}
      {shiny ? <span aria-hidden className="sg-glare pointer-events-none absolute inset-0 rounded-[6%/4.3%]" /> : null}
    </div>
  );
}
