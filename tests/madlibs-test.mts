// Mad Libs: every template reads right, and the rules (solo, taking turns, hidden words, past stories).
import { TALES, TALE_CATS, taleBlanks, taleParts, taleSegments, askFor } from "@/lib/madlibs";
import { applyMove, newGame, viewFor, waitingOn, myTurnIn, gameLine, nudgesFor, taleChoices, type MadlibsGame, GameError } from "@/lib/game-rules";
let fails = 0;
const check = (label: string, ok: boolean, extra?: unknown) => { if (!ok) fails++; console.log((ok ? "PASS " : "FAIL ") + label, ok ? "" : JSON.stringify(extra ?? "").slice(0, 600)); };

// ---- The templates
const cats = new Set<string>(TALE_CATS.map((c) => c.id));
const bad: string[] = [];
const titles = new Map<string, number>();
for (const tale of TALES) {
  titles.set(tale.t, (titles.get(tale.t) ?? 0) + 1);
  const n = taleBlanks(tale.s).length;
  if (n < 5 || n > 16) bad.push(`${tale.t}: ${n} blanks`);
  if (!cats.has(tale.c)) bad.push(`${tale.t}: category ${tale.c}`);
  // Leftover braces mean a blank that didn't parse.
  const text = taleParts(tale.s).filter((p) => "text" in p).map((p) => (p as { text: string }).text).join("");
  if (/[{}]/.test(text)) bad.push(`${tale.t}: stray brace`);
  const keys = new Set<string>();
  for (const p of taleParts(tale.s)) {
    if ("ask" in p && p.key) keys.add(p.key);
    if ("again" in p && !keys.has(p.again)) bad.push(`${tale.t}: {#${p.again}} before it's asked`);
  }
}
const dupes = [...titles].filter(([, n]) => n > 1).map(([t]) => t);
console.log(`  ${TALES.length} templates; by category: ${TALE_CATS.map((c) => `${c.id} ${TALES.filter((t) => t.c === c.id).length}`).join(", ")}`);
check("lots of templates (150+)", TALES.length >= 150, TALES.length);
check("every template has 5–16 blanks, a real category, no stray braces, repeats after they're asked", bad.length === 0, bad);
check("no two templates share a title", dupes.length === 0, dupes);
check("every category has at least 8", TALE_CATS.every((c) => TALES.filter((t) => t.c === c.id).length >= 8));
check("asking: articles and plurals", askFor("adjective") === "An adjective" && askFor("plural noun") === "Plural noun" && askFor("a person's name") === "A person's name" && askFor("noun") === "A noun" && askFor("number") === "A number", [askFor("adjective"), askFor("plural noun"), askFor("number")]);
const seg = taleSegments("Hi {name#a}, {adjective} {#a}!", ["Sam", "big"]);
check("the story in pieces: words picked out, repeats filled in", JSON.stringify(seg) === JSON.stringify(["Hi ", "Sam", ", ", "big", " ", "Sam", "!"]), seg);
const three = taleChoices(5, 0);
check("three different tales to pick from", new Set(three).size === 3 && three.every((i) => TALES[i]));
const seen = new Set<number>(); for (let n = 0; n < Math.ceil(TALES.length / 3); n++) taleChoices(5, n).forEach((i) => seen.add(i));
check("shuffling goes through every tale before repeating", seen.size === TALES.length, seen.size);

// ---- Solo
const A = "ann", B = "ben";
const err = (f: () => unknown) => { try { f(); return null; } catch (e) { return e instanceof GameError ? e.message : String(e); } };
let g = newGame("madlibs", A, 1234) as MadlibsGame;
check("a new game: picking a story", g.tale === null && gameLine(g, (x) => x) === "Picking a story");
const i = g.choices[0]!;
const blanks = taleBlanks(TALES[i]!.s);
check("alone, taking turns needs a chat", /chat/.test(err(() => applyMove(g, { t: "tale", i, mode: "turns" }, A, [A])) ?? ""));
g = applyMove(g, { t: "tale", i, mode: "solo" }, A, [A, B]) as MadlibsGame;
check("solo: it's the teller's to fill", waitingOn(g).join() === A && myTurnIn(g, A) === "Finish your story" && myTurnIn(g, B) === null);
check("solo: nobody else can put a word in", !!err(() => applyMove(g, { t: "fill", text: "x" }, B, [A, B])));
check("an empty word won't do", !!err(() => applyMove(g, { t: "fill", text: "   " }, A, [A, B])));
for (let n = 0; n < blanks.length; n++) g = applyMove(g, { t: "fill", text: `w${n}` }, A, [A, B]) as MadlibsGame;
check("every blank filled: the story's done", g.done && g.words.length === blanks.length && /is done/.test(gameLine(g, (x) => x)));
check("a long word is cut to 40", (applyMove({ ...g, done: false, words: g.words.slice(0, -1), by: g.by.slice(0, -1) }, { t: "fill", text: "x".repeat(80) }, A, [A, B]) as MadlibsGame).words.at(-1)!.length === 40);
g = applyMove(g, { t: "again" }, B, [A, B]) as MadlibsGame;
check("another one: the story goes to past stories, the next teller picks", g.tale === null && g.past.length === 1 && g.past[0]!.words.length === blanks.length && g.teller === B);

// ---- Taking turns
g = applyMove(g, { t: "tale", i: g.choices[1]!, mode: "turns" }, B, [A, B]) as MadlibsGame;
const bl = taleBlanks(TALES[g.tale!]!.s);
check("taking turns: the teller doesn't go first", !!err(() => applyMove(g, { t: "fill", text: "x" }, B, [A, B])) && myTurnIn(g, A) === "Your word");
g = applyMove(g, { t: "fill", text: "secret" }, A, [A, B]) as MadlibsGame;
check("…then it goes back and forth", !!err(() => applyMove(g, { t: "fill", text: "y" }, A, [A, B])) && waitingOn(g).join() === B && myTurnIn(g, B) === "Your word");
check("others' words are hidden till the end", viewFor(g, B).k === "madlibs" && (viewFor(g, B) as MadlibsGame).words[0] === "" && (viewFor(g, A) as MadlibsGame).words[0] === "secret");
const notes = nudgesFor(applyMove(g, { t: "fill", text: "z" }, B, [A, B]) as MadlibsGame, applyMove(applyMove(g, { t: "fill", text: "z" }, B, [A, B]) as MadlibsGame, { t: "fill", text: "q" }, A, [A, B]), A, (x) => x, [A, B]);
check("a nudge says what word's next", notes.length === 1 && notes[0]!.to === B && notes[0]!.body.startsWith("Your turn in Mad Libs: "), notes);
let who = B;
for (let n = 1; n < bl.length; n++) { g = applyMove(g, { t: "fill", text: `t${n}` }, who, [A, B]) as MadlibsGame; who = who === A ? B : A; }
check("done: everyone sees every word", g.done && (viewFor(g, B) as MadlibsGame).words[0] === "secret");
check("shuffling's only before a story", !!err(() => applyMove(g, { t: "shuffle" }, A, [A, B])));
g = applyMove(g, { t: "again" }, A, [A, B]) as MadlibsGame;
const before = g.choices.join();
g = applyMove(g, { t: "shuffle" }, A, [A, B]) as MadlibsGame;
check("shuffle: three new ones", g.choices.join() !== before && g.past.length === 2);
if (fails) { console.log(`${fails} FAILED`); process.exit(1); } else console.log("ALL PASS");
