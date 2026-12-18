// SIGHTINGS Wave 1: the new Gear, Weather, Hoaxes and Bait, each on a set-up table.
// Run: npx tsx --tsconfig tsconfig.json tests/sightings-kit.mts < /dev/null
import { aiMove, aiTurn } from "../src/lib/sightings/ai";
import { CARDS, STARTERS, cardOf as cardOf3, deckProblem as deckProblem3, goldOk, goldSerial, isCardId, nameWithVariant, photoOk, variantOf, type Ability, type CryptidCard, type Perk } from "../src/lib/sightings/cards";
import { rollPack } from "../src/lib/sightings/collection";
import { counterStock } from "../src/lib/sightings/market-prices";
import { applySightings, viewSightings, gritNow, legalMoves, lureCost, newSightings, powerOf, RuleError, type Move, type Side, type Sightings, type Slot } from "../src/lib/sightings/rules";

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

const cryptids = CARDS.filter((c): c is CryptidCard => c.type === "cryptid");
/** A card with this ability (or perk), and nothing else that gets in the way: no perk/ability. */
const withAbility = (a: Ability) => cryptids.filter((c) => c.ability === a).sort((x, y) => y.grit - x.grit)[0]!;
const withPerk = (p: Perk) => cryptids.find((c) => c.perk === p && (!c.ability || c.rarity === "uncommon"))!;
/** A plain Common (no extras), not a serpent or flier, with some Grit. */
const plain = cryptids.find((c) => c.rarity === "common" && c.body === "beast" && c.grit >= 3 && !c.sky)!;
/** A Common with 1 Power: it can't Scare much off in a Clash. */
const weak = cryptids.find((c) => c.rarity === "common" && c.power === 1 && c.grit >= 2 && c.body !== "small" && c.body !== "serpent")!;
const plainBiped = cryptids.find((c) => c.rarity === "common" && c.body === "biped" && c.grit >= 3)!;

const A = "ana";
const B = "ben";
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
    p.bait = 0;
  }
  g.boosts = [];
  set(g);
  return g;
}
let uid = 5000;
const inst = (card: string) => ({ uid: uid++, card });
const cryptid = (card: string, extra: Partial<Extract<Slot, { kind: "cryptid" }>> = {}): Slot => ({ kind: "cryptid", inst: inst(card), wounds: 0, fresh: false, spent: false, stuck: false, ...extra });
const rumor = (card: string, set = 1): Slot => ({ kind: "rumor", inst: inst(card), set });
const give = (g: Sightings, side: Side, card: string) => {
  const x = inst(card);
  g.players[side].hand.push(x);
  return x.uid;
};
const move = (g: Sightings, side: Side, m: Move) => applySightings(g, side, m);
const slot = (g: Sightings, side: Side, i: number) => g.players[side].slots[i] as Extract<Slot, { kind: "cryptid" }> | null;


const hasHand = (g: Sightings, side: Side, card: string) => g.players[side].hand.some((x) => x.card === card);
const glow = cryptids.find((c) => c.rarity === "common" && c.body === "glow" && c.grit >= 3)!;
const hound = cryptids.find((c) => c.rarity === "common" && c.body === "hound")!;
const beast = cryptids.find((c) => c.rarity === "common" && c.body === "beast" && c.cost >= 3)!;
const winged = cryptids.find((c) => c.rarity === "common" && c.body === "winged" && c.grit >= 2)!;

