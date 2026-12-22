/**
 * SIGHTINGS: the rules engine. The whole game lives in one plain object (kept on the server); each
 * player is sent their own view of it (viewFor: no peeking at the other's hand, deck or Rumors).
 * Every move is checked here, so a phone can't cheat. The rulebook it follows is RULES in cards.ts.
 *
 * Shuffles use a seeded generator kept in the state, so a game replays the same from the same moves.
 */
import type { HuntKind } from "@/lib/cryptids";
import { CARDS, FEARSOME, HAUNTS, HAUNT_KINDS, REGIONS, SEASONS, cardOf, isLegend, regionsOf, type Card, type CryptidCard, type GearCard, type Hour, type Sky } from "@/lib/sightings/cards";

export const PROOF_TO_WIN = 5;
/** Five Proof must be at least two kinds; at this many, any mix wins. */
export const PROOF_ANY_MIX = 7;
/** A full case file (a Photo, a Footprint and a Witness) wins with this many Proof in all. */
export const CASE_CLOSED = 4;
/** Every this-many enemy cryptids you Scare Off leave you a Footprint. */
export const SCARES_FOR_TRACKS = 2;
/** …but only once a game (Dec 18: every second scare decided 94% of wins and games ran 16 turns). */
export const TRACKS_PER_GAME = 1;
export type EvKind = "photo" | "footprint" | "witness";
export type Evidence = Record<EvKind, number>;
export const EV_NAMES: Record<EvKind, string> = { photo: "Photo", footprint: "Footprint", witness: "Witness" };
export const MAX_CAMP = 6;
/** At the start of your turn your hand is topped up to this many (after your usual draw). */
export const HAND_TOP_UP = 3;
export const HAND_LIMIT = 7;
export const START_HAND = 5;
/** A game that somehow goes this long ends (the player with more Proof wins). */
export const TURN_CAP = 200;

export class RuleError extends Error {}

export type Side = 0 | 1;
export type Inst = { uid: number; card: string };
export type Rumor = { kind: "rumor"; inst: Inst; /** The turn it was spread (can't be Confirmed that turn). */ set: number };
export type InPlay = {
  kind: "cryptid";
  inst: Inst;
  wounds: number;
  /** Arrived this turn: can't act (unless Swift). */
  fresh: boolean;
  /** Has acted this turn. */
  spent: boolean;
  /** Stays spent on its owner's next turn. */
  stuck: boolean;
  /** The turn its Stampede was used (once a turn). */
  again?: number;
  /** The turn its Next Aisle was used (once a turn). */
  dodged?: number;
  /** Power it has gained for good (the Wendigo's hunger). */
  fed?: number;
  /** Hidden by a Hunting Blind: enemy Gear and Weather can't target it through this turn. */
  blind?: number;
};
export type Slot = Rumor | InPlay | null;

export type Player = {
  id: string;
  deck: Inst[];
  hand: Inst[];
  discard: Inst[];
  slots: [Slot, Slot, Slot];
  proof: number;
  camp: number;
  lure: number;
  /** Rumors still allowed this turn. */
  rumors: number;
  /** The next Lure this turn costs this much less (Full Moon). */
  discount: number;
  /** Slots enemy cryptids can't Prowl into until this player's next turn (Salt Line). */
  wards: number[];
  /** Kept or redrawn: the opening hand is settled. */
  ready: boolean;
  /** Rumor uids this player has looked at (Peek, Trail Camera, Rain). */
  seen: number[];
  /** Bait played this turn (Local Legend). */
  bait?: number;
  /** Painted on the Bluffs has given its Proof this game. */
  painted?: boolean;
  /** Each Proof by kind: Photos (Sightings), Footprints (Scaring Off), Witnesses (Confirming, a rival out of cards). */
  ev?: Evidence;
  /** Enemy cryptids Scared Off toward the next Footprint. */
  scares?: number;
  /** Footprints this player has had from Tracks this game. */
  tracks?: number;
  /** This turn's Sightings and enemy Scare Offs (for Witness cards), and the turn a Witness card was last played. */
  turnPhotos?: number;
  turnScares?: number;
  witnessTurn?: number;
  /** The Cemetery has sent a cryptid of yours back to your hand this game. */
  buried?: boolean;
  /** Cryptids this player has caught in the Hunt (card ids): theirs play with +1 Grit. */
  caught?: string[];
  /** A Game Feeder: the next Beast Lured this turn costs 1 more less. */
  feeder?: boolean;
  /** A Blurry Video: no Rumor on this player's next turn. */
  quiet?: boolean;
  /** A Tall Tale: extra Lure on this player's next turn. */
  tale?: number;
};

export type LogEntry = { turn: number; side: Side | null; text: string };

export type Sightings = {
  k: "sightings";
  rng: number;
  players: [Player, Player];
  haunts: [HuntKind, HuntKind, HuntKind];
  clock: Hour;
  sky: Sky;
  turn: number;
  active: Side;
  phase: "opening" | "play" | "over";
  winner: Side | null;
  /** Power boosts until the end of the turn: [side, amount, only this body] (Night Vision, Harvest Moon). */
  boosts: [Side, number, CryptidCard["body"]?][];
  /** Power taken off one cryptid until the end of the turn: [uid, amount] (Spotlight). */
  dims?: [number, number][];
  log: LogEntry[];
  /** What just happened, for the screen to show (a Clash, an Ambush…). */
  last: Event[];
  /** The newest moves' events, numbered (applySightings), for playing back what a table missed. */
  seq?: number;
  recent?: { seq: number; ev: Event[] }[];
  nextUid: number;
  /** The real month the game began in (1–12): season variants go by it. */
  month?: number;
  /** Fast draw (a game option): 2 cards a turn instead of 1. */
  fastDraw?: boolean;
  /** The weekly field report this game was started under: its Sky's cryptids get +1 Power. */
  report?: { week: string; sky: Sky };
  /** A Haunt from where you really are (games against the computer): its slot and the real place's name. */
  place?: { slot: number; name: string };
  /** Every move of the game from its start, for the replay (kept by the table, not the engine's search). */
  tape?: { start: Sightings; moves: [Side, Move][] };
  /** The guided first game: the basic rules (no Haunt rules, pairings, Night changes or kinds of Proof). */
  basic?: boolean;
};

export type Event =
  | { e: "lure"; side: Side; slot: number; card: string }
  | { e: "rumor"; side: Side; slot: number }
  | { e: "confirm"; side: Side; slot: number; card: string }
  | { e: "sighting"; side: Side; slot: number; at: number }
  | { e: "clash"; side: Side; slot: number; at: number; dealt: number; took: number }
  | { e: "ambush"; side: Side; slot: number; at: number; card: string; dealt: number }
  | { e: "hoax"; side: Side; at: number; card: string }
  | { e: "bluff"; side: Side; at: number; card: string }
  | { e: "scared"; side: Side; slot: number; card: string }
  | { e: "play"; side: Side; card: string }
  | { e: "proof"; side: Side; n: number; kind?: EvKind; why?: string }
  | { e: "wound"; side: Side; slot: number; n: number }
  | { e: "draw"; side: Side; n: number };

export type Target = { side: Side; slot: number };
export type Move =
  | { t: "keep" }
  | { t: "redraw" }
  | { t: "lure"; uid: number; slot: number; target?: Target }
  | { t: "rumor"; uid: number; slot: number }
  | { t: "confirm"; slot: number; target?: Target }
  | { t: "scrap"; slot: number }
  | { t: "play"; uid: number; target?: Target; to?: number; pick?: number | string }
  | { t: "prowl"; slot: number; at?: number; slip?: boolean }
  | { t: "roam"; slot: number; to: number }
  | { t: "dive"; slot: number }
  | { t: "end"; discard?: number[] }
  | { t: "concede" };

// ---------------------------------------------------------------- the seeded shuffle

function next(game: Sightings): number {
  // mulberry32
  let t = (game.rng = (game.rng + 0x6d2b79f5) >>> 0);
  t = Math.imul(t ^ (t >>> 15), t | 1);
  t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
}
function shuffle<T>(game: Sightings, list: T[]) {
  for (let i = list.length - 1; i > 0; i--) {
    const j = Math.floor(next(game) * (i + 1));
    [list[i], list[j]] = [list[j]!, list[i]!];
  }
}

// ---------------------------------------------------------------- setting up

const otherSide = (side: Side): Side => (side === 0 ? 1 : 0);
const cryptidOf = (id: string) => {
  const card = cardOf(id);
  return card.type === "cryptid" ? card : null;
};

export function newSightings(ids: [string, string], decks: [string[], string[]], seed: number, month = new Date().getMonth() + 1, opts: { fastDraw?: boolean; report?: { week: string; sky: Sky }; caught?: [string[] | null, string[] | null] } = {}): Sightings {
  const game: Sightings = {
    k: "sightings",
    month,
    ...(opts.fastDraw ? { fastDraw: true } : {}),
    ...(opts.report ? { report: opts.report } : {}),
    rng: seed >>> 0,
    players: [blankPlayer(ids[0]), blankPlayer(ids[1])],
    haunts: ["woods", "water", "park"],
    clock: "night",
    sky: opts.report?.sky ?? "clear",
    turn: 0,
    active: 0,
    phase: "opening",
    winner: null,
    boosts: [],
    log: [],
    last: [],
    nextUid: 1,
  };
  opts.caught?.forEach((c, i) => c?.length && (game.players[i]!.caught = c.slice(0, 600)));
  const kinds = [...HAUNT_KINDS];
  shuffle(game, kinds);
  game.haunts = [kinds[0]!, kinds[1]!, kinds[2]!];
  for (const side of [0, 1] as Side[]) {
    const p = game.players[side];
    p.deck = decks[side].map((card) => ({ uid: game.nextUid++, card }));
    shuffle(game, p.deck);
    draw(game, side, START_HAND, false);
  }
  game.active = next(game) < 0.5 ? 0 : 1;
  return game;
}

function blankPlayer(id: string): Player {
  return { id, deck: [], hand: [], discard: [], slots: [null, null, null], proof: 0, camp: 0, lure: 0, rumors: 0, discount: 0, wards: [], ready: false, seen: [] };
}

