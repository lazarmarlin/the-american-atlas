// "Not sure where to go?": destinations within the time, full of places you haven't been.
import { tripIdeas, historyFrom, lengthForDays } from "../src/lib/trip-ideas";
import { milesBetween } from "../src/lib/board-places";
let fails = 0;
const check = (l: string, c: boolean, x?: unknown) => { if (!c) fails++; console.log((c ? "PASS " : "FAIL ") + l, c ? "" : JSON.stringify(x ?? "")); };
const from = { lat: 40, lon: -80 };
// A grid of waterfalls and diners every ~10 miles out to ~500 miles.
const pool = [] as { id: string; name: string; category: string; state: string; lat: number; lon: number; pts: number }[];
for (let i = -35; i <= 35; i++) for (let j = -45; j <= 45; j++) {
  const cat = (i + j) % 3 === 0 ? "diner" : "waterfall";
  pool.push({ id: `p:${cat}:${i > 0 ? "PA" : "WV"}:${i}_${j}`, name: `${cat} ${i},${j}`, category: cat, state: i > 0 ? "PA" : "WV", lat: 40 + i * 0.15, lon: -80 + j * 0.19, pts: 5 });
}
const towns = [{ id: "t1", name: "Midtown", category: "town", state: "PA", lat: 41, lon: -80, pts: 50 }];
const none = { states: new Set<string>(), kinds: new Map<string, number>() };
const day = tripIdeas({ from, length: "day", interests: ["water"], pool, towns, visited: new Set(), history: none });
check("a day trip: every pick is within about 2 hours each way", day.length > 0 && day.every((i) => i.driveMin <= 120 + 15), day.map((i) => i.driveMin));
check("…only the kinds asked for", day.every((i) => i.places.every((p) => p.category === "waterfall")));
const week = tripIdeas({ from, length: "week", interests: [], pool, towns, visited: new Set(), history: none });
check("a week: nothing right next door", week.every((i) => milesBetween(from, i) > 60), week.map((i) => Math.round(milesBetween(from, i))));
check("…and the picks are spread out", week.every((a, n) => week.every((b, m) => n === m || milesBetween(a, b) >= 140)));
const visited = new Set(day.flatMap((i) => i.places.map((p) => p.id)));
const again = tripIdeas({ from, length: "day", interests: ["water"], pool, towns, visited, history: none });
check("places you've been never come up", again.every((i) => i.places.every((p) => !visited.has(p.id))));
const h = historyFrom([{ category: "diner", state: "WV", visited: true }, { category: "diner", state: "WV", visited: true }, { category: "diner", state: "WV", visited: true }, { category: "diner", state: "OH", visited: true }, { category: "waterfall", state: "OH", visited: true }, { category: "park", state: "NY", visited: false }]);
check("history: states and kinds you've been to (not ones you haven't)", h.states.has("WV") && h.states.has("OH") && !h.states.has("NY") && h.kinds.get("diner") === 4);
const leaning = tripIdeas({ from, length: "weekend", interests: [], pool, towns, visited: new Set(), history: h });
check("…a new state is said, and so is a kind you keep going to", leaning.some((i) => i.why.some((w) => /haven't been to yet/.test(w))) && leaning.some((i) => i.why.some((w) => /keep going to diners/.test(w))), leaning.map((i) => i.why));
check("lengths from a trip's days", lengthForDays(1) === "day" && lengthForDays(3) === "long" && lengthForDays(7) === "week" && lengthForDays(null) === "weekend");
console.log(fails ? `\n${fails} FAILED` : "\nall passed");
process.exit(fails ? 1 : 0);
