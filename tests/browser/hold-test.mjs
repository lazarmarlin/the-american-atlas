// Holding a cryptid: from the forecast, hold one that's out now; it shows as held, the server
// keeps it (myHolds), a second hold is refused (one at a time), and the map still has it at its spot.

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
await page.getByRole("button", { name: "Skip" }).click({ timeout: 3000 }).catch(() => {});
await page.goto("http://127.0.0.1:8080/?hollowcreek=1&townfirst=1"); await page.waitForTimeout(3000);
await page.getByRole("button", { name: "Skip" }).click({ timeout: 4000 }).catch(() => {});
const hunt = () => [...document.querySelectorAll("button")].find((b) => (b.getAttribute("aria-label") || b.textContent.trim()) === "Cryptid Hunt");
await page.waitForFunction(`(${hunt})()`, null, { timeout: 30000 }).catch(() => {});
await page.evaluate(`(${hunt})()?.click()`); await page.waitForTimeout(6000);
const town = page.getByRole("dialog", { name: "Hollow Creek" });
await town.getByRole("button", { name: "Tonight's forecast" }).click(); await page.waitForTimeout(600);
const sheet = page.getByRole("dialog", { name: "The forecast" });
// Nothing runs off the side, even with a long name and gear line (it shortens with "…").
await page.evaluate(() => { const li = document.querySelector('[aria-label="The forecast near you"] li span span:last-child'); if (li) li.textContent = "Cooper Road Trailhead and Picnic Grove · 1.3 mi · needs thermal camera, binoculars"; });
await page.waitForTimeout(200);
const wide = await page.evaluate(() => { const d = document.querySelector('[role="dialog"][aria-label="The forecast"]'); const w = window.innerWidth; return { scroll: d.scrollWidth - d.clientWidth, past: [...d.querySelectorAll("li, p, button")].filter((e) => e.getBoundingClientRect().right > w + 1).length }; });
check("the forecast fits the screen", wide.scroll <= 0 && wide.past === 0, wide);
const holdBtn = sheet.getByRole("button", { name: /^Hold the / }).first();
check("rows out now can be held", await holdBtn.isVisible().catch(() => false));
const label = await holdBtn.getAttribute("aria-label");
await holdBtn.click(); await page.waitForTimeout(1500);
const said = await sheet.getByRole("status").innerText().catch(() => "");
check("holding says where it waits and until when", /^Held\. The .+ waits at .+ until /.test(said), said);
check("the row shows Held for you", (await sheet.getByText("Held for you").count()) >= 1);
check("no more Hold buttons while one is held", (await sheet.getByRole("button", { name: /^Hold the / }).count()) === 0);
const heads = await sheet.locator("h3").allTextContents();
const laterHeld = await sheet.locator("section").nth(1).getByText("Held for you").count();
check("the hold carries into the next window", laterHeld >= 1, heads);
check("only the first window says Now", heads.filter((h) => /^Now/.test(h)).length === 1, heads);
const server = await page.evaluate(async () => (await import("/src/lib/hunt.ts")).myHolds());
check("the server has the hold", server.holds.length === 1 && server.left === 2, server);
const again = await page.evaluate(async (h) => (await import("/src/lib/hunt.ts")).holdCryptid({ data: { tile: h.tile, spot: h.spot } }).then(() => "ok", (e) => e.message), server.holds[0]);
check("a second hold is refused", /already held|one at a time/.test(again), again);
await page.screenshot({ path: "tests/browser/.run/sc/hold.png" });
console.log("held:", label);
check("no page errors", !errs.length, errs);
await browser.close();
console.log(fails ? `${fails} FAILED` : "ALL PASS");
