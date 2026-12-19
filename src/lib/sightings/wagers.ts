/**
 * Wagers at Luann's card table (claude/new-players-and-wagers.md): a game of Sightings for Bounty
 * Bucks against the regulars. Bounty Bucks can't be bought or cashed out; if that ever changes, this
 * has to be redesigned or removed.
 *
 * The server deals: it builds the starting table and the seed the regular's moves are drawn from,
 * takes your stake, and when the game's over replays every move (yours must be legal, the regular's
 * must be the ones it would have made) before paying out. A game left unfinished for a day is lost.
 *
 * Limits, so it stays a side game: one wager game for each Hunt catch in the last day, three at
 * most; at most $100 lost in a day; never below $50 cash; your day's tally on screen.
 */
import { createServerFn } from "@tanstack/react-start";
import { authMiddleware } from "@/lib/auth/middleware";
import { aiMove, type AiLevel } from "@/lib/sightings/ai";
import { applySightings, newSightings, type Move, type Side, type Sightings } from "@/lib/sightings/rules";
import { RIVAL_DECKS } from "@/lib/sightings/rival-decks";
import { STARTERS, deckProblem } from "@/lib/sightings/cards";

export type Regular = { id: string; name: string; who: string; level: AiLevel; deck: string; mult: number; says: string };

/** Who plays for stakes. A tougher regular pays more. */
export const REGULARS: Regular[] = [
  { id: "nancy", name: "Nancy", who: "Nancy, between shifts", level: "rookie", deck: "night-shift", mult: 2, says: "Five bucks says my Mothman beats whatever you’ve got." },
  { id: "dale", name: "Dale", who: "Dale, the drone guy", level: "ranger", deck: "high-flyers", mult: 2.5, says: "Everything in the sky’s a drone. Except my deck. My deck’s real." },
  { id: "pete", name: "Plaster Pete", who: "Plaster Pete", level: "hermit", deck: "fearsome-critters", mult: 3, says: "I’ve cast more tracks than you’ve seen. Sit down if you’re sure." },
];
export const STAKES = [5, 20, 50] as const;
export const WAGERS_A_DAY = 3;
export const LOSS_CAP = 100;
export const CASH_FLOOR = 50;
/** The house keeps a tenth of what you win. */
export const HOUSE_CUT = 0.1;

/** What a win pays back, stake included. */
export const payoutOf = (stake: number, mult: number) => stake + Math.round(stake * (mult - 1) * (1 - HOUSE_CUT));

/** The regular's choices for the move at this point on the tape: the same on the phone and the server. */
export function wagerRand(seed: number, at: number): () => number {
  let t = (seed ^ Math.imul(at + 1, 0x9e3779b1)) >>> 0;
  return () => {
    t = (t + 0x6d2b79f5) >>> 0;
    let r = Math.imul(t ^ (t >>> 15), 1 | t);
    r = (r + Math.imul(r ^ (r >>> 7), 61 | r)) ^ r;
    return ((r ^ (r >>> 14)) >>> 0) / 4294967296;
  };
}

/** Replays a wager game from its start: the winner (null for a draw), or an error if it doesn't add up. */
export function replayWager(start: Sightings, moves: [Side, Move][], level: AiLevel, seed: number): Side | null {
  let g = start;
  moves.forEach(([side, move], i) => {
    if (g.phase === "over") throw new Error("Moves after the game ended.");
    if (side === 1) {
      const want = aiMove(g, 1, level, wagerRand(seed, i));
      if (JSON.stringify(want) !== JSON.stringify(move)) throw new Error("That's not the game that was dealt.");
    }
    g = applySightings(g, side, move);
  });
  if (g.phase !== "over") throw new Error("The game isn't over yet.");
  return g.winner;
}

export type WagerDay = { games: number; left: number; lost: number; won: number; net: number; lossRoom: number; catches: number; cash: number };
export type OpenWager = { id: string; regular: string; stake: number; payout: number; level: AiLevel; seed: number; start: Sightings; myDeckName: string; aiDeckName: string };
export type WagerResult = { result: "won" | "lost" | "draw"; payout: number; day: WagerDay };

type Sql = Awaited<ReturnType<typeof import("@/lib/db").getSql>>;

async function credit(sql: Sql, userId: string, amount: number, ref: string) {
  if (amount <= 0) return;
  await sql`with paid as (update hunt_wallet set cash = cash + ${amount} where user_id = ${userId} returning cash)
    insert into hunt_ledger (id, user_id, amount, reason, ref) select ${`hl-${crypto.randomUUID()}`}, ${userId}, ${amount}, 'wager', ${ref} from paid`;
}

