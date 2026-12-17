// SIGHTINGS: bots play thousands of games to find broken cards, endless games and a first-player edge.
// Run: npx tsx --tsconfig tsconfig.json tests/sightings-sim.mts [games]
import { CARDS, STARTERS, cardOf, deckProblem, type CryptidCard } from "../src/lib/sightings/cards";
import { applySightings, legalMoves, newSightings, powerOf, RuleError, type Move, type Side, type Sightings } from "../src/lib/sightings/rules";

const GAMES = Number(process.argv[2] ?? 600);
let seed = 12345;
const rand = () => {
  seed = (seed * 1103515245 + 12345) >>> 0;
  return seed / 4294967296;
};

/** A random legal deck: 16–20 cryptids, the rest tricks. */
function randomDeck(): string[] {
  for (;;) {
    const ids: string[] = [];
    const count = new Map<string, number>();
    const cryptids = CARDS.filter((c) => c.type === "cryptid");
    const others = CARDS.filter((c) => c.type !== "cryptid");
    const want = 16 + Math.floor(rand() * 5);
    const add = (pool: typeof CARDS, n: number) => {
      let guard = 0;
      while (ids.length < n && guard++ < 1000) {
        const card = pool[Math.floor(rand() * pool.length)]!;
        const have = count.get(card.id) ?? 0;
        if (have >= (card.rarity === "legendary" ? 1 : 2)) continue;
        count.set(card.id, have + 1);
        ids.push(card.id);
      }
    };
    add(cryptids, want);
    add(others, 30);
    if (!deckProblem(ids)) return ids;
  }
}

const other = (s: Side): Side => (s === 0 ? 1 : 0);
function value(g: Sightings, side: Side) {
  let v = 0;
  const p = g.players[side];
  for (let i = 0; i < 3; i++) {
    const s = p.slots[i];
    if (s?.kind === "cryptid") {
      const c = cardOf(s.inst.card) as CryptidCard;
      v += powerOf(g, side, i) * 1.2 + (c.grit - s.wounds) + (c.rarity === "legendary" ? -2 : 0);
    } else if (s?.kind === "rumor") v += 2.5;
  }
  return v + p.hand.length * 1.5;
}
/** Proof likely next turn: ready cryptids facing an empty enemy slot. */
function threats(g: Sightings, side: Side) {
  const foe = g.players[other(side)];
  let n = 0;
  for (let i = 0; i < 3; i++) {
    const s = g.players[side].slots[i];
    if (s?.kind !== "cryptid") continue;
    const c = cardOf(s.inst.card) as CryptidCard;
    const reach = c.body === "winged" ? [0, 1, 2] : [i];
    if (reach.some((to) => !foe.slots[to] && !foe.wards.includes(to))) n++;
  }
  return Math.min(n, 3);
}
function score(g: Sightings, side: Side) {
  if (g.phase === "over") return g.winner === side ? 1e6 : g.winner === null ? 0 : -1e6;
  const me = g.players[side];
  const them = g.players[other(side)];
  // Whoever moves next gets to use their threats.
  const mineNext = g.active === side ? 0.6 : 0.35;
  const theirsNext = g.active === side ? 0.35 : 0.6;
  return (me.proof - them.proof) * 100 + (me.proof >= 4 ? 40 : 0) - (them.proof >= 4 ? 40 : 0) + value(g, side) - value(g, other(side)) + threats(g, side) * 100 * mineNext - threats(g, other(side)) * 100 * theirsNext;
}

/** A Rumor the bot hasn't seen: it can't know what's under it, so it guesses. */
function blindProwl(g: Sightings, side: Side, m: Extract<Move, { t: "prowl" }>) {
  const to = m.at ?? m.slot;
  const s = g.players[other(side)].slots[to];
  return s?.kind === "rumor" && !g.players[side].seen.includes(s.inst.uid);
}

function botTurn(g: Sightings, side: Side, style: "greedy" | "random"): Sightings {
  for (let steps = 0; steps < 40; steps++) {
    const moves = legalMoves(g, side);
    if (!moves.length) return g;
    const end = moves.find((m) => m.t === "end")!;
    if (style === "random") {
      const m = moves[Math.floor(rand() * moves.length)]!;
      g = applySightings(g, side, m);
      if (m.t === "end" || g.phase === "over") return g;
      continue;
    }
    let best: Move = end;
    let bestScore = score(g, side) + 0.5;
    for (const m of moves) {
      if (m.t === "end" || m.t === "scrap") continue;
      let s: number;
      if (m.t === "prowl" && blindProwl(g, side, m)) {
        const me = g.players[side].slots[m.slot];
        const worth = me?.kind === "cryptid" ? (cardOf(me.inst.card) as CryptidCard).cost * 4 : 0;
        s = score(g, side) + 40 - worth * 0.6 + (g.players[side].proof >= 4 ? 60 : 0);
      } else {
        try {
          s = score(applySightings(g, side, m), side);
        } catch (err) {
          if (err instanceof RuleError) continue;
          throw err;
        }
      }
      if (s > bestScore) {
        best = m;
        bestScore = s;
      }
    }
    g = applySightings(g, side, best);
    if (best.t === "end" || g.phase === "over") return g;
  }
  return applySightings(g, side, legalMoves(g, side).find((m) => m.t === "end")!);
}

