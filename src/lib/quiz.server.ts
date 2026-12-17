/**
 * General trivia's questions: every verified question from Open Trivia DB (opentdb.com, CC BY-SA
 * 4.0), kept in quiz-bank.json as [category, difficulty 0–2, true/false?, question, right, wrong[]].
 * A round is ten from the topic picked, none the game's had before (till the topic runs dry).
 */
import { QUIZ_TOPICS, type QuizLevel, type TriviaQ } from "@/lib/game-rules";

export type BankRow = [cat: number, level: 0 | 1 | 2, yesNo: 0 | 1, q: string, right: string, wrong: string[]];

let bank: Promise<BankRow[]> | null = null;
export function quizBank(): Promise<BankRow[]> {
  bank ??= import("@/lib/quiz-bank.json").then((m) => (m.default as unknown as BankRow[]) ?? []);
  return bank;
}

const LEVELS: Record<Exclude<QuizLevel, "any">, number> = { easy: 0, medium: 1, hard: 2 };
export const QUIZ_ROUND = 10;

/** The questions a topic (and level) can draw on: their places in the bank. */
export function quizPool(rows: BankRow[], topic: string, level: QuizLevel = "any"): number[] {
  const cats = QUIZ_TOPICS.find((t) => t.id === topic)?.cats ?? [];
  const want = level === "any" ? null : LEVELS[level];
  const out: number[] = [];
  rows.forEach((r, i) => {
    if ((!cats.length || cats.includes(r[0])) && (want === null || r[1] === want)) out.push(i);
  });
  return out;
}

/** A round: ten fresh questions (answers shuffled; true/false kept in that order), and what's been seen now. */
export async function makeQuiz(topic: string, level: QuizLevel, seen: number[], rand: () => number = Math.random): Promise<{ qs: TriviaQ[]; seen: number[] }> {
  const rows = await quizBank();
  let pool = quizPool(rows, topic, level);
  // A small topic at one level: let the level go before giving up.
  if (pool.length < QUIZ_ROUND && level !== "any") pool = quizPool(rows, topic, "any");
  const had = new Set(seen);
  let fresh = pool.filter((i) => !had.has(i));
  let kept = seen;
  // Been through them all: start the topic over (forget only its own).
  if (fresh.length < QUIZ_ROUND) {
    const mine = new Set(pool);
    kept = seen.filter((i) => !mine.has(i));
    fresh = pool;
  }
  for (let i = fresh.length - 1; i > 0; i--) {
    const j = Math.floor(rand() * (i + 1));
    [fresh[i], fresh[j]] = [fresh[j]!, fresh[i]!];
  }
  // Anything: a topic at a time, picked evenly, so the bank's thousand video game questions don't take over.
  let picked: number[];
  if (topic === "any") {
    const byTopic = QUIZ_TOPICS.filter((t) => t.cats.length).map((t) => fresh.filter((i) => t.cats.includes(rows[i]![0])));
    picked = [];
    for (let tries = 0; picked.length < QUIZ_ROUND && tries < 200; tries++) {
      const from = byTopic.filter((l) => l.length);
      if (!from.length) break;
      picked.push(from[Math.floor(rand() * from.length)]!.shift()!);
    }
  } else picked = fresh.slice(0, QUIZ_ROUND);
  const qs = picked.map((i): TriviaQ => {
    const [, , yesNo, q, right, wrong] = rows[i]!;
    if (yesNo) return { q, choices: ["True", "False"], a: right === "True" ? 0 : 1 };
    const choices = [right, ...wrong];
    for (let k = choices.length - 1; k > 0; k--) {
      const j = Math.floor(rand() * (k + 1));
      [choices[k], choices[j]] = [choices[j]!, choices[k]!];
    }
    return { q, choices, a: choices.indexOf(right) };
  });
  // The last few hundred seen is plenty to keep rounds fresh (and the game small).
  return { qs, seen: [...kept, ...picked].slice(-600) };
}
