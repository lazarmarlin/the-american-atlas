// SIGHTINGS rules: every rule checked on a set-up table. Run: npx tsx --tsconfig tsconfig.json tests/sightings-test.mts
import { CARDS, DECK_SIZE, STARTERS, cardOf, deckProblem, type CryptidCard } from "../src/lib/sightings/cards";
import { applySightings, legalMoves, newSightings, powerOf, viewSightings, RuleError, type Move, type Side, type Sightings, type Slot } from "../src/lib/sightings/rules";

let fails = 0;
const check = (label: string, ok: boolean, extra?: unknown) => {
  if (!ok) fails++;
  console.log((ok ? "PASS " : "FAIL ") + label, ok ? "" : JSON.stringify(extra ?? ""));
};
const throws = (label: string, fn: () => unknown) => {
  try {
    fn();
    check(label, false, "no error");
  } catch (err) {
    check(label, err instanceof RuleError, String(err));
  }
};

// ---------------------------------------------------------------- the set itself

check(`${CARDS.length} cards, numbered 1–${CARDS.length}`, CARDS.length > 300 && CARDS.every((c, i) => c.no === i + 1));
check("card ids are unique", new Set(CARDS.map((c) => c.id)).size === CARDS.length);
{
  const { CREATURES } = await import("@/lib/cryptids");
  const arts = new Set(CARDS.flatMap((c) => (c.type === "cryptid" ? [c.art] : [])));
  const missing = CREATURES.filter((c) => !arts.has(c.id));
  check("every Hunt cryptid has a card", missing.length === 0, missing.map((c) => c.name));
  check("every sacred figure's card is Sacred, and only theirs", CARDS.every((c) => c.type !== "cryptid" || (c.rarity === "sacred") === !!CREATURES.find((x) => x.id === c.art)?.sacred));
  const { TIERS, PERKS } = await import("@/lib/sightings/cards");
  const cry = CARDS.filter((c): c is CryptidCard => c.type === "cryptid");
  check("Commons have no extras", cry.filter((c) => c.rarity === "common").every((c) => !c.perk && !c.ability));
  check("Uncommons have a perk", cry.filter((c) => c.rarity === "uncommon" && c.no > 80 && !c.of).every((c) => !!c.perk && !c.ability));
  check("Rares have an ability", cry.filter((c) => c.rarity === "rare" && c.field?.kind !== "stray").every((c) => !!c.ability));
  check("Ultra Rares, Legendaries and Sacred cards have an ability (and the new ones a perk)", cry.filter((c) => (c.rarity === "ultra" || c.rarity === "legendary" || c.rarity === "sacred") && c.field?.kind !== "stray").every((c) => !!c.ability && (c.no <= 80 || !!c.of || !!c.perk)));
  check("every tier and perk has words", Object.values(TIERS).every((t) => !!t.name) && Object.values(PERKS).every((p) => !!p.name && !!p.text));
}
for (const s of STARTERS) check(`starter "${s.name}" is a legal deck`, deckProblem(s.cards) === null, deckProblem(s.cards));
check("deck rules: two of a card at most", deckProblem([...Array(28).fill("black-dog").slice(0, 2), ...Array(28).fill("will-o-the-wisp").slice(0, 2), ...Array(26).fill("x")]) !== null);
const legendaryTwice = [...STARTERS[0]!.cards.slice(0, 28), "mothman", "mothman"];
check("deck rules: one of each Legendary", /Only one Mothman/.test(deckProblem(legendaryTwice) ?? ""));
// The stat budget: Power + Grit near 2 × cost + 1 (Legendaries a bit more).
for (const card of CARDS.filter((c): c is CryptidCard => c.type === "cryptid")) {
  // Legendaries' abilities carry them (the bots' win rates check they're not too strong or weak).
  const budget = 2 * card.cost + 1;
  const value = card.power + card.grit;
  const diff = value - budget;
  const strong = card.body === "winged" || card.body === "hopper" || !!card.ability || !!card.perk;
  const ok = card.rarity === "sacred" ? diff >= 0 && diff <= 3 : card.rarity === "legendary" ? diff >= -3 && diff <= 2 : diff <= (strong ? 0 : 1) && diff >= -3;
  if (!ok) check(`budget: ${card.name} (${card.cost}: ${card.power}/${card.grit})`, false, { budget, value });
}
check("every card has words to print", CARDS.every((c) => c.type === "cryptid" || !!c.text));
check("abilities have their words", CARDS.every((c) => c.type !== "cryptid" || !c.ability || (!!c.text && !!c.abilityName)));

