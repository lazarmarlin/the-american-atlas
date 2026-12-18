/**
 * SIGHTINGS: Your first game. A real game under the real rules, with both decks stacked and the
 * computer's turns scripted, so it always goes the same way and the new player always wins. Each of
 * your moves is asked for one at a time (the table refuses anything else); between them the coach
 * explains what just happened.
 *
 * tests/sightings-tutorial.mts plays the whole script through rules.ts, checking the score after every
 * step and that you win at the end, so a rules change that breaks it is caught.
 */
import type { HuntKind } from "@/lib/cryptids";
import { cardOf } from "@/lib/sightings/cards";
import { applySightings, newSightings, type Move, type Side, type Sightings } from "@/lib/sightings/rules";

export const TUTORIAL_YOU = "you";
export const TUTORIAL_RIVAL = "ranger-moss";
export const TUTORIAL_RIVAL_NAME = "Ranger Moss";
const HAUNTS: [HuntKind, HuntKind, HuntKind] = ["graves", "park", "woods"];

/** Your deck in the order you'll see it: the opening hand, then one card a turn. */
const YOUR_CARDS = ["grave-hound", "cheese-curds", "guy-in-a-suit", "hay-bale-hopper", "trail-camera", "tent-flap-peeker", "alien-big-cat", "thermal-camera", "night-vision", "black-dog", "hook-man", "dogman"];
const THEIR_CARDS = ["will-o-the-wisp", "fake-footprints", "cassie", "lady-in-white", "pier-lurker", "jackalope", "covered-bridge-troll", "bessie", "cadborosaurus", "fog-bank-figure", "honey-island", "skunk-ape"];

/** A move described by card and slot (uids are only known once the game exists). */
export type Plan =
  | { t: "keep" }
  | { t: "end" }
  | { t: "lure"; card: string; slot: number }
  | { t: "rumor"; card: string; slot: number }
  | { t: "confirm"; slot: number }
  | { t: "play"; card: string; target?: { mine: boolean; slot: number } }
  | { t: "prowl"; slot: number };

/** What to light up for the step. */
export type Glow = { hand?: string; mine?: number; theirs?: number; end?: boolean; keep?: boolean };

export type Step =
  /** The coach talks; you tap Continue. */
  | { kind: "say"; text: string; title?: string }
  /** You make this move (nothing else is allowed). */
  | { kind: "do"; text: string; plan: Plan; glow?: Glow; proof?: [number, number] }
  /** Ranger Moss's turn, played out move by move. */
  | { kind: "rival"; plans: Plan[]; proof?: [number, number] };