{
  const g = table((g) => (g.players[0].deck = [inst(plain.id), inst("rain"), inst("binoculars")]));
  const g2 = move(g, 0, { t: "play", uid: give(g, 0, "audio-recorder") });
  check("Audio Recorder: a cryptid drawn means another card", g2.players[0].hand.length === 2);
}
{
  const g = table((g) => {
    g.players[1].slots[0] = rumor(plain.id);
    g.players[1].slots[2] = rumor("guy-in-a-suit");
  });
  const g2 = move(g, 0, { t: "play", uid: give(g, 0, "camera-drone") });
  check("Camera Drone: every enemy Rumor looked at", g2.players[0].seen.length === 2);
}
{
  const g = table((g) => (g.players[1].slots[0] = cryptid(glow.id)));
  const g2 = move(g, 0, { t: "play", uid: give(g, 0, "emf-meter"), target: { side: 1, slot: 0 } });
  check("EMF Meter: 2 Wounds on a Glow", slot(g2, 1, 0)?.wounds === 2);
  const h = table((g) => (g.players[1].slots[0] = cryptid(plain.id)));
  throws("…but only a Glow", () => move(h, 0, { t: "play", uid: give(h, 0, "emf-meter"), target: { side: 1, slot: 0 } }));
}
{
  const g = table((g) => (g.players[1].slots[0] = cryptid(plain.id)));
  const before = powerOf(g, 1, 0);
  const g2 = move(g, 0, { t: "play", uid: give(g, 0, "spotlight"), target: { side: 1, slot: 0 } });
  check("Spotlight: −2 Power this turn", powerOf(g2, 1, 0) === Math.max(0, before - 2));
  const g3 = move(g2, 0, { t: "end" });
  check("…gone next turn", powerOf(g3, 1, 0) >= before - 1);
}
{
  let g = table((g) => (g.players[0].slots[0] = cryptid(plain.id)));
  g = move(g, 0, { t: "play", uid: give(g, 0, "hunting-blind"), target: { side: 0, slot: 0 } });
  g = move(g, 0, { t: "end" });
  g.players[1].lure = 6;
  throws("Hunting Blind: Gear can't target it on the rival's turn", () => move(g, 1, { t: "play", uid: give(g, 1, "thermal-camera"), target: { side: 0, slot: 0 } }));
}
{
  const g = table((g) => {
    g.players[1].proof = 3;
    g.players[0].deck = [inst("rain"), inst("rain"), inst("rain"), inst("rain")];
  });
  const g2 = move(g, 0, { t: "play", uid: give(g, 0, "field-journal") });
  check("Field Journal: a card per Proof behind", g2.players[0].hand.length === 3);
}
{
  const g = table((g) => (g.players[0].lure = 1 + beast.cost - 2));
  let g2 = move(g, 0, { t: "play", uid: give(g, 0, "game-feeder") });
  g2 = move(g2, 0, { t: "lure", uid: give(g2, 0, beast.id), slot: 2 });
  check("Game Feeder: a Beast costs 2 less", !!slot(g2, 0, 2) && g2.players[0].lure === 0);
}
{
  const g = table((g) => {
    g.players[1].slots[0] = cryptid(winged.id);
    g.players[0].slots[1] = cryptid(plain.id);
  });
  const g2 = move(g, 0, { t: "play", uid: give(g, 0, "hail") });
  check("Hail: a Wound on each Winged, Storm skies", (slot(g2, 1, 0)?.wounds ?? 1) === 1 && slot(g2, 0, 1)?.wounds === 0 && g2.sky === "storm");
}
{
  const g = table((g) => {
    g.players[1].slots[0] = cryptid(plain.id);
    g.players[1].slots[2] = cryptid(plainBiped.id);
  });
  const g2 = move(g, 0, { t: "play", uid: give(g, 0, "blizzard") });
  check("Blizzard: Stuck at the Trailhead, not the Park", slot(g2, 1, 0)?.stuck === true && slot(g2, 1, 2)?.stuck === false);
}
{
  const g = table((g) => {
    g.players[0].slots[0] = cryptid(plain.id);
    g.players[0].slots[2] = cryptid(plainBiped.id);
  });
  const g2 = move(g, 0, { t: "play", uid: give(g, 0, "dust-devil"), target: { side: 0, slot: 0 }, to: 2 });
  check("Dust Devil: two of yours swap", slot(g2, 0, 0)?.inst.card === plainBiped.id && slot(g2, 0, 2)?.inst.card === plain.id);
}
{
  const g = table((g) => (g.players[0].deck = [inst("rain"), inst("binoculars")]));
  const junk = give(g, 0, "guy-in-a-suit");
  const g2 = move(g, 0, { t: "play", uid: give(g, 0, "drizzle"), pick: junk });
  check("Drizzle: discard one, draw 2", g2.players[0].hand.length === 2 && g2.players[0].discard.some((x) => x.card === "guy-in-a-suit"));
}
{
  const g = table((g) => {
    g.players[0].slots[0] = cryptid(hound.id);
    g.players[0].slots[1] = cryptid(plain.id);
  });
  const h0 = powerOf(g, 0, 0), b0 = powerOf(g, 0, 1);
  const g2 = move(g, 0, { t: "play", uid: give(g, 0, "harvest-moon") });
  check("Harvest Moon: Hounds +1, others not", powerOf(g2, 0, 0) === h0 + 1 && powerOf(g2, 0, 1) === b0);
}
{
  const g = table((g) => (g.players[0].slots[1] = rumor(plain.id, 1)));
  const g2 = move(g, 0, { t: "play", uid: give(g, 0, "morning-mist"), target: { side: 0, slot: 1 } });
  check("Morning Mist: a Rumor Confirmed for free", slot(g2, 0, 1)?.kind === "cryptid" && g2.players[0].lure === 5);
}
{
  const g = move(table((g) => {
    g.players[0].slots[0] = cryptid(plain.id);
    g.players[1].slots[0] = rumor("rubber-mask");
  }), 0, { t: "prowl", slot: 0 });
  check("Rubber Mask: 2 Wounds, and back to its owner's hand", slot(g, 0, 0)?.wounds === 2 && hasHand(g, 1, "rubber-mask"));
}
{
  const g = move(table((g) => {
    g.players[0].slots[0] = cryptid(plain.id);
    g.players[0].hand = [inst("rain")];
    g.players[1].slots[0] = rumor("fishing-line-puppet");
  }), 0, { t: "prowl", slot: 0 });
  check("Fishing-Line Puppet: Stuck, and a card lost", slot(g, 0, 0)?.stuck === true && g.players[0].hand.length === 0);
}
{
  let g = move(table((g) => {
    g.players[0].slots[0] = cryptid(plain.id);
    g.players[1].slots[0] = rumor("blurry-video");
  }), 0, { t: "prowl", slot: 0 });
  g = move(g, 0, { t: "end" });
  g = move(g, 1, { t: "end" });
  check("Blurry Video: no Rumor next turn", g.players[0].rumors === 0);
  g = move(g, 0, { t: "end" });
  g = move(g, 1, { t: "end" });
  check("…and back the turn after", g.players[0].rumors === 1);
}
{
  const g = move(table((g) => {
    g.players[0].slots[0] = cryptid(plain.id);
    g.players[0].hand = [inst("rain"), inst("thermal-camera")];
    g.players[1].slots[0] = rumor("planted-hair-sample");
  }), 0, { t: "prowl", slot: 0 });
  check("Planted Hair Sample: a Gear card lost, the rest kept", g.players[0].hand.length === 1 && g.players[0].hand[0]!.card === "rain");
}
{
  let g = move(table((g) => {
    g.players[0].slots[0] = cryptid(plain.id);
    g.players[1].slots[0] = rumor("tall-tale");
    g.players[1].camp = 3;
  }), 0, { t: "prowl", slot: 0 });
  g = move(g, 0, { t: "end" });
  check("Tall Tale: 2 extra Lure next turn", g.players[1].lure === g.players[1].camp + 2);
}
{
  const ut = cryptids.find((c) => c.states.includes("UT") && c.states.length <= 2)!;
  const g = table((g) => (g.players[0].slots[0] = cryptid(ut.id)));
  const g2 = move(g, 0, { t: "play", uid: give(g, 0, "green-chile-stew") });
  check("Green Chile Stew: 2 Lure with a Southwest cryptid", g2.players[0].lure === 8);
}
{
  const { WAVE1_KIT } = await import("../src/lib/sightings/cards");
  const first = CARDS.indexOf(WAVE1_KIT[0]!);
  check("23 new kit cards, numbered on from the cryptids", WAVE1_KIT.length === 23 && WAVE1_KIT.every((c, i) => c.no === first + 1 + i && CARDS[first + i] === c) && WAVE1_KIT.every((c) => c.type !== "cryptid"));
}

