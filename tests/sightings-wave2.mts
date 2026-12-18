// SIGHTINGS, the second wave: tiers, perks and the new abilities, each on a set-up table; then whole
// games with decks drawn from the full set. Run: npx tsx --tsconfig tsconfig.json tests/sightings-wave2.mts < /dev/null
import { aiTurn } from "../src/lib/sightings/ai";
import { CARDS, STARTERS, cardOf, variantOf, type Ability, type CryptidCard, type Perk } from "../src/lib/sightings/cards";
import { rollPack } from "../src/lib/sightings/collection";
import { counterStock } from "../src/lib/sightings/market-prices";
import { applySightings, gritNow, legalMoves, newSightings, powerOf, RuleError, type Move, type Side, type Sightings, type Slot } from "../src/lib/sightings/rules";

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

// ---------------------------------------------------------------- the set

{
  const tiers: Record<string, number> = {};
  for (const c of cryptids) tiers[c.rarity] = (tiers[c.rarity] ?? 0) + 1;
  check("all five tiers have cards", ["common", "uncommon", "rare", "ultra", "legendary"].every((t) => (tiers[t] ?? 0) > 5), tiers);
  let t = 12345;
  const rand = () => {
    t = (t + 0x6d2b79f5) >>> 0;
    let x = Math.imul(t ^ (t >>> 15), t | 1);
    x ^= x + Math.imul(x ^ (x >>> 7), x | 61);
    return ((x ^ (x >>> 14)) >>> 0) / 4294967296;
  };
  const pulls = Array.from({ length: 400 }, () => rollPack(rand)).flat();
  const tierOf = (id: string) => cardOf(id).rarity;
  const packsOf = Array.from({ length: pulls.length / 5 }, (_, i) => pulls.slice(i * 5, i * 5 + 5).map(tierOf));
  // The rare slot: whatever isn't one of the 3 Commons and the Uncommon.
  const top = packsOf.map((p) => p.find((t) => t !== "common" && t !== "uncommon") ?? "rare");
  const share = (t: string) => top.filter((x) => x === t).length / top.length;
  check("the rare slot: mostly Rare, some Ultra Rare, a few Legendary", share("rare") > 0.5 && share("ultra") > 0.15 && share("legendary") > 0.04 && share("legendary") < 0.17, { rare: share("rare"), ultra: share("ultra"), legendary: share("legendary") });
  // (A field variant can come instead of the Uncommon, at its card's tier.)
  check("packs: 3 Commons, an Uncommon (or a field variant) and a rarer card", Array.from({ length: pulls.length / 5 }, (_, i) => pulls.slice(i * 5, i * 5 + 5)).every((p) => {
    const plain = p.filter((id) => !(cardOf(id).type === "cryptid" && (cardOf(id) as CryptidCard).of));
    return plain.filter((id) => tierOf(id) === "common").length >= 3 && (plain.length === 4 || plain.filter((id) => tierOf(id) === "uncommon").length >= 1);
  }));
  const variants = pulls.filter((id) => variantOf(id));
  const vShare = variants.length / pulls.length;
  check("about 5% of cards come out a variant", vShare > 0.035 && vShare < 0.065, vShare);
  check("Night Vision only on cryptids", variants.filter((id) => variantOf(id) === "nightvision").every((id) => cardOf(id).type === "cryptid"));
  check("variants are turned last", packsOf.length > 0 && Array.from({ length: pulls.length / 5 }, (_, i) => pulls.slice(i * 5, i * 5 + 5)).every((p) => p.findIndex((id) => variantOf(id)) === -1 || p.slice(p.findIndex((id) => variantOf(id))).every((id) => variantOf(id))));
}

// ---------------------------------------------------------------- perks

