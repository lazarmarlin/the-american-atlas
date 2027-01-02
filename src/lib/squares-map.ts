/**
 * Which City squares game (if any) is drawn on the main map. Kept on this
 * phone; the board's "Show on the map" switch sets it.
 */
import { create } from "zustand";

const KEY = "atlas.squares-on-map";

function read() {
  try {
    return localStorage.getItem(KEY);
  } catch {
    return null;
  }
}

export const useSquaresOnMap = create<{
  id: string | null;
  rev: number;
  /** `near`: the nearest place for it, when it was dealt ("2 miles north"). */
  dealt: { board: string; card: string; near?: string } | null;
  finished: { board: string; card: string; place: string } | null;
  /** In a game that isn't paused: tracking takes locations more often. */
  playing: boolean;
  /** Bumped when tracking finds squares (before they're sent): the map shows them straight away. */
  local: number;
}>(() => ({
  id: typeof window === "undefined" ? null : read(),
  rev: 0,
  dealt: null,
  finished: null,
  playing: false,
  local: 0,
}));

export function setSquaresPlaying(playing: boolean) {
  if (useSquaresOnMap.getState().playing !== playing) useSquaresOnMap.setState({ playing });
}

/** Tracking found squares (not sent yet). */
export function squaresFound() {
  useSquaresOnMap.setState((state) => ({ local: state.local + 1 }));
}

export function setSquaresOnMap(id: string | null) {
  try {
    if (id) localStorage.setItem(KEY, id);
    else localStorage.removeItem(KEY);
  } catch {
    // Kept for this visit only.
  }
  useSquaresOnMap.setState({ id });
}

/** Squares changed (tracking added some, someone skipped one): the map draws them again. */
export function squaresChanged() {
  useSquaresOnMap.setState((state) => ({ rev: state.rev + 1 }));
}

/** A modifier card was just dealt to you: the app shows it. */
export function cardDealt(board: string, card: string, near?: string) {
  useSquaresOnMap.setState((state) => ({ dealt: { board, card, near }, rev: state.rev + 1 }));
}

/** "Got it": the finished card first, then a new one drawn since (both can wait out a drive). */
export function cardSeen() {
  useSquaresOnMap.setState((state) => (state.finished ? { finished: null } : { dealt: null }));
}

/** You got to a card's place: the app says so. */
export function cardFinished(board: string, card: string, place: string) {
  useSquaresOnMap.setState((state) => ({
    finished: { board, card, place },
    // Drawn and done before anyone looked (on a drive): only "done" is news.
    dealt: state.dealt?.board === board && state.dealt.card === card ? null : state.dealt,
    rev: state.rev + 1,
  }));
}
