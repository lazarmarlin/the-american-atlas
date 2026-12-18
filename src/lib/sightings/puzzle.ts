// The daily puzzle: a table set up mid-game where you can make your case this turn. Made from the
// date (the same puzzle for everyone that day) and checked by search: there's a way to win in 2 to 4
// moves, and no single move does it.
import { CARDS, type CryptidCard } from "@/lib/sightings/cards";
import { applySightings, legalMoves, newSightings, type Move, type Sightings } from "@/lib/sightings/rules";

export const PUZZLE_YOU = "you";
export const PUZZLE_RIVAL = "rival";

function rng(seed: number) {
  let t = seed >>> 0;
  return () => {
    t += 0x6d2b79f5;
    let x = t;
    x = Math.imul(x ^ (x >>> 15), x | 1);
    x ^= x + Math.imul(x ^ (x >>> 7), x | 61);
    return ((x ^ (x >>> 14)) >>> 0) / 4294967296;
  };
}
const dayNum = (d: Date) => Math.floor(Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()) / 864e5);
export const puzzleId = (d = new Date()) => new Date(dayNum(d) * 864e5).toISOString().slice(0, 10);

/** Can side 0 win this turn within `depth` moves? Returns the moves, or null. */
export function solve(g: Sightings, depth: number, budget = { n: 4000 }): Move[] | null {
  if (g.phase === "over") return g.winner === 0 ? [] : null;
  if (depth === 0 || g.active !== 0 || budget.n <= 0) return null;
  for (const m of legalMoves(g, 0)) {
    if (m.t === "end") continue;
    if (--budget.n <= 0) return null;
    let next: Sightings;
    try {
      next = applySightings(g, 0, m);
    } catch {
      continue;
    }
    const rest = solve(next, depth - 1, budget);
    if (rest) return [m, ...rest];
  }
  return null;
}

const cry = CARDS.filter((c): c is CryptidCard => c.type === "cryptid" && !c.of && c.rarity !== "sacred" && !c.ability);
const kit = CARDS.filter((c) => c.type === "gear" || c.type === "weather" || c.type === "bait");

/** One try at a board from a seed: your 3 Proof (some kinds), a few cards in play and in hand. */
function build(seed: number): Sightings {
  const r = rng(seed);
  const pick = <T,>(a: T[]) => a[Math.floor(r() * a.length)]!;
  const deck = () => Array.from({ length: 30 }, () => pick(cry).id);
  const g = newSightings([PUZZLE_YOU, PUZZLE_RIVAL], [deck(), deck()], seed);
  g.phase = "play";
  g.turn = 7;
  g.active = 0;
  g.clock = pick(["day", "dusk", "night"] as const);
  g.sky = pick(["clear", "fog", "rain", "storm", "snow", "wind", "moon"] as const);
  for (const side of [0, 1] as const) {
    const p = g.players[side];
    p.ready = true;
    p.camp = 6;
    p.lure = side === 0 ? 3 + Math.floor(r() * 3) : 0;
    p.rumors = 1;
    p.hand = [];
    p.slots = [null, null, null];
  }
  const me = g.players[0];
  const them = g.players[1];
  // Your case so far: 3 Proof, mixed.
  const kinds = pick([
    { photo: 3, footprint: 0, witness: 0 },
    { photo: 2, footprint: 1, witness: 0 },
    { photo: 2, footprint: 0, witness: 1 },
    { photo: 1, footprint: 1, witness: 1 },
  ]);
  me.ev = kinds;
  me.proof = 3;
  me.scares = r() < 0.5 ? 1 : 0;
  them.ev = { photo: 3, footprint: 1, witness: 0 };
  them.proof = 4;
  const inst = (card: string) => ({ uid: g.nextUid++, card });
  const put = (side: 0 | 1, slot: number, card: string, wounds = 0) => (g.players[side].slots[slot] = { kind: "cryptid", inst: inst(card), wounds, fresh: false, spent: false, stuck: false });
  // Two of yours, ready; two or three of theirs, some hurt.
  const mine = [0, 1, 2].sort(() => r() - 0.5).slice(0, 2);
  for (const s of mine) put(0, s, pick(cry).id);
  for (const s of [0, 1, 2]) if (r() < 0.75) {
    const c = pick(cry);
    put(1, s, c.id, Math.floor(r() * Math.max(1, c.grit - 1)));
  }
  me.hand = [inst(pick(cry).id), inst(pick(kit).id), inst(pick(kit).id)];
  return g;
}

/** Today's puzzle: the first board from the date's seeds that has a 2-to-4-move win and no 1-move win. */
export function dailyPuzzle(d = new Date()): { id: string; game: Sightings; par: number } {
  const base = dayNum(d) * 977;
  for (let k = 0; k < 400; k++) {
    const g = build(base + k);
    if (solve(g, 1)) continue;
    for (const depth of [2, 3, 4]) {
      const sol = solve(g, depth, { n: 6000 });
      if (sol) return { id: puzzleId(d), game: g, par: sol.length };
    }
  }
  // Never seen, but: a plain board with a single winning move is still a puzzle.
  return { id: puzzleId(d), game: build(base), par: 1 };
}
