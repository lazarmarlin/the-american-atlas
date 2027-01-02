/**
 * Chat games on boards: the game as it stands (board_play), played one
 * checked move at a time. The rules are game-rules.ts; the board itself
 * (who can open it, the chat it was sent to) is boards.ts.
 */
import { createServerFn } from "@tanstack/react-start";
import { authMiddleware } from "@/lib/auth/middleware";
import { GameError, applyMove, gameLine, isGameKind, newGame, nudgesFor, gameOver, viewFor, type GameKind, type GameMove, type GameState } from "@/lib/game-rules";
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
  /** Called off with no result: who left. */
  closed?: string;
  /** The server's clock when this was sent (a phone's clock can be off: Draw it's minute goes by this). */
  now: number;
};

type Sql = Awaited<ReturnType<typeof import("@/lib/db").getSql>>;

async function load(sql: Sql, me: string, id: string) {
  const { loadAccess, boardPeople } = await import("@/lib/boards");
  const { board } = await loadAccess(sql, me, id);
  if (!isGameKind(board.kind)) throw new Error("That board isn't a game.");
  const kind = board.kind;
  const rows = await sql<{ state: unknown; version: number; closed: boolean; closed_by: string | null }>`select state, version, closed_at is not null as closed, closed_by from board_play where board_id = ${id}`;
  // Called off: as it stood, whoever's left (no new questions made for it either).
  const closed = rows[0]?.closed ? (rows[0].closed_by ?? "") : null;
  const raw = rows[0]?.state;
  const state = (typeof raw === "string" ? JSON.parse(raw) : raw) as GameState | undefined;
  const people = await boardPeople(sql, id, board.owner_id);
  if (closed !== null && state) {
    const { namesFor } = await import("@/lib/messages");
    const left = (await namesFor(sql, [closed])).get(closed) ?? "Someone";
    return { kind, title: board.title, owner: board.owner_id, state, version: Number(rows[0]!.version), people, closed: left };
  }
  // Road trip trivia: a round's questions, made when it starts (and kept, so everyone gets the same ones).
  if (kind === "roadtrivia" && (!state || (state.k === "roadtrivia" && !state.qs.length))) {
    const base = state && state.k === "roadtrivia" ? state : (newGame("roadtrivia", board.owner_id) as Extract<GameState, { k: "roadtrivia" }>);
    const { makeTrivia } = await import("@/lib/road-trivia.server");
    const filled: GameState = { ...base, qs: await makeTrivia(sql, people) };
    const version = Number(rows[0]?.version ?? -1);
    const saved =
      version < 0
        ? await sql<{ version: number }>`insert into board_play (board_id, state, version) values (${id}, ${JSON.stringify(filled)}::jsonb, 1) on conflict (board_id) do nothing returning version`
        : await sql<{ version: number }>`update board_play set state = ${JSON.stringify(filled)}::jsonb, version = version + 1, updated_at = now() where board_id = ${id} and version = ${version} returning version`;
    // Someone else made them at the same moment: theirs it is.
    if (!saved.length) return load(sql, me, id);
    return { kind, title: board.title, owner: board.owner_id, state: filled, version: Number(saved[0]!.version), people, closed: null };
  }
  // General trivia: a topic picked and no questions yet: a round of ten, kept like trivia's.
  if (kind === "quiz" && state && state.k === "quiz" && state.topic && !state.qs.length) {
    const { makeQuiz } = await import("@/lib/quiz.server");
    const made = await makeQuiz(state.topic, state.level ?? "any", state.seen ?? []);
    const filled: GameState = { ...state, qs: made.qs, seen: made.seen };
    const version = Number(rows[0]?.version ?? -1);
    const saved = await sql<{ version: number }>`update board_play set state = ${JSON.stringify(filled)}::jsonb, version = version + 1, updated_at = now() where board_id = ${id} and version = ${version} returning version`;
    if (!saved.length) return load(sql, me, id);
    return { kind, title: board.title, owner: board.owner_id, state: filled, version: Number(saved[0]!.version), people, closed: null };
  }
  // Not played yet: the same fresh game every time it's opened (its shuffle from the board's id), so
  // the three things to draw don't change between looking and picking.
  const fresh = () => newGame(kind, board.owner_id, [...id].reduce((h, ch) => (Math.imul(h, 31) + ch.charCodeAt(0)) >>> 0, 7));
  return { kind, title: board.title, owner: board.owner_id, state: state && state.k === kind ? state : fresh(), version: Number(rows[0]?.version ?? -1), people, closed: null };
}

