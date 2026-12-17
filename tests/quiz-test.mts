// General trivia: the question bank, rounds of ten with no repeats, topics, and the game's moves.
import { makeQuiz, quizBank, quizPool, QUIZ_ROUND } from "@/lib/quiz.server";
import { applyMove, newGame, gameLine, myTurnIn, viewFor, QUIZ_TOPICS, GameError, type TriviaGame } from "@/lib/game-rules";
let fails = 0;
const check = (label: string, ok: boolean, extra?: unknown) => { if (!ok) fails++; console.log((ok ? "PASS " : "FAIL ") + label, ok ? "" : JSON.stringify(extra ?? "").slice(0, 600)); };
const rows = await quizBank();
check("thousands of questions", rows.length > 5000, rows.length);
check("every question reads right: text, an answer, three wrong ones (or true/false)", rows.every((r) => r[3].length > 5 && r[4] && (r[2] ? ["True", "False"].includes(r[4]) : r[5].length === 3)), rows.find((r) => !(r[3].length > 5 && r[4])));
check("no leftover encoding (&quot; %20…)", !rows.some((r) => /&(quot|amp|#039);|%[0-9A-F]{2}/.test(r[3] + r[4])));
const small = QUIZ_TOPICS.filter((t) => t.cats.length).map((t) => [t.name, quizPool(rows, t.id).length] as const);
console.log("  by topic:", small.map(([n, c]) => `${n} ${c}`).join(", "));
check("every topic has at least 50 questions", small.every(([, c]) => c >= 50), small);
const r1 = await makeQuiz("geography", "any", []);
check("a round: ten questions on the topic", r1.qs.length === QUIZ_ROUND && r1.seen.length === QUIZ_ROUND);
check("…each with its answer among the choices", r1.qs.every((q) => q.a >= 0 && q.a < q.choices.length && (q.choices.length === 2 || q.choices.length === 4)));
check("true/false stays in that order", r1.qs.filter((q) => q.choices.length === 2).every((q) => q.choices[0] === "True"));
const r2 = await makeQuiz("geography", "any", r1.seen);
check("the next round: no repeats", !r2.qs.some((q) => r1.qs.some((p) => p.q === q.q)));
const pool = quizPool(rows, "vehicles");
const all = await makeQuiz("vehicles", "any", pool.slice(0, pool.length - 3));
check("a topic run dry starts over (still ten)", all.qs.length === QUIZ_ROUND);
const hard = await makeQuiz("history", "hard", []);
check("hard: hard ones", hard.qs.every((q) => rows.find((r) => r[3] === q.q)?.[1] === 2));
const any = await makeQuiz("any", "any", []);
const cats = new Set(any.qs.map((q) => rows.find((r) => r[3] === q.q)?.[0]));
check("anything: a mix of topics", cats.size >= 5, [...cats]);

// ---- The game
const A = "ann", B = "ben";
const err = (f: () => unknown) => { try { f(); return null; } catch (e) { return e instanceof GameError ? e.message : String(e); } };
let g = newGame("quiz", A) as TriviaGame;
check("new: picking a topic", gameLine(g, (x) => x) === "Picking a topic");
check("a made-up topic won't do", !!err(() => applyMove(g, { t: "topic", topic: "cheese", level: "easy" }, A, [A])));
g = applyMove(g, { t: "topic", topic: "science", level: "easy" }, A, [A]) as TriviaGame;
check("picked: science, easy (questions come from the server)", g.topic === "science" && g.level === "easy" && g.qs.length === 0);
g = { ...g, ...(await makeQuiz("science", "easy", [])) };
check("can't change topic mid-round", !!err(() => applyMove(g, { t: "topic", topic: "sports" }, A, [A])));
// Solo: answer and move on without waiting for anyone.
for (let n = 0; n < QUIZ_ROUND; n++) {
  g = applyMove(g, { t: "choose", pick: g.qs[g.n]!.a }, A, [A]) as TriviaGame;
  g = applyMove(g, { t: "next" }, A, [A]) as TriviaGame;
}
check("solo: ten right, round over", g.end && g.score[A] === QUIZ_ROUND, g.score);
g = applyMove(g, { t: "topic", topic: null }, A, [A]) as TriviaGame;
check("new topic: back to picking", !g.topic && !g.qs.length && !g.end && gameLine(g, (x) => x) === "Picking a topic");
// Two of you: the answer's hidden till you've answered; next waits for both.
g = applyMove(g, { t: "topic", topic: "film" }, A, [A, B]) as TriviaGame;
g = { ...g, ...(await makeQuiz("film", "any", g.seen ?? [])) };
g = applyMove(g, { t: "choose", pick: 0 }, A, [A, B]) as TriviaGame;
check("the other side can't see the answer before answering", (viewFor(g, B) as TriviaGame).qs[0]!.a === -1 && myTurnIn(g, B) === "Your turn to answer");
check("next waits for both", !!err(() => applyMove(g, { t: "next" }, A, [A, B])));
if (fails) { console.log(`${fails} FAILED`); process.exit(1); } else console.log("ALL PASS");
