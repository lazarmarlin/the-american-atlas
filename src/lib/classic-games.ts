/**
 * The classic chat games: Hangman, Dots and boxes, Checkers, Reversi, Mancala, Memory match,
 * Code breaker, Word chain, Categories, Word grid and Road dice. Same as game-rules.ts: the rules,
 * shared by the phone (to draw) and the server (which checks every move and keeps the secrets).
 * game-rules.ts hands these kinds over to the functions here.
 *
 * Anything that needs the atlas's place names (Word chain, a random Hangman place, the word grid's
 * double points) is looked up by the server before the move gets here (board-play.ts), so the rules
 * stay plain and the phone never loads the list.
 */
import { GameError } from "@/lib/game-error";
import { STATE_GRIDS } from "@/lib/state-grids";

export type ClassicKind = "hangman" | "dots" | "checkers" | "reversi" | "mancala" | "memory" | "codes" | "wordchain" | "categories" | "wordgrid" | "dice";
export const CLASSIC_KINDS: ClassicKind[] = ["hangman", "dots", "checkers", "reversi", "mancala", "memory", "codes", "wordchain", "categories", "wordgrid", "dice"];
export const isClassicKind = (kind: string): kind is ClassicKind => (CLASSIC_KINDS as string[]).includes(kind);

type Wins = Record<string, number>;
type Seat = 0 | 1;

// ---------------------------------------------------------------- the games' states

export type HangmanGame = {
  k: "hangman";
  /** Who picks the word this round (everyone else guesses). */
  setter: string;
  /** The word or place, upper case (others see only the letters guessed so far). */
  secret: string | null;
  cat: string | null;
  /** Letters guessed, in order. */
  letters: string;
  misses: number;
  max: number;
  end: { won: boolean; by: string | null } | null;
  turns: string[];
  wins: Wins;
};

export type DotsGame = {
  k: "dots";
  seats: string[];
  /** "sq" for a square grid, or a state's abbreviation for its shape. */
  shape: string;
  w: number;
  h: number;
  /** A 1 or 0 per box: whether it's in the board. */
  mask: string;
  /** A 1 or 0 per line: horizontal lines first ((h + 1) × w), then vertical (h × (w + 1)). */
  lines: string;
  /** Per box: "." open, "0" or "1" taken by that seat, " " not in the board. */
  boxes: string;
  turn: Seat;
  starter: Seat;
  last: number | null;
  end: { seat: Seat | -1 } | null;
  wins: Wins;
  draws: number;
};

export type CheckersGame = {
  k: "checkers";
  seats: string[];
  /** 64 squares, top row first: "." empty, "a"/"A" the first seat's piece/king (moving up), "b"/"B" the second's. */
  cells: string;
  turn: Seat;
  starter: Seat;
  /** A piece in the middle of a run of jumps: it has to keep jumping. */
  chain: number | null;
  last: [number, number] | null;
  end: { seat: Seat } | null;
  wins: Wins;
};

export type ReversiGame = {
  k: "reversi";
  seats: string[];
  /** 64 squares: "." empty, "0" or "1". */
  cells: string;
  turn: Seat;
  starter: Seat;
  last: number | null;
  /** Who had to pass last (no move), to say so. */
  passed: Seat | null;
  end: { seat: Seat | -1 } | null;
  wins: Wins;
  draws: number;
};

export type MancalaGame = {
  k: "mancala";
  seats: string[];
  /** 14 cups: the first seat's six (0–5) and store (6), then the second's (7–12) and store (13). */
  pits: number[];
  turn: Seat;
  starter: Seat;
  last: number | null;
  /** The last move's extras, to say so: another turn, or a capture. */
  note: "again" | "capture" | null;
  end: { seat: Seat | -1 } | null;
  wins: Wins;
  draws: number;
};

export type MemoryGame = {
  k: "memory";
  seats: string[];
  /** Which picture is under each card (hidden from view until turned over). -1: hidden. */
  deck: number[];
  /** Per card: "." still down, "0" or "1" matched by that seat. */
  found: string;
  /** Cards turned over this turn (one or two). Two that don't match stay up till the next turn starts. */
  up: number[];
  turn: Seat;
  starter: Seat;
  end: { seat: Seat | -1 } | null;
  wins: Wins;
  draws: number;
};

export type CodeTry = { code: number[]; right: number; close: number; by: string };
export type CodesGame = {
  k: "codes";
  setter: string;
  /** The hidden code: four of the six signs (hidden from the guessers). */
  code: number[] | null;
  tries: CodeTry[];
  max: number;
  end: { cracked: boolean; by: string | null } | null;
  turns: string[];
  wins: Wins;
};

export type ChainWord = { by: string; name: string };
export type WordChainGame = {
  k: "wordchain";
  seats: string[];
  words: ChainWord[];
  turn: Seat;
  starter: Seat;
  /** The seat that gave up (the other one won). */
  end: { seat: Seat } | null;
  wins: Wins;
};

export type CategoriesGame = {
  k: "categories";
  seats: string[];
  letter: string;
  cats: string[];
  /** Each seat's answers (the other's hidden until both are in). */
  answers: (string[] | null)[];
  /** Answers struck by the other player (not a real one): "seat:i". */
  struck: string[];
  round: number;
  wins: Wins;
};

export type GridWord = { w: string; place: boolean };
export type WordGridGame = {
  k: "wordgrid";
  seats: string[];
  /** 16 letters, four rows of four ("Q" is "Qu"). */
  grid: string;
  /** Each seat's words (the other's hidden until both are in). */
  words: (GridWord[] | null)[];
  struck: string[];
  round: number;
  seconds: number;
  wins: Wins;
};

export type DiceGame = {
  k: "dice";
  seats: string[];
  dice: number[];
  /** Dice kept from the last roll. */
  held: boolean[];
  rolls: number;
  /** Each seat's scorecard: 13 boxes, null till filled. */
  cards: (number | null)[][];
  turn: Seat;
  starter: Seat;
  end: { seat: Seat | -1 } | null;
  wins: Wins;
  draws: number;
};

export type ClassicState = HangmanGame | DotsGame | CheckersGame | ReversiGame | MancalaGame | MemoryGame | CodesGame | WordChainGame | CategoriesGame | WordGridGame | DiceGame;

export type ClassicMove =
  | { t: "letter"; ch: string }
  | { t: "secret"; text: string; cat: string }
  /** A random word or place, picked by the server (board-play.ts fills `pick`). */
  | { t: "random"; pick?: { text: string; cat: string } | null }
  | { t: "guess"; text: string }
  | { t: "line"; i: number }
  | { t: "shape"; st: string; pick?: string }
  | { t: "move"; from: number; to: number }
  | { t: "cell"; i: number }
  | { t: "code"; code: number[] }
  | { t: "try"; code: number[] }
  /** Word chain: the place said, and (filled by the server) the atlas's name for it, or null. */
  | { t: "say"; text: string; place?: string | null }
  | { t: "answers"; list: string[] }
  | { t: "strike"; seat: number; i: number }
  /** Word grid: the words found, and (filled by the server) which are places. */
  | { t: "words"; words: string[]; places?: boolean[] }
  | { t: "roll"; keep: boolean[] }
  | { t: "score"; cat: number }
  | { t: "giveup" }
  | { t: "again" };

// ---------------------------------------------------------------- shared bits