// ---------------------------------------------------------------- helpers

function say(game: Sightings, side: Side | null, text: string) {
  game.log.push({ turn: game.turn, side, text });
  if (game.log.length > 80) game.log.splice(0, game.log.length - 80);
}
const nameOf = (inst: Inst) => cardOf(inst.card).name;

function draw(game: Sightings, side: Side, n: number, deckOutCounts = true) {
  const p = game.players[side];
  let drawn = 0;
  for (let i = 0; i < n; i++) {
    const inst = p.deck.shift();
    if (!inst) {
      if (deckOutCounts) {
        say(game, side, "Out of cards: their rival gains a Proof (a Witness).");
        gainProof(game, otherSide(side), 1, "witness", "deck out");
      }
      break;
    }
    p.hand.push(inst);
    drawn++;
  }
  if (drawn) game.last.push({ e: "draw", side, n: drawn });
}

/** A player's Proof by kind (a game from before kinds counts all of it as Photos). */
export const evOf = (p: Player): Evidence => (p.ev && p.ev.photo + p.ev.footprint + p.ev.witness === p.proof ? p.ev : { photo: p.proof, footprint: 0, witness: 0 });

function gainProof(game: Sightings, side: Side, n: number, kind: EvKind = "photo", why?: string) {
  const p = game.players[side];
  const ev = { ...evOf(p) };
  if (n >= 0) ev[kind] += n;
  else if (kind !== "photo" && ev[kind] >= -n) ev[kind] += n;
  else {
    // Losing Proof takes a Photo first (a doctored one), then whatever's most.
    for (let k = 0; k < -n; k++) {
      const from: EvKind = ev.photo > 0 ? "photo" : ev.footprint >= ev.witness ? "footprint" : "witness";
      if (ev[from] > 0) ev[from] -= 1;
    }
  }
  p.ev = ev;
  p.proof = ev.photo + ev.footprint + ev.witness;
  game.last.push({ e: "proof", side, n, kind, ...(why ? { why } : {}) });
  checkWin(game);
}

/** Has this player made the case? 5 Proof of at least two kinds, 7 of any, or a full case file (one of each) at 4. */
export function caseMade(p: Player): "five" | "seven" | "closed" | null {
  const ev = evOf(p);
  const kinds = (["photo", "footprint", "witness"] as EvKind[]).filter((k) => ev[k] > 0).length;
  if (kinds === 3 && p.proof >= CASE_CLOSED) return "closed";
  if (p.proof >= PROOF_TO_WIN && kinds >= 2) return "five";
  if (p.proof >= PROOF_ANY_MIX) return "seven";
  return null;
}

/** One more Proof, of some kind, would make this player's case. */
export function nearCase(p: Player): boolean {
  if (caseMade(p)) return false;
  const ev = evOf(p);
  return (["photo", "footprint", "witness"] as EvKind[]).some((k) => caseMade({ ...p, proof: p.proof + 1, ev: { ...ev, [k]: ev[k] + 1 } }) !== null);
}

function checkWin(game: Sightings) {
  if (game.phase === "over") return;
  const made = (p: Player) => (game.basic ? (p.proof >= PROOF_TO_WIN ? ("five" as const) : null) : caseMade(p));
  const [a, b] = [made(game.players[0]), made(game.players[1])];
  if (!a && !b) return;
  game.winner = a && b ? game.active : a ? 0 : 1;
  game.phase = "over";
  const how = (a && b ? (game.active === 0 ? a : b) : (a ?? b))!;
  say(game, game.winner, how === "closed" ? "Case closed: a Photo, a Footprint and a Witness. They win!" : how === "seven" ? "Wins with 7 Proof!" : "Wins with 5 Proof!");
}

const over = (game: Sightings) => game.phase === "over";

/** A face-up cryptid in a slot, or null. */
function at(game: Sightings, side: Side, slot: number): InPlay | null {
  const s = game.players[side].slots[slot];
  return s && s.kind === "cryptid" ? s : null;
}
function hasInPlay(game: Sightings, side: Side, test: (card: CryptidCard, slot: number) => boolean) {
  return game.players[side].slots.some((s, i) => s?.kind === "cryptid" && test(cryptidOf(s.inst.card)!, i));
}

/** A cryptid's Power right now (min 0). */
export function powerOf(game: Sightings, side: Side, slot: number, ctx: { prowling?: boolean; clash?: Target | null } = {}): number {
  const me = at(game, side, slot);
  if (!me) return 0;
  const card = cryptidOf(me.inst.card)!;
  let power = card.power;
  if (card.hour && card.hour === game.clock) power += 1;
  if (card.habitats.includes(game.haunts[slot]!)) power += 1;
  if (card.sky && card.sky === game.sky) power += 1;
  if (game.report && card.sky === game.report.sky) power += 1;
  if (!game.basic) {
    // The Overlook: charging downhill.
    if (ctx.prowling && game.haunts[slot] === "high") power += 1;
    // Night: day cryptids are out of their element.
    if (game.clock === "night" && card.hour === "day") power -= 1;
    // Fearsome Critters run together.
    if (FEARSOME.has(card.art) && hasInPlay(game, side, (c, i) => i !== slot && FEARSOME.has(c.art))) power += 1;
  }
  if (card.body === "hound" && hasInPlay(game, side, (c, i) => i !== slot && c.body === "hound")) power += 1;
  if (card.body === "beast" && ctx.prowling && ctx.clash) power += 1;
  if (game.clock === "night" && hasInPlay(game, side, (c, i) => i !== slot && c.ability === "nightLights")) power += 1;
  for (const [s, n, body] of game.boosts) if (s === side && (!body || body === card.body)) power += n;
  for (const [uid, n] of game.dims ?? []) if (uid === me.inst.uid) power -= n;
  power += me.fed ?? 0;
  if (card.field && card.field.kind !== "stray") power += fieldFits(game, card) ? 1 : -1;
  const foe = otherSide(side);
  // The spirit of the peak: at its Haunt and the ones next to it.
  if (hasInPlay(game, foe, (c, i) => c.ability === "peakSpirit" && Math.abs(i - slot) <= 1)) power -= 2;
  // Flatwoods' fumes: at its Haunt and the ones next to it.
  if (hasInPlay(game, foe, (c, i) => c.ability === "fumes" && Math.abs(i - slot) <= 1)) power -= 1;
  // In a Clash with the Skunk Ape.
  if (ctx.clash) {
    const other = at(game, ctx.clash.side, ctx.clash.slot);
    if (other && cryptidOf(other.inst.card)!.ability === "stench") power -= 1;
    // Prowling into the Goatman's Haunt.
    if (ctx.prowling && other && cryptidOf(other.inst.card)!.ability === "toll") power -= 1;
  }
  return Math.max(0, power);
}

/** Is a field variant in its weather or season right now? */
export function fieldFits(game: Sightings, card: CryptidCard): boolean {
  const f = card.field;
  if (!f) return false;
  const month = game.month ?? new Date().getMonth() + 1;
  if (f.kind === "weather") return game.sky === f.sky;
  if (f.kind === "trip") return f.months.includes(month);
  if (f.kind === "stray") return true;
  return SEASONS[f.season].months.includes(month);
}

/** A cryptid's Grit right now (its perks can add to it). */
export function gritNow(game: Sightings, slot: InPlay): number {
  const card = cryptidOf(slot.inst.card)!;
  let grit = card.grit;
  if (card.perk === "element" && card.hour && card.hour === game.clock) grit += 1;
  if (card.perk === "weatherwise" && card.sky && card.sky === game.sky) grit += 1;
  if (card.field && (card.field.kind === "weather" || card.field.kind === "season") && fieldFits(game, card)) grit += 1;
  if (game.basic) return grit;
  // Night: night cryptids grow bolder.
  if (game.clock === "night" && card.hour === "night") grit += 1;
  // Where it stands and who's with it (gritNow doesn't know the slot, so look it up).
  for (const side of [0, 1] as Side[]) {
    const i = game.players[side].slots.indexOf(slot);
    if (i < 0) continue;
    if (game.haunts[i] === "water" && card.body === "serpent") grit += 1;
    // One you caught yourself in the Hunt.
    if (game.players[side].caught?.includes(card.of ?? card.id)) grit += 1;
    const mates = (test: (c: CryptidCard) => boolean) => hasInPlay(game, side, (c, j) => j !== i && test(c));
    // Lake monsters together; cryptids from the same state together.
    if (card.body === "serpent" && card.habitats.includes("water") && mates((c) => c.body === "serpent" && c.habitats.includes("water"))) grit += 1;
    if (mates((c) => c.states.some((st) => card.states.includes(st)))) grit += 1;
  }
  return grit;
}
const gritOf = gritNow;