// ---------------------------------------------------------------- Wave 2: field variants

{
  const { FIELD_VARIANTS, deckProblem, cardOf } = await import("../src/lib/sightings/cards");
  const { rollPack } = await import("../src/lib/sightings/collection");
  check("22 weather and season variants, each a version of a card", FIELD_VARIANTS.filter((c) => c.field!.kind === "weather" || c.field!.kind === "season").length === 22 && FIELD_VARIANTS.every((c) => !!c.of && !!c.field && cardOf(c.of!).type === "cryptid"));
  const deck = [...STARTERS[0]!.cards.slice(0, 27), "bigfoot", "bigfoot-snowbound", "bigfoot-snowbound"];
  check("a field variant shares its card's copy limit", /Up to two of a card \(Bigfoot\)/.test(deckProblem(deck) ?? ""), deckProblem(deck));
  check("…and a Legendary's version counts as the Legendary", /Only one Mothman/.test(deckProblem([...STARTERS[0]!.cards.slice(0, 28), "mothman", "mothman-storm"]) ?? ""));
  // The same Haunt for both, one table each.
  const at0 = (id: string, sky: "snow" | "clear") => table((g) => {
    g.players[0].slots[0] = cryptid(id);
    g.sky = sky;
  });
  const base = cardOf("bigfoot") as CryptidCard;
  const snowV = at0("bigfoot-snowbound", "snow");
  check("in its weather: +1 Power on top of fitting the Sky, +1 Grit", powerOf(snowV, 0, 0) === powerOf(at0("bigfoot", "snow"), 0, 0) + 2 && gritNow(snowV, slot(snowV, 0, 0)!) === base.grit + 1);
  const clearV = at0("bigfoot-snowbound", "clear");
  check("…under another Sky: −1 Power", powerOf(clearV, 0, 0) === powerOf(at0("bigfoot", "clear"), 0, 0) - 1 && gritNow(clearV, slot(clearV, 0, 0)!) === base.grit);
  const dog = (id: string, month: number) => table((g) => {
    g.players[0].slots[0] = cryptid(id);
    g.month = month;
  });
  check("a season variant in its season: +1 Power", powerOf(dog("black-dog-autumn", 10), 0, 0) === powerOf(dog("black-dog", 10), 0, 0) + 1);
  check("…out of season: −1 Power", powerOf(dog("black-dog-autumn", 4), 0, 0) === powerOf(dog("black-dog", 4), 0, 0) - 1);
  let t = 4242;
  const rnd = () => ((t = (t * 16807) % 2147483647) - 1) / 2147483646;
  const plainPacks = Array.from({ length: 3000 }, () => rollPack(rnd, true, { month: 7 }));
  const isF = (id: string) => (cardOf(id) as CryptidCard).of !== undefined && cardOf(id).type === "cryptid";
  const share = plainPacks.filter((p) => p.some(isF)).length / plainPacks.length;
  check("about 1 pack in 8 has a field variant", share > 0.1 && share < 0.15, share);
  check("season variants and trips only in their months (July)", plainPacks.flat().filter(isF).every((id) => { const f = (cardOf(id) as CryptidCard).field!; return f.kind === "weather" || f.kind === "stray" || (f.kind === "season" ? f.season === "summer" : f.months.includes(7)); }));
  const foggy = Array.from({ length: 3000 }, () => rollPack(rnd, true, { month: 7, sky: "fog" }));
  const fShare = foggy.filter((p) => p.some(isF)).length / foggy.length;
  const fogVariants = foggy.flat().filter(isF).filter((id) => (cardOf(id) as CryptidCard).field!.kind === "weather" && ((cardOf(id) as CryptidCard).field as { sky: string }).sky === "fog").length;
  check("in real fog: about 1 pack in 4, mostly fog variants", fShare > 0.21 && fShare < 0.29 && fogVariants > foggy.flat().filter(isF).length * 0.5, { fShare, fogVariants });
  const fogCryptids = (packs: string[][]) => packs.flat().filter((id) => cardOf(id).type === "cryptid" && (cardOf(id) as CryptidCard).sky === "fog" && !isF(id)).length;
  check("…and fog cryptids come more often", fogCryptids(foggy) > fogCryptids(plainPacks) * 1.4, [fogCryptids(foggy), fogCryptids(plainPacks)]);
}

