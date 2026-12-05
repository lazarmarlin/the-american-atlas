// Chat games' rules (src/lib/game-rules.ts): turns, wins, and secrets kept from the other player.
//   npx tsx --tsconfig tsconfig.json tests/game-rules-test.mts
import { applyMove, newGame, viewFor, waitingOn, wyrQuestion, GameError, type GameMove, type GameState } from "../src/lib/game-rules.ts";
import { TWENTY, WYR_ANY, WYR_ROAD } from "../src/lib/game-decks.ts";

let fails = 0;
const check = (ok: unknown, what: string) => {
  if (ok) console.log("ok  ", what);
  else {
    fails++;
    console.log("FAIL", what);
  }
};
const A = "alice";
const B = "bob";
const C = "cat";
const people = [A, B, C];
const play = (s: GameState, who: string, move: GameMove) => applyMove(s, move, who, people);
const refused = (fn: () => unknown) => {
  try {
    fn();
    return false;
  } catch (err) {
    return err instanceof GameError;
  }
};

// Tic-tac-toe
let t = newGame("ttt", A);
check(refused(() => play(t, B, { t: "cell", i: 0 })), "ttt: the second player can't go first");
t = play(t, A, { t: "cell", i: 0 });
check(refused(() => play(t, A, { t: "cell", i: 1 })), "ttt: no two moves in a row");
t = play(t, B, { t: "cell", i: 3 });
check(t.k === "ttt" && t.seats[1] === B, "ttt: the first to answer takes the second seat");
check(refused(() => play(t, C, { t: "cell", i: 4 })), "ttt: a third person can't play");
check(refused(() => play(t, A, { t: "cell", i: 3 })), "ttt: a taken square is refused");
t = play(t, A, { t: "cell", i: 1 });
t = play(t, B, { t: "cell", i: 4 });
t = play(t, A, { t: "cell", i: 2 });
check(t.k === "ttt" && t.end?.seat === 0 && t.end.line.join() === "0,1,2" && t.wins[A] === 1, "ttt: three across wins");
check(refused(() => play(t, B, { t: "cell", i: 8 })), "ttt: no moves after it's won");
t = play(t, B, { t: "again" });
check(t.k === "ttt" && !t.end && t.turn === 1 && t.cells === ".........", "ttt: again, and the other one starts");

// Four in a row
let f = newGame("four", A);
for (let i = 0; i < 3; i++) {
  f = play(f, A, { t: "cell", i: 0 });
  f = play(f, B, { t: "cell", i: 1 });
}
check(f.k === "four" && f.cells[35] === "0" && f.cells[28] === "0" && f.cells[36] === "1", "four: pieces drop to the bottom");
f = play(f, A, { t: "cell", i: 0 });
check(f.k === "four" && f.end?.seat === 0 && f.end.line.length === 4, "four: four down wins");
let d4 = newGame("four", A);
// A diagonal for the first seat: columns 0..3 rising.
for (const [who, col] of [[A, 0], [B, 1], [A, 1], [B, 2], [A, 2], [B, 3], [A, 2], [B, 3], [A, 3], [B, 6], [A, 3]] as const) d4 = play(d4, who, { t: "cell", i: col });
check(d4.k === "four" && d4.end?.seat === 0, "four: a diagonal wins");
let full = newGame("four", A);
for (let i = 0; i < 6; i++) full = play(full, i % 2 ? B : A, { t: "cell", i: 6 });
check(refused(() => play(full, A, { t: "cell", i: 6 })), "four: a full column is refused");

// Cryptid duel
let d = newGame("duel", A);
d = play(d, A, { t: "duel", pick: "bigfoot" });
const bobSees = viewFor(d, B);
check(bobSees.k === "duel" && bobSees.picks[0] !== "bigfoot" && bobSees.picks[0] !== null, "duel: they see you've picked, not what");
check(refused(() => play(d, A, { t: "duel", pick: "ufo" })), "duel: one pick a round");
d = play(d, B, { t: "duel", pick: "jackalope" });
check(d.k === "duel" && d.rounds[0]?.w === 0 && d.picks.every((p) => p === null), "duel: Bigfoot stomps the jackalope");
for (const [a, b] of [["ufo", "bigfoot"], ["jackalope", "ufo"]] as const) {
  d = play(d, A, { t: "duel", pick: a });
  d = play(d, B, { t: "duel", pick: b });
}
check(d.k === "duel" && d.end?.seat === 0 && d.wins[A] === 1, "duel: first to three takes it");

