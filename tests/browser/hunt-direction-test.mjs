// The hunt's direction: walking toward the tracks, the distance only goes down (no "0 ft" at the edge of
// the tracks' area, then a jump back up) until the camera comes out; and "Wrong way?" fixes a compass
// that's off by walking a few steps.
import { chromium } from "playwright";
const BASE = "http://127.0.0.1:8080";
let fails = 0; const check = (l, c, x) => { if (!c) fails++; console.log((c ? "PASS " : "FAIL ") + l, c ? "" : JSON.stringify(x ?? "").slice(0, 900)); };
const HOME = { lat: 45.6366, lon: -89.4121 };
const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH || undefined });
let at = { ...HOME };
const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, permissions: ["geolocation"], geolocation: { latitude: at.lat, longitude: at.lon, accuracy: 6 } });
await ctx.route(/openfreemap/, (r) => r.fulfill({ contentType: "application/json", body: JSON.stringify({ version: 8, sources: {}, layers: [] }) }));
await ctx.route(/open-meteo/, (r) => r.fulfill({ contentType: "application/json", body: "[]" }));
await ctx.route(/nominatim/, (r) => r.fulfill({ contentType: "application/json", body: JSON.stringify({ address: { city: "Rhinelander" } }) }));
const page = await ctx.newPage(); const errs = []; page.on("pageerror", (e) => errs.push(e.message));
await page.goto(BASE + "/"); await page.waitForTimeout(3000);
await page.evaluate(async (email) => fetch("/api/auth/sign-up/email", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ email, password: "correct-horse-9", name: "Walker" }) }), `dir-${Date.now()}@test.dev`);
await page.goto(BASE + "/"); await page.waitForTimeout(3500);
await page.getByRole("button", { name: "Skip" }).click().catch(() => {});
const tile = await page.evaluate(async ([lat, lon]) => (await import("/src/lib/cryptids.ts")).huntTile(lat, lon), [HOME.lat, HOME.lon]);
const ft = (f, isLat = true) => f / (isLat ? 364000 : 364000 * Math.cos((HOME.lat * Math.PI) / 180));
// Spots a third of a mile off and beyond, all around.
const spots = []; for (let i = 0; i < 40; i++) { const a = (i / 40) * Math.PI * 2, r = 1700 + (i % 5) * 500; spots.push([`osm:n${200000 + i}`, ["woods", "park", "water", "high"][i % 4], `Spot ${i}`, +(HOME.lat + ft(r * Math.cos(a))).toFixed(6), +(HOME.lon + ft(r * Math.sin(a), false)).toFixed(6)]); }
await page.evaluate(async ([tile, spots]) => (await import("/src/lib/hunt.ts")).devHuntSpots({ data: { tile, spots, supplies: [] } }), [tile, spots]);
await page.getByRole("navigation", { name: "Main" }).getByRole("button", { name: "Map" }).click().catch(() => {}); await page.getByRole("button", { name: "Cryptid Hunt" }).click();
await page.waitForTimeout(6000);
const statusText = () => page.evaluate(() => document.querySelector('[role="status"]')?.textContent ?? "");
const DIRS = { north: 0, northeast: 45, east: 90, southeast: 135, south: 180, southwest: 225, west: 270, northwest: 315 };
const seen = [];
let camera = false;
for (let step = 0; step < 90; step++) {
  const t = await statusText();
  if (/Something's here/.test(t)) { camera = true; seen.push({ t: "here" }); break; }
  const m = t.match(/(in the tracks: )?(\d[\d.]*) (ft|mi) (northeast|northwest|southeast|southwest|north|south|east|west)/i);
  if (!m) { seen.push({ t }); await page.waitForTimeout(800); continue; }
  const feet = m[3] === "mi" ? +m[2] * 5280 : +m[2];
  seen.push({ feet, dir: m[4], inside: !!m[1] });
  const d = (DIRS[m[4]] * Math.PI) / 180, stepFt = Math.min(60, Math.max(25, feet / 3));
  at = { lat: at.lat + ft(stepFt * Math.cos(d)), lon: at.lon + ft(stepFt * Math.sin(d), false) };
  await ctx.setGeolocation({ latitude: at.lat, longitude: at.lon, accuracy: 6 });
  await page.waitForTimeout(1300);
}
const nums = seen.filter((s) => s.feet != null);
const firstIn = nums.findIndex((s) => s.inside);
const out = nums.slice(0, firstIn < 0 ? nums.length : firstIn), inn = firstIn < 0 ? [] : nums.slice(firstIn);
const down = (xs) => xs.every((s, i) => i === 0 || s.feet <= xs[i - 1].feet + 50);
console.log(JSON.stringify(seen.map((s) => s.feet != null ? `${s.feet}${s.inside ? "*" : ""} ${s.dir}` : s.t)));
check("walking toward the tracks, the distance only goes down", out.length > 1 && down(out) && down(nums), nums.map((s) => s.feet));
check("in the tracks too, the distance goes down", down(inn), inn);
check("never \"0 ft\" short of the camera", !nums.some((s) => s.feet === 0), nums);
check("the camera comes out at the spot", camera, seen.slice(-4));
// The compass: off by 40°. The phone faces north while you walk north.
const feed = (deg) => page.evaluate((deg) => { for (const type of ["deviceorientation", "deviceorientationabsolute"]) { const e = new Event(type); Object.defineProperty(e, "webkitCompassHeading", { value: deg }); window.dispatchEvent(e); } }, deg);
await page.evaluate(() => localStorage.removeItem("hunt-heading-offset"));
for (let i = 0; i < 12; i++) { await feed(40); await page.waitForTimeout(60); }
await page.waitForTimeout(400);
const facing = async () => (await page.getByText(/^Facing /).first().textContent().catch(() => "")) ?? "";
const before = await facing();
check("the beam says 40° (wrong: you face north)", /40°/.test(before), before);
await page.getByRole("button", { name: "Wrong way?" }).click(); await page.waitForTimeout(600);
check("the fix opens with the figure 8", (await page.getByRole("dialog", { name: "Fix the direction" }).count()) === 1 && /figure 8/.test(await page.getByRole("dialog", { name: "Fix the direction" }).textContent()));
await page.screenshot({ path: "/tmp/mdt/fix-wave.png" });
await page.getByRole("button", { name: "Done waving" }).click(); await page.waitForTimeout(300);
const keep = setInterval(() => void feed(40 + (Math.random() * 6 - 3)).catch(() => {}), 120);
for (let k = 0; k < 9; k++) {
  at = { lat: at.lat + ft(10), lon: at.lon };
  await ctx.setGeolocation({ latitude: at.lat, longitude: at.lon, accuracy: 6 });
  await page.waitForTimeout(1200);
  if (k === 3) await page.screenshot({ path: "/tmp/mdt/fix-walk.png" });
  if (await page.getByTestId("heading-fix-result").count()) break;
}
clearInterval(keep);
const said = await page.getByTestId("heading-fix-result").textContent().catch(() => "");
await page.screenshot({ path: "/tmp/mdt/fix-done.png" });
check("after the walk it says how far off it was", /40° off/.test(said ?? ""), said);
const off = await page.evaluate(() => localStorage.getItem("hunt-heading-offset"));
check("the fix is kept on the phone", Math.abs(((+off + 540) % 360) - 180 - -40) <= 4, off);
await page.getByRole("button", { name: "Done" }).click(); await page.waitForTimeout(200);
for (let i = 0; i < 12; i++) { await feed(40); await page.waitForTimeout(60); }
await page.waitForTimeout(400);
const after = await facing();
check("now the beam faces north", /Facing N · (35[6-9]|[0-4])°/.test(after), after);
await page.getByRole("button", { name: "Wrong way?" }).click(); await page.waitForTimeout(400);
await page.getByRole("button", { name: /Undo the fix/ }).click(); await page.waitForTimeout(200);
check("undo takes it away", (await page.evaluate(() => localStorage.getItem("hunt-heading-offset"))) === null);
check("no page errors", !errs.length, errs);
await browser.close();
console.log(fails ? `${fails} FAILED` : "ALL PASS"); process.exit(fails ? 1 : 0);