async function dayOf(sql: Sql, userId: string): Promise<WagerDay> {
  // A regular's game unfinished for a day: lost. A friend's game left for a day: both stakes back.
  await sql`update sightings_wagers set settled_at = now(), result = 'abandoned', payout = 0
    where user_id = ${userId} and kind = 'regular' and settled_at is null and created_at < now() - interval '24 hours'`;
  const stale = await sql<{ board_id: string }>`select distinct board_id from sightings_wagers
    where user_id = ${userId} and kind = 'friend' and settled_at is null and created_at < now() - interval '24 hours'`;
  for (const s of stale) await refundFriend(sql, s.board_id, "abandoned");
  const rows = await sql<{ games: number; lost: number; won: number }>`
    select count(*)::int as games,
      coalesce(sum(case when result = 'lost' or (result = 'abandoned' and kind = 'regular') or settled_at is null then stake else 0 end), 0)::int as lost,
      coalesce(sum(case when result = 'won' then payout - stake else 0 end), 0)::int as won
    from sightings_wagers where user_id = ${userId} and created_at > now() - interval '24 hours' and not (kind = 'friend' and result in ('draw', 'abandoned', 'off'))`;
  const caught = await sql<{ n: number }>`select count(*)::int as n from cryptid_specimens where user_id = ${userId} and not test and caught_at > now() - interval '24 hours'`;
  const cash = await sql<{ cash: number }>`select cash from hunt_wallet where user_id = ${userId}`;
  const games = rows[0]?.games ?? 0;
  const lost = rows[0]?.lost ?? 0;
  const won = rows[0]?.won ?? 0;
  const catches = caught[0]?.n ?? 0;
  return { games, left: Math.max(0, Math.min(WAGERS_A_DAY, catches) - games), lost, won, net: won - lost, lossRoom: Math.max(0, LOSS_CAP - Math.max(0, lost - won)), catches, cash: Number(cash[0]?.cash ?? 0) };
}

/** Today's tally, and a game you haven't finished. */
export const wagerDay = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .handler(async ({ context }): Promise<{ day: WagerDay; open: OpenWager | null }> => {
    const { getSql } = await import("@/lib/db");
    const sql = await getSql();
    const day = await dayOf(sql, context.userId);
    return { day, open: await openOf(sql, context.userId) };
  });

async function openOf(sql: Sql, userId: string): Promise<OpenWager | null> {
  const rows = await sql<{ id: string; regular: string; stake: number; payout: number; level: AiLevel; seed: number; start: Sightings; my_deck: string; ai_deck: string }>`
    select id, regular, stake, payout, level, seed, start, my_deck, ai_deck from sightings_wagers where user_id = ${userId} and kind = 'regular' and settled_at is null order by created_at desc limit 1`;
  const r = rows[0];
  if (!r) return null;
  const start = typeof r.start === "string" ? (JSON.parse(r.start) as Sightings) : r.start;
  return { id: r.id, regular: r.regular, stake: Number(r.stake), payout: Number(r.payout), level: r.level, seed: Number(r.seed), start, myDeckName: r.my_deck, aiDeckName: r.ai_deck };
}

