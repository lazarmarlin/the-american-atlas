/**
 * City squares, the game: a city cut into squares (src/lib/city-grid.ts),
 * filled in by visiting them with tracking on. A board of kind "squares"
 * holds the sharing (src/lib/boards.ts); the game itself is square_games (the
 * city, size, mode and grid) and square_visits (who visited which square,
 * when). Only trips after the game starts count.
 *
 * Together: one card, everyone's squares fill it. Race: a square is whoever
 * got there first; most squares wins. Skips (squares nobody can get into)
 * only in Together, about one per 50 squares for the whole card.
 *
 * With modifier cards on (src/lib/square-cards.ts), now and then a new square
 * deals you a card, and until you've done what it says, squares you pass
 * through don't count (for you).
 *
 * Any player can pause the game (one of you has to leave) and any player can
 * carry on. While it's paused tracking adds nobody's squares: the server
 * turns away squares from any paused stretch, even ones a phone sends later.
 */
import { createServerFn } from "@tanstack/react-start";
import { authMiddleware } from "@/lib/auth/middleware";
import { CARD_SURE_AFTER, cardEvery, cardRateOf, CARD_REACH_FEET, CARD_REACH_MILES, CARD_SWAPS, DECK_MAX, SQUARE_CARDS, cardById, drawCard, type DealContext, type Deck, type GridRule, type SquareCard } from "@/lib/square-cards";
import {
  MAX_SQUARES,
  SQUARE_SIZES,
  type TravelMode,
  SIDES,
  tileX,
  tileY,
  chainOk,
  cornerSquares,
  edgeSquares,
  openNeighbors,
  sideSquares,
  targetSquare,
  farSquare,
  holeSquares,
  inGrid,
  latOf,
  lonOf,
  maskFromText,
  middleSquare,
  packSquares,
  skipsFor,
  squareAt,
  squareCenter,
  straightRun,
  todaysSquares,
  touching,
  unpackSquares,
  type Grid,
} from "@/lib/city-grid";
import { isDark } from "@/lib/sun";
import type { Side } from "@/lib/city-grid";
import { CAPTURE_MS, CHAIN_SKIPS, RETAKE_MS, SAFE_MS, around, claim, connected, goalSquare, nearestStart, safeSquares, sideFor, startSquares, stepsToGoal, type ChainLayout } from "@/lib/square-chain";

/** together: one card for everyone; race: most squares; chain: a chain from your edge to the goal (square-chain.ts). */
export type SquaresMode = "together" | "race" | "chain";
const modeOf = (v: unknown): SquaresMode => (v === "race" ? "race" : v === "chain" ? "chain" : "together");
/** What's cut into squares: a city or town, a state park, or a national park. */
export type SquaresPlace = "city" | "county" | "state" | "national";

export type SquaresGame = {
  /** The place's name (a city, or a park). */
  city: string;
  place: SquaresPlace;
  /** On foot, bike or car: squares only count at that speed or slower. */
  travel: TravelMode;
  /** Modifier cards on. */
  cards: boolean;
  /** How often cards come up (CARD_RATES; 1 is the usual). */
  cardRate: number;
  /** Hard mode: stay a moment in a square, new squares have to touch yours, small pockets, harder cards later on. */
  hard: boolean;
  /** Legs: always an X to head for (square-legs.ts). Not in a chain race. */
  legs?: boolean;
  state: string;
  geoid: string;
  zoom: number;
  mode: SquaresMode;
  /** Chain race: everyone from one edge to a goal on the far side, or from opposite edges to the middle. */
  layout?: ChainLayout;
  /** Chain race: who got their chain to the goal first. */
  winner?: { id: string; at: number } | null;
  /** Chain race: the first edge (nearest the first player to open the game); null until then. */
  startSide?: Side | null;
  x0: number;
  y0: number;
  w: number;
  h: number;
  /** The city's squares in the box, as a base64 bit mask. */
  mask: string;
  total: number;
  startedAt: number;
};

export type SquaresState = {
  game: SquaresGame | null;
  me: string;
  owner: boolean;
  players: { id: string; name: string }[];
  /** Each player's squares: the ones they got to first (packed, see packSquares). */
  firsts: Record<string, string>;
  /** How many squares each player has visited in all (in Together, also ones a friend got to first). */
  visits: Record<string, number>;
  /** Skipped squares (Together), packed, and how many skips the card has. */
  skips: string;
  skipsAllowed: number;
  /** Paused now: who paused it and since when (ms). */
  paused: { by: string; since: number } | null;
  /** Cards players are holding now (not done yet), by player. Yours carries where you can go to do it. */
  holding: Record<string, { card: string; since: number; targets?: [string, string, number, number][]; grid?: HeldGrid }>;
  /** Cards you've played (done), newest first. */
  played: { card: string; at: number }[];
  swapsLeft: number;
  /** Today's squares (count double), and how many of them each player got today. */
  today: number[];
  bonus: Record<string, number>;
  /** Chain race only. */
  chain?: ChainView;
  /** Legs on: your X (n: which leg), and how many legs each player's done. */
  legs?: { mine: { n: number; target: number; since: number } | null; done: Record<string, number>; others: Record<string, number> };
  /** When your last new square came in (the after-a-card hint goes once you're filling again). */
  lastSquareAt?: number;
};

/** A Chain race as it stands (square-chain.ts); squares packed. */
export type ChainView = {
  layout: ChainLayout;
  goal: number;
  sides: Record<string, Side>;
  /** Each player's squares that join up with their start edge, and the ones cut off from it. */
  connected: Record<string, string>;
  cut: Record<string, string>;
  /** Squares that can't be captured now (start edges, the goal, ones just captured). */
  safe: string;
  /** How many squares each chain is from the goal (null: not started). */
  steps: Record<string, number | null>;
  /** Your capture under way, and anyone else's (so you know someone's parked in yours). */
  capture: { square: number; since: number; needs: number } | null;
  capturing: Record<string, { square: number; since: number }>;
  winner: { id: string; at: number } | null;
};

/** A grid card being held: what it asks for, and its squares (the corner, the far side, the holes…). */
export type HeldGrid = { rule: GridRule; squares: number[] };

/* ------------------------------------------------------------------ cards */

/** A deck from the phone: "go to" cards only, each a list of [id, name, lat, lon], capped. */
function parseDeck(value: unknown): Deck | null {
  if (!value || typeof value !== "object") return null;
  const out: Deck = {};
  for (const card of SQUARE_CARDS) {
    if (!card.cats) continue;
    const list = (value as Record<string, unknown>)[card.id];
    if (!Array.isArray(list)) continue;
    out[card.id] = list
      .slice(0, DECK_MAX)
      .filter((p): p is [string, string, number, number] => Array.isArray(p) && typeof p[0] === "string" && typeof p[1] === "string" && Number.isFinite(p[2]) && Number.isFinite(p[3]))
      .map(([id, name, lat, lon]) => [id.slice(0, 140), name.slice(0, 160), Math.round(lat * 1e5) / 1e5, Math.round(lon * 1e5) / 1e5]);
  }
  return out;
}

async function deckOf(sql: Sql, board: string): Promise<Deck | null> {
  try {
    const rows = await sql<{ deck: unknown; spots: unknown }>`select deck, spots from square_games where board_id = ${board}`;
    const raw = rows[0]?.deck;
    const deck = parseDeck(typeof raw === "string" ? JSON.parse(raw) : raw);
    // The everyday places (OpenStreetMap) do the everyday-place cards.
    const spots = readSpots(rows[0]?.spots);
    if (!spots.length) return deck;
    const out: Deck = { ...(deck ?? {}) };
    for (const card of SQUARE_CARDS) if (card.osm) out[card.id] = spots.filter((spot) => spot[1] === card.osm && spot[1] !== SPOTS_MARK).map(([id, , name, lat, lon]) => [id, name, lat, lon]);
    return out;
  } catch {
    return null;
  }
}

/** [osm id, kind, name, lat, lon] */
/** [osm id, kind, name, lat, lon, look?] (see spots.server.ts) */
export type GameSpot = [string, string, string, number, number] | [string, string, string, number, number, string];

/** Saved with a game's places: which lookup they're from (an older one is looked up again for the newer kinds). */
const SPOTS_MARK = "_version";
const SPOTS_VERSION = "2";

function readSpots(raw: unknown): GameSpot[] {
  const list = typeof raw === "string" ? (JSON.parse(raw) as unknown) : raw;
  if (!Array.isArray(list)) return [];
  return list.filter(
    (p): p is GameSpot => Array.isArray(p) && (p.length === 5 || (p.length === 6 && typeof p[5] === "string")) && typeof p[0] === "string" && Number.isFinite(p[3]) && Number.isFinite(p[4]),
  );
}

/** Everyone's visits in a game: square, who, when (ms). */
async function visitsOf(sql: Sql, board: string) {
  const rows = await sql<{ square: number; user_id: string; at: number }>`
    select square, user_id, (extract(epoch from at) * 1000)::float8 as at from square_visits where board_id = ${board} and how = 'visit' order by at
  `;
  return rows.map((row) => ({ square: Number(row.square), user: row.user_id, at: Number(row.at) }));
}

