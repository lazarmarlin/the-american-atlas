/**
 * Every City squares card and what it asks for, grouped by kind, so players know the deck. In a game,
 * cards that can't come up there (no place of their kind inside the area yet) are dimmed.
 */
import { createPortal } from "react-dom";
import { X } from "lucide-react";
import { SquareCardArt } from "@/components/square-card-art";
import { useBackClose } from "@/lib/sheet-back";
import { CARD_SURE_AFTER, CARD_SWAPS, SPOT_KINDS, SQUARE_CARDS, cardEvery, type Deck, type SquareCard } from "@/lib/square-cards";

type Group = { title: string; line: string; cards: SquareCard[] };

function groups(): Group[] {
  const placeCards = SQUARE_CARDS.filter((c) => c.cats);
  const everyday = SQUARE_CARDS.filter((c) => c.osm);
  const grid = SQUARE_CARDS.filter((c) => c.grid);
  const other = SQUARE_CARDS.filter((c) => !c.cats && !c.osm && !c.grid);
  return [
    { title: "Go somewhere", line: "A place from the atlas inside the game's area. Get within 300 feet and tap the card: I'm here.", cards: placeCards },
    { title: "Everyday places", line: "Places from OpenStreetMap inside the area. Get within 300 feet and tap the card.", cards: everyday },
    { title: "The grid", line: "Something about the squares themselves. The phone spots it as you go (you have to be standing in the square).", cards: grid },
    { title: "Breaks and wild cards", line: "A photo, a wait, or nothing at all.", cards: other },
  ];
}

/** How a card gets done, in a few words. */
function howDone(card: SquareCard) {
  if (card.gift) return `${card.gift} squares are yours right away`;
  if (card.wild) return "Done right away";
  if (card.wait) return `Wait ${card.wait} minutes`;
  if (card.photo) return "Take a photo in the app";
  if (card.cats || card.osm) return "Tap I'm here when you're there";
  return "Checked as you go";
}

export function CardGallery({ deck, zoom, rate, onClose }: { deck?: Deck | null; zoom?: number; rate?: number; onClose: () => void }) {
  useBackClose(onClose);
  const here = (card: SquareCard) => !deck || !(card.cats || card.osm) || (deck[card.id]?.length ?? 0) > 0;
  const every = zoom ? cardEvery(zoom, rate) : null;
  return createPortal(
    <div role="dialog" aria-label="All cards" className="fixed inset-0 z-[70] flex flex-col bg-bg">
      <div className="safe-top flex items-center gap-3 border-b border-line px-4 py-3">
        <div className="min-w-0 flex-1">
          <h2 className="font-serif text-2xl leading-tight">The cards</h2>
          <p className="text-sm text-muted">{SQUARE_CARDS.length} cards in the deck</p>
        </div>
        <button type="button" aria-label="Close" onClick={onClose} className="grid size-10 place-items-center rounded-full border border-line">
          <X className="size-5" />
        </button>
      </div>
      <div className="flex-1 overflow-y-auto px-4 pb-10">
        <div className="mt-4 rounded-card border border-line bg-surface p-3 text-sm leading-relaxed text-muted">
          Now and then a new square deals you a card{every ? ` (about 1 in ${Math.round(every)} new squares at this size)` : ""}, and a long stretch without one always ends with one
          {every ? ` (${Math.round(every * CARD_SURE_AFTER)} new squares)` : ""}. Until you've done what it says, new squares don't count. Can't do it nearby? You get {CARD_SWAPS} swaps
          a game.
        </div>
        {groups().map((group) => (
          <section key={group.title} className="mt-6" aria-label={group.title}>
            <h3 className="text-sm font-semibold tracking-wide text-muted uppercase">{group.title}</h3>
            <p className="mt-1 text-sm text-muted">{group.line}</p>
            <ul className="mt-2 divide-y divide-line rounded-card border border-line bg-surface">
              {group.cards.map((card) => {
                const ok = here(card);
                return (
                  <li key={card.id} className={"flex items-center gap-3 px-3 py-2.5 " + (ok ? "" : "opacity-50")}>
                    <SquareCardArt id={card.id} width={48} dim={!ok} className="shrink-0" />
                    <div className="min-w-0 flex-1">
                      <p className="text-[15px] font-medium">{card.name}</p>
                      <p className="text-sm leading-snug">{card.task}</p>
                      <p className="mt-0.5 text-xs text-muted">
                        {howDone(card)}
                        {card.osm ? ` · ${SPOT_KINDS[card.osm] ?? card.osm}` : ""}
                        {card.easy ? " · Not in a Hard game past halfway" : ""}
                        {!ok ? " · None inside this area" : ""}
                      </p>
                    </div>
                  </li>
                );
              })}
            </ul>
          </section>
        ))}
      </div>
    </div>,
    document.body,
  );
}
