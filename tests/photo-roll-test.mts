// Reading the whole camera roll (photo-scan.ts readRoll): pages newest first, all the way back,
// a long first pass carried on next time, then only what's new; and leaving out photos near home.
import { readRoll, nearHome, type Roll } from "../src/lib/photo-scan.ts";
let fails = 0;
const check = (label: string, ok: boolean, got?: unknown) => { if (!ok) fails++; console.log((ok ? "PASS " : "FAIL ") + label, ok ? "" : JSON.stringify(got)); };
// A fake roll: 2,500 photos over ten years (some added in the same second), two in three with a location.
type P = { uri: string; added: number; lat: number; lon: number; has: boolean };
const roll: P[] = [];
const now = 1_796_000_000;
for (let i = 0; i < 2500; i++) roll.push({ uri: `content://media/${i}`, added: now - Math.floor(i * 126_000 / 1) - (i % 7 === 0 ? 0 : 1), lat: 30 + (i % 50) / 10, lon: -90 - (i % 40) / 10, has: i % 3 !== 0 });
let calls = 0;
const scan = async ({ since, before, limit }: { since: number; before?: number; limit: number }) => {
  calls++;
  const list = roll.filter((p) => p.added >= since / 1000 && (!before || p.added < before)).sort((a, b) => b.added - a.added);
  let checked = 0, oldest = 0, newest = 0, done = true, noLocation = 0;
  const photos = [];
  for (const p of list) {
    if (checked >= limit && p.added !== oldest) { done = false; break; }
    checked++; if (!newest) newest = p.added; oldest = p.added;
    if (!p.has) { noLocation++; continue; }
    photos.push({ uri: p.uri, lat: p.lat, lon: p.lon, takenAt: p.added * 1000 });
  }
  return { photos, checked, noLocation, done, oldest, newest };
};
let saved: Roll | null = null;
const store = { get: async () => saved, put: async (r: Roll) => { saved = JSON.parse(JSON.stringify(r)); } };
const withLocation = roll.filter((p) => p.has).length;

// First scan, cut short (the clock runs out after two pages).
let t = 0;
const clock = () => (t += 1000);
let res = await readRoll(scan, store, undefined, 2500, clock);
check("a first pass that runs out of time keeps what it read, not done yet", !res.complete && res.total > 0 && res.total < withLocation && saved!.oldest > 0, { total: res.total, complete: res.complete });
// The next scan carries on back to the start.
res = await readRoll(scan, store);
check("the next scan carries on, all the way back (ten years)", res.complete && res.total === withLocation, { total: res.total, withLocation });
check("…photos from long before you joined", res.photos.some((p) => p.takenAt < (now - 9 * 365 * 86400) * 1000));
// Nothing new: one quick look.
calls = 0;
res = await readRoll(scan, store);
check("after that, a scan with nothing new reads almost nothing", res.checked <= 2 && calls === 1, { checked: res.checked, calls });
// New photos: only those are read.
for (let i = 0; i < 30; i++) roll.push({ uri: `content://media/new${i}`, added: now + 100 + i, lat: 40, lon: -100, has: true });
res = await readRoll(scan, store);
check("new photos: only those are read", res.checked <= 31 && res.total === withLocation + 30, { checked: res.checked, total: res.total });
// An older app build (no paging): one batch.
saved = null;
res = await readRoll(async (o) => { const r = await scan(o); return { photos: r.photos, checked: r.checked, noLocation: r.noLocation }; }, store);
check("an older app build: one batch, no paging", calls > 0 && res.complete && res.checked === 500, res.checked);
// Near home.
const home = { lat: 40, lon: -100 };
check("near home: within a quarter mile counts, a mile off doesn't", nearHome(40.002, -100.002, home, 1320) && !nearHome(40.015, -100, home, 1320));
if (fails) process.exit(1);
console.log("ALL PASS");
