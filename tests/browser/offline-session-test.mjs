// A bad connection isn't a sign-out: with the session check failing (offline, timeout, 5xx) you stay in
// the app as the last confirmed user; only the server saying "no session" shows the sign-in screen.
import { chromium } from "playwright";
const BASE = "http://127.0.0.1:8080";
let fails = 0;
const check = (name, ok, info) => { if (!ok) fails++; console.log(`${ok ? "PASS" : "FAIL"} ${name}`, ok ? "" : JSON.stringify(info ?? "")); };
const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH || undefined });
const ctx = await browser.newContext({ viewport: { width: 390, height: 844 } });
await ctx.route(/openfreemap/, (r) => r.fulfill({ contentType: "application/json", body: JSON.stringify({ version: 8, sources: {}, layers: [] }) }));
const page = await ctx.newPage();
const errs = []; page.on("pageerror", (e) => errs.push(e.message));
await page.goto(BASE + "/"); await page.waitForTimeout(2500);
await page.evaluate(async (email) => fetch("/api/auth/sign-up/email", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ email, password: "correct-horse-9", name: "Offline Olive" }) }), `off-${Date.now()}@test.dev`);
await page.goto(BASE + "/"); await page.waitForTimeout(4000);
const inApp = async () => (await page.locator("main.app-shell").count()) > 0;
const atLogin = async () => /sign in|log in|create an account/i.test(await page.locator("body").innerText());
check("signed in: the app", await inApp());
check("…and the device remembers who", (await page.evaluate(() => localStorage.getItem("atlas.last-user")))?.includes("Offline Olive"));
// The session check fails outright (no signal), then with a gateway timeout.
for (const [what, how] of [["no signal", (r) => r.abort("internetdisconnected")], ["a timeout", (r) => r.fulfill({ status: 504, body: "timeout" })]]) {
  await page.route(/\/api\/auth\/get-session/, how);
  await page.reload(); await page.waitForTimeout(4000);
  check(`${what} on opening: still in the app`, (await inApp()) && !(await atLogin()));
  await page.unroute(/\/api\/auth\/get-session/);
}
// Signal back: it checks again by itself and carries on.
await page.route(/\/api\/auth\/get-session/, (r) => r.abort("internetdisconnected"));
await page.reload(); await page.waitForTimeout(2500);
let seen = 0; page.on("request", (r) => /get-session/.test(r.url()) && seen++);
await page.unroute(/\/api\/auth\/get-session/);
await page.waitForTimeout(9000);
check("it retries by itself", seen >= 1 && (await inApp()), { seen });
// The server answers: nobody's signed in (the session really ended): the sign-in screen.
await page.route(/\/api\/auth\/get-session/, (r) => r.fulfill({ status: 200, contentType: "application/json", body: "null" }));
await page.reload(); await page.waitForTimeout(4000);
check("a real 'no session': sign in again", !(await inApp()));
check("…and the device forgets", (await page.evaluate(() => localStorage.getItem("atlas.last-user"))) === null);
check("no page errors", !errs.length, errs);
console.log(fails ? `${fails} FAILED` : "ALL PASS");
await browser.close();
