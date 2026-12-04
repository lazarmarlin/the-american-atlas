import { chromium } from "playwright";
const BASE = "http://127.0.0.1:8080";
const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH || undefined });
const check = (l, c, x) => console.log((c ? "PASS " : "FAIL ") + l, c ? "" : JSON.stringify(x ?? "").slice(0, 400));
const ctx = await browser.newContext({ viewport: { width: 400, height: 860 }, permissions: ["geolocation"], geolocation: { latitude: 37.17, longitude: -101.6 } });
await ctx.route(/openfreemap/, (r) => r.fulfill({ contentType: "application/json", body: JSON.stringify({ version: 8, sources: {}, layers: [] }) }));
await ctx.addInitScript(() => { window.__said = []; const synth = { speak: (u) => window.__said.push(u.text), cancel() {} }; Object.defineProperty(window, "speechSynthesis", { value: synth, configurable: true }); window.SpeechSynthesisUtterance = function (t) { this.text = t; }; });
const page = await ctx.newPage(); const errs = []; page.on("pageerror", (e) => errs.push(e.message));
await page.clock.install();
await page.goto(BASE + "/"); await page.waitForTimeout(4500);
await page.evaluate(async (email) => fetch("/api/auth/sign-up/email", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ email, password: "correct-horse-9", name: "lazar" }) }), `drv-${Date.now()}@test.dev`);
await page.goto(BASE + "/"); await page.waitForTimeout(3500);
await page.getByRole("button", { name: "Skip" }).click().catch(() => {});
// motion maths
const unit = await page.evaluate(async () => {
  const m = await import("/src/lib/motion.ts");
  m.resetMotion?.(); // (gone: a fresh page starts empty)
  const now = Date.now();
  const fixes = []; for (let i = 0; i <= 18; i++) fixes.push({ lat: 37.17, lon: -101.6 + i * 0.0015, t: now - (90 - i * 5) * 1000 });
  m.noteMotion(fixes);
  const out = { mph: Math.round(m.speedMph()), heading: Math.round(m.heading()), z60: m.zoomForSpeed(60, undefined), z30: m.zoomForSpeed(30, undefined), z10: m.zoomForSpeed(10, undefined), hold: m.zoomForSpeed(43, 14), far: m.zoomForSpeed(60, 15) };
  m.resetMotion?.(); // (gone: a fresh page starts empty)
  return out;
});
check("speed from fixes ≈ 60 mph", unit.mph >= 55 && unit.mph <= 65, unit);
check("heading east ≈ 90°", Math.abs(unit.heading - 90) <= 3, unit);
check("zoom by speed (highway further out, town closer, no flicker at the line)", unit.z60 < unit.z30 && unit.z30 < unit.z10 && unit.hold === 14 && unit.far === 13.3, unit);
// app: tracking on, voice on, auto drive on (default)
await page.evaluate(async () => { const { useSettings } = await import("/src/lib/atlas-settings.ts"); useSettings.getState().setTrackTravel(true); localStorage.setItem("atlas.drive-settings", JSON.stringify({ voice: "all", autoDrive: true, headingUp: true })); });
await page.reload(); await page.waitForFunction(() => typeof window.atlasPushFixes === "function", null, { timeout: 30000 }); await page.waitForTimeout(8000);
const drive = async (fromSec, toSec, lon0, lat = 37.17, step = 0.0015) => { const now = await page.evaluate(() => Date.now()); const f = []; for (let s = fromSec; s <= toSec; s += 5) f.push({ lat, lon: lon0 + ((s - fromSec) / 5) * step, t: now - (toSec - s) * 1000 }); await page.evaluate((f) => window.atlasPushFixes(f), f); return f[f.length - 1].lon; };
let lon = await drive(0, 90, -101.6);
await page.waitForTimeout(6000);
console.log("done buttons:", await page.getByRole("button", { name: "Done", exact: true }).count());
check("Drive mode turned itself on at 60 mph", (await page.getByRole("button", { name: "Done", exact: true }).count()) >= 1);
lon = await drive(0, 20, lon); await page.waitForTimeout(3000);
const hud = await page.locator("div.rounded-card", { hasText: "mph" }).first().innerText();
check("dashboard: speed, today's places/pts/mi", /\d+\s*mph/.test(hud) && /places/i.test(hud) && /pts/i.test(hud) && /mi/i.test(hud), hud);
const cam = await page.evaluate(() => ({ bearing: Math.round(window.__atlasMap.getBearing()), zoom: +window.__atlasMap.getZoom().toFixed(1) }));
check("map faces east and is zoomed out for the highway", Math.abs(((cam.bearing + 360) % 360) - 90) <= 12 && cam.zoom <= 13.4, cam);
check("next county shows with an arrow", /Next county/i.test(hud), hud);
console.log("coming up:", /Coming up/i.test(hud) ? hud.split(/Coming up/i)[1].split("\n").slice(0, 4).join(" | ") : "(none)");
await page.screenshot({ path: "tests/browser/.run/sc/j1-drive.png" });
// keep driving east into the next county; the voice should speak it
for (let k = 0; k < 6; k++) { lon = await drive(0, 60, lon); await page.waitForTimeout(2500); }
const said = await page.evaluate(() => window.__said);
check("voice announced something from the drive", said.length >= 1, said);
console.log("said:", JSON.stringify(said).slice(0, 400));
// parked for 6 minutes: Drive mode turns itself off
{ const before = await page.evaluate(() => Date.now()); await page.clock.fastForward("06:10"); const f = []; for (let s = 10; s <= 370; s += 30) f.push({ lat: 37.17, lon, t: before + s * 1000 }); await page.evaluate((f) => window.atlasPushFixes(f), f); }
await page.waitForTimeout(3000);
check("parked a while: Drive mode turned itself off", (await page.getByRole("button", { name: "Done", exact: true }).count()) === 0, await page.getByRole("button", { name: "Done", exact: true }).count());
const cam2 = await page.evaluate(() => Math.round(window.__atlasMap.getBearing()));
check("north back up after Drive mode", Math.abs(cam2) <= 1, cam2);
// Done while moving: stays off
const drive2 = async (n, lon0) => { await page.clock.fastForward("01:40"); const base = (await page.evaluate(() => Date.now())) - n * 5000; const f = []; for (let i = 0; i <= n; i++) f.push({ lat: 37.17, lon: lon0 + i * 0.0015, t: base + i * 5000 }); await page.evaluate((f) => window.atlasPushFixes(f), f); return f[f.length - 1].lon; };
lon = await drive2(18, lon); await page.waitForTimeout(3000);
await page.getByRole("button", { name: "Done", exact: true }).click(); await page.waitForTimeout(500);
lon = await drive2(12, lon); await page.waitForTimeout(3000);
check("Done while moving: doesn't turn straight back on", (await page.getByRole("button", { name: "Done", exact: true }).count()) === 0);
// settings
await page.goto(BASE + "/?settings=tracking"); await page.waitForTimeout(3500);
check("Settings: Driving section with voice levels and both switches", (await page.getByRole("radio", { name: "Highlights" }).count()) === 1 && (await page.getByRole("switch", { name: /Drive mode turns on by itself/ }).count()) === 1 && (await page.getByRole("switch", { name: /Map faces the way/ }).count()) === 1);
await page.getByRole("switch", { name: /Drive mode turns on by itself/ }).click();
check("auto Drive mode can be turned off", (await page.evaluate(() => JSON.parse(localStorage.getItem("atlas.drive-settings")).autoDrive)) === false);
check("no page errors", !errs.length, errs);
await browser.close();