const bump = (wins: Wins, who: string | undefined) => (who ? { ...wins, [who]: (wins[who] ?? 0) + 1 } : wins);
const other = (s: Seat): Seat => (s === 0 ? 1 : 0);
type Rand = () => number;
const rand = (n: number, r: Rand = Math.random) => Math.floor(r() * n);
/** A repeatable random series from a seed (mulberry32): a game not played yet looks the same every time it's opened. */
function seeded(seed: number): Rand {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
function shuffle<T>(list: T[], r: Rand = Math.random): T[] {
  const out = [...list];
  for (let i = out.length - 1; i > 0; i--) {
    const j = rand(i + 1, r);
    [out[i], out[j]] = [out[j]!, out[i]!];
  }
  return out;
}

/** Takes the empty second seat for this person when `take`, if they aren't seated and it's free. */
function seatOf(seats: string[], me: string, take: boolean): { seats: string[]; seat: Seat | null } {
  const at = seats.indexOf(me);
  if (at === 0 || at === 1) return { seats, seat: at };
  if (take && seats.length < 2) return { seats: [...seats, me], seat: 1 };
  return { seats, seat: null };
}

/** A two-seat turn game: the seat of whoever's moving (taking the second seat on its first turn). */
function myTurnSeat(game: { seats: string[]; turn: Seat }, me: string): { seats: string[]; seat: Seat } {
  const { seats, seat } = seatOf(game.seats, me, game.turn === 1);
  if (seat === null) throw new GameError(seats.length >= 2 ? "Two are already playing this one." : "Wait for your turn.");
  if (seat !== game.turn) throw new GameError("It's not your turn.");
  return { seats, seat };
}

/** Letters only, upper case: how words and places are compared. */
export const lettersOf = (text: string) =>
  text
    .toUpperCase()
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/[^A-Z]/g, "");

/** The next person to pick (Hangman, Code breaker): someone who hasn't had a go lately. */
function nextSetter(turns: string[], current: string, people: string[]) {
  const fresh = people.find((p) => p !== current && !turns.includes(p));
  return fresh ?? people.find((p) => p !== current) ?? current;
}

// ---------------------------------------------------------------- Hangman

export const HANGMAN_MAX = 7;
/** What breaks on the car with each miss (the drawing shows them in order). */
export const HANGMAN_PARTS = ["A flat tire", "Another flat", "The muffler falls off", "A cracked windshield", "The hood pops", "Steam from the radiator", "The bumper drops: towed!"];

