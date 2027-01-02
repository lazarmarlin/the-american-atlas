/**
 * Chat games: the rules, shared by the phone (to draw the board) and the
 * server (which checks every move and keeps secrets: the hidden pin, the
 * twenty-questions answer, a duel pick before both are in). A game is a board
 * (boards.ts); its state lives in board_play (board-play.ts), and the same
 * board plays inside the chat it was sent to (chat-games.tsx).
 */
import { DRAW_WORDS, WYR_ANY, WYR_ROAD } from "@/lib/game-decks";
import { TALES, taleBlanks } from "@/lib/madlibs";
import {
  CLASSIC_KINDS,
  CLASSIC_NAMES,
  classicLine,
  classicMove,
  classicMyTurn,
  classicNudges,
  classicView,
  classicWaiting,
  isClassicKind,
  newClassic,
  type ClassicKind,
  type ClassicMove,
  type ClassicState,
} from "@/lib/classic-games";

import { newSightingsBoard, sightingsLine, sightingsMove, sightingsMyTurn, sightingsNudges, sightingsView, sightingsWaiting, type SightingsBoard, type SightingsMove } from "@/lib/sightings/game";

export type GameKind = "ttt" | "four" | "duel" | "hotcold" | "twenty" | "wyrroad" | "wyr" | "roadtrivia" | "draw" | "ships" | "madlibs" | "quiz" | "sightings" | ClassicKind;
export const GAME_KINDS: GameKind[] = ["ttt", "four", "duel", "hotcold", "twenty", "wyrroad", "wyr", "roadtrivia", "draw", "ships", "madlibs", "quiz", "sightings", ...CLASSIC_KINDS];
export const isGameKind = (kind: string): kind is GameKind => (GAME_KINDS as string[]).includes(kind);

/** A tally of wins by person, kept across rematches. */
type Wins = Record<string, number>;

export type GridGame = {
  k: "ttt" | "four";
  /** Who's playing: the board's maker first; the second seat goes to whoever moves first. */
  seats: string[];
  /** One character a cell: "." empty, "0" or "1" for a seat. Four in a row: 7 across, 6 down, top row first. */
  cells: string;
  turn: 0 | 1;
  starter: 0 | 1;
  /** The cell just played (to draw it landing). */
  last: number | null;
  /** The winning seat (-1 a draw) and the cells in the line. */
  end: { seat: 0 | 1 | -1; line: number[] } | null;
  wins: Wins;
  draws: number;
};

export type DuelPick = "bigfoot" | "ufo" | "jackalope";
export type DuelGame = {
  k: "duel";
  seats: string[];
  /** This round's picks, by seat (each hidden from the other until both are in). */
  picks: (DuelPick | null)[];
  /** Rounds so far: the picks and who took it (-1 a tie). */
  rounds: { a: DuelPick; b: DuelPick; w: 0 | 1 | -1 }[];
  /** First to this many rounds wins the match. */
  to: number;
  end: { seat: 0 | 1 } | null;
  wins: Wins;
};

export type Heat = "found" | "fire" | "hot" | "warm" | "cool" | "cold" | "freezing";
export type MapSpot = { x: number; y: number; st: string };
export type HotColdGame = {
  k: "hotcold";
  seats: string[];
  /** Which seat hides the pin this round. */
  hider: 0 | 1;
  /** The hidden pin (only the hider sees it, until the round's over). */
  pin: MapSpot | null;
  /** The seeker's taps: how hot, and warmer or colder than the tap before. Miles show once it's over. */
  guesses: (MapSpot & { heat: Heat; trend: "warmer" | "colder" | "same" | null; mi?: number })[];
  max: number;
  end: { found: boolean } | null;
  wins: Wins;
};

export type TwentyAnswer = "yes" | "no" | "sort of" | "dunno" | "right" | "wrong";
export type TwentyGame = {
  k: "twenty";
  /** Who's thinking of the thing. Everyone else in the chat asks. */
  picker: string;
  /** The thing (only the picker sees it, until it's guessed or the questions run out). */
  secret: string | null;
  /** What kind of thing it is, said up front ("An animal"). */
  cat: string | null;
  qs: { by: string; q: string; guess: boolean; a: TwentyAnswer | null }[];
  max: number;
  end: { by: string | null } | null;
  /** Everyone who's been the picker, in turn, so the next round goes to someone new. */
  turns: string[];
  wins: Wins;
};

export type WyrGame = {
  k: "wyrroad" | "wyr";
  /** Where in the shuffled deck we are, and the shuffle. */
  n: number;
  seed: number;
  /** This question's picks by person (you see the others' once you've picked). */
  picks: Record<string, 0 | 1>;
  /** The last few questions and how everyone went. */
  past: { q: number; picks: Record<string, 0 | 1> }[];
};

/**
 * A trivia question. Choices are words, or "@<user id>" for a person and "@all" for everyone
 * (drawn as names on each phone). `a`: the right choice (hidden till you've answered).
 */
export type TriviaQ = { q: string; choices: string[]; a: number; about?: "you" | "road" };
/** General trivia's topics (QUIZ_TOPICS) and how hard. */
export type QuizLevel = "any" | "easy" | "medium" | "hard";
export type TriviaGame = {
  /** roadtrivia: about the road and your own trips. quiz: general trivia, from a big bank of questions (quiz.server.ts). */
  k: "roadtrivia" | "quiz";
  /** General trivia: the topic picked (null: still picking), how hard, and the questions it's had (so they don't come round again). */
  topic?: string | null;
  level?: QuizLevel;
  seen?: number[];
  /** This round's questions (made by the server from where everyone's been: road-trivia.server.ts). */
  qs: TriviaQ[];
  n: number;
  /** This question's answers by person (others' shown once you've answered). */
  picks: Record<string, number>;
  /** Points this round. */
  score: Record<string, number>;
  end: boolean;
  wins: Wins;
  round: number;
};

/**
 * A line drawn: colour (index into DRAW_COLORS), width (1–3), and the points, four characters each
 * (x then y, 0–999 in two base-36 digits each) so a drawing stays small.
 */
export type DrawStroke = { c: number; w: number; d: string };
export const DRAW_COLORS = ["#1d1d1f", "#e8705f", "#3d8fd4", "#4fae7a", "#e0a640", "#8b7ad6", "#8a5a3c", "#ffffff"];
/** How long the others get to guess, from when one of them taps Start (not when it's sent: they may not be looking). */
export const DRAW_SECONDS = 60;
export type DrawGame = {
  k: "draw";
  /** Who's drawing this round; everyone else guesses. */
  drawer: string;
  /** Three things to draw, to pick from (only the drawer sees them). */
  choices: string[];
  /** The one picked (only the drawer sees it, until the round's over; the others see its shape: "_____ ___"). */
  word: string | null;
  strokes: DrawStroke[] | null;
  /** When the drawing was sent (server time). */
  sentAt: number | null;
  /**
   * When a guesser tapped Start (server time): the minute runs from here, and until then the
   * guessers don't get the drawing at all. Missing on rounds from before Start was a thing: those
   * ran from sentAt.
   */
  startedAt?: number | null;
  guesses: { by: string; text: string; right: boolean }[];
  end: { by: string | null } | null;
  /** Everyone who's drawn, in turn, so the next round goes to someone new. */
  turns: string[];
  seed: number;
  round: number;
  /** Points: a right guess gets the guesser one and the drawer one. */
  wins: Wins;
};

/** Battleship: an 8 by 8 sea, four ships each. */
export const SEA = 8;
export const FLEET = [4, 3, 3, 2];
export type Shot = { i: number; hit: boolean; sunk?: number[] };
export type ShipsGame = {
  k: "ships";
  seats: string[];
  /** Each seat's ships (the cells of each), or null till they're placed. The other side's are hidden: just the sunk ones. */
  fleets: (number[][] | null)[];
  /** The shots each seat has fired, in order. */
  shots: Shot[][];
  turn: 0 | 1;
  starter: 0 | 1;
  end: { seat: 0 | 1 } | null;
  wins: Wins;
};