{
  // Wave 3: migration variants and strays.
  const at = (id: string, month: number) => table((g) => {
    g.players[0].slots[0] = cryptid(id);
    g.month = month;
  });
  check("a trip in its months: +1 Power", powerOf(at("bigfoot-florida", 1), 0, 0) === powerOf(at("bigfoot", 1), 0, 0) + 1);
  check("…lost out of them: −1 Power", powerOf(at("bigfoot-florida", 6), 0, 0) === powerOf(at("bigfoot", 6), 0, 0) - 1);
  const trip = cardOf3("bigfoot-florida") as CryptidCard;
  check("…and 1 less Lure when lost", lureCost(at("bigfoot-florida", 6), 0, trip) === trip.cost - 1 && lureCost(at("bigfoot-florida", 1), 0, trip) === trip.cost);
  const stray = cardOf3("jackalope-times-square") as CryptidCard;
  const home = cardOf3("jackalope") as CryptidCard;
  check("a stray: 1 cheaper, 1 weaker, no ability, a perk, from where it strayed", stray.cost === Math.max(1, home.cost - 1) && stray.power === Math.max(1, home.power - 1) && !stray.ability && !!stray.perk && stray.states[0] === "NY");
  check("…and no ±1 for fitting: it's the same in any month", powerOf(at("jackalope-times-square", 1), 0, 0) === powerOf(at("jackalope-times-square", 7), 0, 0));
  check("a trip counts toward its card's copy limit", deckProblem3([...STARTERS[0]!.cards.filter((c) => c !== "bigfoot").slice(0, 17), "bigfoot", "bigfoot", "bigfoot-florida"]) !== null);
  let t = 99;
  const rnd = () => ((t = (t * 16807) % 2147483647) - 1) / 2147483646;
  const jan = Array.from({ length: 6000 }, () => rollPack(rnd, true, { month: 1, state: "FL" }));
  const ids = jan.flat();
  check("in Florida in January, Bigfoot in Florida turns up", ids.includes("bigfoot-florida"));
  check("no trip outside its months", !ids.some((id) => { const f = (cardOf3(id) as CryptidCard).field; return f?.kind === "trip" && !f.months.includes(1); }));
  const photos = ids.filter((id) => variantOf(id) === "photo");
  check("Field Photos come, only on cryptids with full art", photos.length > 0 && photos.every((id) => photoOk(cardOf3(id))), photos.length);
  check("rollPack never numbers a Gold Cast itself (the server does)", ids.filter((id) => variantOf(id) === "gold").every((id) => goldSerial(id) === null));
  const gc = CARDS.find(goldOk)!.id;
  check("a numbered Gold Cast is a real card id up to 25", isCardId(`${gc}~gold~1`) && isCardId(`${gc}~gold~25`) && !isCardId(`${gc}~gold~26`) && !isCardId(`${gc}~gold~0`) && !isCardId("bigfoot-florida~gold~1"));
  check("…and names itself", nameWithVariant(`${gc}~gold~7`).includes("#7"));
}