function out(id: string, me: string, game: Awaited<ReturnType<typeof load>>): GamePlay {
  const names = new Map(game.people.map((p) => [p.id, p.name]));
  const name = (who: string) => (who === me ? "You" : names.get(who) ?? "Someone");
  return { id, kind: game.kind, title: game.title, state: viewFor(game.state, me), version: game.version, people: game.people, me, line: game.closed === null ? gameLine(game.state, name) : "Called off", ...(game.closed === null ? {} : { closed: game.closed }), now: Date.now() };
}

/**
 * Someone's coming off a board: a game they're in ends with no result, and stakes go back to both.
 * A game with others still playing, and no seat of theirs, carries on.
 */
export async function callOff(sql: Sql, id: string, person: string) {
  const rows = await sql<{ state: unknown; owner_id: string }>`
    select p.state, b.owner_id from board_play p join boards b on b.id = p.board_id where p.board_id = ${id} and p.closed_at is null
  `;
  if (!rows[0]) return;
  const state = (typeof rows[0].state === "string" ? JSON.parse(rows[0].state) : rows[0].state) as GameState;
  const { boardPeople } = await import("@/lib/boards");
  const left = (await boardPeople(sql, id, rows[0].owner_id)).filter((p) => p.id !== person);
  const seated = "seats" in state && state.seats.includes(person);
  if (gameOver(state) || (!seated && left.length > 1)) return;
  await sql`update board_play set closed_at = now(), closed_by = ${person}, version = version + 1, updated_at = now() where board_id = ${id}`;
  await sql`delete from game_nudges where board_id = ${id}`;
  const { refundFriend } = await import("@/lib/sightings/wagers");
  await refundFriend(sql, id);
}

/**
 * Tells whoever's up next (a notification, through the phone's background check): it opens the
 * chat the game was sent to.
 */
async function nudge(sql: Sql, boardId: string, game: Awaited<ReturnType<typeof load>>, next: GameState, me: string) {
  const names = new Map(game.people.map((p) => [p.id, p.name]));
  const notes = nudgesFor(game.state, next, me, (id) => names.get(id) ?? "Someone", game.people.map((p) => p.id));
  if (!notes.length) return;
  // The chat it lives in: the newest message that sent this board.
  const sent = await sql<{ from_id: string; to_id: string | null; group_id: string | null }>`
    select from_id, to_id, null as group_id from messages where kind = 'board' and body like ${`%"id":"${boardId}"%`}
    union all
    select from_id, null, group_id from group_messages where kind = 'board' and body like ${`%"id":"${boardId}"%`}
    limit 1
  `;
  const where = sent[0];
  if (!where) return;
  const threadFor = (to: string) => (where.group_id ? `group:${where.group_id}` : `friend:${where.from_id === to ? where.to_id : where.from_id}`);
  for (const n of notes) {
    await sql`
      insert into game_nudges (id, user_id, board_id, thread, title, body)
      values (${`gm:${boardId}:${n.key}:${n.to}`.slice(0, 200)}, ${n.to}, ${boardId}, ${threadFor(n.to)}, ${names.get(me) ?? "A friend"}, ${n.body})
      on conflict (id) do nothing
    `;
  }
  // Old ones go (a day's worth is plenty: the phone shows each once).
  await sql`delete from game_nudges where created_at < now() - interval '1 day'`;
  const { pushConfigured, pokeUsers } = await import("@/lib/push.server");
  if (await pushConfigured()) {
    // One poke per chat as each player sees it, so an open game pulls the move straight away.
    const byThread = new Map<string, Set<string>>();
    for (const n of notes) byThread.set(threadFor(n.to), (byThread.get(threadFor(n.to)) ?? new Set()).add(n.to));
    await Promise.all([...byThread].map(([thread, to]) => pokeUsers([...to], "message", { thread })));
  }
}

