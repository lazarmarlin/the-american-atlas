import { chromium } from "playwright";
const BASE = "http://127.0.0.1:8080";
let fails = 0; const check = (l, c, x) => { if (!c) fails++; console.log((c ? "PASS " : "FAIL ") + l, c ? "" : JSON.stringify(x ?? "").slice(0, 300)); };
const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH || undefined });
const ctx = await browser.newContext({ viewport: { width: 390, height: 844 } });
await ctx.route(/openfreemap/, (r) => r.fulfill({ contentType: "application/json", body: JSON.stringify({ version: 8, sources: {}, layers: [] }) }));
const page = await ctx.newPage();
await page.goto(BASE + "/"); await page.waitForTimeout(3000);
await page.evaluate(async (email) => fetch("/api/auth/sign-up/email", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ email, password: "correct-horse-9", name: "Badge" }) }), `pw-${Date.now()}@test.dev`);
await page.evaluate(async () => { const { saveProfile } = await import('/src/lib/profile.ts'); await saveProfile({ data: { name: 'Badge Tester' } }); });
let earnIt = false;
const FROM = '{"t":1,"s":"mile:places:1"},{"t":1,"s":"Milestones"},{"t":1,"s":"First pin"},{"t":1,"s":"Add your first place."},{"t":0,"s":0},{"t":0,"s":1},{"t":2,"s":3}';
const TO = '{"t":1,"s":"cryptid:first"},{"t":1,"s":"Cryptids"},{"t":1,"s":"First sighting"},{"t":1,"s":"Catch your first cryptid."},{"t":0,"s":1},{"t":0,"s":1},{"t":2,"s":2}';
await ctx.route(/_serverFn\/.*/, async (route) => {
  const res = await route.fetch(); let body = await res.text();
  if (earnIt && body.includes(FROM)) { body = body.replace(FROM, TO); console.log("  (injected)"); }
  await route.fulfill({ response: res, body });
});
const unlocked = async () => sawPop;
let sawPop = false;
const open = async () => { sawPop = false; await page.goto(BASE + "/"); for (let i = 0; i < 26; i++) { await page.waitForTimeout(250); if (await page.evaluate(() => /Badge unlocked/i.test(document.body.innerText)).catch(() => false)) sawPop = true; } await page.getByRole("button", { name: "Skip" }).click().catch(() => {}); console.log("  vault:", await page.evaluate(() => document.body.innerText.includes("Badge Tester"))); };
await open(); await open();
earnIt = true; // the catch happens
await open();
check("earned since last open: it pops (once)", await unlocked());
for (let i = 0; i < 3; i++) { await open(); check(`reopen ${i + 1}: no repeat`, !(await unlocked())); }
console.log(fails ? `${fails} FAILED` : "ALL PASS"); await browser.close();
