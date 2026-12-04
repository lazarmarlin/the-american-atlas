// Travel log import: export from one account, import into a brand-new one; places (county, road, state,
// park), their visits and notes, and stops come back the same. Twice changes nothing; a merge adds only
// what's missing; a wrong file is refused.
import { chromium } from "playwright";
import { readFileSync, writeFileSync } from "node:fs";
const BASE = "http://localhost:8080";
const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH || undefined, args: ["--use-gl=swiftshader", "--enable-webgl", "--ignore-gpu-blocklist"] });
let fails = 0; const check = (l, c, x) => { if (!c) fails++; console.log((c ? "PASS " : "FAIL ") + l, c ? "" : JSON.stringify(x ?? "").slice(0, 600)); };
const stamp = Date.now().toString(36);
async function person(tag) {
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, acceptDownloads: true });
  await ctx.route(/openfreemap|open-meteo/, (r) => r.fulfill({ contentType: "application/json", body: "{}" }));
  const page = await ctx.newPage(); const errs = []; page.on("pageerror", (e) => errs.push(e.message));
  await page.goto(BASE + "/"); await page.waitForTimeout(3000);
  await page.evaluate(async (email) => fetch("/api/auth/sign-up/email", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ email, password: "correct-horse-9", name: email.split("-")[0] }) }), `${tag}-${stamp}@test.dev`);
  return { ctx, page, errs };
}
const openYours = async (page, view) => {
  await page.goto(BASE + "/"); await page.waitForTimeout(4500);
  await page.getByRole("button", { name: "Skip" }).click().catch(() => {});
  await page.evaluate(() => [...document.querySelectorAll("button")].find((b) => b.textContent?.trim().startsWith("Yours") && b.getAttribute("aria-pressed") !== null)?.click());
  await page.waitForTimeout(800);
  await page.getByRole("button", { name: "Move the menu up" }).click().catch(() => {});
  await page.waitForTimeout(600);
  if (view === "stops") { await page.getByRole("tab", { name: "Stops" }).click(); await page.waitForTimeout(800); }
};
const marksOf = (page) => page.evaluate(async () => (await (await import("/src/lib/marks.ts")).listMarks()).map((m) => ({ id: m.id, name: m.name, category: m.category, state: m.state, points: m.points, paths: m.paths.length, visits: m.visits.map((v) => [v.visitedOn, v.note]) })).sort((a, b) => a.id.localeCompare(b.id)));
const stopsOf = (page) => page.evaluate(async () => (await (await import("/src/lib/stops.ts")).listStops()).map((s) => ({ lat: s.lat, lon: s.lon, start: s.start, end: s.end, label: s.label, state: s.state })).sort((a, b) => a.start - b.start));

// 1. Lazar's account: real atlas places with visits and notes, and GPS stops.
const A = await person("lazar");
const seeded = await A.page.evaluate(async () => {
  const am = await import("/src/lib/atlas-model.ts");
  const nb = await import("/src/lib/nearby.ts");
  const ct = await import("/src/lib/counties.ts");
  const mk = await import("/src/lib/marks.ts");
  const counties = await am.loadCounties("WI");
  const roads = await am.loadRoads("WI");
  const parks = await am.searchStatePlaces("WI", "Devil's Lake");
  const towns = await am.searchStatePlaces("WI", "Rhinelander");
  const marks = [
    { ...ct.countyToMark(counties.find((c) => /Oneida/.test(c.name)), "WI"), visits: [{ id: "v:a1", visitedOn: "2026-06-01", note: "Hodag country", photo: "" }, { id: "v:a2", visitedOn: "2026-08-15", note: "", photo: "" }] },
    { ...nb.roadToMark(roads.find((r) => r.sys === "I"), "WI"), visits: [{ id: "v:b1", visitedOn: "2026-05-20", note: "Long drive, \"great\" views, lots of trucks", photo: "" }] },
    { ...nb.placeToMark(parks[0].place, parks[0].category, "WI"), visits: [{ id: "v:c1", visitedOn: null, note: "Hiked the bluffs\nTwice!", photo: "" }] },
    { ...nb.placeToMark(towns[0].place, towns[0].category, "WI"), visits: [{ id: "v:d1", visitedOn: "2026-07-04", note: "", photo: "" }] },
    { ...nb.stateToMark({ abbr: "WI", name: "Wisconsin", w: -92.9, s: 42.5, e: -86.8, n: 47.1 }), visits: [{ id: "v:e1", visitedOn: "2026-05-19", note: "", photo: "" }] },
  ];
  for (const m of marks) await mk.saveMark({ data: { ...m, visitedOn: m.visits.at(-1).visitedOn, note: m.visits.at(-1).note } });
  const st = await import("/src/lib/stops.ts");
  const day = new Date(2026, 6, 4, 14, 35).getTime();
  await st.saveStops({ data: { stops: [
    { id: "s-test-one", lat: 45.6366, lon: -89.4121, start: day, end: day + 42 * 60000, label: "Kwik Trip", state: "WI", poiId: null },
    { id: "s-test-two", lat: 43.4167, lon: -89.7345, start: day + 86400000, end: day + 86400000 + 15 * 60000, label: "Near Baraboo", state: "WI", poiId: null },
  ] } });
  return marks.map((m) => m.name);
});
console.log("seeded:", seeded.join(" · "));
const beforeMarks = await marksOf(A.page), beforeStops = await stopsOf(A.page);
await openYours(A.page, "stops");
const dl = A.page.waitForEvent("download", { timeout: 15000 });
await A.page.getByRole("button", { name: "Export" }).click();
const file = await dl;
const exported = await marksOf(A.page);
const csvPath = `tests/browser/.run/travel-log-${stamp}.csv`; await file.saveAs(csvPath);
const csv = readFileSync(csvPath, "utf8");
check("export: a CSV with the places and stops", csv.startsWith("Date,Time,Type,Name") && (csv.match(/,Place,/g) ?? []).length >= 6 && (csv.match(/,Stop,/g) ?? []).length === 2, csv.slice(0, 300));
await A.ctx.close();