// ---------------------------------------------------------------- a table to set up

const A = "ana";
const B = "ben";
/** A game in play, Ana's turn 3 (Day), with what's given. */
function table(set: (g: Sightings) => void = () => {}): Sightings {
  const deck = STARTERS[0]!.cards;
  let g = newSightings([A, B], [deck, deck], 7);
  g = applySightings(g, 0, { t: "keep" });
  g = applySightings(g, 1, { t: "keep" });
  g.active = 0;
  g.turn = 3;
  g.clock = "day";
  g.sky = "clear";
  g.haunts = ["woods", "water", "park"];
  for (const p of g.players) {
    p.slots = [null, null, null];
    p.hand = [];
    p.proof = 0;
    p.camp = 6;
    p.lure = 6;
    p.rumors = 1;
    p.wards = [];
    p.seen = [];
    p.discard = [];
  }
  g.boosts = [];
  set(g);
  return g;
}
let uid = 1000;
const inst = (card: string) => ({ uid: uid++, card });
const cryptid = (card: string, extra: Partial<Extract<Slot, { kind: "cryptid" }>> = {}): Slot => ({ kind: "cryptid", inst: inst(card), wounds: 0, fresh: false, spent: false, stuck: false, ...extra });
const rumor = (card: string, set = 1): Slot => ({ kind: "rumor", inst: inst(card), set });
const give = (g: Sightings, side: Side, card: string) => {
  const x = inst(card);
  g.players[side].hand.push(x);
  return x.uid;
};
const move = (g: Sightings, side: Side, m: Move) => applySightings(g, side, m);

// ---------------------------------------------------------------- prowling

{
  const g = move(table((g) => (g.players[0].slots[0] = cryptid("black-dog"))), 0, { t: "prowl", slot: 0 });
  check("Sighting at an empty slot: +1 Proof", g.players[0].proof === 1);
  throws("a cryptid acts once a turn", () => move(g, 0, { t: "prowl", slot: 0 }));
}
throws("a new cryptid can't act", () => move(table((g) => (g.players[0].slots[0] = cryptid("black-dog", { fresh: true }))), 0, { t: "prowl", slot: 0 }));
{
  const g = move(table((g) => (g.players[0].slots[2] = cryptid("hay-bale-hopper", { fresh: true }))), 0, { t: "prowl", slot: 2 });
  check("Swift: a hopper acts the turn it arrives", g.players[0].proof === 1);
}
throws("only fliers Prowl into another Haunt", () => move(table((g) => (g.players[0].slots[0] = cryptid("black-dog"))), 0, { t: "prowl", slot: 0, at: 2 }));
{
  const g = move(table((g) => (g.players[0].slots[0] = cryptid("overlook-owl"))), 0, { t: "prowl", slot: 0, at: 2 });
  check("Flight: a flier Prowls into any Haunt", g.players[0].proof === 1);
}

// ---------------------------------------------------------------- fit

