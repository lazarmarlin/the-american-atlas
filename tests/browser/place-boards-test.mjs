// The place boards: Collections (how many of a set you've been to, the nearest still to go),
// Along my route (towns to start and end at, the road from the router or a straight line without
// it, places near it in order with detours, kept ones as Google Maps stops), Within reach (a driving
// budget, rings by time, places you haven't been), and Today's picks (the weather and what it's good for).
import { chromium } from "playwright";
const BASE = "http://127.0.0.1:8080";
let fails = 0; const check = (l, c, x) => { if (!c) fails++; console.log((c ? "PASS " : "FAIL ") + l, c ? "" : JSON.stringify(x ?? "").slice(0, 600)); };
// Standing in Madison, Wisconsin.
const HERE = { latitude: 43.0747, longitude: -89.3841 };
const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH || undefined, args: ["--disable-dev-shm-usage"] });
const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, geolocation: HERE, permissions: ["geolocation"] });
const json = (r, body, status = 200) => r.fulfill({ status, contentType: "application/json", body: JSON.stringify(body) });
await ctx.route(/openfreemap/, (r) => json(r, { version: 8, sources: {}, layers: [] }));
await ctx.route(/wikipedia\.org|wikidata\.org/, (r) => json(r, { query: { geosearch: [], search: [], pages: {} }, search: [], entities: {} }));
// The router: a straight road, a point a mile or so apart, and a fifth longer than the crow flies. "Down" while routerDown.
let routerDown = false;
await ctx.route(/router\.project-osrm\.org/, (r) => {
  if (routerDown) return json(r, { code: "Error" }, 503);
  const [a, b] = decodeURIComponent(new URL(r.request().url()).pathname.split("/driving/")[1]).split(";").map((s) => s.split(",").map(Number));
  const n = 60;
  const coordinates = Array.from({ length: n + 1 }, (_, i) => [a[0] + ((b[0] - a[0]) * i) / n, a[1] + ((b[1] - a[1]) * i) / n]);
  const miles = Math.hypot((b[0] - a[0]) * 50, (b[1] - a[1]) * 69) * 1.2;
  return json(r, { code: "Ok", routes: [{ distance: miles * 1609.344, duration: (miles / 55) * 3600, geometry: { coordinates } }] });
});
// The weather: raining now, and plenty of rain the last two days.
let weather = { current: { temperature_2m: 58.4, weather_code: 63, is_day: 1, wind_speed_10m: 9 }, daily: { temperature_2m_max: [61, 60, 62], precipitation_sum: [0.3, 0.4, 0.5], precipitation_probability_max: [80, 90, 95] } };
await ctx.route(/api\.open-meteo\.com/, (r) => json(r, weather));

const page = await ctx.newPage(); const errs = []; page.on("pageerror", (e) => errs.push(e.message));
await page.goto(BASE + "/"); await page.waitForTimeout(3000);
await page.evaluate(async (email) => fetch("/api/auth/sign-up/email", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ email, password: "correct-horse-9", name: "Pat" }) }), `boards-${Date.now()}@test.dev`);
await page.goto(BASE + "/"); await page.waitForTimeout(3500);
await page.getByRole("button", { name: "Skip" }).click().catch(() => {});
await page.evaluate(([lat, lon]) => localStorage.setItem("atlas.last-fix", JSON.stringify({ lat, lon, t: Date.now() })), [HERE.latitude, HERE.longitude]);

// Been to Wisconsin's capitol (in Madison).
const capitol = await page.evaluate(async () => {
  const { usPlaces } = await import("/src/lib/atlas-model.ts");
  const all = await usPlaces("capitol");
  const wi = all.find((p) => p.state === "WI");
  const v = await import("/src/lib/vault.ts");
  await v.vaultSaveMark({ id: wi.id, name: wi.name, category: "capitol", state: "WI", lat: wi.lat, lon: wi.lon, points: wi.pts, sys: "", paths: [], visitedOn: "2026-12-01", note: "", photo: "", visits: [{ id: "v1", visitedOn: "2026-12-01", note: "", photo: "" }] });
  return { id: wi.id, name: wi.name, total: all.length };
});
await page.reload(); await page.waitForTimeout(3500);

const make = (kind, title) => page.evaluate(async ([kind, title]) => (await import("/src/lib/boards.ts")).createBoard({ data: { kind, title } }), [kind, title]);
const boardsDialog = page.getByRole("dialog", { name: "Boards" });
async function openBoard(title) {
  if (!(await boardsDialog.count())) { await page.locator('nav[aria-label="Main"]').getByRole("button", { name: /^Boards/ }).click(); await page.waitForTimeout(1500); }
  await boardsDialog.getByRole("button", { name: new RegExp(title) }).first().click(); await page.waitForTimeout(3000);
}
async function backToBoards() { await page.goto(BASE + "/"); await page.waitForTimeout(3500); }