{
  const hide = withPerk("thickHide");
  const g = table((g) => (g.players[1].slots[0] = cryptid(hide.id)));
  const g2 = move(g, 0, { t: "play", uid: give(g, 0, "thermal-camera"), target: { side: 1, slot: 0 } });
  check("Thick Hide: Gear deals 1 less", slot(g2, 1, 0)?.wounds === 1, slot(g2, 1, 0));
}
{
  const el = withPerk("element");
  const g = table((g) => {
    g.players[0].slots[0] = cryptid(el.id);
    g.clock = el.hour!;
  });
  check("In Its Element: +1 Grit at its hour", gritNow(g, slot(g, 0, 0)!) === el.grit + 1 + (el.hour === "night" ? 1 : 0));
  g.clock = el.hour === "day" ? "night" : "day";
  check("…and not out of it", gritNow(g, slot(g, 0, 0)!) === el.grit);
}
{
  const ww = withPerk("weatherwise");
  const g = table((g) => {
    g.players[0].slots[0] = cryptid(ww.id);
    g.sky = ww.sky!;
  });
  check("Weatherwise: +1 Grit in its weather", gritNow(g, slot(g, 0, 0)!) === ww.grit + 1);
}
{
  const ls = withPerk("lightSleeper");
  const g = move(table((g) => {
    g.players[0].slots[0] = cryptid(ls.id);
    g.players[1].slots[0] = rumor(plain.id);
  }), 0, { t: "prowl", slot: 0 });
  check("Light Sleeper: an Ambush deals it nothing", slot(g, 0, 0)?.wounds === 0, slot(g, 0, 0));
}
{
  const ll = withPerk("localLegend");
  const g = table((g) => {
    g.players[0].lure = ll.cost - 1;
    g.players[0].bait = 1;
  });
  const g2 = move(g, 0, { t: "lure", uid: give(g, 0, ll.id), slot: 2 });
  check("Local Legend: 1 less after Bait", g2.players[0].lure === 0 && !!slot(g2, 0, 2));
  const h = table((g) => (g.players[0].lure = ll.cost - 1));
  throws("…full price without Bait", () => move(h, 0, { t: "lure", uid: give(h, 0, ll.id), slot: 2 }));
}
{
  const tr = withPerk("tracker");
  const g = move(table((g) => {
    g.players[0].slots[0] = cryptid(tr.id);
    g.players[1].slots[2] = rumor(plain.id);
  }), 0, { t: "roam", slot: 0, to: 2 });
  check("Tracker: Roaming, it looks at the Rumor at its new Haunt", g.players[0].seen.includes(g.players[1].slots[2]!.inst.uid));
}
{
  const sc = withPerk("scavenger");
  const g = table((g) => {
    g.players[1].slots[0] = cryptid(sc.id, { wounds: 1 });
    g.players[0].slots[0] = cryptid(plain.id);
  });
  // Scare the plain one off with a Thermal Camera from the other side.
  g.active = 1;
  g.players[1].lure = 6;
  slot(g, 0, 0)!.wounds = plain.grit - 1;
  const g2 = move(g, 1, { t: "play", uid: give(g, 1, "thermal-camera"), target: { side: 0, slot: 0 } });
  check("Scavenger: a cryptid Scared Off at its Haunt washes a Wound off it", !slot(g2, 0, 0) && slot(g2, 1, 0)?.wounds === 0, slot(g2, 1, 0));
}
{
  const st = withPerk("stubborn");
  const g = table((g) => (g.players[1].slots[0] = cryptid(st.id)));
  throws("Stubborn: High Wind can't move it", () => move(g, 0, { t: "play", uid: give(g, 0, "high-wind"), target: { side: 1, slot: 0 }, to: 1 }));
  const h = move(table((g) => {
    g.players[0].slots[0] = cryptid(st.id);
    g.players[1].slots[0] = rumor("decoy-call");
  }), 0, { t: "prowl", slot: 0 });
  check("Stubborn: a Decoy Call can't send it back", !!slot(h, 0, 0));
}
{
  const shy = withPerk("shy");
  const hell = cryptids.find((c) => c.ability === "hellfire")!;
  const g = table((g) => (g.players[1].slots[0] = cryptid(shy.id)));
  const g2 = move(g, 0, { t: "lure", uid: give(g, 0, hell.id), slot: 1, target: { side: 1, slot: 0 } });
  check("Shy: Hellfire can't pick it", slot(g2, 1, 0)?.wounds === 0);
}
{
  const lk = withPerk("lookout");
  const g = table((g) => {
    g.players[1].slots[0] = cryptid(lk.id);
    g.players[1].slots[1] = rumor(plain.id);
  });
  throws("Lookout: a Trail Camera can't look at a Rumor next to it", () => move(g, 0, { t: "play", uid: give(g, 0, "trail-camera"), target: { side: 1, slot: 1 } }));
}

