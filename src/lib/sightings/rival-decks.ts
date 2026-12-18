/**
 * The computer's own decks, beyond the two starters: each built around a kind of cryptid, with the
 * newest Gear, Weather, Hoaxes and Bait, so the computer shows off what each wave added. Built from
 * the set when the app loads (the same every time). No Sacred cards: anyone may play without them.
 */
import { CREATURES } from "@/lib/cryptids";
import { CARDS, type CryptidCard } from "@/lib/sightings/cards";

type Rival = { id: string; name: string; blurb: string; pick: (c: CryptidCard) => boolean; kit: string[] };

const origin = new Map(CREATURES.map((c) => [c.id, c.origin ?? ""]));
const RIVALS: Rival[] = [
  {
    id: "lake-monsters",
    name: "Lake Monsters",
    blurb: "Serpents in the fog, Diving and Ambushing.",
    pick: (c) => c.body === "serpent",
    kit: ["morning-mist", "morning-mist", "fog-rolls-in", "clam-chowder", "smoked-salmon", "rubber-mask", "rubber-mask", "tall-tale", "camera-drone", "drizzle"],
  },
  {
    id: "fearsome-critters",
    name: "Fearsome Critters",
    blurb: "The lumber camps' tall tales: beasts that charge in.",
    pick: (c) => origin.get(c.art) === "Fearsome critter" || c.body === "beast",
    kit: ["game-feeder", "game-feeder", "spotlight", "spotlight", "runza", "shoofly-pie", "audio-recorder", "fishing-line-puppet", "blurry-video", "hunting-blind"],
  },
  {
    id: "night-shift",
    name: "The Night Shift",
    blurb: "Hounds and lights after dark.",
    pick: (c) => c.body === "hound" || (c.body === "glow" && c.hour === "night"),
    kit: ["harvest-moon", "harvest-moon", "night-vision", "emf-meter", "spotlight", "hunting-blind", "planted-hair-sample", "planted-hair-sample", "green-chile-stew", "field-journal"],
  },
  {
    id: "high-flyers",
    name: "High Flyers",
    blurb: "Winged things over the Overlook, and the weather to match.",
    pick: (c) => c.body === "winged",
    kit: ["hail", "blizzard", "dust-devil", "dust-devil", "audio-recorder", "camera-drone", "tall-tale", "blurry-video", "spam-musubi", "field-journal"],
  },
];

/** 20 cryptids: a spread of costs, at most 2 of each (1 Legendary), no Sacred cards. */
function cryptidsFor(pick: (c: CryptidCard) => boolean): string[] {
  const pool = CARDS.filter((c): c is CryptidCard => c.type === "cryptid" && c.rarity !== "sacred" && !c.of && pick(c));
  const byCost = (lo: number, hi: number) => pool.filter((c) => c.cost >= lo && c.cost <= hi).sort((a, b) => b.power + b.grit + (b.ability ? 2 : 0) - (a.power + a.grit + (a.ability ? 2 : 0)) || a.no - b.no);
  const want: [number, number, number][] = [
    [1, 2, 8],
    [3, 4, 8],
    [5, 6, 4],
  ];
  const out: string[] = [];
  let legends = 0;
  for (const [lo, hi, n] of want) {
    for (const c of byCost(lo, hi)) {
      if (out.length >= 20 || out.filter((id) => byCost(lo, hi).some((x) => x.id === id)).length >= n) break;
      if (c.rarity === "legendary") {
        if (legends >= 2) continue;
        legends++;
        out.push(c.id);
      } else out.push(c.id, c.id);
    }
  }
  // Short of 20: fill with the best of the rest.
  for (const c of [...pool].sort((a, b) => b.power + b.grit - (a.power + a.grit))) {
    if (out.length >= 20) break;
    const have = out.filter((id) => id === c.id).length;
    if (have < (c.rarity === "legendary" ? 1 : 2)) out.push(c.id);
  }
  return out.slice(0, 20);
}

export const RIVAL_DECKS: { id: string; name: string; blurb: string; cards: string[] }[] = [
  ...RIVALS.map((r) => ({ id: r.id, name: r.name, blurb: r.blurb, cards: [...cryptidsFor(r.pick), ...r.kit] })),
  // Wave 2: cryptids caught in their weather, and the Weather to bring it on.
  {
    id: "storm-front",
    name: "Storm Front",
    blurb: "Weather variants, and the skies that make them strong.",
    cards: [
      ...["champ-clear", "honey-island-fog", "cadborosaurus-fog", "skunk-ape-rain", "batsquatch-storm", "bigfoot-snowbound", "wampus-cat-snow", "hide-behind-wind", "beast-of-bray-road-moon", "rougarou-moon"].flatMap((id) => [id, id]),
      "fog-rolls-in", "rain", "thunderstorm", "snowfall", "high-wind", "full-moon", "clear-skies", "hail", "morning-mist", "drizzle",
    ],
  },
  // Wave 3: cryptids far from home, on their trips and strays, and the local food that draws them.
  {
    id: "far-from-home",
    name: "Far From Home",
    blurb: "Migration variants and strays, and Bait from the places they wander.",
    cards: [
      ...["champ-city-fountain", "dover-demon-mardi-gras", "lizard-man-alaska", "bigfoot-florida", "skunk-ape-carolinas", "dogman-deer-season", "gloucester-sea-serpent-maine", "paul-bunyans-babe-out-west", "maryland-goatman-reunion", "smoky-mountain-bigfoot-myrtle-beach"].flatMap((id) => [id, id]),
      "hodag-santa-monica", "mothman-vegas-chapel", "jackalope-times-square",
      "pork-roll", "clam-chowder", "hushpuppies", "shoofly-pie", "green-chile-stew", "smoked-salmon", "cheese-curds",
    ],
  },
];
