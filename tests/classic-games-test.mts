// The classic chat games' rules (src/lib/classic-games.ts), played through game-rules.ts's applyMove
// like the server does: turns, wins, the hidden parts, and the moves that aren't allowed.
//   npx tsx --tsconfig tsconfig.json tests/classic-games-test.mts
import { applyMove, newGame, viewFor, waitingOn, myTurnIn, gameLine, nudgesFor, type GameState, type GameMove } from "../src/lib/game-rules";
import { boxLines, checkersMoves, codeScore, diceScore, diceTotal, dotsLineOn, onGrid, reversiMoves, categoryScores, gridScores, hangmanShown, DOTS_STATES, type DotsGame } from "../src/lib/classic-games";

let fails = 0;
const check = (label: string, ok: unknown, extra?: unknown) => {
  if (!ok) fails++;
  console.log((ok ? "PASS " : "FAIL ") + label, ok ? "" : JSON.stringify(extra ?? "").slice(0, 300));
};
const A = "ana";
const B = "ben";
const people = [A, B];
const play = (s: GameState, move: GameMove, who: string) => applyMove(s, move, who, people);
const refuses = (s: GameState, move: GameMove, who: string, re: RegExp) => {
  try {
    play(s, move, who);
    return false;
  } catch (e) {
    return re.test(String((e as Error).message));
  }
};
const name = (id: string) => (id === A ? "Ana" : "Ben");

// Hangman
{
  let s = newGame("hangman", A);
  check("hangman: the setter picks first", waitingOn(s)[0] === A && myTurnIn(s, A) === "Your turn to pick a word");
  s = play(s, { t: "secret", text: "Ohio", cat: "A state" }, A);
  check("hangman: guessers see blanks, not the word", (viewFor(s, B) as { secret: string }).secret === "____" && (viewFor(s, A) as { secret: string }).secret === "OHIO");
  check("hangman: the setter can't guess", refuses(s, { t: "letter", ch: "o" }, A, /others guess/));
  s = play(s, { t: "letter", ch: "o" }, B);
  s = play(s, { t: "letter", ch: "z" }, B);
  check("hangman: a miss counts", (s as { misses: number }).misses === 1 && hangmanShown("OHIO", (s as { letters: string }).letters) === "O__O");
  check("hangman: a letter only once", refuses(s, { t: "letter", ch: "O" }, B, /tried/));
  s = play(s, { t: "guess", text: "ohio" }, B);
  check("hangman: solving wins", (s as { end: { won: boolean; by: string } }).end?.won && (s as { wins: Record<string, number> }).wins[B] === 1);
  s = play(s, { t: "again" }, B);
  check("hangman: the next round, the other picks", (s as { setter: string }).setter === B);
  s = play(s, { t: "random", pick: { text: "Kalamazoo", cat: "A place" } }, B);
  for (const ch of "QWXYJVU") if (!(s as { end: unknown }).end) s = play(s, { t: "letter", ch }, A);
  check("hangman: seven misses and the car's towed (the setter wins)", (s as { end: { won: boolean } }).end?.won === false && (s as { wins: Record<string, number> }).wins[B] === 2);
}