// 2. A brand-new account (the new server): Import from the empty map.
const B = await person("newphone");
await openYours(B.page);
check("an empty account offers Import a travel log", (await B.page.getByRole("button", { name: "Import a travel log" }).count()) === 1);
await B.page.screenshot({ path: "tests/browser/.run/sc/import-1-empty.png" });
await B.page.getByLabel("Travel log file").setInputFiles(csvPath);
await B.page.waitForFunction(() => /Imported|Couldn|Nothing/.test(document.querySelector("[role=status]")?.textContent ?? ""), null, { timeout: 60000 });
const said = await B.page.locator("[role=status]").first().innerText();
console.log("said:", said);
const nPlaces = exported.length, nVisits = exported.reduce((n, m) => n + m.visits.length, 0);
check(`says what came in: ${nPlaces} places, ${nVisits} visits, 2 stops, nothing missed`, new RegExp(`${nPlaces} places added`).test(said) && new RegExp(`${nVisits} visits`).test(said) && /2 stops/.test(said) && !/Couldn't find/.test(said), said);
await B.page.screenshot({ path: "tests/browser/.run/sc/import-2-done.png" });
await B.page.waitForTimeout(2500);
const afterMarks = await marksOf(B.page), afterStops = await stopsOf(B.page);
check("the same places (atlas ids, names, kinds, states, points)", JSON.stringify(afterMarks.map(({ visits, ...m }) => m)) === JSON.stringify(exported.map(({ visits, ...m }) => m)), { before: exported.map((m) => m.id), after: afterMarks.map((m) => m.id) });
check("the road came back with its shape", afterMarks.find((m) => m.category === "route")?.paths > 0, afterMarks.find((m) => m.category === "route"));
// An undated visit is exported under the day the place was added (as the Stops view files it), so that's the date that comes back.
const today = new Date(); const todayStr = `${today.getFullYear()}-${String(today.getMonth() + 1).padStart(2, "0")}-${String(today.getDate()).padStart(2, "0")}`;
const expectVisits = exported.map((m) => m.visits.map(([d, n]) => [d ?? todayStr, n]));
check("every visit with its date and note (quotes, commas, line breaks too)", JSON.stringify(afterMarks.map((m) => m.visits)) === JSON.stringify(expectVisits), { expectVisits, after: afterMarks.map((m) => m.visits) });
check("the stops: same places, times and lengths", JSON.stringify(afterStops) === JSON.stringify(beforeStops), { beforeStops, afterStops });

// 3. The same file again: nothing doubles.
await openYours(B.page, "stops");
await B.page.getByLabel("Travel log file").setInputFiles(csvPath);
await B.page.waitForFunction(() => /Imported|Couldn't|Nothing/.test(document.querySelector("[role=status]")?.textContent ?? ""), null, { timeout: 30000 });
const again = await B.page.locator("[role=status]").first().innerText();
check("importing the same file twice: nothing new, nothing doubled", /Nothing new/.test(again) || (/0 /.test(again) && !/places added/.test(again)), again);
await B.page.waitForTimeout(1500);
check(`still ${nPlaces} places, ${nVisits} visits, 2 stops`, (await marksOf(B.page)).length === nPlaces && (await marksOf(B.page)).reduce((n, m) => n + m.visits.length, 0) === nVisits && (await stopsOf(B.page)).length === 2);
await B.page.screenshot({ path: "tests/browser/.run/sc/import-3-stops.png" });

// 4. Merge: a log with one more visit to a place already here adds just that visit.
const extra = csv.trim() + "\n" + "2026-09-09,,Place,Rhinelander,Town,WI,2,0,,45.6366,-89.4121,Back for the Hodag fest";
const extraPath = `tests/browser/.run/travel-log-${stamp}-more.csv`; writeFileSync(extraPath, extra);
await B.page.getByLabel("Travel log file").setInputFiles(extraPath);
await B.page.waitForFunction(() => /Imported|Couldn't|Nothing/.test(document.querySelector("[role=status]")?.textContent ?? ""), null, { timeout: 30000 });
const mergedSaid = await B.page.locator("[role=status]").first().innerText();
await B.page.waitForTimeout(1500);
const town = (await marksOf(B.page)).find((m) => m.name === "Rhinelander");
check("a place already here gets only the new visit", /1 already here got more visits/.test(mergedSaid) && town?.visits.length === 2 && town.visits[1][1] === "Back for the Hodag fest", { mergedSaid, town });

// 5. Not a travel log.
const badPath = `tests/browser/.run/not-a-log-${stamp}.csv`; writeFileSync(badPath, "name,score\nbob,3\n");
await B.page.getByLabel("Travel log file").setInputFiles(badPath);
await B.page.waitForTimeout(1500);
check("a file that isn't a travel log is refused, kindly", /isn't a travel log/.test(await B.page.locator("[role=status]").first().innerText()));
check("no page errors", !A.errs.length && !B.errs.length, [...A.errs, ...B.errs]);
console.log(fails ? `${fails} FAILED` : "ALL PASS");
await browser.close();
