/**
 * The newest copy of each chat game this phone has (board id → game), shared by the game's card
 * and the chat's "your turn" chip, so a check asks the server only whether its version moved on
 * (pollGame), and the chip reuses what the card just fetched.
 */
import type { GamePlay, GameSame } from "@/lib/board-play";

const plays = new Map<string, { play: GamePlay; at: number; full: number }>();
/** Ask for the whole game now and then anyway: who's in it can change without a move. */
const FULL_EVERY_MS = 60_000;

export function cachedGame(id: string) {
  return plays.get(id) ?? null;
}

export function keepGame(play: GamePlay, full = true) {
  const had = plays.get(play.id);
  if (had && play.version < had.play.version) return;
  plays.set(play.id, { play, at: Date.now(), full: full ? Date.now() : had?.full ?? Date.now() });
  if (plays.size > 60) plays.delete(plays.keys().next().value!);
}

/** The game, from the server only if it changed since the copy here. */
export async function freshGame(id: string): Promise<GamePlay> {
  const { pollGame } = await import("@/lib/board-play");
  const had = plays.get(id);
  const askFull = !had || Date.now() - had.full > FULL_EVERY_MS;
  const got: GamePlay | GameSame = await pollGame({ data: { id, ...(askFull ? {} : { have: had!.play.version }) } });
  if ("same" in got) {
    const play = { ...had!.play, now: got.now };
    plays.set(id, { play, at: Date.now(), full: had!.full });
    return play;
  }
  keepGame(got);
  return got;
}