// ---------------------------------------------------------------- Rare abilities

{
  const c = withAbility("lunge");
  const g = table((g) => (g.players[1].slots[0] = cryptid(plain.id)));
  const g2 = move(g, 0, { t: "lure", uid: give(g, 0, c.id), slot: 0 });
  check("Lunge: 1 Wound to the enemy at its Haunt", slot(g2, 1, 0)?.wounds === 1);
}
{
  const c = withAbility("lureSong");
  const g = table();
  const g2 = move(g, 0, { t: "lure", uid: give(g, 0, c.id), slot: 2 });
  check("Lure Song: +1 Lure", g2.players[0].lure === 6 - c.cost + 1);
}
{
  const c = withAbility("undertow");
  const g = move(table((g) => {
    g.players[0].slots[0] = cryptid(plainBiped.id);
    g.players[1].slots[0] = rumor(c.id);
  }), 0, { t: "prowl", slot: 0 });
  const me = slot(g, 0, 0);
  check("Undertow: the cryptid it Ambushes is Stuck", !me || me.stuck, me);
}
{
  const c = withAbility("snatch");
  const g = table((g) => {
    g.players[0].slots[0] = cryptid(c.id);
    g.players[1].slots[0] = cryptid(weak.id, { wounds: weak.grit - 1 });
    g.players[1].hand = [inst("binoculars"), inst("rain")];
  });
  const g2 = move(g, 0, { t: "prowl", slot: 0 });
  check("Snatch: Scaring one off, the rival discards a card", g2.players[1].hand.length === 1, g2.players[1].hand);
}
{
  const c = withAbility("haunting");
  const g = table((g) => {
    g.players[1].slots[0] = cryptid(c.id, { wounds: 99 });
  });
  g.players[1].slots[0] = cryptid(c.id);
  slot(g, 1, 0)!.wounds = gritNow(g, slot(g, 1, 0)!) - 1;
  const g2 = move(g, 0, { t: "play", uid: give(g, 0, "thermal-camera"), target: { side: 1, slot: 0 } });
  check("Haunting: Scared Off, it stays as a Rumor", g2.players[1].slots[0]?.kind === "rumor", g2.players[1].slots[0]);
}
{
  const c = withAbility("pounce");
  const home = c.habitats[0]!;
  const g = table((g) => {
    g.haunts = [home, home === "water" ? "woods" : "water", "park"];
    g.players[0].slots[0] = cryptid(c.id, { fresh: true });
    g.players[0].slots[1] = cryptid(c.id, { fresh: true });
  });
  const g2 = move(g, 0, { t: "prowl", slot: 0 });
  check("Pounce: it acts the turn it arrives, at its habitat", g2.players[0].proof === 1);
  if (!c.habitats.includes(g.haunts[1]!)) throws("…but not away from it", () => move(g, 0, { t: "prowl", slot: 1 }));
}

// ---------------------------------------------------------------- Ultra Rare abilities

