/**
 * Makes src/lib/sightings/cards-wave2.ts: a Sightings card for every Hunt cryptid that didn't have
 * one. The sacred figures get the Sacred tier (above Legendary); players can turn them off (prefs.ts).
 *
 * Each cryptid rolls its card tier once (a fixed seed, so it never changes), by its Hunt rarity;
 * the tier decides what the card gets (cards.ts, TIERS). Stats come from the stat budget, split by
 * body. Perks and abilities are spread across the cards that fit them, so each turns up about as
 * often as the others. The output is plain data: hand edits are fine after it's made.
 *
 *   npx tsx --tsconfig tsconfig.json scripts/gen-sightings-wave2.mts < /dev/null
 */
import { writeFileSync } from "node:fs";
import { CREATURES, type Creature } from "../src/lib/cryptids";
import { BASE_CARDS as CARDS, type Ability, type CryptidCard, type Hour, type Perk, type Sky, type Tier } from "../src/lib/sightings/cards";

function hash01(s: string) {
  let x = 2166136261;
  for (const ch of s) {
    x ^= ch.charCodeAt(0);
    x = Math.imul(x, 16777619);
  }
  return ((x >>> 0) % 100000) / 100000;
}

/** The odds of each card tier, by the cryptid's Hunt rarity. */
const ODDS: Record<Creature["tier"], [Tier, number][]> = {
  common: [["common", 0.7], ["uncommon", 0.22], ["rare", 0.06], ["ultra", 0.015], ["legendary", 0.005]],
  regional: [["common", 0.28], ["uncommon", 0.38], ["rare", 0.22], ["ultra", 0.09], ["legendary", 0.03]],
  legendary: [["ultra", 0.45], ["legendary", 0.55]],
};
function tierOf(c: Creature): Tier {
  if (c.sacred) return "sacred";
  const r = hash01(`tier|${c.id}`);
  let acc = 0;
  for (const [t, p] of ODDS[c.tier]) {
    acc += p;
    if (r < acc) return t;
  }
  return ODDS[c.tier].at(-1)![0];
}

const HOUR: Record<Creature["when"], Hour | null> = { any: null, day: "day", dusk: "dusk", evening: "night" };
const SKY: Record<string, Sky> = { fog: "fog", rain: "rain", "after rain": "rain", storm: "storm", snow: "snow", wind: "wind", "full moon": "moon", clear: "clear", "calm water": "clear" };

/** Cost range by tier. */
const COST: Record<Tier, [number, number]> = { common: [1, 3], uncommon: [2, 4], rare: [2, 5], ultra: [3, 6], legendary: [4, 6], sacred: [5, 6] };
/** Power + Grit for a cost, by tier (the budget; see tests/sightings-test.mts). */
const BUDGET: Record<Tier, (cost: number) => number> = {
  common: (c) => 2 * c + 1,
  uncommon: (c) => 2 * c,
  rare: (c) => 2 * c,
  ultra: (c) => 2 * c,
  legendary: (c) => 2 * c + 2,
  sacred: (c) => 2 * c + 3,
};
/** How much of the budget goes to Power, by body. */
const SHARE: Record<CryptidCard["body"], number> = { biped: 0.47, beast: 0.55, hound: 0.58, serpent: 0.45, winged: 0.55, small: 0.5, glow: 0.38, hopper: 0.5 };

type Fit = (c: Creature, card: Draft) => boolean;
type Draft = Omit<CryptidCard, "no"> & { tier: Tier };
const words = (c: Creature, re: RegExp) => re.test(`${c.name} ${c.legend}`.toLowerCase());