/** A finished Mad Libs story: which tale, the words in order, and who put each in. */
export type MadStory = { tale: number; words: string[]; by: string[] };
export type MadlibsGame = {
  k: "madlibs";
  /** Who picked this story (in "solo" they fill it all in). */
  teller: string;
  /** Three tales to pick from (indexes into TALES): a new three each shuffle. */
  choices: number[];
  seed: number;
  round: number;
  tale: number | null;
  /** solo: the teller fills every blank. turns: the blanks go back and forth, nobody filling two in a row. */
  mode: "solo" | "turns";
  /** The words so far, in order (others' are hidden until the story's done) and who put each in. */
  words: string[];
  by: string[];
  done: boolean;
  /** Earlier stories, newest first (to read again and share). */
  past: MadStory[];
  /** A story sent on from another chat (shareStory): shown as a story card till someone starts their own. */
  shared?: boolean;
  /** On a shared story: the names of who put the words in (they mightn't be in the chat it went to). */
  names?: Record<string, string>;
};
/** How many earlier stories a game keeps. */
export const MAD_PAST = 30;

export type GameState = GridGame | DuelGame | HotColdGame | TwentyGame | WyrGame | TriviaGame | DrawGame | ShipsGame | MadlibsGame | ClassicState | SightingsBoard;
const isClassic = (state: GameState): state is ClassicState => isClassicKind(state.k);
const isSightings = (state: GameState): state is SightingsBoard => state.k === "sightings";

export type GameMove =
  | SightingsMove
  | { t: "cell"; i: number }
  | { t: "duel"; pick: DuelPick }
  | { t: "hide"; spot: MapSpot }
  | { t: "seek"; spot: MapSpot }
  | { t: "secret"; text: string; cat: string }
  | { t: "ask"; q: string; guess: boolean }
  | { t: "answer"; i: number; a: TwentyAnswer }
  | { t: "giveup" }
  | { t: "pick"; side: 0 | 1 }
  | { t: "next" }
  | { t: "choose"; pick: number }
  | { t: "word"; i: number }
  | { t: "draw"; strokes: DrawStroke[] }
  | { t: "guess"; text: string }
  | { t: "timeup" }
  | { t: "start" }
  | { t: "fleet"; ships: { at: number; down: boolean }[] }
  | { t: "shot"; i: number }
  | { t: "tale"; i: number; mode: "solo" | "turns" }
  | { t: "fill"; text: string }
  | { t: "shuffle" }
  | { t: "topic"; topic: string | null; level?: QuizLevel }
  | { t: "again" }
  | ClassicMove;

/** General trivia's topics: Open Trivia DB's categories (ids), gathered up a little. */
export const QUIZ_TOPICS: { id: string; name: string; cats: number[] }[] = [
  { id: "any", name: "Anything", cats: [] },
  { id: "general", name: "General knowledge", cats: [9] },
  { id: "geography", name: "Geography", cats: [22] },
  { id: "history", name: "History & politics", cats: [23, 24] },
  { id: "science", name: "Science & nature", cats: [17, 18, 19, 30] },
  { id: "animals", name: "Animals", cats: [27] },
  { id: "sports", name: "Sports", cats: [21] },
  { id: "film", name: "Movies", cats: [11] },
  { id: "tv", name: "TV", cats: [14] },
  { id: "music", name: "Music & musicals", cats: [12, 13] },
  { id: "books", name: "Books & myths", cats: [10, 20] },
  { id: "games", name: "Video & board games", cats: [15, 16] },
  { id: "toons", name: "Cartoons, comics & anime", cats: [29, 31, 32] },
  { id: "art", name: "Art & celebrities", cats: [25, 26] },
  { id: "vehicles", name: "Vehicles", cats: [28] },
];

/** A move that can't be played, in words for the person who tried. */
export { GameError } from "@/lib/game-error";
import { GameError } from "@/lib/game-error";

export const DUEL_PICKS: { id: DuelPick; name: string; beats: DuelPick; how: string }[] = [
  { id: "bigfoot", name: "Bigfoot", beats: "jackalope", how: "Bigfoot stomps the jackalope" },
  { id: "jackalope", name: "Jackalope", beats: "ufo", how: "The jackalope's too quick to beam up" },
  { id: "ufo", name: "UFO", beats: "bigfoot", how: "The UFO beams Bigfoot up" },
];

export const COLS = 7;
export const ROWS = 6;

export function newGame(kind: GameKind, owner: string, now = Date.now()): GameState {
  switch (kind) {
    case "ttt":
    case "four":
      return { k: kind, seats: [owner], cells: ".".repeat(kind === "ttt" ? 9 : COLS * ROWS), turn: 0, starter: 0, last: null, end: null, wins: {}, draws: 0 };
    case "duel":
      return { k: "duel", seats: [owner], picks: [null, null], rounds: [], to: 3, end: null, wins: {} };
    case "hotcold":
      return { k: "hotcold", seats: [owner], hider: 0, pin: null, guesses: [], max: 15, end: null, wins: {} };
    case "twenty":
      return { k: "twenty", picker: owner, secret: null, cat: null, qs: [], max: 20, end: null, turns: [owner], wins: {} };
    case "wyrroad":
    case "wyr":
      return { k: kind, n: 0, seed: now % 100000, picks: {}, past: [] };
    case "roadtrivia":
      return { k: "roadtrivia", qs: [], n: 0, picks: {}, score: {}, end: false, wins: {}, round: 1 };
    case "quiz":
      return { k: "quiz", topic: null, level: "any", seen: [], qs: [], n: 0, picks: {}, score: {}, end: false, wins: {}, round: 1 };
    case "draw": {
      const seed = now % 100000;
      return { k: "draw", drawer: owner, choices: drawChoices(seed, 0), word: null, strokes: null, sentAt: null, startedAt: null, guesses: [], end: null, turns: [owner], seed, round: 0, wins: {} };
    }
    case "ships":
      return { k: "ships", seats: [owner], fleets: [null, null], shots: [[], []], turn: 0, starter: 0, end: null, wins: {} };
    case "madlibs": {
      const seed = now % 100000;
      return { k: "madlibs", teller: owner, choices: taleChoices(seed, 0), seed, round: 0, tale: null, mode: "solo", words: [], by: [], done: false, past: [] };
    }
    case "sightings":
      return newSightingsBoard(owner);
    default:
      return newClassic(kind, owner, now);
  }
}

/** Shuffle n's three tales to pick from (a new shuffle each time round the whole list). */
export function taleChoices(seed: number, n: number) {
  const per = 3;
  const laps = Math.floor((n * per) / TALES.length);
  const order = shuffled(TALES.length, seed + laps * 7919);
  return Array.from({ length: per }, (_, j) => order[(n * per + j) % TALES.length]!);
}

/** Who can put in the next word: in solo the teller; taking turns, anyone but whoever put in the last one (the teller goes second). */
export function madCanFill(game: MadlibsGame, me: string, people: string[]) {
  if (game.done || game.tale === null) return false;
  if (game.mode === "solo") return me === game.teller;
  const last = game.by.at(-1) ?? game.teller;
  return me !== last || people.filter((p) => p !== me).length === 0;
}

/** Round n's three things to draw, from the shuffled list (a new shuffle each time round). */
export function drawChoices(seed: number, round: number) {
  const per = 3;
  const laps = Math.floor((round * per) / DRAW_WORDS.length);
  const order = shuffled(DRAW_WORDS.length, seed + laps * 7919);
  return Array.from({ length: per }, (_, j) => DRAW_WORDS[order[(round * per + j) % DRAW_WORDS.length]]!);
}

/** A guess and the answer, compared loosely: case, spaces, punctuation, a plural "s", "the"/"a" in front. */
export function sameWord(guess: string, word: string) {
  const norm = (v: string) =>
    v
      .toLowerCase()
      .replace(/^(the|a|an)\s+/, "")
      .replace(/[^a-z0-9]/g, "")
      .replace(/(es|s)$/, "");
  const g = norm(guess);
  return g.length > 0 && g === norm(word);
}