{
  const c = withAbility("stampede");
  const g = table((g) => {
    g.players[0].slots[0] = cryptid(c.id);
    g.players[1].slots[0] = cryptid(weak.id, { wounds: weak.grit - 1 });
  });
  const g2 = move(g, 0, { t: "prowl", slot: 0 });
  check("Stampede: after Scaring one off, it can act again", !slot(g2, 0, 0)?.spent && !slot(g2, 1, 0));
  const g3 = move(g2, 0, { t: "prowl", slot: 0 });
  check("…and makes a Sighting with it", g3.players[0].proof >= 1);
}
{
  const c = withAbility("mend");
  let g = table((g) => {
    g.players[1].slots[0] = cryptid(c.id, { wounds: 1 });
    g.players[1].slots[1] = cryptid(plain.id, { wounds: 2 });
  });
  g = move(g, 0, { t: "end" });
  check("Mend: a Wound washes off each of yours at the start of your turn", slot(g, 1, 0)?.wounds === 0 && slot(g, 1, 1)?.wounds === 1);
}
{
  const c = withAbility("ward");
  const g = table((g) => {
    g.players[1].slots[0] = cryptid(c.id);
    g.players[1].slots[1] = cryptid(plain.id);
    g.players[1].slots[2] = cryptid(plainBiped.id);
  });
  throws("Ward: Gear can't target the one next to it", () => move(g, 0, { t: "play", uid: give(g, 0, "thermal-camera"), target: { side: 1, slot: 1 } }));
  const g2 = move(g, 0, { t: "play", uid: give(g, 0, "thermal-camera"), target: { side: 1, slot: 2 } });
  check("…but can two Haunts away", (slot(g2, 1, 2)?.wounds ?? 9) >= 1 || !slot(g2, 1, 2));
}
{
  const c = withAbility("panic");
  const g = table((g) => {
    g.players[1].slots[0] = rumor("guy-in-a-suit");
    g.players[1].slots[1] = rumor(plain.id);
    g.players[1].slots[2] = rumor("fake-footprints");
  });
  const g2 = move(g, 0, { t: "lure", uid: give(g, 0, c.id), slot: 0 });
  check("Panic: a Hoax next to it is discarded", !g2.players[1].slots[0]);
  check("…a cryptid Rumor next to it is looked at", g2.players[0].seen.includes(g2.players[1].slots[1]!.inst.uid));
  check("…and one two Haunts away is left alone", g2.players[1].slots[2]?.kind === "rumor");
}
{
  const c = withAbility("callWild");
  const g = table((g) => (g.players[0].deck = [inst("binoculars"), inst(cryptids.find((x) => x.body === c.body && x.id !== c.id)!.id), inst("rain")]));
  const g2 = move(g, 0, { t: "lure", uid: give(g, 0, c.id), slot: 0 });
  check("Call of the Wild: a cryptid with its body comes to hand", g2.players[0].hand.some((x) => CARDS.find((k) => k.id === x.card)?.type === "cryptid"));
}
{
  const c = withAbility("eclipse");
  const g = table();
  const g3 = move(g, 0, { t: "lure", uid: give(g, 0, c.id), slot: 0 });
  check("Eclipse: the Clock moves to Night", g3.clock === "night");
}

// ---------------------------------------------------------------- the new Legendaries

