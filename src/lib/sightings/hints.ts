/**
 * SIGHTINGS: hints for beginners, at the table. One at a time, the most useful first, worked out from
 * what this player can see (their own view), so a hint never gives away a hidden card. They're on to
 * start with and can be turned off (and on again) on this device.
 */
import { useSyncExternalStore } from "react";
import { HAUNTS, cardOf, isLegend, type CryptidCard } from "@/lib/sightings/cards";
import { HAND_LIMIT, PROOF_TO_WIN, nearCase, playCost, powerOf, type Side, type Sightings, type SightingsView } from "@/lib/sightings/rules";

export type Hint = { key: string; text: string };

// ---------------------------------------------------------------- the setting

const KEY = "sightings-hints";
const listeners = new Set<() => void>();
function read(): boolean {
  try {
    return localStorage.getItem(KEY) !== "off";
  } catch {
    return true;
  }
}
export function setHintsOn(on: boolean) {
  try {
    localStorage.setItem(KEY, on ? "on" : "off");
  } catch {
    /* fine */
  }
  for (const l of listeners) l();
}
export function useHintsOn(): boolean {
  return useSyncExternalStore(
    (cb) => {
      listeners.add(cb);
      return () => listeners.delete(cb);
    },
    read,
    () => true,
  );
}

// ---------------------------------------------------------------- working one out

const other = (s: Side): Side => (s === 0 ? 1 : 0);
const NEXT_HOUR = { day: "dusk", dusk: "night", night: "day" } as const;

