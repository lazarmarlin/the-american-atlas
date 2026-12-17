// Group legendaries (a chance, not every spot) and gear brands (cheap isn't always the buy).
//   npx tsx --tsconfig tsconfig.json tests/balance-test.mts
import { GROUP_DRAW, groupCreature } from "../src/lib/cryptids.ts";
import { BRANDS, failsChance, gearClearX, gearToUse, gearValue, gearValueWords, lastsChance } from "../src/lib/brands.ts";

let fails = 0;
const check = (ok: unknown, what: string) => {
  console.log((ok ? "ok   " : "FAIL ") + what);
  if (!ok) fails++;
};

// --- Group legendaries
const rate = (size: number) => {
  let hit = 0;
  const n = 4000;
  for (let i = 0; i < n; i++) if (groupCreature(`osm:n${1000 + i}`, 123456 + (i % 7), size)) hit++;
  return hit / n;
};
const two = rate(2);
const three = rate(3);
check(Math.abs(two - GROUP_DRAW.two) < 0.03, `two of you: about ${GROUP_DRAW.two * 100}% of spots (${(two * 100).toFixed(1)}%)`);
check(Math.abs(three - GROUP_DRAW.three) < 0.03, `three of you: about ${GROUP_DRAW.three * 100}% (${(three * 100).toFixed(1)}%)`);
check(groupCreature("osm:n1", 1, 1) === null, "alone: nothing");
const a = groupCreature("osm:n5", 99, 2)?.id ?? null;
check((groupCreature("osm:n5", 99, 2)?.id ?? null) === a, "the same for everyone there (no re-rolling by asking again)");

// --- Gear brands
const brand = (id: string) => BRANDS.find((b) => b.id === id)!;
const cheap = brand("cheapskate");
const squatch = brand("squatchmaster");
check(failsChance(cheap.quality) > 0.1 && failsChance(1) === 0 && failsChance(squatch.quality) === 0, `cheap gear lets you down sometimes (${(failsChance(cheap.quality) * 100).toFixed(0)}%), plain and better never`);
check(gearClearX(cheap.quality) < 0.6 && gearClearX(squatch.quality) > 1.6, `clear photos: Cheapskate ×${gearClearX(cheap.quality).toFixed(2)}, Squatchmaster ×${gearClearX(squatch.quality).toFixed(2)}`);
// Per catch that comes out clear (what a rare one's worth): the better brands win.
// A use that doesn't use it up (lastsChance) makes each use cheaper: price × (1 − lasts).
const perClear = (q: number, price: number) => (price * (1 - lastsChance(q))) / ((1 - failsChance(q)) * gearClearX(q));
const costs = Object.fromEntries(["cheapskate", "blurrytech", "abominable", "nightowl", "squatchmaster", "pete"].map((id) => [id, perClear(brand(id).quality, brand(id).price)]));
console.log("     cost per clear photo (plain = 1):", Object.entries(costs).map(([k, v]) => `${k} ${v.toFixed(2)}`).join(", "));
check(costs.squatchmaster < costs.cheapskate, "for a clear photo, Squatchmaster beats Cheapskate");
const perCatch = (q: number, price: number) => (price * (1 - lastsChance(q))) / (1 - failsChance(q));
check(perCatch(cheap.quality, cheap.price) < perCatch(1, 1), "for an everyday catch, Cheapskate's still the cheap one");
// Which gets used: plain over a brand worse than plain.
check(gearToUse(3, [{ brand: "cheapskate", n: 1 }]) === null, "plain and Cheapskate in the bag: plain goes first");
check(gearToUse(1, [{ brand: "cheapskate", n: 1 }])?.id === "cheapskate", "only Cheapskate: Cheapskate");
check(gearToUse(3, [{ brand: "squatchmaster", n: 1 }, { brand: "cheapskate", n: 1 }])?.id === "squatchmaster", "the best you carry first");

// --- What the shop says gear's worth (per clear photo, fails sometimes)
{
  const brand = (id: string) => BRANDS.find((b) => b.id === id)!;
  const base = 10; // a plain binoculars' price; brands scale it
  const value = (id: string) => gearValue(base * brand(id).price, brand(id).quality, 1 / 12);
  const sq = value("squatchmaster"), cheap = value("cheapskate"), plain = gearValue(base, 1, 1 / 12);
  check(sq.perClear < plain.perClear && sq.perClear < cheap.perClear, `Squatchmaster costs more but less per clear photo (${sq.perClear.toFixed(1)} vs plain ${plain.perClear.toFixed(1)}, Cheapskate ${cheap.perClear.toFixed(1)})`);
  check(cheap.failsOneIn != null && cheap.failsOneIn <= 10 && plain.failsOneIn == null && sq.failsOneIn == null, `Cheapskate fails sometimes (1 in ${cheap.failsOneIn}); plain and Squatchmaster don't`);
  const words = gearValueWords(cheap, (n) => `$${n}`);
  check(/^≈ \$\d+ per clear photo · fails 1 in \d+$/.test(words), `the shop's words: "${words}"`);
  check(/1 in \d+ lasts twice/.test(gearValueWords(sq, (n) => `$${n}`)), `Squatchmaster: "${gearValueWords(sq, (n) => `$${n}`)}"`);
}

if (fails) {
  console.log(`${fails} failed`);
  process.exit(1);
}
console.log("ALL PASS");