const L = (id: string) => cryptids.find((c) => c.id === id)!;
{
  const g = table((g) => {
    g.players[1].slots[1] = cryptid("gumberoo");
    g.players[0].slots[1] = cryptid(plain.id);
  });
  const g2 = move(g, 0, { t: "play", uid: give(g, 0, "thermal-camera"), target: { side: 1, slot: 1 } });
  check("Gumberoo: Gear bounces off onto the cryptid across from it", slot(g2, 1, 1)?.wounds === 0 && slot(g2, 0, 1)?.wounds === 2);
}
{
  const g = table((g) => {
    g.players[1].slots[0] = cryptid("wood-devils");
    g.players[0].slots[0] = cryptid(plain.id);
  });
  throws("Wood Devils: nothing Prowls into it at the Trailhead", () => move(g, 0, { t: "prowl", slot: 0 }));
  check("…and the move isn't offered", !legalMoves(g, 0).some((m) => m.t === "prowl" && m.slot === 0));
}
{
  const g = move(table((g) => (g.players[0].slots[0] = cryptid("colossal-claude"))), 0, { t: "prowl", slot: 0, at: 1 });
  check("Colossal Claude: Prowls into the next Haunt", g.players[0].proof === 1);
  throws("…but not two over", () => move(table((g) => (g.players[0].slots[0] = cryptid("colossal-claude"))), 0, { t: "prowl", slot: 0, at: 2 }));
}
{
  const g = table((g) => (g.players[0].discard = [inst(plain.id), inst("rain")]));
  const g2 = move(g, 0, { t: "lure", uid: give(g, 0, "utah-lake-monster"), slot: 0 });
  check("Utah Lake Monster: a cryptid from the discard pile comes back as a Rumor", g2.players[0].slots.some((s) => s?.kind === "rumor" && s.inst.card === plain.id));
}
{
  const g = move(table((g) => {
    g.players[0].slots[0] = cryptid(plainBiped.id);
    g.players[1].slots[0] = cryptid("pigman-of-vermont");
  }), 0, { t: "prowl", slot: 0 });
  const me = slot(g, 0, 0);
  check("Pigman of Vermont: a cryptid that Clashes with it is Stuck", !me || me.stuck);
}
{
  const g = table((g) => (g.players[1].slots[0] = cryptid(plain.id, { wounds: plain.grit - 2 })));
  const g2 = move(g, 0, { t: "lure", uid: give(g, 0, "big-sky-antler-hawk"), slot: 1, target: { side: 1, slot: 0 } });
  check("Big Sky Antler Hawk: Talons Scare Off a worn-down cryptid", !slot(g2, 1, 0));
}
{
  const g = move(table((g) => {
    g.players[0].slots[0] = cryptid(plain.id);
    g.players[1].slots[0] = cryptid("the-associate");
  }), 0, { t: "prowl", slot: 0 });
  check("The Associate: already in the next aisle", !slot(g, 1, 0) && g.players[1].slots.some((s) => s?.kind === "cryptid" && s.inst.card === "the-associate") && g.players[0].proof === 0);
}
{
  const g = table((g) => {
    g.players[1].slots[0] = cryptid("the-registrar");
    g.players[0].lure = 2;
  });
  throws("The Registrar: Gear costs 1 more", () => move(g, 0, { t: "play", uid: give(g, 0, "binoculars") }));
}
{
  const g = move(table((g) => {
    g.players[0].slots[1] = cryptid(plain.id);
    g.players[1].slots[1] = rumor("bozho");
  }), 0, { t: "prowl", slot: 1 });
  check("Bozho: tips the canoe, back to the hand", !slot(g, 0, 1) && g.players[0].hand.some((x) => x.card === plain.id));
}
{
  const g = move(table((g) => (g.players[0].slots[0] = cryptid("i-80-road-coyote"))), 0, { t: "prowl", slot: 0, at: 2 });
  check("I-80 Road Coyote: any Haunt, and a Lure for the Sighting", g.players[0].proof === 1 && g.players[0].lure === 7);
}
// ---------------------------------------------------------------- the Sacred cards