{
  // Draft: 5 packs, the best 20, and a whole game between two drafts.
  const { draftPool, bestDraft, DRAFT_DECK } = await import("../src/lib/sightings/draft");
  let t = 77;
  const rnd = () => ((t = (t * 16807) % 2147483647) - 1) / 2147483646;
  const pool = draftPool(rnd);
  const pick = bestDraft(pool);
  check("a draft pool is 25 plain cards", pool.length === 25 && pool.every((id) => !id.includes("~")));
  check("…and the best 20 are 20 different cards of it", pick.length === DRAFT_DECK && new Set(pick).size === DRAFT_DECK && pick.every((i) => i >= 0 && i < 25));
  const other = draftPool(rnd);
  let g = newSightings(["a", "b"], [pick.map((i) => pool[i]!), bestDraft(other).map((i) => other[i]!)], 5);
  g = applySightings(g, 0, { t: "keep" });
  g = applySightings(g, 1, { t: "keep" });
  for (let n = 0; n < 2000 && g.phase !== "over"; n++) g = applySightings(g, g.active, aiMove(g, g.active, "ranger", rnd));
  check("two drafted decks play a whole game", g.phase === "over", { phase: g.phase, turn: g.turn });
}

{
  // Drawing: 1 a turn, then up to 3; Fast draw makes it 2.
  const handAfter = (n: number, fast = false) => {
    const g = table((g) => {
      g.players[1].hand = g.players[1].deck.splice(0, n);
      if (fast) g.fastDraw = true;
    });
    return move(g, 0, { t: "end" }).players[1].hand.length;
  };
  check("an empty hand tops up to 3", handAfter(0) === 3, handAfter(0));
  check("…2 cards: draw 1 to 3", handAfter(2) === 3);
  check("…4 cards: just the 1", handAfter(4) === 5, handAfter(4));
  check("Fast draw: 2 a turn", handAfter(4, true) === 6 && handAfter(0, true) === 3, [handAfter(4, true), handAfter(0, true)]);
  const dry = table((g) => {
    g.players[1].hand = [];
    g.players[1].deck = [];
  });
  check("an empty deck costs 1 Proof, not 3", move(dry, 0, { t: "end" }).players[0].proof === dry.players[0].proof + 1);
}

