import { chromium } from "playwright";
const BASE = "http://127.0.0.1:8080";
const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH || undefined, args: ["--use-gl=swiftshader","--enable-webgl","--ignore-gpu-blocklist"] });
const check = (l, c, x) => console.log((c ? "PASS " : "FAIL ") + l, c ? "" : JSON.stringify(x ?? "").slice(0, 400));
const ctx = await browser.newContext({ viewport: { width: 360, height: 780 }, acceptDownloads: true, permissions: ["geolocation"], geolocation: { latitude: 36.68, longitude: -101.48 } });
await ctx.route(/openfreemap/, (r) => r.fulfill({ contentType: "application/json", body: JSON.stringify({ version: 8, sources: {}, layers: [] }) }));
const page = await ctx.newPage(); const errs = []; page.on("pageerror", (e) => errs.push(e.message));
await page.goto(BASE + "/"); await page.waitForTimeout(4500);
await page.evaluate(async (email) => fetch("/api/auth/sign-up/email", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ email, password: "correct-horse-9", name: "lazar" }) }), `gps-${Date.now()}@test.dev`);
await page.goto(BASE + "/"); await page.waitForTimeout(3500);
await page.getByRole("button", { name: "Skip" }).click().catch(() => {});
// --- 1. the detector on its own
const unit = await page.evaluate(async () => {
  const { detectStops } = await import("/src/lib/stop-detect.ts");
  const T = Date.UTC(2026, 10, 25, 18, 0);
  const m = 60_000;
  const at = (lat, lon, min) => ({ lat, lon, t: T + min * m });
  const jitter = (min) => at(36.6825 + Math.sin(min) * 0.0003, -101.4812 + Math.cos(min) * 0.0003, min);
  const out = {};
  // a) parked 30 min, fixes every 2 min with GPS wobble, then drive off
  let f = [at(36.60, -101.40, -10)]; for (let i = 0; i <= 30; i += 2) f.push(jitter(i)); f.push(at(36.70, -101.40, 34));
  out.a = detectStops(null, f).stops.map((s) => Math.round((s.end - s.start) / m));
  // b) no fixes at all while parked: arrive, 40 min later a fix 80 m away as you leave
  out.b = detectStops(null, [at(36.6825, -101.4812, 0), at(36.6832, -101.4812, 40), at(36.75, -101.48, 48)]).stops.map((s) => Math.round((s.end - s.start) / m));
  // c) arrive, then nothing for 60 min, next fix 20 km away: you left ~30 min before
  out.c = detectStops(null, [at(36.6825, -101.4812, 0), at(36.6825 + 0.18, -101.4812, 60)]).stops.map((s) => Math.round((s.end - s.start) / m));
  // d) a 3-minute red light: not a stop
  out.d = detectStops(null, [at(36.6825, -101.4812, 0), at(36.6826, -101.4812, 3), at(36.70, -101.4812, 6)]).stops.length;
  // e) the same batch read twice: one stop, not two
  const first = detectStops(null, f);
  out.e = first.stops.length + detectStops(first.cluster, f).stops.length;
  return out;
});
check("parked 30 min with GPS wobble → one ~30-min stop", unit.a.length === 1 && unit.a[0] >= 29 && unit.a[0] <= 34, unit.a);
check("no fixes while parked (gap) → stop ~40 min", unit.b.length === 1 && unit.b[0] >= 38 && unit.b[0] <= 41, unit.b);
check("gap ending 20 km away → stop up to when you'd have left (~30 min)", unit.c.length === 1 && unit.c[0] >= 25 && unit.c[0] <= 35, unit.c);
check("3-minute red light → no stop", unit.d === 0, unit.d);
check("same fixes twice → still one stop", unit.e === 1, unit.e);
// --- 2. through the app while tracking (Guymon, OK)
await page.evaluate(async () => { localStorage.removeItem("atlas.stop-cluster"); const { useSettings } = await import("/src/lib/atlas-settings.ts"); useSettings.getState().setTrackTravel(true); });
await page.reload(); await page.waitForFunction(() => typeof window.atlasPushFixes === "function", null, { timeout: 30000 }); await page.waitForTimeout(8000);
const now = Date.now();
const fixes = []; for (let i = 0; i <= 24; i += 3) fixes.push({ lat: 36.6825 + (i % 2) * 0.0002, lon: -101.4812, t: now - (40 - i) * 60_000 });
await page.evaluate((f) => window.atlasPushFixes(f), fixes); await page.waitForTimeout(1500);
await page.evaluate((t) => window.atlasPushFixes([{ lat: 36.80, lon: -101.48, t }]), now - 2 * 60_000); await page.waitForTimeout(6000);
const server = await page.evaluate(async () => (await import("/src/lib/stops.ts")).listStops());
check("stop saved to the account, named", server.length === 1 && server[0].label.length > 0 && server[0].state === "OK", server);
console.log("label:", server[0]?.label, "minutes:", server[0] && Math.round((server[0].end - server[0].start) / 60000));
await page.getByRole("button", { name: "Move the menu up" }).click().catch(() => {}); await page.waitForTimeout(600);
await page.getByRole("tab", { name: "Stops", exact: true }).click(); await page.waitForTimeout(800);
check("shows in the Stops view with time and length", (await page.getByText(/\d:\d\d [AP]M · \d+ min/).count()) === 1);
await page.getByRole("button", { name: "Stops", exact: true }).click(); await page.waitForTimeout(400);
await page.getByRole("tab", { name: "Stops", exact: true }).scrollIntoViewIfNeeded();
await page.screenshot({ path: "tests/browser/.run/sc/b1-gps-stops.png" });
await page.getByRole("button", { name: "All", exact: true }).last().click(); await page.waitForTimeout(300);
// --- 3. export
const dl = page.waitForEvent("download", { timeout: 8000 }).catch(() => null);
await page.getByRole("button", { name: "Export" }).click();
const d = await dl;
let csv = ""; if (d) { const fs = await import("node:fs"); csv = fs.readFileSync(await d.path(), "utf8"); }
check("export: a CSV with a header and the stop", /^Date,Time,Type,Name/.test(csv) && /,Stop,/.test(csv), csv.slice(0, 200));
// --- 4. a day on the map
await page.getByRole("button", { name: /^Show .* on the map$/ }).first().click(); await page.waitForTimeout(1500);
check("map button shows that group with a Hide chip", (await page.getByRole("button", { name: /· Hide$/ }).count()) >= 1);
await page.screenshot({ path: "tests/browser/.run/sc/b2-gps-map.png" });
await page.getByRole("button", { name: /· Hide$/ }).first().click(); await page.waitForTimeout(500);
// --- 5. remove a stop
await page.getByRole("button", { name: "Move the menu up" }).click().catch(() => {}); await page.waitForTimeout(600);
await page.getByRole("button", { name: /^Remove the stop at/ }).click(); await page.waitForTimeout(1500);
const after = await page.evaluate(async () => (await import("/src/lib/stops.ts")).listStops());
check("removing a stop takes it off the account", after.length === 0, after);
check("no page errors", !errs.length, errs);
await browser.close();