/** What a cryptid of yours costs to Lure right now. */
export function lureCost(game: Sightings, side: Side, card: CryptidCard, slot?: number): number {
  const p = game.players[side];
  const lost = card.field?.kind === "trip" && !fieldFits(game, card) ? 1 : 0;
  const base = Math.max(0, card.cost - lost - p.discount - (p.discount > 0 && p.feeder && card.body === "beast" ? 1 : 0) - (card.perk === "localLegend" && (p.bait ?? 0) > 0 ? 1 : 0));
  // The Trailhead: 1 less to Lure there (never below 1). With no slot named, the cheapest open one.
  const trail = (i: number) => game.haunts[i] === "woods" && !p.slots[i];
  if (game.basic) return base;
  const atTrail = slot === undefined ? [0, 1, 2].some(trail) : game.haunts[slot] === "woods";
  return atTrail && base > 1 ? base - 1 : base;
}
/** What a Gear, Weather or Bait card costs you right now (the Registrar's Form Denied). */
export function playCost(game: Sightings, side: Side, card: Card): number {
  const denied = (card.type === "gear" || card.type === "bait") && hasInPlay(game, otherSide(side), (c) => c.ability === "denied");
  return card.cost + (denied ? 1 : 0);
}
/** Can it act the turn it arrives? (Swift, or Pounce at one of its habitats.) */
export function quick(game: Sightings, card: CryptidCard, slot: number) {
  return card.body === "hopper" || (card.ability === "pounce" && card.habitats.includes(game.haunts[slot]!));
}
/** The Haunts it can Prowl into from `slot`. */
export function reachOf(card: CryptidCard, slot: number): number[] {
  if (card.body === "winged" || card.ability === "coast") return [0, 1, 2];
  if (card.ability === "longNeck") return [slot - 1, slot, slot + 1].filter((i) => i >= 0 && i <= 2);
  return [slot];
}
/** Why a cryptid can't Prowl into that enemy slot, or null. */
export function blocked(game: Sightings, side: Side, to: number): string | null {
  const foe = otherSide(side);
  if (game.players[foe].wards.includes(to)) return "A Salt Line keeps cryptids out of there until their next turn.";
  const there = at(game, foe, to);
  if (there && cryptidOf(there.inst.card)!.ability === "fogShape" && game.sky === "fog") return `${nameOf(there.inst)} can't be reached in the fog.`;
  if (hasInPlay(game, foe, (c, i) => c.ability === "astray" && Math.abs(i - to) === 1)) return "The Stick People lead it astray: it can't Prowl in there.";
  if (there && cryptidOf(there.inst.card)!.ability === "trees" && (game.haunts[to] === "woods" || game.haunts[to] === "high")) return `${nameOf(there.inst)} is among the trees: nothing can Prowl into it here.`;
  return null;
}
/** Does an enemy cryptid's "when it arrives" ability get to pick this one? (Shy.) */
export const pickable = (game: Sightings, t: Target) => {
  const s = at(game, t.side, t.slot);
  return !!s && cryptidOf(s.inst.card)!.perk !== "shy";
};
export const nearby = (game: Sightings, side: Side, slot: number, test: (c: CryptidCard) => boolean) => [slot - 1, slot, slot + 1].some((i) => i >= 0 && i <= 2 && !!at(game, side, i) && test(cryptidOf(at(game, side, i)!.inst.card)!));

/** Puts Wounds on a cryptid (Scaring it Off is done after, by settle()). */
function wound(game: Sightings, side: Side, slot: number, n: number, byEffect: boolean) {
  const s = at(game, side, slot);
  if (!s || n <= 0) return;
  const card = cryptidOf(s.inst.card)!;
  if (byEffect && card.ability === "fearless") return;
  if (byEffect && card.perk === "thickHide") n -= 1;
  if (n <= 0) return;
  s.wounds += n;
  game.last.push({ e: "wound", side, slot, n });
}

/**
 * Scares Off every cryptid whose Wounds reached its Grit, with what that sets off. `killers` maps a
 * cryptid's uid to the one that scared it off in a Clash (for Char-Man and the Black Dog).
 */
function settle(game: Sightings, killers: Map<number, Target> = new Map()) {
  for (let guard = 0; guard < 12 && !over(game); guard++) {
    let any = false;
    for (const side of [game.active, otherSide(game.active)] as Side[]) {
      for (let slot = 0; slot < 3; slot++) {
        const s = at(game, side, slot);
        if (!s || s.wounds < gritOf(game, s)) continue;
        // Mo'o, guardian of the waters: the ones near it stop 1 Wound short.
        if (game.players[side].slots.some((g, i) => g !== s && g?.kind === "cryptid" && Math.abs(i - slot) <= 1 && cryptidOf(g.inst.card)!.ability === "guardian")) {
          s.wounds = gritOf(game, s) - 1;
          continue;
        }
        any = true;
        scareOff(game, side, slot, killers.get(s.inst.uid) ?? null, killers);
        if (over(game)) return;
      }
    }
    if (!any) return;
  }
}

function scareOff(game: Sightings, side: Side, slot: number, killer: Target | null, killers: Map<number, Target>) {
  const p = game.players[side];
  const s = at(game, side, slot)!;
  const card = cryptidOf(s.inst.card)!;
  p.slots[slot] = null;
  game.last.push({ e: "scared", side, slot, card: card.id });
  say(game, side, `${card.name} was Scared Off.`);
  const k0 = killer ? at(game, killer.side, killer.slot) : null;
  const taker = k0 && cryptidOf(k0.inst.card)!.ability === "darkPath" && card.ability !== "curse" ? killer!.side : null;
  if (taker !== null) {
    game.players[taker].hand.push(s.inst);
    say(game, taker, `${card.name} is taken onto a dark path.`);
  } else if (card.ability === "curse") {
    p.hand.push(s.inst);
    say(game, side, `${card.name} slinks back to their hand.`);
  } else if (!game.basic && game.haunts[slot] === "graves" && !p.buried) {
    p.buried = true;
    p.hand.push(s.inst);
    say(game, side, `${card.name} rises from the Cemetery, back to their hand.`);
  } else if (card.ability === "haunting") {
    p.slots[slot] = { kind: "rumor", inst: s.inst, set: game.turn };
    game.last.push({ e: "rumor", side, slot });
    say(game, side, `${card.name} lingers, out of sight.`);
  } else p.discard.push(s.inst);
  if (card.ability === "tears") draw(game, side, 2);
  // Scavengers at this Haunt.
  for (const sd of [0, 1] as Side[]) {
    const sc = at(game, sd, slot);
    if (sc && sc !== s && cryptidOf(sc.inst.card)!.perk === "scavenger" && sc.wounds > 0) sc.wounds -= 1;
  }
  if (killer) {
    const k = at(game, killer.side, killer.slot);
    if (k && cryptidOf(k.inst.card)!.ability === "snatch" && p.hand.length) {
      const i = Math.floor(next(game) * p.hand.length);
      const [gone] = p.hand.splice(i, 1);
      p.discard.push(gone!);
      say(game, side, `${nameOf(k.inst)} snatched a card from their hand.`);
    }
    const kc = k ? cryptidOf(k.inst.card)! : null;
    // Painted on the Bluffs: once a game (Dec 17 balance: 64% when it was every time).
    if (k && kc!.ability === "bluffPainting" && !game.players[killer.side].painted) {
      game.players[killer.side].painted = true;
      gainProof(game, killer.side, 1, "footprint", "Painted on the Bluffs");
    }
    if (k && kc!.ability === "hunger") {
      k.wounds = 0;
      k.fed = (k.fed ?? 0) + 1;
    }
    if (k && card.ability === "burnBack") {
      wound(game, killer.side, killer.slot, 2, false);
    }
    if (k && card.ability === "thirdTime") {
      k.wounds = Math.max(k.wounds, gritOf(game, k));
      say(game, killer.side, `It saw the Black Dog a third time.`);
      // Scared off by this, it has no killer of its own.
      killers.delete(k.inst.uid);
    }
  }
  if (killer && killer.side !== side) game.players[killer.side].turnScares = (game.players[killer.side].turnScares ?? 0) + 1;
  if (isLegend(card)) gainProof(game, otherSide(side), 1, "footprint", `scared off ${card.name}, a Legendary`);
  // Tracks: your second enemy Scare Off leaves you a Footprint, once a game.
  if (!over(game) && !game.basic && killer && killer.side !== side && (game.players[killer.side].tracks ?? 0) < TRACKS_PER_GAME) {
    const kp = game.players[killer.side];
    kp.scares = (kp.scares ?? 0) + 1;
    if (kp.scares < SCARES_FOR_TRACKS) say(game, killer.side, `Scare Off ${kp.scares} of ${SCARES_FOR_TRACKS} toward Tracks (a Footprint, once a game).`);
    if (kp.scares >= SCARES_FOR_TRACKS) {
      kp.scares = 0;
      kp.tracks = (kp.tracks ?? 0) + 1;
      say(game, killer.side, "Tracks left behind: a second Scare Off is +1 Proof (a Footprint). That's the tracks for this game.");
      gainProof(game, killer.side, 1, "footprint", "Tracks: a second Scare Off");
    }
  }
}

// ---------------------------------------------------------------- the flow of turns

function startTurn(game: Sightings) {
  game.turn += 1;
  const side = game.active;
  const p = game.players[side];
  game.clock = game.clock === "day" ? "dusk" : game.clock === "dusk" ? "night" : "day";
  p.camp = Math.min(MAX_CAMP, p.camp + 1);
  p.lure = p.camp + (p.tale ?? 0);
  p.rumors = p.quiet ? 0 : 1;
  p.turnPhotos = 0;
  p.turnScares = 0;
  p.discount = 0;
  p.bait = 0;
  p.feeder = false;
  p.quiet = false;
  p.tale = 0;
  p.wards = [];
  for (const s of p.slots) {
    if (s?.kind !== "cryptid") continue;
    s.fresh = false;
    s.spent = s.stuck;
    s.stuck = false;
  }
  // A perk's extra Grit can end with the hour: anything worn out is Scared Off now.
  settle(game);
  if (over(game)) return;
  // The very first turn of the game: the first player doesn't draw.
  // Draw 1 (2 with Fast draw), then top up to 3 if that still leaves you short. Only the usual draw
  // counts against an empty deck.
  if (game.turn > 1) {
    draw(game, side, game.fastDraw ? 2 : 1);
    const short = HAND_TOP_UP - game.players[side].hand.length;
    if (short > 0 && !over(game)) draw(game, side, short, false);
  }
  if (over(game)) return;
  // The Park: a cryptid of yours resting there heals 1 Wound.
  for (let i = 0; i < 3 && !game.basic; i++) {
    const s = at(game, side, i);
    if (s && game.haunts[i] === "park" && s.wounds > 0) s.wounds -= 1;
  }
  // Mend, and the Sanatorium Hill Hound's rounds at Night.
  if (hasInPlay(game, side, (c) => c.ability === "mend") || (game.clock === "night" && hasInPlay(game, side, (c) => c.ability === "rounds"))) {
    for (let i = 0; i < 3; i++) {
      const s = at(game, side, i);
      if (s && s.wounds > 0) s.wounds -= 1;
    }
  }
  // The Menehune build by morning.
  if (hasInPlay(game, side, (c) => c.ability === "byMorning")) {
    for (let i = 0; i < 3; i++) {
      if (p.slots[i]) continue;
      const inst = p.deck.shift();
      if (!inst) break;
      p.slots[i] = { kind: "rumor", inst, set: game.turn };
      game.last.push({ e: "rumor", side, slot: i });
    }
  }
  // The Nightmarchers.
  if (game.clock === "night" && hasInPlay(game, side, (c) => c.ability === "nightMarch")) {
    for (let i = 0; i < 3; i++) wound(game, otherSide(side), i, 2, false);
    say(game, side, "The Nightmarchers pass: 2 Wounds on each enemy cryptid.");
    settle(game);
    if (over(game)) return;
  }
  // Mothman's omen.
  if (game.clock === "night" && hasInPlay(game, side, (c) => c.ability === "omen")) {
    for (let i = 0; i < 3; i++) wound(game, otherSide(side), i, 1, false);
    say(game, side, "Mothman's omen: a Wound on each enemy cryptid.");
    settle(game);
  }
}