/** The drawing's points as numbers: [x, y, x, y, …], each 0–999. */
export function strokePoints(d: string) {
  const out: number[] = [];
  for (let i = 0; i + 1 < d.length; i += 2) out.push(parseInt(d.slice(i, i + 2), 36));
  return out;
}

const MAX_POINTS = 4000;
function cleanStrokes(input: unknown): DrawStroke[] {
  if (!Array.isArray(input) || !input.length) throw new GameError("Draw something first!");
  if (input.length > 400) throw new GameError("That's a lot of lines. Keep it simpler.");
  let points = 0;
  const out: DrawStroke[] = [];
  for (const raw of input as Partial<DrawStroke>[]) {
    const d = String(raw?.d ?? "");
    if (!/^[0-9a-z]+$/.test(d) || d.length % 4) throw new GameError("That drawing didn't come through.");
    if (strokePoints(d).some((v) => v > 999)) throw new GameError("That drawing didn't come through.");
    points += d.length / 4;
    const c = Math.round(Number(raw?.c));
    const w = Math.round(Number(raw?.w));
    out.push({ c: c >= 0 && c < DRAW_COLORS.length ? c : 0, w: w >= 1 && w <= 3 ? w : 2, d });
  }
  if (points > MAX_POINTS) throw new GameError("That's a lot of drawing. Keep it simpler.");
  return out;
}

/** The cells a ship covers, placed at `at` going right (or down), or null if it runs off the sea. */
export function shipCells(at: number, len: number, down: boolean): number[] | null {
  const r = Math.floor(at / SEA);
  const c = at % SEA;
  if (!(at >= 0 && at < SEA * SEA)) return null;
  if (down ? r + len > SEA : c + len > SEA) return null;
  return Array.from({ length: len }, (_, k) => (down ? at + k * SEA : at + k));
}

/** A fleet that fits: every ship on the sea, none touching another's cells. */
export function placeFleet(ships: { at: number; down: boolean }[]): number[][] {
  if (!Array.isArray(ships) || ships.length !== FLEET.length) throw new GameError("Place all four ships.");
  const used = new Set<number>();
  return FLEET.map((len, n) => {
    const cells = shipCells(Math.round(Number(ships[n]?.at)), len, Boolean(ships[n]?.down));
    if (!cells) throw new GameError("A ship's hanging off the edge.");
    for (const cell of cells) {
      if (used.has(cell)) throw new GameError("Two ships are on top of each other.");
      used.add(cell);
    }
    return cells;
  });
}

/** A random fleet (the Shuffle button). */
export function randomFleet(rand: () => number = Math.random): { at: number; down: boolean }[] {
  for (;;) {
    const used = new Set<number>();
    const out: { at: number; down: boolean }[] = [];
    for (const len of FLEET) {
      let placed = false;
      for (let tries = 0; tries < 100 && !placed; tries++) {
        const down = rand() < 0.5;
        const at = Math.floor(rand() * SEA * SEA);
        const cells = shipCells(at, len, down);
        if (!cells || cells.some((c) => used.has(c))) continue;
        cells.forEach((c) => used.add(c));
        out.push({ at, down });
        placed = true;
      }
      if (!placed) break;
    }
    if (out.length === FLEET.length) return out;
  }
}

const TTT_LINES = [
  [0, 1, 2],
  [3, 4, 5],
  [6, 7, 8],
  [0, 3, 6],
  [1, 4, 7],
  [2, 5, 8],
  [0, 4, 8],
  [2, 4, 6],
];

/** A line through a cell for four in a row (the four cells), or null. */
function fourLine(cells: string, at: number): number[] | null {
  const who = cells[at];
  const r0 = Math.floor(at / COLS);
  const c0 = at % COLS;
  for (const [dr, dc] of [
    [0, 1],
    [1, 0],
    [1, 1],
    [1, -1],
  ]) {
    const line = [at];
    for (const sign of [1, -1]) {
      let r = r0 + dr * sign;
      let c = c0 + dc * sign;
      while (r >= 0 && r < ROWS && c >= 0 && c < COLS && cells[r * COLS + c] === who) {
        line.push(r * COLS + c);
        r += dr * sign;
        c += dc * sign;
      }
    }
    if (line.length >= 4) return line.sort((a, b) => a - b);
  }
  return null;
}

/** Where a piece dropped in this column lands (the lowest empty cell), or -1 if it's full. */
export function dropRow(cells: string, col: number) {
  for (let r = ROWS - 1; r >= 0; r--) if (cells[r * COLS + col] === ".") return r * COLS + col;
  return -1;
}

const bump = (wins: Wins, who: string | undefined) => (who ? { ...wins, [who]: (wins[who] ?? 0) + 1 } : wins);

/** Takes the empty second seat for this person, if they aren't seated and it's free. */
function seatOf(seats: string[], me: string, take: boolean): { seats: string[]; seat: 0 | 1 | null } {
  const at = seats.indexOf(me);
  if (at === 0 || at === 1) return { seats, seat: at };
  if (take && seats.length < 2) return { seats: [...seats, me], seat: 1 };
  return { seats, seat: null };
}

export const MILES_PER_PX = 3959 / 1070;

export function heatOf(miles: number): Heat {
  if (miles <= FOUND_MILES) return "found";
  if (miles <= 120) return "fire";
  if (miles <= 250) return "hot";
  if (miles <= 450) return "warm";
  if (miles <= 750) return "cool";
  if (miles <= 1100) return "cold";
  return "freezing";
}
/** Close enough to count as found. */
export const FOUND_MILES = 60;

export const milesBetween = (a: { x: number; y: number }, b: { x: number; y: number }) => Math.hypot(a.x - b.x, a.y - b.y) * MILES_PER_PX;

function cleanSpot(spot: MapSpot): MapSpot {
  const x = Number(spot?.x);
  const y = Number(spot?.y);
  const st = String(spot?.st ?? "").toUpperCase();
  if (!Number.isFinite(x) || !Number.isFinite(y) || x < 0 || x > 960 || y < 0 || y > 600) throw new GameError("That's off the map.");
  if (!/^[A-Z]{2}$/.test(st) || st === "AK" || st === "HI" || st === "PR") throw new GameError("Pick a spot in the lower 48.");
  return { x: Math.round(x * 10) / 10, y: Math.round(y * 10) / 10, st };
}

export const deckOf = (kind: "wyrroad" | "wyr") => (kind === "wyrroad" ? WYR_ROAD : WYR_ANY);

/** The deck in this game's shuffled order: question number n is deck[order(n)]. */
export function wyrQuestion(game: WyrGame, n = game.n) {
  const deck = deckOf(game.k);
  const lap = Math.floor(n / deck.length);
  const order = shuffled(deck.length, game.seed + lap * 7919);
  return deck[order[n % deck.length]];
}

function shuffled(length: number, seed: number) {
  const out = Array.from({ length }, (_, i) => i);
  let s = (seed >>> 0) || 1;
  for (let i = length - 1; i > 0; i--) {
    s = (Math.imul(s, 1103515245) + 12345) >>> 0;
    const j = s % (i + 1);
    [out[i], out[j]] = [out[j], out[i]];
  }
  return out;
}

/**
 * Plays a move. `people`: everyone on the board (a group chat can have more
 * than two). Throws a GameError with words when the move isn't allowed.
 */
export function applyMove(state: GameState, move: GameMove, me: string, people: string[], now = Date.now()): GameState {
  if (!people.includes(me)) throw new GameError("You're not in this game.");
  if (isClassic(state)) return classicMove(state, move as ClassicMove, me, people);
  if (isSightings(state)) return sightingsMove(state, move as SightingsMove, me);
  switch (state.k) {
    case "ttt":
    case "four":
      return gridMove(state, move, me);
    case "duel":
      return duelMove(state, move, me);
    case "hotcold":
      return hotColdMove(state, move, me);
    case "twenty":
      return twentyMove(state, move, me, people);
    case "wyrroad":
    case "wyr":
      return wyrMove(state, move, me, people);
    case "roadtrivia":
    case "quiz":
      return triviaMove(state, move, me, people);
    case "draw":
      return drawMove(state, move, me, people, now);
    case "ships":
      return shipsMove(state, move, me);
    case "madlibs":
      return madMove(state, move, me, people);
  }
}

