/**
 * SIGHTINGS as a chat game (a board, like the other chat games): two seats, each picks a deck, then
 * the match (rules.ts). The decks stay secret; each player is sent only their own view.
 *
 * Collection play (the default): a deck has to be cards you own (checked on the server, board-play.ts).
 * Open play: any cards (like a printed set at the table).
 */
import { taped } from "@/lib/sightings/rules";
import { reportFor } from "@/lib/sightings/report";
import { GameError } from "@/lib/game-error";
import { cardOf, deckProblem, isCardId } from "@/lib/sightings/cards";
import { RuleError, applySightings, newSightings, sideOf, viewSightings, type Move, type Sightings, type SightingsView } from "@/lib/sightings/rules";

export type SightingsBoard = {
  k: "sightings";
  /** The board's maker first; the second seat goes to whoever picks a deck next. */
  seats: string[];
  /** Any cards (true), or only cards you own. */
  open: boolean;
  decks: (string[] | null)[];
  deckNames: (string | null)[];
  game: Sightings | null;
  /** Each player's own view of the match (filled in by sightingsView; never stored). */
  view?: SightingsView | null;
  wins: Record<string, number>;
  rounds: number;
  /**
   * Bounty Bucks on the next game (wagers.ts): offered by one seat; live once the other accepts and
   * the server holds both stakes; paid out when that game ends.
   */
  stake?: { amount: number; from: string; live: boolean } | null;
  /** A card-for-card trade on offer (one at a time), and how the last one went. */
  trade?: Trade | null;
  traded?: string | null;
  /** Each seat's Hunt catches (card ids), filled in by the server with their deck: +1 Grit on those. */
  caught?: (string[] | null)[];
  /** Fast draw for this table: 2 cards a turn. Set by whoever started it, before decks are in. */
  fastDraw?: boolean;
};
/** An offer: `from` gives `give` for `get` (cards from packs or the market; the server checks both have them). */
export type Trade = { from: string; give: string[]; get: string[]; at: number };
export const TRADE_MAX = 5;

export type SightingsMove =
  | { t: "sg-trade"; give: string[]; get: string[] }
  | { t: "sg-trade-ok" }
  | { t: "sg-trade-no" }
  | { t: "sg-stake"; amount: number }
  | { t: "sg-stake-ok" }
  | { t: "sg-stake-no" }
  | { t: "sg-stake-off" }
  | { t: "sg-open"; open: boolean } | { t: "sg-fast"; on: boolean } | { t: "sg-deck"; cards: string[]; name: string; caught?: string[] } | { t: "sg"; m: Move } | { t: "sg-again" } | { t: "sg-leave" };

export function newSightingsBoard(owner: string): SightingsBoard {
  return { k: "sightings", seats: [owner], open: false, decks: [null, null], deckNames: [null, null], game: null, wins: {}, rounds: 0 };
}

const seed = () => (Math.floor(Math.random() * 2 ** 31) ^ Date.now()) >>> 0;

function start(state: SightingsBoard): SightingsBoard {
  const [a, b] = state.decks;
  if (!a || !b || state.seats.length < 2) return state;
  return { ...state, game: newSightings([state.seats[0]!, state.seats[1]!], [a, b], seed(), undefined, { fastDraw: !!state.fastDraw, caught: [state.caught?.[0] ?? null, state.caught?.[1] ?? null], report: state.open ? undefined : (({ week, sky }) => ({ week, sky }))(reportFor()) }) };
}

