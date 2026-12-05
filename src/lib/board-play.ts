/**
 * Chat games on boards: the game as it stands (board_play), played one
 * checked move at a time. The rules are game-rules.ts; the board itself
 * (who can open it, the chat it was sent to) is boards.ts.
 */
import { createServerFn } from "@tanstack/react-start";
import { authMiddleware } from "@/lib/auth/middleware";
import { GameError, applyMove, gameLine, isGameKind, newGame, viewFor, type GameKind, type GameMove, type GameState } from "@/lib/game-rules";
import type { BoardPerson } from "@/lib/boards";

const BOARD_RE = /^bd-[a-z0-9]{8,24}$/;

export type GamePlay = {
  id: string;
  kind: GameKind;
  title: string;
  state: GameState;
  version: number;
  people: BoardPerson[];
  me: string;
  /** A line about how it stands ("Sam to play"). */
  line: string;
};

type Sql = Awaited<ReturnType<typeof import("@/lib/db").getSql>>;

async function load(sql: Sql, me: string, id: string) {
  const { loadAccess, boardPeople } = await import("@/lib/boards");
  const { board } = await loadAccess(sql, me, id);
  if (!isGameKind(board.kind)) throw new Error("That board isn't a game.");
  const kind = board.kind;
  const rows = await sql<{ state: unknown; version: number }>`select state, version from board_play where board_id = ${id}`;
  const raw = rows[0]?.state;
  const state = (typeof raw === "string" ? JSON.parse(raw) : raw) as GameState | undefined;
  const people = await boardPeople(sql, id, board.owner_id);
  return { kind, title: board.title, owner: board.owner_id, state: state && state.k === kind ? state : newGame(kind, board.owner_id), version: Number(rows[0]?.version ?? -1), people };
}

function out(id: string, me: string, game: Awaited<ReturnType<typeof load>>): GamePlay {
  const names = new Map(game.people.map((p) => [p.id, p.name]));
  const name = (who: string) => (who === me ? "You" : names.get(who) ?? "Someone");
  return { id, kind: game.kind, title: game.title, state: viewFor(game.state, me), version: game.version, people: game.people, me, line: gameLine(game.state, name) };
}

const idOf = (input: unknown) => {
  const id = String((input as { id?: unknown } | null)?.id ?? "");
  if (!BOARD_RE.test(id)) throw new Error("Unknown board");
  return id;
};

/** The game as you may see it. */
export const openGame = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator((input: unknown) => ({ id: idOf(input) }))
  .handler(async ({ context, data }): Promise<GamePlay> => {
    const { getSql } = await import("@/lib/db");
    const sql = await getSql();
    return out(data.id, context.userId, await load(sql, context.userId, data.id));
  });

/** Plays a move; says why not if it can't be played. */
export const playGame = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator((input: unknown) => {
    const move = ((input as { move?: unknown } | null)?.move ?? {}) as GameMove;
    if (!move || typeof move !== "object" || typeof move.t !== "string") throw new Error("Unknown move");
    return { id: idOf(input), move };
  })
  .handler(async ({ context, data }): Promise<GamePlay & { error?: string }> => {
    const { getSql } = await import("@/lib/db");
    const sql = await getSql();
    // Two people moving at once: try again on top of what the other one saved.
    for (let attempt = 0; attempt < 4; attempt++) {
      const game = await load(sql, context.userId, data.id);
      let next: GameState;
      try {
        next = applyMove(game.state, data.move, context.userId, game.people.map((p) => p.id));
      } catch (err) {
        if (err instanceof GameError) return { ...out(data.id, context.userId, game), error: err.message };
        throw err;
      }
      const body = JSON.stringify(next);
      const saved =
        game.version < 0
          ? await sql<{ version: number }>`
              insert into board_play (board_id, state, version) values (${data.id}, ${body}::jsonb, 1)
              on conflict (board_id) do nothing returning version
            `
          : await sql<{ version: number }>`
              update board_play set state = ${body}::jsonb, version = version + 1, updated_at = now()
              where board_id = ${data.id} and version = ${game.version} returning version
            `;
      if (!saved.length) continue;
      await sql`update boards set updated_at = now() where id = ${data.id}`;
      return out(data.id, context.userId, { ...game, state: next, version: Number(saved[0].version) });
    }
    throw new Error("Busy board. Try that again.");
  });
