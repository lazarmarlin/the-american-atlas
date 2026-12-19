import { chromium } from "playwright";
const BASE = "http://127.0.0.1:8080";
let fails = 0; const check = (n, ok, d) => { console.log((ok ? "PASS " : "FAIL ") + n + (ok || d === undefined ? "" : " :: " + JSON.stringify(d).slice(0, 300))); if (!ok) fails++; };
const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH || undefined });
const ctx = await browser.newContext({ viewport: { width: 390, height: 844 } });
await ctx.route(/openfreemap/, (r) => r.fulfill({ contentType: "application/json", body: JSON.stringify({ version: 8, sources: {}, layers: [] }) }));
const page = await ctx.newPage(); const errs = []; page.on("pageerror", (e) => errs.push(e.message));
await page.goto(BASE + "/"); await page.waitForTimeout(3000);
await page.evaluate(async (email) => fetch("/api/auth/sign-up/email", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ email, password: "correct-horse-9", name: "Alerty" }) }), `al-${Date.now()}@test.dev`);
await page.evaluate(() => localStorage.setItem("hunt-delivery-day", new Date().toDateString()));
await page.goto(BASE + "/"); await page.waitForTimeout(3500);
await page.getByRole("button", { name: "Skip" }).click().catch(() => {});
const ROWS = ["Places added", "Friends sharing", "On this day", "Daily heads-up", "Trail cam sightings", "Cryptid radar", "The local paper", "Critter replies", "Share alerts", "Fund alerts"];

// The rule: hunt notes fall under their switch by key.
const kinds = await page.evaluate(async () => { const a = await import("/src/lib/alert-prefs.ts"); return ["trailcam:c1:5", "paper:x", "radar:k", "critter:9", "shares:1:2", "funds:1:x", "daily-x"].map(a.huntKindOf); });
check("hunt notes sort under their switch", JSON.stringify(kinds) === JSON.stringify(["trailcam", "paper", "radar", "critter", null, null, null]), kinds);

// 1. In the hunt: Money › Wallet has one Alerts row, which opens all of them.
await page.getByRole("navigation", { name: "Main" }).getByRole("button", { name: "Map" }).click().catch(() => {}); await page.getByRole("button", { name: "Cryptid Hunt" }).click(); await page.waitForTimeout(3000);
await page.getByRole("button", { name: "Basecamp" }).click(); await page.waitForTimeout(800);
await page.getByRole("tab", { name: "Money" }).click(); await page.waitForTimeout(1500);
check("the old switches are gone from Wallet", (await page.getByRole("checkbox", { name: "Share alerts" }).count()) === 0 && (await page.getByRole("checkbox", { name: "Daily heads-up" }).count()) === 0);
await page.getByRole("button", { name: /^Alerts/ }).click(); await page.waitForTimeout(700);
const sheet = page.getByRole("dialog", { name: "Alerts" });
const have = [];
for (const r of ROWS) if ((await sheet.getByRole("checkbox", { name: r, exact: true }).count()) === 1) have.push(r);
check("every alert has a switch on the one screen", have.length === ROWS.length, ROWS.filter((r) => !have.includes(r)));
const defaults = await Promise.all(ROWS.map((r) => sheet.getByRole("checkbox", { name: r, exact: true }).isChecked()));
check("all on to start but fund alerts", defaults.every((v, i) => v === (ROWS[i] !== "Fund alerts")), defaults);
await page.screenshot({ path: "tests/browser/.run/sc/alerts-sheet.png" });
await sheet.getByRole("checkbox", { name: "Trail cam sightings" }).uncheck(); await page.waitForTimeout(300);
await sheet.getByRole("checkbox", { name: "Places added" }).uncheck(); await page.waitForTimeout(300);
const saved = await page.evaluate(async () => { const a = await import("/src/lib/alert-prefs.ts"); return [localStorage.getItem("alert-off:trailcam"), a.alertOn("trailcam"), a.alertOn("places"), a.alertOn("paper")]; });
check("switching off is saved", JSON.stringify(saved) === JSON.stringify(["1", false, false, true]), saved);
await sheet.evaluate((el) => el.scrollTo(0, 99999)).catch(() => {});
await page.screenshot({ path: "tests/browser/.run/sc/alerts-sheet-2.png" });

// 2. Settings › Alerts: the same screen, the same switches.
await page.goto(BASE + "/?settings=menu"); await page.waitForTimeout(3000);
await page.getByRole("button", { name: "Skip" }).click().catch(() => {});
await page.getByRole("button", { name: /^Alerts/ }).click(); await page.waitForTimeout(1200);
check("Settings › Alerts opens", (await page.getByRole("heading", { name: "Alerts", level: 1 }).count()) === 1);
const two = await Promise.all(["Trail cam sightings", "Places added", "Share alerts"].map((r) => page.getByRole("checkbox", { name: r, exact: true }).isChecked()));
check("same switches, same state", JSON.stringify(two) === "[false,false,true]", two);
await page.getByRole("checkbox", { name: "Trail cam sightings" }).check(); await page.waitForTimeout(300);
check("back on from Settings", (await page.evaluate(() => localStorage.getItem("alert-off:trailcam"))) === null);
await page.screenshot({ path: "tests/browser/.run/sc/alerts-settings.png", fullPage: true });
await page.goto(BASE + "/?settings=tracking"); await page.waitForTimeout(2000);
check("Tracking no longer holds alerts", (await page.getByText("On this day", { exact: true }).count()) === 0);

check("no page errors", !errs.length, errs);
console.log(fails ? `${fails} FAILED` : "ALL PASS"); await browser.close();