{
  const g = table();
  const g2 = move(g, 0, { t: "lure", uid: give(g, 0, "kushtaka"), slot: 0 });
  check("Kushtaka: the Sky becomes Fog", g2.sky === "fog");
  g2.active = 1;
  g2.players[1].slots[0] = cryptid(plain.id);
  throws("…and in the Fog nothing can Prowl into it", () => move(g2, 1, { t: "prowl", slot: 0 }));
}
{
  const g = move(table((g) => {
    g.players[0].slots[1] = cryptid(plain.id);
    g.players[1].slots[1] = rumor("tizheruk");
  }), 0, { t: "prowl", slot: 1 });
  check("Tizheruk: its Ambush Scares Off what it hits", !slot(g, 0, 1));
}
{
  const g = move(table((g) => {
    g.players[0].slots[0] = cryptid("skinwalker");
    g.players[1].slots[0] = cryptid(weak.id, { wounds: weak.grit - 1 });
  }), 0, { t: "prowl", slot: 0 });
  check("Skinwalker: what it Scares Off goes into your hand", g.players[0].hand.some((x) => x.card === weak.id));
}
{
  const g = table((g) => {
    g.players[0].slots[1] = cryptid("tahquitz");
    g.players[1].slots[0] = cryptid(plain.id);
  });
  const g2 = table((g) => (g.players[1].slots[0] = cryptid(plain.id)));
  check("Tahquitz: −2 Power to enemies next to it", powerOf(g, 1, 0) === Math.max(0, powerOf(g2, 1, 0) - 2));
}
{
  const g = table((g) => {
    g.players[1].slots[0] = cryptid(plain.id);
    g.players[1].slots[2] = cryptid(plainBiped.id);
  });
  const g2 = move(g, 0, { t: "lure", uid: give(g, 0, "thunderbird"), slot: 1 });
  check("Thunderbird: Storm, and 1 Wound on each enemy", g2.sky === "storm" && slot(g2, 1, 0)?.wounds === 1 && slot(g2, 1, 2)?.wounds === 1);
}
{
  let g = table((g) => {
    g.players[1].slots[0] = cryptid("menehune");
    g.players[1].deck = [inst("rain"), inst("binoculars"), inst(plain.id), inst(plain.id), inst(plain.id), inst(plain.id)];
  });
  g = move(g, 0, { t: "end" });
  check("Menehune: by morning, Rumors in the empty slots", g.players[1].slots[1]?.kind === "rumor" && g.players[1].slots[2]?.kind === "rumor");
}
{
  const g = table((g) => {
    g.players[1].slots[1] = cryptid("moo");
    g.players[1].slots[0] = cryptid(plain.id, { wounds: plain.grit - 1 });
  });
  const g2 = move(g, 0, { t: "play", uid: give(g, 0, "thermal-camera"), target: { side: 1, slot: 0 } });
  check("Mo'o: the one next to it stops 1 Wound short", slot(g2, 1, 0)?.wounds === plain.grit - 1);
}
{
  let g = table((g) => {
    g.players[1].slots[0] = cryptid("nightmarchers");
    g.players[0].slots[0] = cryptid(plain.id);
    g.clock = "dusk";
  });
  g = move(g, 0, { t: "end" });
  check("Nightmarchers: at Night, 2 Wounds on each enemy", slot(g, 0, 0)?.wounds === 2);
}
{
  const g = move(table((g) => {
    g.players[0].slots[0] = cryptid("piasa-bird");
    g.players[1].slots[0] = cryptid(weak.id, { wounds: weak.grit - 1 });
  }), 0, { t: "prowl", slot: 0 });
  check("Piasa Bird: Scaring one off is a Proof", g.players[0].proof === 1);
  const again = structuredClone(g);
  again.players[0].slots[0]!.kind === "cryptid" && ((again.players[0].slots[0] as { spent: boolean }).spent = false);
  again.players[1].slots[0] = cryptid(weak.id, { wounds: weak.grit - 1 });
  const g3 = move(again, 0, { t: "prowl", slot: 0 });
  // The second Scare Off still leaves tracks (every second one is a Footprint), but no second painting.
  check("…but only once a game", g3.players[0].proof === 2 && g3.log.filter((l) => /Tracks left behind/.test(l.text)).length === 1, g3.players[0].proof);
}
{
  const g = table((g) => (g.players[1].hand = [inst("rain"), inst("binoculars"), inst("salt-line")]));
  const g2 = move(g, 0, { t: "lure", uid: give(g, 0, "pukwudgie"), slot: 0 });
  check("Pukwudgie: the rival discards 2 at random", g2.players[1].hand.length === 1);
}
{
  const g = move(table((g) => {
    g.players[0].slots[0] = cryptid("pukwudgie-of-indiana");
    g.players[1].slots[0] = rumor("guy-in-a-suit");
  }), 0, { t: "prowl", slot: 0 });
  check("Pukwudgie of Indiana: the Rumor's card comes to hand, and a Sighting", g.players[0].proof === 1 && g.players[0].hand.some((x) => x.card === "guy-in-a-suit") && slot(g, 0, 0)?.wounds === 0);
}
{
  const g = move(table((g) => {
    g.players[0].slots[0] = cryptid("wendigo");
    g.players[1].slots[0] = cryptid(weak.id, { wounds: weak.grit - 1 });
  }), 0, { t: "prowl", slot: 0 });
  check("Wendigo: fed, its Wounds wash off and it keeps +1 Power", slot(g, 0, 0)?.wounds === 0 && slot(g, 0, 0)?.fed === 1);
}
{
  const g = table((g) => {
    g.players[1].slots[0] = cryptid(plain.id);
    g.players[1].slots[1] = cryptid(plainBiped.id);
    g.players[1].slots[2] = cryptid(weak.id);
  });
  const g2 = move(g, 0, { t: "lure", uid: give(g, 0, "miniwashitu"), slot: 0 });
  check("Miniwashitu: the flood sends nearby cryptids back to hand", !slot(g2, 1, 0) && !slot(g2, 1, 1) && !!slot(g2, 1, 2));
}
{
  const g = table((g) => {
    g.players[1].slots[1] = cryptid("stick-people");
    g.players[0].slots[0] = cryptid(plain.id);
  });
  throws("Stick People: nothing Prowls into the slots next to them", () => move(g, 0, { t: "prowl", slot: 0 }));
}
{
  const g = move(table((g) => {
    g.players[0].slots[0] = cryptid(weak.id);
    g.players[1].slots[0] = cryptid("sasquatch");
  }), 0, { t: "prowl", slot: 0 });
  check("Sasq'ets: a weaker cryptid deals it nothing", slot(g, 1, 0)?.wounds === 0);
}
{
  const sacred = cryptids.filter((c) => c.rarity === "sacred");
  check("15 Sacred cards, one of each a deck", sacred.length === 15);
  let t2 = 99;
  const r2 = () => ((t2 = (t2 * 16807) % 2147483647) - 1) / 2147483646;
  const off = Array.from({ length: 2000 }, () => rollPack(r2, false)).flat();
  check("playing without them, packs never hold a Sacred card", off.every((id) => cardOf(id).rarity !== "sacred"));
  const on = Array.from({ length: 2000 }, () => rollPack(r2, true)).flat();
  const n = on.filter((id) => cardOf(id).rarity === "sacred").length;
  check("with them, about 1 pack in 50 holds one", n > 15 && n < 70, n);
}

