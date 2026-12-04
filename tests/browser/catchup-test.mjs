import { chromium } from "playwright";
const BASE = "http://127.0.0.1:8080";
const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH || undefined });
const check = (l, c, x) => console.log((c ? "PASS " : "FAIL ") + l, c ? "" : JSON.stringify(x ?? "").slice(0, 400));
const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, permissions: ["geolocation"], geolocation: { latitude: 0.5, longitude: -150 } });
await ctx.route(/openfreemap/, (r) => r.fulfill({ contentType: "application/json", body: JSON.stringify({ version: 8, sources: {}, layers: [] }) }));
const page = await ctx.newPage(); const errs = []; page.on("pageerror", (e) => errs.push(e.message));
await page.goto(BASE + "/"); await page.waitForTimeout(4500);
await page.evaluate(async () => fetch("/api/auth/sign-up/email", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ email: `cu-${Date.now()}@test.dev`, password: "correct-horse-9", name: "cu" }) }));
await page.goto(BASE + "/"); await page.waitForTimeout(3500);
await page.getByRole("button", { name: "Skip" }).click().catch(() => {});
const call = (mod, fn, data) => page.evaluate(async ([mod, fn, data]) => { try { const m = await import(mod); return { ok: await m[fn](data === undefined ? undefined : { data }) }; } catch (e) { return { err: String(e?.message ?? e) }; } }, [mod, fn, data]);
// A saved place with a history of two visits, and a trip that's recording.
await call("/src/lib/marks.ts", "saveMark", { id: "county:20065", name: "x", category: "county", state: "KS", lat: 39.35, lon: -99.88, sys: "", paths: [], visits: [{ id: "v:one", visitedOn: "2025-06-01", note: "first", photo: "" }, { id: "v:two", visitedOn: "2026-03-01", note: "second", photo: "" }] });
await call("/src/lib/trips.ts", "saveTrip", { id: "t-kansas01", name: "Kansas drive" });
const rec = await call("/src/lib/trips.ts", "setTripRecording", { id: "t-kansas01", on: true });
if (rec.err) console.log("recording", rec.err);
await page.evaluate(async () => { const { useSettings } = await import("/src/lib/atlas-settings.ts"); useSettings.getState().setTrackTravel(true); });
await page.waitForTimeout(800);
// Cold start with a slow network: the drive replay arrives before the saved places load.
await page.route(/_serverFn/, async (r) => { await new Promise((res) => setTimeout(res, 2500)); await r.continue(); });
await page.reload();
const yesterday = Date.now() - 26 * 3600 * 1000;
await page.waitForFunction(() => typeof window.atlasPushFixes === "function", null, { timeout: 30000 });
await page.evaluate((t) => window.atlasPushFixes([
  { lat: 39.35, lon: -99.88, t },               // Graham County: already saved
  { lat: 39.3908, lon: -99.6175, t: t + 60000 }, // Nicodemus NHS: new
]), yesterday);
await page.unroute(/_serverFn/);
await page.waitForTimeout(14000);
const marks = (await call("/src/lib/marks.ts", "listMarks")).ok;
const graham = marks.find((m) => m.id === "county:20065");
check("an already-saved place keeps its visit history", graham?.visits?.length === 2 && graham.visits[0].note === "first", graham?.visits);
const nico = marks.find((m) => m.id === "p:historic:KS:nicodemus");
const ymd = await page.evaluate((t) => { const d = new Date(t); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`; }, yesterday);
check("a new place passed while closed is added", !!nico, marks.map((m) => m.id));
check("dated the day it was passed", nico?.visits?.[0]?.visitedOn === ymd, nico?.visits);
const trips = (await call("/src/lib/trips.ts", "listTrips")).ok;
const stops = trips.find((t) => t.id === "t-kansas01")?.stops.map((s) => s.poiId) ?? [];
check("the recording trip gets both places", stops.includes("p:historic:KS:nicodemus") && stops.includes("county:20065"), stops);
const shown = await page.evaluate(() => document.body.innerText);
check("the app shows it after the load (not wiped by the refresh)", /Nicodemus National Historic Site/.test(shown) || /Added/.test(shown), shown.slice(0, 300));
await page.reload(); await page.waitForTimeout(5000);
const local = await page.evaluate(async () => { const { readVault } = await import("/src/lib/vault.ts"); const v = await readVault(); return { marks: v.marks.map((m) => m.id), pending: v.pending }; });
check("the device copy has it too", local.marks.includes("p:historic:KS:nicodemus") && local.marks.includes("county:20065"), local);
check("no page errors", !errs.length, errs);
await browser.close();