function madMove(game: MadlibsGame, move: GameMove, me: string, people: string[]): MadlibsGame {
  if (move.t === "again") {
    if (!game.done) throw new GameError("Finish this story first.");
    const round = game.round + 1;
    const story: MadStory = { tale: game.tale!, words: game.words, by: game.by };
    return { ...game, teller: me, round, choices: taleChoices(game.seed, round), tale: null, words: [], by: [], done: false, past: [story, ...game.past].slice(0, MAD_PAST), shared: false };
  }
  if (move.t === "shuffle") {
    if (game.tale !== null) throw new GameError("There's a story going already.");
    const round = game.round + 1;
    return { ...game, round, choices: taleChoices(game.seed, round) };
  }
  if (move.t === "tale") {
    if (game.tale !== null) throw new GameError("There's a story going already.");
    const i = Math.round(Number(move.i));
    if (!TALES[i]) throw new GameError("Pick one of the stories.");
    const mode = move.mode === "turns" ? "turns" : "solo";
    if (mode === "turns" && people.filter((p) => p !== me).length === 0) throw new GameError("Send it to a chat to take turns.");
    return { ...game, teller: me, tale: i, mode, words: [], by: [], done: false };
  }
  if (move.t === "fill") {
    if (game.tale === null) throw new GameError("Pick a story first.");
    if (game.done) throw new GameError("This story's done. Start another one!");
    if (!madCanFill(game, me, people)) throw new GameError(game.mode === "solo" ? "This one's theirs to fill in." : "Let someone else put in this one.");
    const text = clip(String(move.text ?? ""), 40);
    if (!text) throw new GameError("Type a word.");
    const words = [...game.words, text];
    const by = [...game.by, me];
    return { ...game, words, by, done: words.length >= taleBlanks(TALES[game.tale]!.s).length };
  }
  throw new GameError("That's not a Mad Libs move.");
}

/** When the minute started: a guesser's Start (or, on older rounds, when it was sent). null: not yet. */
export const drawClock = (game: DrawGame): number | null => (game.startedAt === undefined ? game.sentAt : game.startedAt);
/** The minute's up (a little grace for a guess sent on the last second). */
export const drawOver = (game: DrawGame, now: number, grace = 0) => {
  const from = drawClock(game);
  return from !== null && now > from + DRAW_SECONDS * 1000 + grace;
};

function drawMove(game: DrawGame, move: GameMove, me: string, people: string[], now: number): DrawGame {
  if (move.t === "again") {
    if (!game.end) throw new GameError("Finish this round first.");
    // The next drawer: someone who hasn't had a turn, else round the table again.
    const fresh = people.find((p) => !game.turns.includes(p));
    const at = people.indexOf(game.drawer);
    const drawer = fresh ?? people[(at + 1) % people.length] ?? me;
    const round = game.round + 1;
    return { ...game, drawer, choices: drawChoices(game.seed, round), word: null, strokes: null, sentAt: null, startedAt: null, guesses: [], end: null, turns: fresh ? [...game.turns, fresh] : [drawer], round };
  }
  if (game.end) throw new GameError("This round's over. Play again!");
  if (move.t === "word") {
    if (me !== game.drawer) throw new GameError("It's their turn to draw.");
    if (game.word) throw new GameError("You've already picked.");
    const word = game.choices[Math.round(Number(move.i))];
    if (!word) throw new GameError("Pick one of the three.");
    return { ...game, word };
  }
  if (move.t === "draw") {
    if (me !== game.drawer) throw new GameError("It's their turn to draw.");
    if (!game.word) throw new GameError("Pick what to draw first.");
    if (game.strokes) throw new GameError("You've already sent it.");
    return { ...game, strokes: cleanStrokes(move.strokes), sentAt: now, startedAt: null };
  }
  if (move.t === "start") {
    // A guesser's ready: the drawing shows up and the minute starts (for everyone guessing).
    if (me === game.drawer) throw new GameError("They start it when they're ready to guess.");
    if (!game.strokes) throw new GameError("They're still drawing.");
    return drawClock(game) !== null ? game : { ...game, startedAt: now };
  }
  if (move.t === "timeup") {
    if (!game.strokes || drawClock(game) === null || !drawOver(game, now, -1500)) throw new GameError("There's still time!");
    return { ...game, end: { by: null } };
  }
  if (move.t === "guess") {
    if (me === game.drawer) throw new GameError("You drew it!");
    if (!game.strokes || !game.word) throw new GameError("They're still drawing.");
    if (drawClock(game) === null) throw new GameError("Tap Start to see the drawing first.");
    if (drawOver(game, now, 3000)) return { ...game, end: { by: null } };
    const text = String(move.text ?? "").replace(/\s+/g, " ").trim().slice(0, 40);
    if (!text) throw new GameError("Type a guess.");
    if (game.guesses.filter((g) => g.by === me).length >= 20) throw new GameError("That's twenty guesses!");
    const right = sameWord(text, game.word);
    const guesses = [...game.guesses, { by: me, text, right }];
    if (!right) return { ...game, guesses };
    return { ...game, guesses, end: { by: me }, wins: bump(bump(game.wins, me), game.drawer) };
  }
  throw new GameError("That's not a move in this game.");
}

function shipsMove(game: ShipsGame, move: GameMove, me: string): ShipsGame {
  if (move.t === "again") {
    if (!game.end) throw new GameError("Finish this one first.");
    if (!game.seats.includes(me)) throw new GameError("Only the players can start another.");
    const starter = (game.starter === 0 ? 1 : 0) as 0 | 1;
    return { ...game, fleets: [null, null], shots: [[], []], turn: starter, starter, end: null };
  }
  if (game.end) throw new GameError("This one's over. Start another!");
  if (move.t === "fleet") {
    const { seats, seat } = seatOf(game.seats, me, true);
    if (seat === null) throw new GameError("Two are already playing this one.");
    if (game.fleets[seat]) throw new GameError("Your ships are already out there.");
    const fleets = [...game.fleets];
    fleets[seat] = placeFleet(move.ships);
    return { ...game, seats, fleets };
  }
  if (move.t === "shot") {
    const seat = game.seats.indexOf(me);
    if (seat !== 0 && seat !== 1) throw new GameError("Two are already playing this one.");
    const them = (seat === 0 ? 1 : 0) as 0 | 1;
    const theirs = game.fleets[them];
    if (!game.fleets[seat] || !theirs) throw new GameError("Waiting for both fleets.");
    if (seat !== game.turn) throw new GameError("It's not your turn.");
    const i = Math.round(Number(move.i));
    if (!(i >= 0 && i < SEA * SEA)) throw new GameError("That's off the sea.");
    if (game.shots[seat]!.some((s) => s.i === i)) throw new GameError("You already fired there.");
    const ship = theirs.find((cells) => cells.includes(i));
    const hitsBefore = new Set(game.shots[seat]!.filter((s) => s.hit).map((s) => s.i));
    hitsBefore.add(i);
    const sunk = ship && ship.every((c) => hitsBefore.has(c)) ? ship : undefined;
    const shot: Shot = { i, hit: Boolean(ship), ...(sunk ? { sunk } : {}) };
    const shots = game.shots.map((list, n) => (n === seat ? [...list, shot] : list));
    const allSunk = theirs.every((cells) => cells.every((c) => hitsBefore.has(c)));
    if (allSunk) return { ...game, shots, end: { seat }, wins: bump(game.wins, me) };
    return { ...game, shots, turn: them };
  }
  throw new GameError("That's not a move in this game.");
}

