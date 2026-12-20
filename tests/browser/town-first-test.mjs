// The town is the Hunt's main screen: opening the Hunt lands in Hollow Creek, Head out hunting goes
// to the map, the map's Basecamp button comes back to town, and "Out there now" sends you out when
// something's nearby. (The test server starts with town-first off; ?townfirst=1 turns it on here.)
import { chromium } from "playwright";
const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH || undefined });
let fails = 0; const check = (l, c, x) => { if (!c) fails++; console.log((c ? "PASS " : "FAIL ") + l, c ? "" : JSON.stringify(x ?? "").slice(0, 300)); };
const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, geolocation: { latitude: 45.6366, longitude: -89.4121, accuracy: 8 }, permissions: ["geolocation"] });
const page = await ctx.newPage(); await page.addInitScript(() => localStorage.setItem("hunt-town-all-open", "1")); const errs = []; page.on("pageerror", (e) => errs.push(e.message));
await page.goto("http://127.0.0.1:8080/?hollowcreek=1&townfirst=1"); await page.waitForTimeout(3000);
await page.evaluate(() => localStorage.setItem("hunt-walkthrough", "done")); // walkthrough-test covers that
await page.evaluate(async (email) => fetch("/api/auth/sign-up/email", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ email, password: "correct-horse-9", name: "tf" }) }), `tf-${Date.now()}@test.dev`);
// Forty spots right around you (as the hunt test seeds them), so something's out this window.
await page.evaluate(async () => {
  const H = { lat: 45.6366, lon: -89.4121 }; const ft = (f, lat = true) => (lat ? f / 364000 : f / (364000 * Math.cos((H.lat * Math.PI) / 180)));
  const tile = (await import("/src/lib/cryptids.ts")).huntTile(H.lat, H.lon);
  const spots = []; for (let i = 0; i < 40; i++) spots.push([`osm:n${300000 + i}`, i % 2 ? "woods" : "park", `Spot ${i}`, +(H.lat + ft(400 + (i % 5) * 300)).toFixed(5), +(H.lon + ft((i % 7) * 200, false)).toFixed(5)]);
  await (await import("/src/lib/hunt.ts")).devHuntSpots({ data: { tile, spots } });
});
await page.evaluate(() => localStorage.setItem("hunt-delivery-day", new Date().toDateString())); await page.goto("http://127.0.0.1:8080/?hollowcreek=1&townfirst=1"); await page.waitForTimeout(3500);
await page.getByRole("button", { name: "Skip" }).click({ timeout: 3000 }).catch(() => {});
const hunt = () => [...document.querySelectorAll("button")].find((b) => (b.getAttribute("aria-label") || b.textContent.trim()) === "Cryptid Hunt");
await page.waitForFunction(`(${hunt})()`, null, { timeout: 30000 }).catch(() => {});
await page.evaluate(`(${hunt})()?.click()`); await page.waitForTimeout(2500);
const town = page.getByRole("dialog", { name: "Hollow Creek" });
check("opening the Hunt lands in town", await town.isVisible());
await page.screenshot({ path: "tests/browser/.run/sc/town-first.png" });
await town.getByRole("button", { name: /^Head out/ }).click(); await page.waitForTimeout(1200);
check("Head out hunting goes to the map", !(await town.isVisible()) && (await page.getByRole("button", { name: "Into town" }).count()) === 1);
await page.getByRole("button", { name: "Into town" }).click(); await page.waitForTimeout(1200);
check("the map's Basecamp button comes back to town", await town.isVisible());
// Something out nearby: the strip shows it, and Go heads out.
await page.waitForTimeout(4000);

// The forecast: the next 8 hours at spots near you, window by window.
const fc = town.getByRole("button", { name: "Tonight's forecast" });
check("town shows a forecast button", await fc.isVisible().catch(() => false));
if (await fc.isVisible().catch(() => false)) {
  await fc.click(); await page.waitForTimeout(600);
  const sheet = page.getByRole("dialog", { name: "The forecast" });
  check("the forecast opens", await sheet.isVisible());
  const heads = await sheet.locator("h3").allTextContents();
  check("it covers more than one window", heads.length >= 2, heads);
  check("the first window is now", /^Now, until/.test(heads[0] ?? ""), heads);
  check("rows name a spot and distance", /(right here| mi)/.test(await sheet.locator("li").first().innerText()));
  await page.screenshot({ path: "tests/browser/.run/sc/forecast.png" });
  await sheet.getByRole("button", { name: "Close" }).click(); await page.waitForTimeout(400);
}

const strip = town.getByRole("button", { name: /^Head out: something at/ });
if (await strip.count()) {
  check("Head out names a spot near you", /Head out: something at .+, (right here|[\d.]+ miles)/.test(await strip.getAttribute("aria-label")));
  await page.screenshot({ path: "tests/browser/.run/sc/town-out-there.png" });
  await strip.click(); await page.waitForTimeout(1000);
  check("…and Go heads out to the map", !(await town.isVisible()));
} else console.log("(nothing out near the test spot this window: strip not shown, which is right)");
// Off switch: ?townfirst=0 opens the map first.
await page.goto("http://127.0.0.1:8080/?hollowcreek=1&townfirst=0"); await page.waitForTimeout(3500);
await page.waitForFunction(`(${hunt})()`, null, { timeout: 30000 }).catch(() => {});
await page.evaluate(`(${hunt})()?.click()`); await page.waitForTimeout(2500);
check("?townfirst=0 opens on the map", !(await town.isVisible()));
check("no page errors", !errs.length, errs);
await browser.close();
console.log(fails ? `${fails} FAILED` : "ALL PASS");
process.exit(fails ? 1 : 0);
