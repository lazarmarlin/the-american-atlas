// SIGHTINGS in a chat (or on the Boards page): pick a deck, then play at the table (full screen).
import { lazy, Suspense, useEffect, useState } from "react";
import { BookOpen, Bot, GalleryHorizontalEnd, GraduationCap, Layers } from "lucide-react";
import { STARTERS, cardOf } from "@/lib/sightings/cards";
import type { SightingsBoard, SightingsMove } from "@/lib/sightings/game";
import type { Collection } from "@/lib/sightings/collection";
import { SightingsTable } from "@/components/sightings/sightings-table";
import { ReplaySheet } from "@/components/sightings/sightings-replay";
import { TradeCard, TradePanel } from "@/components/sightings/sightings-trade";
import { GuideSheet } from "@/components/sightings/sightings-guide";
import { TutorialMatch } from "@/components/sightings/sightings-solo";
import { tutorialDone } from "@/lib/sightings/solo";
import { lobbyArtUrl } from "@/lib/sightings/card-images";
import { DeckStack, Fan, HourIcon, ProofEyes, SG, TableLight } from "@/components/sightings/sightings-theme";

const SightingsScreen = lazy(() => import("@/components/sightings/sightings-screen"));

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
  const [lobby, setLobby] = useState(false);
  const [picking, setPicking] = useState(false);
  const [replay, setReplay] = useState(false);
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
    ...(col?.decks ?? []).map((d) => ({ id: d.id, name: d.name, blurb: "Built by you.", cards: d.cards })),
  ];
  const face = (cards: string[]) => {
    const best = [...cards].map(cardOf).filter((c) => c.type === "cryptid").sort((a, b) => b.cost - a.cost)[0];
    return best?.id ?? "back";
  };

  const n = (id: string | undefined) => (id ? name(id) : "");
  const [guide, setGuide] = useState(false);
  const [firstGame, setFirstGame] = useState(false);
  const [screen, setScreen] = useState<null | "play" | "collection">(null);
  const top = (cards: string[], k = 3) =>
    [...new Set(cards)]
      .map(cardOf)
      .filter((c) => c.type === "cryptid")
      .sort((a, b) => b.cost - a.cost || a.no - b.no)
      .slice(0, k)
      .map((c) => c.id);
  // Your seat at the bottom, your rival's across the table (a watcher sees seat 1 on top).
  const near = seat >= 0 ? seat : 0;
  const far = near === 0 ? 1 : 0;
  const status = (i: number) => (!game.seats[i] ? "Open seat" : game.decks[i] ? `Playing ${game.deckNames[i]}` : "Choosing a deck");
  const who = (i: number) => (!game.seats[i] ? "A rival" : game.seats[i] === me ? "You" : n(game.seats[i]));
  const turnLine = view
    ? view.phase === "over"
      ? view.winner === null
        ? "A draw"
        : view.players[view.winner].id === me
          ? "You won this one"
          : `${n(view.players[view.winner].id)} won this one`
      : view.phase === "opening"
        ? "Opening hands"
        : view.players[view.active].id === me
          ? "Your turn"
          : `${n(view.players[view.active].id)}'s turn`
    : null;
  const wins = Object.entries(game.wins);

  const Seat = ({ i }: { i: number }) => {
    const pv = view ? view.players.find((p) => p.id === game.seats[i]) : null;
    return (
      <div className="flex items-center gap-3" data-testid={`sg-seat-${i}`}>
        <DeckStack ready={!!game.decks[i]} width={38} />
        <div className="min-w-0 flex-1">
          <p className="truncate font-serif text-lg leading-tight" style={{ color: SG.bone }}>
            {who(i)}
          </p>
          <p className="truncate text-xs" style={{ color: SG.mist }}>
            {pv ? `${pv.hand.length} cards in hand` : status(i)}
          </p>
        </div>
        {pv ? <ProofEyes n={pv.proof} label={who(i)} size={15} /> : null}
      </div>
    );
  };

  // Sent as a trade from a collection, and nobody's picked a deck: just the trade.
  if ((game.trade || game.traded) && !view && game.decks.every((d) => !d) && !lobby) return <TradeCard game={game} me={me} busy={busy} name={n} send={send} onPlay={() => setLobby(true)} />;

  return (
    <div className="relative overflow-hidden rounded-2xl text-white shadow-[0_10px_30px_rgba(0,0,0,0.35)]" data-testid="sightings-game">
      <TableLight hour={view?.clock ?? "dusk"} />
      {lobbyArtUrl ? <img src={lobbyArtUrl} alt="" aria-hidden="true" className="pointer-events-none absolute inset-x-0 top-0 h-64 w-full object-cover opacity-40 [mask-image:linear-gradient(to_bottom,black_40%,transparent)]" /> : null}
      <div className="relative px-4 pt-4 pb-4">
        <Seat i={far} />

        <div className="my-5 text-center">
          <p className="font-serif text-[2rem] leading-none tracking-tight" style={{ color: SG.bone }}>
            Sightings
          </p>
          {view ? (
            <div className="mt-2 flex items-center justify-center gap-2 text-sm" style={{ color: SG.bone }}>
              <HourIcon hour={view.clock} className="size-4 opacity-80" />
              <span>{turnLine}</span>
            </div>
          ) : (
            <p className="mx-auto mt-2 max-w-[17rem] text-sm leading-snug" style={{ color: SG.mist }}>
              A card game for two. Lure cryptids, spread Rumors, and be first to make your case.
            </p>
          )}
          {view && view.phase !== "opening" && view.log.length ? (
            <p className="mx-auto mt-1 max-w-[18rem] truncate text-xs" style={{ color: SG.mist }}>
              {view.log.at(-1)?.text}
            </p>
          ) : null}
        </div>

        <Seat i={near} />

        {!view ? (
          <ol className="mt-5 space-y-1.5" aria-label="How a game goes">
            {(
              [
                ["Lure", "Spend your Lure to bring cryptids into your three slots."],
                ["Rumor", "Play any card face-down. Your rival can't tell a trap from a bluff."],
                ["Prowl", "Send a cryptid across. An empty slot means a Sighting: 1 Proof."],
              ] as const
            ).map(([t, d]) => (
              <li key={t} className="flex items-baseline gap-3 rounded-xl px-3 py-2" style={{ background: "rgba(239,228,200,0.07)" }}>
                <span className="w-14 shrink-0 font-serif text-lg leading-none" style={{ color: SG.brass }}>
                  {t}
                </span>
                <span className="text-[13px] leading-snug" style={{ color: SG.bone }}>
                  {d}
                </span>
              </li>
            ))}
          </ol>
        ) : null}

        <div className="mt-4 space-y-2">
          {playing ? (
            <>
              <button type="button" onClick={() => setTable(true)} className={"h-12 w-full rounded-full text-[15px] font-semibold " + (myMove ? "shadow-[0_0_22px_rgba(216,184,106,0.45)]" : "")} style={myMove ? { background: SG.brass, color: "#1d2a1f" } : { border: "1px solid rgba(239,228,200,0.35)", color: SG.bone }} data-testid="sg-open-table">
                {myMove ? "Your move: open the table" : view!.phase === "over" ? "See the table" : "Open the table"}
              </button>
              {view!.phase === "over" && seat >= 0 ? (
                <div className="flex gap-2">
                  <button type="button" disabled={busy} onClick={() => send({ t: "sg-again" })} className="h-11 flex-1 rounded-full text-sm font-semibold disabled:opacity-50" style={{ background: SG.bone, color: "#1d2a1f" }}>
                    Play again
                  </button>
                  <button type="button" disabled={busy} onClick={() => send({ t: "sg-leave" })} className="h-11 rounded-full px-4 text-sm" style={{ border: "1px solid rgba(239,228,200,0.35)", color: SG.bone }}>
                    Change deck
                  </button>
                </div>
              ) : null}
              {view!.phase === "over" && view!.tape ? (
                <button type="button" onClick={() => setReplay(true)} className="h-10 w-full rounded-full text-sm" style={{ border: "1px solid rgba(239,228,200,0.35)", color: SG.bone }} data-testid="sg-replay-open">
                  Watch the replay
                </button>
              ) : null}
              {replay && view!.tape ? <ReplaySheet tape={view!.tape} me={me} name={n} onClose={() => setReplay(false)} /> : null}
            </>
          ) : waitingDeck ? (
            <button type="button" onClick={() => setPicking(true)} className="flex h-12 w-full items-center justify-center gap-2 rounded-full text-[15px] font-semibold shadow-[0_0_22px_rgba(216,184,106,0.35)]" style={{ background: SG.brass, color: "#1d2a1f" }} data-testid="sg-pick-deck">
              <Layers className="size-4" /> Pick your deck
            </button>
          ) : seat >= 0 ? (
            <button type="button" disabled={busy} onClick={() => send({ t: "sg-leave" })} className="h-11 w-full rounded-full text-sm" style={{ border: "1px solid rgba(239,228,200,0.35)", color: SG.bone }}>
              Change my deck
            </button>
          ) : null}
          {!playing && seat >= 0 && !waitingDeck && game.seats.length < 2 ? (
            <p className="text-center text-xs" style={{ color: SG.mist }}>
              Waiting for a rival. Send this game to a friend; it starts when they pick a deck.
            </p>
          ) : null}
        </div>

        <StakePanel game={game} me={me} busy={busy} name={n} send={send} />
        <TradePanel game={game} me={me} busy={busy} name={n} send={send} />

        <div className="mt-3 flex flex-wrap items-center justify-between gap-x-3 gap-y-2 text-xs" style={{ color: SG.mist }}>
          <span className="flex flex-wrap gap-2">
            <button type="button" onClick={() => setGuide(true)} className="flex h-9 items-center gap-1.5 rounded-full px-3 whitespace-nowrap" style={{ background: "rgba(239,228,200,0.08)", color: SG.bone }} data-testid="sg-how">
              <BookOpen className="size-3.5" /> How to play
            </button>
            <button type="button" onClick={() => setScreen("play")} className="flex h-9 items-center gap-1.5 rounded-full px-3 whitespace-nowrap" style={{ background: "rgba(239,228,200,0.08)", color: SG.bone }} data-testid="sg-play-computer">
              <Bot className="size-3.5" /> Play the computer
            </button>
            <button type="button" onClick={() => setScreen("collection")} className="flex h-9 items-center gap-1.5 rounded-full px-3 whitespace-nowrap" style={{ background: "rgba(239,228,200,0.08)", color: SG.bone }} data-testid="sg-your-cards">
              <GalleryHorizontalEnd className="size-3.5" /> Your cards
            </button>
            {!playing && !tutorialDone() ? (
              <button type="button" onClick={() => setFirstGame(true)} className="flex h-9 items-center gap-1.5 rounded-full px-3 whitespace-nowrap" style={{ background: "rgba(216,184,106,0.16)", color: SG.brass }} data-testid="sg-try-first">
                <GraduationCap className="size-3.5" /> New? Practice first
              </button>
            ) : null}
          </span>
          {game.seats[0] === me && !game.decks.some(Boolean) ? (
            <span className="flex flex-wrap gap-x-4 gap-y-1">
              <label className="flex items-center gap-2 whitespace-nowrap" style={{ color: SG.bone }}>
                <input type="checkbox" checked={game.open} onChange={(e) => send({ t: "sg-open", open: e.target.checked })} className="size-4 accent-[#d8b86a]" />
                Open play (any cards)
              </label>
              <label className="flex items-center gap-2 whitespace-nowrap" style={{ color: SG.bone }}>
                <input type="checkbox" checked={!!game.fastDraw} onChange={(e) => send({ t: "sg-fast", on: e.target.checked })} className="size-4 accent-[#d8b86a]" data-testid="sg-fast-draw" />
                Fast draw (2 a turn)
              </label>
            </span>
          ) : game.open || game.fastDraw ? (
            <span>{[game.open ? "Open play: any cards" : "", game.fastDraw ? "Fast draw: 2 a turn" : ""].filter(Boolean).join(". ")}</span>
          ) : wins.length ? (
            <span className="truncate">Won so far: {wins.map(([id, w]) => `${id === me ? "you" : n(id)} ${w}`).join(", ")}</span>
          ) : null}
        </div>
        {note && !table ? <p className="mt-2 rounded-lg px-3 py-2 text-sm" style={{ background: "rgba(194,85,58,0.25)", color: SG.bone }}>{note}</p> : null}
      </div>

      {picking ? (
        <div className="fixed inset-0 z-[85] flex flex-col text-white" role="dialog" aria-label="Pick a deck">
          <TableLight hour="dusk" />
          <div className="relative flex items-center justify-between px-4 pt-[max(env(safe-area-inset-top),0.75rem)] pb-1">
            <p className="font-serif text-3xl" style={{ color: SG.bone }}>
              Pick a deck
            </p>
            <button type="button" onClick={() => setPicking(false)} className="h-9 rounded-full px-4 text-sm" style={{ border: "1px solid rgba(239,228,200,0.35)", color: SG.bone }}>
              Close
            </button>
          </div>
          <p className="relative px-4 text-sm" style={{ color: SG.mist }}>
            {game.open ? "Open play: any deck goes." : "Your two starter decks, and any you've built in the Hunt (Cards, then Decks)."}
          </p>
          <ul className="relative mt-4 flex-1 space-y-3 overflow-y-auto px-4 pb-8">
            {decks.map((d, i) => (
              <li key={d.id}>
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => {
                    setPicking(false);
                    send({ t: "sg-deck", cards: d.cards, name: d.name });
                  }}
                  className="flex w-full items-center gap-4 rounded-2xl p-3 text-left transition-colors active:bg-white/10"
                  style={{ background: "rgba(239,228,200,0.07)", border: "1px solid rgba(239,228,200,0.12)" }}
                >
                  <Fan ids={top(d.cards).length ? top(d.cards) : [face(d.cards)]} width={50} />
                  <span className="min-w-0 flex-1">
                    <span className="block font-serif text-xl leading-tight" style={{ color: SG.bone }}>
                      {d.name}
                    </span>
                    <span className="mt-1 block text-[13px] leading-snug" style={{ color: SG.mist }}>
                      {d.blurb}
                    </span>
                    <span className="mt-1.5 block text-xs" style={{ color: SG.brass }}>
                      {i < STARTERS.length ? "Starter deck, 30 cards" : `Your deck, ${d.cards.length} cards`}
                    </span>
                  </span>
                </button>
              </li>
            ))}
          </ul>
        </div>
      ) : null}

      {guide ? <GuideSheet onClose={() => setGuide(false)} /> : null}
      {firstGame ? <TutorialMatch onClose={() => setFirstGame(false)} /> : null}
      {screen ? (
        <Suspense fallback={null}>
          <SightingsScreen start={screen} onClose={() => setScreen(null)} />
        </Suspense>
      ) : null}
      {table && view ? <SightingsTable view={view} send={(m) => send({ t: "sg", m })} busy={busy} name={(id) => n(id)} note={note} onClose={() => setTable(false)} onHelp={() => setGuide(true)} /> : null}
    </div>
  );
}