export function sightingsMove(state: SightingsBoard, move: SightingsMove, me: string): SightingsBoard {
  switch (move.t) {
    case "sg-trade": {
      const clean = (ids: unknown) => (Array.isArray(ids) ? ids.map(String).filter(isCardId).slice(0, TRADE_MAX) : []);
      const give = clean(move.give), get = clean(move.get);
      if (!give.length || !get.length) throw new GameError("Pick at least one card to give and one to get.");
      if (state.trade && state.trade.from !== me) throw new GameError("There's an offer waiting for you: answer it first.");
      return { ...state, trade: { from: me, give, get, at: Date.now() }, traded: null };
    }
    case "sg-trade-ok": {
      // The cards themselves move on the server (board-play.ts) before this is saved.
      if (!state.trade) throw new GameError("There's no offer.");
      if (state.trade.from === me) throw new GameError("It's your own offer: wait for an answer.");
      return { ...state, trade: null, traded: "done" };
    }
    case "sg-trade-no": {
      if (!state.trade) throw new GameError("There's no offer.");
      return { ...state, trade: null, traded: state.trade.from === me ? "taken back" : "declined" };
    }
    case "sg-stake": {
      if (!state.seats.includes(me)) throw new GameError("You're watching this one.");
      if (state.open) throw new GameError("No stakes in open play: decks have to be your own cards.");
      if (state.game && state.game.phase !== "over") throw new GameError("Between games: finish this one first.");
      if (state.stake?.live) throw new GameError("There's already money on the next game.");
      if (![5, 20, 50].includes(move.amount)) throw new GameError("Stakes are $5, $20 or $50.");
      return { ...state, stake: { amount: move.amount, from: me, live: false } };
    }
    case "sg-stake-ok": {
      // Both stakes are taken on the server (board-play.ts) before this is saved.
      if (!state.stake || state.stake.live) throw new GameError("There's no offer.");
      if (state.stake.from === me) throw new GameError("It's your own offer: wait for an answer.");
      if (!state.seats.includes(me) || state.seats.length < 2) throw new GameError("Only the two players can take it.");
      if (state.game && state.game.phase !== "over" && (state.game.tape?.moves.length ?? 0) > 0) throw new GameError("Too late: this game's already going.");
      return { ...state, stake: { ...state.stake, live: true } };
    }
    case "sg-stake-no": {
      if (!state.stake || state.stake.live) throw new GameError("There's no offer.");
      return { ...state, stake: null };
    }
    case "sg-stake-off": {
      // Called off before the game starts: both stakes go back (board-play.ts).
      if (!state.stake?.live) throw new GameError("There's nothing on the table.");
      if (!state.seats.includes(me)) throw new GameError("You're watching this one.");
      if (state.game && state.game.phase !== "over" && (state.game.tape?.moves.length ?? 0) > 0) throw new GameError("The game's on: the money stays till it ends.");
      return { ...state, stake: null };
    }
    case "sg-open": {
      if (state.seats[0] !== me) throw new GameError("Whoever started the game picks that.");
      if (state.game || state.decks.some(Boolean)) throw new GameError("Decks are already in: that's set for this game.");
      return { ...state, open: move.open };
    }
    case "sg-fast": {
      if (state.seats[0] !== me) throw new GameError("Whoever started the game picks that.");
      if (state.game && state.game.phase !== "over") throw new GameError("A game is on: change it between games.");
      return { ...state, fastDraw: !!move.on };
    }
    case "sg-deck": {
      if (state.game && state.game.phase !== "over") throw new GameError("A game is on.");
      const problem = deckProblem(move.cards);
      if (problem) throw new GameError(problem);
      let seat = state.seats.indexOf(me);
      const seats = [...state.seats];
      if (seat < 0) {
        if (seats.length >= 2) throw new GameError("Two are already playing this one.");
        seats.push(me);
        seat = seats.length - 1;
      }
      const decks = [...state.decks];
      const deckNames = [...state.deckNames];
      decks[seat] = [...move.cards];
      const caught = [...(state.caught ?? [null, null])];
      caught[seat] = move.caught ?? null;
      deckNames[seat] = move.name.slice(0, 40) || "A deck";
      return start({ ...state, seats, decks, deckNames, caught, game: null });
    }
    case "sg": {
      const game = state.game;
      if (!game) throw new GameError("Pick decks first.");
      const side = sideOf(game, me);
      if (side === null) throw new GameError("You're watching this one.");
      let next: Sightings;
      try {
        next = taped(game, side, move.m, applySightings(game, side, move.m));
      } catch (err) {
        if (err instanceof RuleError) throw new GameError(err.message);
        throw err;
      }
      const ended = next.phase === "over" && game.phase !== "over";
      const wins = { ...state.wins };
      if (ended && next.winner !== null) {
        const who = next.players[next.winner].id;
        wins[who] = (wins[who] ?? 0) + 1;
      }
      // The money on this game is settled (board-play.ts) and gone from the table.
      return { ...state, game: next, wins, rounds: state.rounds + (ended ? 1 : 0), ...(ended && state.stake?.live ? { stake: null } : {}) };
    }
    case "sg-again": {
      if (!state.seats.includes(me)) throw new GameError("You're watching this one.");
      if (!state.game || state.game.phase !== "over") throw new GameError("Finish this game first.");
      // Same decks, a new shuffle; the one who went second goes first if the coin says so.
      return start(state);
    }
    case "sg-leave": {
      // Pick another deck: your deck goes, the game resets.
      const seat = state.seats.indexOf(me);
      if (seat < 0) throw new GameError("You're watching this one.");
      if (state.game && state.game.phase !== "over") throw new GameError("Finish (or concede) this game first.");
      const decks = [...state.decks];
      const deckNames = [...state.deckNames];
      decks[seat] = null;
      deckNames[seat] = null;
      return { ...state, decks, deckNames, game: null };
    }
  }
}

