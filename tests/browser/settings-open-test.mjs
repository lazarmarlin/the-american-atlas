// Opening Settings from the map, and closing it again, without the app falling over (a hook after
// the early return for Settings once crashed it: React error #300).
import { chromium } from "playwright";
const BASE = "http://127.0.0.1:8080";
let fails = 0; const check = (l, c, x) => { if (!c) fails++; console.log((c ? "PASS " : "FAIL ") + l, c ? "" : JSON.stringify(x ?? "").slice(0, 500)); };
const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH || undefined, args: ["--disable-dev-shm-usage"] });
const ctx = await browser.newContext({ viewport: { width: 390, height: 844 } });
await ctx.route(/openfreemap/, (r) => r.fulfill({ contentType: "application/json", body: JSON.stringify({ version: 8, sources: {}, layers: [] }) }));
const page = await ctx.newPage(); const errs = []; page.on("pageerror", (e) => errs.push(e.message));
await page.goto(BASE + "/"); await page.waitForTimeout(3000);
await page.evaluate(async (email) => fetch("/api/auth/sign-up/email", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ email, password: "correct-horse-9", name: "Sam" }) }), `settings-${Date.now()}@test.dev`);
await page.goto(BASE + "/"); await page.waitForTimeout(4000);
await page.getByRole("button", { name: "Skip" }).click().catch(() => {});
for (let round = 1; round <= 2; round++) {
  await page.getByRole("button", { name: "Settings" }).first().click(); await page.waitForTimeout(1500);
  const body = await page.locator("body").innerText();
  check(`round ${round}: Settings opens from the map`, !/Something went wrong/.test(body) && /Settings/.test(body), body.slice(0, 300));
  await page.goBack(); await page.waitForTimeout(1500);
  const back = await page.locator("body").innerText();
  check(`round ${round}: …and closes back to the map`, !/Something went wrong/.test(back) && /The American Atlas|Boards/.test(back), back.slice(0, 300));
}
check("no page errors", !errs.length, errs);
await browser.close();
console.log(fails ? `${fails} FAILED` : "ALL PASS");
process.exit(fails ? 1 : 0);