/** Everyone's answered (or, in a group, at least two have and you have): the next question can come. */
export const triviaReady = (game: TriviaGame, me: string, people: string[]) => {
  const n = Object.keys(game.picks).length;
  return me in game.picks && (n >= people.length || (people.length > 2 && n >= 2));
};

function triviaMove(game: TriviaGame, move: GameMove, me: string, people: string[]): TriviaGame {
  // General trivia: pick a topic (before a round, or after one to change it); null goes back to picking.
  if (move.t === "topic") {
    if (game.k !== "quiz") throw new GameError("That's not a move in this game.");
    if (game.qs.length && !game.end) throw new GameError("Finish this round first.");
    const topic = move.topic === null ? null : QUIZ_TOPICS.some((t) => t.id === move.topic) ? move.topic : null;
    if (move.topic !== null && !topic) throw new GameError("Pick a topic.");
    const level: QuizLevel = (["any", "easy", "medium", "hard"] as const).includes(move.level as QuizLevel) ? (move.level as QuizLevel) : game.level ?? "any";
    // New questions come from the server once there's a topic (board-play.ts fills qs).
    return { ...game, topic, level, qs: [], n: 0, picks: {}, score: {}, end: false, round: game.end ? game.round + 1 : game.round };
  }
  if (move.t === "again") {
    if (!game.end) throw new GameError("Finish this round first.");
    // New questions come from the server (board-play.ts fills qs when it's empty).
    return { ...game, qs: [], n: 0, picks: {}, score: {}, end: false, round: game.round + 1 };
  }
  if (game.end) throw new GameError("This round's over. Play again!");
  const q = game.qs[game.n];
  if (!q) throw new GameError("The questions are still coming.");
  if (move.t === "choose") {
    if (me in game.picks) throw new GameError("You've answered this one.");
    const pick = Math.round(Number(move.pick));
    if (!(pick >= 0 && pick < q.choices.length)) throw new GameError("Pick an answer.");
    const right = pick === q.a;
    return { ...game, picks: { ...game.picks, [me]: pick }, score: right ? { ...game.score, [me]: (game.score[me] ?? 0) + 1 } : game.score };
  }
  if (move.t === "next") {
    if (!(me in game.picks)) throw new GameError("Answer it first!");
    if (!triviaReady(game, me, people)) throw new GameError("Waiting on the others.");
    if (game.n + 1 < game.qs.length) return { ...game, n: game.n + 1, picks: {} };
    // The last one: whoever has the most points takes the round (a tie: both).
    const best = Math.max(0, ...Object.values(game.score));
    let wins = game.wins;
    if (best > 0) for (const [who, pts] of Object.entries(game.score)) if (pts === best) wins = bump(wins, who);
    return { ...game, end: true, picks: {}, wins };
  }
  throw new GameError("That's not a move in this game.");
}

function gridMove(game: GridGame, move: GameMove, me: string): GridGame {
  if (move.t === "again") {
    if (!game.end) throw new GameError("Finish this one first.");
    if (!game.seats.includes(me)) throw new GameError("Only the players can start another.");
    const starter = (game.starter === 0 ? 1 : 0) as 0 | 1;
    return { ...game, cells: ".".repeat(game.cells.length), turn: starter, starter, last: null, end: null };
  }
  if (move.t !== "cell") throw new GameError("That's not a move in this game.");
  if (game.end) throw new GameError("This one's over. Start another!");
  const { seats, seat } = seatOf(game.seats, me, game.turn === 1);
  if (seat === null) throw new GameError(seats.length >= 2 ? "Two are already playing this one." : "Wait for your turn.");
  if (seat !== game.turn) throw new GameError("It's not your turn.");
  let at = Math.round(Number(move.i));
  if (game.k === "four") {
    if (!(at >= 0 && at < COLS)) throw new GameError("Pick a column.");
    at = dropRow(game.cells, at);
    if (at < 0) throw new GameError("That column's full.");
  } else if (!(at >= 0 && at < 9) || game.cells[at] !== ".") throw new GameError("Pick an empty square.");
  const cells = game.cells.slice(0, at) + String(seat) + game.cells.slice(at + 1);
  const line = game.k === "ttt" ? TTT_LINES.find((l) => l.every((i) => cells[i] === String(seat))) ?? null : fourLine(cells, at);
  if (line) return { ...game, seats, cells, last: at, end: { seat, line }, wins: bump(game.wins, seats[seat]) };
  if (!cells.includes(".")) return { ...game, seats, cells, last: at, end: { seat: -1, line: [] }, draws: game.draws + 1 };
  return { ...game, seats, cells, last: at, turn: seat === 0 ? 1 : 0 };
}

function duelMove(game: DuelGame, move: GameMove, me: string): DuelGame {
  if (move.t === "again") {
    if (!game.end) throw new GameError("Finish this one first.");
    if (!game.seats.includes(me)) throw new GameError("Only the players can start another.");
    return { ...game, picks: [null, null], rounds: [], end: null };
  }
  if (move.t !== "duel") throw new GameError("That's not a move in this game.");
  if (game.end) throw new GameError("This one's over. Start another!");
  const pick = DUEL_PICKS.find((p) => p.id === move.pick)?.id;
  if (!pick) throw new GameError("Pick Bigfoot, the UFO, or the jackalope.");
  const { seats, seat } = seatOf(game.seats, me, true);
  if (seat === null) throw new GameError("Two are already playing this one.");
  if (game.picks[seat]) throw new GameError("You've picked. Waiting on them.");
  const picks = game.picks.slice();
  picks[seat] = pick;
  if (!picks[0] || !picks[1]) return { ...game, seats, picks };
  const a = picks[0];
  const b = picks[1];
  const w = a === b ? -1 : DUEL_PICKS.find((p) => p.id === a)?.beats === b ? 0 : 1;
  const rounds = [...game.rounds, { a, b, w: w as 0 | 1 | -1 }];
  const score = [0, 1].map((s) => rounds.filter((r) => r.w === s).length);
  const winner = score[0] >= game.to ? 0 : score[1] >= game.to ? 1 : null;
  return {
    ...game,
    seats,
    picks: [null, null],
    rounds,
    end: winner === null ? null : { seat: winner },
    wins: winner === null ? game.wins : bump(game.wins, seats[winner]),
  };
}

function hotColdMove(game: HotColdGame, move: GameMove, me: string): HotColdGame {
  if (move.t === "again") {
    if (!game.end) throw new GameError("Finish this one first.");
    if (!game.seats.includes(me)) throw new GameError("Only the players can start another.");
    return { ...game, hider: game.hider === 0 ? 1 : 0, pin: null, guesses: [], end: null };
  }
  const hiderIs = game.seats[game.hider];
  if (move.t === "hide") {
    // The first hider is the board's maker; after a swap, it's whoever's turn it is (seated or about to be).
    const { seats, seat } = seatOf(game.seats, me, game.hider === 1);
    if (seat !== game.hider) throw new GameError(hiderIs ? "It's their turn to hide it." : "Wait for your turn.");
    if (game.pin) throw new GameError("It's hidden already.");
    return { ...game, seats, pin: cleanSpot(move.spot) };
  }
  if (move.t === "giveup") {
    if (!game.pin || game.end) throw new GameError("Nothing to give up on.");
    if (game.seats[game.hider] === me) throw new GameError("You hid it!");
    return { ...game, end: { found: false }, wins: bump(game.wins, hiderIs) };
  }
  if (move.t !== "seek") throw new GameError("That's not a move in this game.");
  if (game.end) throw new GameError("This round's over. Play again!");
  if (!game.pin) throw new GameError("Nothing's hidden yet.");
  const seekerSeat = game.hider === 0 ? 1 : 0;
  const { seats, seat } = seatOf(game.seats, me, seekerSeat === 1);
  if (seat !== seekerSeat) throw new GameError(seat === game.hider ? "You hid it! Let them look." : "Two are already playing this one.");
  const spot = cleanSpot(move.spot);
  const mi = Math.round(milesBetween(spot, game.pin));
  const prev = game.guesses[game.guesses.length - 1];
  const trend = prev?.mi == null ? null : mi < prev.mi - 5 ? "warmer" : mi > prev.mi + 5 ? "colder" : "same";
  const guesses = [...game.guesses, { ...spot, heat: heatOf(mi), trend: trend as HotColdGame["guesses"][number]["trend"], mi }];
  const found = mi <= FOUND_MILES;
  const out = guesses.length >= game.max && !found;
  return {
    ...game,
    seats,
    guesses,
    end: found ? { found: true } : out ? { found: false } : null,
    wins: found ? bump(game.wins, seats[seekerSeat]) : out ? bump(game.wins, hiderIs) : game.wins,
  };
}

