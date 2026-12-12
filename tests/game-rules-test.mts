// Chat games' rules (src/lib/game-rules.ts): turns, wins, and secrets kept from the other player.
//   npx tsx --tsconfig tsconfig.json tests/game-rules-test.mts
import { applyMove, newGame, viewFor, waitingOn, wyrQuestion, GameError, randomFleet, sameWord, nudgesFor, type GameMove, type GameState, type DrawGame, type ShipsGame } from "../src/lib/game-rules.ts";
import { DRAW_WORDS, TWENTY, WYR_ANY, WYR_ROAD } from "../src/lib/game-decks.ts";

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
{
  // Two of you: no skipping past the other one before they've picked.
  const duo = applyMove(newGame("wyr", A, 3), { t: "pick", side: 0 }, A, [A, B]);
  check(refused(() => applyMove(duo, { t: "next" }, A, [A, B])), "wyr: Next waits for the other one to pick");
  const both = applyMove(duo, { t: "pick", side: 1 }, B, [A, B]);
  check(applyMove(both, { t: "next" }, A, [A, B]).k === "wyr", "wyr: then on you go");
}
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

// --- Draw it
{
  const t0 = 1_000_000;
  const at = (s: GameState, who: string, move: GameMove, now: number) => applyMove(s, move, who, people, now);
  let d = newGame("draw", A, t0) as DrawGame;
  check(d.choices.length === 3 && new Set(d.choices).size === 3, "draw: three different things to pick from");
  check((viewFor(d, B) as DrawGame).choices.length === 0, "draw: the others don't see the choices");
  check(refused(() => at(d, B, { t: "word", i: 0 }, t0)), "draw: only the drawer picks");
  d = at(d, A, { t: "word", i: 1 }, t0) as DrawGame;
  const word = d.word!;
  check(word === d.choices[1], "draw: picks the word");
  const shape = (viewFor(d, B) as DrawGame).word!;
  check(shape.length === word.length && !/[a-z]/i.test(shape), "draw: the others see only its shape");
  check(refused(() => at(d, B, { t: "guess", text: word }, t0)), "draw: no guessing before the drawing");
  check(refused(() => at(d, A, { t: "draw", strokes: [] }, t0)), "draw: an empty drawing isn't sent");
  check(refused(() => at(d, A, { t: "draw", strokes: [{ c: 0, w: 2, d: "zzzz" }] }, t0)), "draw: points past 999 refused");
  d = at(d, A, { t: "draw", strokes: [{ c: 1, w: 2, d: "0a0a0b0b2s2s" }] }, t0 + 5000) as DrawGame;
  check(d.sentAt === t0 + 5000 && d.startedAt === null, "draw: sent, but the minute hasn't started");
  check(nudgesFor({ ...d, strokes: null }, d, A, (x) => x, people).length === 2, "draw: the others hear it's ready");
  const blank = viewFor(d, B) as DrawGame;
  check(Array.isArray(blank.strokes) && blank.strokes.length === 0, "draw: before Start, a guesser knows there's a drawing but doesn't get it");
  check((viewFor(d, A) as DrawGame).strokes!.length === 1, "draw: the drawer still sees it");
  check(refused(() => at(d, B, { t: "guess", text: word }, t0 + 6000)), "draw: no guessing before Start");
  check(refused(() => at(d, B, { t: "timeup" }, t0 + 5000 + 120_000)), "draw: no time-up before Start, however long it's been");
  check(refused(() => at(d, A, { t: "start" }, t0 + 6000)), "draw: the drawer can't start it for them");
  // Bob looks at it a whole day later: Start, and the minute runs from there.
  const t1 = t0 + 86_400_000;
  d = at(d, B, { t: "start" }, t1) as DrawGame;
  check(d.startedAt === t1 && (viewFor(d, B) as DrawGame).strokes!.length === 1, "draw: Start shows the drawing and starts the minute");
  check(at(d, C, { t: "start" }, t1 + 5000) === d, "draw: a second Start doesn't restart the clock");
  check(refused(() => at(d, A, { t: "guess", text: "x" }, t1 + 1000)), "draw: the drawer can't guess");
  d = at(d, B, { t: "guess", text: "definitely not it" }, t1 + 1000) as DrawGame;
  check(!d.end && d.guesses.length === 1 && !d.guesses[0]!.right, "draw: a wrong guess is kept");
  check(refused(() => at(d, C, { t: "timeup" }, t1 + 20000)), "draw: no time-up early");
  const late = at(d, C, { t: "guess", text: word }, t1 + 64_000) as DrawGame;
  check(late.end?.by === null, "draw: a guess after the minute ends it, nobody got it");
  const won = at(d, C, { t: "guess", text: "The " + word.toUpperCase() + "!" }, t1 + 30_000) as DrawGame;
  check(won.end?.by === C && won.wins[C] === 1 && won.wins[A] === 1, "draw: a right guess (loosely matched) scores the guesser and the drawer");
  check((viewFor(won, B) as DrawGame).word === word, "draw: the word shows once it's over");
  const next = at(won, B, { t: "again" }, t1 + 40_000) as DrawGame;
  check(next.startedAt === null && next.sentAt === null, "draw: a new round, a new clock");
  // A round from before Start was a thing (no startedAt at all): its minute still runs from when it was sent.
  const old = { ...d, startedAt: undefined, sentAt: t0 } as DrawGame;
  check((viewFor(old, B) as DrawGame).strokes!.length === 1 && at(old, B, { t: "guess", text: word }, t0 + 70_000) && (at(old, B, { t: "guess", text: word }, t0 + 70_000) as DrawGame).end?.by === null, "draw: older rounds keep their old clock");
  check(next.drawer === B && !next.word && !next.strokes && next.choices.join() !== won.choices.join(), "draw: next round, the next person draws new things");
  const third = at(at(at(at(at(next, B, { t: "word", i: 0 }, t0), B, { t: "draw", strokes: [{ c: 0, w: 1, d: "0000" }] }, t0), A, { t: "start" }, t0 + 1000), A, { t: "timeup" }, t0 + 62_000), A, { t: "again" }, t0 + 63_000) as DrawGame;
  check(third.drawer === C, "draw: everyone gets a turn");
  check(sameWord("hot dogs", "hot dog") && sameWord("UFO", "ufo") && !sameWord("dog", "hot dog"), "draw: loose matching, but not too loose");
  check(DRAW_WORDS.length >= 250, `draw: plenty of things to draw (${DRAW_WORDS.length})`);
}