// Dots and boxes
{
  let s = newGame("dots", A) as DotsGame;
  check("dots: a 5 by 5 square board to start", s.w === 5 && s.h === 5 && s.lines.length === 6 * 5 + 5 * 6);
  s = play(s, { t: "shape", st: "TX" }, A) as DotsGame;
  check("dots: Texas's shape", s.shape === "TX" && s.mask.includes("0") && s.boxes.includes(" "));
  const off = [...s.lines].findIndex((_, i) => !dotsLineOn(s, i));
  check("dots: lines outside the state aren't on the board", off >= 0 && refuses(s, { t: "line", i: off }, A, /not a line/));
  s = play(s, { t: "shape", st: "sq" }, A) as DotsGame;
  // Box (0, 0): A draws three sides, B the fourth: B takes it and goes again.
  const [top, bottom, left, right] = boxLines(5, 5, 0, 0);
  s = play(s, { t: "line", i: top }, A) as DotsGame;
  check("dots: the second player takes the seat on their turn", s.turn === 1);
  s = play(s, { t: "line", i: bottom }, B) as DotsGame;
  s = play(s, { t: "line", i: left }, A) as DotsGame;
  s = play(s, { t: "line", i: right }, B) as DotsGame;
  check("dots: closing a box takes it, and the same player goes again", s.boxes[0] === "1" && s.turn === 1);
  check("dots: can't change the board once started", refuses(s, { t: "shape", st: "OH" }, A, /before the first line/));
  // Play the rest out: each turn, a line that doesn't give away a box if there is one.
  let guard = 0;
  while (!s.end && guard++ < 200) {
    const who = s.seats[s.turn]!;
    const free = Array.from(s.lines, (_, i) => i).filter((i) => s.lines[i] === "0" && dotsLineOn(s, i));
    s = play(s, { t: "line", i: free[0]! }, who) as DotsGame;
  }
  check("dots: every box taken ends it, with a winner", s.end && !s.boxes.includes(".") && Object.values(s.wins).reduce((a, b) => a + b, 0) + s.draws === 1, s.end);
  check("dots: random states are real ones", DOTS_STATES.includes("TX") && !DOTS_STATES.includes("HI"));
}