{
  const g = table((g) => {
    g.players[0].slots[1] = cryptid("cassie"); // day, water, at the Water's Edge (slot 1), by Day
  });
  check("fit: hour and place, +2", powerOf(g, 0, 1) === 4, powerOf(g, 0, 1));
  g.clock = "night";
  check("fit: out of its hour at Night, +1 −1 (a day cryptid in the dark)", powerOf(g, 0, 1) === 2, powerOf(g, 0, 1));
  g.players[0].slots[0] = g.players[0].slots[1];
  g.players[0].slots[1] = null;
  check("fit: away from its habitat at Night, −1", powerOf(g, 0, 0) === 1, powerOf(g, 0, 0));
  const h = table((g) => {
    g.players[0].slots[1] = cryptid("will-o-the-wisp");
    g.clock = "night";
    g.sky = "fog";
  });
  check("fit: hour, place and sky, +3", powerOf(h, 0, 1) === 4, powerOf(h, 0, 1));
  const any = table((g) => (g.players[0].slots[0] = cryptid("hide-behind")));
  check("cryptids about at any hour never fit the hour", powerOf(any, 0, 0) === 4 && ((any.clock = "night"), powerOf(any, 0, 0) === 4));
}

// ---------------------------------------------------------------- clashes

{
  // Tent-Flap Peeker 3/2 (beast, woods, night) prowls into Grave Hound 2/3 at the Trailhead, by Day.
  const g = move(
    table((g) => {
      g.players[0].slots[0] = cryptid("tent-flap-peeker");
      g.players[1].slots[0] = cryptid("grave-hound");
    }),
    0,
    { t: "prowl", slot: 0 },
  );
  // Peeker: 3 + 1 (woods) + 1 (Charge) = 5 → Hound (grit 3) Scared Off. Hound: 2 → Peeker (grit 2) Scared Off.
  check("Clash: both deal damage at once (both Scared Off)", !g.players[0].slots[0] && !g.players[1].slots[0] && g.players[0].discard.length === 1 && g.players[1].discard.length === 1);
  check("Clash: no Proof for scaring off a non-Legendary", g.players[0].proof === 0);
}
{
  // Covered Bridge Troll (biped, Sturdy) 3/4 vs Black Dog 3/2 at the Park by Day: Troll 3, Dog 3+1 = 4 → the Troll takes 3 and stands.
  const g = move(
    table((g) => {
      g.players[0].slots[2] = cryptid("covered-bridge-troll");
      g.players[1].slots[2] = cryptid("black-dog");
    }),
    0,
    { t: "prowl", slot: 2 },
  );
  const troll = g.players[0].slots[2];
  check("Sturdy: takes 1 less in a Clash", troll?.kind === "cryptid" && troll.wounds === 3 && !g.players[1].slots[2], troll);
}
{
  const g = move(
    table((g) => {
      g.players[0].slots[1] = cryptid("tent-flap-peeker");
      g.players[1].slots[1] = cryptid("mothman", { wounds: 4 });
    }),
    0,
    { t: "prowl", slot: 1 },
  );
  check("scaring off a Legendary: +1 Proof", g.players[0].proof === 1 && !g.players[1].slots[1]);
}
{
  const g = table((g) => {
    g.players[0].slots[0] = cryptid("black-dog");
    g.players[0].slots[1] = cryptid("grave-hound");
  });
  check("Pack: +1 Power with another Hound", powerOf(g, 0, 0) === 4);
}

// ---------------------------------------------------------------- Rumors, Ambushes, Hoaxes

