/**
 * SIGHTINGS: the computer opponent. It plays one move at a time (so the table can show each one) by
 * trying its legal moves and keeping the one that leaves the best position.
 *
 * It plays fair: it never looks at what it isn't allowed to see. A face-down enemy Rumor it hasn't
 * seen is judged by a guess (it might be a trap), never by turning the real card over, and the same
 * goes for a Trail Camera pointed at one. Its own hand, deck and Rumors it knows, like any player.
 *
 * Three strengths:
 *  - rookie: often makes a random move, ends turns early, walks into Rumors;
 *  - ranger: the best next move each time (the bot the balance tests use);
 *  - hermit: looks two moves ahead within its turn and is careful with Rumors.
 */
import { cardOf, isLegend, type CryptidCard } from "@/lib/sightings/cards";
import { applySightings, evOf, TRACKS_PER_GAME, fieldFits, gritNow, legalMoves, powerOf, reachOf, RuleError, START_HAND, type Move, type Side, type Sightings } from "@/lib/sightings/rules";

export type AiLevel = "rookie" | "ranger" | "hermit";
export const AI_LEVELS: { id: AiLevel; name: string; line: string }[] = [
  { id: "rookie", name: "Junior Ranger", line: "Still learning. Makes mistakes." },
  { id: "ranger", name: "Park Ranger", line: "Plays a solid, steady game." },
  { id: "hermit", name: "The Old Hermit", line: "Thinks ahead and rarely falls for a Hoax." },
];

const other = (s: Side): Side => (s === 0 ? 1 : 0);

// ---------------------------------------------------------------- judging a position (public facts only)