// Hot or cold
let h = newGame("hotcold", A);
check(refused(() => play(h, B, { t: "hide", spot: { x: 500, y: 300, st: "KS" } })), "hotcold: only the hider hides");
check(refused(() => play(h, A, { t: "hide", spot: { x: 200, y: 500, st: "AK" } })), "hotcold: lower 48 only");
h = play(h, A, { t: "hide", spot: { x: 500, y: 300, st: "KS" } });
const seen = viewFor(h, B);
check(seen.k === "hotcold" && seen.pin?.x === -1 && seen.pin?.st === "", "hotcold: the seeker can't see the pin");
check(refused(() => play(h, A, { t: "seek", spot: { x: 400, y: 300, st: "CO" } })), "hotcold: the hider can't seek");
h = play(h, B, { t: "seek", spot: { x: 800, y: 100, st: "ME" } });
h = play(h, B, { t: "seek", spot: { x: 560, y: 300, st: "MO" } });
check(h.k === "hotcold" && h.guesses[0].heat === "freezing" && h.guesses[1].trend === "warmer" && h.guesses[1].heat !== "freezing", "hotcold: freezing far away, warmer when closer");
const seekerView = viewFor(h, B);
check(seekerView.k === "hotcold" && seekerView.guesses.every((g) => g.mi === undefined), "hotcold: no miles for the seeker till it's over");
h = play(h, B, { t: "seek", spot: { x: 505, y: 304, st: "KS" } });
check(h.k === "hotcold" && h.end?.found === true && h.wins[B] === 1, "hotcold: close enough is found");
check(viewFor(h, B).k === "hotcold" && (viewFor(h, B) as typeof h).pin?.x === 500, "hotcold: the pin shows once it's over");
h = play(h, A, { t: "again" });
check(h.k === "hotcold" && h.hider === 1 && !h.pin, "hotcold: swap who hides");

// Twenty questions
let q = newGame("twenty", A);
check(refused(() => play(q, B, { t: "ask", q: "Is it big?", guess: false })), "twenty: no questions before there's a thing");
q = play(q, A, { t: "secret", text: "moose", cat: "An animal" });
check(viewFor(q, B).k === "twenty" && (viewFor(q, B) as typeof q).secret === "?", "twenty: the answer is hidden");
q = play(q, B, { t: "ask", q: "Is it big?", guess: false });
check(refused(() => play(q, B, { t: "ask", q: "Is it brown?", guess: false })), "twenty: wait for an answer");
q = play(q, C, { t: "ask", q: "Does it live in the woods?", guess: false });
check(refused(() => play(q, B, { t: "answer", i: 0, a: "yes" })), "twenty: only the thinker answers");
q = play(q, A, { t: "answer", i: 0, a: "yes" });
q = play(q, A, { t: "answer", i: 1, a: "yes" });
check(refused(() => play(q, A, { t: "answer", i: 0, a: "no" })), "twenty: answered stays answered");
q = play(q, B, { t: "ask", q: "a moose", guess: true });
check(refused(() => play(q, A, { t: "answer", i: 2, a: "yes" })), "twenty: a guess is right or wrong");
q = play(q, A, { t: "answer", i: 2, a: "right" });
check(q.k === "twenty" && q.end?.by === B && q.wins[B] === 1, "twenty: a right guess wins");
check(waitingOn(q).length === 0, "twenty: nobody's turn once it's over");
q = play(q, B, { t: "again" });
check(q.k === "twenty" && q.picker === B && !q.secret && !q.qs.length, "twenty: the next round is someone else's");
check(refused(() => play(q, B, { t: "again" })), "twenty: again before it's over is refused");
q = play(q, B, { t: "secret", text: "kazoo", cat: "A musical instrument" });
q = play(q, A, { t: "giveup" });
check(q.k === "twenty" && q.end?.by === null && q.wins[B] === 2, "twenty: giving up hands it to the thinker");
q = play(q, A, { t: "again" });
check(q.k === "twenty" && q.picker === C, "twenty: everyone gets a turn thinking");