{
  // The Road Trip: every stop's deck is legal, its twist sets the table, and a game there finishes.
  const { STOPS, stopDeck, applyTwist } = await import("../src/lib/sightings/campaign");
  check("8 stops, every rival deck legal", STOPS.length === 8 && STOPS.every((s) => deckProblem3(stopDeck(s.id)) === null), STOPS.map((s) => deckProblem3(stopDeck(s.id))));
  const last = STOPS[7]!;
  let r = 5;
  const rnd = () => ((r = (r * 16807) % 2147483647) - 1) / 2147483646;
  let g = applyTwist(newSightings(["a", "b"], [STARTERS[0]!.cards, stopDeck(last.id)], 9), last.twist);
  check("the twist: their Haunts and head start", g.haunts.join() === last.twist.haunts!.join() && g.players[1].proof === 2);
  g = applySightings(g, 0, { t: "keep" });
  g = applySightings(g, 1, { t: "keep" });
  for (let n = 0; n < 2000 && g.phase !== "over"; n++) g = applySightings(g, g.active, aiMove(g, g.active, "ranger", rnd));
  check("…and a game there finishes", g.phase === "over");
}

{
  // The daily puzzle: the same for everyone on a day, winnable this turn, not in one move.
  const { dailyPuzzle, solve } = await import("../src/lib/sightings/puzzle");
  const { reportFor } = await import("../src/lib/sightings/report");
  const day = new Date(2026, 11, 20);
  const a = dailyPuzzle(day), b = dailyPuzzle(day);
  check("a day's puzzle is the same every time", JSON.stringify(a.game) === JSON.stringify(b.game));
  let g = a.game;
  for (const m of solve(g, a.par, { n: 20000 }) ?? []) g = applySightings(g, 0, m);
  check("…it can be won this turn, in its par", g.phase === "over" && g.winner === 0 && a.par >= 2, a.par);
  const r = reportFor(day);
  const t = newSightings(["a", "b"], [STARTERS[0]!.cards, STARTERS[1]!.cards], 3, 12, { report: { week: r.week, sky: r.sky } });
  check("a field report sets the week's Sky", t.sky === r.sky && t.report?.sky === r.sky);
}

{
  // A cryptid you caught in the Hunt plays with +1 Grit.
  const g = table((g) => {
    g.players[0].slots[2] = cryptid("mothman");
    g.players[1].slots[2] = cryptid("mothman");
    g.players[0].caught = ["mothman"];
    g.clock = "day";
  });
  check("caught in the Hunt: +1 Grit, yours only", gritNow(g, g.players[0].slots[2] as never) === gritNow(g, g.players[1].slots[2] as never) + 1);
}

{
  // Deck codes round-trip every starter and rival deck; a replay rebuilds the game from its tape.
  const { deckCode, fromDeckCode } = await import("../src/lib/sightings/deck-code");
  const { RIVAL_DECKS } = await import("../src/lib/sightings/rival-decks");
  const decks = [...STARTERS, ...RIVAL_DECKS].map((d) => d.cards);
  check("deck codes round-trip", decks.every((d) => JSON.stringify((fromDeckCode(deckCode(d)) as { cards: string[] }).cards.sort()) === JSON.stringify([...d].sort())));
  const { taped } = await import("../src/lib/sightings/rules");
  let r = 21;
  const rnd = () => ((r = (r * 16807) % 2147483647) - 1) / 2147483646;
  let g = newSightings(["a", "b"], [STARTERS[0]!.cards, STARTERS[1]!.cards], 4);
  for (let n = 0; n < 2000 && g.phase !== "over"; n++) {
    const side = g.phase === "opening" ? (g.players[0].ready ? 1 : 0) : g.active;
    const m = g.phase === "opening" ? ({ t: "keep" } as const) : aiMove(g, side, "ranger", rnd);
    g = taped(g, side, m, applySightings(g, side, m));
  }
  let h = g.tape!.start;
  for (const [side, m] of g.tape!.moves) h = applySightings(h, side, m);
  check("a replay from the tape ends just like the game", h.phase === "over" && h.winner === g.winner && h.players[0].proof === g.players[0].proof && h.turn === g.turn);
  check("…and the tape is hidden until the game's over", viewSightings(g, "a").tape !== undefined && viewSightings({ ...g, phase: "play" }, "a").tape === undefined);
}

