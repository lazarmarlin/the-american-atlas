// Draft against the computer: five practice packs, keep 20, play. Picks start as a good 20, so one tap
// starts a game; tap cards to swap them in and out.
import { useMemo, useState } from "react";
import { createPortal } from "react-dom";
import { X } from "lucide-react";
import { cardOf } from "@/lib/sightings/cards";
import { DRAFT_DECK, bestDraft, draftPool } from "@/lib/sightings/draft";
import { AI_LEVELS, type AiLevel } from "@/lib/sightings/ai";
import { newSolo, saveSolo, type SoloSave } from "@/lib/sightings/solo";
import { useBackClose } from "@/lib/sheet-back";
import { CardPic, CardZoom } from "@/components/sightings/sightings-card";

export function DraftSheet({ level, sacred, fastDraw = false, onClose, onPlay }: { level: AiLevel; sacred: boolean; fastDraw?: boolean; onClose: () => void; onPlay: (save: SoloSave) => void }) {
  useBackClose(onClose);
  const [pool] = useState(() => draftPool(Math.random, sacred));
  const [picked, setPicked] = useState<Set<number>>(() => new Set(bestDraft(pool)));
  const [zoom, setZoom] = useState<string | null>(null);
  const order = useMemo(() => pool.map((id, i) => ({ id, i })).sort((a, b) => cardOf(a.id).cost - cardOf(b.id).cost || cardOf(a.id).no - cardOf(b.id).no), [pool]);
  const cryptids = [...picked].filter((i) => cardOf(pool[i]!).type === "cryptid").length;
  const toggle = (i: number) =>
    setPicked((s) => {
      const n = new Set(s);
      if (n.has(i)) n.delete(i);
      else if (n.size < DRAFT_DECK) n.add(i);
      return n;
    });
  const play = () => {
    const mine = [...picked].map((i) => pool[i]!);
    const theirPool = draftPool(Math.random, sacred);
    const theirs = bestDraft(theirPool).map((i) => theirPool[i]!);
    const save = newSolo({ level, myDeck: mine, myDeckName: "Your draft", aiDeck: theirs, aiDeckName: "Its draft", fastDraw });
    saveSolo(save);
    onPlay(save);
  };
  const w = Math.floor((Math.min(window.innerWidth, 640) - 32 - 3 * 8) / 4);
  return createPortal(
    <div role="dialog" aria-label="Draft" className="fixed inset-0 z-[85] flex flex-col bg-bg" data-testid="sg-draft">
      <div className="flex items-center gap-2 border-b border-line px-4 pt-[max(env(safe-area-inset-top),0.75rem)] pb-3">
        <div className="min-w-0 flex-1">
          <p className="font-serif text-xl">Draft</p>
          <p className="text-xs text-muted">Five practice packs. Keep {DRAFT_DECK}. Nothing here goes into your collection.</p>
        </div>
        <button type="button" onClick={onClose} aria-label="Close" className="grid size-10 place-items-center rounded-full bg-elevated">
          <X className="size-5" />
        </button>
      </div>
      <div className="flex-1 overflow-y-auto px-4 py-3">
        <p className="mb-2 text-sm text-muted">The best {DRAFT_DECK} are picked for you. Tap a card to take it out or put it in; press and hold to look closer.</p>
        <div className="flex flex-wrap gap-2">
          {order.map(({ id, i }) => (
            <button key={i} type="button" onClick={() => toggle(i)} onContextMenu={(e) => (e.preventDefault(), setZoom(id))} className="relative" aria-pressed={picked.has(i)} aria-label={`${cardOf(id).name}${picked.has(i) ? ", in your deck" : ""}`} data-testid="sg-draft-card">
              <CardPic id={id} width={w} dim={!picked.has(i)} />
              {picked.has(i) ? <span className="absolute top-1 right-1 grid size-5 place-items-center rounded-full bg-[#2d4b37] text-[11px] font-bold text-white">✓</span> : null}
            </button>
          ))}
        </div>
      </div>
      <div className="border-t border-line bg-bg px-4 pt-3 pb-[max(env(safe-area-inset-bottom),0.75rem)]">
        <p className="mb-2 text-center text-sm" data-testid="sg-draft-count">
          {picked.size} of {DRAFT_DECK} · {cryptids} cryptids
        </p>
        <button type="button" disabled={picked.size !== DRAFT_DECK || cryptids < 6} onClick={play} className="h-12 w-full rounded-full bg-ink text-bg disabled:opacity-40" data-testid="sg-draft-play">
          {picked.size !== DRAFT_DECK ? `Pick ${DRAFT_DECK - picked.size > 0 ? DRAFT_DECK - picked.size + " more" : picked.size - DRAFT_DECK + " fewer"}` : cryptids < 6 ? "Keep at least 6 cryptids" : `Play ${AI_LEVELS.find((l) => l.id === level)!.name}`}
        </button>
      </div>
      {zoom ? <CardZoom id={zoom} onClose={() => setZoom(null)} /> : null}
    </div>,
    document.body,
  );
}