const PERK_FIT: Record<Perk, Fit> = {
  thickHide: (c, d) => d.body === "beast" || (d.body === "biped" && d.cost >= 3) || d.body === "serpent",
  element: (_c, d) => d.hour !== null,
  weatherwise: (_c, d) => !!d.sky,
  lightSleeper: (_c, d) => d.body === "small" || d.body === "glow" || d.body === "hopper" || d.body === "beast",
  localLegend: (_c, d) => d.states.length > 0,
  tracker: (_c, d) => d.body === "hound" || d.body === "winged" || d.body === "beast",
  scavenger: (c, d) => d.body === "hound" || d.body === "winged" || words(c, /buzzard|crow|vulture|scaveng|bone|grave/),
  stubborn: (_c, d) => d.body === "biped" || d.body === "serpent" || d.body === "beast",
  shy: (c, d) => d.body === "small" || d.body === "glow" || words(c, /shy|hides|hidden|unseen|vanish/),
  lookout: (c, d) => d.body === "winged" || d.body === "glow" || d.habitats.includes("high") || words(c, /watch|stare|eyes/),
};
const RARE: Partial<Record<Ability, Fit>> = {
  firstStrike: (_c, d) => d.body === "winged" || d.body === "hound",
  stuckHere: (c, d) => d.body !== "serpent" || words(c, /stare|gaze|eyes/),
  peek: (_c, d) => d.body !== "glow",
  burnBack: (c, d) => d.body === "biped" || d.body === "glow" || words(c, /fire|burn|grudge|reveng/),
  drain: (c, d) => d.body === "hound" || d.body === "beast" || words(c, /blood|drain|suck/),
  toll: (_c, d) => d.habitats.includes("bridge") || d.habitats.includes("ruins") || d.body === "biped",
  stench: (c, d) => d.body === "biped" || words(c, /smell|stench|stink|swamp|mud/),
  howl: (c, d) => d.body === "hound" || words(c, /howl|scream|shriek|wail/),
  swarm: (c, d) => d.body === "small" || words(c, /swarm|many|group|pack of/),
  tears: (_c, d) => d.body === "small" || d.body === "beast" || d.body === "glow",
  sightingDraw: (_c, d) => d.cost <= 3,
  arriveDraw: (_c, d) => d.body === "glow" || d.body === "small",
  lunge: (_c, d) => d.body === "beast" || d.body === "hound" || d.body === "biped",
  lureSong: (c, d) => d.body === "glow" || d.body === "winged" || words(c, /song|sing|lure|call|music|fiddle|piano/),
  undertow: (_c, d) => d.body === "serpent",
  snatch: (c, d) => d.body === "small" || d.body === "hound" || d.body === "winged" || words(c, /steal|thief|snatch|take/),
  haunting: (c, d) => d.body === "glow" || words(c, /ghost|haunt|spirit|phantom/),
  pounce: (_c, d) => d.body === "beast" || d.body === "hound" || d.body === "biped",
};
const ULTRA: Partial<Record<Ability, Fit>> = {
  curse: (_c, d) => d.body === "hound" || d.body === "biped",
  cameraShy: (c, d) => d.body === "biped" || d.body === "beast" || words(c, /camera|photo|film|video/),
  nightLights: (c, d) => d.body === "glow" || words(c, /light|glow|neon/),
  stampede: (_c, d) => d.body === "beast" || d.body === "biped" || d.body === "hound",
  mend: () => true,
  ward: (_c, d) => d.body !== "small",
  panic: (_c, d) => d.body === "glow" || d.body === "winged" || d.body === "small" || d.body === "serpent",
  callWild: () => true,
  eclipse: (_c, d) => d.hour === "night" || d.body === "winged",
};

/**
 * The sacred figures: a tier above Legendary, each with an ability of its own, written from the
 * figure's own story. A setting lets anyone play without them (prefs.ts): then nobody in their games
 * can use them.
 */