/** A card's places you can still use in this game (each place does one card per game). */
async function targetsFor(sql: Sql, board: string, me: string, card: string, deck: Deck | null) {
  const list = deck?.[card] ?? [];
  if (!list.length) return [];
  const used = await sql<{ place: string }>`select place from square_cards where board_id = ${board} and user_id = ${me} and place is not null`;
  const gone = new Set(used.map((row) => row.place));
  return list.filter(([id]) => !gone.has(id));
}

/** What a card is measured by, now: visits to places of its kinds, photos, or counties. */
async function cardCount(sql: Sql, me: string, card: SquareCard): Promise<number> {
  if (card.photo) {
    const rows = await sql<{ n: number }>`select count(*)::int as n from photos where user_id = ${me}`;
    return Number(rows[0]?.n ?? 0);
  }
  const cats = card.county ? ["county"] : card.cats ?? [];
  if (!cats.length) return 0;
  // A place counts once per visit (one without visit rows is its first).
  const rows = await sql<{ n: number }>`
    select coalesce(sum(greatest(1, case when left(ltrim(coalesce(visits, '')), 1) = '[' then jsonb_array_length(visits::jsonb) else 0 end)), 0)::int as n
    from marks where user_id = ${me} and category = any(${cats}::text[])
  `;
  return Number(rows[0]?.n ?? 0);
}

type CardRow = { card: string; dealt: number; done: number | null; base: number };

async function cardsOf(sql: Sql, board: string, me: string): Promise<CardRow[]> {
  try {
    const rows = await sql<{ card: string; dealt: number; done: number | null; base: number }>`
      select card, (extract(epoch from dealt_at) * 1000)::float8 as dealt, (extract(epoch from done_at) * 1000)::float8 as done, base
      from square_cards where board_id = ${board} and user_id = ${me} order by dealt_at
    `;
    return rows.map((row) => ({ card: row.card, dealt: Math.round(Number(row.dealt)), done: row.done == null ? null : Math.round(Number(row.done)), base: Number(row.base) }));
  } catch {
    return [];
  }
}

/** The card you're holding, if it's not done yet (checked now: done ones are marked done). */
async function holdingCard(sql: Sql, board: string, me: string): Promise<CardRow | null> {
  const open = (await cardsOf(sql, board, me)).find((row) => row.done == null);
  if (!open) return null;
  const card = cardById(open.card);
  // "Go to" cards in a game with a deck are done by getting there (playCard); older games count visits.
  const byPlace = Boolean(card?.osm) || (Boolean(card?.cats) && (await deckOf(sql, board)) != null);
  const done =
    !card ||
    card.wild ||
    (card.wait != null && Date.now() >= open.dealt + card.wait * 60_000) ||
    (!byPlace && !card.grid && (card.cats || card.photo || card.county) && (await cardCount(sql, me, card)) > open.base);
  if (!done) return open;
  await sql`update square_cards set done_at = now() where board_id = ${board} and user_id = ${me} and done_at is null`;
  return null;
}

/** Your stretches of holding a card, [from, to] (to null: holding one now). */
async function blocksOf(sql: Sql, board: string, me: string): Promise<Pauses> {
  return (await cardsOf(sql, board, me)).map((row) => [row.dealt, row.done]);
}

/** gift: a lucky break's squares, now yours (packed). */
type Dealt = { card: string; at: number; wild: boolean; targets: [string, string, number, number][]; grid?: HeldGrid; gift?: string };

/** Where a grid card points, for this player now (empty for the ones checked as you go: a run, after dark). */
function gridSquares(rule: GridRule, grid: Grid, game: SquaresGame, me: string, visits: { square: number; user: string }[], from: number | null): number[] {
  const visited = new Set(visits.map((v) => v.square));
  const mine = new Set(visits.filter((v) => v.user === me).map((v) => v.square));
  const ours = game.mode === "together" ? visited : mine;
  if (rule === "corner") {
    const corners = cornerSquares(grid);
    const open = corners.filter((n) => !ours.has(n));
    const pick = (open.length ? open : corners)[Math.floor(Math.random() * (open.length || corners.length))];
    return [pick];
  }
  if (rule === "middle") return [middleSquare(grid)];
  if (rule === "edge") return edgeSquares(grid);
  if (rule === "far") {
    const far = farSquare(grid, from ?? middleSquare(grid), visited);
    return far == null ? [] : [far];
  }
  if (rule === "start") {
    const first = visits.find((v) => v.user === me);
    return first ? [first.square] : [];
  }
  if (rule === "hole") return holeSquares(grid, ours, visited);
  if (rule === "side") return sideSquares(grid, SIDES[Math.floor(Math.random() * SIDES.length)]!);
  if (rule === "target") {
    // About half a mile to a mile away, whatever the square size (a square is ~150 m at zoom 18, twice that per level out).
    const side = 150 * 2 ** (18 - grid.zoom);
    const t = targetSquare(grid, from ?? middleSquare(grid), visited, 800 / side, 1600 / side);
    return t == null ? [] : [t];
  }
  // Back to where you got the card.
  if (rule === "loop") return from != null && inGrid(grid, from) ? [from] : [];
  if (rule === "ink") {
    const firsts = new Map<number, string>();
    for (const v of visits) if (!firsts.has(v.square)) firsts.set(v.square, v.user);
    return [...firsts].filter(([, who]) => who !== me).map(([n]) => n);
  }
  return [];
}

async function deal(sql: Sql, board: string, me: string, not: string | null, swap = false, from: number | null = null, force: string | null = null): Promise<Dealt> {
  const deck = await deckOf(sql, board);
  const game = await gameOf(sql, board);
  const grid = game ? gridOf(game) : null;
  const visits = game ? await visitsOf(sql, board) : [];
  const ctx: DealContext = {};
  if (game && grid) {
    const visited = new Set(visits.map((v) => v.square));
    const mine = new Set(visits.filter((v) => v.user === me).map((v) => v.square));
    const [clat, clon] = squareCenter(grid, middleSquare(grid));
    ctx.hard = game.hard;
    ctx.progress = game.total ? visited.size / game.total : 0;
    ctx.race = game.mode === "race";
    ctx.inkSquares = visits.some((v) => v.user !== me) ? 1 : 0;
    ctx.holes = holeSquares(grid, game.mode === "together" ? visited : mine, visited).length;
    ctx.hasStart = mine.size > 1;
    ctx.nearDark = isDark(clat, clon, Date.now(), 2 * 3600_000);
    ctx.swap = swap;
    ctx.openNear = openNeighbors(grid, game.mode === "together" ? visited : mine, visited, from).length;
    // Grid cards only in a game the new app has opened (it looks up the places, so spots_at is set);
    // an older app would be dealt a card it can't do.
    const opened = await sql<{ ok: boolean }>`select spots_at is not null as ok from square_games where board_id = ${board}`;
    ctx.noGrid = !opened[0]?.ok;
  }
  let card = (force ? cardById(force) : null) ?? drawCard(not, deck, ctx);
  // A round trip needs the square you're in.
  if (card.grid === "loop" && (from == null || !grid || !inGrid(grid, from))) card = drawCard(card.id, deck, { ...ctx, noGrid: true });
  const base = await cardCount(sql, me, card);
  const squares = card.grid && game && grid ? gridSquares(card.grid, grid, game, me, visits, from) : null;
  const rows = await sql<{ at: number }>`
    insert into square_cards (board_id, user_id, card, base, done_at, squares)
    values (${board}, ${me}, ${card.id}, ${base}, ${card.wild ? new Date() : null}, ${squares ? JSON.stringify(squares) : null}::jsonb)
    returning (extract(epoch from dealt_at) * 1000)::float8 as at
  `;
  // A lucky break: empty squares next to yours, yours now.
  let gift: number[] = [];
  if (card.gift && game && grid) {
    const visited = new Set(visits.map((v) => v.square));
    const ours = new Set(visits.filter((v) => game.mode === "together" || v.user === me).map((v) => v.square));
    gift = openNeighbors(grid, ours, visited, from)
      .sort(() => Math.random() - 0.5)
      .slice(0, card.gift);
    // A chain race: only the ones that join your chain (and nobody else's).
    if (game.mode === "chain") gift = await claimChain(sql, board, me, game, gift, Date.now());
    else if (gift.length)
      await sql`
        insert into square_visits (board_id, user_id, square, at, how)
        select ${board}, ${me}, s, now(), 'visit' from unnest(${gift}::int[]) as s
        on conflict (board_id, user_id, square) do update set how = 'visit', at = least(square_visits.at, excluded.at) where square_visits.how = 'skip'
      `;
  }
  return {
    card: card.id,
    at: Math.round(Number(rows[0]?.at ?? Date.now())),
    wild: Boolean(card.wild),
    ...(gift.length ? { gift: packSquares(gift) } : {}),
    targets: card.cats || card.osm ? await targetsFor(sql, board, me, card.id, deck) : [],
    ...(card.grid ? { grid: { rule: card.grid, squares: squares ?? [] } } : {}),
  };
}

/** The grid card you're holding, with its squares. */
async function heldGrid(sql: Sql, board: string, me: string, card: string): Promise<HeldGrid | undefined> {
  const info = cardById(card);
  if (!info?.grid) return undefined;
  const rows = await sql<{ squares: unknown }>`select squares from square_cards where board_id = ${board} and user_id = ${me} and done_at is null order by dealt_at desc limit 1`;
  const raw = rows[0]?.squares;
  const list = typeof raw === "string" ? (JSON.parse(raw) as unknown) : raw;
  return { rule: info.grid, squares: Array.isArray(list) ? list.filter((n): n is number => Number.isInteger(n)) : [] };
}