export const STEPS: Step[] = [
  {
    kind: "say",
    title: "Your first game",
    text: "You're out hunting against Ranger Moss. Send your cryptids across the table to be seen: each Sighting is a Proof, and the first to 5 Proof wins. I'll walk you through it.",
  },
  { kind: "do", text: "These five cards are your opening hand. It has cheap cryptids you can play early, so it's a good one. Tap Keep.", plan: { t: "keep" }, glow: { keep: true } },
  {
    kind: "say",
    text: "Your turn. The three cards in the middle are Haunts: Cemetery, Park and Trailhead. You have a slot at each, and so does your rival. It's Day, and you have 1 Lure to spend (bottom left, in gold).",
  },
  { kind: "do", text: "Bait gives you extra Lure. Tap Cheese Curds, then Set out the bait.", plan: { t: "play", card: "cheese-curds" }, glow: { hand: "cheese-curds" } },
  { kind: "do", text: "Now you have 2 Lure. Tap Grave Hound, then Lure it, and put it in the Cemetery. Cemeteries are its home, so it gets +1 Power there.", plan: { t: "lure", card: "grave-hound", slot: 0 }, glow: { hand: "grave-hound", mine: 0 } },
  {
    kind: "do",
    text: "Once a turn, for free, any card can go face-down as a Rumor. Your rival can't see what it is. Tap Guy in a Suit, then Spread as a Rumor, at the Trailhead. It's a Hoax: a trap for anything that walks into it.",
    plan: { t: "rumor", card: "guy-in-a-suit", slot: 2 },
    glow: { hand: "guy-in-a-suit", mine: 2 },
  },
  { kind: "do", text: "That's all your Lure. Tap End turn.", plan: { t: "end" }, glow: { end: true } },
  {
    kind: "rival",
    plans: [
      { t: "lure", card: "will-o-the-wisp", slot: 2 },
      { t: "rumor", card: "fake-footprints", slot: 0 },
      { t: "end" },
    ],
    proof: [0, 0],
  },
  {
    kind: "say",
    text: "Ranger Moss Lured a Will-o'-the-Wisp across from your trap, and Spread a Rumor right across from your Grave Hound. Now it's Night, you drew a card, and your Camp grew: 2 Lure this turn.",
  },
  {
    kind: "do",
    text: "Prowling into a Rumor is risky: it could be a cryptid lying in wait. Look first. Tap Trail Camera, Play it, and point it at their Cemetery Rumor.",
    plan: { t: "play", card: "trail-camera", target: { mine: false, slot: 0 } },
    glow: { hand: "trail-camera", theirs: 0 },
  },
  {
    kind: "do",
    text: "It was Fake Footprints, a Hoax, and the camera threw it away. Their Cemetery slot is empty now. Tap your Grave Hound and Prowl: a cryptid that Prowls into an empty slot makes a Sighting, +1 Proof.",
    plan: { t: "prowl", slot: 0 },
    glow: { mine: 0 },
    proof: [1, 0],
  },
  {
    kind: "do",
    text: "A cryptid can't act the turn it arrives, except a hopper, which is Swift. Tap Hay-Bale Hopper and Lure it into the Park.",
    plan: { t: "lure", card: "hay-bale-hopper", slot: 1 },
    glow: { hand: "hay-bale-hopper", mine: 1 },
  },
  { kind: "do", text: "Their Park slot is empty too. Tap your Hopper and Prowl.", plan: { t: "prowl", slot: 1 }, glow: { mine: 1 }, proof: [2, 0] },
  { kind: "do", text: "2 Proof already. End your turn.", plan: { t: "end" }, glow: { end: true } },
  {
    kind: "rival",
    plans: [
      { t: "prowl", slot: 2 },
      { t: "lure", card: "cassie", slot: 0 },
      { t: "end" },
    ],
    proof: [2, 0],
  },
  {
    kind: "say",
    text: "Their Will-o'-the-Wisp Prowled into your Rumor. It was Guy in a Suit: 3 Wounds, more than its Grit, so it was Scared Off. That's what Hoaxes are for. Then they Lured Cassie into the Cemetery.",
  },
  { kind: "do", text: "It's Dusk, and their Park slot is still empty. Prowl with your Hopper again.", plan: { t: "prowl", slot: 1 }, glow: { mine: 1 }, proof: [3, 0] },
  {
    kind: "do",
    text: "You drew Alien Big Cat. Lure it into the Trailhead: it lives in the woods (+1), and Dusk is its hour (+1).",
    plan: { t: "lure", card: "alien-big-cat", slot: 2 },
    glow: { hand: "alien-big-cat", mine: 2 },
  },
  {
    kind: "do",
    text: "Now a Clash. Both cryptids hit at once, each for its Power. Grave Hound has 5: Dusk is its hour, the Cemetery is its home, and with another hound out it gets +1 for the Pack. Cassie has 2 Power and only 3 Grit. Prowl with Grave Hound.",
    plan: { t: "prowl", slot: 0 },
    glow: { mine: 0, theirs: 0 },
    proof: [3, 0],
  },
  { kind: "do", text: "Cassie was Scared Off. Grave Hound took 2 Wounds and keeps them: Wounds don't heal. End your turn.", plan: { t: "end" }, glow: { end: true } },
  {
    kind: "rival",
    plans: [
      { t: "lure", card: "lady-in-white", slot: 1 },
      { t: "rumor", card: "pier-lurker", slot: 0 },
      { t: "end" },
    ],
    proof: [3, 0],
  },
  { kind: "say", text: "They Lured the Lady in White across from your Hopper, and put a new Rumor in the Cemetery." },
  { kind: "do", text: "Their Trailhead is empty. Prowl with Alien Big Cat.", plan: { t: "prowl", slot: 2 }, glow: { mine: 2 }, proof: [4, 0] },
  {
    kind: "do",
    text: "One Proof to go. You drew Thermal Camera: it deals 2 Wounds to an enemy cryptid. Use it on the Lady in White.",
    plan: { t: "play", card: "thermal-camera", target: { mine: false, slot: 1 } },
    glow: { hand: "thermal-camera", theirs: 1 },
  },
  {
    kind: "do",
    text: "Don't send Grave Hound into that new Rumor: it has 1 Grit left, and a cryptid hiding there would Scare it Off. End your turn.",
    plan: { t: "end" },
    glow: { end: true },
  },
  {
    kind: "rival",
    plans: [
      { t: "prowl", slot: 1 },
      { t: "lure", card: "jackalope", slot: 2 },
      { t: "end" },
    ],
    proof: [4, 0],
  },
  {
    kind: "say",
    text: "The Lady in White and your Hopper Scared each other Off: she already had 2 Wounds from the camera. Then Ranger Moss Lured the Jackalope, a Legendary, to block your Alien Big Cat. Scare Off a Legendary and you gain 1 Proof.",
  },
  {
    kind: "do",
    text: "Alien Big Cat has 6 Power: the Trailhead is its home (+1) and Grave Hound makes a Pack (+1). The Jackalope has 3 Grit. It will hit back just as hard, but Scaring Off a Legendary is worth 1 Proof, and that's your fifth. Prowl!",
    plan: { t: "prowl", slot: 2 },
    glow: { mine: 2, theirs: 2 },
    proof: [5, 0],
  },
];

