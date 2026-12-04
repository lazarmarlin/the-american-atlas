import { chromium } from "playwright";
const BASE = "http://127.0.0.1:8080";
const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH || undefined, args: ["--use-gl=swiftshader","--enable-webgl","--ignore-gpu-blocklist"] });
const check = (l, c, x) => console.log((c ? "PASS " : "FAIL ") + l, c ? "" : JSON.stringify(x ?? "").slice(0, 500));
const ctx = await browser.newContext({ viewport: { width: 400, height: 860 }, permissions: ["geolocation"], geolocation: { latitude: 37.17, longitude: -101.6 } });
await ctx.route(/openfreemap/, (r) => r.fulfill({ contentType: "application/json", body: JSON.stringify({ version: 8, sources: {}, layers: [] }) }));
await ctx.addInitScript(() => {
  // Count writes to the phone's store, and let the test hide the page.
  window.__puts = 0;
  const put = IDBObjectStore.prototype.put;
  IDBObjectStore.prototype.put = function (...args) { if (typeof args[1] === "string" && args[1].startsWith("ghost-trails:")) window.__puts++; return put.apply(this, args); };
  window.__opens = 0;
  const open = IDBFactory.prototype.open;
  IDBFactory.prototype.open = function (...args) { if (args[0] === "american-atlas") window.__opens++; return open.apply(this, args); };
  let state = "visible";
  Object.defineProperty(document, "visibilityState", { get: () => state, configurable: true });
  window.__setVisible = (v) => { state = v ? "visible" : "hidden"; document.dispatchEvent(new Event("visibilitychange")); };
});
const page = await ctx.newPage(); const errs = []; page.on("pageerror", (e) => errs.push(e.message));
await page.goto(BASE + "/"); await page.waitForTimeout(4500);
await page.evaluate(async (email) => fetch("/api/auth/sign-up/email", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ email, password: "correct-horse-9", name: "lazar" }) }), `aud-${Date.now()}@test.dev`);
await page.goto(BASE + "/"); await page.waitForTimeout(3500);
await page.getByRole("button", { name: "Skip" }).click().catch(() => {});

// 1. Today's miles: an older position after a newer one isn't counted (it used to count the road three times).
const miles = await page.evaluate(async () => {
  const d = await import("/src/lib/drive-log.ts");
  d.switchDriveLog(null); d.switchDriveLog("test-user-" + Math.random().toString(36).slice(2));
  const now = Date.now();
  const at = (i, t) => ({ lat: 37.17, lon: -101.6 + i * 0.01, t });   // 0.01° of longitude here ≈ 0.55 mi
  const fwd = []; for (let i = 0; i <= 10; i++) fwd.push(at(i, now - (20 - i) * 1000));
  d.logDrive(fwd);
  const straight = d.todayMiles();
  d.logDrive([at(6, now - 15_000)]);          // a cached spot from a few seconds back
  d.logDrive([at(11, now - 5_000)]);          // then the next real one
  const after = d.todayMiles();
  d.switchDriveLog(null);
  return { straight, after };
});
check("miles: a stale position doesn't add road", Math.abs(miles.straight - 5.5) < 0.3 && Math.abs(miles.after - miles.straight - 0.55) < 0.1, miles);

// 2. Tracking on; the trail grows with every fix but is written at most every 15 s.
await page.evaluate(async () => { const { useSettings } = await import("/src/lib/atlas-settings.ts"); useSettings.getState().setTrackTravel(true); });
await page.reload(); await page.waitForFunction(() => typeof window.atlasPushFixes === "function", null, { timeout: 30000 }); await page.waitForTimeout(8000);
const push = async (n, lon0, gapMs = 400) => { let lon = lon0; for (let i = 0; i < n; i++) { lon += 0.001; await page.evaluate((f) => window.atlasPushFixes([f]), { lat: 37.17, lon, t: await page.evaluate(() => Date.now()) }); await page.waitForTimeout(gapMs); } return lon; };
const before = await page.evaluate(() => ({ puts: window.__puts, opens: window.__opens }));
let lon = await push(20, -101.6);
const after = await page.evaluate(() => ({ puts: window.__puts, opens: window.__opens }));
check("trail: 20 new points → at most 1 write (was one per point)", after.puts - before.puts <= 1, { before, after });
check("trail: no new database connection per write", after.opens - before.opens <= 1, { before, after });
const trailLen = () => page.evaluate(async () => (await import("/src/lib/ghost-trail.ts")).useGhost.getState().live.length);
const drawn = () => page.evaluate(() => { const d = window.__atlasMap.getSource("ghost-live").serialize().data; const line = d?.features?.at(-1)?.geometry?.coordinates ?? []; return line.length ? Math.round(line.at(-1)[0] * 1e4) / 1e4 : 0; });
await page.waitForTimeout(800);
const shown1 = await drawn(); const len1 = await trailLen();
// 3. In the background: the trail keeps recording, nothing is redrawn; leaving writes it straight away.
await page.evaluate(() => window.__setVisible(false)); await page.waitForTimeout(500);
const putsHidden = await page.evaluate(() => window.__puts);
check("leaving the app writes the trail straight away", putsHidden > after.puts, { putsHidden, after });
lon = await push(10, lon, 300); await page.waitForTimeout(600);
const len2 = await trailLen(); const shown2 = await drawn();
check("background: trail still records", len2 > len1, { len1, len2 });
check("background: map's trail isn't redrawn", shown2 === shown1, { shown1, shown2 });
await page.evaluate(() => window.__setVisible(true)); await page.waitForTimeout(1500);
const shown3 = await drawn();
check("back in the app: the trail catches up", shown3 !== shown2 && shown3 !== 0, { shown2, shown3, src: await page.evaluate(() => Object.keys(window.__atlasMap.getStyle().sources).filter((k) => /ghost|trail/i.test(k))) });
// 4. The phone handing over fixes it had queued, after the same stretch was already handled: not counted again.
const replay = await page.evaluate(async () => {
  const d = await import("/src/lib/drive-log.ts");
  const g = (await import("/src/lib/ghost-trail.ts")).useGhost;
  const base = Date.now();
  const stretch = (from, n) => Array.from({ length: n }, (_, i) => ({ lat: 37.3 + (from + i) * 0.004, lon: -101.2, t: base + (from + i) * 1000 }));
  window.atlasPushFixes(stretch(0, 30), true);
  await new Promise((r) => setTimeout(r, 300));
  const m1 = d.todayMiles(); const n1 = g.getState().live.length;
  window.atlasPushFixes(stretch(0, 30), true);       // the same 30 again
  await new Promise((r) => setTimeout(r, 300));
  const m2 = d.todayMiles(); const n2 = g.getState().live.length;
  window.atlasPushFixes(stretch(30, 5), true);       // and on from there
  await new Promise((r) => setTimeout(r, 300));
  return { m1, m2, m3: d.todayMiles(), n1, n2, n3: g.getState().live.length };
});
check("a repeated stretch isn't counted or drawn twice", replay.m2 === replay.m1 && replay.n2 === replay.n1 && replay.m3 > replay.m2 && replay.n3 > replay.n2, replay);
check("no page errors", !errs.length, errs);
await browser.close();
