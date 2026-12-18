// A SIGHTINGS card on screen: the drawn card (draw-card.ts) as a picture, and a zoomed view.
import { useEffect, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { X } from "lucide-react";
import { useBackClose } from "@/lib/sheet-back";
import { useCardBack } from "@/lib/sightings/card-back";

/** A card picture; `id` "back" is the card back. Width in CSS pixels (drawn sharper than that). */
export function CardPic({ id: asked, width, className = "", dim = false, label }: { id: string; width: number; className?: string; dim?: boolean; label?: string }) {
  const back = useCardBack();
  const id = asked === "back" && back !== "classic" ? `back~${back}` : asked;
  const [src, setSrc] = useState<string | null>(null);
  // Sharp on any screen, but never huge: two sizes cover it.
  const px = width * (typeof window !== "undefined" ? Math.min(2, window.devicePixelRatio || 1) : 1) > 380 ? 720 : 380;
  useEffect(() => {
    let dead = false;
    void import("@/lib/sightings/card-images").then(({ cardPicture }) =>
      cardPicture(id, px).then((url) => {
        if (!dead) setSrc(url);
      }),
    );
    return () => {
      dead = true;
    };
  }, [id, px]);
  return (
    <span className={"relative block shrink-0 overflow-hidden rounded-[6%/4.3%] bg-[#e9dfc6] shadow-sm " + className} style={{ width, height: width * 1.4 }} role="img" aria-label={label}>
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
      <CardPic id={id} width={width} className="shadow-2xl" label="The card" />
      {children ? (
        <div className="mt-4 w-full max-w-sm text-center text-sm text-white/90" onClick={(e) => e.stopPropagation()}>
          {children}
        </div>
      ) : null}
    </div>,
    document.body,
  );
}