/** What one person sees: their own view of the match; decks are only "picked". */
export function sightingsView(state: SightingsBoard, me: string): SightingsBoard {
  const mine = state.seats.indexOf(me);
  return {
    ...state,
    decks: state.decks.map((d, i) => (d ? (i === mine ? d : []) : null)),
    game: null,
    view: state.game ? viewSightings(state.game, me) : null,
  };
}

export function sightingsWaiting(state: SightingsBoard): string[] {
  const g = state.game;
  if (!g) return state.seats.filter((_, i) => !state.decks[i]);
  if (g.phase === "over") return [];
  if (g.phase === "opening") return g.players.filter((p) => !p.ready).map((p) => p.id);
  return [g.players[g.active].id];
}

export function sightingsMyTurn(state: SightingsBoard, me: string): string | null {
  const g = state.game;
  const seat = state.seats.indexOf(me);
  if (!g) return seat >= 0 && !state.decks[seat] ? "Pick your deck" : seat < 0 && state.seats.length < 2 ? "Pick a deck to play" : null;
  if (g.phase === "over") return null;
  const side = sideOf(g, me);
  if (side === null) return null;
  if (g.phase === "opening") return g.players[side].ready ? null : "Keep or redraw your hand";
  return g.active === side ? "Your turn" : null;
}

export function sightingsLine(state: SightingsBoard, name: (id: string) => string): string {
  const g = state.game;
  if (!g) {
    const missing = state.seats.length < 2 ? "Waiting for a rival" : state.decks.some((d) => !d) ? `${state.seats.filter((_, i) => !state.decks[i]).map(name).join(" and ")} to pick a deck` : "";
    return missing || "Ready";
  }
  const proof = `${g.players[0].proof}–${g.players[1].proof}`;
  if (g.phase === "over") return g.winner === null ? `A draw, ${proof}` : `${name(g.players[g.winner].id)} won, ${proof} in Proof`;
  if (g.phase === "opening") return "Settling opening hands";
  return `${name(g.players[g.active].id)}'s turn · Proof ${proof}`;
}

export function sightingsNudges(before: SightingsBoard, after: SightingsBoard, mover: string, name: (id: string) => string, people: string[]): { to: string; body: string; key: string }[] {
  const out: { to: string; body: string; key: string }[] = [];
  const tell = (to: string | undefined, body: string, key: string) => {
    if (to && to !== mover && people.includes(to)) out.push({ to, body, key });
  };
  const moverName = name(mover);
  const b = before.game;
  const a = after.game;
  if (!b && !a && after.seats.length > before.seats.length) tell(after.seats[0], `${moverName} picked a deck for Sightings. Pick yours!`, `joined:${after.rounds}`);
  if (!b && a) for (const id of after.seats) tell(id, `Sightings: decks are in. Keep or redraw your hand.`, `start:${after.rounds}`);
  if (b && a && a.phase === "play" && (b.phase === "opening" || b.active !== a.active)) tell(a.players[a.active].id, `Your turn in Sightings (Proof ${a.players[a.active].proof}–${a.players[a.active === 0 ? 1 : 0].proof}).`, `turn:${after.rounds}:${a.turn}`);
  if (b && a && a.phase === "over" && b.phase !== "over") for (const id of after.seats) tell(id, `Sightings is over: ${sightingsLine(after, name)}.`, `end:${after.rounds}`);
  if (b && b.phase === "over" && a && a.phase === "opening") for (const id of after.seats) tell(id, `${moverName} wants another game of Sightings.`, `again:${after.rounds}`);
  return out;
}

/** The deck's cards that aren't in the collection (for the server's check). */
export function missingFrom(owned: Record<string, number>, cards: string[]): string[] {
  const need = new Map<string, number>();
  for (const id of cards) need.set(id, (need.get(id) ?? 0) + 1);
  return [...need].filter(([id, n]) => (owned[id] ?? 0) < n).map(([id]) => cardOf(id).name);
}