export const TUTORIAL_DONE_TEXT = "You won your first game. You know enough now to play anyone: try the computer, or send a game to a friend.";

/** The game, set up: stacked decks, these Haunts, you go first. */
export function tutorialGame(): Sightings {
  const g = newSightings([TUTORIAL_YOU, TUTORIAL_RIVAL], [YOUR_CARDS, THEIR_CARDS], 1);
  g.basic = true;
  g.haunts = [...HAUNTS];
  g.active = 0;
  for (const [side, order] of [
    [0, YOUR_CARDS],
    [1, THEIR_CARDS],
  ] as const) {
    const p = g.players[side];
    const all = [...p.hand, ...p.deck];
    const sorted = order.map((id) => {
      const i = all.findIndex((x) => x.card === id);
      return all.splice(i, 1)[0]!;
    });
    p.hand = sorted.slice(0, 5);
    p.deck = sorted.slice(5);
  }
  return g;
}

/** A plan as a real move in this game (by the side that makes it). */
export function moveOf(g: Sightings, side: Side, plan: Plan): Move {
  const foe: Side = side === 0 ? 1 : 0;
  const uid = (card: string) => {
    const inst = g.players[side].hand.find((x) => x.card === card);
    if (!inst) throw new Error(`${cardOf(card).name} isn't in the hand`);
    return inst.uid;
  };
  switch (plan.t) {
    case "keep":
    case "end":
      return { t: plan.t };
    case "lure":
      return { t: "lure", uid: uid(plan.card), slot: plan.slot };
    case "rumor":
      return { t: "rumor", uid: uid(plan.card), slot: plan.slot };
    case "confirm":
      return { t: "confirm", slot: plan.slot };
    case "prowl":
      return { t: "prowl", slot: plan.slot };
    case "play":
      return { t: "play", uid: uid(plan.card), ...(plan.target ? { target: { side: plan.target.mine ? side : foe, slot: plan.target.slot } } : {}) };
  }
}

/** Whether the move the player made is the one this step asks for. */
export function matches(g: Sightings, side: Side, move: Move, plan: Plan): boolean {
  const want = moveOf(g, side, plan);
  if (want.t !== move.t) return false;
  switch (want.t) {
    case "lure":
    case "rumor": {
      const m = move as typeof want;
      const card = (uid: number) => g.players[side].hand.find((x) => x.uid === uid)?.card;
      return card(m.uid) === card(want.uid) && m.slot === want.slot;
    }
    case "play": {
      const m = move as typeof want;
      const card = (uid: number) => g.players[side].hand.find((x) => x.uid === uid)?.card;
      return card(m.uid) === card(want.uid) && (!want.target || (m.target?.side === want.target.side && m.target.slot === want.target.slot));
    }
    case "prowl": {
      const m = move as typeof want;
      return m.slot === want.slot && (m.at ?? m.slot) === want.slot;
    }
    case "confirm":
      return (move as typeof want).slot === want.slot;
    default:
      return true;
  }
}

/** Plays the opening for the rival (they always keep). */
export function rivalKeeps(g: Sightings): Sightings {
  return g.players[1].ready ? g : applySightings(g, 1, { t: "keep" });
}