// ---- Collections
const c = await make("collect", "Capitols");
check("a Collections board", c?.kind === "collect", c);
await openBoard("Capitols");
let text = await boardsDialog.innerText();
check(`state capitols across the country: 1 of ${capitol.total} (Wisconsin's, from the atlas)`, new RegExp(`1 of ${capitol.total}`).test(text) && /State capitols across the country/.test(text), text.slice(0, 500));
check("…a progress bar, and the nearest one still to go", (await boardsDialog.getByRole("progressbar").count()) === 1 && /Nearest still to go: .+, \d+ mi/.test(text), text.slice(0, 600));
const left = await boardsDialog.getByRole("list", { name: "Still to go" }).getByRole("listitem").count();
check("…still to go, nearest first, without the one you've been to", left > 10 && !(await boardsDialog.getByRole("list", { name: "Still to go" }).innerText()).includes(capitol.name), left);
await boardsDialog.getByText(/Been there \(1\)/).click();
check("…and the one you've been to, under Been there", (await boardsDialog.getByRole("list", { name: "Been there" }).innerText()).includes(capitol.name));
// Wisconsin only: one of one, done.
await boardsDialog.getByRole("button", { name: /^Where:/ }).click(); await page.waitForTimeout(400);
await page.getByRole("option", { name: /^Wisconsin/ }).click(); await page.waitForTimeout(2000);
text = await boardsDialog.innerText();
check("in Wisconsin: 1 of 1, and a medal", /1 of 1/.test(text) && /Collection complete/.test(text), text.slice(0, 400));
await boardsDialog.getByRole("button", { name: /^Collection:/ }).click(); await page.waitForTimeout(400);
await page.getByRole("option", { name: /Covered bridges/ }).click(); await page.waitForTimeout(2500);
text = await boardsDialog.innerText();
check("another collection: Wisconsin's covered bridges", /0 of \d+/.test(text) && /Covered bridges in Wisconsin/.test(text), text.slice(0, 400));
await backToBoards();

// ---- Along my route
await make("along", "Dells run");
await openBoard("Dells run");
text = await boardsDialog.innerText();
check("Along my route starts by asking where from and to", /Pick where you're starting and where you're going/.test(text), text.slice(0, 300));
await boardsDialog.getByLabel("From", { exact: true }).click();
await boardsDialog.getByLabel("From", { exact: true }).fill("Madi");
await boardsDialog.getByRole("list", { name: "From towns" }).getByRole("button", { name: /^Madison, WI/ }).click(); await page.waitForTimeout(600);
await boardsDialog.getByLabel("To", { exact: true }).click();
await boardsDialog.getByLabel("To", { exact: true }).fill("Wisconsin De");
await boardsDialog.getByRole("button", { name: /^Wisconsin Dells, WI/ }).click(); await page.waitForTimeout(4000);
let line = await boardsDialog.getByTestId("drive-line").innerText();
check("the drive: miles, time, and the places near the road", /^\d+ mi · about \d+ (h|min)/.test(line) && /\d+ places within 10 mi of the road/.test(line), line);
const along = boardsDialog.getByRole("list", { name: "Along the way" });
const rows = await along.getByRole("listitem").allInnerTexts();
const ats = rows.map((r) => Number((/(\d+) mi in/.exec(r) ?? [])[1])).filter((n) => Number.isFinite(n));
check("…in the order you pass them, each with its detour", ats.length > 3 && ats.every((n, i) => i === 0 || n >= ats[i - 1]) && rows.every((r) => /On the way|\+\d+ (min|h)/.test(r)), rows.slice(0, 4));
await boardsDialog.getByRole("button", { name: "Shortest detour" }).click(); await page.waitForTimeout(800);
const firstDetour = await along.getByRole("listitem").first().innerText();
check("…or the shortest detours first", /On the way|\+\d+ min/.test(firstDetour), firstDetour);
await boardsDialog.getByRole("button", { name: "Right off the road" }).click(); await page.waitForTimeout(1500);
const narrow = Number((/(\d[\d,]*) places? within 5 mi/.exec(await boardsDialog.getByTestId("drive-line").innerText()) ?? [0, "0"])[1].replace(/,/g, ""));
const wide = Number((/(\d[\d,]*) places/.exec(line) ?? [0, "0"])[1].replace(/,/g, ""));
check(`…closer to the road, fewer places (${narrow} within 5 mi, ${wide} within 10)`, narrow > 0 && narrow < wide, [narrow, wide]);
await along.getByRole("listitem").first().getByRole("button").first().click(); await page.waitForTimeout(800);
await along.getByRole("listitem").first().getByRole("button", { name: "Keep" }).click(); await page.waitForTimeout(1500);
const gm = await boardsDialog.getByRole("link", { name: /Drive it in Google Maps/ }).getAttribute("href");
check("a kept place: drive it in Google Maps with it as a stop", /origin=43\.08781,-89\.42986/.test(gm ?? "") && /destination=43\.63837,-89\.77576/.test(gm ?? "") && /waypoints=/.test(gm ?? ""), gm);
await boardsDialog.getByRole("button", { name: "Swap start and end" }).click(); await page.waitForTimeout(2500);
check("swap: from the Dells back to Madison", (await boardsDialog.getByLabel("From", { exact: true }).inputValue()) === "Wisconsin Dells, WI");
// No router: a straight line, and it says so.
routerDown = true;
await boardsDialog.getByLabel("To", { exact: true }).click();
await boardsDialog.getByLabel("To", { exact: true }).fill("Barab");
await boardsDialog.getByRole("button", { name: /^Baraboo, WI/ }).click(); await page.waitForTimeout(3500);
text = await boardsDialog.innerText();
check("without the router: a straight line, said plainly, still with places", /follows a straight line/.test(text) && /places? within/.test(await boardsDialog.getByTestId("drive-line").innerText()), text.slice(0, 600));
routerDown = false;
await backToBoards();