type Result = { winner: Side | null; first: Side; turns: number; proofs: [number, number] };
function play(decks: [string[], string[]], styles: ["greedy" | "random", "greedy" | "random"], s: number): Result {
  let g = newSightings(["a", "b"], decks, s);
  g = applySightings(g, 0, { t: rand() < 0.2 ? "redraw" : "keep" });
  g = applySightings(g, 1, { t: rand() < 0.2 ? "redraw" : "keep" });
  const first = g.active;
  for (let guard = 0; g.phase !== "over" && guard < 500; guard++) g = botTurn(g, g.active, styles[g.active]);
  if (g.phase !== "over") throw new Error("A game didn't end");
  return { winner: g.winner, first, turns: g.turn, proofs: [g.players[0].proof, g.players[1].proof] };
}

// Just the starters: npx tsx … tests/sightings-sim.mts starters [games]
if (process.argv[2] === "starters") {
  const n = Number(process.argv[3] ?? 400);
  let wins = 0;
  for (let i = 0; i < n; i++) {
    const flip = i % 2 === 0;
    const r = play(flip ? [STARTERS[0]!.cards, STARTERS[1]!.cards] : [STARTERS[1]!.cards, STARTERS[0]!.cards], ["greedy", "greedy"], 9000 + i);
    if (r.winner !== null && (r.winner === 0) === flip) wins++;
  }
  console.log(`starters: "${STARTERS[0]!.name}" wins ${((wins / n) * 100).toFixed(1)}% against "${STARTERS[1]!.name}"`);
  process.exit(0);
}

const t0 = Date.now();
// 1. Robustness: random moves, random decks.
let crashes = 0;
for (let i = 0; i < GAMES; i++) {
  try {
    play([randomDeck(), randomDeck()], ["random", "random"], i + 1);
  } catch (err) {
    crashes++;
    if (crashes < 4) console.log("CRASH", err);
  }
}
console.log(`random play: ${GAMES} games, ${crashes} crashes (${((Date.now() - t0) / 1000).toFixed(1)}s)`);

// 2. Balance: greedy bots, random decks.
const stats = new Map<string, { n: number; w: number }>();
let firstWins = 0;
let decided = 0;
let turns = 0;
let capped = 0;
const lengths: number[] = [];
const t1 = Date.now();
for (let i = 0; i < GAMES; i++) {
  const decks: [string[], string[]] = [randomDeck(), randomDeck()];
  const r = play(decks, ["greedy", "greedy"], 1000 + i);
  turns += r.turns;
  lengths.push(r.turns);
  if (r.turns >= 200) capped++;
  if (r.winner === null) continue;
  decided++;
  if (r.winner === r.first) firstWins++;
  for (const side of [0, 1] as Side[]) {
    for (const id of new Set(decks[side])) {
      const st = stats.get(id) ?? { n: 0, w: 0 };
      st.n++;
      if (r.winner === side) st.w++;
      stats.set(id, st);
    }
  }
}
lengths.sort((a, b) => a - b);
console.log(`greedy play: ${GAMES} games in ${((Date.now() - t1) / 1000).toFixed(1)}s; first player wins ${((firstWins / Math.max(1, decided)) * 100).toFixed(1)}%; turns: median ${lengths[lengths.length >> 1]}, 90% ${lengths[Math.floor(lengths.length * 0.9)]}, max ${lengths.at(-1)}; capped ${capped}; draws ${GAMES - decided}`);
const rows = [...stats].map(([id, st]) => ({ id, name: cardOf(id).name, n: st.n, rate: st.w / st.n })).filter((r) => r.n >= 30);
rows.sort((a, b) => b.rate - a.rate);
console.log("highest win rate when in a deck:");
for (const r of rows.slice(0, 10)) console.log(`  ${(r.rate * 100).toFixed(1)}%  ${r.name} (${r.n})`);
console.log("lowest:");
for (const r of rows.slice(-10)) console.log(`  ${(r.rate * 100).toFixed(1)}%  ${r.name} (${r.n})`);

// 3. The two starter decks against each other.
let a = 0;
const starterGames = Math.max(100, GAMES / 3);
for (let i = 0; i < starterGames; i++) {
  const flip = i % 2 === 0;
  const r = play(flip ? [STARTERS[0]!.cards, STARTERS[1]!.cards] : [STARTERS[1]!.cards, STARTERS[0]!.cards], ["greedy", "greedy"], 5000 + i);
  if (r.winner !== null && (r.winner === 0) === flip) a++;
}
console.log(`starters: "${STARTERS[0]!.name}" wins ${((a / starterGames) * 100).toFixed(1)}% against "${STARTERS[1]!.name}"`);