function endTurn(game: Sightings) {
  game.boosts = [];
  game.dims = [];
  if (game.turn >= TURN_CAP) {
    const [a, b] = [game.players[0].proof, game.players[1].proof];
    game.phase = "over";
    game.winner = a === b ? null : a > b ? 0 : 1;
    say(game, null, "The season's over.");
    return;
  }
  game.active = otherSide(game.active);
  startTurn(game);
}

// ---------------------------------------------------------------- moves

/** How many recent moves' events a game keeps (for a table that missed some to play them back). */
const RECENT = 12;

/** Applies one move by `side` (throws RuleError if it isn't allowed). Returns a new game object. */
export function applySightings(prev: Sightings, side: Side, move: Move): Sightings {
  const game = applyMove(prev, side, move);
  // Numbered, so a table that last saw move n can play back n+1, n+2… (a friend's turn arriving at once).
  if (game.last.length) {
    const seq = (prev.seq ?? 0) + 1;
    game.seq = seq;
    game.recent = [...(prev.recent ?? []), { seq, ev: game.last }].slice(-RECENT);
  }
  return game;
}

/** A move made for real at a table: kept on the game's tape (up to 800), for the replay afterwards. */
export function taped(prev: Sightings, side: Side, move: Move, next: Sightings): Sightings {
  const { tape, ...rest } = prev;
  const start = tape?.start ?? (structuredClone({ ...rest, recent: [], last: [], log: [] }) as Sightings);
  const moves = [...(tape?.moves ?? []), [side, move] as [Side, Move]];
  return moves.length > 800 ? next : { ...next, tape: { start, moves } };
}

function applyMove(prev: Sightings, side: Side, move: Move): Sightings {
  const { tape, ...bare } = prev;
  const game = structuredClone(bare) as Sightings;
  if (tape) game.tape = tape;
  game.last = [];
  if (move.t === "concede") {
    if (over(game)) throw new RuleError("The game's over.");
    game.phase = "over";
    game.winner = otherSide(side);
    say(game, side, "Conceded.");
    return game;
  }
  if (over(game)) throw new RuleError("The game's over.");
  const p = game.players[side];

  if (game.phase === "opening") {
    if (p.ready) throw new RuleError("Waiting for your rival to settle their hand.");
    if (move.t === "redraw") {
      p.deck.push(...p.hand);
      p.hand = [];
      shuffle(game, p.deck);
      draw(game, side, START_HAND, false);
      say(game, side, "Redrew their hand.");
    } else if (move.t !== "keep") throw new RuleError("Keep your hand or redraw it first.");
    p.ready = true;
    if (game.players[0].ready && game.players[1].ready) {
      game.phase = "play";
      say(game, game.active, "Goes first.");
      startTurn(game);
    }
    return game;
  }

  if (game.active !== side) throw new RuleError("It's your rival's turn.");
  const foe = otherSide(side);
  const fromHand = (uid: number) => {
    const i = p.hand.findIndex((x) => x.uid === uid);
    if (i < 0) throw new RuleError("That card isn't in your hand.");
    return i;
  };
  const slotOk = (slot: number) => {
    if (!Number.isInteger(slot) || slot < 0 || slot > 2) throw new RuleError("That's not a slot.");
  };
  const pay = (n: number) => {
    if (p.lure < n) throw new RuleError(`That needs ${n} Lure (you have ${p.lure}).`);
    p.lure -= n;
  };

  switch (move.t) {
    case "lure": {
      slotOk(move.slot);
      const i = fromHand(move.uid);
      const card = cryptidOf(p.hand[i]!.card);
      if (!card) throw new RuleError("Only cryptids can be Lured.");
      if (p.slots[move.slot]) throw new RuleError("That slot isn't empty.");
      const cost = lureCost(game, side, card, move.slot);
      pay(cost);
      if (p.discount > 0 && cost < card.cost) {
        p.discount = 0;
        p.feeder = false;
      }
      const [inst] = p.hand.splice(i, 1);
      p.slots[move.slot] = { kind: "cryptid", inst: inst!, wounds: 0, fresh: true, spent: false, stuck: false };
      game.last.push({ e: "lure", side, slot: move.slot, card: card.id });
      say(game, side, `Lured ${card.name}.`);
      arrive(game, side, move.slot, move.target);
      if (!over(game) && !game.basic && game.haunts[move.slot] === "library") draw(game, side, 1);
      return game;
    }
    case "rumor": {
      slotOk(move.slot);
      if (p.rumors <= 0) throw new RuleError("You've spread your Rumor this turn.");
      if (p.slots[move.slot]) throw new RuleError("That slot isn't empty.");
      const [inst] = p.hand.splice(fromHand(move.uid), 1);
      p.rumors -= 1;
      p.slots[move.slot] = { kind: "rumor", inst: inst!, set: game.turn };
      game.last.push({ e: "rumor", side, slot: move.slot });
      say(game, side, "Spread a Rumor.");
      return game;
    }
    case "confirm": {
      slotOk(move.slot);
      const s = p.slots[move.slot];
      if (!s || s.kind !== "rumor") throw new RuleError("There's no Rumor of yours there.");
      if (s.set === game.turn) throw new RuleError("A Rumor can be Confirmed from your next turn.");
      const card = cryptidOf(s.inst.card);
      if (!card) throw new RuleError("Only a cryptid Rumor can be Confirmed.");
      pay(Math.max(1, card.cost - 1 - (!game.basic && game.haunts[move.slot] === "ruins" ? 1 : 0)));
      p.slots[move.slot] = { kind: "cryptid", inst: s.inst, wounds: 0, fresh: true, spent: false, stuck: false };
      forget(game, s.inst.uid);
      game.last.push({ e: "confirm", side, slot: move.slot, card: card.id });
      say(game, side, `Confirmed ${card.name}.`);
      arrive(game, side, move.slot, move.target);
      // Seen where it belongs: a Witness.
      if (!over(game) && !game.basic && card.habitats.includes(game.haunts[move.slot]!) && at(game, side, move.slot)) {
        say(game, side, `Seen at home: +1 Proof (a Witness).`);
        gainProof(game, side, 1, "witness", `${card.name} confirmed at home`);
      }
      return game;
    }
    case "scrap": {
      slotOk(move.slot);
      const s = p.slots[move.slot];
      if (!s || s.kind !== "rumor") throw new RuleError("There's no Rumor of yours there.");
      p.slots[move.slot] = null;
      p.discard.push(s.inst);
      forget(game, s.inst.uid);
      say(game, side, "Scrapped a Rumor.");
      return game;
    }
    case "play": {
      const i = fromHand(move.uid);
      const card = cardOf(p.hand[i]!.card);
      if (card.type === "cryptid") throw new RuleError("Cryptids are Lured (or Spread as Rumors).");
      if (card.type === "hoax") throw new RuleError("Hoaxes can only be Spread as Rumors.");
      checkTargets(game, side, card, move);
      pay(playCost(game, side, card));
      const [inst] = p.hand.splice(i, 1);
      p.discard.push(inst!);
      game.last.push({ e: "play", side, card: card.id });
      say(game, side, `Played ${card.name}.`);
      resolvePlay(game, side, card, move);
      settle(game);
      return game;
    }
    case "prowl": {
      slotOk(move.slot);
      const me = ready(game, side, move.slot);
      const card = cryptidOf(me.inst.card)!;
      const to = move.at ?? move.slot;
      slotOk(to);
      if (!reachOf(card, move.slot).includes(to)) throw new RuleError(card.ability === "longNeck" ? "It can reach the Haunts next to its own, no farther." : "Only fliers can Prowl into another Haunt.");
      const why = blocked(game, side, to);
      if (why) throw new RuleError(why);
      me.spent = true;
      prowl(game, side, move.slot, to, move.slip === true);
      return game;
    }
    case "roam": {
      slotOk(move.slot);
      slotOk(move.to);
      const me = ready(game, side, move.slot);
      if (p.slots[move.to]) throw new RuleError("It can only Roam to an empty slot.");
      me.spent = true;
      p.slots[move.to] = me;
      p.slots[move.slot] = null;
      say(game, side, `${nameOf(me.inst)} roamed to the ${haunt(game, move.to)}.`);
      if (cryptidOf(me.inst.card)!.perk === "tracker") peekAt(game, side, { side: foe, slot: move.to });
      return game;
    }
    case "dive": {
      slotOk(move.slot);
      const me = ready(game, side, move.slot);
      if (cryptidOf(me.inst.card)!.body !== "serpent") throw new RuleError("Only serpents can Dive.");
      p.slots[move.slot] = { kind: "rumor", inst: me.inst, set: game.turn };
      say(game, side, `${nameOf(me.inst)} dove out of sight.`);
      game.last.push({ e: "rumor", side, slot: move.slot });
      return game;
    }
    case "end": {
      const extra = p.hand.length - HAND_LIMIT;
      if (extra > 0) {
        const pick = [...new Set(move.discard ?? [])];
        if (pick.length !== extra) throw new RuleError(`Discard ${extra} card${extra === 1 ? "" : "s"} first (7 is the most you can keep).`);
        for (const uid of pick) p.discard.push(p.hand.splice(fromHand(uid), 1)[0]!);
      }
      endTurn(game);
      return game;
    }
    default:
      throw new RuleError("That isn't a move.");
  }
}

const haunt = (game: Sightings, slot: number) => {
  const names: Record<HuntKind, string> = { woods: "Trailhead", high: "Overlook", water: "Water's Edge", park: "Park", graves: "Cemetery", ruins: "Ruins", bridge: "Footbridge", library: "Library" };
  return names[game.haunts[slot]!];
};

