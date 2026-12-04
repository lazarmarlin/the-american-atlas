import { chromium } from "playwright";
const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH || undefined, args: ["--use-gl=swiftshader","--enable-webgl","--ignore-gpu-blocklist"] });
const check = (l, c, x) => console.log((c ? "PASS " : "FAIL ") + l, c ? "" : JSON.stringify(x ?? "").slice(0, 400));
const ctx = await browser.newContext({ viewport: { width: 360, height: 780 }, permissions: ["geolocation"], geolocation: { latitude: 38.0, longitude: -100.3 } });
await ctx.route(/openfreemap/, (r) => r.fulfill({ contentType: "application/json", body: JSON.stringify({ version: 8, sources: {}, layers: [] }) }));
const p = await ctx.newPage(); const errs = []; p.on("console", (m) => { if (m.text().startsWith("[dot]")) console.log(m.text().slice(0, 300)); }); p.on("pageerror", (e) => errs.push(e.message));
await p.goto("http://127.0.0.1:8080/"); await p.waitForTimeout(4500);
await p.evaluate(async () => fetch("/api/auth/sign-up/email", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ email: "sd-" + Date.now() + "@test.dev", password: "correct-horse-9", name: "sd" }) }));
await p.goto("http://127.0.0.1:8080/"); await p.waitForTimeout(4000); await p.getByRole("button", { name: "Skip" }).click().catch(() => {});
await p.evaluate(async () => { const { useSettings } = await import("/src/lib/atlas-settings.ts"); useSettings.getState().setTrackTravel(true); });
await p.reload(); await p.waitForFunction(() => typeof window.atlasPushFixes === "function", null, { timeout: 30000 }); await p.waitForTimeout(3000);
const dot = () => p.evaluate(() => window.__atlasMap.getSource("you").serialize().data.features.length);
// Driving in, then stopped: no more fixes.
for (let i = 0; i < 5; i++) { await p.evaluate((lon) => window.atlasPushFixes([{ lat: 38.0, lon, t: Date.now() }]), -100.35 + i * 0.01); await p.waitForTimeout(800); }
check("dot shows while moving", (await dot()) === 1);
await p.waitForTimeout(10000);
check("dot still there when stopped", (await dot()) === 1);
// The phone's log is read back after the app was away: older locations, miles back.
const here = await p.evaluate(() => window.__atlasMap.getSource("you").serialize().data.features[0]?.geometry.coordinates);
const old = []; for (let i = 0; i < 5; i++) old.push({ lat: 38.3, lon: -100.9 + i * 0.01, t: Date.now() - 3600000 + i * 1000 });
await p.evaluate((fx) => window.atlasPushFixes(fx), old); await p.waitForTimeout(3000);
const after = await p.evaluate(() => window.__atlasMap.getSource("you").serialize().data.features[0]?.geometry.coordinates);
check("older locations read back later don't move the dot away from where you are", after && Math.abs(after[0] - here[0]) < 0.001 && Math.abs(after[1] - here[1]) < 0.001, { here, after });
// The app goes to the background and comes back while you sit still (tracking restarts, no new fixes).
await p.evaluate(() => { Object.defineProperty(document, "visibilityState", { configurable: true, get: () => "hidden" }); document.dispatchEvent(new Event("visibilitychange")); });
await p.waitForTimeout(1500);
await p.evaluate(() => { Object.defineProperty(document, "visibilityState", { configurable: true, get: () => "visible" }); document.dispatchEvent(new Event("visibilitychange")); window.dispatchEvent(new Event("focus")); });
await p.waitForTimeout(5000);
check("dot comes back after returning to the app, standing still", (await dot()) === 1);
// The app is updated and opened again while parked: no new location comes in (here: none at all).
await ctx.addInitScript(() => { const never = () => 1; Object.defineProperty(navigator, "geolocation", { configurable: true, value: { getCurrentPosition: () => {}, watchPosition: never, clearWatch: () => {} } }); });
await p.reload(); await p.waitForFunction(() => window.__atlasMap, null, { timeout: 30000 }); await p.waitForTimeout(4000);
const cold = await p.evaluate(() => window.__atlasMap.getSource("you").serialize().data.features[0]?.geometry.coordinates);
check("opening the app parked: the marker is there right away, where you were", cold && Math.abs(cold[0] - here[0]) < 0.001, { cold, here });
await p.screenshot({ path: "tests/browser/.run/sc/m1-parked.png" });
console.log("layers:", await p.evaluate(() => window.__atlasMap.getStyle().layers.map((l) => l.id).join(" > ")));
check("no page errors", !errs.length, errs);
await browser.close();