/** Your turns and results in chat games, for /api/notify (newest first). */
export async function gameNotices(me: string): Promise<{ id: string; title: string; body: string; thread: string }[]> {
  try {
    const { getSql } = await import("@/lib/db");
    const sql = await getSql();
    const rows = await sql<{ id: string; title: string; body: string; thread: string }>`
      select id, title, body, thread from game_nudges where user_id = ${me} and created_at > now() - interval '12 hours'
      order by created_at desc limit 4
    `;
    return rows;
  } catch {
    return [];
  }
}

/** The same, for the app's own check while it's open (chat-store.ts); and letters that have arrived (capsules.ts). */
export const myGameNotices = createServerFn({ method: "GET" })
  .middleware([authMiddleware])
  .handler(async ({ context }) => {
    const { letterNotices } = await import("@/lib/capsules");
    const { requestNotices } = await import("@/lib/friend-requests");
    const [letters, games, requests] = await Promise.all([letterNotices(context.userId), gameNotices(context.userId), requestNotices(context.userId)]);
    return [...requests, ...letters, ...games];
  });

const idOf = (input: unknown) => {
  const id = String((input as { id?: unknown } | null)?.id ?? "");
  if (!BOARD_RE.test(id)) throw new Error("Unknown board");
  return id;
};

/** Fills in what a word game's move needs from the atlas (place names), over whatever the phone sent. */
async function withPlaces(move: GameMove): Promise<GameMove> {
  if (move.t !== "say" && move.t !== "random" && move.t !== "words") return move;
  const places = await import("@/lib/place-names.server");
  if (move.t === "say") return { t: "say", text: String(move.text ?? "").slice(0, 60), place: await places.findPlace(String(move.text ?? "")) };
  if (move.t === "random") return { t: "random", pick: await places.randomPlace() };
  const words = Array.isArray(move.words) ? move.words.slice(0, 200).map((w) => String(w ?? "").slice(0, 20)) : [];
  return { t: "words", words, places: await places.arePlaces(words) };
}

/** The game as you may see it. */
export const openGame = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator((input: unknown) => ({ id: idOf(input) }))
  .handler(async ({ context, data }): Promise<GamePlay> => {
    const { getSql } = await import("@/lib/db");
    const sql = await getSql();
    return out(data.id, context.userId, await load(sql, context.userId, data.id));
  });

/** Nothing's changed since the version you have: no need to send the game again. */
export type GameSame = { id: string; same: true; version: number; now: number };

/**
 * A game on screen checking for changes every few seconds: the game itself (and its drawings,
 * words, cards) only comes back when its version has moved on from the one you have; otherwise
 * just "same". Every so often the phone asks with no version, for the full game (who's in it can
 * change without a move).
 */
