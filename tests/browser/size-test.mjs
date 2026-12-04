import { chromium } from "playwright";
let fails = 0; const check = (l, c, x) => { if (!c) fails++; console.log((c ? "PASS " : "FAIL ") + l, c ? "" : JSON.stringify(x ?? "").slice(0, 500)); };
const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH || undefined });
const page = await browser.newPage(); await page.goto("http://127.0.0.1:8080/"); await page.waitForTimeout(2500);
const r = await page.evaluate(async () => {
  const { CREATURES, creatureById, catchSeed, seededRandom, rollTraits, sizeTraitFor } = await import("/src/lib/cryptids.ts");
  const { sizeOf } = await import("/src/lib/cryptid-photo.ts");
  const bf = creatureById.get("bigfoot"), jack = creatureById.get("jackalope"), hound = creatureById.get("black-dog");
  const seed = catchSeed("osm:n1", 12345, "bigfoot");
  const same = rollTraits(seededRandom(seed)).traits.size === sizeTraitFor(bf, seed) && sizeTraitFor(bf, seed) === sizeTraitFor(bf, seed);
  const sizes = {}; for (let i = 0; i < 2000; i++) { const s = sizeTraitFor(bf, catchSeed("osm:n" + i, 99, "bigfoot")); sizes[s] = (sizes[s] || 0) + 1; }
  const tallBf = sizeOf(bf).tall, tallJack = sizeOf(jack).tall, tallDog = sizeOf(hound).tall;
  const huge = sizeOf(bf, "Huge").tall, runt = sizeOf(bf, "Runt").tall;
  const unknown = CREATURES.find((c) => c.body === "serpent" && !["champ"].includes(c.id) && sizeOf(c).tall === 1.1);
  const sacred = CREATURES.find((c) => c.sacred);
  const llorona = sizeOf(creatureById.get("la-llorona"));
  return { same, sizes, tallBf, tallJack, tallDog, huge, runt, unknown: !!unknown, sacredSize: sacred ? sizeTraitFor(sacred, seed) : "", llorona };
});
check("seeded: the camera's size is the catch's size", r.same, r);
check("sizes spread like before (Runt/Small/Average/Large/Huge, a few Giants)", r.sizes.Average > 500 && r.sizes.Runt > 100 && r.sizes.Huge > 80 && r.sizes.Giant > 2, r.sizes);
check("own heights: Bigfoot 2.4, jackalope 0.45, black dog 1.0", r.tallBf === 2.4 && r.tallJack === 0.45 && r.tallDog === 1.0, r);
check("size trait scales: Huge Bigfoot ~3.2 m, Runt ~1.7 m", Math.abs(r.huge - 3.17) < 0.05 && Math.abs(r.runt - 1.73) < 0.05, r);
check("unlisted creatures keep their body type's height", r.unknown);
check("sacred figures: no size trait", r.sacredSize === "", r);
check("walking spirits stand on the ground", r.llorona.up === 0 && r.llorona.tall === 1.75, r.llorona);
console.log(fails ? `${fails} FAILED` : "ALL PASS"); await browser.close();