{
  let g = table();
  const u = give(g, 0, "dogman");
  g = move(g, 0, { t: "rumor", uid: u, slot: 0 });
  check("Spread a Rumor (free)", g.players[0].slots[0]?.kind === "rumor" && g.players[0].lure === 6);
  const u2 = give(g, 0, "black-dog");
  throws("one Rumor a turn", () => move(g, 0, { t: "rumor", uid: u2, slot: 1 }));
  throws("can't Confirm the turn it's spread", () => move(g, 0, { t: "confirm", slot: 0 }));
  g.turn += 2;
  g = move(g, 0, { t: "confirm", slot: 0 });
  check("Confirm: cost minus 1", g.players[0].lure === 3 && g.players[0].slots[0]?.kind === "cryptid");
  const v = viewSightings(g, B);
  check("Confirmed cryptids are public", v.players[0].slots[0]?.kind === "cryptid");
}
{
  const g = table((g) => {
    g.players[0].slots[0] = rumor("hay-bale-hopper");
    g.turn = 5;
  });
  check("Confirm costs at least 1", move(g, 0, { t: "confirm", slot: 0 }).players[0].lure === 5);
}
{
  // Ambush: a Dogman Rumor (5 Power) hits the prowling Black Dog (grit 2).
  const g = move(
    table((g) => {
      g.players[0].slots[0] = cryptid("black-dog");
      g.players[1].slots[0] = rumor("dogman");
    }),
    0,
    { t: "prowl", slot: 0 },
  );
  check("Ambush: the Rumor's printed Power as Wounds", !g.players[0].slots[0]);
  check("Ambush: the Rumor is discarded after", !g.players[1].slots[0] && g.players[1].discard.some((x) => x.card === "dogman"));
  check("Ambush: no Proof", g.players[0].proof === 0);
}
{
  const g = move(
    table((g) => {
      g.players[0].slots[1] = cryptid("sheepsquatch");
      g.players[1].slots[1] = rumor("cassie");
    }),
    0,
    { t: "prowl", slot: 1 },
  );
  const s = g.players[1].slots[1];
  check("Dive: a serpent that Ambushes stays face-up", s?.kind === "cryptid" && s.inst.card === "cassie");
  const sq = g.players[0].slots[1];
  check("…after dealing its printed Power", sq?.kind === "cryptid" && sq.wounds === 2, sq);
}
{
  const g = move(
    table((g) => {
      g.players[0].slots[0] = cryptid("black-dog");
      g.players[1].slots[0] = rumor("binoculars");
    }),
    0,
    { t: "prowl", slot: 0 },
  );
  check("a bluff Rumor: discarded, and it's a Sighting", g.players[0].proof === 1 && !g.players[1].slots[0]);
}
{
  const base = (hoax: string, proof = 0) =>
    move(
      table((g) => {
        g.players[0].slots[0] = cryptid("sheepsquatch");
        g.players[0].proof = proof;
        g.players[1].slots[0] = rumor(hoax);
      }),
      0,
      { t: "prowl", slot: 0 },
    );
  const suit = base("guy-in-a-suit");
  const sq = suit.players[0].slots[0];
  check("Guy in a Suit: 3 Wounds", sq?.kind === "cryptid" && sq.wounds === 3 && suit.players[0].proof === 0);
  const fp = base("fake-footprints");
  const stuck = fp.players[0].slots[0];
  check("Fake Footprints: Stuck", stuck?.kind === "cryptid" && stuck.stuck);
  check("Doctored Photo: −1 Proof", base("doctored-photo", 2).players[0].proof === 1);
  check("Doctored Photo: never below 0", base("doctored-photo", 0).players[0].proof === 0);
  const decoy = base("decoy-call");
  check("Decoy Call: back to its owner's hand", !decoy.players[0].slots[0] && decoy.players[0].hand.some((x) => x.card === "sheepsquatch"));
  const balloon = base("weather-balloon");
  check("Weather Balloon: its owner draws 2", balloon.players[1].hand.length === 2);
  check("every Hoax is discarded", [suit, fp, decoy, balloon].every((g) => !g.players[1].slots[0]));
}
throws("Hoaxes can't be played face-up", () => {
  const g = table();
  const u = give(g, 0, "guy-in-a-suit");
  move(g, 0, { t: "play", uid: u });
});
{
  let g = table((g) => (g.players[0].slots[1] = cryptid("bessie")));
  g = move(g, 0, { t: "dive", slot: 1 });
  check("Dive: goes face-down as a Rumor", g.players[0].slots[1]?.kind === "rumor");
  throws("…and can't be Confirmed the same turn", () => move(g, 0, { t: "confirm", slot: 1 }));
}