function ready(game: Sightings, side: Side, slot: number): InPlay {
  const me = at(game, side, slot);
  if (!me) throw new RuleError("There's no cryptid of yours there.");
  if (me.spent) throw new RuleError("It has already acted this turn.");
  if (me.fresh && !quick(game, cryptidOf(me.inst.card)!, slot)) throw new RuleError("It just arrived: it can act next turn.");
  return me;
}

/** A Rumor that's been flipped or moved is no longer "seen" (it's public or gone). */
function forget(game: Sightings, uid: number) {
  for (const p of game.players) p.seen = p.seen.filter((x) => x !== uid);
}

function peekAt(game: Sightings, side: Side, target: Target | undefined) {
  if (!target || target.side === side) return;
  const s = game.players[target.side].slots[target.slot];
  if (s?.kind !== "rumor") return;
  const seen = game.players[side].seen;
  if (!seen.includes(s.inst.uid)) seen.push(s.inst.uid);
}

/** A face-up enemy cryptid a Gear or Weather card may target. */
function enemyTarget(game: Sightings, side: Side, target: Target | undefined, by: "gear" | "weather" | "cryptid"): InPlay {
  if (!target || target.side === side) throw new RuleError("Pick an enemy cryptid.");
  const s = at(game, target.side, target.slot);
  if (!s) throw new RuleError("Pick an enemy cryptid.");
  const ability = cryptidOf(s.inst.card)!.ability;
  if (by === "gear" && (ability === "cameraShy" || ability === "unseen")) throw new RuleError(`${nameOf(s.inst)} can't be targeted by Gear.`);
  if (by === "weather" && ability === "unseen") throw new RuleError(`${nameOf(s.inst)} can't be targeted by Weather.`);
  if (by === "gear" && nearby(game, target.side, target.slot, (c) => c.ability === "ward")) throw new RuleError(`A Ward keeps Gear off ${nameOf(s.inst)}.`);
  if ((by === "gear" || by === "weather") && (s.blind ?? -1) >= game.turn) throw new RuleError(`${nameOf(s.inst)} is in a Hunting Blind.`);
  return s;
}
function enemyRumor(game: Sightings, side: Side, target: Target | undefined, by?: "gear" | "weather"): Rumor {
  if (!target || target.side === side) throw new RuleError("Pick an enemy Rumor.");
  const s = game.players[target.side].slots[target.slot];
  if (s?.kind !== "rumor") throw new RuleError("Pick an enemy Rumor.");
  if (by && nearby(game, target.side, target.slot, (c) => c.perk === "lookout")) throw new RuleError("A Lookout keeps watch over that Rumor.");
  return s;
}

/** When a cryptid is Lured or Confirmed. */
function arrive(game: Sightings, side: Side, slot: number, target: Target | undefined) {
  arriveEffects(game, side, slot, target);
  // The Clock or the Sky may have changed (a perk's Grit with it).
  settle(game);
}
function arriveEffects(game: Sightings, side: Side, slot: number, target: Target | undefined) {
  const me = at(game, side, slot)!;
  const card = cryptidOf(me.inst.card)!;
  const p = game.players[side];
  const foe = otherSide(side);
  if (card.body === "glow" || card.ability === "peek") peekAt(game, side, target);
  switch (card.ability) {
    case "arriveDraw":
      draw(game, side, 1);
      break;
    case "stuckHere": {
      const there = at(game, foe, slot);
      if (there && pickable(game, { side: foe, slot })) {
        there.stuck = true;
        say(game, side, `${nameOf(there.inst)} is Stuck.`);
      }
      break;
    }
    case "howl":
      if (game.clock === "night") draw(game, side, 1);
      break;
    case "swarm":
    case "siege": {
      const empties = [0, 1, 2].filter((i) => !p.slots[i]);
      for (const i of card.ability === "swarm" ? empties.slice(0, 1) : empties) {
        const inst = p.deck.shift();
        if (!inst) break;
        p.slots[i] = { kind: "rumor", inst, set: game.turn };
        game.last.push({ e: "rumor", side, slot: i });
      }
      break;
    }
    case "hellfire": {
      if (target && at(game, target.side, target.slot) && target.side !== side && pickable(game, target)) {
        wound(game, target.side, target.slot, 2, false);
        settle(game);
      }
      break;
    }
    case "wand": {
      if (target && target.side !== side && pickable(game, target)) {
        const there = at(game, target.side, target.slot);
        if (there) {
          there.stuck = true;
          say(game, side, `${nameOf(there.inst)} is Stuck.`);
        }
      }
      break;
    }
    case "film":
      say(game, side, "Caught it on film: +1 Proof.");
      gainProof(game, side, 1, "photo", "caught it on film");
      break;
    case "lunge":
      if (at(game, foe, slot) && pickable(game, { side: foe, slot })) {
        wound(game, foe, slot, 1, false);
        settle(game);
      }
      break;
    case "lureSong":
      p.lure += 1;
      break;
    case "panic":
      for (const i of [slot - 1, slot, slot + 1]) {
        if (i < 0 || i > 2) continue;
        const r = game.players[foe].slots[i];
        if (r?.kind !== "rumor") continue;
        if (cardOf(r.inst.card).type === "hoax") {
          game.players[foe].slots[i] = null;
          game.players[foe].discard.push(r.inst);
          forget(game, r.inst.uid);
          game.last.push({ e: "bluff", side: foe, at: i, card: r.inst.card });
          say(game, side, `Panic: ${nameOf(r.inst)} was only a Hoax.`);
        } else peekAt(game, side, { side: foe, slot: i });
      }
      break;
    case "scan":
      for (let i = 0; i < 3; i++) peekAt(game, side, { side: foe, slot: i });
      break;
    case "callWild": {
      const i = p.deck.findIndex((x) => cryptidOf(x.card)?.body === card.body);
      if (i >= 0) p.hand.push(p.deck.splice(i, 1)[0]!);
      shuffle(game, p.deck);
      break;
    }
    case "eclipse":
      game.clock = "night";
      say(game, side, "The sky goes dark: it's Night.");
      break;
    case "fogWalker":
      game.sky = "fog";
      p.rumors += 1;
      break;
    case "settlers": {
      const empty = [0, 1, 2].find((i) => !p.slots[i]);
      let i = -1;
      for (let k = p.discard.length - 1; k >= 0; k--) if (cryptidOf(p.discard[k]!.card)) { i = k; break; }
      if (empty !== undefined && i >= 0) {
        const [inst] = p.discard.splice(i, 1);
        p.slots[empty] = { kind: "rumor", inst: inst!, set: game.turn };
        game.last.push({ e: "rumor", side, slot: empty });
        say(game, side, "An old settlers' tale turns up again.");
      }
      break;
    }
    case "talons": {
      if (target && target.side !== side && pickable(game, target)) {
        const there = at(game, target.side, target.slot)!;
        if (gritOf(game, there) - there.wounds <= 2) {
          there.wounds = gritOf(game, there);
          settle(game);
        }
      }
      break;
    }
    case "fogShape":
      game.sky = "fog";
      break;
    case "thunderWings":
      game.sky = "storm";
      for (let i = 0; i < 3; i++) wound(game, foe, i, 1, false);
      settle(game);
      break;
    case "trickster": {
      const them = game.players[foe];
      for (let n = 0; n < 2 && them.hand.length; n++) {
        const [gone] = them.hand.splice(Math.floor(next(game) * them.hand.length), 1);
        them.discard.push(gone!);
      }
      say(game, side, "A trick: 2 cards gone from their hand.");
      break;
    }
    case "flood":
      for (const sd of [0, 1] as Side[])
        for (const i of [slot - 1, slot, slot + 1]) {
          if (i < 0 || i > 2 || (sd === side && i === slot)) continue;
          const there = at(game, sd, i);
          if (!there || cryptidOf(there.inst.card)!.perk === "stubborn") continue;
          game.players[sd].slots[i] = null;
          game.players[sd].hand.push(there.inst);
        }
      say(game, side, "The river floods.");
      break;
    case "thunder":
      game.sky = "storm";
      // A cryptid's thunder, not Weather: it Wounds even the Dover Demon.
      for (const s of [0, 1] as Side[]) for (let i = 0; i < 3; i++) if (!(s === side && i === slot)) wound(game, s, i, 1, false);
      settle(game);
      break;
  }
}

/** Why a Witness card can't be played now, or null when it can. */
export function witnessMissing(game: Sightings, side: Side, when: NonNullable<GearCard["when"]>): string | null {
  const p = game.players[side];
  if (when === "sighting" && !(p.turnPhotos ?? 0)) return "Make a Sighting this turn first.";
  if (when === "nightSighting" && (!(p.turnPhotos ?? 0) || game.clock !== "night")) return "Make a Sighting at Night first.";
  if (when === "scare" && !(p.turnScares ?? 0)) return "Scare Off an enemy cryptid this turn first.";
  if (when === "atHome" && ![0, 1, 2].some((i) => {
    const c = at(game, side, i);
    return c && cryptidOf(c.inst.card)!.habitats.includes(game.haunts[i]!);
  })) return "None of your cryptids is at a Haunt it likes.";
  return null;
}

/** Enemy Rumors Gear can look at (not under a Lookout). */
function lookableRumors(game: Sightings, side: Side): Target[] {
  const foe = otherSide(side);
  return [0, 1, 2].filter((i) => game.players[foe].slots[i]?.kind === "rumor" && !nearby(game, foe, i, (c) => c.perk === "lookout")).map((slot) => ({ side: foe, slot }));
}