// --- Battleship
{
  const two = [A, B];
  const mv = (s: GameState, who: string, move: GameMove) => applyMove(s, move, who, two);
  let g = newGame("ships", A) as ShipsGame;
  const fleetA = [{ at: 0, down: false }, { at: 8, down: false }, { at: 16, down: false }, { at: 24, down: false }];
  check(refused(() => mv(g, A, { t: "fleet", ships: [{ at: 6, down: false }, ...fleetA.slice(1)] })), "ships: off the edge refused");
  check(refused(() => mv(g, A, { t: "fleet", ships: [{ at: 0, down: true }, ...fleetA.slice(1)] })), "ships: overlapping refused");
  g = mv(g, A, { t: "fleet", ships: fleetA }) as ShipsGame;
  check(waitingOn(g).length === 0 || waitingOn(g).every((w) => w !== A), "ships: placed, not waiting on me");
  check(refused(() => mv(g, A, { t: "shot", i: 0 })), "ships: no shots till both fleets are out");
  const fleetB = [{ at: 63 - 3, down: false }, { at: 32, down: true }, { at: 33, down: true }, { at: 34, down: true }];
  g = mv(g, B, { t: "fleet", ships: fleetB }) as ShipsGame;
  check(g.seats[1] === B && g.fleets.every(Boolean), "ships: second player seated by placing");
  const seen = viewFor(g, B) as ShipsGame;
  check(seen.fleets[0]!.length === 0 && seen.fleets[1]!.length === 4, "ships: you can't see their ships");
  check(refused(() => mv(g, B, { t: "shot", i: 0 })), "ships: not your turn");
  g = mv(g, A, { t: "shot", i: 60 }) as ShipsGame;
  check(g.shots[0]![0]!.hit && g.turn === 1, "ships: a hit, then it's their turn");
  check(refused(() => mv(mv(g, B, { t: "shot", i: 63 }), A, { t: "shot", i: 60 })), "ships: can't fire at the same spot twice");
  // Alice fires at all of Bob's ships, Bob fires at empty water.
  const targets = [61, 62, 63, 32, 40, 48, 33, 41, 49, 34, 42];
  let water = 63;
  for (const i of targets) {
    g = mv(g, B, { t: "shot", i: water-- }) as ShipsGame;
    g = mv(g, A, { t: "shot", i }) as ShipsGame;
  }
  check(g.shots[0]!.filter((s) => s.sunk).length === 4 && g.end?.seat === 0 && g.wins[A] === 1, "ships: all sunk, a win");
  check((viewFor(g, A) as ShipsGame).fleets[1]!.length === 4, "ships: their ships show at the end");
  const sunkView = viewFor({ ...g, end: null }, A) as ShipsGame;
  check(sunkView.fleets[1]!.length === 4, "ships: the ones you sank show");
  g = mv(g, B, { t: "again" }) as ShipsGame;
  check(!g.fleets[0] && !g.fleets[1] && g.turn === 1, "ships: again, the other one fires first");
  for (let n = 0; n < 50; n++) {
    const r = randomFleet();
    const cells = r.flatMap((s, k) => Array.from({ length: [4, 3, 3, 2][k]! }, (_, j) => (s.down ? s.at + j * 8 : s.at + j)));
    if (new Set(cells).size !== 12 || r.some((s, k) => (s.down ? Math.floor(s.at / 8) + [4, 3, 3, 2][k]! > 8 : (s.at % 8) + [4, 3, 3, 2][k]! > 8))) {
      check(false, "ships: random fleets fit");
      break;
    }
  }
}

if (fails) {
  console.log(`\n${fails} failed`);
  process.exit(1);
}
console.log("\nALL PASS");