function value(g: Sightings, side: Side) {
  let v = 0;
  const p = g.players[side];
  for (let i = 0; i < 3; i++) {
    const s = p.slots[i];
    if (s?.kind === "cryptid") {
      const c = cardOf(s.inst.card) as CryptidCard;
      // A Legendary or Sacred card on the table is a Proof your rival can take.
      v += powerOf(g, side, i) * 1.2 + (gritNow(g, s) - s.wounds) + (isLegend(c) ? -2 : 0);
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
    if (reachOf(c, i).some((to) => !foe.slots[to] && !foe.wards.includes(to))) n++;
  }
  return Math.min(n, 3);
}

export function scorePosition(g: Sightings, side: Side) {
  if (g.phase === "over") return g.winner === side ? 1e6 : g.winner === null ? 0 : -1e6;
  const me = g.players[side];
  const them = g.players[other(side)];
  // Whoever moves next gets to use their threats.
  const mineNext = g.active === side ? 0.6 : 0.35;
  const theirsNext = g.active === side ? 0.35 : 0.6;
  // A case needs more than one kind of Proof: a new kind is worth more than another of the same.
  const kinds = (p: typeof me) => {
    const ev = evOf(p);
    return (ev.photo > 0 ? 1 : 0) + (ev.footprint > 0 ? 1 : 0) + (ev.witness > 0 ? 1 : 0);
  };
  const tracksLeft = (p: typeof me) => ((p.tracks ?? 0) < TRACKS_PER_GAME ? (p.scares ?? 0) : 0);
  const caseScore = g.basic ? 0 : (kinds(me) - kinds(them)) * 35 + (tracksLeft(me) - tracksLeft(them)) * 25;
  return (me.proof - them.proof) * 100 + caseScore + (me.proof >= 4 ? 40 : 0) - (them.proof >= 4 ? 40 : 0) + value(g, side) - value(g, other(side)) + threats(g, side) * 100 * mineNext - threats(g, other(side)) * 100 * theirsNext;
}

/** An enemy Rumor this side hasn't seen. */
function unseenRumor(g: Sightings, side: Side, slot: number, seen: number[] = g.players[side].seen) {
  const s = g.players[other(side)].slots[slot];
  return s?.kind === "rumor" && !seen.includes(s.inst.uid);
}

/**
 * How good a move is, judged fairly. Moves whose outcome depends on a card the player can't see are
 * guessed at instead of played out. Null: not allowed.
 */
function judge(g: Sightings, side: Side, m: Move, careful: boolean, seen: number[] = g.players[side].seen): { score: number; after: Sightings | null } | null {
  const base = scorePosition(g, side);
  if (m.t === "prowl" && unseenRumor(g, side, m.at ?? m.slot, seen)) {
    const me = g.players[side].slots[m.slot];
    const card = me?.kind === "cryptid" ? (cardOf(me.inst.card) as CryptidCard) : null;
    const worth = card ? card.cost * 4 : 0;
    // A sturdy cryptid can risk it; a fragile one shouldn't. The careful player weighs Grit left.
    const left = me?.kind === "cryptid" && card ? card.grit - me.wounds : 3;
    const risk = careful ? (left <= 1 ? 60 : left <= 2 ? 30 : 10) + worth * 0.5 : worth * 0.6;
    return { score: base + 40 - risk + (g.players[side].proof >= 4 ? 60 : 0), after: null };
  }
  if (m.t === "play" && m.target && m.target.side !== side && unseenRumor(g, side, m.target.slot, seen)) {
    const card = cardOf(g.players[side].hand.find((x) => x.uid === m.uid)?.card ?? "");
    // Trail Camera on a Rumor it can't see: half the time it clears a slot to score in.
    if (card.type === "gear" && card.gear === "trailcam") return { score: base + 22 - card.cost * 3, after: null };
    // Debunk on one it hasn't seen is a look, like a Trail Camera that can't clear it.
    if (card.type === "gear" && card.gear === "debunk") return { score: base + 12 - card.cost * 3, after: null };
    if (card.type === "weather") return { score: base + 6 - card.cost * 3, after: null };
  }
  // Debunk on a Rumor it's seen: a real cryptid it stops is worth what it would have cost them; a Hoax cleared is a safe lane.
  if (m.t === "play" && m.target && m.target.side !== side) {
    const card = cardOf(g.players[side].hand.find((x) => x.uid === m.uid)?.card ?? "");
    const r = g.players[m.target.side].slots[m.target.slot];
    if (card.type === "gear" && card.gear === "debunk" && r?.kind === "rumor" && seen.includes(r.inst.uid)) {
      const hidden = cardOf(r.inst.card);
      try {
        const after = applySightings(g, side, m);
        return { score: scorePosition(after, side) + (hidden.type === "cryptid" ? 20 + hidden.cost * 8 : hidden.type === "hoax" ? 25 : 5) - card.cost * 3, after };
      } catch (err) {
        if (err instanceof RuleError) return null;
        throw err;
      }
    }
  }
  try {
    const after = applySightings(g, side, m);
    return { score: scorePosition(after, side), after };
  } catch (err) {
    if (err instanceof RuleError) return null;
    throw err;
  }
}

/** Keep, or redraw a hand with too little to play early on. */
function openingMove(g: Sightings, side: Side): Move {
  const cheap = g.players[side].hand.filter((x) => {
    const c = cardOf(x.card);
    return c.type === "cryptid" && c.cost <= 3;
  }).length;
  return cheap >= 2 || g.players[side].hand.length < START_HAND ? { t: "keep" } : { t: "redraw" };
}

/** The computer's next move (one at a time; "end" ends its turn). */
export function aiMove(g: Sightings, side: Side, level: AiLevel, rand: () => number = Math.random): Move {
  if (g.phase === "opening") return openingMove(g, side);
  const moves = legalMoves(g, side);
  const end = moves.find((m) => m.t === "end") ?? { t: "end" as const };
  if (!moves.length) return end;
  const candidates = moves.filter((m) => m.t !== "end" && m.t !== "scrap");

  if (level === "rookie") {
    // Wanders off sometimes, and sometimes does something at random.
    if (rand() < 0.18) return end;
    if (candidates.length && rand() < 0.5) return candidates[Math.floor(rand() * candidates.length)]!;
  }

  const careful = level === "hermit";
  let best: Move = end;
  let bestScore = scorePosition(g, side) + 0.5;
  for (const m of candidates) {
    const j = judge(g, side, m, careful);
    if (!j) continue;
    let s = j.score;
    // The hermit looks one more move ahead: the best thing it could do next, this same turn.
    if (careful && j.after && j.after.phase !== "over" && j.after.active === side) {
      let follow = s;
      for (const m2 of legalMoves(j.after, side)) {
        if (m2.t === "end" || m2.t === "scrap" || m2.t === "rumor") continue;
        // Judged with what it knows now: a Peek it's only imagining doesn't count as seen.
        const j2 = judge(j.after, side, m2, true, g.players[side].seen);
        if (j2 && j2.score > follow) follow = j2.score;
      }
      s = follow;
    }
    if (s > bestScore) {
      best = m;
      bestScore = s;
    }
  }
  // A Rumor is free: the hermit and ranger always guard an empty slot before ending.
  if (best.t === "end" && level !== "rookie") {
    const guard = guardMove(g, side, moves);
    if (guard) return guard;
  }
  return best;
}

/** Spread the least useful card as a Rumor into an empty slot, if a Rumor is left. */
function guardMove(g: Sightings, side: Side, moves: Move[]): Move | null {
  const rumors = moves.filter((m): m is Extract<Move, { t: "rumor" }> => m.t === "rumor");
  if (!rumors.length) return null;
  const p = g.players[side];
  // Hoaxes first (that's what they're for), then cards it can't afford for a while.
  const rank = (uid: number) => {
    const card = cardOf(p.hand.find((x) => x.uid === uid)!.card);
    if (card.type === "hoax") return 0;
    // A field variant out of its weather, season or trip is weak right now: bury it before a good one.
    if (card.type === "cryptid" && card.field && card.field.kind !== "stray" && !fieldFits(g, card)) return 1;
    if (card.type === "cryptid") return card.cost > p.camp + 1 ? 2 : 4;
    return 3;
  };
  rumors.sort((a, b) => rank(a.uid) - rank(b.uid));
  // Guard the slot an enemy could score in next turn, if there is one.
  const foe = g.players[other(side)];
  const danger = (slot: number) => foe.slots.some((s, i) => s?.kind === "cryptid" && (i === slot || (cardOf(s.inst.card) as CryptidCard).body === "winged"));
  const best = rumors.find((m) => danger(m.slot)) ?? rumors[0]!;
  return rank(best.uid) <= 3 || danger(best.slot) ? best : null;
}

/** Plays out a whole turn for `side` (tests and simulations). */
export function aiTurn(g: Sightings, side: Side, level: AiLevel, rand: () => number = Math.random): Sightings {
  for (let steps = 0; steps < 40; steps++) {
    if (g.phase === "over" || g.active !== side) return g;
    const m = aiMove(g, side, level, rand);
    g = applySightings(g, side, m);
    if (m.t === "end") return g;
  }
  return g.phase === "over" || g.active !== side ? g : applySightings(g, side, legalMoves(g, side).find((m) => m.t === "end")!);
}