function checkTargets(game: Sightings, side: Side, card: Exclude<Card, CryptidCard>, move: Extract<Move, { t: "play" }>) {
  const p = game.players[side];
  if (card.type === "gear") {
    switch (card.gear) {
      case "trailcam":
        enemyRumor(game, side, move.target, "gear");
        return;
      case "debunk":
        enemyRumor(game, side, move.target, "gear");
        return;
      case "unreliable":
        if (!(evOf(game.players[otherSide(side)]).witness > 0)) throw new RuleError("Your rival has no Witness to discredit.");
        return;
      case "skeptic":
        if (game.players[otherSide(side)].proof < 1) throw new RuleError("Your rival has no Proof yet.");
        return;
      case "retraction":
        if (!nearCase(game.players[otherSide(side)])) throw new RuleError("Retraction is for when your rival is 1 Proof from making their case.");
        return;
      case "witness": {
        if (p.witnessTurn === game.turn) throw new RuleError("One Witness card a turn.");
        const why = witnessMissing(game, side, card.when ?? "always");
        if (why) throw new RuleError(why);
        return;
      }
      case "haunt":
        if (!move.target || move.target.slot < 0 || move.target.slot > 2) throw new RuleError("Pick a Haunt.");
        if (game.haunts[move.target.slot] === card.becomes) throw new RuleError(`That's already a ${HAUNTS[card.becomes!]}.`);
        return;
      case "hoaxhunter":
        if (!lookableRumors(game, side).length) throw new RuleError("No enemy Rumor to look at.");
        return;
      case "thermal":
        enemyTarget(game, side, move.target, "gear");
        return;
      case "plaster":
        if (!p.discard.some((x) => x.uid === move.pick && cryptidOf(x.card))) throw new RuleError("Pick a cryptid in your discard pile.");
        return;
      case "newspaper":
        return;
      case "lantern": {
        if (!move.target || move.target.side !== side) throw new RuleError("Pick one of your cryptids.");
        const s = at(game, side, move.target.slot);
        if (!s || !s.spent || s.fresh) throw new RuleError("Pick one of your cryptids that has already acted (and didn't arrive this turn).");
        return;
      }
      case "saltline":
        if (!move.target || move.target.side !== side || move.target.slot < 0 || move.target.slot > 2) throw new RuleError("Pick one of your slots.");
        return;
      case "emf": {
        if (!move.target || move.target.side === side) throw new RuleError("Pick an enemy Glow cryptid or Rumor.");
        const s = game.players[move.target.side].slots[move.target.slot];
        if (s?.kind === "rumor") enemyRumor(game, side, move.target, "gear");
        else if (cryptidOf(enemyTarget(game, side, move.target, "gear").inst.card)!.body !== "glow") throw new RuleError("The EMF Meter only reads Glows.");
        return;
      }
      case "spotlight":
        enemyTarget(game, side, move.target, "gear");
        return;
      case "blind":
        if (!move.target || move.target.side !== side || !at(game, side, move.target.slot)) throw new RuleError("Pick one of your cryptids.");
        return;
      default:
        return;
    }
  }
  if (card.type === "weather" && card.fx) {
    if (card.fx === "dust") {
      if (!move.target || move.target.side !== side || !at(game, side, move.target.slot)) throw new RuleError("Pick one of your cryptids.");
      if (move.to === undefined || move.to < 0 || move.to > 2 || move.to === move.target.slot) throw new RuleError("Pick another of your slots.");
      if (game.players[side].slots[move.to]?.kind === "rumor") throw new RuleError("It can only go to an empty slot or swap with a cryptid.");
    }
    if (card.fx === "drizzle" && !p.hand.some((x) => x.uid === move.pick && x.uid !== move.uid)) throw new RuleError("Pick a card to discard.");
    if (card.fx === "mist") {
      const r = move.target && move.target.side === side ? p.slots[move.target.slot] : null;
      if (r?.kind !== "rumor" || !cryptidOf(r.inst.card)) throw new RuleError("Pick one of your cryptid Rumors.");
      if (r.set === game.turn) throw new RuleError("A Rumor can be Confirmed from your next turn.");
    }
    return;
  }
  if (card.type === "weather") {
    if (card.sky === "rain") {
      if (move.target) enemyRumor(game, side, move.target, "weather");
    } else if (card.sky === "snow") {
      if (move.target) enemyTarget(game, side, move.target, "weather");
    } else if (card.sky === "wind") {
      if (move.target) {
        const s = enemyTarget(game, side, move.target, "weather");
        if (cryptidOf(s.inst.card)!.perk === "stubborn") throw new RuleError(`${nameOf(s.inst)} won't budge.`);
        const to = move.to;
        if (to === undefined || to < 0 || to > 2 || game.players[move.target.side].slots[to]) throw new RuleError("Pick an empty slot on their side to blow it to.");
      }
    }
  }
}

function resolvePlay(game: Sightings, side: Side, card: Exclude<Card, CryptidCard>, move: Extract<Move, { t: "play" }>) {
  const p = game.players[side];
  if (card.type === "bait") {
    // A cryptid on its trip counts as from where it's visiting too.
    const local = hasInPlay(game, side, (c) => regionsOf(c).includes(card.region) || (c.field?.kind === "trip" && fieldFits(game, c) && c.field.states.some((st) => REGIONS[card.region].states.includes(st))));
    p.lure += local ? 2 : 1;
    p.bait = (p.bait ?? 0) + 1;
    return;
  }
  if (card.type === "gear") {
    switch (card.gear) {
      case "trailcam": {
        const r = enemyRumor(game, side, move.target);
        if (cryptidOf(r.inst.card)) peekAt(game, side, move.target);
        else {
          game.players[move.target!.side].slots[move.target!.slot] = null;
          game.players[move.target!.side].discard.push(r.inst);
          forget(game, r.inst.uid);
          game.last.push({ e: "bluff", side: move.target!.side, at: move.target!.slot, card: r.inst.card });
          say(game, side, `The camera caught nothing real: ${nameOf(r.inst)} is discarded.`);
        }
        return;
      }
      case "debunk": {
        const t = move.target!;
        const r = game.players[t.side].slots[t.slot] as Rumor;
        if (!game.players[side].seen.includes(r.inst.uid)) {
          peekAt(game, side, t);
          say(game, side, "Debunk: a closer look at that Rumor first.");
          return;
        }
        game.players[t.side].slots[t.slot] = null;
        game.players[t.side].discard.push(r.inst);
        forget(game, r.inst.uid);
        game.last.push({ e: "bluff", side: t.side, at: t.slot, card: r.inst.card });
        say(game, side, `Debunked: ${nameOf(r.inst)} is discarded before it could be Confirmed.`);
        return;
      }
      case "unreliable":
        say(game, side, "Their witness changed their story: your rival loses a Witness.");
        gainProof(game, otherSide(side), -1, "witness", "their witness changed their story");
        return;
      case "skeptic":
        say(game, side, "A skeptic's report: your rival loses 1 Proof.");
        gainProof(game, otherSide(side), -1, "photo", "a skeptic's report");
        return;
      case "retraction":
        say(game, side, "Retraction: your rival's story falls apart, and they lose 2 Proof.");
        gainProof(game, otherSide(side), -2, "photo", "a Retraction");
        return;
      case "witness":
        game.players[side].witnessTurn = game.turn;
        say(game, side, `${card.name} saw it too: +1 Proof (a Witness).`);
        gainProof(game, side, 1, "witness", `${card.name} saw it too`);
        return;
      case "haunt": {
        const slot = move.target!.slot;
        const was = game.haunts[slot]!;
        game.haunts[slot] = card.becomes!;
        if (game.place?.slot === slot) delete game.place;
        say(game, side, `${card.name}: the ${HAUNTS[was]} is a ${HAUNTS[card.becomes!]} now.`);
        settle(game);
        return;
      }
      case "hoaxhunter": {
        const foe = otherSide(side);
        let found = 0;
        for (const t of lookableRumors(game, side)) {
          const r = game.players[foe].slots[t.slot] as Rumor;
          if (cardOf(r.inst.card).type === "hoax") {
            game.players[foe].slots[t.slot] = null;
            game.players[foe].discard.push(r.inst);
            forget(game, r.inst.uid);
            game.last.push({ e: "bluff", side: foe, at: t.slot, card: r.inst.card });
            found++;
          } else peekAt(game, side, t);
        }
        say(game, side, found ? `The Hoax Hunter exposed ${found === 1 ? "a Hoax" : `${found} Hoaxes`}.` : "The Hoax Hunter found no Hoax, but saw what's there.");
        return;
      }
      case "thermal": {
        const s = at(game, move.target!.side, move.target!.slot)!;
        if (cryptidOf(s.inst.card)!.ability === "bounce") {
          say(game, move.target!.side, `It bounced off ${nameOf(s.inst)}.`);
          wound(game, side, move.target!.slot, 2, true);
        } else wound(game, move.target!.side, move.target!.slot, 2, true);
        return;
      }
      case "nightvision":
        game.boosts.push([side, game.clock === "night" ? 2 : 1]);
        return;
      case "plaster": {
        const i = p.discard.findIndex((x) => x.uid === move.pick);
        p.hand.push(p.discard.splice(i, 1)[0]!);
        return;
      }
      case "binoculars":
        draw(game, side, 2);
        return;
      case "newspaper": {
        const i = p.deck.findIndex((x) => (typeof move.pick === "number" ? x.uid === move.pick : x.card === move.pick) && cardOf(x.card).rarity === "legendary" && cryptidOf(x.card));
        const fallback = i < 0 ? p.deck.findIndex((x) => cardOf(x.card).rarity === "legendary" && cryptidOf(x.card)) : i;
        if (fallback >= 0) p.hand.push(p.deck.splice(fallback, 1)[0]!);
        else say(game, side, "No Legendary in the deck.");
        shuffle(game, p.deck);
        return;
      }
      case "lantern": {
        const s = at(game, side, move.target!.slot)!;
        s.spent = false;
        return;
      }
      case "saltline":
        if (!p.wards.includes(move.target!.slot)) p.wards.push(move.target!.slot);
        return;
      case "recorder": {
        const first = p.deck[0];
        draw(game, side, 1);
        if (first && cryptidOf(first.card)) draw(game, side, 1);
        return;
      }
      case "drone":
        for (let i = 0; i < 3; i++) {
          const t = { side: otherSide(side), slot: i };
          if (game.players[t.side].slots[i]?.kind === "rumor" && !nearby(game, t.side, i, (c) => c.perk === "lookout")) peekAt(game, side, t);
        }
        return;
      case "emf": {
        const t = move.target!;
        if (game.players[t.side].slots[t.slot]?.kind === "rumor") peekAt(game, side, t);
        else wound(game, t.side, t.slot, 2, true);
        return;
      }
      case "spotlight": {
        const s = at(game, move.target!.side, move.target!.slot)!;
        game.dims = [...(game.dims ?? []), [s.inst.uid, game.clock === "night" ? 3 : 2]];
        return;
      }
      case "blind":
        at(game, side, move.target!.slot)!.blind = game.turn + 1;
        return;
      case "journal":
        draw(game, side, Math.max(1, game.players[otherSide(side)].proof - p.proof));
        return;
      case "feeder":
        p.discount = Math.max(p.discount, 1);
        p.feeder = true;
        return;
    }
  }
  if (card.type === "weather" && card.fx) {
    game.sky = card.sky;
    switch (card.fx) {
      case "hail":
        for (const s of [0, 1] as Side[]) for (let i = 0; i < 3; i++) if (at(game, s, i) && cryptidOf(at(game, s, i)!.inst.card)!.body === "winged") wound(game, s, i, 1, true);
        return;
      case "blizzard":
        for (const s of [0, 1] as Side[])
          for (let i = 0; i < 3; i++) {
            const c = at(game, s, i);
            if (c && (game.haunts[i] === "high" || game.haunts[i] === "woods")) c.stuck = true;
          }
        return;
      case "dust": {
        const from = move.target!.slot;
        const to = move.to!;
        const there = p.slots[to];
        p.slots[to] = p.slots[from]!;
        p.slots[from] = there;
        return;
      }
      case "drizzle": {
        const i = p.hand.findIndex((x) => x.uid === move.pick);
        p.discard.push(p.hand.splice(i, 1)[0]!);
        draw(game, side, 2);
        return;
      }
      case "harvest":
        game.boosts.push([side, 1, "hound"]);
        return;
      case "bluebird":
        for (let i = 0; i < 3; i++) {
          const c = at(game, side, i);
          if (c && c.wounds > 0) c.wounds -= 1;
        }
        return;
      case "mist": {
        const slot = move.target!.slot;
        const r = p.slots[slot] as Rumor;
        p.slots[slot] = { kind: "cryptid", inst: r.inst, wounds: 0, fresh: true, spent: false, stuck: false };
        forget(game, r.inst.uid);
        game.last.push({ e: "confirm", side, slot, card: r.inst.card });
        say(game, side, `Confirmed ${nameOf(r.inst)} in the mist.`);
        arrive(game, side, slot, undefined);
        return;
      }
    }
  }
  if (card.type === "weather") {
    game.sky = card.sky;
    switch (card.sky) {
      case "clear":
        draw(game, side, 1);
        return;
      case "fog":
        p.rumors += 1;
        return;
      case "rain":
        peekAt(game, side, move.target);
        return;
      case "storm":
        for (const s of [0, 1] as Side[]) for (let i = 0; i < 3; i++) wound(game, s, i, 1, true);
        return;
      case "snow":
        if (move.target) {
          at(game, move.target.side, move.target.slot)!.stuck = true;
        }
        return;
      case "wind":
        if (move.target && move.to !== undefined) {
          const them = game.players[move.target.side];
          them.slots[move.to] = them.slots[move.target.slot]!;
          them.slots[move.target.slot] = null;
        }
        return;
      case "moon":
        p.discount = 1;
        return;
    }
  }
}