const clip = (text: string, max: number) => [...String(text ?? "").replace(/\s+/g, " ").trim()].slice(0, max).join("");

function twentyMove(game: TwentyGame, move: GameMove, me: string, people: string[]): TwentyGame {
  if (move.t === "again") {
    if (!game.end) throw new GameError("Finish this one first.");
    // Whoever hasn't thought of one yet goes next (round and round).
    const fresh = people.find((p) => !game.turns.includes(p));
    const picker = fresh ?? people[(people.indexOf(game.picker) + 1) % people.length] ?? me;
    return { ...game, picker, secret: null, cat: null, qs: [], end: null, turns: fresh ? [...game.turns, fresh] : [picker] };
  }
  if (move.t === "secret") {
    if (me !== game.picker) throw new GameError("It's their turn to think of something.");
    if (game.secret) throw new GameError("You've already picked.");
    const text = clip(move.text, 60);
    if (text.length < 2) throw new GameError("Type the thing.");
    return { ...game, secret: text, cat: clip(move.cat, 30) || "Anything" };
  }
  if (move.t === "giveup") {
    if (!game.secret || game.end) throw new GameError("Nothing to give up on.");
    if (me === game.picker) throw new GameError("You know what it is!");
    return { ...game, end: { by: null }, wins: bump(game.wins, game.picker) };
  }
  if (move.t === "ask") {
    if (!game.secret) throw new GameError("They haven't picked yet.");
    if (game.end) throw new GameError("This round's over.");
    if (me === game.picker) throw new GameError("You're answering this time.");
    if (game.qs.length >= game.max) throw new GameError("That's all twenty.");
    if (game.qs.some((q) => q.a === null && q.by === me)) throw new GameError("Wait for an answer first.");
    const q = clip(move.q, 120);
    if (q.length < 2) throw new GameError("Ask something.");
    return { ...game, qs: [...game.qs, { by: me, q, guess: Boolean(move.guess), a: null }] };
  }
  if (move.t === "answer") {
    if (me !== game.picker) throw new GameError("Only they can answer.");
    if (game.end) throw new GameError("This round's over.");
    const i = Math.round(Number(move.i));
    const q = game.qs[i];
    if (!q || q.a !== null) throw new GameError("That one's answered.");
    const allowed: TwentyAnswer[] = q.guess ? ["right", "wrong"] : ["yes", "no", "sort of", "dunno"];
    if (!allowed.includes(move.a)) throw new GameError("Answer it.");
    const qs = game.qs.map((row, at) => (at === i ? { ...row, a: move.a } : row));
    if (move.a === "right") return { ...game, qs, end: { by: q.by }, wins: bump(game.wins, q.by) };
    const used = qs.length >= game.max && qs.every((row) => row.a !== null);
    return used ? { ...game, qs, end: { by: null }, wins: bump(game.wins, game.picker) } : { ...game, qs };
  }
  throw new GameError("That's not a move in this game.");
}

/** Everyone's picked (in a group: you and at least one other): on to the next question. */
export const wyrReady = (game: WyrGame, me: string, people: string[]) => {
  const n = Object.keys(game.picks).length;
  return me in game.picks && (n >= people.length || (people.length > 2 && n >= 2));
};

function wyrMove(game: WyrGame, move: GameMove, me: string, people: string[]): WyrGame {
  if (move.t === "pick") {
    if (move.side !== 0 && move.side !== 1) throw new GameError("Pick one.");
    return { ...game, picks: { ...game.picks, [me]: move.side } };
  }
  if (move.t === "next") {
    if (!(me in game.picks)) throw new GameError("Pick one first!");
    if (!wyrReady(game, me, people)) throw new GameError("Wait for the others to pick.");
    const past = Object.keys(game.picks).length ? [...game.past, { q: game.n, picks: game.picks }].slice(-30) : game.past;
    return { ...game, n: game.n + 1, picks: {}, past };
  }
  throw new GameError("That's not a move in this game.");
}

/** The game as this person may see it: someone else's secrets left out. */
export function viewFor(state: GameState, me: string): GameState {
  if (isClassic(state)) return classicView(state, me);
  if (isSightings(state)) return sightingsView(state, me);
  switch (state.k) {
    case "duel": {
      const seat = state.seats.indexOf(me);
      return { ...state, picks: state.picks.map((p, i) => (i === seat ? p : p ? ("hidden" as DuelPick) : null)) };
    }
    case "hotcold": {
      if (state.end || state.seats[state.hider] === me) return state;
      return { ...state, pin: state.pin ? { x: -1, y: -1, st: "" } : null, guesses: state.guesses.map(({ mi: _mi, ...g }) => g) };
    }
    case "twenty":
      return state.end || state.picker === me ? state : { ...state, secret: state.secret ? "?" : null };
    case "wyrroad":
    case "wyr":
      return me in state.picks ? state : { ...state, picks: Object.fromEntries(Object.keys(state.picks).map((who) => [who, -1 as unknown as 0])) };
    case "roadtrivia":
    case "quiz": {
      // Questions still to come: not yet. This one: its answer and the others' picks once you've answered.
      const qs = state.qs.map((q, i) => (i < state.n || state.end ? q : i === state.n ? (me in state.picks ? q : { ...q, a: -1 }) : { q: "", choices: [], a: -1 }));
      const picks = me in state.picks ? state.picks : Object.fromEntries(Object.keys(state.picks).map((who) => [who, -1]));
      return { ...state, qs, picks };
    }
    case "draw": {
      if (state.end || state.drawer === me) return state;
      // Sent but not started: that there's a drawing, not the drawing itself (no peeking before the clock).
      const hidden = state.strokes && drawClock(state) === null;
      return { ...state, choices: [], word: state.word ? state.word.replace(/[^ -]/g, "_") : null, strokes: hidden ? [] : state.strokes };
    }
    case "madlibs":
      // Others' words stay hidden till the story's read out.
      return state.done ? state : { ...state, words: state.words.map((w, i) => (state.by[i] === me ? w : "")) };
    case "ships": {
      if (state.end) return state;
      const seat = state.seats.indexOf(me);
      // The other side's ships: only the ones you've sunk (and whether they're out there at all).
      return {
        ...state,
        fleets: state.fleets.map((fleet, n) => {
          if (n === seat || !fleet) return fleet;
          const mine = state.shots[n === 0 ? 1 : 0] ?? [];
          return mine.filter((s) => s.sunk).map((s) => s.sunk!);
        }),
      };
    }
    default:
      return state;
  }
}

/** Whose move it is, if it's one person's (to say "Your turn" and to nudge). */
/** Whether a game has finished (would-you-rather never does). */
export function gameOver(state: GameState): boolean {
  if (isSightings(state)) return state.game?.phase === "over";
  if (state.k === "madlibs") return state.done;
  return "end" in state && Boolean(state.end);
}