const SACRED: Record<string, { ability: Ability; abilityName: string; text: string }> = {
  kushtaka: { ability: "fogShape", abilityName: "Land Otter People", text: "When it arrives, set the Sky to Fog. While the Sky is Fog, enemy cryptids can't Prowl into it." },
  tizheruk: { ability: "fromDeep", abilityName: "From the Deep", text: "When it Ambushes, the cryptid it hits is Scared Off." },
  skinwalker: { ability: "darkPath", abilityName: "Dark Path", text: "When it Scares Off a cryptid in a Clash, that cryptid goes into your hand." },
  tahquitz: { ability: "peakSpirit", abilityName: "Spirit of the Peak", text: "Enemy cryptids at its Haunt and the Haunts next to it have −2 Power." },
  thunderbird: { ability: "thunderWings", abilityName: "Wings of Thunder", text: "When it arrives, set the Sky to Storm and deal 1 Wound to each enemy cryptid." },
  menehune: { ability: "byMorning", abilityName: "Built by Morning", text: "At the start of your turn, put the top card of your deck face-down as a Rumor in each of your empty slots." },
  moo: { ability: "guardian", abilityName: "Guardian of the Waters", text: "Your other cryptids at its Haunt and next to it can't be Scared Off: they stop 1 Wound short." },
  nightmarchers: { ability: "nightMarch", abilityName: "Night March", text: "At the start of your turn, if it's Night, deal 2 Wounds to each enemy cryptid." },
  "piasa-bird": { ability: "bluffPainting", abilityName: "Painted on the Bluffs", text: "The first time it Scares Off a cryptid in a Clash each game, gain 1 Proof." },
  pukwudgie: { ability: "trickster", abilityName: "Trickster", text: "When it arrives, your rival discards 2 random cards." },
  "pukwudgie-of-indiana": { ability: "moundKeeper", abilityName: "Keeper of the Mounds", text: "When it Prowls into a Rumor, that card goes into your hand and it's a Sighting." },
  wendigo: { ability: "hunger", abilityName: "Winter Hunger", text: "When it Scares Off a cryptid in a Clash, its Wounds wash off and it gets +1 Power for the rest of the game." },
  miniwashitu: { ability: "flood", abilityName: "The River Floods", text: "When it arrives, every other cryptid at its Haunt and next to it goes back to its owner's hand." },
  "stick-people": { ability: "astray", abilityName: "Led Astray", text: "Enemy cryptids can't Prowl into the slots next to it." },
  sasquatch: { ability: "giant", abilityName: "Giant of the Forest", text: "It takes no damage in Clashes from cryptids with less Power than it." },
};

/** The Legendary cards' own abilities (written for their legends). */
const SIGNATURE: Record<string, { ability: Ability; abilityName: string; text: string }> = {
  gumberoo: { ability: "bounce", abilityName: "Bounces Bullets", text: "Enemy Gear can't Wound it. The Wounds go to the enemy cryptid at its Haunt instead." },
  "wood-devils": { ability: "trees", abilityName: "Among the Trees", text: "At a Trailhead or Overlook, enemy cryptids can't Prowl into it." },
  "colossal-claude": { ability: "longNeck", abilityName: "Long Neck", text: "It can Prowl into the Haunts next to its own." },
  "utah-lake-monster": { ability: "settlers", abilityName: "Settlers' Tale", text: "When it arrives, put the newest cryptid in your discard pile face-down as a Rumor in an empty slot of yours." },
  "pigman-of-vermont": { ability: "washbowl", abilityName: "Devil's Washbowl", text: "A cryptid that Clashes with it and isn't Scared Off becomes Stuck." },
  "big-sky-antler-hawk": { ability: "talons", abilityName: "Talons", text: "When it arrives, Scare Off an enemy cryptid with 2 or less Grit left." },
  "the-associate": { ability: "nextAisle", abilityName: "Next Aisle", text: "Once a turn, when an enemy cryptid Prowls into it, it moves to an empty slot of yours first. No Clash, no Sighting." },
  "the-registrar": { ability: "denied", abilityName: "Form Denied", text: "Enemy Gear and Bait cost 1 more." },
  bozho: { ability: "tipCanoe", abilityName: "Tip the Canoe", text: "When it Ambushes, it sends the cryptid back to its owner's hand instead of Wounding it." },
  "i-80-road-coyote": { ability: "coast", abilityName: "Coast to Coast", text: "It can Prowl into any Haunt. When it makes a Sighting, gain 1 Lure." },
  "cascade-fog-elk": { ability: "fogWalker", abilityName: "Fog Walker", text: "When it arrives, set the Sky to Fog. You can Spread one more Rumor this turn." },
  "mri-moth": { ability: "scan", abilityName: "Full Scan", text: "When it arrives, look at every enemy Rumor." },
  "sanatorium-hill-hound": { ability: "rounds", abilityName: "Night Rounds", text: "At the start of your turn, if it's Night, 1 Wound washes off each of your cryptids." },
};

