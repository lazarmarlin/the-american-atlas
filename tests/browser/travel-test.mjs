// Going to a screen in another building shows you walking over (the street closing in on it, its
// sign), and the screen says where it is; back comes back to where you were. The darkroom has a
// door to the photo desk at the Bureau; back from the desk is the darkroom again.
import { chromium } from "playwright";
let fails = 0; const check = (l, c, x) => { if (!c) fails++; console.log((c ? "PASS " : "FAIL ") + l, c ? "" : JSON.stringify(x ?? "").slice(0, 400)); };
const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH || undefined });
const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, geolocation: { latitude: 45.6366, longitude: -89.4121 }, permissions: ["geolocation"] });
await ctx.route(/openfreemap/, (r) => r.fulfill({ contentType: "application/json", body: JSON.stringify({ version: 8, sources: {}, layers: [] }) }));
const page = await ctx.newPage(); await page.addInitScript(() => localStorage.setItem("hunt-town-all-open", "1"));
const errs = []; page.on("pageerror", (e) => errs.push(e.message));
const S = "tests/browser/.run/sc/tr-";
await page.goto("http://127.0.0.1:8080/?hollowcreek=1&townfirst=1"); await page.waitForTimeout(2500);
await page.evaluate(() => localStorage.setItem("hunt-walkthrough", "done"));
await page.evaluate(async (email) => fetch("/api/auth/sign-up/email", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ email, password: "correct-horse-9", name: "Walker" }) }), `tr-${Date.now()}@test.dev`);
await page.goto("http://127.0.0.1:8080/?hollowcreek=1&townfirst=1"); await page.waitForTimeout(3000);
await page.getByRole("button", { name: "Skip" }).click({ timeout: 3000 }).catch(() => {});
const hunt = () => [...document.querySelectorAll("button")].find((b) => (b.getAttribute("aria-label") || b.textContent.trim()) === "Cryptid Hunt");
await page.waitForFunction(`(${hunt})()`, null, { timeout: 30000 }).catch(() => {});
await page.evaluate(`(${hunt})()?.click()`); await page.waitForTimeout(6000);
const town = page.getByRole("dialog", { name: "Hollow Creek" });
// Home, the darkroom, then its door to the photo desk.
await town.getByRole("button", { name: /^Your station\./ }).first().click(); await page.waitForTimeout(2500);
await town.getByRole("button", { name: /^The darkroom/ }).first().click(); await page.waitForTimeout(2500);
await page.getByRole("button", { name: /^The photo desk/ }).click(); await page.waitForTimeout(700);
const walk = page.getByRole("status", { name: "Walking over to The Bureau" });
check("walking over to the Bureau", await walk.isVisible());
await page.screenshot({ path: S + "walk-1.png" });
await page.waitForTimeout(700); await page.screenshot({ path: S + "walk-2.png" });
await page.waitForTimeout(1400);
check("…then it's gone", !(await walk.isVisible().catch(() => false)));
const desk = page.getByRole("dialog", { name: "The photo desk" });
check("the photo desk opens, above the darkroom", await desk.isVisible());
check("…and says it's at the Bureau", /At The Bureau/.test(await desk.innerText()), (await desk.innerText()).slice(0, 120));
await page.screenshot({ path: S + "desk.png" });
await page.waitForTimeout(1500);
await page.evaluate(() => import("/src/lib/sheet-back.ts").then((m) => m.hideCoveringSheet())); await page.waitForTimeout(300);
check("back from the desk: you walk back home", await page.getByRole("status", { name: "Back at your station" }).isVisible().catch(() => false));
await page.screenshot({ path: S + "walk-back.png" });
await page.waitForTimeout(2000);
check("back from the desk: the darkroom", await page.getByRole("dialog", { name: "The darkroom" }).isVisible() && !(await desk.isVisible().catch(() => false)));
await page.evaluate(() => import("/src/lib/sheet-back.ts").then((m) => m.hideCoveringSheet())); await page.waitForTimeout(600);
// In a building: its own screens don't walk you anywhere.
await town.getByRole("button", { name: "Back to Main Street" }).click().catch(() => {}); await page.waitForTimeout(500);
await town.getByRole("button", { name: /^The Bureau\./ }).click(); await page.waitForTimeout(900);
await town.getByRole("button", { name: /^Photo desk/ }).first().click(); await page.waitForTimeout(300);
await town.getByRole("button", { name: /^The photo desk/ }).last().click(); await page.waitForTimeout(300);
check("inside the Bureau: no walk to the desk", (await page.getByRole("status", { name: /^Walking over/ }).count()) === 0);
await page.waitForTimeout(1500);
await page.evaluate(() => import("/src/lib/sheet-back.ts").then((m) => m.hideCoveringSheet())); await page.waitForTimeout(300);
check("…nor back from it", (await page.getByRole("status").filter({ hasText: /walk back|Back home/ }).count()) === 0);
await page.waitForTimeout(200);
await town.getByRole("button", { name: "Back to Main Street" }).click().catch(() => {}); await page.waitForTimeout(500);
// The directory: from the street to a building.
await town.getByRole("button", { name: "Town directory" }).click(); await page.waitForTimeout(500);
await page.screenshot({ path: S + "dir.png" });
console.log("scroll", await page.evaluate(() => [scrollX, document.documentElement.scrollWidth, innerWidth]));
await page.getByRole("dialog", { name: "Town directory" }).getByRole("button", { name: /^Insurance/ }).click(); await page.waitForTimeout(400);
await page.screenshot({ path: S + "dir-walk.png" });
check("from the directory: walking over to Sasquatch Mutual", await page.getByRole("status", { name: "Walking over to Sasquatch Mutual" }).isVisible());
check("no page errors", !errs.length, errs);
console.log(fails ? `${fails} FAILED` : "ALL PASS");
await browser.close();