// ---------------------------------------------------------------- Gear, Weather, Bait

{
  let g = table((g) => (g.players[1].slots[0] = rumor("guy-in-a-suit")));
  const u = give(g, 0, "trail-camera");
  g = move(g, 0, { t: "play", uid: u, target: { side: 1, slot: 0 } });
  check("Trail Camera: a Hoax is discarded", !g.players[1].slots[0]);
  let h = table((g) => (g.players[1].slots[0] = rumor("dogman")));
  const u2 = give(h, 0, "trail-camera");
  h = move(h, 0, { t: "play", uid: u2, target: { side: 1, slot: 0 } });
  const view = viewSightings(h, A);
  check("Trail Camera: a cryptid stays, and you've seen it", h.players[1].slots[0]?.kind === "rumor" && view.players[1].slots[0]?.kind === "rumor" && (view.players[1].slots[0] as { inst: { card: string | null } }).inst.card === "dogman");
  check("…your rival hasn't been told", (viewSightings(h, B).players[0].seen ?? []).length === 0);
}
throws("Gear can't target Camera-Shy Bigfoot", () => {
  const g = table((g) => (g.players[1].slots[0] = cryptid("bigfoot")));
  const u = give(g, 0, "thermal-camera");
  move(g, 0, { t: "play", uid: u, target: { side: 1, slot: 0 } });
});
throws("Weather can't target the Hide-Behind", () => {
  const g = table((g) => (g.players[1].slots[0] = cryptid("hide-behind")));
  const u = give(g, 0, "snowfall");
  move(g, 0, { t: "play", uid: u, target: { side: 1, slot: 0 } });
});
{
  let g = table((g) => (g.players[1].slots[2] = cryptid("dover-demon")));
  const u = give(g, 0, "thunderstorm");
  g = move(g, 0, { t: "play", uid: u });
  const d = g.players[1].slots[2];
  check("Dover Demon: Weather can't Wound it", d?.kind === "cryptid" && d.wounds === 0 && g.sky === "storm");
}
{
  let g = table((g) => (g.players[1].slots[0] = cryptid("black-dog")));
  const u = give(g, 0, "snowfall");
  g = move(g, 0, { t: "play", uid: u, target: { side: 1, slot: 0 } });
  g = move(g, 0, { t: "end" });
  throws("Stuck: it stays spent on its owner's next turn", () => move(g, 1, { t: "prowl", slot: 0 }));
  g = move(g, 1, { t: "end" });
  g = move(g, 0, { t: "end" });
  check("…and then it's free", legalMoves(g, 1).some((m) => m.t === "prowl" && m.slot === 0));
}
{
  let g = table((g) => {
    g.players[0].slots[0] = cryptid("black-dog");
    g.players[1].slots[0] = cryptid("grave-hound");
  });
  const u = give(g, 1, "salt-line");
  g.active = 1;
  g = move(g, 1, { t: "play", uid: u, target: { side: 1, slot: 1 } });
  g.active = 0;
  g.players[0].slots[1] = cryptid("pier-lurker");
  throws("Salt Line: enemy cryptids can't Prowl into that slot", () => move(g, 0, { t: "prowl", slot: 1 }));
}
{
  let g = table((g) => {
    g.players[0].slots[0] = cryptid("dogman");
    g.players[0].lure = 0;
  });
  const u = give(g, 0, "cheese-curds");
  g = move(g, 0, { t: "play", uid: u });
  check("Bait: +2 Lure with a cryptid from its region", g.players[0].lure === 2);
  let h = table((g) => (g.players[0].lure = 0));
  const u2 = give(h, 0, "cheese-curds");
  h = move(h, 0, { t: "play", uid: u2 });
  check("Bait: +1 Lure without one", h.players[0].lure === 1);
}
{
  let g = table((g) => (g.players[0].lure = 4));
  const moon = give(g, 0, "full-moon");
  const dog = give(g, 0, "dogman");
  g = move(g, 0, { t: "play", uid: moon });
  g = move(g, 0, { t: "lure", uid: dog, slot: 2 });
  check("Full Moon: the next Lure costs 1 less", g.players[0].lure === 0 && g.players[0].slots[2]?.kind === "cryptid" && g.players[0].discount === 0);
}
{
  let g = table((g) => {
    g.players[0].slots[0] = cryptid("black-dog", { spent: true });
  });
  const u = give(g, 0, "lantern");
  g = move(g, 0, { t: "play", uid: u, target: { side: 0, slot: 0 } });
  g = move(g, 0, { t: "prowl", slot: 0 });
  check("Lantern: act again", g.players[0].proof === 1);
}