/** Sit down with a regular for stakes: takes the stake, deals the table. */
export const startWager = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator((input: unknown) => {
    const row = (input ?? {}) as Record<string, unknown>;
    const regular = REGULARS.find((r) => r.id === row.regular);
    const stake = Number(row.stake);
    if (!regular) throw new Error("Nobody by that name at the table.");
    if (!STAKES.includes(stake as (typeof STAKES)[number])) throw new Error("Stakes are $5, $20 or $50.");
    const deck = String(row.deck ?? "").slice(0, 40);
    if (!deck) throw new Error("Pick a deck.");
    return { regular, stake, deck };
  })
  .handler(async ({ context, data }): Promise<{ open: OpenWager; day: WagerDay }> => {
    const { getSql } = await import("@/lib/db");
    const sql = await getSql();
    const me = context.userId;
    const day = await dayOf(sql, me);
    if (await openOf(sql, me)) throw new Error("Finish the game you’ve got going first.");
    if (day.catches === 0) throw new Error("The regulars only play people who’ve been out. Catch something first.");
    if (day.games >= WAGERS_A_DAY) throw new Error(`That’s ${WAGERS_A_DAY} games for stakes today. Come back tomorrow.`);
    if (day.left <= 0) throw new Error("One game for stakes per catch today. Go catch another.");
    if (data.stake > day.lossRoom) throw new Error(day.lossRoom < STAKES[0] ? `You’ve lost $${LOSS_CAP} today. Luann’s cutting you off till tomorrow.` : `You can lose $${day.lossRoom} more today: pick a smaller stake.`);
    if (day.cash - data.stake < CASH_FLOOR) throw new Error(`The table won’t take you under $${CASH_FLOOR}. Keep it for gear.`);
    // Your deck: a starter, or one you've saved (and still own the cards for).
    let cards: string[] | null = null;
    let deckName = "";
    const starter = STARTERS.find((s) => s.id === data.deck);
    if (starter) [cards, deckName] = [starter.cards, starter.name];
    else {
      const saved = await sql<{ name: string; cards: string[] | string }>`select name, cards from sightings_decks where user_id = ${me} and id = ${data.deck}`;
      if (!saved[0]) throw new Error("That deck isn't yours.");
      cards = typeof saved[0].cards === "string" ? (JSON.parse(saved[0].cards) as string[]) : saved[0].cards;
      deckName = saved[0].name;
      const { deckShortfall } = await import("@/lib/sightings/collection");
      const short = await deckShortfall(sql as never, me, cards);
      if (short.length) throw new Error(`You don't have enough of: ${short.slice(0, 3).join(", ")}.`);
    }
    const problem = deckProblem(cards);
    if (problem) throw new Error(problem);
    const theirs = RIVAL_DECKS.find((d) => d.id === data.regular.deck)!;
    const { reportFor } = await import("@/lib/sightings/report");
    const r = reportFor();
    const seed = (Math.random() * 2 ** 31) >>> 0;
    const start = newSightings(["you", "computer"], [cards, theirs.cards], (Math.random() * 2 ** 31) >>> 0, undefined, { report: { week: r.week, sky: r.sky } });
    const payout = payoutOf(data.stake, data.regular.mult);
    const id = `wg-${crypto.randomUUID()}`;
    // The stake, out of your wallet (only if it's there).
    const paid = await sql<{ cash: number }>`
      with paid as (update hunt_wallet set cash = cash - ${data.stake} where user_id = ${me} and cash - ${data.stake} >= ${CASH_FLOOR} returning cash),
      led as (insert into hunt_ledger (id, user_id, amount, reason, ref) select ${`hl-${crypto.randomUUID()}`}, ${me}, ${-data.stake}, 'wager', ${id} from paid)
      select cash from paid`;
    if (!paid[0]) throw new Error(`The table won’t take you under $${CASH_FLOOR}.`);
    await sql`insert into sightings_wagers (id, user_id, regular, stake, payout, level, seed, start, my_deck, ai_deck)
      values (${id}, ${me}, ${data.regular.id}, ${data.stake}, ${payout}, ${data.regular.level}, ${seed}, ${JSON.stringify(start)}::jsonb, ${deckName}, ${theirs.name})`;
    return { open: { id, regular: data.regular.id, stake: data.stake, payout, level: data.regular.level, seed, start, myDeckName: deckName, aiDeckName: theirs.name }, day: await dayOf(sql, me) };
  });

/** The game's over: the server replays it and pays out. */
export const settleWager = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator((input: unknown) => {
    const row = (input ?? {}) as Record<string, unknown>;
    const id = String(row.id ?? "");
    const moves = Array.isArray(row.moves) ? (row.moves as [Side, Move][]) : [];
    if (!id || moves.length > 800) throw new Error("That game can't be settled.");
    return { id, moves };
  })
  .handler(async ({ context, data }): Promise<WagerResult> => {
    const { getSql } = await import("@/lib/db");
    const sql = await getSql();
    const me = context.userId;
    const open = await openOf(sql, me);
    if (!open || open.id !== data.id) throw new Error("That game's already settled.");
    let winner: Side | null;
    try {
      winner = replayWager(open.start, data.moves, open.level, open.seed);
    } catch (err) {
      throw new Error(err instanceof Error ? err.message : "That game doesn't add up.");
    }
    const result = winner === 0 ? "won" : winner === 1 ? "lost" : "draw";
    const back = result === "won" ? open.payout : result === "draw" ? open.stake : 0;
    const done = await sql<{ id: string }>`update sightings_wagers set settled_at = now(), result = ${result}, payout = ${back} where id = ${open.id} and settled_at is null returning id`;
    if (done[0] && back > 0)
      await sql`with paid as (update hunt_wallet set cash = cash + ${back} where user_id = ${me} returning cash)
        insert into hunt_ledger (id, user_id, amount, reason, ref) select ${`hl-${crypto.randomUUID()}`}, ${me}, ${back}, 'wager', ${open.id} from paid`;
    return { result, payout: back, day: await dayOf(sql, me) };
  });

