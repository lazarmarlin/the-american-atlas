/** Which store plate (public/hunt-stores) goes with a supply place. */
import type { Supply } from "@/lib/hunt-supplies";
import { STORE_PLATES } from "@/lib/store-plates";

/** The plate for a place: its own kind (newer area files say), else a guess from its name, else by what it hands out. */
export function plateFor(sup: Supply): string {
  const own = sup[6];
  if (own && STORE_PLATES.has(own)) return own;
  const name = (sup[2] ?? "").toLowerCase();
  const guesses: [RegExp, string][] = [
    [/dunkin|donut|doughnut|krispy/, "donut"],
    [/coffee|espresso|starbucks|roaster/, "coffee"],
    [/ice cream|creamery|dairy queen|frozen custard|gelato/, "ice-cream"],
    [/chocolat/, "chocolate"],
    [/candy|sweets|fudge/, "candy"],
    [/bakery|bread|pastr|bagel/, "bakery"],
    [/mcdonald|burger|wendy|taco bell|subway|kfc|chick-fil|sonic|arby|hardee|popeye|culver/, "fast-food"],
    [/\bdeli\b/, "deli"],
    [/butcher|meat market/, "butcher"],
    [/farmers.? market/, "farmers-market"],
    [/kroger|walmart|aldi|safeway|publix|grocery|piggly|hy-vee|meijer|foods\b/, "grocery"],
    [/home depot|lowe|menards/, "home-improvement"],
    [/michaels|hobby lobby|jo-?ann|craft/, "craft"],
    [/tackle|bait/, "tackle"],
    [/bass pro|cabela|gun|sporting/, "hunting"],
    [/tractor supply|feed|farm/, "farm-feed"],
    [/antique/, "antique"],
    [/\bnews/, "newsstand"],
    [/visitor/, "visitors"],
  ];
  for (const [re, plate] of guesses) if (re.test(name)) return plate;
  const byKind: Record<string, string> = {
    binoculars: "visitors",
    "night-vision": "rangers",
    thermal: "station",
    "trail-cam": "outfitters",
    "plaster-kit": "hardware",
    newspaper: "post-office",
    flour: "bakery",
    fish: "seafood",
    produce: "market",
    sugar: "cafe",
    meat: "diner",
  };
  return byKind[sup[1]] ?? "outfitters";
}