export const ABILITY_WORDS: Partial<Record<Ability, { name: string; text: string }>> = {
  firstStrike: { name: "Strike First", text: "When it Prowls into a Clash, it strikes first: if the other is Scared Off, it takes no damage." },
  stuckHere: { name: "Gaze", text: "When it arrives, the enemy cryptid at its Haunt becomes Stuck." },
  peek: { name: "Uncanny", text: "When it arrives, look at an enemy Rumor." },
  burnBack: { name: "Grudge", text: "When it's Scared Off in a Clash, deal 2 Wounds to the cryptid that did it." },
  drain: { name: "Drain", text: "When it Scares Off a cryptid in a Clash, its own Wounds wash off." },
  toll: { name: "Toll", text: "Enemy cryptids Prowling into its Haunt have −1 Power." },
  stench: { name: "Stench", text: "Cryptids in a Clash with it have −1 Power." },
  howl: { name: "Howl", text: "When it arrives, if it's Night, draw a card." },
  swarm: { name: "Swarm", text: "When it arrives, put the top card of your deck face-down as a Rumor in one of your empty slots." },
  tears: { name: "Tears", text: "When it's Scared Off, draw 2 cards." },
  sightingDraw: { name: "Word Gets Around", text: "When it makes a Sighting, draw a card." },
  arriveDraw: { name: "Ghost Story", text: "When it arrives, draw a card." },
  lunge: { name: "Lunge", text: "When it arrives, deal 1 Wound to the enemy cryptid at its Haunt." },
  lureSong: { name: "Lure Song", text: "When it arrives, gain 1 Lure." },
  undertow: { name: "Undertow", text: "When it Ambushes, the cryptid it hits becomes Stuck." },
  snatch: { name: "Snatch", text: "When it Scares Off a cryptid in a Clash, your rival discards a random card." },
  haunting: { name: "Haunting", text: "When it's Scared Off, it stays in its slot face-down as a Rumor." },
  pounce: { name: "Pounce", text: "It can act the turn it arrives, if it's at one of its habitats." },
  curse: { name: "The Curse", text: "When it's Scared Off, return it to your hand instead." },
  cameraShy: { name: "Camera-Shy", text: "Enemy Gear can't target it." },
  nightLights: { name: "Lights in the Dark", text: "At Night, your other cryptids have +1 Power." },
  stampede: { name: "Stampede", text: "Once a turn, after it Scares Off a cryptid in a Clash and stands, it can act again." },
  mend: { name: "Mend", text: "At the start of your turn, 1 Wound washes off each of your cryptids." },
  ward: { name: "Ward", text: "Enemy Gear can't target it or your cryptids next to it." },
  panic: { name: "Panic", text: "When it arrives, look at the enemy Rumors at its Haunt and next to it. Hoaxes among them are discarded." },
  callWild: { name: "Call of the Wild", text: "When it arrives, put a cryptid with its body from your deck into your hand. Shuffle your deck." },
  eclipse: { name: "Eclipse", text: "When it arrives, the Clock moves to Night." },
};

const used = new Set(CARDS.filter((c): c is CryptidCard => c.type === "cryptid").map((c) => c.art));
const fresh = CREATURES.filter((c) => !used.has(c.id));

const counts = new Map<string, number>();
function pickFrom<K extends string>(pool: Partial<Record<K, Fit>>, c: Creature, d: Draft, salt: string, avoid: string[] = []): K {
  const keys = Object.keys(pool) as K[];
  const fits = keys.filter((k) => !avoid.includes(k) && pool[k]!(c, d));
  const list = fits.length ? fits : keys.filter((k) => !avoid.includes(k));
  // The least used first, so each turns up about as often; ties by a fixed roll.
  list.sort((a, b) => (counts.get(a) ?? 0) - (counts.get(b) ?? 0) || hash01(`${salt}|${c.id}|${a}`) - hash01(`${salt}|${c.id}|${b}`));
  const k = list[0]!;
  counts.set(k, (counts.get(k) ?? 0) + 1);
  return k;
}