/** A cryptid Prowls from `slot` into the enemy slot at `to`. */
function prowl(game: Sightings, side: Side, slot: number, to: number, slip: boolean) {
  const foe = otherSide(side);
  // The Footbridge's toll: 1 Wound to cross into it.
  if (!game.basic && game.haunts[to] === "bridge") {
    const t = at(game, side, slot)!;
    t.wounds += 1;
    say(game, side, `${nameOf(t.inst)} pays the Footbridge's toll: 1 Wound.`);
    settle(game);
    if (over(game) || !at(game, side, slot)) return;
  }
  const me = at(game, side, slot)!;
  const card = cryptidOf(me.inst.card)!;
  const them = game.players[foe];
  const there = them.slots[to];
  if (!there) {
    sighting(game, side, slot, to);
    return;
  }
  if (there.kind === "rumor" && card.ability === "moundKeeper") {
    them.slots[to] = null;
    forget(game, there.inst.uid);
    game.players[side].hand.push(there.inst);
    say(game, side, "The Rumor is kept: it goes into their hand.");
    sighting(game, side, slot, to);
    return;
  }
  if (there.kind === "rumor") {
    const hidden = cardOf(there.inst.card);
    forget(game, there.inst.uid);
    if (hidden.type === "cryptid") {
      const tip = hidden.ability === "tipCanoe" && card.perk !== "stubborn";
      const dealt = tip || card.perk === "lightSleeper" ? 0 : hidden.power;
      them.slots[to] = hidden.body === "serpent" ? { kind: "cryptid", inst: there.inst, wounds: 0, fresh: true, spent: false, stuck: false } : null;
      if (hidden.body !== "serpent") them.discard.push(there.inst);
      game.last.push({ e: "ambush", side, slot, at: to, card: hidden.id, dealt });
      say(game, foe, `It was ${hidden.name}! An Ambush.`);
      if (tip) {
        game.players[side].slots[slot] = null;
        game.players[side].hand.push(me.inst);
        say(game, foe, `${hidden.name} tipped the canoe: ${card.name} is back in their hand.`);
        return;
      }
      wound(game, side, slot, dealt, false);
      if (hidden.ability === "fromDeep") me.wounds = Math.max(me.wounds, gritOf(game, me));
      if (hidden.ability === "undertow") me.stuck = true;
      settle(game);
      return;
    }
    if (hidden.type === "hoax") {
      them.slots[to] = null;
      them.discard.push(there.inst);
      game.last.push({ e: "hoax", side, at: to, card: hidden.id });
      say(game, foe, `A Hoax: ${hidden.name}.`);
      switch (hidden.hoax) {
        case "suit":
          wound(game, side, slot, 3, false);
          settle(game);
          break;
        case "footprints":
          me.stuck = true;
          break;
        case "photo":
          if (game.players[side].proof > 0) gainProof(game, side, -1, "photo", "prowled into a Doctored Photo");
          break;
        case "decoy":
          if (card.perk === "stubborn") break;
          game.players[side].slots[slot] = null;
          game.players[side].hand.push(me.inst);
          break;
        case "balloon":
          draw(game, foe, 2);
          break;
        case "viral":
          if (game.players[side].proof > 0) gainProof(game, side, -1, "photo", "prowled into a Viral Video");
          if (!over(game)) draw(game, foe, 1);
          break;
        case "contest":
          for (let i = 0; i < 3; i++) if (at(game, side, i)) wound(game, side, i, 1, false);
          settle(game);
          break;
        case "mask":
          // Back to its owner's hand, not the discard pile.
          them.discard.pop();
          them.hand.push(there.inst);
          wound(game, side, slot, 2, false);
          settle(game);
          break;
        case "puppet": {
          me.stuck = true;
          const hand = game.players[side].hand;
          if (hand.length) game.players[side].discard.push(hand.splice(Math.floor(next(game) * hand.length), 1)[0]!);
          break;
        }
        case "blurry":
          game.players[side].quiet = true;
          break;
        case "hair": {
          const hand = game.players[side].hand;
          const gear = hand.map((x, i) => [x, i] as const).filter(([x]) => cardOf(x.card).type === "gear");
          if (gear.length) {
            const [, i] = gear[Math.floor(next(game) * gear.length)]!;
            game.players[side].discard.push(hand.splice(i, 1)[0]!);
          }
          break;
        }
        case "tale":
          them.tale = (them.tale ?? 0) + 2;
          break;
      }
      return;
    }
    // A bluff: nothing there after all.
    them.slots[to] = null;
    them.discard.push(there.inst);
    game.last.push({ e: "bluff", side: foe, at: to, card: hidden.id });
    say(game, foe, `The Rumor was only ${hidden.name}.`);
    sighting(game, side, slot, to);
    return;
  }
  // The Associate is already in the next aisle.
  const dodge = [0, 1, 2].find((i) => !them.slots[i]);
  if (cryptidOf(there.inst.card)!.ability === "nextAisle" && there.dodged !== game.turn && dodge !== undefined) {
    there.dodged = game.turn;
    them.slots[dodge] = there;
    them.slots[to] = null;
    say(game, foe, `${nameOf(there.inst)} is already in the next aisle.`);
    return;
  }
  // A Clash.
  const vs: Target = { side: foe, slot: to };
  const mine: Target = { side, slot };
  const pa = powerOf(game, side, slot, { prowling: true, clash: vs });
  if (card.body === "small" && slip) {
    if (powerOf(game, foe, to, { clash: mine }) < 4) throw new RuleError("It can only slip past a cryptid with 4 or more Power.");
    sighting(game, side, slot, to);
    return;
  }
  const pd = powerOf(game, foe, to, { clash: mine });
  const theirCard = cryptidOf(there.inst.card)!;
  const sturdy = (c: CryptidCard) => (c.body === "biped" ? 1 : 0);
  let dealt = Math.max(0, pa - sturdy(theirCard));
  let took = Math.max(0, pd - sturdy(card));
  // The giant of the forest takes nothing from a weaker cryptid.
  if (card.ability === "giant" && pd < pa) took = 0;
  if (theirCard.ability === "giant" && pa < pd) dealt = 0;
  // Spikes: taking Wounds in a Clash hurts the other one back.
  if (card.ability === "spikes" && took > 0) dealt += 1;
  if (theirCard.ability === "spikes" && dealt > 0) took += 1;
  // Dive bomb: striking first, a Scared Off cryptid hits back with nothing (spikes included).
  if (card.ability === "firstStrike" && there.wounds + dealt >= gritOf(game, there)) took = 0;
  game.last.push({ e: "clash", side, slot, at: to, dealt, took });
  say(game, side, `${card.name} clashed with ${theirCard.name}.`);
  wound(game, foe, to, dealt, false);
  wound(game, side, slot, took, false);
  const myInst = me.inst.uid;
  const theirInst = there.inst.uid;
  const myDown = me.wounds >= gritOf(game, me);
  const theirDown = there.wounds >= gritOf(game, there);
  // The Devil's Washbowl: a cryptid that Clashes with the Pigman and stands is Stuck.
  if (!myDown && theirCard.ability === "washbowl") me.stuck = true;
  if (!theirDown && card.ability === "washbowl") there.stuck = true;
  // Chupacabra's drain: it scared the other off and is still standing.
  if (theirDown && !myDown && card.ability === "drain") me.wounds = 0;
  if (myDown && !theirDown && theirCard.ability === "drain") there.wounds = 0;
  const killers = new Map<number, Target>();
  if (theirDown) killers.set(theirInst, mine);
  if (myDown) killers.set(myInst, vs);
  settle(game, killers);
  // Stampede: it scared the other off and still stands, so it can go again (once a turn).
  if (theirDown && !myDown && card.ability === "stampede" && me.again !== game.turn && at(game, side, slot) === me) {
    me.again = game.turn;
    me.spent = false;
  }
}