function hangmanMove(game: HangmanGame, move: ClassicMove, me: string, people: string[]): HangmanGame {
  if (move.t === "again") {
    if (!game.end) throw new GameError("Finish this one first.");
    const setter = nextSetter(game.turns, game.setter, people);
    return { ...game, setter, secret: null, cat: null, letters: "", misses: 0, end: null, turns: [...game.turns.filter((t) => t !== setter), setter].slice(-8) };
  }
  if (game.end) throw new GameError("This one's over. Play again!");
  if (move.t === "secret" || move.t === "random") {
    if (me !== game.setter) throw new GameError(`It's ${"someone else's"} turn to pick the word.`);
    if (game.secret) throw new GameError("The word's already picked.");
    const text = move.t === "secret" ? move.text : move.pick?.text ?? "";
    const cat = move.t === "secret" ? move.cat : move.pick?.cat ?? "A place";
    const secret = text
      .toUpperCase()
      .normalize("NFD")
      .replace(/[̀-ͯ]/g, "")
      .replace(/[^A-Z '\-.]/g, "")
      .replace(/\s+/g, " ")
      .trim();
    if (lettersOf(secret).length < 3 || secret.length > 30) throw new GameError("Pick a word or place with 3 to 30 letters.");
    return { ...game, secret, cat: String(cat || "").slice(0, 40) || null };
  }
  if (!game.secret) throw new GameError("Waiting for the word.");
  if (me === game.setter) throw new GameError("You picked the word: the others guess.");
  const letters = lettersOf(game.secret);
  if (move.t === "letter") {
    const ch = lettersOf(move.ch).slice(0, 1);
    if (!ch) throw new GameError("Pick a letter.");
    if (game.letters.includes(ch)) throw new GameError("That letter's been tried.");
    const tried = game.letters + ch;
    const misses = game.misses + (letters.includes(ch) ? 0 : 1);
    if ([...letters].every((l) => tried.includes(l))) return { ...game, letters: tried, misses, end: { won: true, by: me }, wins: bump(game.wins, me) };
    if (misses >= game.max) return { ...game, letters: tried, misses, end: { won: false, by: null }, wins: bump(game.wins, game.setter) };
    return { ...game, letters: tried, misses };
  }
  if (move.t === "guess") {
    if (lettersOf(move.text) === letters) return { ...game, letters: game.letters + [...new Set(letters)].filter((l) => !game.letters.includes(l)).join(""), end: { won: true, by: me }, wins: bump(game.wins, me) };
    const misses = game.misses + 1;
    if (misses >= game.max) return { ...game, misses, end: { won: false, by: null }, wins: bump(game.wins, game.setter) };
    return { ...game, misses };
  }
  if (move.t === "giveup") return { ...game, end: { won: false, by: null }, wins: bump(game.wins, game.setter) };
  throw new GameError("That's not a move in this game.");
}

/** The word as the guessers see it: letters not yet guessed as "_". */
export function hangmanShown(secret: string, letters: string) {
  return [...secret].map((ch) => (/[A-Z]/.test(ch) && !letters.includes(ch) ? "_" : ch)).join("");
}

// ---------------------------------------------------------------- Dots and boxes

export const DOTS_SQUARE = 5;

/** The board for a shape: "sq" a square grid, or a state's abbreviation. */
export function dotsBoard(shape: string): { shape: string; w: number; h: number; mask: string } {
  const grid = STATE_GRIDS[shape];
  if (shape !== "sq" && grid) return { shape, w: grid[0], h: grid[1], mask: grid[2] };
  return { shape: "sq", w: DOTS_SQUARE, h: DOTS_SQUARE, mask: "1".repeat(DOTS_SQUARE * DOTS_SQUARE) };
}

/** States big enough on the grid for a good game (a random pick comes from these). */
export const DOTS_STATES = Object.entries(STATE_GRIDS)
  .filter(([, g]) => g[2].replace(/0/g, "").length >= 12)
  .map(([st]) => st)
  .sort();

/** The lines around box (r, c): top, bottom, left, right. */
export function boxLines(w: number, h: number, r: number, c: number): [number, number, number, number] {
  const H = (h + 1) * w;
  return [r * w + c, (r + 1) * w + c, H + r * (w + 1) + c, H + r * (w + 1) + c + 1];
}
/** The boxes a line touches (one or two). */
function lineBoxes(w: number, h: number, i: number): [number, number][] {
  const H = (h + 1) * w;
  if (i < H) {
    const r = Math.floor(i / w);
    const c = i % w;
    return [
      [r - 1, c],
      [r, c],
    ].filter(([rr]) => rr >= 0 && rr < h) as [number, number][];
  }
  const j = i - H;
  const r = Math.floor(j / (w + 1));
  const c = j % (w + 1);
  return [
    [r, c - 1],
    [r, c],
  ].filter(([, cc]) => cc >= 0 && cc < w) as [number, number][];
}
/** Whether a line is part of the board (next to at least one box in it). */
export function dotsLineOn(game: Pick<DotsGame, "w" | "h" | "mask">, i: number) {
  return lineBoxes(game.w, game.h, i).some(([r, c]) => game.mask[r * game.w + c] === "1");
}

function freshDots(shape: string, seats: string[], wins: Wins, draws: number, starter: Seat): DotsGame {
  const b = dotsBoard(shape);
  const lines = (b.h + 1) * b.w + b.h * (b.w + 1);
  return { k: "dots", seats, ...b, lines: "0".repeat(lines), boxes: [...b.mask].map((m) => (m === "1" ? "." : " ")).join(""), turn: starter, starter, last: null, end: null, wins, draws };
}

function dotsMove(game: DotsGame, move: ClassicMove, me: string): DotsGame {
  if (move.t === "again") {
    if (!game.end) throw new GameError("Finish this one first.");
    if (!game.seats.includes(me)) throw new GameError("Only the players can start another.");
    return freshDots(game.shape, game.seats, game.wins, game.draws, other(game.starter));
  }
  if (move.t === "shape") {
    if (game.lines.includes("1") && !game.end) throw new GameError("Pick the board before the first line.");
    if (game.seats.length >= 2 && !game.seats.includes(me)) throw new GameError("Only the players can change the board.");
    const st = move.st === "random" ? move.pick ?? DOTS_STATES[rand(DOTS_STATES.length)]! : move.st;
    if (st !== "sq" && !STATE_GRIDS[st]) throw new GameError("Pick a state.");
    return freshDots(st, game.seats, game.wins, game.draws, game.starter);
  }
  if (move.t !== "line") throw new GameError("That's not a move in this game.");
  if (game.end) throw new GameError("This one's over. Start another!");
  const { seats, seat } = myTurnSeat(game, me);
  const i = Math.round(Number(move.i));
  if (!(i >= 0 && i < game.lines.length) || !dotsLineOn(game, i)) throw new GameError("That's not a line on the board.");
  if (game.lines[i] === "1") throw new GameError("That line's drawn.");
  const lines = game.lines.slice(0, i) + "1" + game.lines.slice(i + 1);
  let boxes = game.boxes;
  let made = 0;
  for (const [r, c] of lineBoxes(game.w, game.h, i)) {
    const b = r * game.w + c;
    if (boxes[b] !== ".") continue;
    if (boxLines(game.w, game.h, r, c).every((l) => lines[l] === "1")) {
      boxes = boxes.slice(0, b) + String(seat) + boxes.slice(b + 1);
      made++;
    }
  }
  if (!boxes.includes(".")) {
    const a = boxes.split("0").length - 1;
    const bb = boxes.split("1").length - 1;
    const win: Seat | -1 = a === bb ? -1 : a > bb ? 0 : 1;
    return { ...game, seats, lines, boxes, last: i, end: { seat: win }, wins: win === -1 ? game.wins : bump(game.wins, seats[win]), draws: game.draws + (win === -1 ? 1 : 0) };
  }
  // A box made: the same player goes again.
  return { ...game, seats, lines, boxes, last: i, turn: made ? seat : other(seat) };
}

// ---------------------------------------------------------------- Checkers

const START_CHECKERS = (() => {
  let cells = "";
  for (let r = 0; r < 8; r++) for (let c = 0; c < 8; c++) cells += (r + c) % 2 === 1 ? (r < 3 ? "b" : r > 4 ? "a" : ".") : ".";
  return cells;
})();

const mineOf = (ch: string, seat: Seat) => (seat === 0 ? ch === "a" || ch === "A" : ch === "b" || ch === "B");
const theirsOf = (ch: string, seat: Seat) => (ch !== "." && !mineOf(ch, seat));

/** Every legal move for a seat: [from, to, jumped square or -1]. Jumps only, when there's one to make. */
export function checkersMoves(cells: string, seat: Seat, chain: number | null = null): [number, number, number][] {
  const steps: [number, number, number][] = [];
  const jumps: [number, number, number][] = [];
  for (let at = 0; at < 64; at++) {
    if (chain !== null && at !== chain) continue;
    const ch = cells[at]!;
    if (!mineOf(ch, seat)) continue;
    const king = ch === "A" || ch === "B";
    const dirs = king ? [-1, 1] : seat === 0 ? [-1] : [1];
    const r = Math.floor(at / 8);
    const c = at % 8;
    for (const dr of dirs)
      for (const dc of [-1, 1]) {
        const r1 = r + dr;
        const c1 = c + dc;
        if (r1 < 0 || r1 > 7 || c1 < 0 || c1 > 7) continue;
        const one = r1 * 8 + c1;
        if (cells[one] === ".") steps.push([at, one, -1]);
        else if (theirsOf(cells[one]!, seat)) {
          const r2 = r1 + dr;
          const c2 = c1 + dc;
          if (r2 < 0 || r2 > 7 || c2 < 0 || c2 > 7) continue;
          const two = r2 * 8 + c2;
          if (cells[two] === ".") jumps.push([at, two, one]);
        }
      }
  }
  return jumps.length ? jumps : chain !== null ? [] : steps;
}

function checkersMove(game: CheckersGame, move: ClassicMove, me: string): CheckersGame {
  if (move.t === "again") {
    if (!game.end) throw new GameError("Finish this one first.");
    if (!game.seats.includes(me)) throw new GameError("Only the players can start another.");
    const starter = other(game.starter);
    return { ...game, cells: START_CHECKERS, turn: starter, starter, chain: null, last: null, end: null };
  }
  if (game.end) throw new GameError("This one's over. Start another!");
  if (move.t === "giveup") {
    const seat = game.seats.indexOf(me);
    if (seat !== 0 && seat !== 1) throw new GameError("Only the players can give up.");
    const win = other(seat as Seat);
    return { ...game, end: { seat: win }, wins: bump(game.wins, game.seats[win]) };
  }
  if (move.t !== "move") throw new GameError("That's not a move in this game.");
  const { seats, seat } = myTurnSeat(game, me);
  const from = Math.round(Number(move.from));
  const to = Math.round(Number(move.to));
  const legal = checkersMoves(game.cells, seat, game.chain).find(([f, t]) => f === from && t === to);
  if (!legal) {
    const any = checkersMoves(game.cells, seat, game.chain);
    throw new GameError(any.some(([, , j]) => j >= 0) ? "You have to jump." : "That piece can't go there.");
  }
  const piece = game.cells[from]!;
  const crowned = (seat === 0 && to < 8) || (seat === 1 && to >= 56);
  const placed = crowned ? piece.toUpperCase() : piece;
  const chars = [...game.cells];
  chars[from] = ".";
  chars[to] = placed;
  if (legal[2] >= 0) chars[legal[2]] = ".";
  const cells = chars.join("");
  // More jumps from where it landed (not if it was just crowned): the same turn goes on.
  const kingedNow = crowned && piece !== placed;
  if (legal[2] >= 0 && !kingedNow && checkersMoves(cells, seat, to).length) return { ...game, seats, cells, chain: to, last: [from, to] };
  const them = other(seat);
  if (!checkersMoves(cells, them).length) return { ...game, seats, cells, chain: null, last: [from, to], end: { seat }, wins: bump(game.wins, seats[seat]) };
  return { ...game, seats, cells, chain: null, last: [from, to], turn: them };
}

// ---------------------------------------------------------------- Reversi

const START_REVERSI = (() => {
  const c = Array(64).fill(".");
  c[27] = "1";
  c[36] = "1";
  c[28] = "0";
  c[35] = "0";
  return c.join("");
})();
const DIRS = [-9, -8, -7, -1, 1, 7, 8, 9];

/** The pieces a move at `at` would turn over (none: not a move). */
export function reversiFlips(cells: string, seat: Seat, at: number): number[] {
  if (cells[at] !== ".") return [];
  const me = String(seat);
  const them = String(other(seat));
  const out: number[] = [];
  for (const d of DIRS) {
    const run: number[] = [];
    let i = at;
    for (;;) {
      const c0 = i % 8;
      i += d;
      if (i < 0 || i >= 64 || Math.abs((i % 8) - c0) > 1) {
        run.length = 0;
        break;
      }
      if (cells[i] === them) run.push(i);
      else {
        if (cells[i] !== me) run.length = 0;
        break;
      }
    }
    out.push(...run);
  }
  return out;
}
export const reversiMoves = (cells: string, seat: Seat) => Array.from({ length: 64 }, (_, i) => i).filter((i) => reversiFlips(cells, seat, i).length > 0);

function reversiMove(game: ReversiGame, move: ClassicMove, me: string): ReversiGame {
  if (move.t === "again") {
    if (!game.end) throw new GameError("Finish this one first.");
    if (!game.seats.includes(me)) throw new GameError("Only the players can start another.");
    const starter = other(game.starter);
    return { ...game, cells: START_REVERSI, turn: starter, starter, last: null, passed: null, end: null };
  }
  if (move.t !== "cell") throw new GameError("That's not a move in this game.");
  if (game.end) throw new GameError("This one's over. Start another!");
  const { seats, seat } = myTurnSeat(game, me);
  const at = Math.round(Number(move.i));
  const flips = at >= 0 && at < 64 ? reversiFlips(game.cells, seat, at) : [];
  if (!flips.length) throw new GameError("That square doesn't turn any pieces over.");
  const chars = [...game.cells];
  for (const i of [at, ...flips]) chars[i] = String(seat);
  const cells = chars.join("");
  const them = other(seat);
  if (reversiMoves(cells, them).length) return { ...game, seats, cells, last: at, turn: them, passed: null };
  if (reversiMoves(cells, seat).length) return { ...game, seats, cells, last: at, turn: seat, passed: them };
  const a = cells.split("0").length - 1;
  const b = cells.split("1").length - 1;
  const win: Seat | -1 = a === b ? -1 : a > b ? 0 : 1;
  return { ...game, seats, cells, last: at, passed: null, end: { seat: win }, wins: win === -1 ? game.wins : bump(game.wins, seats[win]), draws: game.draws + (win === -1 ? 1 : 0) };
}

// ---------------------------------------------------------------- Mancala

const START_PITS = [4, 4, 4, 4, 4, 4, 0, 4, 4, 4, 4, 4, 4, 0];

function mancalaMove(game: MancalaGame, move: ClassicMove, me: string): MancalaGame {
  if (move.t === "again") {
    if (!game.end) throw new GameError("Finish this one first.");
    if (!game.seats.includes(me)) throw new GameError("Only the players can start another.");
    const starter = other(game.starter);
    return { ...game, pits: [...START_PITS], turn: starter, starter, last: null, note: null, end: null };
  }
  if (move.t !== "cell") throw new GameError("That's not a move in this game.");
  if (game.end) throw new GameError("This one's over. Start another!");
  const { seats, seat } = myTurnSeat(game, me);
  const n = Math.round(Number(move.i));
  if (!(n >= 0 && n < 6)) throw new GameError("Pick one of your cups.");
  const start = seat === 0 ? n : 7 + n;
  const pits = [...game.pits];
  let stones = pits[start]!;
  if (!stones) throw new GameError("That cup's empty.");
  pits[start] = 0;
  const myStore = seat === 0 ? 6 : 13;
  const theirStore = seat === 0 ? 13 : 6;
  let at = start;
  while (stones > 0) {
    at = (at + 1) % 14;
    if (at === theirStore) continue;
    pits[at]!++;
    stones--;
  }
  let note: MancalaGame["note"] = null;
  const mySide = seat === 0 ? at >= 0 && at <= 5 : at >= 7 && at <= 12;
  if (mySide && pits[at] === 1 && pits[12 - at]! > 0) {
    pits[myStore]! += pits[at]! + pits[12 - at]!;
    pits[at] = 0;
    pits[12 - at] = 0;
    note = "capture";
  }
  const sideA = pits.slice(0, 6).reduce((a, b) => a + b, 0);
  const sideB = pits.slice(7, 13).reduce((a, b) => a + b, 0);
  if (!sideA || !sideB) {
    pits[6]! += sideA;
    pits[13]! += sideB;
    for (const i of [0, 1, 2, 3, 4, 5, 7, 8, 9, 10, 11, 12]) pits[i] = 0;
    const win: Seat | -1 = pits[6] === pits[13] ? -1 : pits[6]! > pits[13]! ? 0 : 1;
    return { ...game, seats, pits, last: start, note, end: { seat: win }, wins: win === -1 ? game.wins : bump(game.wins, seats[win]), draws: game.draws + (win === -1 ? 1 : 0) };
  }
  if (at === myStore) return { ...game, seats, pits, last: start, note: "again", turn: seat };
  return { ...game, seats, pits, last: start, note, turn: other(seat) };
}

// ---------------------------------------------------------------- Memory match

/** The pictures (src/components/classic-games.tsx draws them). */
export const MEMORY_PICTURES = ["Mountain", "Tent", "Car", "Fuel", "Compass", "Camera", "Coffee", "TreePine", "Fish", "Bird", "Signpost", "Caravan", "Anchor", "Snowflake", "Tractor", "TrainFront"];
export const MEMORY_CARDS = 20;

function freshDeck(r: Rand = Math.random) {
  const pics = shuffle(MEMORY_PICTURES.map((_, i) => i), r).slice(0, MEMORY_CARDS / 2);
  return shuffle([...pics, ...pics], r);
}

function memoryMove(game: MemoryGame, move: ClassicMove, me: string): MemoryGame {
  if (move.t === "again") {
    if (!game.end) throw new GameError("Finish this one first.");
    if (!game.seats.includes(me)) throw new GameError("Only the players can start another.");
    const starter = other(game.starter);
    return { ...game, deck: freshDeck(), found: ".".repeat(MEMORY_CARDS), up: [], turn: starter, starter, end: null };
  }
  if (move.t !== "cell") throw new GameError("That's not a move in this game.");
  if (game.end) throw new GameError("This one's over. Start another!");
  const { seats, seat } = myTurnSeat(game, me);
  const i = Math.round(Number(move.i));
  if (!(i >= 0 && i < MEMORY_CARDS) || game.found[i] !== ".") throw new GameError("Pick a card that's still face down.");
  // Two left up from the turn before: they go back down as this turn starts.
  const up = game.up.length >= 2 ? [] : game.up;
  if (up.includes(i)) throw new GameError("That one's already turned over.");
  const now = [...up, i];
  if (now.length < 2) return { ...game, seats, up: now };
  const [a, b] = now as [number, number];
  if (game.deck[a] === game.deck[b]) {
    const chars = [...game.found];
    chars[a] = String(seat);
    chars[b] = String(seat);
    const found = chars.join("");
    if (!found.includes(".")) {
      const x = found.split("0").length - 1;
      const y = found.split("1").length - 1;
      const win: Seat | -1 = x === y ? -1 : x > y ? 0 : 1;
      return { ...game, seats, found, up: [], end: { seat: win }, wins: win === -1 ? game.wins : bump(game.wins, seats[win]), draws: game.draws + (win === -1 ? 1 : 0) };
    }
    // A pair: go again.
    return { ...game, seats, found, up: [] };
  }
  return { ...game, seats, up: now, turn: other(seat) };
}

// ---------------------------------------------------------------- Code breaker

export const CODE_SIGNS = ["Stop", "Yield", "Deer crossing", "Curve", "Gas", "Camping"];
export const CODE_LENGTH = 4;
export const CODE_TRIES = 10;

/** How close a guess is: right sign in the right spot, and right sign in the wrong spot. */
export function codeScore(code: number[], guess: number[]) {
  let right = 0;
  const restA: number[] = [];
  const restB: number[] = [];
  code.forEach((c, i) => {
    if (guess[i] === c) right++;
    else {
      restA.push(c);
      restB.push(guess[i]!);
    }
  });
  let close = 0;
  for (const g of restB) {
    const at = restA.indexOf(g);
    if (at >= 0) {
      close++;
      restA.splice(at, 1);
    }
  }
  return { right, close };
}
const cleanCode = (code: unknown) => {
  const list = Array.isArray(code) ? code.map((n) => Math.round(Number(n))) : [];
  if (list.length !== CODE_LENGTH || list.some((n) => !(n >= 0 && n < CODE_SIGNS.length))) throw new GameError(`Pick ${CODE_LENGTH} signs.`);
  return list;
};

function codesMove(game: CodesGame, move: ClassicMove, me: string, people: string[]): CodesGame {
  if (move.t === "again") {
    if (!game.end) throw new GameError("Finish this one first.");
    const setter = nextSetter(game.turns, game.setter, people);
    return { ...game, setter, code: null, tries: [], end: null, turns: [...game.turns.filter((t) => t !== setter), setter].slice(-8) };
  }
  if (game.end) throw new GameError("This one's over. Play again!");
  if (move.t === "code" || move.t === "random") {
    if (me !== game.setter) throw new GameError("It's someone else's turn to set the code.");
    if (game.code) throw new GameError("The code's already set.");
    const code = move.t === "code" ? cleanCode(move.code) : Array.from({ length: CODE_LENGTH }, () => rand(CODE_SIGNS.length));
    return { ...game, code };
  }
  if (move.t === "try") {
    if (!game.code) throw new GameError("Waiting for the code.");
    if (me === game.setter) throw new GameError("You set the code: the others guess.");
    const code = cleanCode(move.code);
    const score = codeScore(game.code, code);
    const tries = [...game.tries, { code, ...score, by: me }];
    if (score.right === CODE_LENGTH) return { ...game, tries, end: { cracked: true, by: me }, wins: bump(game.wins, me) };
    if (tries.length >= game.max) return { ...game, tries, end: { cracked: false, by: null }, wins: bump(game.wins, game.setter) };
    return { ...game, tries };
  }
  if (move.t === "giveup") {
    if (me === game.setter) throw new GameError("You set the code.");
    return { ...game, end: { cracked: false, by: null }, wins: bump(game.wins, game.setter) };
  }
  throw new GameError("That's not a move in this game.");
}

// ---------------------------------------------------------------- Word chain

/** The letter the next place has to start with (the last letter of the one before), or "" for any. */
export function chainLetter(game: WordChainGame) {
  const last = game.words.at(-1);
  return last ? lettersOf(last.name).slice(-1) : "";
}

function chainMove(game: WordChainGame, move: ClassicMove, me: string): WordChainGame {
  if (move.t === "again") {
    if (!game.end) throw new GameError("Finish this one first.");
    if (!game.seats.includes(me)) throw new GameError("Only the players can start another.");
    const starter = other(game.starter);
    return { ...game, words: [], turn: starter, starter, end: null };
  }
  if (game.end) throw new GameError("This one's over. Start another!");
  if (move.t === "giveup") {
    const seat = game.seats.indexOf(me);
    if (seat !== 0 && seat !== 1) throw new GameError("Only the players can give up.");
    const win = other(seat as Seat);
    return { ...game, end: { seat: seat as Seat }, wins: bump(game.wins, game.seats[win]) };
  }
  if (move.t !== "say") throw new GameError("That's not a move in this game.");
  const { seats, seat } = myTurnSeat(game, me);
  const name = move.place;
  if (!name) throw new GameError(`“${String(move.text).slice(0, 40)}” isn't a state, county, city or town in the atlas.`);
  const need = chainLetter(game);
  const key = lettersOf(name);
  if (need && key[0] !== need) throw new GameError(`It has to start with ${need}.`);
  if (game.words.some((w) => lettersOf(w.name) === key)) throw new GameError(`${name}'s been said.`);
  return { ...game, seats, words: [...game.words, { by: me, name }], turn: other(seat) };
}

// ---------------------------------------------------------------- Categories

export const CATEGORY_DECK = [
  "A town or city",
  "A state",
  "A road trip snack",
  "Something in a glove box",
  "A national park",
  "A diner food",
  "An animal you might see from the road",
  "A car make or model",
  "A band or singer",
  "A movie",
  "A TV show",
  "Something at a gas station",
  "A river or lake",
  "A sport",
  "A board or card game",
  "Something you'd pack",
  "A breakfast food",
  "A kind of tree",
  "A job",
  "A famous American",
  "A pizza topping",
  "Something cold",
  "A souvenir",
  "A thing at a campsite",
  "A color",
  "A fruit or vegetable",
  "A bird",
  "Something with wheels",
  "A holiday",
  "A brand",
  "A dessert",
  "A body of water",
  "A tool",
  "A cryptid or monster",
  "A kind of shoe",
  "Something in the sky",
];
const LETTERS = "ABCDEFGHIJKLMNOPRSTW";
export const CATEGORY_COUNT = 5;

function freshCategories(r: Rand = Math.random): Pick<CategoriesGame, "letter" | "cats" | "answers" | "struck"> {
  return { letter: LETTERS[rand(LETTERS.length, r)]!, cats: shuffle(CATEGORY_DECK, r).slice(0, CATEGORY_COUNT), answers: [null, null], struck: [] };
}

/** Each seat's points: an answer counts when it starts with the letter, isn't struck, and isn't the same as the other's. */
export function categoryScores(game: Pick<CategoriesGame, "letter" | "answers" | "struck">) {
  const [a, b] = game.answers;
  return [0, 1].map((s) => {
    const mine = game.answers[s] ?? [];
    const theirs = (s === 0 ? b : a) ?? [];
    return mine.filter((ans, i) => {
      const key = lettersOf(ans);
      return key.startsWith(game.letter) && !game.struck.includes(`${s}:${i}`) && key !== lettersOf(theirs[i] ?? "");
    }).length;
  });
}

function categoriesMove(game: CategoriesGame, move: ClassicMove, me: string): CategoriesGame {
  const both = Boolean(game.answers[0] && game.answers[1]);
  if (move.t === "again") {
    if (!both) throw new GameError("Finish this round first.");
    if (!game.seats.includes(me)) throw new GameError("Only the players can start another.");
    return { ...game, ...freshCategories(), round: game.round + 1 };
  }
  if (move.t === "answers") {
    const { seats, seat } = seatOf(game.seats, me, true);
    if (seat === null) throw new GameError("Two are already playing this one.");
    if (game.answers[seat]) throw new GameError("Your answers are in.");
    const list = Array.from({ length: CATEGORY_COUNT }, (_, i) => String((Array.isArray(move.list) ? move.list[i] : "") ?? "").trim().slice(0, 40));
    const answers = game.answers.map((x, n) => (n === seat ? list : x));
    let next: CategoriesGame = { ...game, seats, answers };
    if (answers[0] && answers[1]) next = { ...next, wins: scoreWins(next) };
    return next;
  }
  if (move.t === "strike") {
    if (!both) throw new GameError("Wait till both are in.");
    const seat = game.seats.indexOf(me);
    if (seat !== 0 && seat !== 1) throw new GameError("Only the players can strike an answer.");
    const target = Math.round(Number(move.seat));
    const i = Math.round(Number(move.i));
    if (target === seat || !(target === 0 || target === 1) || !(i >= 0 && i < CATEGORY_COUNT)) throw new GameError("Strike one of their answers.");
    const key = `${target}:${i}`;
    const struck = game.struck.includes(key) ? game.struck.filter((k) => k !== key) : [...game.struck, key];
    // The round's win goes to whoever's ahead now.
    return { ...game, struck, wins: rescore(game, { ...game, struck }) };
  }
  throw new GameError("That's not a move in this game.");
}

/** The round's win, added once both answers are in. */
function scoreWins(game: CategoriesGame): Wins {
  const [a, b] = categoryScores(game);
  return a === b ? game.wins : bump(game.wins, game.seats[a! > b! ? 0 : 1]);
}
/** A strike can change who won the round: take the old result back off and add the new one. */
function rescore(before: CategoriesGame, after: CategoriesGame): Wins {
  const [a0, b0] = categoryScores(before);
  let wins = { ...before.wins };
  if (a0 !== b0) {
    const who = before.seats[a0! > b0! ? 0 : 1]!;
    wins = { ...wins, [who]: Math.max(0, (wins[who] ?? 0) - 1) };
  }
  const [a1, b1] = categoryScores(after);
  return a1 === b1 ? wins : bump(wins, after.seats[a1! > b1! ? 0 : 1]);
}

// ---------------------------------------------------------------- Word grid

/** The classic sixteen letter cubes. */
const CUBES = ["AAEEGN", "ABBJOO", "ACHOPS", "AFFKPS", "AOOTTW", "CIMOTU", "DEILRX", "DELRVY", "DISTTY", "EEGHNW", "EEINSU", "EHRTVW", "EIOSST", "ELRTTY", "HIMNUQ", "HLNNRZ"];
export const GRID_SECONDS = 120;

function freshGrid(r: Rand = Math.random) {
  return shuffle(CUBES, r)
    .map((cube) => cube[rand(6, r)]!)
    .join("");
}

/** Whether a word can be traced on the grid (each cube once, neighbors touching; Q is Qu). */
export function onGrid(grid: string, word: string) {
  const w = word.toUpperCase().replace(/QU/g, "Q");
  const used = new Set<number>();
  const from = (at: number, k: number): boolean => {
    if (grid[at] !== w[k]) return false;
    if (k === w.length - 1) return true;
    used.add(at);
    const r = Math.floor(at / 4);
    const c = at % 4;
    for (let dr = -1; dr <= 1; dr++)
      for (let dc = -1; dc <= 1; dc++) {
        const rr = r + dr;
        const cc = c + dc;
        const next = rr * 4 + cc;
        if ((dr || dc) && rr >= 0 && rr < 4 && cc >= 0 && cc < 4 && !used.has(next) && from(next, k + 1)) return true;
      }
    used.delete(at);
    return false;
  };
  return w.length >= 2 && [...Array(16).keys()].some((at) => from(at, 0));
}
/** Points for a word by its length; a place name counts double. */
export function gridPoints(word: string, place: boolean) {
  const n = word.length;
  const base = n < 3 ? 0 : n <= 4 ? 1 : n === 5 ? 2 : n === 6 ? 3 : n === 7 ? 5 : 11;
  return place ? base * 2 : base;
}
/** Each seat's total: words both found don't count, nor struck ones. */
export function gridScores(game: Pick<WordGridGame, "words" | "struck">) {
  const sets = game.words.map((list) => new Set((list ?? []).map((x) => x.w)));
  return [0, 1].map((s) =>
    (game.words[s] ?? []).reduce((sum, x, i) => (sets[s === 0 ? 1 : 0]!.has(x.w) || game.struck.includes(`${s}:${i}`) ? sum : sum + gridPoints(x.w, x.place)), 0),
  );
}

function gridMove(game: WordGridGame, move: ClassicMove, me: string): WordGridGame {
  const both = Boolean(game.words[0] && game.words[1]);
  if (move.t === "again") {
    if (!both) throw new GameError("Finish this round first.");
    if (!game.seats.includes(me)) throw new GameError("Only the players can start another.");
    return { ...game, grid: freshGrid(), words: [null, null], struck: [], round: game.round + 1 };
  }
  if (move.t === "words") {
    const { seats, seat } = seatOf(game.seats, me, true);
    if (seat === null) throw new GameError("Two are already playing this one.");
    if (game.words[seat]) throw new GameError("Your words are in.");
    const seen = new Set<string>();
    const list: GridWord[] = [];
    (Array.isArray(move.words) ? move.words : []).slice(0, 200).forEach((raw, i) => {
      const w = lettersOf(String(raw ?? ""));
      if (w.length < 3 || w.length > 16 || seen.has(w) || !onGrid(game.grid, w)) return;
      seen.add(w);
      list.push({ w, place: Boolean(move.places?.[i]) });
    });
    const words = game.words.map((x, n) => (n === seat ? list : x));
    let next: WordGridGame = { ...game, seats, words };
    if (words[0] && words[1]) {
      const [a, b] = gridScores(next);
      if (a !== b) next = { ...next, wins: bump(game.wins, seats[a! > b! ? 0 : 1]) };
    }
    return next;
  }
  if (move.t === "strike") {
    if (!both) throw new GameError("Wait till both are in.");
    const seat = game.seats.indexOf(me);
    const target = Math.round(Number(move.seat));
    const i = Math.round(Number(move.i));
    if ((seat !== 0 && seat !== 1) || target === seat || !(target === 0 || target === 1) || !(i >= 0 && i < (game.words[target]?.length ?? 0))) throw new GameError("Strike one of their words.");
    const key = `${target}:${i}`;
    const struck = game.struck.includes(key) ? game.struck.filter((k) => k !== key) : [...game.struck, key];
    const [a0, b0] = gridScores(game);
    let wins = { ...game.wins };
    if (a0 !== b0) {
      const who = game.seats[a0! > b0! ? 0 : 1]!;
      wins = { ...wins, [who]: Math.max(0, (wins[who] ?? 0) - 1) };
    }
    const [a1, b1] = gridScores({ ...game, struck });
    return { ...game, struck, wins: a1 === b1 ? wins : bump(wins, game.seats[a1! > b1! ? 0 : 1]) };
  }
  throw new GameError("That's not a move in this game.");
}

// ---------------------------------------------------------------- Road dice

export const DICE_BOXES = ["Ones", "Twos", "Threes", "Fours", "Fives", "Sixes", "Three alike", "Four alike", "Full house", "Small straight", "Large straight", "Road dice", "Chance"];
export const UPPER_BONUS = 35;

/** What these dice would score in a box. */
export function diceScore(dice: number[], box: number) {
  const counts = [0, 0, 0, 0, 0, 0, 0];
  for (const d of dice) counts[d]!++;
  const sum = dice.reduce((a, b) => a + b, 0);
  const most = Math.max(...counts);
  const run = (n: number) => [1, 2, 3, 4, 5, 6].some((start) => Array.from({ length: n }, (_, k) => start + k).every((v) => v <= 6 && counts[v]! > 0));
  if (box < 6) return counts[box + 1]! * (box + 1);
  switch (box) {
    case 6:
      return most >= 3 ? sum : 0;
    case 7:
      return most >= 4 ? sum : 0;
    case 8:
      return counts.includes(3) && counts.includes(2) ? 25 : 0;
    case 9:
      return run(4) ? 30 : 0;
    case 10:
      return run(5) ? 40 : 0;
    case 11:
      return most === 5 ? 50 : 0;
    default:
      return sum;
  }
}
/** A scorecard's total (with the bonus for 63 or more in the top half). */
export function diceTotal(card: (number | null)[]) {
  const upper = card.slice(0, 6).reduce<number>((a, b) => a + (b ?? 0), 0);
  return card.reduce<number>((a, b) => a + (b ?? 0), 0) + (upper >= 63 ? UPPER_BONUS : 0);
}

function diceMove(game: DiceGame, move: ClassicMove, me: string): DiceGame {
  if (move.t === "again") {
    if (!game.end) throw new GameError("Finish this one first.");
    if (!game.seats.includes(me)) throw new GameError("Only the players can start another.");
    const starter = other(game.starter);
    return { ...game, dice: [1, 1, 1, 1, 1], held: [false, false, false, false, false], rolls: 0, cards: [Array(13).fill(null), Array(13).fill(null)], turn: starter, starter, end: null };
  }
  if (game.end) throw new GameError("This one's over. Start another!");
  const { seats, seat } = myTurnSeat(game, me);
  if (move.t === "roll") {
    if (game.rolls >= 3) throw new GameError("That's three rolls: pick a box to score.");
    const held = game.rolls === 0 ? [false, false, false, false, false] : Array.from({ length: 5 }, (_, i) => Boolean(move.keep?.[i]));
    const dice = game.dice.map((d, i) => (held[i] ? d : 1 + rand(6)));
    return { ...game, seats, dice, held, rolls: game.rolls + 1 };
  }
  if (move.t === "score") {
    if (!game.rolls) throw new GameError("Roll first.");
    const box = Math.round(Number(move.cat));
    const card = game.cards[seat]!;
    if (!(box >= 0 && box < 13) || card[box] !== null) throw new GameError("Pick an empty box.");
    const cards = game.cards.map((c, n) => (n === seat ? c.map((v, i) => (i === box ? diceScore(game.dice, box) : v)) : c));
    const done = cards.every((c) => c.every((v) => v !== null));
    const reset = { dice: game.dice, held: [false, false, false, false, false], rolls: 0 };
    if (done) {
      const a = diceTotal(cards[0]!);
      const b = diceTotal(cards[1]!);
      const win: Seat | -1 = a === b ? -1 : a > b ? 0 : 1;
      return { ...game, seats, cards, ...reset, end: { seat: win }, wins: win === -1 ? game.wins : bump(game.wins, seats[win]), draws: game.draws + (win === -1 ? 1 : 0) };
    }
    // The other player takes their turn (if they're not seated yet, whoever comes next).
    const them = other(seat);
    const theirsFull = cards[them]!.every((v) => v !== null);
    return { ...game, seats, cards, ...reset, turn: theirsFull ? seat : them };
  }
  throw new GameError("That's not a move in this game.");
}

// ---------------------------------------------------------------- the hooks game-rules.ts calls

/** A new game. `seed`: the same one each time for the same seed (board-play.ts uses the board's id). */
export function newClassic(kind: ClassicKind, owner: string, seed = Date.now()): ClassicState {
  const r = seeded(seed);
  const pair = { seats: [owner], turn: 0 as Seat, starter: 0 as Seat, wins: {} };
  switch (kind) {
    case "hangman":
      return { k: "hangman", setter: owner, secret: null, cat: null, letters: "", misses: 0, max: HANGMAN_MAX, end: null, turns: [owner], wins: {} };
    case "dots":
      return freshDots("sq", [owner], {}, 0, 0);
    case "checkers":
      return { k: "checkers", ...pair, cells: START_CHECKERS, chain: null, last: null, end: null };
    case "reversi":
      return { k: "reversi", ...pair, cells: START_REVERSI, last: null, passed: null, end: null, draws: 0 };
    case "mancala":
      return { k: "mancala", ...pair, pits: [...START_PITS], last: null, note: null, end: null, draws: 0 };
    case "memory":
      return { k: "memory", ...pair, deck: freshDeck(r), found: ".".repeat(MEMORY_CARDS), up: [], end: null, draws: 0 };
    case "codes":
      return { k: "codes", setter: owner, code: null, tries: [], max: CODE_TRIES, end: null, turns: [owner], wins: {} };
    case "wordchain":
      return { k: "wordchain", ...pair, words: [], end: null };
    case "categories":
      return { k: "categories", seats: [owner], ...freshCategories(r), round: 1, wins: {} };
    case "wordgrid":
      return { k: "wordgrid", seats: [owner], grid: freshGrid(r), words: [null, null], struck: [], round: 1, seconds: GRID_SECONDS, wins: {} };
    case "dice":
      return { k: "dice", ...pair, dice: [1, 1, 1, 1, 1], held: [false, false, false, false, false], rolls: 0, cards: [Array(13).fill(null), Array(13).fill(null)], end: null, draws: 0 };
  }
}

export function classicMove(state: ClassicState, move: ClassicMove, me: string, people: string[]): ClassicState {
  switch (state.k) {
    case "hangman":
      return hangmanMove(state, move, me, people);
    case "dots":
      return dotsMove(state, move, me);
    case "checkers":
      return checkersMove(state, move, me);
    case "reversi":
      return reversiMove(state, move, me);
    case "mancala":
      return mancalaMove(state, move, me);
    case "memory":
      return memoryMove(state, move, me);
    case "codes":
      return codesMove(state, move, me, people);
    case "wordchain":
      return chainMove(state, move, me);
    case "categories":
      return categoriesMove(state, move, me);
    case "wordgrid":
      return gridMove(state, move, me);
    case "dice":
      return diceMove(state, move, me);
  }
}

/** The game as this person may see it: the secrets of others left out. */
export function classicView(state: ClassicState, me: string): ClassicState {
  switch (state.k) {
    case "hangman":
      return state.end || state.setter === me || !state.secret ? state : { ...state, secret: hangmanShown(state.secret, state.letters) };
    case "memory":
      return { ...state, deck: state.deck.map((pic, i) => (state.found[i] !== "." || state.up.includes(i) ? pic : -1)) };
    case "codes":
      return state.end || state.setter === me || !state.code ? state : { ...state, code: state.code.map(() => -1) };
    case "categories": {
      if (state.answers[0] && state.answers[1]) return state;
      const seat = state.seats.indexOf(me);
      return { ...state, answers: state.answers.map((a, n) => (n === seat || !a ? a : a.map(() => ""))) };
    }
    case "wordgrid": {
      if (state.words[0] && state.words[1]) return state;
      const seat = state.seats.indexOf(me);
      return { ...state, words: state.words.map((w, n) => (n === seat || !w ? w : w.map(() => ({ w: "", place: false })))) };
    }
    default:
      return state;
  }
}

/** Whose move it is, if it's one person's. */
export function classicWaiting(state: ClassicState): string[] {
  switch (state.k) {
    case "hangman":
    case "codes":
      if (state.end) return [];
      return (state.k === "hangman" ? state.secret : state.code) ? [] : [state.setter];
    case "categories":
      return state.answers[0] && state.answers[1] ? [] : state.seats.filter((who, n) => who && !state.answers[n]);
    case "wordgrid":
      return state.words[0] && state.words[1] ? [] : state.seats.filter((who, n) => who && !state.words[n]);
    default:
      return state.end ? [] : [state.seats[state.turn] ?? ""].filter(Boolean);
  }
}

/** The chat's "your turn" chip for this game, or null. */
export function classicMyTurn(state: ClassicState, me: string): string | null {
  switch (state.k) {
    case "hangman":
      if (state.end) return null;
      if (!state.secret) return state.setter === me ? "Your turn to pick a word" : null;
      return state.setter === me ? null : "Guess a letter";
    case "codes":
      if (state.end) return null;
      if (!state.code) return state.setter === me ? "Your turn to set a code" : null;
      return state.setter === me ? null : "Crack the code";
    case "categories": {
      const seat = state.seats.indexOf(me);
      if (state.answers[0] && state.answers[1]) return null;
      return (seat >= 0 && !state.answers[seat]) || (seat < 0 && state.seats.length < 2 && state.answers[0]) ? "Your answers" : null;
    }
    case "wordgrid": {
      const seat = state.seats.indexOf(me);
      if (state.words[0] && state.words[1]) return null;
      return (seat >= 0 && !state.words[seat]) || (seat < 0 && state.seats.length < 2 && state.words[0]) ? "Your turn to find words" : null;
    }
    default:
      return classicWaiting(state).includes(me) || (!state.end && state.turn === 1 && state.seats.length < 2 && state.seats[0] !== me) ? "Your turn" : null;
  }
}

/** One line for the boards list and the chat list. */
export function classicLine(state: ClassicState, name: (id: string) => string): string {
  const turnLine = (s: { seats: string[]; turn: Seat }) => {
    const who = s.seats[s.turn];
    return !who ? "Waiting for a second player" : name(who) === "You" ? "Your turn" : `${name(who)}'s turn`;
  };
  const endLine = (s: { seats: string[]; end: { seat: Seat | -1 } | null }) => (s.end && s.end.seat !== -1 ? `${name(s.seats[s.end.seat] ?? "")} won` : "A draw");
  switch (state.k) {
    case "hangman":
      if (state.end) return state.end.won ? `${name(state.end.by ?? "")} got it` : "The car got towed";
      return state.secret ? `${state.misses} of ${state.max} misses` : `${name(state.setter)} is picking a word`;
    case "codes":
      if (state.end) return state.end.cracked ? `${name(state.end.by ?? "")} cracked it in ${state.tries.length}` : "Nobody cracked it";
      return state.code ? `${state.tries.length} of ${state.max} tries` : `${name(state.setter)} is setting a code`;
    case "dots":
      return state.end ? endLine(state) : `${state.shape === "sq" ? "" : `${state.shape}: `}${turnLine(state)}`;
    case "checkers":
      return state.end ? `${name(state.seats[state.end.seat] ?? "")} won` : turnLine(state);
    case "reversi":
    case "mancala":
    case "memory":
    case "dice":
      return state.end ? endLine(state) : turnLine(state);
    case "wordchain":
      if (state.end) return `${name(state.seats[other(state.end.seat)] ?? "")} won, ${state.words.length} places in`;
      return state.words.length ? `${state.words.length} places · ${turnLine(state)}` : turnLine(state);
    case "categories": {
      if (!(state.answers[0] && state.answers[1])) return `Letter ${state.letter}: ${state.answers.filter(Boolean).length} of 2 in`;
      const [a, b] = categoryScores(state);
      return a === b ? `Letter ${state.letter}: a tie` : `${name(state.seats[a! > b! ? 0 : 1] ?? "")} won letter ${state.letter}`;
    }
    case "wordgrid": {
      if (!(state.words[0] && state.words[1])) return `Round ${state.round}: ${state.words.filter(Boolean).length} of 2 in`;
      const [a, b] = gridScores(state);
      return a === b ? `Round ${state.round}: a tie` : `${name(state.seats[a! > b! ? 0 : 1] ?? "")} won round ${state.round}`;
    }
  }
}

export const CLASSIC_NAMES: Record<ClassicKind, string> = {
  hangman: "hangman",
  dots: "dots and boxes",
  checkers: "checkers",
  reversi: "reversi",
  mancala: "mancala",
  memory: "memory match",
  codes: "code breaker",
  wordchain: "word chain",
  categories: "categories",
  wordgrid: "the word grid",
  dice: "road dice",
};

/** Notifications for a move: whose turn it is now, or how it ended (once each, by key). */
export function classicNudges(before: ClassicState, after: ClassicState, mover: string, name: (id: string) => string, people: string[]): { to: string; body: string; key: string }[] {
  const out: { to: string; body: string; key: string }[] = [];
  const label = CLASSIC_NAMES[after.k];
  const moverName = name(mover);
  const others = people.filter((p) => p !== mover);
  const tell = (to: string | undefined, body: string, key: string) => {
    if (to && to !== mover && people.includes(to)) out.push({ to, body, key });
  };
  const everyone = (body: string, key: string) => others.forEach((o) => tell(o, body, key));
  const round = JSON.stringify(after.wins).length + ("draws" in after ? after.draws : 0);
  const ended = "end" in after && after.end && !("end" in before && before.end);
  const restarted = "end" in before && before.end && "end" in after && !after.end;
  if (after.k === "hangman" || after.k === "codes") {
    const b = before as HangmanGame | CodesGame;
    const had = b.k === "hangman" ? b.secret : b.code;
    const has = after.k === "hangman" ? after.secret : after.code;
    if (has && !had) everyone(after.k === "hangman" ? `${moverName} picked a ${after.cat?.replace(/^(A|An) /, "").toLowerCase() ?? "word"} for hangman. Start guessing!` : `${moverName} set a code. Crack it!`, `set:${round}`);
    else if (ended) everyone(`${label.charAt(0).toUpperCase()}${label.slice(1)}'s over: ${classicLine(after, (id) => (id === mover ? moverName : name(id)))}.`, `end:${round}`);
    else if (restarted) tell(after.setter, after.k === "hangman" ? "Your turn to pick a word in hangman." : "Your turn to set a code.", `again:${round}`);
    return out;
  }
  if (after.k === "categories" || after.k === "wordgrid") {
    const was = (after.k === "categories" ? (before as CategoriesGame).answers : (before as WordGridGame).words).filter(Boolean).length;
    const now = (after.k === "categories" ? after.answers : after.words).filter(Boolean).length;
    if (now === 1 && was === 0) everyone(after.k === "categories" ? `${moverName}'s answers are in for letter ${after.letter}. Your turn!` : `${moverName} found their words in the word grid. Your turn!`, `in:${after.round}`);
    else if (now === 2 && was === 1) everyone(`Both in: ${classicLine(after, (id) => (id === mover ? moverName : name(id)))}.`, `both:${after.round}`);
    return out;
  }
  if (ended) everyone(`${classicLine(after, (id) => (id === mover ? moverName : name(id)))} in ${label}.`, `end:${round}`);
  else if (restarted) everyone(`${moverName} started another game of ${label}.`, `again:${round}`);
  else if ("turn" in after && "turn" in before && after.turn !== before.turn) tell(after.seats[after.turn] ?? others[0], `Your turn in ${label}.`, `turn:${round}:${JSON.stringify(after).length}`);
  return out;
}