const out: Draft[] = [];
// By tier (Legendaries first), then the catalog's order.
// Sacred last, so the cards made before them keep their numbers and picks.
const ORDER: Tier[] = ["legendary", "ultra", "rare", "uncommon", "common", "sacred"];
const sorted = [...fresh].sort((a, b) => ORDER.indexOf(tierOf(a)) - ORDER.indexOf(tierOf(b)));
for (const c of sorted) {
  const tier = tierOf(c);
  const [lo, hi] = COST[tier];
  let cost = lo + Math.floor(hash01(`cost|${c.id}`) * (hi - lo + 1));
  if (c.body === "small" || c.body === "hopper") cost = Math.max(1, cost - 1);
  const total = BUDGET[tier](cost) - (tier === "common" && (c.body === "winged" || c.body === "hopper") ? 1 : 0);
  let power = Math.max(1, Math.round(total * SHARE[c.body]));
  let grit = total - power;
  if (grit < 1) {
    grit = 1;
    power = total - 1;
  }
  const sky = (c.weather ?? []).map((w) => SKY[w]).find(Boolean);
  const d: Draft = {
    id: c.id,
    art: c.id,
    name: c.name,
    rarity: tier,
    tier,
    type: "cryptid",
    body: c.body,
    cost,
    power,
    grit,
    hour: HOUR[c.when],
    habitats: c.habitats,
    states: c.states ?? (c.state ? [c.state] : []),
    ...(sky ? { sky } : {}),
  };
  if (tier === "uncommon" || tier === "ultra" || tier === "legendary" || tier === "sacred") d.perk = pickFrom(PERK_FIT, c, d, "perk");
  if (tier === "rare" || tier === "ultra") {
    const ability = pickFrom(tier === "rare" ? RARE : ULTRA, c, d, tier);
    d.ability = ability;
    d.abilityName = ABILITY_WORDS[ability]!.name;
    d.text = ABILITY_WORDS[ability]!.text;
  }
  if (tier === "sacred") Object.assign(d, SACRED[c.id] ?? (() => { throw new Error(`No sacred ability for ${c.name}`); })());
  if (tier === "legendary") {
    const sig = SIGNATURE[c.id];
    if (!sig) throw new Error(`No signature for ${c.name}`);
    Object.assign(d, sig);
  }
  // Cards of test-app cryptids are released to everyone, like the rest.
  out.push(d);
}

/** Balance changes from tests/sightings-balance.mts (the deck holding it won far more or less than half). */
const TUNE: Record<string, Partial<Pick<CryptidCard, "cost" | "power" | "grit">>> = {
  // Dec 17: 40.6% and 40.7% over 2,500 games.
  tripodero: { grit: 3 },
  "wolfman-of-defiance": { grit: 5 },
};
for (const d of out) Object.assign(d, TUNE[d.id] ?? {});

const lines = out.map((d, i) => {
  const { tier: _t, ...card } = d;
  return `  ${JSON.stringify({ ...card, no: 81 + i })},`;
});
writeFileSync(
  new URL("../src/lib/sightings/cards-wave2.ts", import.meta.url),
  `// Made by scripts/gen-sightings-wave2.mts: a card for every Hunt cryptid that had none (the sacred
// figures as Sacred cards, which players can turn off). Plain data: fine to edit by hand.
import type { CryptidCard } from "@/lib/sightings/cards";

export const WAVE2: CryptidCard[] = [
${lines.join("\n")}
];
`,
);
const tally: Record<string, number> = {};
for (const d of out) tally[d.tier] = (tally[d.tier] ?? 0) + 1;
console.log(out.length, tally);
console.log(Object.fromEntries([...counts].sort()));
