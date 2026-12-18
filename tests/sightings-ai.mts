// SIGHTINGS: the computer opponent. Each strength should beat the one below it, never make an illegal
// move, think fast enough for a phone, and never use cards it can't see.
// Run: npx tsx --tsconfig tsconfig.json tests/sightings-ai.mts [games] < /dev/null
import { STARTERS } from "../src/lib/sightings/cards";
import { aiMove, type AiLevel } from "../src/lib/sightings/ai";
import { applySightings, newSightings, type Side, type Sightings } from "../src/lib/sightings/rules";

const GAMES = Number(process.argv[2] ?? 120);
let fails = 0;
const check = (label: string, ok: boolean, extra?: unknown) => {
  if (!ok) fails++;
  console.log(`${ok ? "PASS" : "FAIL"} ${label}${ok ? "" : " " + JSON.stringify(extra ?? "")}`);
};
let seed = 777;
const rand = () => {
  seed = (seed * 1103515245 + 12345) >>> 0;
  return seed / 4294967296;
};

let slowest = 0;
let moves = 0;
let totalMs = 0;
function play(levels: [AiLevel, AiLevel], s: number, decks: [string[], string[]]): Sightings {
  let g = newSightings(["a", "b"], decks, s);
  for (const side of [0, 1] as Side[]) g = applySightings(g, side, aiMove(g, side, levels[side], rand));
  for (let guard = 0; g.phase !== "over" && guard < 4000; guard++) {
    const side = g.active;
    const t = performance.now();
    const m = aiMove(g, side, levels[side], rand);
    const ms = performance.now() - t;
    slowest = Math.max(slowest, ms);
    totalMs += ms;
    moves++;
    g = applySightings(g, side, m);
  }
  return g;
}

function match(a: AiLevel, b: AiLevel, n: number) {
  let aWins = 0;
  let decided = 0;
  for (let i = 0; i < n; i++) {
    const flip = i % 2 === 0;
    const deckPair: [string[], string[]] = i % 4 < 2 ? [STARTERS[0]!.cards, STARTERS[1]!.cards] : [STARTERS[1]!.cards, STARTERS[0]!.cards];
    const g = play(flip ? [a, b] : [b, a], 4000 + i, deckPair);
    if (g.phase !== "over") throw new Error("A game didn't end");
    if (g.winner === null) continue;
    decided++;
    if ((g.winner === 0) === flip) aWins++;
  }
  return aWins / Math.max(1, decided);
}

const t0 = Date.now();
const rangerVsRookie = match("ranger", "rookie", GAMES);
check(`Park Ranger beats Junior Ranger most of the time (${(rangerVsRookie * 100).toFixed(0)}%)`, rangerVsRookie >= 0.7, rangerVsRookie);
const hermitVsRanger = match("hermit", "ranger", GAMES);
check(`The Old Hermit beats the Park Ranger more often than not (${(hermitVsRanger * 100).toFixed(0)}%)`, hermitVsRanger >= 0.55, hermitVsRanger);
const rookieVsRookie = match("rookie", "rookie", Math.max(20, GAMES / 4));
check("two rookies still finish their games", rookieVsRookie >= 0 && rookieVsRookie <= 1);
check(`fast enough for a phone: slowest move ${slowest.toFixed(0)} ms, average ${(totalMs / moves).toFixed(1)} ms`, slowest < 900, slowest);

// Fair play: the same position with different cards under an unseen enemy Rumor gets the same move.
{
  let same = 0;
  let tried = 0;
  for (let i = 0; i < 200 && tried < 40; i++) {
    let g = newSightings(["a", "b"], [STARTERS[0]!.cards, STARTERS[1]!.cards], 100 + i);
    g = applySightings(g, 0, { t: "keep" });
    g = applySightings(g, 1, { t: "keep" });
    // Play a few turns to get Rumors on the table.
    for (let k = 0; k < 6 && g.phase === "play"; k++) {
      const side = g.active;
      for (let s = 0; s < 12 && g.active === side && g.phase === "play"; s++) g = applySightings(g, side, aiMove(g, side, "ranger", rand));
    }
    if (g.phase !== "play") continue;
    const side = g.active;
    const foe: Side = side === 0 ? 1 : 0;
    const slot = g.players[foe].slots.findIndex((s) => s?.kind === "rumor" && !g.players[side].seen.includes(s.inst.uid));
    if (slot < 0) continue;
    tried++;
    const swapTo = (card: string) => {
      const h = structuredClone(g);
      const r = h.players[foe].slots[slot]!;
      if (r.kind === "rumor") r.inst.card = card;
      return h;
    };
    const a = JSON.stringify(aiMove(swapTo("guy-in-a-suit"), side, "hermit", () => 0.5));
    const b = JSON.stringify(aiMove(swapTo("cheese-curds"), side, "hermit", () => 0.5));
    const c = JSON.stringify(aiMove(swapTo("dogman"), side, "hermit", () => 0.5));
    if (a === b && b === c) same++;
  }
  check(`it can't tell what's under a face-down Rumor (${same} of ${tried} positions)`, tried >= 10 && same === tried, { same, tried });
}

// The computer's own decks (rival-decks.ts): legal, and they play out.
{
  const { RIVAL_DECKS } = await import("../src/lib/sightings/rival-decks");
  const { deckProblem } = await import("../src/lib/sightings/cards");
  check("the computer's own decks are legal 30-card decks", RIVAL_DECKS.length >= 4 && RIVAL_DECKS.every((d) => deckProblem(d.cards) === null), RIVAL_DECKS.map((d) => [d.name, deckProblem(d.cards)]));
  let ended = 0, errs = 0;
  let r = 7;
  const rnd = () => ((r = (r * 16807) % 2147483647) - 1) / 2147483646;
  for (let n = 0; n < 24; n++) {
    const a = RIVAL_DECKS[n % RIVAL_DECKS.length]!.cards, b = RIVAL_DECKS[(n + 1) % RIVAL_DECKS.length]!.cards;
    let g = newSightings(["a", "b"], [a, b], 50 + n);
    g = applySightings(g, 0, { t: "keep" });
    g = applySightings(g, 1, { t: "keep" });
    try {
      for (let t = 0; t < 2000 && g.phase !== "over"; t++) g = applySightings(g, g.active, aiMove(g, g.active, "ranger", rnd));
      if (g.phase === "over") ended++;
    } catch (err) {
      errs++;
      if (errs < 2) console.log(String(err).slice(0, 200));
    }
  }
  check("…and play whole games against each other", errs === 0 && ended >= 22, { ended, errs });
}

console.log(`(${((Date.now() - t0) / 1000).toFixed(1)}s)`);
process.exit(fails ? 1 : 0);