// Checkers
{
  let s = newGame("checkers", A) as Extract<GameState, { k: "checkers" }>;
  check("checkers: 12 pieces each", s.cells.split("a").length - 1 === 12 && s.cells.split("b").length - 1 === 12);
  check("checkers: 7 opening moves", checkersMoves(s.cells, 0).length === 7);
  check("checkers: pieces don't go backwards", refuses(s, { t: "move", from: 40, to: 49 }, A, /can't go/));
  s = play(s, { t: "move", from: 42, to: 35 }, A) as typeof s;
  s = play(s, { t: "move", from: 21, to: 28 }, B) as typeof s;
  check("checkers: a jump has to be taken", checkersMoves(s.cells, 0).every(([, , j]) => j >= 0) && refuses(s, { t: "move", from: 40, to: 33 }, A, /have to jump/));
  s = play(s, { t: "move", from: 35, to: 21 }, A) as typeof s;
  check("checkers: the jumped piece is gone", s.cells[28] === "." && s.cells[21] === "a");
  // Crowning: a lone piece walks to the far row.
  const lone = ".".repeat(64).split("");
  lone[9 * 1 + 0] = "."; // keep 64
  const cells = Array(64).fill(".");
  cells[10] = "a";
  cells[62] = "b";
  let k = { ...s, cells: cells.join(""), turn: 0 as const, chain: null, end: null };
  k = play(k, { t: "move", from: 10, to: 1 }, A) as typeof s;
  check("checkers: reaching the far row crowns it", k.cells[1] === "A");
  const trap = Array(64).fill(".");
  trap[9] = "b";
  trap[18] = "a";
  let t = { ...s, cells: trap.join(""), turn: 0 as const, chain: null, end: null };
  t = play(t, { t: "move", from: 18, to: 0 }, A) as typeof s;
  check("checkers: taking the last piece wins", t.end?.seat === 0);
}

// Reversi
{
  let s = newGame("reversi", A) as Extract<GameState, { k: "reversi" }>;
  check("reversi: four opening moves", reversiMoves(s.cells, 0).length === 4);
  check("reversi: a square that flips nothing isn't a move", refuses(s, { t: "cell", i: 0 }, A, /doesn't turn/));
  s = play(s, { t: "cell", i: reversiMoves(s.cells, 0)[0]! }, A) as typeof s;
  check("reversi: a move flips a piece", s.cells.split("0").length - 1 === 4 && s.turn === 1);
  let guard = 0;
  while (!s.end && guard++ < 70) {
    const who = s.seats[s.turn] ?? B;
    s = play(s, { t: "cell", i: reversiMoves(s.cells, s.turn)[0]! }, who) as typeof s;
  }
  check("reversi: played out, it ends", Boolean(s.end));
}

// Mancala
{
  let s = newGame("mancala", A) as Extract<GameState, { k: "mancala" }>;
  s = play(s, { t: "cell", i: 2 }, A) as typeof s;
  check("mancala: the last stone in your store: go again", s.pits[6] === 1 && s.turn === 0 && s.note === "again");
  check("mancala: an empty cup can't be played", refuses(s, { t: "cell", i: 2 }, A, /empty/));
  s = play(s, { t: "cell", i: 5 }, A) as typeof s;
  check("mancala: then the other player", s.turn === 1);
  let guard = 0;
  while (!s.end && guard++ < 300) {
    const seat = s.turn;
    const who = s.seats[seat] ?? B;
    const base = seat === 0 ? 0 : 7;
    const n = [0, 1, 2, 3, 4, 5].find((i) => s.pits[base + i]! > 0)!;
    s = play(s, { t: "cell", i: n }, who) as typeof s;
  }
  check("mancala: played out, 48 stones in the stores", s.end && s.pits[6]! + s.pits[13]! === 48);
}

// Memory match
{
  let s = newGame("memory", A) as Extract<GameState, { k: "memory" }>;
  check("memory: the cards are hidden", (viewFor(s, B) as typeof s).deck.every((d) => d === -1));
  const pairOf = (i: number) => s.deck.findIndex((d, j) => j !== i && d === s.deck[i]);
  const miss = s.deck.findIndex((d, j) => j > 0 && d !== s.deck[0]);
  s = play(s, { t: "cell", i: 0 }, A) as typeof s;
  s = play(s, { t: "cell", i: miss }, A) as typeof s;
  check("memory: no match: they stay up, and it's the other's turn", s.turn === 1 && s.up.length === 2 && (viewFor(s, B) as typeof s).deck[0] !== -1);
  const i = 0;
  s = play(s, { t: "cell", i }, B) as typeof s;
  s = play(s, { t: "cell", i: pairOf(i) }, B) as typeof s;
  check("memory: a pair: kept, and go again", s.found[i] === "1" && s.turn === 1);
}

// Code breaker
{
  check("codes: scoring", JSON.stringify(codeScore([0, 1, 2, 3], [0, 2, 1, 5])) === JSON.stringify({ right: 1, close: 2 }) && JSON.stringify(codeScore([1, 1, 2, 2], [1, 2, 1, 1])) === JSON.stringify({ right: 1, close: 2 }));
  let s = newGame("codes", A);
  s = play(s, { t: "code", code: [0, 1, 2, 3] }, A);
  check("codes: hidden from the guesser", (viewFor(s, B) as { code: number[] }).code.every((c) => c === -1));
  s = play(s, { t: "try", code: [3, 2, 1, 0] }, B);
  s = play(s, { t: "try", code: [0, 1, 2, 3] }, B);
  check("codes: cracked", (s as { end: { cracked: boolean } }).end?.cracked && gameLine(s, name).includes("cracked it in 2"));
}

// Word chain
{
  let s = newGame("wordchain", A);
  s = play(s, { t: "say", text: "ohio", place: "Ohio" }, A);
  check("chain: not a place: refused", refuses(s, { t: "say", text: "zzz", place: null }, B, /isn't a state/));
  check("chain: the wrong letter: refused", refuses(s, { t: "say", text: "Texas", place: "Texas" }, B, /start with O/));
  s = play(s, { t: "say", text: "Omaha", place: "Omaha" }, B);
  s = play(s, { t: "say", text: "alabama", place: "Alabama" }, A);
  check("chain: said before: refused", refuses(s, { t: "say", text: "Alabama", place: "Alabama" }, B, /been said/));
  s = play(s, { t: "giveup" }, A);
  check("chain: giving up hands the win over", (s as { wins: Record<string, number> }).wins[B] === 1);
}

// Categories
{
  let s = newGame("categories", A) as Extract<GameState, { k: "categories" }>;
  const L = s.letter;
  s = play(s, { t: "answers", list: [`${L}aaa`, `${L}bbb`, "zzz", "", `${L}same`] }, A) as typeof s;
  check("categories: the other's answers hidden till both are in", (viewFor(s, B) as typeof s).answers[0]!.every((a) => a === ""));
  s = play(s, { t: "answers", list: [`${L}ccc`, "", "", "", `${L}same`] }, B) as typeof s;
  check("categories: scored (the letter, and matching answers don't count)", JSON.stringify(categoryScores(s)) === JSON.stringify([2, 1]), categoryScores(s));
  check("categories: the round's win", s.wins[A] === 1);
  s = play(s, { t: "strike", seat: 0, i: 0 }, B) as typeof s;
  s = play(s, { t: "strike", seat: 0, i: 1 }, B) as typeof s;
  check("categories: struck answers come off, and the win moves", JSON.stringify(categoryScores(s)) === JSON.stringify([0, 1]) && s.wins[B] === 1 && !s.wins[A], s.wins);
}

// Word grid
{
  let s = newGame("wordgrid", A) as Extract<GameState, { k: "wordgrid" }>;
  s = { ...s, grid: "CATSXXXXXXXXXXXX" };
  check("grid: tracing", onGrid(s.grid, "cats") && onGrid(s.grid, "cat") && !onGrid(s.grid, "tac") === false && !onGrid(s.grid, "dog"));
  s = play(s, { t: "words", words: ["cats", "dog", "cat"], places: [false, false, false] }, A) as typeof s;
  check("grid: words not on the grid are dropped", s.words[0]!.map((w) => w.w).join() === "CATS,CAT");
  s = play(s, { t: "words", words: ["cat"], places: [false] }, B) as typeof s;
  check("grid: a word both found doesn't count", JSON.stringify(gridScores(s)) === JSON.stringify([1, 0]));
}

// Road dice
{
  check("dice: scoring", diceScore([2, 2, 3, 3, 3], 8) === 25 && diceScore([1, 2, 3, 4, 6], 9) === 30 && diceScore([2, 3, 4, 5, 6], 10) === 40 && diceScore([5, 5, 5, 5, 5], 11) === 50 && diceScore([5, 5, 5, 2, 1], 4) === 15);
  check("dice: the top-half bonus", diceTotal([3, 6, 9, 12, 15, 18, 0, 0, 0, 0, 0, 0, 0]) === 63 + 35);
  let s = newGame("dice", A) as Extract<GameState, { k: "dice" }>;
  check("dice: roll before scoring", refuses(s, { t: "score", cat: 12 }, A, /Roll first/));
  s = play(s, { t: "roll", keep: [] }, A) as typeof s;
  s = play(s, { t: "roll", keep: [true, true, false, false, false] }, A) as typeof s;
  const kept = s.dice.slice(0, 2).join();
  s = play(s, { t: "roll", keep: [true, true, false, false, false] }, A) as typeof s;
  check("dice: kept dice stay", s.dice.slice(0, 2).join() === kept && s.rolls === 3);
  check("dice: three rolls a turn", refuses(s, { t: "roll", keep: [] }, A, /three rolls/));
  s = play(s, { t: "score", cat: 12 }, A) as typeof s;
  check("dice: scored, the other's turn", s.cards[0]![12] !== null && s.turn === 1);
  let guard = 0;
  while (!s.end && guard++ < 100) {
    const who = s.seats[s.turn] ?? B;
    s = play(s, { t: "roll", keep: [] }, who) as typeof s;
    const box = s.cards[s.turn]!.findIndex((v) => v === null);
    s = play(s, { t: "score", cat: box }, who) as typeof s;
  }
  check("dice: thirteen boxes each and it ends", s.end && s.cards.every((c) => c.every((v) => v !== null)));
}

// Notifications
{
  const s0 = newGame("reversi", A);
  const s1 = play(s0, { t: "cell", i: reversiMoves((s0 as { cells: string }).cells, 0)[0]! }, A);
  const n = nudgesFor(s0, s1, A, name, people);
  check("a move tells the other it's their turn", n.length === 1 && n[0]!.to === B && /Your turn in reversi/.test(n[0]!.body), n);
}

console.log(fails ? `${fails} FAILED` : "all passed");
process.exit(fails ? 1 : 0);