/** Paused stretches, [from, to] in ms (to null: paused now). */
export type Pauses = [number, number | null][];

async function pausesOf(sql: Sql, id: string): Promise<{ list: Pauses; open: { by: string; since: number } | null }> {
  try {
    const rows = await sql<{ s: number; e: number | null; by_user: string }>`
      select (extract(epoch from started_at) * 1000)::float8 as s, (extract(epoch from ended_at) * 1000)::float8 as e, by_user
      from square_pauses where board_id = ${id} order by started_at
    `;
    const list: Pauses = rows.map((row) => [Math.round(Number(row.s)), row.e == null ? null : Math.round(Number(row.e))]);
    const last = rows.at(-1);
    return { list, open: last && last.e == null ? { by: last.by_user, since: Math.round(Number(last.s)) } : null };
  } catch {
    // Before the migration.
    return { list: [], open: null };
  }
}

/** Whether a stretch of travel [from, to] touches a paused stretch. */
export function overlapsPause(pauses: Pauses, from: number, to: number) {
  return pauses.some(([s, e]) => s <= to && (e == null || e >= from));
}

type Sql = Awaited<ReturnType<typeof import("@/lib/db").getSql>>;
const ZOOMS = new Set<number>(SQUARE_SIZES.map((size) => size.zoom));

async function open(sql: Sql, me: string, id: string) {
  const { loadAccess } = await import("@/lib/boards");
  const access = await loadAccess(sql, me, id);
  if (access.board.kind !== "squares") throw new Error("That isn't a city squares board.");
  return access;
}

async function gameOf(sql: Sql, id: string): Promise<SquaresGame | null> {
  const rows = await sql<{ city: string; place_kind: string; travel: string; cards: boolean; card_rate: number | null; hard: boolean; legs: boolean | null; state: string; geoid: string; zoom: number; mode: string; layout: string | null; start_side: string | null; winner: string | null; won: number | null; x0: number; y0: number; w: number; h: number; mask: string; total: number; started: number }>`
    select city, place_kind, travel, cards, card_rate, hard, legs, state, geoid, zoom, mode, layout, start_side, winner, (extract(epoch from won_at) * 1000)::float8 as won,
      x0, y0, w, h, mask, total, (extract(epoch from started_at) * 1000)::float8 as started
    from square_games where board_id = ${id}
  `;
  const row = rows[0];
  if (!row) return null;
  return {
    city: row.city,
    place: row.place_kind === "state" || row.place_kind === "national" || row.place_kind === "county" ? row.place_kind : "city",
    travel: row.travel === "foot" || row.travel === "bike" ? row.travel : "car",
    cards: Boolean(row.cards),
    cardRate: cardRateOf(row.card_rate),
    hard: Boolean(row.hard),
    legs: Boolean(row.legs) && modeOf(row.mode) !== "chain",
    state: row.state,
    geoid: row.geoid,
    zoom: Number(row.zoom),
    mode: modeOf(row.mode),
    ...(modeOf(row.mode) === "chain"
      ? { layout: row.layout === "middle" ? ("middle" as const) : ("far" as const), winner: row.winner ? { id: row.winner, at: Math.round(Number(row.won ?? Date.now())) } : null, startSide: SIDES.includes(row.start_side as Side) ? (row.start_side as Side) : null }
      : {}),
    x0: Number(row.x0),
    y0: Number(row.y0),
    w: Number(row.w),
    h: Number(row.h),
    mask: row.mask,
    total: Number(row.total),
    startedAt: Math.round(Number(row.started)),
  };
}

function gridOf(game: SquaresGame): Grid {
  return { zoom: game.zoom, x0: game.x0, y0: game.y0, w: game.w, h: game.h, mask: maskFromText(game.mask), count: game.total };
}

const idOf = (input: unknown) => {
  const id = String((input as { id?: unknown } | null)?.id ?? "");
  if (!/^bd-[a-z0-9]{8,24}$/.test(id)) throw new Error("Unknown board");
  return id;
};

async function cardState(sql: Sql, board: string, me: string, game: SquaresGame | null, players: string[]) {
  const holding: SquaresState["holding"] = {};
  let played: SquaresState["played"] = [];
  let swapsLeft = CARD_SWAPS;
  if (!game?.cards) return { holding, played, swapsLeft: 0 };
  await holdingCard(sql, board, me);
  for (const id of players) {
    const rows = await cardsOf(sql, board, id);
    const open = rows.find((row) => row.done == null);
    if (open) {
      const info = cardById(open.card);
      holding[id] = {
        card: open.card,
        since: open.dealt,
        ...(id === me && (info?.cats || info?.osm) ? { targets: await targetsFor(sql, board, me, open.card, await deckOf(sql, board)) } : {}),
        ...(id === me && info?.grid ? { grid: await heldGrid(sql, board, me, open.card) } : {}),
      };
    }
    if (id === me) played = rows.filter((row) => row.done != null).reverse().map((row) => ({ card: row.card, at: row.done ?? row.dealt }));
  }
  try {
    const used = await sql<{ n: number }>`select count(*)::int as n from square_cards where board_id = ${board} and user_id = ${me} and swapped`;
    swapsLeft = Math.max(0, CARD_SWAPS - Number(used[0]?.n ?? 0));
  } catch {
    // Before the migration.
  }
  return { holding, played, swapsLeft };
}

/** The time zone a game's days run on (one for everyone in it): the state's main one. */
function zoneOf(state: string) {
  if (["CA", "WA", "OR", "NV"].includes(state)) return "America/Los_Angeles";
  if (["AZ"].includes(state)) return "America/Phoenix";
  if (["CO", "ID", "MT", "NM", "UT", "WY"].includes(state)) return "America/Denver";
  if (["AL", "AR", "IL", "IA", "KS", "LA", "MN", "MS", "MO", "NE", "ND", "OK", "SD", "TN", "TX", "WI"].includes(state)) return "America/Chicago";
  if (state === "AK") return "America/Anchorage";
  if (state === "HI") return "Pacific/Honolulu";
  return "America/New_York";
}