// Would you rather
let w = newGame("wyrroad", A, 12345);
const first = wyrQuestion(w as Extract<GameState, { k: "wyrroad" }>);
check(Array.isArray(first) && first.length === 2, "wyr: a question with two sides");
check(refused(() => play(w, A, { t: "next" })), "wyr: pick before moving on");
w = play(w, A, { t: "pick", side: 1 });
const bobWyr = viewFor(w, B);
check(bobWyr.k === "wyrroad" && bobWyr.picks[A] !== 1, "wyr: you don't see their pick till you pick");
w = play(w, B, { t: "pick", side: 1 });
check(viewFor(w, B).k === "wyrroad" && (viewFor(w, B) as typeof w).picks[A] === 1, "wyr: then you do");
w = play(w, B, { t: "next" });
check(w.k === "wyrroad" && w.n === 1 && w.past.length === 1 && Object.keys(w.picks).length === 0, "wyr: next question");
const g = newGame("wyr", A, 7) as Extract<GameState, { k: "wyr" }>;
const seenQs = new Set<string>();
for (let n = 0; n < WYR_ANY.length; n++) seenQs.add(wyrQuestion(g, n).join("|"));
check(seenQs.size === WYR_ANY.length, "wyr: every question once before any repeats");

// Road trip trivia (questions come from the server; here, made up)
let r = newGame("roadtrivia", A) as Extract<GameState, { k: "roadtrivia" }>;
r = { ...r, qs: [
  { q: "Who's been to Mammoth Cave?", choices: [`@${A}`, `@${B}`, "@all"], a: 2, about: "you" },
  { q: "Capital of Ohio?", choices: ["Columbus", "Dayton", "Toledo", "Akron"], a: 0, about: "road" },
] };
const two = [A, B];
const tplay = (s: GameState, who: string, move: GameMove) => applyMove(s, move, who, two);
check(refused(() => tplay(r, A, { t: "next" })), "trivia: answer before moving on");
const hidden = viewFor(r, B) as typeof r;
check(hidden.qs[0].a === -1 && hidden.qs[1].q === "", "trivia: no answer, and no questions ahead, till you've answered");
let t1 = tplay(r, A, { t: "choose", pick: 2 }) as typeof r;
check((viewFor(t1, B) as typeof r).picks[A] === -1, "trivia: their pick hidden till you pick");
check(refused(() => tplay(t1, A, { t: "choose", pick: 1 })), "trivia: one answer each");
check(refused(() => tplay(t1, A, { t: "next" })), "trivia: wait for the others (two players)");
t1 = tplay(t1, B, { t: "choose", pick: 0 }) as typeof r;
check(t1.score[A] === 1 && !t1.score[B], "trivia: a point for the right answer");
t1 = tplay(t1, B, { t: "next" }) as typeof r;
check(t1.n === 1 && !Object.keys(t1.picks).length, "trivia: next question");
t1 = tplay(tplay(t1, A, { t: "choose", pick: 1 }), B, { t: "choose", pick: 0 }) as typeof r;
t1 = tplay(t1, A, { t: "next" }) as typeof r;
check(t1.end && t1.wins[A] === 1 && t1.wins[B] === 1, "trivia: a tie at the top: both take it");
t1 = tplay(t1, B, { t: "again" }) as typeof r;
check(!t1.end && !t1.qs.length && t1.round === 2, "trivia: again clears the questions for new ones");

// The decks
check(WYR_ROAD.length >= 120 && WYR_ANY.length >= 150, `decks: ${WYR_ROAD.length} road and ${WYR_ANY.length} other would-you-rathers`);
const things = TWENTY.reduce((n, c) => n + c.things.length, 0);
check(things >= 1000 && TWENTY.every((c) => c.things.length >= 30), `decks: ${things} twenty-questions things in ${TWENTY.length} kinds`);
const dupes = TWENTY.flatMap((c) => c.things.filter((t, i) => c.things.findIndex((u) => u.toLowerCase() === t.toLowerCase()) !== i));
check(!dupes.length, "decks: no repeats within a kind");

if (fails) {
  console.log(`\n${fails} failed`);
  process.exit(1);
}
console.log("\nALL PASS");
