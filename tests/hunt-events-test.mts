// Seasonal events (src/lib/hunt-events.ts): when they run, what counts, Hanukkah's candles by night.
//   npx tsx --tsconfig tsconfig.json tests/hunt-events-test.mts
import { EVENTS, eventById, eventNext, eventNow, eventProgress, eventWindow } from "../src/lib/hunt-events.ts";

let fails = 0;
const check = (ok: unknown, what: string, x?: unknown) => {
  if (ok) console.log("ok  ", what);
  else {
    fails++;
    console.log("FAIL", what, JSON.stringify(x ?? ""));
  }
};
const at = (iso: string) => Date.parse(iso);

check(eventNow(at("2026-12-05T15:00:00Z"))?.event.id === "hanukkah", "Hanukkah is on, December 5, 2026");
check(eventNow(at("2026-12-04T12:00:00Z")) === null, "…not yet on the morning of the 4th (first candle is that evening)");
check(eventNow(at("2026-12-13T12:00:00Z")) === null, "…and over by midday on the 13th");
check(eventNow(at("2027-12-25T03:00:00Z"))?.event.id === "hanukkah", "Hanukkah 2027 starts December 24");
check(eventNow(at("2026-10-15T15:00:00Z"))?.event.id === "leaf-peeping", "mid-October: Leaf Peeping");
check(eventNow(at("2026-11-15T15:00:00Z"))?.event.id === "long-nights", "mid-November: Long Nights");
check(eventNow(at("2026-02-10T15:00:00Z")) === null, "February: nothing on");
check(eventNext(at("2026-12-20T15:00:00Z"))?.event.id === "deep-freeze", "after Hanukkah, Deep Freeze is next");
// No two events at once, any year.
for (const y of [2026, 2027, 2028, 2029, 2030]) {
  const w = EVENTS.map((e) => ({ id: e.id, w: eventWindow(e, y) })).filter((x) => x.w).sort((a, b) => a.w!.start - b.w!.start);
  const clash = w.find((x, i) => i && x.w!.start < w[i - 1]!.w!.end);
  check(!clash, `${y}: no two events overlap`, clash);
}

// Hanukkah 2026: a candle per night with a catch after dark.
const h = eventById.get("hanukkah")!;
const start = eventWindow(h, 2026)!.start;
const catches = [
  { kind: "x", spotKind: "park", at: at("2026-12-05T01:00:00Z"), lon: -75 }, // Dec 4, 8 pm in the east: night 1
  { kind: "x", spotKind: "park", at: at("2026-12-05T07:00:00Z"), lon: -75 }, // 2 am: still the first night
  { kind: "x", spotKind: "park", at: at("2026-12-05T17:00:00Z"), lon: -75 }, // noon Dec 5: daytime, no candle
  { kind: "x", spotKind: "park", at: at("2026-12-06T02:30:00Z"), lon: -122 }, // Dec 5, 6:30 pm in the west: night 2
  { kind: "x", spotKind: "woods", at: at("2026-12-12T03:00:00Z"), lon: -90 }, // Dec 11, 9 pm central: the eighth night
];
const p = eventProgress(h, catches, start);
check(p.nights.join() === "0,1,7" && p.count === 3, "candles: nights 1, 2 and 8 lit (not the daytime one)", p);

const leaves = eventById.get("leaf-peeping")!;
const lp = eventProgress(leaves, [
  { kind: "bigfoot", spotKind: "woods", at: 0, lon: -80 },
  { kind: "x", spotKind: "water", at: 0, lon: -80 },
  { kind: "x", spotKind: "woods", at: 0, lon: -80 },
], 0);
check(lp.count === 2, "leaf peeping: only the woods count", lp);
const fire = eventById.get("fireflies")!;
const ff = eventProgress(fire, [
  { kind: "x", spotKind: "park", at: at("2026-06-20T02:00:00Z"), lon: -80 }, // 10 pm
  { kind: "x", spotKind: "park", at: at("2026-06-20T17:00:00Z"), lon: -80 }, // 1 pm
], 0);
check(ff.count === 1, "firefly nights: parks, after dark only", ff);

if (fails) {
  console.log(`\n${fails} failed`);
  process.exit(1);
}
console.log("\nALL PASS");