export const pollGame = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator((input: unknown) => {
    const have = (input as { have?: unknown } | null)?.have;
    return { id: idOf(input), have: typeof have === "number" && Number.isInteger(have) ? have : null };
  })
  .handler(async ({ context, data }): Promise<GamePlay | GameSame> => {
    const { getSql } = await import("@/lib/db");
    const sql = await getSql();
    if (data.have !== null) {
      const { loadAccess } = await import("@/lib/boards");
      await loadAccess(sql, context.userId, data.id);
      const rows = await sql<{ version: number }>`select version from board_play where board_id = ${data.id}`;
      const version = Number(rows[0]?.version ?? -1);
      if (version === data.have) return { id: data.id, same: true, version, now: Date.now() };
    }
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
    // The word games' place names are looked up here, never taken from the phone.
    const move = await withPlaces(data.move);
    // A Sightings trade's cards move once, however many tries the save takes.
    let swapped: number | null = null;
    let lastTrade: { from: string; give: string[]; get: string[] } | null = null;
    // Two people moving at once: try again on top of what the other one saved.
    for (let attempt = 0; attempt < 4; attempt++) {
      const game = await load(sql, context.userId, data.id);
      if (game.closed !== null) return { ...out(data.id, context.userId, game), error: `${game.closed} left, so this game was called off.` };
      // Sightings: if anyone at the table plays without the sacred figures, nobody uses them.
      if (game.state.k === "sightings" && (move.t === "sg-deck" || move.t === "sg-again")) {
        const why = await sacredBlock(sql, game.state, context.userId, move.t === "sg-deck" && Array.isArray(move.cards) ? move.cards.map(String) : null);
        if (why) return { ...out(data.id, context.userId, game), error: why };
      }
      // The offer was taken back while this save was retried: put the cards back.
      if (swapped !== null && game.state.k === "sightings" && game.state.trade?.at !== swapped && lastTrade) {
        const { swapCards } = await import("@/lib/sightings/market");
        await swapCards(sql, context.userId, lastTrade.give, lastTrade.from, lastTrade.get);
        return { ...out(data.id, context.userId, game), error: "The offer was taken back just now." };
      }
      // Sightings: a trade accepted moves the cards first (all or nothing), then the board says so.
      if (game.state.k === "sightings" && move.t === "sg-trade-ok" && game.state.trade && game.state.trade.from !== context.userId && swapped !== game.state.trade.at) {
        const t = game.state.trade;
        if (!game.people.some((p) => p.id === t.from)) return { ...out(data.id, context.userId, game), error: "They've left this chat." };
        const { swapCards } = await import("@/lib/sightings/market");
        const why = await swapCards(sql, t.from, t.give, context.userId, t.get);
        if (why) return { ...out(data.id, context.userId, game), error: why };
        swapped = t.at;
        lastTrade = t;
      }
      // Sightings: a deck from your collection has to be cards you own (open play: any cards).
      if (game.state.k === "sightings" && move.t === "sg-deck" && !game.state.open && Array.isArray(move.cards)) {
        const { deckShortfall } = await import("@/lib/sightings/collection");
        const short = await deckShortfall(sql, context.userId, move.cards.map(String));
        if (short.length) return { ...out(data.id, context.userId, game), error: `You don't have enough of: ${short.slice(0, 3).join(", ")}${short.length > 3 ? "…" : ""}. (Open play allows any cards.)` };
      }
      let next: GameState;
      try {
        let moveIn = move;
        // A Sightings deck: the server adds the player's Hunt catches (never the phone's word for it).
        if (game.state.k === "sightings" && (move as { t?: string }).t === "sg-deck") {
          const { ownedBy } = await import("@/lib/sightings/collection");
          const { caught } = await ownedBy(sql, context.userId);
          moveIn = { ...(move as object), caught: Object.keys(caught) } as typeof move;
        }
        next = applyMove(game.state, moveIn, context.userId, game.people.map((p) => p.id));
      } catch (err) {
        if (err instanceof GameError) return { ...out(data.id, context.userId, game), error: err.message };
        throw err;
      }
      // Sightings for stakes: taking the offer takes both stakes (all or nothing) once the move's known to be good, before it's saved.
      if (game.state.k === "sightings" && move.t === "sg-stake-ok" && game.state.stake && next.k === "sightings" && next.stake?.live) {
        const { escrowFriend } = await import("@/lib/sightings/wagers");
        const why = await escrowFriend(sql, data.id, game.state.stake.from, context.userId, game.state.stake.amount);
        if (why) return { ...out(data.id, context.userId, game), error: why };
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
              where board_id = ${data.id} and version = ${game.version} and closed_at is null returning version
            `;
      if (!saved.length) continue;
      await sql`update boards set updated_at = now() where id = ${data.id}`;
      await nudge(sql, data.id, game, next, context.userId).catch(() => undefined);
      // Sightings for stakes: the game that just ended pays out; called off, both stakes go back.
      if (next.k === "sightings" && game.state.k === "sightings" && game.state.stake?.live) {
        const ended = game.state.game?.phase !== "over" && next.game?.phase === "over";
        if (ended) {
          const { settleFriend } = await import("@/lib/sightings/wagers");
          await settleFriend(sql, data.id, next.game!.winner === null ? null : next.game!.players[next.game!.winner].id);
        } else if (!next.stake) {
          const { refundFriend } = await import("@/lib/sightings/wagers");
          await refundFriend(sql, data.id);
        }
      }
      // Sightings: a win against a friend counts toward a pack (not in open play, where any cards go).
      if (next.k === "sightings" && game.state.k === "sightings" && !next.open && game.state.game?.phase !== "over" && next.game?.phase === "over" && next.game.winner !== null) {
        const winner = next.game.players[next.game.winner].id;
        const { recordFriendWin } = await import("@/lib/sightings/market");
        await recordFriendWin(sql, winner, data.id, next.rounds, next.game.report?.week).catch(() => undefined);
      }
      // A new round of trivia: its questions, made now.
      if ((next.k === "roadtrivia" || (next.k === "quiz" && next.topic)) && !next.qs.length) return out(data.id, context.userId, await load(sql, context.userId, data.id));
      return out(data.id, context.userId, { ...game, state: next, version: Number(saved[0].version) });
    }
    throw new Error("Busy board. Try that again.");
  });

/**
 * Mad Libs: a finished story copied to a board of its own (yours), to send to other chats. The story
 * shows done; whoever opens it can start another one there. which: -1 the one just finished, else past[which].
 */
export const shareStory = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator((input: unknown) => {
    const which = Math.round(Number((input as { which?: unknown } | null)?.which ?? -1));
    return { id: idOf(input), which: Number.isFinite(which) ? which : -1 };
  })
  .handler(async ({ context, data }): Promise<{ id: string; title: string }> => {
    const { getSql } = await import("@/lib/db");
    const sql = await getSql();
    const game = await load(sql, context.userId, data.id);
    if (game.state.k !== "madlibs") throw new Error("That board isn't Mad Libs.");
    const st = game.state;
    const story = data.which < 0 ? (st.done && st.tale !== null ? { tale: st.tale, words: st.words, by: st.by } : null) : st.past[data.which] ?? null;
    if (!story) throw new Error("Finish the story first.");
    const { TALES } = await import("@/lib/madlibs");
    const title = (TALES[story.tale]?.t ?? "Mad Libs").slice(0, 60);
    const fresh = newGame("madlibs", context.userId) as Extract<GameState, { k: "madlibs" }>;
    const state: GameState = { ...fresh, teller: context.userId, tale: story.tale, mode: st.mode, words: story.words, by: story.by, done: true, shared: true, names: Object.fromEntries(game.people.filter((p) => story.by.includes(p.id)).map((p) => [p.id, p.name])) };
    const id = `bd-${Date.now().toString(36)}${Math.random().toString(36).slice(2, 8)}`;
    await sql`insert into boards (id, owner_id, kind, title, doc) values (${id}, ${context.userId}, 'madlibs', ${title}, ${JSON.stringify({ start: null, end: null, items: [] })}::jsonb)`;
    await sql`insert into board_play (board_id, state, version) values (${id}, ${JSON.stringify(state)}::jsonb, 1)`;
    return { id, title };
  });

/**
 * Sightings: why this deck (or another round) can't go ahead because of the sacred figures, or null.
 * Anyone at the table who plays without them means nobody's deck can hold them.
 */
async function sacredBlock(sql: Awaited<ReturnType<typeof import("@/lib/db").getSql>>, state: import("@/lib/sightings/game").SightingsBoard, me: string, deck: string[] | null): Promise<string | null> {
  const { isSacred } = await import("@/lib/sightings/cards");
  const { sacredOffFor } = await import("@/lib/sightings/prefs");
  const { nameOf } = await import("@/lib/bounty");
  const seats = [...new Set([...state.seats, me])].slice(0, 2);
  const off = await sacredOffFor(sql, seats);
  if (!off.length) return null;
  const who = async () => (off.includes(me) ? "You play" : `${await nameOf(sql, off[0]!)} plays`);
  if (deck?.some(isSacred)) return `${await who()} without the sacred figures, so this game can't use them. Pick a deck without them.`;
  const mySeat = state.seats.indexOf(me);
  const other = state.decks.findIndex((d, i) => i !== mySeat && !!d && d.some(isSacred));
  if (other >= 0) {
    const theirs = await nameOf(sql, state.seats[other]!);
    return off.includes(me) ? `${theirs}'s deck has sacred figures, and you play without them. Ask ${theirs} to pick another deck.` : `${await who()} without the sacred figures: ${theirs} needs a deck without them.`;
  }
  if (deck === null && state.decks.some((d) => !!d && d.some(isSacred))) return `${await who()} without the sacred figures now: pick decks without them.`;
  return null;
}