// ---------------------------------------------------------------- abilities

{
  const g = move(
    table((g) => {
      g.players[0].slots[0] = cryptid("sheepsquatch");
      g.players[1].slots[0] = cryptid("black-dog-of-the-hanging-hills", { wounds: 3 });
    }),
    0,
    { t: "prowl", slot: 0 },
  );
  check("Black Dog: the one that Scares it Off is Scared Off too", !g.players[0].slots[0] && !g.players[1].slots[0]);
  check("…and it was a Legendary: +1 Proof", g.players[0].proof === 1);
}
{
  const g = move(
    table((g) => {
      g.players[0].slots[0] = cryptid("sheepsquatch", { wounds: 3 });
      g.players[1].slots[0] = cryptid("char-man", { wounds: 2 });
    }),
    0,
    { t: "prowl", slot: 0 },
  );
  // Char-Man by Day at the Trailhead: 4+1 = 5 −1 (Sturdy) = 4 → Sheepsquatch 3+4 = 7 ≥ 5: down anyway.
  check("Char-Man: Wounds the one that Scared it Off", !g.players[1].slots[0]);
}
{
  const g = move(
    table((g) => {
      g.clock = "night";
      g.players[0].slots[0] = cryptid("snallygaster");
      g.players[1].slots[0] = cryptid("black-dog");
    }),
    0,
    { t: "prowl", slot: 0 },
  );
  const s = g.players[0].slots[0];
  check("Dive Bomb: strikes first, takes nothing when it Scares the other Off", s?.kind === "cryptid" && s.wounds === 0 && !g.players[1].slots[0]);
}
{
  const g = move(
    table((g) => {
      g.players[0].slots[1] = cryptid("sheepsquatch");
      g.players[1].slots[1] = cryptid("hodag");
    }),
    0,
    { t: "prowl", slot: 1 },
  );
  const sq = g.players[0].slots[1];
  // Hodag by Day at Water's Edge: 5+1 = 6 −1 Sturdy = 5, +1 Spikes = 6 ≥ 5: Scared Off.
  check("Hodag's spikes: 1 more Wound back", !sq);
}
{
  const g = move(
    table((g) => {
      g.clock = "night";
      g.players[0].slots[2] = cryptid("chupacabra");
      g.players[1].slots[2] = cryptid("shusher"); // hits back for 1: the Chupacabra (Grit 2) stands
    }),
    0,
    { t: "prowl", slot: 2 },
  );
  const ch = g.players[0].slots[2];
  check("Chupacabra: its Wounds wash off when it Scares one Off", ch?.kind === "cryptid" && ch.wounds === 0);
}
{
  const g = move(
    table((g) => {
      g.players[0].slots[1] = cryptid("sheepsquatch");
      g.players[1].slots[1] = cryptid("rougarou", { wounds: 4 });
    }),
    0,
    { t: "prowl", slot: 1 },
  );
  check("Rougarou: back to its owner's hand", g.players[1].hand.some((x) => x.card === "rougarou") && !g.players[1].discard.some((x) => x.card === "rougarou"));
}
{
  const g = move(
    table((g) => {
      g.players[0].slots[0] = cryptid("sheepsquatch");
      g.players[1].slots[0] = cryptid("squonk");
    }),
    0,
    { t: "prowl", slot: 0 },
  );
  check("Squonk: its owner draws 2 when it's Scared Off", g.players[1].hand.length === 2);
}
{
  let g = table((g) => {
    g.clock = "dusk";
    g.players[0].slots[0] = cryptid("mothman");
    g.players[1].slots[0] = cryptid("black-dog");
    g.players[1].slots[1] = cryptid("cassie");
  });
  g = move(g, 0, { t: "end" });
  g = move(g, 1, { t: "end" });
  // Ana's turn comes round at Dusk → Night? turn order: dusk(Ana ends) → night (Ben) → day (Ana). Set it so Ana starts at Night.
  g = table((g) => {
    g.clock = "dusk";
    g.active = 1;
    g.players[0].slots[0] = cryptid("mothman");
    g.players[1].slots[0] = cryptid("black-dog");
  });
  g.clock = "dusk"; // Ben ends → Night for Ana
  g = move(g, 1, { t: "end" });
  const dog = g.players[1].slots[0];
  check("Mothman's omen: a Wound on each enemy cryptid at the start of a Night turn", g.clock === "night" && dog?.kind === "cryptid" && dog.wounds === 1, { clock: g.clock, dog });
}
{
  let g = table((g) => (g.players[1].slots[0] = cryptid("black-dog")));
  const u = give(g, 0, "jersey-devil");
  g = move(g, 0, { t: "lure", uid: u, slot: 1, target: { side: 1, slot: 0 } });
  check("Jersey Devil: 2 Wounds when it arrives", !g.players[1].slots[0]);
}
{
  let g = table();
  const u = give(g, 0, "bigfoot-bluff-creek");
  g = move(g, 0, { t: "lure", uid: u, slot: 0 });
  check("Bigfoot of Bluff Creek: +1 Proof when it arrives", g.players[0].proof === 1);
}
{
  let g = table((g) => (g.players[0].lure = 6));
  const u = give(g, 0, "kelly-hopkinsville-goblins");
  g = move(g, 0, { t: "lure", uid: u, slot: 1 });
  check("Goblins: a Rumor from the deck in each empty slot", g.players[0].slots[0]?.kind === "rumor" && g.players[0].slots[2]?.kind === "rumor");
}
{
  let g = table((g) => {
    g.players[1].slots[0] = cryptid("black-dog");
    g.players[1].slots[2] = cryptid("dover-demon");
  });
  const u = give(g, 0, "mesa-thunder-lizard");
  g = move(g, 0, { t: "lure", uid: u, slot: 1 });
  const d = g.players[1].slots[2];
  check("Mesa Thunder Lizard: Storm, and a Wound on every other cryptid (even the Dover Demon)", g.sky === "storm" && d?.kind === "cryptid" && d.wounds === 1);
}
{
  const g = table((g) => {
    g.players[0].slots[2] = cryptid("dover-demon");
    g.players[1].slots[2] = cryptid("storm-strider");
  });
  check("Slip: past a cryptid with 4+ Power, a Sighting", move(g, 0, { t: "prowl", slot: 2, slip: true }).players[0].proof === 1);
  const h = table((g) => {
    g.players[0].slots[2] = cryptid("dover-demon");
    g.players[1].slots[2] = cryptid("hay-bale-hopper");
  });
  throws("…not past a weaker one", () => move(h, 0, { t: "prowl", slot: 2, slip: true }));
}
{
  const g = table((g) => {
    g.players[1].slots[1] = cryptid("flatwoods-monster");
    g.players[0].slots[0] = cryptid("black-dog");
    g.players[0].slots[2] = cryptid("grave-hound");
  });
  // Black Dog 3 +1 Pack −1 = 3; Grave Hound 2 +1 Pack −1 = 2: both next to the Flatwoods Monster.
  check("Flatwoods' fumes: −1 next to it", powerOf(g, 0, 0) === 3 && powerOf(g, 0, 2) === 2, [powerOf(g, 0, 0), powerOf(g, 0, 2)]);
  g.players[1].slots[1] = null;
  g.players[1].slots[2] = cryptid("flatwoods-monster");
  check("…but not two Haunts away", powerOf(g, 0, 0) === 4);
}