/** Today in a game's time zone: its date ("2026-11-28") and when it started (ms). */
function gameDay(state: string, now = Date.now()) {
  const zone = zoneOf(state);
  const parts = new Intl.DateTimeFormat("en-CA", { timeZone: zone, year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", second: "2-digit", hourCycle: "h23" }).formatToParts(now);
  const get = (type: string) => Number(parts.find((p) => p.type === type)?.value ?? 0);
  const asUtc = Date.UTC(get("year"), get("month") - 1, get("day"), get("hour"), get("minute"), get("second"));
  const offset = asUtc - Math.floor(now / 1000) * 1000;
  const start = Date.UTC(get("year"), get("month") - 1, get("day")) - offset;
  return { date: `${get("year")}-${String(get("month")).padStart(2, "0")}-${String(get("day")).padStart(2, "0")}`, start };
}

/** Today's squares in a game, and who got which of them today. */
function todayFor(board: string, game: SquaresGame, visits: { square: number; user: string; at: number }[]) {
  const { date, start } = gameDay(game.state);
  const before = new Set(visits.filter((v) => v.at < start).map((v) => v.square));
  const today = todaysSquares(gridOf(game), `${board}:${date}`, before);
  const bonus: Record<string, number> = {};
  for (const n of today) {
    const first = visits.find((v) => v.square === n && v.at >= start);
    if (first) bonus[first.user] = (bonus[first.user] ?? 0) + 1;
  }
  return { today, bonus };
}

/* ------------------------------------------------------------------ legs */

type LegRow = { user: string; n: number; target: number; since: number; done: boolean; gone: boolean };

async function legsOf(sql: Sql, board: string): Promise<LegRow[]> {
  const rows = await sql<{ user_id: string; n: number; target: number; dealt: number; done: boolean; gone: boolean }>`
    select user_id, n, target, (extract(epoch from dealt_at) * 1000)::float8 as dealt, done_at is not null as done, gone
    from square_legs where board_id = ${board} order by n
  `;
  return rows.map((r) => ({ user: r.user_id, n: Number(r.n), target: Number(r.target), since: Math.round(Number(r.dealt)), done: Boolean(r.done), gone: Boolean(r.gone) }));
}

/** Every square anyone's been to or skipped (where a leg doesn't go). */
async function filledOf(sql: Sql, board: string) {
  const rows = await sql<{ square: number }>`select distinct square from square_visits where board_id = ${board}`;
  return new Set(rows.map((r) => Number(r.square)));
}

/** Your next leg, from `from`: an X away from friends' open ones. Null when there's nowhere left. */
async function dealLeg(sql: Sql, board: string, me: string, game: SquaresGame, from: number, filled: Set<number>, legs: LegRow[]) {
  const { legTarget } = await import("@/lib/square-legs");
  const grid = gridOf(game);
  const avoid = legs.filter((l) => !l.done && l.user !== me).map((l) => l.target);
  const target = legTarget(grid, inGrid(grid, from) ? from : middleSquare(grid), filled, avoid);
  if (target == null) return null;
  const n = Math.max(0, ...legs.filter((l) => l.user === me).map((l) => l.n)) + 1;
  await sql`insert into square_legs (board_id, user_id, n, target) values (${board}, ${me}, ${n}, ${target}) on conflict do nothing`;
  return { n, target, since: Date.now() };
}

/**
 * Legs for squaresState: yours (dealt now if you haven't one, from where you are, or your latest
 * square), and one a friend got to first is swapped for the next.
 */
async function legsView(sql: Sql, board: string, me: string, game: SquaresGame, players: string[], at: { lat: number; lon: number } | null): Promise<NonNullable<SquaresState["legs"]>> {
  const grid = gridOf(game);
  let legs = await legsOf(sql, board);
  const filled = await filledOf(sql, board);
  let mine = legs.find((l) => l.user === me && !l.done) ?? null;
  if (mine && filled.has(mine.target)) {
    const mineVisited = await sql<{ ok: boolean }>`select true as ok from square_visits where board_id = ${board} and user_id = ${me} and square = ${mine.target} and how = 'visit'`;
    // Somebody else got there first: a new one (from where you are, below).
    if (!mineVisited[0]?.ok) {
      await sql`update square_legs set done_at = now(), gone = true where board_id = ${board} and user_id = ${me} and n = ${mine.n}`;
      mine = null;
    }
  }
  if (!mine) {
    // Where you are (inside the area), else your latest square, else the middle.
    const here = at ? squareAt(grid, at.lat, at.lon) : -1;
    const last = (await sql<{ square: number }>`select square from square_visits where board_id = ${board} and user_id = ${me} and how = 'visit' order by at desc limit 1`)[0];
    const from = here >= 0 ? here : last ? Number(last.square) : middleSquare(grid);
    legs = await legsOf(sql, board);
    mine = await dealLeg(sql, board, me, game, from, filled, legs).then((l) => (l ? { user: me, ...l, done: false, gone: false } : null));
    legs = await legsOf(sql, board);
  }
  const done: Record<string, number> = {};
  const others: Record<string, number> = {};
  for (const l of legs) {
    // Legs you got to (not ones a friend got to first).
    if (l.done && !l.gone) done[l.user] = (done[l.user] ?? 0) + 1;
    else if (l.user !== me && players.includes(l.user)) others[l.user] = l.target;
  }
  return { mine: mine ? { n: mine.n, target: mine.target, since: mine.since } : null, done, others };
}

/** Squares you just filled took you to your X: the squares around it are yours, and the next leg's from there. */
async function legReached(sql: Sql, board: string, me: string, game: SquaresGame, fresh: number[], at: number) {
  const open = (await legsOf(sql, board)).find((l) => l.user === me && !l.done);
  if (!open || !fresh.includes(open.target)) return null;
  const { legBonus } = await import("@/lib/square-legs");
  const grid = gridOf(game);
  const filled = await filledOf(sql, board);
  const bonus = legBonus(grid, open.target, filled);
  if (bonus.length)
    await sql`
      insert into square_visits (board_id, user_id, square, at, how)
      select ${board}, ${me}, s, to_timestamp(${at / 1000}), 'visit' from unnest(${bonus}::int[]) as s
      on conflict (board_id, user_id, square) do update set how = 'visit' where square_visits.how = 'skip'
    `;
  await sql`update square_legs set done_at = now() where board_id = ${board} and user_id = ${me} and n = ${open.n}`;
  for (const n of bonus) filled.add(n);
  const next = await dealLeg(sql, board, me, game, open.target, filled, await legsOf(sql, board));
  return { done: open.n, bonus: packSquares(bonus), next };
}

/* ------------------------------------------------------------ chain race */

type ChainData = {
  owners: Map<number, { user: string; safeUntil: number; lostBy: string | null }>;
  sides: Map<string, Side>;
  skips: Set<number>;
};

/** A chain race's squares, who starts where (giving anyone new their edge), and the skips. */
async function chainData(sql: Sql, board: string, game: SquaresGame, players: string[]): Promise<ChainData> {
  const grid = gridOf(game);
  const layout = game.layout ?? "far";
  const known = await sql<{ user_id: string; side: string }>`select user_id, side from square_sides where board_id = ${board} order by turn`;
  const sides = new Map(known.map((r) => [r.user_id, r.side as Side]));
  for (const id of players) {
    if (sides.has(id)) continue;
    const turn = sides.size;
    const side = sideFor(grid, layout, turn, game.startSide);
    await sql`insert into square_sides (board_id, user_id, side, turn) values (${board}, ${id}, ${side}, ${turn}) on conflict do nothing`;
    sides.set(id, side);
  }
  const rows = await sql<{ square: number; user_id: string; safe: number | null; lost_by: string | null }>`
    select square, user_id, (extract(epoch from safe_until) * 1000)::float8 as safe, lost_by from square_owners where board_id = ${board}
  `;
  const owners = new Map(rows.map((r) => [Number(r.square), { user: r.user_id, safeUntil: Number(r.safe ?? 0), lostBy: r.lost_by }]));
  const skipped = await sql<{ square: number }>`select distinct square from square_visits where board_id = ${board} and how = 'skip'`;
  return { owners, sides, skips: new Set(skipped.map((r) => Number(r.square))) };
}

const mineIn = (data: ChainData, id: string) => new Set([...data.owners].filter(([, o]) => o.user === id).map(([n]) => n));

/** Whether a square can't be captured now: the goal, anyone's first two squares in, or just captured. */
function isSafe(grid: Grid, game: SquaresGame, data: ChainData, square: number, now = Date.now()) {
  if (square === goalSquare(grid, game.layout ?? "far", game.startSide)) return true;
  if ((data.owners.get(square)?.safeUntil ?? 0) > now) return true;
  const owner = data.owners.get(square)?.user;
  const side = owner ? data.sides.get(owner) : undefined;
  return side ? safeSquares(grid, side).has(square) : false;
}

/**
 * Squares you've been through, in a chain race: the empty ones on your start edge or touching your
 * chain become yours (and the history). If your chain now reaches the goal, you've won.
 */
async function claimChain(sql: Sql, board: string, me: string, game: SquaresGame, squares: number[], at: number): Promise<number[]> {
  if (game.winner) return [];
  // No first edge yet (nobody's opened it with a location): the first squares driven through settle it.
  if (!game.startSide && squares.length) await settleStart(sql, board, game, { square: squares[0]! });
  const grid = gridOf(game);
  const data = await chainData(sql, board, game, [me]);
  const side = data.sides.get(me)!;
  const starts = startSquares(grid, side);
  const got = claim(grid, squares, mineIn(data, me), new Set(data.owners.keys()), starts, data.skips);
  if (!got.length) return [];
  // Whoever's first: a square someone else took a moment ago stays theirs.
  const made = await sql<{ square: number }>`
    insert into square_owners (board_id, square, user_id, since)
    select ${board}, s, ${me}, to_timestamp(${at / 1000}) from unnest(${got}::int[]) as s
    on conflict (board_id, square) do nothing
    returning square
  `;
  const kept = made.map((r) => Number(r.square));
  if (!kept.length) return [];
  await sql`
    insert into square_visits (board_id, user_id, square, at, how)
    select ${board}, ${me}, s, to_timestamp(${at / 1000}), 'visit' from unnest(${kept}::int[]) as s
    on conflict (board_id, user_id, square) do update set how = 'visit' where square_visits.how = 'skip'
  `;
  await sql`delete from square_visits where board_id = ${board} and how = 'skip' and square = any(${kept}::int[])`;
  await checkWinner(sql, board, me, game);
  return kept;
}

/** Your chain reaches the goal: the game's yours (the first one to, if two finish together). */
async function checkWinner(sql: Sql, board: string, me: string, game: SquaresGame) {
  const grid = gridOf(game);
  const data = await chainData(sql, board, game, [me]);
  const chain = connected(grid, mineIn(data, me), startSquares(grid, data.sides.get(me)!), data.skips);
  if (chain.has(goalSquare(grid, game.layout ?? "far", game.startSide))) await sql`update square_games set winner = ${me}, won_at = now() where board_id = ${board} and winner is null`;
}

/**
 * A chain race's first edge: the one nearest whoever opens it first with their location (so you
 * don't start on the far side of town). Settled once, and only while nobody has a square yet;
 * the edges given out before (west/north by default) are given out again from it.
 */
async function settleStart(sql: Sql, board: string, game: SquaresGame, at: { lat: number; lon: number } | { square: number }) {
  const grid = gridOf(game);
  const [gx, gy] = "square" in at ? [(at.square % grid.w) + 0.5, Math.floor(at.square / grid.w) + 0.5] : [tileX(at.lon, grid.zoom) - grid.x0, tileY(at.lat, grid.zoom) - grid.y0];
  const side = nearestStart(grid, gx, gy);
  const set = await sql<{ ok: boolean }>`
    update square_games set start_side = ${side}
    where board_id = ${board} and start_side is null and winner is null
      and not exists (select 1 from square_owners where board_id = ${board})
    returning true as ok
  `;
  if (!set[0]?.ok) return;
  await sql`delete from square_sides where board_id = ${board}`;
  game.startSide = side;
}

/** The chain race for squaresState. */
async function chainView(sql: Sql, board: string, me: string, game: SquaresGame, players: string[]): Promise<{ view: ChainView; firsts: Record<string, string>; counts: Record<string, number> }> {
  const grid = gridOf(game);
  const layout = game.layout ?? "far";
  const data = await chainData(sql, board, game, players);
  const goal = goalSquare(grid, layout, game.startSide);
  const view: ChainView = { layout, goal, sides: Object.fromEntries(data.sides), connected: {}, cut: {}, safe: "", steps: {}, capture: null, capturing: {}, winner: game.winner ?? null };
  const firsts: Record<string, string> = {};
  const counts: Record<string, number> = {};
  for (const id of new Set([...players, ...data.sides.keys()])) {
    const mine = mineIn(data, id);
    const side = data.sides.get(id);
    const chain = side ? connected(grid, mine, startSquares(grid, side), data.skips) : new Set<number>();
    firsts[id] = packSquares(mine);
    counts[id] = mine.size;
    view.connected[id] = packSquares(chain);
    view.cut[id] = packSquares([...mine].filter((n) => !chain.has(n)));
    view.steps[id] = stepsToGoal(grid, chain, goal);
  }
  const now = Date.now();
  view.safe = packSquares([...data.owners.keys()].filter((n) => isSafe(grid, game, data, n, now)).concat([goal]));
  const caps = await sql<{ user_id: string; square: number; since: number }>`
    select user_id, square, (extract(epoch from started_at) * 1000)::float8 as since from square_captures where board_id = ${board}
  `;
  for (const c of caps) {
    const since = Math.round(Number(c.since));
    if (c.user_id === me) view.capture = { square: Number(c.square), since, needs: data.owners.get(Number(c.square))?.lostBy === me ? RETAKE_MS : CAPTURE_MS };
    else view.capturing[c.user_id] = { square: Number(c.square), since };
  }
  return { view, firsts, counts };
}

/** Start the game: the city and its grid (worked out on the phone from the city's outline), size and mode. Once, by the board's owner. */
export const setupSquares = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator((input: unknown) => {
    const row = (input ?? {}) as Record<string, unknown>;
    const zoom = Number(row.zoom);
    if (!ZOOMS.has(zoom)) throw new Error("Pick a square size");
    const int = (v: unknown) => {
      const n = Number(v);
      if (!Number.isInteger(n) || n < 0 || n > 2 ** 20) throw new Error("That grid doesn't look right");
      return n;
    };
    const w = int(row.w);
    const h = int(row.h);
    if (w < 1 || h < 1 || w * h > 4_000_000) throw new Error("That city is too big at this size");
    const mask = String(row.mask ?? "");
    if (!/^[A-Za-z0-9+/=]+$/.test(mask) || mask.length > 800_000) throw new Error("That grid doesn't look right");
    return {
      id: idOf(input),
      geoid: String(row.geoid ?? "").slice(0, 40),
      place: row.place === "state" || row.place === "national" || row.place === "county" ? (row.place as SquaresPlace) : ("city" as const),
      deck: parseDeck(row.deck),
      city: String(row.city ?? "").trim().slice(0, 80),
      state: String(row.state ?? "").toUpperCase().slice(0, 2),
      zoom,
      mode: modeOf(row.mode),
      layout: row.layout === "middle" ? ("middle" as const) : ("far" as const),
      travel: row.travel === "foot" || row.travel === "bike" ? (row.travel as TravelMode) : ("car" as const),
      cards: row.cards === true,
      cardRate: cardRateOf(row.cardRate),
      hard: row.hard === true,
      legs: row.legs === true && row.mode !== "chain",
      x0: int(row.x0),
      y0: int(row.y0),
      w,
      h,
      mask,
    };
  })
  .handler(async ({ context, data }) => {
    const { getSql } = await import("@/lib/db");
    const sql = await getSql();
    const { role } = await open(sql, context.userId, data.id);
    if (role !== "owner") throw new Error("Only the person who made the board can pick the place.");
    if (!data.city || !/^[A-Z]{2}$/.test(data.state)) throw new Error("Pick a place");
    const grid: Grid = { zoom: data.zoom, x0: data.x0, y0: data.y0, w: data.w, h: data.h, mask: maskFromText(data.mask), count: 0 };
    if (grid.mask.length !== Math.ceil((data.w * data.h) / 8)) throw new Error("That grid doesn't look right");
    let total = 0;
    for (let i = 0; i < data.w * data.h; i++) if (inGrid(grid, i)) total++;
    if (total < 1) throw new Error("That city has no squares at this size. Try a smaller size.");
    if (total > MAX_SQUARES) throw new Error(`That's ${total.toLocaleString()} squares. Try a bigger size.`);
    if (data.mode === "chain" && (data.w < 4 || data.h < 3 || total < 12)) throw new Error("That's too small for a chain race. Try smaller squares.");
    const made = await sql<{ ok: boolean }>`
      insert into square_games (board_id, geoid, city, place_kind, travel, cards, card_rate, hard, legs, deck, state, zoom, mode, layout, x0, y0, w, h, mask, total)
      values (${data.id}, ${data.geoid}, ${data.city}, ${data.place}, ${data.travel}, ${data.cards}, ${data.cardRate}, ${data.hard}, ${data.legs}, ${data.deck ? JSON.stringify(data.deck) : null}::jsonb, ${data.state}, ${data.zoom}, ${data.mode}, ${data.mode === "chain" ? data.layout : null}, ${data.x0}, ${data.y0}, ${data.w}, ${data.h}, ${data.mask}, ${total})
      on conflict (board_id) do nothing
      returning true as ok
    `;
    if (!made[0]?.ok) throw new Error("This board already has a place.");
    await sql`update boards set title = ${`${data.city} squares`.slice(0, 60)}, updated_at = now() where id = ${data.id}`;
    return { ok: true as const, total };
  });

/** The game as it stands: the grid, who's playing, and everyone's squares. */
export const squaresState = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator((input: unknown) => {
    // Where you are (optional): your first leg starts there.
    const row = (input ?? {}) as Record<string, unknown>;
    const lat = Number(row.lat);
    const lon = Number(row.lon);
    return { id: idOf(input), at: Number.isFinite(lat) && Number.isFinite(lon) && Math.abs(lat) <= 90 && Math.abs(lon) <= 180 ? { lat, lon } : null };
  })
  .handler(async ({ context, data }): Promise<SquaresState> => {
    const { getSql } = await import("@/lib/db");
    const sql = await getSql();
    const { board, role } = await open(sql, context.userId, data.id);
    const { boardPeople } = await import("@/lib/boards");
    const players = await boardPeople(sql, data.id, board.owner_id);
    const game = await gameOf(sql, data.id);
    const firsts: Record<string, string> = {};
    const visits: Record<string, number> = {};
    let skips = "";
    let today: number[] = [];
    let bonus: Record<string, number> = {};
    let chain: ChainView | undefined;
    if (game?.mode === "chain" && !game.startSide && data.at) await settleStart(sql, data.id, game, data.at);
    if (game?.mode === "chain") {
      // Squares change hands here: who holds each one now (not who got there first).
      const c = await chainView(sql, data.id, context.userId, game, players.map((p) => p.id));
      chain = c.view;
      Object.assign(firsts, c.firsts);
      Object.assign(visits, c.counts);
      const skipped = await sql<{ square: number }>`select distinct square from square_visits where board_id = ${data.id} and how = 'skip'`;
      skips = packSquares(skipped.map((row) => Number(row.square)));
    } else if (game) {
      ({ today, bonus } = todayFor(data.id, game, await visitsOf(sql, data.id)));
      // Who got to each square first (ties: whoever's id sorts first, so it's always the same).
      const first = await sql<{ square: number; user_id: string }>`
        select distinct on (square) square, user_id from square_visits
        where board_id = ${data.id} and how = 'visit'
        order by square, at, user_id
      `;
      const by = new Map<string, number[]>();
      for (const row of first) by.set(row.user_id, [...(by.get(row.user_id) ?? []), Number(row.square)]);
      for (const [id, squares] of by) firsts[id] = packSquares(squares);
      const counts = await sql<{ user_id: string; n: number }>`
        select user_id, count(*)::int as n from square_visits where board_id = ${data.id} and how = 'visit' group by user_id
      `;
      for (const row of counts) visits[row.user_id] = Number(row.n);
      const skipped = await sql<{ square: number }>`select distinct square from square_visits where board_id = ${data.id} and how = 'skip'`;
      skips = packSquares(skipped.map((row) => Number(row.square)));
    }
    return {
      game,
      me: context.userId,
      owner: role === "owner",
      players,
      firsts,
      visits,
      skips,
      skipsAllowed: game?.mode === "chain" ? CHAIN_SKIPS : game && game.mode !== "race" ? skipsFor(game.total) : 0,
      paused: game ? (await pausesOf(sql, data.id)).open : null,
      today,
      bonus,
      ...(chain ? { chain } : {}),
      ...(game?.legs ? { legs: await legsView(sql, data.id, context.userId, game, players.map((p) => p.id), data.at) } : {}),
      lastSquareAt: game
        ? Math.round(Number((await sql<{ t: number | null }>`select (extract(epoch from max(at)) * 1000)::float8 as t from square_visits where board_id = ${data.id} and user_id = ${context.userId} and how = 'visit'`)[0]?.t ?? 0))
        : 0,
      ...(await cardState(sql, data.id, context.userId, game, players.map((p) => p.id))),
    };
  });

/**
 * Squares you've just been through (from tracking). `at`: when (the earliest
 * of them), which decides races. Only after the game started; only the
 * city's squares.
 */
export const addSquares = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator((input: unknown) => {
    const row = (input ?? {}) as Record<string, unknown>;
    const squares = unpackSquares(String(row.squares ?? "").slice(0, 60_000)).slice(0, 5000);
    if (squares.some((n) => !Number.isInteger(n) || n < 0)) throw new Error("Those squares don't look right");
    const at = Number(row.at);
    const last = Number(row.last);
    const from = Number.isFinite(at) ? at : Date.now();
    return { id: idOf(input), squares, at: from, last: Number.isFinite(last) && last >= from ? last : from };
  })
  .handler(async ({ context, data }) => {
    const { getSql } = await import("@/lib/db");
    const sql = await getSql();
    await open(sql, context.userId, data.id);
    const game = await gameOf(sql, data.id);
    if (!game) throw new Error("Pick a city first.");
    const grid = gridOf(game);
    // Nothing from while the game was paused (the phone splits its batches at pauses it knows about,
    // and hears about the others here).
    const pauses = await pausesOf(sql, data.id);
    if (overlapsPause(pauses.list, data.at, data.last)) return { added: 0, paused: true as const, pauses: pauses.list };
    // Holding a card that isn't done: nothing counts until it is (nor squares from while you held one).
    if (game.cards) {
      await holdingCard(sql, data.id, context.userId);
      const blocks = await blocksOf(sql, data.id, context.userId);
      if (overlapsPause(blocks, data.at, data.last)) return { added: 0, blocked: true as const, blocks };
    }
    // Not before the game started, not in the future.
    const at = Math.min(Date.now(), Math.max(game.startedAt, data.at));
    let fresh = data.squares.filter((n) => inGrid(grid, n));
    if (!fresh.length) return { added: 0 };
    if (game.mode === "chain") {
      // A chain race: only empty squares on your start edge or touching your chain (square-chain.ts).
      if (game.winner) return { added: 0, kept: "", over: true as const };
      const kept = await claimChain(sql, data.id, context.userId, game, fresh, at);
      if (kept.length) await sql`update boards set updated_at = now() where id = ${data.id}`;
      const dealt = game.cards && kept.length ? await maybeDeal(sql, data.id, context.userId, game, kept) : null;
      return { added: kept.length, dealt, kept: packSquares(kept) };
    }
    // Hard: a new square only counts if it touches one you have (in Together, one anybody has).
    if (game.hard) {
      const all = await visitsOf(sql, data.id);
      const have = new Set(all.filter((v) => game.mode === "together" || v.user === context.userId).map((v) => v.square));
      fresh = touching(grid, have, fresh);
      if (!fresh.length) return { added: 0, kept: "" };
    }
    const added = await sql<{ square: number }>`
      insert into square_visits (board_id, user_id, square, at, how)
      select ${data.id}, ${context.userId}, s, to_timestamp(${at / 1000}), 'visit' from unnest(${fresh}::int[]) as s
      on conflict (board_id, user_id, square) do update set how = 'visit', at = least(square_visits.at, excluded.at)
        where square_visits.how = 'skip'
      returning square
    `;
    // A visited square no longer needs anyone's skip.
    await sql`delete from square_visits where board_id = ${data.id} and how = 'skip' and square = any(${fresh}::int[])`;
    if (added.length) await sql`update boards set updated_at = now() where id = ${data.id}`;
    // Legs: got to your X.
    const leg = game.legs && added.length ? await legReached(sql, data.id, context.userId, game, added.map((r) => Number(r.square)), at) : null;
    const dealt = game.cards && added.length ? await maybeDeal(sql, data.id, context.userId, game, added.map((r) => Number(r.square))) : null;
    // kept: which of the squares sent counted (a Hard game turns away ones that don't touch yours).
    return { added: added.length, dealt, kept: packSquares(fresh), ...(leg ? { leg } : {}) };
  });

/**
 * Now and then a new square deals a card: more often with bigger squares (about one per mile or so
 * of new ground), and for sure once it's been a good while without one.
 */
async function maybeDeal(sql: Sql, board: string, me: string, game: SquaresGame, added: number[]): Promise<Dealt | null> {
  const every = cardEvery(game.zoom, game.cardRate);
  let due = added.some(() => Math.random() < 1 / every);
  if (!due) {
    const since = await sql<{ n: number }>`
      select count(*)::int as n from square_visits
      where board_id = ${board} and user_id = ${me} and how = 'visit'
        and at > coalesce((select max(dealt_at) from square_cards where board_id = ${board} and user_id = ${me}), to_timestamp(0))
    `;
    due = Number(since[0]?.n ?? 0) >= Math.round(every * CARD_SURE_AFTER);
  }
  if (!due) return null;
  const last = (await cardsOf(sql, board, me)).at(-1)?.card ?? null;
  return deal(sql, board, me, last, false, added.at(-1) ?? null);
}

/** Card density, mid-game: anyone playing can turn it up or down, and it changes for everyone. */
export const setCardRate = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator((input: unknown) => ({ id: idOf(input), rate: cardRateOf((input as Record<string, unknown> | null)?.rate) }))
  .handler(async ({ context, data }) => {
    const { getSql } = await import("@/lib/db");
    const sql = await getSql();
    await open(sql, context.userId, data.id);
    const game = await gameOf(sql, data.id);
    if (!game) throw new Error("Pick a city first.");
    if (!game.cards) throw new Error("Cards are off in this game.");
    await sql`update square_games set card_rate = ${data.rate} where board_id = ${data.id}`;
    await sql`update boards set updated_at = now() where id = ${data.id}`;
    return { rate: data.rate };
  });

/** Skip a square nobody can get into (Together only), or take the skip back. */
export const skipSquare = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator((input: unknown) => {
    const row = (input ?? {}) as Record<string, unknown>;
    const square = Number(row.square);
    if (!Number.isInteger(square) || square < 0) throw new Error("Unknown square");
    return { id: idOf(input), square, on: row.on !== false };
  })
  .handler(async ({ context, data }) => {
    const { getSql } = await import("@/lib/db");
    const sql = await getSql();
    await open(sql, context.userId, data.id);
    const game = await gameOf(sql, data.id);
    if (!game) throw new Error("Pick a city first.");
    if (game.mode === "race") throw new Error("There are no skips in a race.");
    if (game.mode === "chain" && data.on) {
      // A chain race: a few skips, each right next to your own chain (to get past one nobody can get into).
      const grid = gridOf(game);
      const chain = await chainData(sql, data.id, game, [context.userId]);
      if (chain.owners.has(data.square)) throw new Error("Somebody's already got that one.");
      if (data.square === goalSquare(grid, game.layout ?? "far", game.startSide)) throw new Error("Not the goal.");
      const mine = connected(grid, mineIn(chain, context.userId), startSquares(grid, chain.sides.get(context.userId)!), chain.skips);
      if (!around(grid, data.square).some((n) => mine.has(n))) throw new Error("Only a square right next to your chain.");
      if (chain.skips.size >= CHAIN_SKIPS) throw new Error("No skips left in this race.");
    }
    if (!inGrid(gridOf(game), data.square)) throw new Error("That square isn't in the city.");
    if (!data.on) {
      await sql`delete from square_visits where board_id = ${data.id} and square = ${data.square} and how = 'skip'`;
      return { ok: true };
    }
    const visited = await sql<{ ok: boolean }>`select true as ok from square_visits where board_id = ${data.id} and square = ${data.square} and how = 'visit' limit 1`;
    if (visited[0]?.ok) throw new Error("Somebody's already been there.");
    const used = await sql<{ n: number }>`select count(distinct square)::int as n from square_visits where board_id = ${data.id} and how = 'skip'`;
    if (Number(used[0]?.n ?? 0) >= skipsFor(game.total)) throw new Error("No skips left on this card.");
    await sql`
      insert into square_visits (board_id, user_id, square, at, how) values (${data.id}, ${context.userId}, ${data.square}, now(), 'skip')
      on conflict (board_id, user_id, square) do nothing
    `;
    return { ok: true };
  });

export type ActiveSquares = { id: string; hard?: boolean; mode?: SquaresMode; card: { id: string; targets: [string, string, number, number][]; grid?: HeldGrid } | null; blocks: Pauses; travel: TravelMode; zoom: number; x0: number; y0: number; w: number; h: number; mask: string; startedAt: number; mine: string; pauses: Pauses };

/** The games you're in, for tracking to fill in (with the squares you already have, so they're not sent again). */
export const myActiveSquares = createServerFn({ method: "GET" })
  .middleware([authMiddleware])
  .handler(async ({ context }): Promise<ActiveSquares[]> => {
    const { getSql } = await import("@/lib/db");
    const sql = await getSql();
    try {
      const rows = await sql<{ board_id: string; travel: string; hard: boolean; mode: string; zoom: number; x0: number; y0: number; w: number; h: number; mask: string; started: number }>`
        select g.board_id, g.travel, g.hard, g.mode, g.zoom, g.x0, g.y0, g.w, g.h, g.mask, (extract(epoch from g.started_at) * 1000)::float8 as started
        from square_games g join boards b on b.id = g.board_id
        left join board_shares s on s.board_id = b.id and s.user_id = ${context.userId}
        where b.owner_id = ${context.userId} or s.user_id = ${context.userId}
        limit 10
      `;
      const out: ActiveSquares[] = [];
      for (const row of rows) {
        // A chain race: the squares you hold now (one captured from you is yours to take back by parking there).
        const mine =
          modeOf(row.mode) === "chain"
            ? await sql<{ square: number }>`select square from square_owners where board_id = ${row.board_id} and user_id = ${context.userId}`
            : await sql<{ square: number }>`select square from square_visits where board_id = ${row.board_id} and user_id = ${context.userId} and how = 'visit'`;
        out.push({
          id: row.board_id,
          hard: Boolean(row.hard),
          mode: modeOf(row.mode),
          travel: row.travel === "foot" || row.travel === "bike" ? row.travel : "car",
          zoom: Number(row.zoom),
          x0: Number(row.x0),
          y0: Number(row.y0),
          w: Number(row.w),
          h: Number(row.h),
          mask: row.mask,
          startedAt: Math.round(Number(row.started)),
          mine: packSquares(mine.map((m) => Number(m.square))),
          pauses: (await pausesOf(sql, row.board_id)).list,
          blocks: await blocksOf(sql, row.board_id, context.userId),
          card: await (async () => {
            const held = await holdingCard(sql, row.board_id, context.userId);
            const info = held ? cardById(held.card) : null;
            if (!held || !info) return null;
            if (info.grid) return { id: held.card, targets: [], grid: await heldGrid(sql, row.board_id, context.userId, held.card) };
            if (!info.cats && !info.osm) return null;
            return { id: held.card, targets: await targetsFor(sql, row.board_id, context.userId, held.card, await deckOf(sql, row.board_id)) };
          })(),
        });
      }
      return out;
    } catch {
      // Before the migration.
      return [];
    }
  });

/** Pause the game (on) or carry on (off). Any player. */
export const pauseSquares = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator((input: unknown) => ({ id: idOf(input), on: (input as { on?: unknown } | null)?.on !== false }))
  .handler(async ({ context, data }) => {
    const { getSql } = await import("@/lib/db");
    const sql = await getSql();
    await open(sql, context.userId, data.id);
    if (!(await gameOf(sql, data.id))) throw new Error("Pick a city first.");
    const { open: now } = await pausesOf(sql, data.id);
    if (data.on && !now) {
      await sql`insert into square_pauses (board_id, started_at, by_user) values (${data.id}, now(), ${context.userId}) on conflict do nothing`;
    } else if (!data.on && now) {
      await sql`update square_pauses set ended_at = now() where board_id = ${data.id} and ended_at is null`;
    }
    await sql`update boards set updated_at = now() where id = ${data.id}`;
    return { ok: true as const };
  });

/** Swap the card you're holding for another (one that can't be done nearby). A few per game. */
export const swapCard = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator((input: unknown) => ({ id: idOf(input) }))
  .handler(async ({ context, data }) => {
    const { getSql } = await import("@/lib/db");
    const sql = await getSql();
    await open(sql, context.userId, data.id);
    const game = await gameOf(sql, data.id);
    if (!game?.cards) throw new Error("This game has no cards.");
    const holding = await holdingCard(sql, data.id, context.userId);
    if (!holding) throw new Error("You're not holding a card.");
    const used = await sql<{ n: number }>`select count(*)::int as n from square_cards where board_id = ${data.id} and user_id = ${context.userId} and swapped`;
    if (Number(used[0]?.n ?? 0) >= CARD_SWAPS) throw new Error("No swaps left.");
    await sql`update square_cards set done_at = now(), swapped = true where board_id = ${data.id} and user_id = ${context.userId} and done_at is null`;
    return { dealt: await deal(sql, data.id, context.userId, holding.card, true) };
  });

/**
 * "I'm here": you've stopped at one of the card's places and tapped the card.
 * Your location (fresh from the phone) has to be within 300 feet of the
 * place; the place has to be one of the card's (inside the game's area) and
 * not one that's already done a card for you in this game.
 */
export const playCard = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator((input: unknown) => {
    const row = (input ?? {}) as Record<string, unknown>;
    const place = String(row.place ?? "").slice(0, 140);
    const square = Number(row.square);
    const run = Array.isArray(row.run) ? row.run.map(Number).filter((n) => Number.isInteger(n) && n >= 0).slice(0, 12) : [];
    // When each square of a run was reached (Beat the clock).
    const times = Array.isArray(row.times) ? row.times.map(Number).filter((t) => Number.isFinite(t)).slice(0, 12) : [];
    if (!place && !Number.isInteger(square)) throw new Error("Which place?");
    const lat = Number(row.lat);
    const lon = Number(row.lon);
    if (!Number.isFinite(lat) || !Number.isFinite(lon) || Math.abs(lat) > 90 || Math.abs(lon) > 180) throw new Error("Where are you?");
    return { id: idOf(input), place, square: Number.isInteger(square) ? square : null, run, times, lat, lon };
  })
  .handler(async ({ context, data }) => {
    const { getSql } = await import("@/lib/db");
    const sql = await getSql();
    await open(sql, context.userId, data.id);
    const held = await holdingCard(sql, data.id, context.userId);
    if (!held) return { done: false, why: "You're not holding a card." };
    const info = cardById(held.card);
    if (info?.grid) {
      // A grid card: you have to be standing in the square, and it has to be one the card asks for.
      const game = await gameOf(sql, data.id);
      if (!game || data.square == null) return { done: false, why: "Which square?" };
      const grid = gridOf(game);
      if (squareAt(grid, data.lat, data.lon) !== data.square) return { done: false, why: "You're not in that square." };
      const visits = await visitsOf(sql, data.id);
      const mine = new Set(visits.filter((v) => v.user === context.userId).map((v) => v.square));
      const rule = info.grid;
      const held2 = await heldGrid(sql, data.id, context.userId, held.card);
      let ok = false;
      let earned = [data.square];
      if (rule === "run") {
        earned = data.run.length >= 5 ? data.run.slice(-5) : [];
        ok = earned.length === 5 && earned.at(-1) === data.square && straightRun(grid, earned) && earned.every((n) => inGrid(grid, n) && !mine.has(n));
      } else if (rule === "rush") {
        // Five new squares, in one trip, inside ten minutes, all since the card came.
        earned = data.run.length >= 5 ? data.run.slice(-5) : [];
        const times = data.times.slice(-5);
        ok =
          earned.length === 5 &&
          times.length === 5 &&
          earned.at(-1) === data.square &&
          new Set(earned).size === 5 &&
          earned.every((n) => inGrid(grid, n) && !mine.has(n)) &&
          chainOk(grid, earned) &&
          times[0]! >= held.dealt - 5_000 &&
          times[4]! - times[0]! <= 10 * 60_000 &&
          Math.abs(Date.now() - times[4]!) < 3 * 60_000;
        if (!ok && times.length === 5 && times[4]! - times[0]! > 10 * 60_000) return { done: false, why: "Too slow: five inside ten minutes." };
      } else if (rule === "loop") {
        // Three new squares (or more), then back in the square the card came in.
        const went = [...new Set(data.run)].filter((n) => inGrid(grid, n) && !mine.has(n) && n !== data.square);
        ok = (held2?.squares ?? []).includes(data.square) && went.length >= 3;
        if (!ok && (held2?.squares ?? []).includes(data.square)) return { done: false, why: "Three new squares first, then come back." };
        earned = went;
      } else if (rule === "dark") {
        const [clat, clon] = squareCenter(grid, data.square);
        ok = !mine.has(data.square) && isDark(clat, clon);
        if (!ok && isDark(clat, clon)) return { done: false, why: "That square isn't a new one." };
        if (!ok) return { done: false, why: "Not dark yet." };
      } else {
        ok = (held2?.squares ?? []).includes(data.square);
      }
      if (!ok) return { done: false, why: "That square doesn't do this card." };
      await sql`update square_cards set done_at = now() where board_id = ${data.id} and user_id = ${context.userId} and done_at is null`;
      // The square(s) the card took you to count, too.
      let counted = earned.filter((n) => inGrid(grid, n) && !mine.has(n));
      if (game.mode === "chain") counted = await claimChain(sql, data.id, context.userId, game, counted, Date.now());
      else if (counted.length)
        await sql`
          insert into square_visits (board_id, user_id, square, at, how)
          select ${data.id}, ${context.userId}, s, now(), 'visit' from unnest(${counted}::int[]) as s
          on conflict (board_id, user_id, square) do update set how = 'visit', at = least(square_visits.at, excluded.at) where square_visits.how = 'skip'
        `;
      await sql`update boards set updated_at = now() where id = ${data.id}`;
      return { done: true, card: held.card, place: info.name, at: Date.now(), squares: packSquares(counted) };
    }
    const targets = await targetsFor(sql, data.id, context.userId, held.card, await deckOf(sql, data.id));
    const place = targets.find(([id]) => id === data.place);
    if (!place) return { done: false, why: "That place doesn't do this card (or it already did one)." };
    const feet = Math.hypot((place[2] - data.lat) * 69, (place[3] - data.lon) * 69 * Math.cos((data.lat * Math.PI) / 180)) * 5280;
    if (feet > CARD_REACH_MILES * 5280) return { done: false, why: `You're ${Math.round(feet).toLocaleString()} ft from ${place[1]}. Get within ${CARD_REACH_FEET} ft.` };
    await sql`update square_cards set done_at = now(), place = ${data.place} where board_id = ${data.id} and user_id = ${context.userId} and done_at is null`;
    await sql`update boards set updated_at = now() where id = ${data.id}`;
    return { done: true, card: held.card, place: place[1], at: Date.now() };
  });

/* --------------------------------------------------------------- captures */

const captureInput = (input: unknown) => {
  const row = (input ?? {}) as Record<string, unknown>;
  const square = Number(row.square);
  const lat = Number(row.lat);
  const lon = Number(row.lon);
  if (!Number.isFinite(lat) || !Number.isFinite(lon) || Math.abs(lat) > 90 || Math.abs(lon) > 180) throw new Error("Where are you?");
  return { id: idOf(input), square: Number.isInteger(square) && square >= 0 ? square : -1, lat, lon };
};

/** A chain race that's on (not over, not paused), and you not holding a card. */
async function captureGame(sql: Sql, me: string, board: string) {
  await open(sql, me, board);
  const game = await gameOf(sql, board);
  if (!game || game.mode !== "chain") throw new Error("Captures are for a chain race.");
  if (game.winner) throw new Error("The race is over.");
  if ((await pausesOf(sql, board)).open) throw new Error("The game's paused.");
  if (game.cards && (await holdingCard(sql, board, me))) throw new Error("Finish your card first.");
  return game;
}

/**
 * Parked in someone's square: the capture starts (it takes CAPTURE_MS parked there, or RETAKE_MS
 * to take back one that was yours). Not the goal, not their first two squares in, not one just captured.
 */
export const startCapture = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator(captureInput)
  .handler(async ({ context, data }) => {
    const { getSql } = await import("@/lib/db");
    const sql = await getSql();
    const game = await captureGame(sql, context.userId, data.id);
    const grid = gridOf(game);
    if (squareAt(grid, data.lat, data.lon) !== data.square) throw new Error("You're not in that square.");
    const chain = await chainData(sql, data.id, game, [context.userId]);
    const owner = chain.owners.get(data.square);
    if (!owner) throw new Error("Nobody has that square: just drive through it.");
    if (owner.user === context.userId) throw new Error("That one's yours already.");
    if (isSafe(grid, game, chain, data.square)) throw new Error("That square's safe right now.");
    await sql`
      insert into square_captures (board_id, user_id, square, started_at) values (${data.id}, ${context.userId}, ${data.square}, now())
      on conflict (board_id, user_id) do update set square = excluded.square, started_at = now()
    `;
    await sql`update boards set updated_at = now() where id = ${data.id}`;
    return { since: Date.now(), needs: owner.lostBy === context.userId ? RETAKE_MS : CAPTURE_MS };
  });

/** Still parked there once the time's up: the square's yours (one you took back is safe for SAFE_MS). Their chain is cut there. */
export const finishCapture = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator(captureInput)
  .handler(async ({ context, data }) => {
    const { getSql } = await import("@/lib/db");
    const sql = await getSql();
    const game = await captureGame(sql, context.userId, data.id);
    const grid = gridOf(game);
    const cap = (await sql<{ square: number; since: number }>`
      select square, (extract(epoch from started_at) * 1000)::float8 as since from square_captures where board_id = ${data.id} and user_id = ${context.userId}
    `)[0];
    if (!cap) throw new Error("No capture under way.");
    const square = Number(cap.square);
    if (squareAt(grid, data.lat, data.lon) !== square) {
      await sql`delete from square_captures where board_id = ${data.id} and user_id = ${context.userId}`;
      throw new Error("You left the square, so the capture's off.");
    }
    const chain = await chainData(sql, data.id, game, [context.userId]);
    const owner = chain.owners.get(square);
    if (!owner || owner.user === context.userId) {
      await sql`delete from square_captures where board_id = ${data.id} and user_id = ${context.userId}`;
      throw new Error("That square's changed hands meanwhile.");
    }
    const needs = owner.lostBy === context.userId ? RETAKE_MS : CAPTURE_MS;
    const left = Math.round(Number(cap.since)) + needs - Date.now();
    // A couple of seconds' slack for the phone's clock and the trip here.
    if (left > 3_000) return { done: false as const, left };
    const moved = await sql<{ square: number }>`
      update square_owners set user_id = ${context.userId}, since = now(),
        safe_until = case when ${owner.lostBy === context.userId} then now() + make_interval(secs => ${SAFE_MS / 1000}) else null end, lost_by = ${owner.user}
      where board_id = ${data.id} and square = ${square} and user_id = ${owner.user}
      returning square
    `;
    await sql`delete from square_captures where board_id = ${data.id} and user_id = ${context.userId}`;
    if (!moved.length) throw new Error("That square's changed hands meanwhile.");
    await sql`
      insert into square_visits (board_id, user_id, square, at, how) values (${data.id}, ${context.userId}, ${square}, now(), 'visit')
      on conflict (board_id, user_id, square) do nothing
    `;
    await checkWinner(sql, data.id, context.userId, game);
    await sql`update boards set updated_at = now() where id = ${data.id}`;
    return { done: true as const, square, from: owner.user };
  });

/** Calling off your capture (you had to move on). */
export const cancelCapture = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator((input: unknown) => ({ id: idOf(input) }))
  .handler(async ({ context, data }) => {
    const { getSql } = await import("@/lib/db");
    const sql = await getSql();
    await open(sql, context.userId, data.id);
    await sql`delete from square_captures where board_id = ${data.id} and user_id = ${context.userId}`;
    return { ok: true as const };
  });

/** Development only (browser tests): a capture under way as if it started `ago` ms back. */
export const devBackdateCapture = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator((input: unknown) => ({ id: idOf(input), ago: Math.max(0, Math.min(3_600_000, Number((input as { ago?: unknown } | null)?.ago) || 0)) }))
  .handler(async ({ context, data }) => {
    if (!import.meta.env.DEV) throw new Error("Not here.");
    const { getSql } = await import("@/lib/db");
    const sql = await getSql();
    await sql`update square_captures set started_at = now() - make_interval(secs => ${data.ago / 1000}) where board_id = ${data.id} and user_id = ${context.userId}`;
    return { ok: true as const };
  });

/**
 * The game's everyday places for the game map and the everyday-place cards,
 * looked up from OpenStreetMap the first time they're wanted (and tried again
 * at most every 10 minutes if that didn't work).
 */
export const loadSpots = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator((input: unknown) => ({ id: idOf(input) }))
  .handler(async ({ context, data }): Promise<{ spots: GameSpot[] | null }> => {
    const { getSql } = await import("@/lib/db");
    const sql = await getSql();
    await open(sql, context.userId, data.id);
    const game = await gameOf(sql, data.id);
    if (!game) return { spots: null };
    const rows = await sql<{ spots: unknown; tried: number | null }>`
      select spots, (extract(epoch from spots_at) * 1000)::float8 as tried from square_games where board_id = ${data.id}
    `;
    const stored = rows[0]?.spots != null ? readSpots(rows[0].spots) : null;
    const saved = stored ? stored.filter((spot) => spot[1] !== SPOTS_MARK) : null;
    // Looked up before the latest kinds of places (coffee shops, murals, mini golf…): looked up again once.
    if (stored && saved && stored.some((spot) => spot[1] === SPOTS_MARK && spot[2] === SPOTS_VERSION)) return { spots: saved };
    const tried = rows[0]?.tried == null ? 0 : Number(rows[0].tried);
    if (Date.now() - tried < 10 * 60_000) return { spots: saved };
    await sql`update square_games set spots_at = now() where board_id = ${data.id}`;
    const grid = gridOf(game);
    const box: [number, number, number, number] = [latOf(grid.y0 + grid.h, grid.zoom), lonOf(grid.x0, grid.zoom), latOf(grid.y0, grid.zoom), lonOf(grid.x0 + grid.w, grid.zoom)];
    try {
      const { lookUpSpots } = await import("@/lib/spots.server");
      const spots = await lookUpSpots(box, (lat, lon) => squareAt(grid, lat, lon) >= 0);
      const mark: GameSpot = ["osm:v", SPOTS_MARK, SPOTS_VERSION, 0, 0];
      await sql`update square_games set spots = ${JSON.stringify([...spots, mark])}::jsonb where board_id = ${data.id}`;
      return { spots };
    } catch {
      return { spots: saved };
    }
  });

/** Development only (browser tests): deal a particular card, so each kind can be tried. */
export const devDealCard = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator((input: unknown) => {
    const row = (input ?? {}) as { card?: unknown; from?: unknown };
    const from = Number(row.from);
    return { id: idOf(input), card: String(row.card ?? ""), from: Number.isInteger(from) && from >= 0 ? from : null };
  })
  .handler(async ({ context, data }) => {
    if (!import.meta.env.DEV) throw new Error("Not here.");
    const { getSql } = await import("@/lib/db");
    const sql = await getSql();
    await open(sql, context.userId, data.id);
    await sql`update square_cards set done_at = now() where board_id = ${data.id} and user_id = ${context.userId} and done_at is null`;
    return { dealt: await deal(sql, data.id, context.userId, null, false, data.from, data.card) };
  });