check("the new Legendaries are Legendary", ["gumberoo", "wood-devils", "the-associate"].every((id) => L(id).rarity === "legendary"));

// ---------------------------------------------------------------- whole games from the full set

{
  let seed = 11;
  const rand = () => ((seed = (seed * 16807) % 2147483647) - 1) / 2147483646;
  const pool = cryptids;
  const others = CARDS.filter((c) => c.type !== "cryptid");
  const deck = () => {
    const out: string[] = [];
    while (out.length < 20) {
      const c = pool[Math.floor(rand() * pool.length)]!;
      const n = out.filter((x) => x === c.id).length;
      if (n < (c.rarity === "legendary" ? 1 : 2)) out.push(c.id);
    }
    while (out.length < 30) {
      const c = others[Math.floor(rand() * others.length)]!;
      if (out.filter((x) => x === c.id).length < 2) out.push(c.id);
    }
    return out;
  };
  let finished = 0;
  let errors = 0;
  const t0 = Date.now();
  for (let n = 0; n < 60; n++) {
    let g = newSightings([A, B], [deck(), deck()], 1000 + n);
    g = applySightings(g, 0, { t: "keep" });
    g = applySightings(g, 1, { t: "keep" });
    try {
      for (let turns = 0; turns < 120 && g.phase !== "over"; turns++) g = aiTurn(g, g.active, n % 2 ? "ranger" : "hermit", rand);
      if (g.phase === "over") finished++;
    } catch (err) {
      errors++;
      if (errors < 3) console.log(String(err).slice(0, 300));
    }
  }
  check("60 games with decks from the full set play out with no errors", errors === 0, { errors });
  check("…and nearly all finish", finished >= 55, { finished });
  console.log(`  (${Date.now() - t0} ms)`);
}
void powerOf;

console.log(fails ? `\n${fails} FAILED` : "\nall passed");
process.exit(fails ? 1 : 0);