/** Walk away from the table: the stake's gone. */
export const foldWager = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .handler(async ({ context }): Promise<WagerDay> => {
    const { getSql } = await import("@/lib/db");
    const sql = await getSql();
    await sql`update sightings_wagers set settled_at = now(), result = 'lost', payout = 0 where user_id = ${context.userId} and settled_at is null`;
    return dayOf(sql, context.userId);
  });

// --- Against a friend, in a chat game (game.ts stake moves; board-play.ts calls these).

/** Why this player can't put this much on a game today, or null. */
async function friendWhy(sql: Sql, userId: string, amount: number, name: string): Promise<string | null> {
  const day = await dayOf(sql, userId);
  const who = name ? `${name} can’t` : "You can’t";
  if (day.catches === 0) return `${who} play for stakes without a catch today.`;
  if (day.games >= WAGERS_A_DAY || day.left <= 0) return `${who} play another game for stakes today (one per catch, ${WAGERS_A_DAY} at most).`;
  if (amount > day.lossRoom) return `${who} lose $${amount} more today.`;
  if (day.cash - amount < CASH_FLOOR) return `${who} go under $${CASH_FLOOR} cash.`;
  return null;
}

/** Takes both players' stakes for a chat game (all or nothing): null, or why not. */
export async function escrowFriend(sql: Sql, boardId: string, offeredBy: string, takenBy: string, amount: number): Promise<string | null> {
  const open = await sql<{ id: string }>`select id from sightings_wagers where board_id = ${boardId} and settled_at is null limit 1`;
  if (open[0]) return null; // already held (a retried save)
  const mine = await friendWhy(sql, takenBy, amount, "");
  if (mine) return mine;
  const theirs = await friendWhy(sql, offeredBy, amount, "They");
  if (theirs) return theirs.replace("They can’t", "Your rival can’t");
  const taken: string[] = [];
  for (const [me, them] of [[offeredBy, takenBy], [takenBy, offeredBy]] as const) {
    const id = `wg-${crypto.randomUUID()}`;
    const paid = await sql<{ cash: number }>`
      with paid as (update hunt_wallet set cash = cash - ${amount} where user_id = ${me} and cash - ${amount} >= ${CASH_FLOOR} returning cash),
      led as (insert into hunt_ledger (id, user_id, amount, reason, ref) select ${`hl-${crypto.randomUUID()}`}, ${me}, ${-amount}, 'wager', ${id} from paid)
      select cash from paid`;
    if (!paid[0]) {
      for (const t of taken) {
        await sql`update sightings_wagers set settled_at = now(), result = 'off', payout = ${amount} where id = ${t}`;
        const who = await sql<{ user_id: string }>`select user_id from sightings_wagers where id = ${t}`;
        await credit(sql, who[0]!.user_id, amount, t);
      }
      return "Not enough Bounty Bucks on one side.";
    }
    await sql`insert into sightings_wagers (id, user_id, regular, stake, payout, level, seed, start, kind, board_id, opponent)
      values (${id}, ${me}, 'friend', ${amount}, ${amount + Math.round(amount * (1 - HOUSE_CUT))}, 'friend', 0, '{}'::jsonb, 'friend', ${boardId}, ${them})`;
    taken.push(id);
  }
  return null;
}

/** A chat game for stakes ended: the winner gets theirs back and the other's, less the house's tenth; a draw gives both back. */
export async function settleFriend(sql: Sql, boardId: string, winner: string | null) {
  const rows = await sql<{ id: string; user_id: string; stake: number; payout: number }>`
    update sightings_wagers set settled_at = now(),
      result = case when ${winner}::text is null then 'draw' when user_id = ${winner} then 'won' else 'lost' end,
      payout = case when ${winner}::text is null then stake when user_id = ${winner} then payout else 0 end
    where board_id = ${boardId} and settled_at is null returning id, user_id, stake, payout`;
  for (const r of rows) await credit(sql, r.user_id, Number(r.payout), r.id);
}

/** Called off before it started, or left for a day: both stakes back. */
export async function refundFriend(sql: Sql, boardId: string, why: "off" | "abandoned" = "off") {
  const rows = await sql<{ id: string; user_id: string; stake: number }>`
    update sightings_wagers set settled_at = now(), result = ${why}, payout = stake
    where board_id = ${boardId} and settled_at is null returning id, user_id, stake`;
  for (const r of rows) await credit(sql, r.user_id, Number(r.stake), r.id);
}
