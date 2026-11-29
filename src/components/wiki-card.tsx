/**
 * A place's Wikipedia article as a card floating in the middle of the screen: picture, summary, a link
 * to the full article, and a close button. Comes up when you get to a spot (and from a place's page).
 */
import { useEffect, useState } from "react";
import { createPortal } from "react-dom";
import { ExternalLink, Loader2, X } from "lucide-react";
import { useBackClose } from "@/lib/sheet-back";
import { wikiFor, type WikiPage } from "@/lib/wiki";
import { nativeApp } from "@/lib/native";

export type WikiPlace = { id: string; name: string; lat: number | null; lon: number | null; state?: string | null };

async function openLink(url: string) {
  if (nativeApp) {
    const { Browser } = await import("@capacitor/browser");
    await Browser.open({ url });
  } else window.open(url, "_blank", "noopener");
}

/** `quiet`: when nothing's found, close without a word (it came up by itself). */
export function WikiCard({ place, quiet = false, onClose }: { place: WikiPlace; quiet?: boolean; onClose: () => void }) {
  useBackClose(onClose);
  const [page, setPage] = useState<WikiPage | null | undefined>(undefined);
  useEffect(() => {
    let live = true;
    wikiFor(place)
      .then((p) => {
        if (!live) return;
        setPage(p);
        if (!p && quiet) onClose();
      })
      .catch(() => {
        if (!live) return;
        setPage(null);
        if (quiet) onClose();
      });
    return () => {
      live = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [place.id]);
  // Came up by itself and still looking: nothing on screen yet.
  if (quiet && page === undefined) return null;
  return createPortal(
    <div role="dialog" aria-label={`About ${place.name}`} className="fixed inset-0 z-[75] grid place-items-center bg-black/45 p-5" onClick={onClose}>
      <div className="relative flex max-h-[80vh] w-full max-w-sm animate-[pop_0.3s_ease-out] flex-col overflow-hidden rounded-[22px] border border-line bg-surface shadow-2xl" onClick={(e) => e.stopPropagation()}>
        <button type="button" aria-label="Close" onClick={onClose} className="absolute top-3 right-3 z-10 grid size-10 place-items-center rounded-full bg-black/45 text-white backdrop-blur-sm">
          <X className="size-5" />
        </button>
        {page?.image ? <img src={page.image} alt="" className="h-48 w-full shrink-0 bg-elevated object-cover" /> : null}
        <div className="min-h-0 flex-1 overflow-y-auto p-4">
          <p className="text-xs font-semibold tracking-wide text-muted uppercase">{quiet ? "You're at" : "About"}</p>
          <h2 className="mt-0.5 pr-10 font-serif text-2xl leading-tight">{page?.title ?? place.name}</h2>
          {page === undefined ? (
            <p className="mt-3 flex items-center gap-2 text-sm text-muted">
              <Loader2 className="size-4 animate-spin" /> Looking it up on Wikipedia…
            </p>
          ) : page ? (
            <p className="mt-3 text-[15px] leading-relaxed">{page.extract}</p>
          ) : (
            <p className="mt-3 text-sm text-muted">Wikipedia doesn't have an article for this place.</p>
          )}
        </div>
        {page ? (
          <div className="flex shrink-0 items-center justify-between gap-3 border-t border-line px-4 py-3">
            <span className="text-xs text-faint">From Wikipedia</span>
            <button type="button" onClick={() => void openLink(page.url)} className="flex h-10 items-center gap-1.5 rounded-full bg-accent px-4 text-sm font-semibold text-accent-ink">
              Read more <ExternalLink className="size-4" />
            </button>
          </div>
        ) : null}
      </div>
    </div>,
    document.body,
  );
}