/** Bounty Bucks on the next game, against a friend (lib/sightings/wagers.ts holds the money). */
function StakePanel({ game, me, busy, name, send }: { game: SightingsBoard; me: string; busy: boolean; name: (id: string) => string; send: (m: SightingsMove) => void }) {
  if (game.open || !game.seats.includes(me) || game.seats.length < 2) return null;
  const other = game.seats.find((s) => s !== me)!;
  const on = game.game && game.game.phase !== "over";
  const started = on && (game.game!.tape?.moves.length ?? 0) > 0;
  const s = game.stake;
  const box = "mt-3 rounded-xl px-3 py-2.5 text-[13px]";
  const style = { background: "rgba(216,184,106,0.12)", color: SG.bone };
  const pill = "h-9 rounded-full px-3.5 text-[13px] font-semibold disabled:opacity-50";
  const wins = (a: number) => a + Math.round(a * 0.9);
  if (s?.live)
    return (
      <div className={box} style={style} data-testid="sg-stake">
        <p>
          Playing for <b>${s.amount}</b> each. The winner gets ${wins(s.amount)} back (the house keeps a tenth); a draw gives both back.
        </p>
        {!started ? (
          <button type="button" disabled={busy} onClick={() => send({ t: "sg-stake-off" })} className={pill + " mt-2"} style={{ border: "1px solid rgba(239,228,200,0.35)" }}>
            Call it off
          </button>
        ) : null}
      </div>
    );
  if (s)
    return (
      <div className={box} style={style} data-testid="sg-stake">
        <p>{s.from === me ? `You offered $${s.amount} on the next game. Waiting for ${name(other)}.` : `${name(s.from)} wants to play the next game for $${s.amount} each.`}</p>
        <div className="mt-2 flex gap-2">
          {s.from === me ? (
            <button type="button" disabled={busy} onClick={() => send({ t: "sg-stake-no" })} className={pill} style={{ border: "1px solid rgba(239,228,200,0.35)" }}>
              Take it back
            </button>
          ) : (
            <>
              <button type="button" disabled={busy} onClick={() => send({ t: "sg-stake-ok" })} className={pill} style={{ background: SG.brass, color: "#1d2a1f" }} data-testid="sg-stake-ok">
                You’re on: ${s.amount}
              </button>
              <button type="button" disabled={busy} onClick={() => send({ t: "sg-stake-no" })} className={pill} style={{ border: "1px solid rgba(239,228,200,0.35)" }}>
                No thanks
              </button>
            </>
          )}
        </div>
      </div>
    );
  if (on) return null;
  return (
    <div className={box} style={style} data-testid="sg-stake">
      <p>Play the next game for Bounty Bucks? Up to three games a day, one per Hunt catch.</p>
      <div className="mt-2 flex gap-2">
        {[5, 20, 50].map((a) => (
          <button key={a} type="button" disabled={busy} onClick={() => send({ t: "sg-stake", amount: a })} className={pill} style={{ border: "1px solid rgba(216,184,106,0.6)", color: SG.brass }} data-testid={`sg-stake-${a}`}>
            ${a}
          </button>
        ))}
      </div>
    </div>
  );
}