function sighting(game: Sightings, side: Side, slot: number, to: number) {
  const me = at(game, side, slot);
  game.last.push({ e: "sighting", side, slot, at: to });
  say(game, side, `A Sighting${me ? ` of ${nameOf(me.inst)}` : ""}: +1 Proof.`);
  game.players[side].turnPhotos = (game.players[side].turnPhotos ?? 0) + 1;
  gainProof(game, side, 1, "photo", "sighting");
  if (over(game) || !me) return;
  const ability = cryptidOf(me.inst.card)!.ability;
  if (ability === "mimic" || ability === "sightingDraw") draw(game, side, 1);
  if (ability === "coast") game.players[side].lure += 1;
}

// ---------------------------------------------------------------- what each player sees

export type HiddenInst = { uid: number; card: string | null };
export type PlayerView = Omit<Player, "deck" | "hand" | "slots" | "seen"> & {
  deck: number;
  /** Your own deck's cards (in no order): for Old Newspaper. Empty for your rival. */
  deckCards: string[];
  hand: HiddenInst[];
  slots: ({ kind: "rumor"; inst: HiddenInst; set: number } | InPlay | null)[];
  seen: number[];
};
export type SightingsView = Omit<Sightings, "players" | "rng"> & { players: [PlayerView, PlayerView]; me: Side | null };

export function sideOf(game: Sightings, id: string): Side | null {
  return game.players[0].id === id ? 0 : game.players[1].id === id ? 1 : null;
}

export function viewSightings(game: Sightings, viewer: string): SightingsView {
  const me = sideOf(game, viewer);
  const done = game.phase === "over";
  const players = game.players.map((p, side) => {
    const mine = side === me;
    const seenByMe = me === null ? [] : game.players[me].seen;
    return {
      ...p,
      deck: p.deck.length,
      deckCards: mine ? p.deck.map((x) => x.card).sort() : [],
      hand: p.hand.map((x) => ({ uid: x.uid, card: mine ? x.card : null })),
      slots: p.slots.map((s) => (s?.kind === "rumor" ? { kind: "rumor" as const, set: s.set, inst: { uid: s.inst.uid, card: mine || done || seenByMe.includes(s.inst.uid) ? s.inst.card : null } } : s)),
      seen: mine ? p.seen : [],
    };
  }) as [PlayerView, PlayerView];
  // The log never names a hidden card; `last` may (an Ambush, a Hoax): those are public by then.
  // The tape shows everything (both hands, the deck order), so only once the game's over.
  const { rng: _rng, players: _p, tape, ...rest } = game;
  return { ...rest, ...(done && tape ? { tape } : {}), players, me };
}

// ---------------------------------------------------------------- every move there is (bots, hints, tests)

export function legalMoves(game: Sightings, side: Side): Move[] {
  if (game.phase === "over") return [];
  if (game.phase === "opening") return game.players[side].ready ? [] : [{ t: "keep" }, { t: "redraw" }];
  if (game.active !== side) return [];
  const out: Move[] = [];
  const p = game.players[side];
  const foe = otherSide(side);
  const empties = [0, 1, 2].filter((i) => !p.slots[i]);
  const enemyCryptids: Target[] = [0, 1, 2].filter((i) => at(game, foe, i)).map((slot) => ({ side: foe, slot }));
  const enemyRumors: Target[] = [0, 1, 2].filter((i) => game.players[foe].slots[i]?.kind === "rumor").map((slot) => ({ side: foe, slot }));
  const targetsFor = (card: CryptidCard): (Target | undefined)[] => {
    if (card.ability === "hellfire" || card.ability === "wand") {
      const ok = enemyCryptids.filter((t) => pickable(game, t));
      return ok.length ? ok : [undefined];
    }
    if (card.ability === "talons") {
      const ok = enemyCryptids.filter((t) => pickable(game, t) && gritOf(game, at(game, t.side, t.slot)!) - at(game, t.side, t.slot)!.wounds <= 2);
      return ok.length ? ok : [undefined];
    }
    if (card.body === "glow" || card.ability === "peek") return enemyRumors.length ? enemyRumors : [undefined];
    return [undefined];
  };
  const seenHand = new Set<string>();
  for (const inst of p.hand) {
    const card = cardOf(inst.card);
    const dup = seenHand.has(inst.card);
    seenHand.add(inst.card);
    if (p.rumors > 0) for (const slot of empties) out.push({ t: "rumor", uid: inst.uid, slot });
    if (dup) continue;
    if (card.type === "cryptid") {
      for (const slot of empties) if (lureCost(game, side, card, slot) <= p.lure) for (const target of targetsFor(card)) out.push({ t: "lure", uid: inst.uid, slot, ...(target ? { target } : {}) });
      continue;
    }
    if (card.type === "hoax" || playCost(game, side, card) > p.lure) continue;
    const tries: Extract<Move, { t: "play" }>[] = [];
    if (card.type === "gear") {
      if (card.gear === "trailcam" || card.gear === "debunk") {
        for (const target of enemyRumors) tries.push({ t: "play", uid: inst.uid, target });
      } else if (card.gear === "thermal") {
        for (const target of enemyCryptids) tries.push({ t: "play", uid: inst.uid, target });
      } else if (card.gear === "plaster") {
        for (const x of p.discard) if (cryptidOf(x.card)) tries.push({ t: "play", uid: inst.uid, pick: x.uid });
      } else if (card.gear === "lantern" || card.gear === "saltline" || card.gear === "blind") {
        for (let i = 0; i < 3; i++) tries.push({ t: "play", uid: inst.uid, target: { side, slot: i } });
      } else if (card.gear === "emf") {
        for (const target of [...enemyCryptids, ...enemyRumors]) tries.push({ t: "play", uid: inst.uid, target });
      } else if (card.gear === "spotlight") {
        for (const target of enemyCryptids) tries.push({ t: "play", uid: inst.uid, target });
      } else if (card.gear === "haunt") {
        for (let i = 0; i < 3; i++) tries.push({ t: "play", uid: inst.uid, target: { side, slot: i } });
      } else tries.push({ t: "play", uid: inst.uid });
    } else if (card.type === "weather" && card.fx === "dust") {
      for (let a = 0; a < 3; a++) for (let b = 0; b < 3; b++) if (a !== b) tries.push({ t: "play", uid: inst.uid, target: { side, slot: a }, to: b });
    } else if (card.type === "weather" && card.fx === "drizzle") {
      for (const x of p.hand) if (x.uid !== inst.uid) tries.push({ t: "play", uid: inst.uid, pick: x.uid });
    } else if (card.type === "weather" && card.fx === "mist") {
      for (let i = 0; i < 3; i++) tries.push({ t: "play", uid: inst.uid, target: { side, slot: i } });
    } else if (card.type === "weather" && card.fx) {
      tries.push({ t: "play", uid: inst.uid });
    } else if (card.type === "weather" && card.sky === "rain") {
      for (const target of enemyRumors) tries.push({ t: "play", uid: inst.uid, target });
      tries.push({ t: "play", uid: inst.uid });
    } else if (card.type === "weather" && card.sky === "snow") {
      for (const target of enemyCryptids) tries.push({ t: "play", uid: inst.uid, target });
      tries.push({ t: "play", uid: inst.uid });
    } else if (card.type === "weather" && card.sky === "wind") {
      for (const target of enemyCryptids) for (let to = 0; to < 3; to++) if (!game.players[foe].slots[to]) tries.push({ t: "play", uid: inst.uid, target, to });
      tries.push({ t: "play", uid: inst.uid });
    } else tries.push({ t: "play", uid: inst.uid });
    for (const m of tries) if (allowed(game, side, m)) out.push(m);
  }
  for (let slot = 0; slot < 3; slot++) {
    const s = p.slots[slot];
    if (s?.kind === "rumor") {
      out.push({ t: "scrap", slot });
      const card = cryptidOf(s.inst.card);
      if (card && s.set !== game.turn && Math.max(1, card.cost - 1) <= p.lure) for (const target of targetsFor(card)) out.push({ t: "confirm", slot, ...(target ? { target } : {}) });
      continue;
    }
    if (s?.kind !== "cryptid") continue;
    const card = cryptidOf(s.inst.card)!;
    if (s.spent || (s.fresh && !quick(game, card, slot))) continue;
    for (const to of reachOf(card, slot)) {
      if (blocked(game, side, to)) continue;
      out.push({ t: "prowl", slot, ...(to !== slot ? { at: to } : {}) });
      if (card.body === "small" && at(game, foe, to) && powerOf(game, foe, to, { clash: { side, slot } }) >= 4) out.push({ t: "prowl", slot, ...(to !== slot ? { at: to } : {}), slip: true });
    }
    for (const to of empties) out.push({ t: "roam", slot, to });
    if (card.body === "serpent") out.push({ t: "dive", slot });
  }
  out.push(p.hand.length > HAND_LIMIT ? { t: "end", discard: p.hand.slice(0, p.hand.length - HAND_LIMIT).map((x) => x.uid) } : { t: "end" });
  return out;
}

function allowed(game: Sightings, side: Side, move: Move) {
  try {
    applySightings(game, side, move);
    return true;
  } catch (err) {
    if (err instanceof RuleError) return false;
    throw err;
  }
}

/** All the card ids (for tests and the collection). */
export const ALL_CARD_IDS = CARDS.map((card) => card.id);