export function waitingOn(state: GameState): string[] {
  if (isClassic(state)) return classicWaiting(state);
  if (isSightings(state)) return sightingsWaiting(state);
  switch (state.k) {
    case "ttt":
    case "four":
      return state.end ? [] : [state.seats[state.turn] ?? ""].filter(Boolean);
    case "duel":
      return state.end ? [] : state.seats.filter((who, i) => !state.picks[i] && who);
    case "hotcold":
      if (state.end) return [];
      return state.pin ? [state.seats[state.hider === 0 ? 1 : 0] ?? ""].filter(Boolean) : [state.seats[state.hider] ?? ""].filter(Boolean);
    case "twenty":
      if (state.end) return [];
      return !state.secret || state.qs.some((q) => q.a === null) ? [state.picker] : [];
    case "roadtrivia":
    case "quiz":
      return [];
    case "madlibs":
      if (state.done || state.tale === null) return [];
      if (state.mode === "solo") return [state.teller];
      // Two of you: the one who didn't put in the last word.
      return state.by.length ? [...new Set([state.teller, ...state.by])].filter((w) => w !== state.by.at(-1)).slice(0, 1) : [];
    case "draw":
      return state.end || state.strokes ? [] : [state.drawer];
    case "ships":
      if (state.end) return [];
      if (!state.fleets[0] || !state.fleets[1]) return state.seats.filter((who, n) => who && !state.fleets[n]);
      return [state.seats[state.turn] ?? ""].filter(Boolean);
    default:
      return [];
  }
}

/**
 * Whether this game is waiting on you, and in what words (the chat's "your turn" chip), or null.
 * Wider than waitingOn: a drawing to guess, a question the others have answered.
 */
export function myTurnIn(state: GameState, me: string): string | null {
  if (isClassic(state)) return classicMyTurn(state, me);
  if (isSightings(state)) return sightingsMyTurn(state, me);
  switch (state.k) {
    case "ttt":
    case "four":
    case "duel":
    case "hotcold":
    case "ships":
      return waitingOn(state).includes(me) ? "Your turn" : null;
    case "twenty":
      return waitingOn(state).includes(me) ? (state.secret ? "Answer their question" : "Your turn to think of something") : null;
    case "draw":
      if (state.end) return null;
      if (state.drawer === me) return state.strokes ? null : "Your turn to draw";
      return state.strokes ? "Guess the drawing" : null;
    case "wyrroad":
    case "wyr":
      return !(me in state.picks) && Object.keys(state.picks).length > 0 ? "Your turn to pick" : null;
    case "roadtrivia":
    case "quiz":
      return !state.end && state.qs.length > 0 && !(me in state.picks) && Object.keys(state.picks).length > 0 ? "Your turn to answer" : null;
    case "madlibs":
      if (state.done || state.tale === null) return null;
      if (state.mode === "solo") return state.teller === me ? "Finish your story" : null;
      return (state.by.at(-1) ?? state.teller) !== me ? "Your word" : null;
  }
}

/** One line for the boards list and the chat list. */
export function gameLine(state: GameState, name: (id: string) => string): string {
  if (isClassic(state)) return classicLine(state, name);
  if (isSightings(state)) return sightingsLine(state, name);
  switch (state.k) {
    case "ttt":
    case "four": {
      if (state.end) return state.end.seat === -1 ? "A draw" : `${name(state.seats[state.end.seat] ?? "")} won`;
      const who = state.seats[state.turn];
      return !who ? "Waiting for a second player" : name(who) === "You" ? "Your turn" : `${name(who)}'s turn`;
    }
    case "duel": {
      const score = [0, 1].map((s) => state.rounds.filter((r) => r.w === s).length);
      if (state.end) return `${name(state.seats[state.end.seat] ?? "")} won ${score[state.end.seat]}–${score[state.end.seat === 0 ? 1 : 0]}`;
      return state.rounds.length ? `${score[0]}–${score[1]}, first to ${state.to}` : "Pick your fighter";
    }
    case "hotcold":
      if (state.end) return state.end.found ? `Found in ${state.guesses.length}` : "Got away";
      return state.pin ? `${state.guesses.length} of ${state.max} guesses` : "Hiding a pin";
    case "twenty":
      if (state.end) return state.end.by ? `${name(state.end.by)} got it` : "Nobody got it";
      return state.secret ? `${state.qs.length} of ${state.max} questions` : `${name(state.picker)} is thinking`;
    case "wyrroad":
    case "wyr":
      return `${state.n + 1} ${state.n ? "questions" : "question"} in`;
    case "roadtrivia":
    case "quiz": {
      if (state.k === "quiz" && !state.topic && !state.qs.length) return "Picking a topic";
      if (!state.end) return state.qs.length ? `Question ${state.n + 1} of ${state.qs.length}` : "Making up questions";
      const best = Math.max(0, ...Object.values(state.score));
      const top = Object.entries(state.score).filter(([, p]) => p === best && best > 0).map(([who]) => name(who));
      return top.length ? `${top.join(" and ")} won, ${best} right` : "Nobody scored";
    }
    case "draw":
      if (state.end) return state.end.by ? `${name(state.end.by)} got it` : "Nobody got it";
      return state.strokes ? "Guess the drawing" : name(state.drawer) === "You" ? "Your turn to draw" : `${name(state.drawer)} is drawing`;
    case "madlibs": {
      if (state.tale === null) return state.past.length ? `${state.past.length} ${state.past.length === 1 ? "story" : "stories"} so far` : "Picking a story";
      const title = TALES[state.tale]?.t ?? "A story";
      if (state.done) return state.shared ? `A Mad Libs story: “${title}”` : `“${title}” is done`;
      return `${title}: ${state.words.length} of ${taleBlanks(TALES[state.tale]!.s).length} words`;
    }
    case "ships": {
      if (state.end) return `${name(state.seats[state.end.seat] ?? "")} won`;
      if (!state.fleets[0] || !state.fleets[1]) return "Placing ships";
      const who = state.seats[state.turn];
      return name(who) === "You" ? "Your shot" : `${name(who)}'s shot`;
    }
  }
}

const GAME_NAMES: Record<GameKind, string> = {
  sightings: "Sightings",
  ttt: "tic-tac-toe",
  four: "four in a row",
  duel: "the cryptid duel",
  hotcold: "hot or cold",
  twenty: "twenty questions",
  wyrroad: "would you rather",
  wyr: "would you rather",
  roadtrivia: "road trip trivia",
  draw: "draw it",
  ships: "battleship",
  madlibs: "Mad Libs",
  quiz: "trivia",
  ...CLASSIC_NAMES,
};

/**
 * Who to tell about a move, and what (a notification each): whose turn it is now, a result, a
 * question to answer. `key` makes each one once only (the phone shows an id one time).
 */
