import { chromium } from "playwright";
const BASE = "http://127.0.0.1:8080";
let fails = 0; const check = (l, c, x) => { if (!c) fails++; console.log((c ? "PASS " : "FAIL ") + l, c ? "" : JSON.stringify(x ?? "").slice(0, 500)); };
const HOME = { lat: 45.6366, lon: -89.4121 };
const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH || undefined });
const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, permissions: ["geolocation"], geolocation: { latitude: HOME.lat, longitude: HOME.lon, accuracy: 8 } });
await ctx.route(/openfreemap/, (r) => r.fulfill({ contentType: "application/json", body: JSON.stringify({ version: 8, sources: {}, layers: [] }) }));
await ctx.route(/open-meteo|nominatim/, (r) => r.fulfill({ contentType: "application/json", body: "{}" }));
const page = await ctx.newPage(); const errs = []; page.on("pageerror", (e) => errs.push(e.message));
await page.goto(BASE + "/"); await page.waitForTimeout(3000);
await page.evaluate(async (email) => fetch("/api/auth/sign-up/email", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ email, password: "correct-horse-9", name: "Manual" }) }), `man-${Date.now()}@test.dev`);
await page.goto(BASE + "/"); await page.waitForTimeout(3500);
await page.getByRole("button", { name: "Skip" }).click().catch(() => {});
await page.getByRole("navigation", { name: "Main" }).getByRole("button", { name: "Map" }).click().catch(() => {}); await page.getByRole("button", { name: "Cryptid Hunt" }).click(); await page.waitForTimeout(4000);
check("first time: the manual nudge", /New to the hunt\?/.test(await page.evaluate(() => document.querySelector('[role="status"]').innerText)));
await page.getByRole("button", { name: "Read" }).click(); await page.waitForTimeout(800);
const man = page.getByRole("dialog", { name: "Field manual" });
let text = await man.innerText();
check("the manual opens on its contents", /Field Manual/i.test(text) && /Getting started/.test(text) && /Hunt spots and tracks/.test(text) && /Playing safe and fair/.test(text), text.slice(0, 300));
await page.screenshot({ path: "tests/browser/.run/cam/manual-top.png" });
// Open every chapter (each on its own screen), collect all text.
const all = [];
const count = await man.getByRole("navigation", { name: "Contents" }).getByRole("button").count();
for (let i = 0; i < count; i++) {
  await man.getByRole("navigation", { name: "Contents" }).getByRole("button").nth(i).click(); await page.waitForTimeout(200);
  all.push(await man.getByRole("article").innerText());
  await man.getByRole("button", { name: "Back to the contents" }).click(); await page.waitForTimeout(150);
}
const full = all.join("\n");
const names = await page.evaluate(async () => (await import("/src/lib/cryptids.ts")).CREATURES.map((c) => c.name));
// (Jackalope is also a pet you can buy at the Pet shop: naming the pet gives nothing away.)
const leaks = names.filter((n) => n.length > 4 && n !== "Jackalope" && full.includes(n));
check("no spoilers: no creature names", leaks.length === 0, leaks);
check("no chances: no odds (fees and prices are fine)", !/\d+\s?% chance|1 in \d+|chance of \d/i.test(full), full.match(/.{0,40}(\d+\s?% chance|1 in \d+|chance of \d).{0,40}/gi));
check("every chapter has a body", all.length === 24 && all.every((t) => t.length > 150) && /three shots/.test(full) && /Cook it/.test(full) && /make a charm/i.test(full), all.map((t) => t.length));
await page.getByRole("button", { name: "Back" }).first().click(); await page.waitForTimeout(400);
check("the nudge doesn't come back", !/New to the hunt\?/.test(await page.evaluate(() => document.querySelector('[role="status"]').innerText)));
await page.getByRole("button", { name: "Field guide" }).click(); await page.waitForTimeout(500);
await page.getByRole("button", { name: /Manual/ }).click(); await page.waitForTimeout(500);
check("the field guide opens the manual", (await page.locator('[role="dialog"][aria-label="Field manual"]').count()) === 1);
check("no page errors", !errs.length, errs);
console.log(fails ? `${fails} FAILED` : "ALL PASS");
await browser.close();