{
  // Dec 18: Debunk, Unreliable Witness, Skeptic's Report, Retraction.
  const { nearCase } = await import("../src/lib/sightings/rules");
  const ev = (g: Sightings, side: Side, photo: number, footprint: number, witness: number) => {
    g.players[side].ev = { photo, footprint, witness };
    g.players[side].proof = photo + footprint + witness;
  };
  let g = table((g) => (g.players[1].slots[1] = rumor("bessie")));
  let u = give(g, 0, "debunk");
  const looked = move(g, 0, { t: "play", uid: u, target: { side: 1, slot: 1 } });
  check("Debunk on a Rumor you haven't seen: you look at it instead", looked.players[1].slots[1]?.kind === "rumor" && looked.players[0].seen.includes((g.players[1].slots[1] as Extract<Slot, { kind: "rumor" }>).inst.uid));
  g.players[0].seen.push((g.players[1].slots[1] as Extract<Slot, { kind: "rumor" }>).inst.uid);
  g = move(g, 0, { t: "play", uid: u, target: { side: 1, slot: 1 } });
  check("…then it's discarded before it can be Confirmed", g.players[1].slots[1] === null && g.players[1].discard.some((x) => x.card === "bessie"));

  g = table((g) => ev(g, 1, 2, 1, 0));
  u = give(g, 0, "unreliable-witness");
  throws("Unreliable Witness needs a Witness to take", () => move(g, 0, { t: "play", uid: u }));
  g = table((g) => ev(g, 1, 2, 0, 1));
  u = give(g, 0, "unreliable-witness");
  g = move(g, 0, { t: "play", uid: u });
  check("Unreliable Witness takes their Witness, not a Photo", g.players[1].ev!.witness === 0 && g.players[1].ev!.photo === 2 && g.players[1].proof === 2);

  g = table((g) => ev(g, 1, 1, 2, 0));
  u = give(g, 0, "skeptics-report");
  g = move(g, 0, { t: "play", uid: u });
  check("Skeptic's Report: they lose a Photo first", g.players[1].proof === 2 && g.players[1].ev!.photo === 0 && g.players[1].ev!.footprint === 2);

  g = table((g) => ev(g, 1, 3, 0, 0));
  check("3 Photos isn't 1 from a case", !nearCase(g.players[1]));
  u = give(g, 0, "retraction");
  throws("Retraction can't be played early", () => move(g, 0, { t: "play", uid: u }));
  g = table((g) => ev(g, 1, 3, 1, 0));
  check("4 Proof of two kinds is 1 from a case", nearCase(g.players[1]));
  u = give(g, 0, "retraction");
  g = move(g, 0, { t: "play", uid: u });
  check("Retraction: 2 Proof gone, Photos first", g.players[1].proof === 2 && g.players[1].ev!.photo === 1 && g.players[1].ev!.footprint === 1 && g.phase !== "over");
  g = table((g) => ev(g, 1, 2, 1, 0));
  check("2 Photos and a Footprint: a Witness would close the case file, so that's 1 from a case", nearCase(g.players[1]));
}