// ---- Within reach
await make("reach", "Saturday");
await openBoard("Saturday");
await boardsDialog.getByRole("button", { name: "1 hour" }).click(); await page.waitForTimeout(2500);
line = await boardsDialog.getByTestId("reach-line").innerText();
check("an hour of driving: places you haven't been, up to about 30 min away", /places you haven't been, up to about 30 min away/.test(line), line);
text = await boardsDialog.innerText();
check("…in rings by drive time, and the most points for the drive", /UNDER 30 MIN|Under 30 min/i.test(text) && /Most points for the drive/i.test(text), text.slice(0, 600));
check("…not the capitol you've been to", !text.includes(capitol.name));
await boardsDialog.getByRole("button", { name: "A whole day" }).click(); await page.waitForTimeout(2500);
const dayLine = await boardsDialog.getByTestId("reach-line").innerText();
const n1 = Number((/([\d,]+) places/.exec(line) ?? [0, "0"])[1].replace(/,/g, ""));
const n8 = Number((/([\d,]+) places/.exec(dayLine) ?? [0, "0"])[1].replace(/,/g, ""));
check(`…a whole day reaches farther (${n1} → ${n8})`, n8 > n1 * 3 && /up to about 4 h away/.test(dayLine), dayLine);
await backToBoards();

// ---- Today's picks
const themes = await page.evaluate(async () => {
  const { themesFor } = await import("/src/components/board-today.tsx");
  const day = (o) => ({ tempF: 70, highF: 75, code: 0, isDay: true, rainToday: 0, rainChance: 0, rainLately: 0, windMph: 5, ...o });
  const ids = (o) => themesFor(day(o)).themes.map((t) => t.id);
  return { rain: ids({ code: 63, rainToday: 0.5, rainChance: 90 }), afterRain: ids({ rainLately: 0.8 }), hot: ids({ tempF: 94, highF: 97 }), night: ids({ isDay: false }), snow: ids({ code: 73, highF: 28, tempF: 25 }), nice: ids({}), storm: themesFor(day({ code: 95, rainChance: 90 })).skip };
});
check("rain: indoors first, then the waterfalls", themes.rain[0] === "indoors" && themes.rain.includes("falls"), themes.rain);
check("dry after rain: waterfalls; a hot day: caves and water; a clear night: the stars; snow: a snow day; a nice day: views and outside", themes.afterRain[0] === "falls" && themes.hot.includes("heat") && themes.night.includes("stars") && themes.snow[0] === "snow" && themes.nice.includes("views") && themes.nice.includes("outside"), themes);
check("storms: says what to skip", /skip the peaks/.test(themes.storm ?? ""), themes.storm);
await make("today", "Today");
await openBoard("Today");
await boardsDialog.getByTestId("today-weather").waitFor({ timeout: 10000 }).catch(() => {});
text = await boardsDialog.innerText();
check("today: the weather here, and what it's good for", /58° and raining/.test(text) && /high 62°/.test(text) && /0\.7 in of rain the last two days/.test(text) && /Good today for: indoors and dry; the waterfalls are running/.test(text), text.slice(0, 500));
const indoors = await boardsDialog.getByRole("list", { name: "Indoors and dry" }).getByRole("listitem").count();
check(`…indoor places nearby (${indoors} shown)`, indoors > 0, indoors);
check("no page errors", !errs.length, errs);
await browser.close();
console.log(fails ? `${fails} FAILED` : "ALL PASS");
process.exit(fails ? 1 : 0);