export function nudgesFor(before: GameState, after: GameState, mover: string, name: (id: string) => string, people: string[]): { to: string; body: string; key: string }[] {
  if (isClassic(after)) return classicNudges(before as ClassicState, after, mover, name, people);
  if (isSightings(after)) return sightingsNudges(before as SightingsBoard, after, mover, name, people);
  const moverName = name(mover);
  const others = people.filter((p) => p !== mover);
  const label = GAME_NAMES[after.k];
  const out: { to: string; body: string; key: string }[] = [];
  const tell = (to: string | undefined, body: string, key: string) => {
    if (to && to !== mover && people.includes(to)) out.push({ to, body, key });
  };
  const everyone = (body: string, key: string) => others.forEach((o) => tell(o, body, key));
  switch (after.k) {
    case "ttt":
    case "four": {
      const b = before as GridGame;
      const n = after.cells.replace(/\./g, "").length;
      if (after.end && !b.end) everyone(after.end.seat === -1 ? `A draw in ${label}.` : `${moverName} won ${label}.`, `end:${n}:${after.draws}`);
      else if (!after.end && b.end) everyone(`${moverName} started another round of ${label}. ${after.seats[after.turn] === mover ? "" : "Your move!"}`.trim(), `again:${Object.values(after.wins).join(".")}:${after.draws}`);
      else if (!after.end) tell(after.seats[after.turn] ?? others[0], `Your turn in ${label}.`, `turn:${n}:${Object.values(after.wins).join(".")}:${after.draws}`);
      break;
    }
    case "duel": {
      const b = before as DuelGame;
      const round = after.rounds.length;
      if (after.end && !b.end) everyone(`${moverName} won the cryptid duel.`, `end:${round}`);
      else if (round > b.rounds.length) {
        const last = after.rounds[round - 1]!;
        const how = last.w === -1 ? "A tie this round." : DUEL_PICKS.find((p) => p.id === (last.w === 0 ? last.a : last.b))?.how ?? "";
        everyone(`${how}. Pick again!`, `round:${round}:${Object.values(after.wins).join(".")}`);
      } else if (!after.end && after.picks.some(Boolean)) everyone(`${moverName} picked a fighter. Your move!`, `pick:${round}:${Object.values(after.wins).join(".")}`);
      else if (!after.end && b.end) everyone(`${moverName} wants a rematch in the cryptid duel.`, `again:${Object.values(after.wins).join(".")}`);
      break;
    }
    case "hotcold": {
      const b = before as HotColdGame;
      const round = Object.values(after.wins).reduce((n, w) => n + w, 0);
      if (after.pin && !b.pin) everyone(`${moverName} hid a pin on the map. Go find it!`, `hid:${round}`);
      else if (after.end && !b.end) everyone(after.end.found ? `${moverName} found your pin in ${after.guesses.length}!` : `Your pin got away. ${moverName} didn't find it.`, `end:${round}`);
      else if (!after.pin && b.end) everyone(`${moverName} wants another round of hot or cold.`, `again:${round}`);
      break;
    }
    case "twenty": {
      const b = before as TwentyGame;
      const round = Object.values(after.wins).reduce((n, w) => n + w, 0);
      if (after.secret && !b.secret) everyone(`${moverName} is thinking of ${after.cat?.replace(/^(A|An) /, (m) => m.toLowerCase()) ?? "something"}. Ask away!`, `think:${round}`);
      else if (after.end && !b.end) {
        if (after.end.by) {
          tell(after.end.by, `You got it! It was ${after.secret}.`, `end:${round}`);
          others.filter((o) => o !== after.end?.by).forEach((o) => tell(o, `${name(after.end!.by!)} got it: ${after.secret}.`, `end:${round}`));
        } else everyone(after.picker === mover ? `Nobody got it. It was ${after.secret}.` : `${moverName} gave up. It was ${after.secret}.`, `end:${round}`);
      }
      else if (after.qs.length > b.qs.length) {
        const q = after.qs[after.qs.length - 1]!;
        tell(after.picker, q.guess ? `${moverName} guessed: is it ${q.q.replace(/\?$/, "")}?` : `${moverName} asked: ${q.q}`, `ask:${round}:${after.qs.length}`);
      } else {
        const i = after.qs.findIndex((q, at) => q.a && !b.qs[at]?.a);
        const q = after.qs[i];
        if (q?.a) tell(q.by, `${moverName}: ${q.a === "dunno" ? "not sure" : q.a === "sort of" ? "sort of" : q.a === "wrong" ? "nope" : q.a} (${q.q.slice(0, 60)})`, `answer:${round}:${i}`);
        else if (!after.secret && b.end) tell(after.picker, `Your turn to think of something in twenty questions.`, `pick:${round}`);
      }
      break;
    }
    case "roadtrivia":
    case "quiz": {
      const b = before as TriviaGame;
      const what = after.k === "quiz" ? "trivia" : "road trip trivia";
      if (after.end && !b.end) {
        const best = Math.max(0, ...Object.values(after.score));
        const top = Object.entries(after.score).filter(([, p]) => p === best && best > 0).map(([who]) => who);
        everyone(top.length ? `${top.map((w) => (w === mover ? moverName : name(w))).join(" and ")} won ${what}, ${best} of ${after.qs.length}.` : `${what.charAt(0).toUpperCase()}${what.slice(1)}'s over. Nobody scored!`, `end:${after.round}`);
      } else if (!after.end && b.end) everyone(`${moverName} started another round of ${what}.`, `again:${after.round}`);
      else if (after.k === "quiz" && after.topic && !b.topic) everyone(`${moverName} started a round of trivia: ${QUIZ_TOPICS.find((t) => t.id === after.topic)?.name ?? "anything"}. Answer away!`, `topic:${after.round}`);
      else if (Object.keys(b.picks).length === 0 && Object.keys(after.picks).length === 1 && after.n === b.n) {
        others.filter((o) => !(o in after.picks)).forEach((o) => tell(o, `${moverName} answered trivia question ${after.n + 1}. Your turn!`, `q:${after.round}:${after.n}`));
      }
      break;
    }
    case "draw": {
      const b = before as DrawGame;
      const r = after.round;
      if (after.strokes && !b.strokes) everyone(`${moverName} drew something for you to guess. Tap Start when you're ready: you get ${DRAW_SECONDS} seconds.`, `drew:${r}`);
      else if (after.end && !b.end) {
        if (after.end.by) {
          tell(after.drawer, `${moverName} guessed your drawing: ${after.word}.`, `end:${r}`);
          others.filter((o) => o !== after.drawer).forEach((o) => tell(o, `${moverName} guessed it: ${after.word}.`, `end:${r}`));
        } else everyone(`Time's up! The drawing was ${after.word}.`, `end:${r}`);
      } else if (!after.end && b.end) tell(after.drawer, `Your turn to draw.`, `turn:${r}`);
      break;
    }
    case "ships": {
      const b = before as ShipsGame;
      const placed = after.fleets.filter(Boolean).length;
      const round = Object.values(after.wins).reduce((n, w) => n + w, 0);
      if (placed > b.fleets.filter(Boolean).length) {
        if (placed === 2 && after.seats[after.turn] === mover) everyone(`${moverName}'s ships are out too. They fire first.`, `ready:${round}`);
        else if (placed === 2) tell(after.seats[after.turn], `Both fleets are out. Your shot!`, `ready:${round}`);
        else everyone(`${moverName} placed their ships in battleship. Place yours!`, `placed:${round}`);
      } else if (after.end && !b.end) everyone(`${moverName} sank all your ships.`, `end:${round}`);
      else if (!after.end && b.end) everyone(`${moverName} wants another round of battleship.`, `again:${round}`);
      else {
        const seat = after.seats.indexOf(mover);
        const shot = after.shots[seat]?.at(-1);
        const n = after.shots.reduce((t, l) => t + l.length, 0);
        if (shot) tell(after.seats[after.turn], shot.sunk ? `${moverName} sank one of your ships. Your shot!` : shot.hit ? `${moverName} hit a ship. Your shot!` : `${moverName} missed. Your shot!`, `shot:${round}:${n}`);
      }
      break;
    }
    case "madlibs": {
      const b = before as MadlibsGame;
      const r = after.round;
      const title = after.tale !== null ? TALES[after.tale]?.t ?? "a story" : "a story";
      if (after.tale !== null && b.tale === null && after.mode === "turns") everyone(`${moverName} started a Mad Libs. Give them a word!`, `start:${r}`);
      else if (after.done && !b.done) everyone(after.mode === "solo" ? `${moverName} finished a Mad Libs: “${title}.” Read it!` : `Your Mad Libs is done: “${title}.” Read it!`, `done:${r}`);
      else if (after.mode === "turns" && after.words.length > b.words.length && !after.done) {
        const next = taleBlanks(TALES[after.tale!]!.s)[after.words.length] ?? "word";
        everyone(`Your turn in Mad Libs: ${next}.`, `fill:${r}:${after.words.length}`);
      }
      break;
    }
    case "wyrroad":
    case "wyr": {
      // Once a question: the first pick on it tells the ones who haven't.
      const b = before as WyrGame;
      if (Object.keys(b.picks).length === 0 && Object.keys(after.picks).length === 1 && after.n === b.n) {
        others.filter((o) => !(o in after.picks)).forEach((o) => tell(o, `${moverName} answered a would-you-rather. Your turn!`, `q:${after.n}`));
      } else if (after.n === b.n && Object.keys(after.picks).length >= people.length && Object.keys(b.picks).length < people.length) {
        // The last one in: the ones waiting can go on.
        others.forEach((o) => tell(o, `${moverName} picked too. On to the next would-you-rather!`, `all:${after.n}`));
      }
      break;
    }
  }
  return out;
}