{
  // Dec 18 gap fillers: Witness cards, Haunt cards, Hoax Hunter, Bluebird Day, the rare Hoaxes, strays, more Haunts.
  const sightNow = (g: Sightings) => {
    g.players[0].slots[0] = cryptid("black-dog");
    return move(g, 0, { t: "prowl", slot: 0 });
  };
  let g = table();
  let u = give(g, 0, "sheriffs-deputy");
  throws("Sheriff's Deputy needs a Sighting this turn", () => move(g, 0, { t: "play", uid: u }));
  g = sightNow(g);
  check("…a Sighting is a Photo", g.players[0].ev?.photo === 1);
  g = move(g, 0, { t: "play", uid: u });
  check("…then the Deputy is a Witness", g.players[0].ev?.witness === 1 && g.players[0].proof === 2);
  const u2 = give(g, 0, "local-reporter");
  throws("…and only one Witness card a turn", () => move(g, 0, { t: "play", uid: u2 }));

  g = table();
  g = sightNow(g);
  u = give(g, 0, "night-shift-trucker");
  throws("Night-Shift Trucker needs it to be Night", () => move(g, 0, { t: "play", uid: u }));
  g.clock = "night";
  g = move(g, 0, { t: "play", uid: u });
  check("…at Night it's a Witness", g.players[0].ev?.witness === 1);

  g = table((g) => (g.players[0].slots[2] = cryptid("black-dog")));
  u = give(g, 0, "old-timer");
  check("Old-Timer: Black Dog likes the Park", g.haunts[2] === "park");
  g = move(g, 0, { t: "play", uid: u });
  check("…so it's a Witness", g.players[0].ev?.witness === 1);

  g = table();
  u = give(g, 0, "flash-flood");
  g = move(g, 0, { t: "play", uid: u, target: { side: 0, slot: 2 } });
  check("Flash Flood: the Park is a Water's Edge now", g.haunts[2] === "water");
  u = give(g, 0, "flash-flood");
  throws("…not twice", () => move(g, 0, { t: "play", uid: u, target: { side: 0, slot: 2 } }));

  g = table((g) => {
    g.players[1].slots[0] = rumor("guy-in-a-suit");
    g.players[1].slots[1] = rumor("bessie");
  });
  u = give(g, 0, "hoax-hunter");
  g = move(g, 0, { t: "play", uid: u });
  check("Hoax Hunter: the Hoax is discarded, the cryptid Rumor stays but is seen", g.players[1].slots[0] === null && g.players[1].slots[1]?.kind === "rumor" && g.players[0].seen.length === 1);

  g = table((g) => (g.players[0].slots[0] = cryptid("black-dog", { wounds: 1 })));
  u = give(g, 0, "bluebird-day");
  g = move(g, 0, { t: "play", uid: u });
  check("Bluebird Day: Clear, and a Wound heals", g.sky === "clear" && slot(g, 0, 0)!.wounds === 0);

  g = table((g) => {
    g.players[0].slots[0] = cryptid("black-dog");
    g.players[0].ev = { photo: 2, footprint: 0, witness: 0 };
    g.players[0].proof = 2;
    g.players[1].slots[0] = rumor("viral-video");
  });
  const handB = g.players[1].hand.length;
  g = move(g, 0, { t: "prowl", slot: 0 });
  check("Viral Video: the one who Prowled into it loses a Photo, the owner draws", g.players[0].proof === 1 && g.players[1].hand.length === handB + 1);

  g = table((g) => {
    g.players[0].slots[0] = cryptid("black-dog");
    g.players[0].slots[1] = cryptid("grave-hound");
    g.players[1].slots[0] = rumor("costume-contest");
  });
  g = move(g, 0, { t: "prowl", slot: 0 });
  check("Costume Contest: every enemy cryptid takes a Wound", slot(g, 0, 0)!.wounds >= 1 && slot(g, 0, 1)!.wounds === 1);

  const { CARD_BY_ID, CARDS: ALL } = await import("../src/lib/sightings/cards");
  check("strays: Bigfoot on the Big Island is from Hawaii", (CARD_BY_ID.get("bigfoot-big-island") as CryptidCard).states[0] === "HI");
  check("Mothman likes the Footbridge now (the Silver Bridge)", (CARD_BY_ID.get("mothman") as CryptidCard).habitats.includes("bridge"));
  const { CATALOG } = await import("../src/lib/cryptid-catalog");
  check("…but the Hunt's catalog keeps its own habitats", !CATALOG.find((c) => c.id === "mothman")!.habitats.includes("bridge"));
  check("card numbers are 1 to N, no gaps", ALL.map((c) => c.no).sort((a, b) => a - b).every((n, i) => n === i + 1), ALL.length);
}

console.log(fails ? `\n${fails} FAILED` : "\nall passed");
process.exit(fails ? 1 : 0);
