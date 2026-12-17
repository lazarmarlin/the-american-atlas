// SIGHTINGS in a chat (or on the Boards page): pick a deck, then play at the table (full screen).
import { useEffect, useState } from "react";
import { Layers } from "lucide-react";
import { STARTERS, cardOf } from "@/lib/sightings/cards";
import type { SightingsBoard, SightingsMove } from "@/lib/sightings/game";
import type { Collection } from "@/lib/sightings/collection";
import { CardPic } from "@/components/sightings/sightings-card";
import { SightingsTable } from "@/components/sightings/sightings-table";

type Props = {
  game: SightingsBoard;
  me: string;
  busy: boolean;
  name: (id: string | null | undefined) => string;
  send: (move: SightingsMove) => void;
  note: string | null;
};

/** The decks you can play with: the two starters and your own. */
function useDecks() {
  const [col, setCol] = useState<Collection | null>(null);
  useEffect(() => {
    let dead = false;
    void import("@/lib/sightings/collection")
      .then(({ myCollection }) => myCollection())
      .then((c) => {
        if (!dead) setCol(c);
      })
      .catch(() => {});
    return () => {
      dead = true;
    };
  }, []);
  return col;
}

export default function SightingsGame({ game, me, busy, name, send, note }: Props) {
  const [table, setTable] = useState(false);
  const [picking, setPicking] = useState(false);
  const col = useDecks();
  const seat = game.seats.indexOf(me);
  const view = game.view ?? null;
  const playing = !!view;
  const waitingDeck = seat >= 0 ? !game.decks[seat] : game.seats.length < 2;
  // A match starting (or my turn coming round) opens the table.
  const myMove = !!view && view.me !== null && ((view.phase === "opening" && !view.players[view.me].ready) || (view.phase === "play" && view.active === view.me));
  const [autoOpened, setAutoOpened] = useState(false);
  useEffect(() => {
    if (myMove && !autoOpened && view?.phase === "opening") {
      setTable(true);
      setAutoOpened(true);
    }
  }, [myMove, autoOpened, view?.phase]);

  const decks = [
    ...STARTERS.map((s) => ({ id: s.id, name: s.name, blurb: s.blurb, cards: s.cards })),
    ...(col?.decks ?? []).map((d) => ({ id: d.id, name: d.name, blurb: `${d.cards.length} cards`, cards: d.cards })),
  ];
  const face = (cards: string[]) => {
    const best = [...cards].map(cardOf).filter((c) => c.type === "cryptid").sort((a, b) => b.cost - a.cost)[0];
    return best?.id ?? "back";
  };

  const n = (id: string | undefined) => (id ? name(id) : "");
  const proof = view ? `${view.players[0].proof}–${view.players[1].proof}` : "";
  return (
    <div className="text-ink" data-testid="sightings-game">
      <div className="flex items-center gap-2">
        <CardPic id="back" width={34} />
        <div className="min-w-0 flex-1">
          <p className="font-serif text-lg leading-tight">Sightings</p>
          <p className="truncate text-xs text-muted">
            {game.seats.map((s) => n(s)).join(" vs ")}
            {game.seats.length < 2 ? " · waiting for a rival" : ""}
            {game.open ? " · open play" : ""}
          </p>
        </div>
        {Object.keys(game.wins).length ? (
          <span className="text-xs text-muted">
            {Object.entries(game.wins)
              .map(([id, w]) => `${n(id)} ${w}`)
              .join(" · ")}
          </span>
        ) : null}
      </div>

      {playing ? (
        <div className="mt-3">
          <p className="text-sm">
            {view!.phase === "over" ? (view!.winner === null ? "A draw" : `${n(view!.players[view!.winner].id)} won`) : view!.phase === "opening" ? "Opening hands…" : `${n(view!.players[view!.active].id)}'s turn`} · Proof {proof}
          </p>
          <p className="mt-0.5 truncate text-xs text-muted">{view!.log.at(-1)?.text ?? ""}</p>
          <div className="mt-2 flex gap-2">
            <button type="button" onClick={() => setTable(true)} className={"h-10 flex-1 rounded-full text-sm font-medium " + (myMove ? "bg-[#1d3024] text-[#e7cf8f]" : "border border-line")} data-testid="sg-open-table">
              {myMove ? "Your move: open the table" : view!.phase === "over" ? "See the table" : "Open the table"}
            </button>
          </div>
          {view!.phase === "over" && seat >= 0 ? (
            <div className="mt-2 flex gap-2">
              <button type="button" disabled={busy} onClick={() => send({ t: "sg-again" })} className="h-10 flex-1 rounded-full bg-ink text-sm text-bg disabled:opacity-50">
                Play again
              </button>
              <button type="button" disabled={busy} onClick={() => send({ t: "sg-leave" })} className="h-10 rounded-full border border-line px-4 text-sm">
                Change deck
              </button>
            </div>
          ) : null}
        </div>
      ) : (
        <div className="mt-3">
          {game.seats[0] === me && !game.decks.some(Boolean) ? (
            <label className="mb-2 flex items-center gap-2 text-sm">
              <input type="checkbox" checked={game.open} onChange={(e) => send({ t: "sg-open", open: e.target.checked })} className="size-4" />
              Open play
              <span className="text-xs text-muted">any cards, not just ones you own</span>
            </label>
          ) : null}
          <ul className="space-y-1 text-sm">
            {[0, 1].map((i) => (
              <li key={i} className="flex justify-between">
                <span>{game.seats[i] ? n(game.seats[i]) : "A rival"}</span>
                <span className="text-muted">{game.decks[i] ? `Ready (${game.deckNames[i]})` : "Picking a deck"}</span>
              </li>
            ))}
          </ul>
          {waitingDeck ? (
            <button type="button" onClick={() => setPicking(true)} className="mt-3 flex h-11 w-full items-center justify-center gap-2 rounded-full bg-[#1d3024] text-sm font-medium text-[#e7cf8f]" data-testid="sg-pick-deck">
              <Layers className="size-4" /> Pick your deck
            </button>
          ) : seat >= 0 ? (
            <button type="button" disabled={busy} onClick={() => send({ t: "sg-leave" })} className="mt-3 h-10 w-full rounded-full border border-line text-sm">
              Change my deck
            </button>
          ) : null}
        </div>
      )}
      {note && !table ? <p className="mt-2 text-sm text-[#a23a2c]">{note}</p> : null}

      {picking ? (
        <div className="fixed inset-0 z-[85] flex flex-col bg-bg" role="dialog" aria-label="Pick a deck">
          <div className="flex items-center justify-between px-4 pt-[max(env(safe-area-inset-top),0.75rem)] pb-2">
            <p className="font-serif text-2xl">Pick a deck</p>
            <button type="button" onClick={() => setPicking(false)} className="h-9 rounded-full border border-line px-4 text-sm">
              Close
            </button>
          </div>
          <p className="px-4 text-sm text-muted">{game.open ? "Open play: any deck goes." : "Your starters and your own decks (built in the Hunt: Cards › Decks)."}</p>
          <ul className="mt-3 flex-1 space-y-2 overflow-y-auto px-4 pb-6">
            {decks.map((d) => (
              <li key={d.id}>
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => {
                    setPicking(false);
                    send({ t: "sg-deck", cards: d.cards, name: d.name });
                  }}
                  className="flex w-full items-center gap-3 rounded-xl border border-line p-2 text-left active:bg-elevated"
                >
                  <CardPic id={face(d.cards)} width={52} />
                  <span className="min-w-0">
                    <span className="block font-medium">{d.name}</span>
                    <span className="block text-xs text-muted">{d.blurb}</span>
                  </span>
                </button>
              </li>
            ))}
          </ul>
        </div>
      ) : null}

      {table && view ? <SightingsTable view={view} send={(m) => send({ t: "sg", m })} busy={busy} name={(id) => n(id)} note={note} onClose={() => setTable(false)} /> : null}
    </div>
  );
}