// ---------------------------------------------------------------- winning, turns, hiding

{
  const g = move(
    table((g) => {
      g.players[0].proof = 4;
      g.players[0].ev = { photo: 3, footprint: 1, witness: 0 };
      g.players[0].slots[0] = cryptid("black-dog");
    }),
    0,
    { t: "prowl", slot: 0 },
  );
  check("5 Proof wins at once", g.phase === "over" && g.winner === 0);
  throws("no moves after the end", () => move(g, 1, { t: "end" }));
}
{
  let g = table((g) => (g.players[1].deck = []));
  g = move(g, 0, { t: "end" });
  check("an empty deck: the rival gains a Proof", g.players[0].proof === 1);
}
{
  const g = table();
  for (let i = 0; i < 9; i++) give(g, 0, "black-dog");
  throws("over 7 cards: discard first", () => move(g, 0, { t: "end" }));
  const two = g.players[0].hand.slice(0, 2).map((x) => x.uid);
  check("…then it ends", move(g, 0, { t: "end", discard: two }).active === 1);
}
throws("not your turn", () => move(table(), 1, { t: "end" }));
{
  const g = table((g) => {
    g.players[1].slots[0] = rumor("dogman");
  });
  give(g, 1, "mothman");
  const v = viewSightings(g, A);
  check("you can't see their hand", v.players[1].hand.every((x) => x.card === null));
  check("you can't see their Rumors", (v.players[1].slots[0] as { inst: { card: string | null } }).inst.card === null);
  check("you can't see decks", typeof v.players[1].deck === "number" && v.players[1].deckCards.length === 0 && !("rng" in v));
  const own = viewSightings(g, B);
  check("you see your own hand and Rumors", own.players[1].hand[0]!.card === "mothman" && (own.players[1].slots[0] as { inst: { card: string | null } }).inst.card === "dogman");
}
{
  // The clock: every turn moves it on, so each player sees Day, Dusk and Night.
  let g = newSightings([A, B], [STARTERS[0]!.cards, STARTERS[1]!.cards], 11);
  g = move(g, 0, { t: "keep" });
  g = move(g, 1, { t: "redraw" });
  const hours: string[] = [];
  for (let i = 0; i < 6; i++) {
    hours.push(`${g.active}:${g.clock}`);
    g = move(g, g.active, { t: "end", discard: g.players[g.active].hand.slice(0, Math.max(0, g.players[g.active].hand.length - 7)).map((x) => x.uid) });
  }
  const first = hours.filter((h) => h.startsWith(`${hours[0]![0]}:`)).map((h) => h.slice(2));
  check("the clock: each player gets Day, Dusk and Night", new Set(first).size === 3, hours);
}
{
  let g = newSightings([A, B], [STARTERS[0]!.cards, STARTERS[1]!.cards], 5);
  g = move(g, 0, { t: "keep" });
  g = move(g, 1, { t: "keep" });
  const first = g.active;
  check("the first player skips their first draw", g.players[first].hand.length === 5 && g.turn === 1);
  g = move(g, first, { t: "end" });
  check("…the second player draws on theirs", g.players[g.active].hand.length === 6);
  check("Camp grows by 1 a turn (Lure refills to it)", g.players[g.active].camp === 1 && g.players[g.active].lure === 1);
}

console.log(fails ? `\n${fails} FAILED` : "\nall passed");
process.exit(fails ? 1 : 0);