export function hintFor(view: SightingsView): Hint | null {
  if (view.me === null || view.phase === "over") return null;
  const me = view.me;
  const foe = other(me);
  const mine = view.players[me];
  const theirs = view.players[foe];
  const game = view as unknown as Sightings;
  const haunt = (slot: number) => HAUNTS[view.haunts[slot]!];

  if (view.phase === "opening") {
    if (mine.ready) return null;
    const cheap = mine.hand.filter((x) => {
      const c = x.card ? cardOf(x.card) : null;
      return c?.type === "cryptid" && c.cost <= 3;
    }).length;
    return cheap >= 2
      ? { key: "open-keep", text: `This hand has ${cheap} cryptids costing 3 or less, so you can play from your first turns. Keep it.` }
      : { key: "open-redraw", text: `Only ${cheap === 0 ? "no" : "one"} cheap cryptid here, and you start with 1 Lure. A Redraw is worth it.` };
  }
  if (view.active !== me) return { key: `wait-${view.turn}`, text: "Your rival's turn. Watch what they do: anything that lands in a slot across from yours can Prowl at you next turn." };

  const cryptidAt = (side: Side, slot: number) => {
    const s = view.players[side].slots[slot];
    return s?.kind === "cryptid" ? s : null;
  };
  const ready = [0, 1, 2].filter((i) => {
    const s = cryptidAt(me, i);
    if (!s || s.spent) return false;
    return !s.fresh || (cardOf(s.inst.card) as CryptidCard).body === "hopper";
  });
  const reach = (slot: number) => ((cardOf(cryptidAt(me, slot)!.inst.card) as CryptidCard).body === "winged" ? [0, 1, 2] : [slot]);
  const handCards = mine.hand.flatMap((x) => (x.card ? [{ uid: x.uid, card: cardOf(x.card) }] : []));
  const empties = [0, 1, 2].filter((i) => !mine.slots[i]);

  // 0. Your rival is about to make their case: a Retraction, a Skeptic's Report, or a Debunk.
  if (!view.basic && nearCase(theirs as never)) {
    const answer = handCards.find((h) => h.card.type === "gear" && (h.card.gear === "retraction" || h.card.gear === "skeptic") && playCost(game, me, h.card) <= mine.lure);
    if (answer) return { key: `hail-${view.turn}`, text: `Your rival is 1 Proof from making their case. ${answer.card.name} takes ${answer.card.type === "gear" && answer.card.gear === "retraction" ? "2 Proof" : "1 Proof"} away from them. Play it now.` };
  }
  {
    const debunk = handCards.find((h) => h.card.type === "gear" && h.card.gear === "debunk" && playCost(game, me, h.card) <= mine.lure);
    const known = [0, 1, 2].find((i) => {
      const s = theirs.slots[i];
      return s?.kind === "rumor" && s.inst.card && cardOf(s.inst.card).type === "cryptid";
    });
    if (debunk && known !== undefined) return { key: `debunk-${known}-${view.turn}`, text: `You know their ${haunt(known)} Rumor is a real cryptid. Debunk it before they can Confirm it.` };
  }

  // 1. A free Proof: a ready cryptid facing an empty enemy slot.
  for (const slot of ready) {
    for (const to of reach(slot)) {
      if (!theirs.slots[to] && !theirs.wards.includes(to)) {
        const name = cardOf(cryptidAt(me, slot)!.inst.card).name;
        const win = mine.proof === PROOF_TO_WIN - 1 ? " That's the win." : "";
        return { key: `sight-${slot}-${to}`, text: `Their ${haunt(to)} slot is empty. Tap ${name} and Prowl: a Sighting, +1 Proof.${win}` };
      }
    }
  }

  // 2. A Clash it wins without being Scared Off.
  for (const slot of ready) {
    for (const to of reach(slot)) {
      const them = cryptidAt(foe, to);
      if (!them) continue;
      const meNow = cryptidAt(me, slot)!;
      const card = cardOf(meNow.inst.card) as CryptidCard;
      const theirCard = cardOf(them.inst.card) as CryptidCard;
      const dealt = Math.max(0, powerOf(game, me, slot, { prowling: true, clash: { side: foe, slot: to } }) - (theirCard.body === "biped" ? 1 : 0));
      const took = Math.max(0, powerOf(game, foe, to, { clash: { side: me, slot } }) - (card.body === "biped" ? 1 : 0));
      const theyGo = them.wounds + dealt >= theirCard.grit;
      const iStay = meNow.wounds + took < card.grit;
      if (theyGo && iStay) {
        const legend = isLegend(theirCard) ? " It's a Legendary, so that's +1 Proof too." : "";
        return { key: `clash-${slot}-${to}`, text: `${card.name} would win a Clash with ${theirCard.name}: it deals ${dealt}, enough to Scare it Off, and survives what comes back.${legend}` };
      }
    }
  }

  // 3. Rival one Proof from winning: close every gap.
  if (theirs.proof === PROOF_TO_WIN - 1 && empties.length && mine.rumors > 0 && handCards.length) {
    return { key: `danger-${view.turn}`, text: `Your rival needs one more Sighting. Fill your empty ${empties.map(haunt).join(" and ")} slot${empties.length > 1 ? "s" : ""}, even with a face-down bluff.` };
  }

  // 4. Bait before Luring.
  const bait = handCards.find((h) => h.card.type === "bait");
  const wantsMore = handCards.some((h) => h.card.type === "cryptid" && h.card.cost > mine.lure && h.card.cost <= mine.lure + 2) && empties.length;
  if (bait && wantsMore) return { key: `bait-${view.turn}`, text: `Play ${bait.card.name} first: it costs nothing and gives you more Lure, enough for a bigger cryptid.` };

  // 5. Something to Lure, in the slot it fits best.
  if (empties.length) {
    const affordable = handCards.filter((h): h is { uid: number; card: CryptidCard } => h.card.type === "cryptid" && Math.max(0, h.card.cost - mine.discount) <= mine.lure);
    if (affordable.length) {
      const best = affordable.sort((a, b) => b.card.cost - a.card.cost || b.card.power - a.card.power)[0]!;
      const fits = empties.find((i) => best.card.habitats.includes(view.haunts[i]!));
      const slot = fits ?? empties[0]!;
      const why = fits !== undefined ? ` It lives there: +1 Power.` : "";
      return { key: `lure-${best.uid}`, text: `You have ${mine.lure} Lure. Lure ${best.card.name} into the ${haunt(slot)}.${why}` };
    }
  }

  // 6. A Rumor of yours to Confirm.
  for (let i = 0; i < 3; i++) {
    const s = mine.slots[i];
    if (s?.kind !== "rumor" || !s.inst.card || s.set === view.turn) continue;
    const c = cardOf(s.inst.card);
    if (c.type === "cryptid" && Math.max(1, c.cost - 1) <= mine.lure) return { key: `confirm-${i}`, text: `Your face-down ${c.name} can be Confirmed for ${Math.max(1, c.cost - 1)} Lure, 1 less than Luring it. Tap it in the ${haunt(i)}.` };
  }

  // 7. A face-down enemy Rumor in the way.
  for (const slot of ready) {
    const s = theirs.slots[slot];
    if (s?.kind !== "rumor" || s.inst.card) continue;
    const look = handCards.find((h) => (h.card.type === "gear" && h.card.gear === "trailcam") || (h.card.type === "weather" && h.card.sky === "rain"));
    const name = cardOf(cryptidAt(me, slot)!.inst.card).name;
    if (look && look.card.cost <= mine.lure) return { key: `look-${slot}`, text: `That Rumor in their ${haunt(slot)} could be a trap. ${look.card.name} lets you look before ${name} Prowls in.` };
    return { key: `risk-${slot}`, text: `Prowling into their ${haunt(slot)} Rumor is a gamble: a hidden cryptid hits ${name} for its full Power, and a Hoax goes off. If it does turn out to be a bluff, it's a Sighting.` };
  }

  // 8. Guard an empty slot with a free Rumor.
  if (empties.length && mine.rumors > 0 && handCards.length) {
    const hoax = handCards.find((h) => h.card.type === "hoax");
    const threat = empties.find((i) => cryptidAt(foe, i));
    const slot = threat ?? empties[0]!;
    return {
      key: `guard-${slot}-${view.turn}`,
      text: `Your ${haunt(slot)} slot is empty, so your rival can score there. Spread a Rumor in it: it's free, once a turn.${hoax ? ` ${hoax.card.name} is a Hoax, perfect for it.` : ""}`,
    };
  }

  // 9. Too many cards.
  if (mine.hand.length > HAND_LIMIT) return { key: `limit-${view.turn}`, text: `You have ${mine.hand.length} cards. When you end your turn you'll discard down to ${HAND_LIMIT}, so play what you can.` };

  // 10. The hour your next turn will be (the Clock moves on your rival's turn too).
  const later = NEXT_HOUR[NEXT_HOUR[view.clock]];
  const laterName = later === "day" ? "Day" : later === "dusk" ? "Dusk" : "Night";
  const nextFit = handCards.find((h) => h.card.type === "cryptid" && h.card.hour === later);
  if (nextFit) return { key: `hour-${view.turn}`, text: `Your next turn will be ${laterName}: the Clock moves on your rival's turn too. ${nextFit.card.name} is a ${laterName} cryptid, so it gets +1 Power then. Nothing else to do now: End turn.` };

  return { key: `done-${view.turn}`, text: "Nothing more worth doing this turn. Tap End turn." };
}
