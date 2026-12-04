import { chromium } from "playwright";
let fails = 0; const check = (l, c, x) => { if (!c) fails++; console.log((c ? "PASS " : "FAIL ") + l, c ? "" : JSON.stringify(x ?? "").slice(0, 500)); };
const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH || undefined });
const ctx = await browser.newContext({ viewport: { width: 369, height: 740 }, deviceScaleFactor: 2 });
await ctx.route(/openfreemap/, (r) => r.fulfill({ contentType: "application/json", body: JSON.stringify({ version: 8, sources: {}, layers: [] }) }));
const page = await ctx.newPage(); const errs = []; page.on("pageerror", (e) => errs.push(e.message));
await page.goto("http://127.0.0.1:8080/"); await page.waitForTimeout(3000);
await page.evaluate(async (email) => fetch("/api/auth/sign-up/email", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ email, password: "correct-horse-9", name: "Shorty" }) }), `sh-${Date.now()}@test.dev`);
await page.goto("http://127.0.0.1:8080/"); await page.waitForTimeout(4500);
await page.getByRole("button", { name: "Skip" }).click().catch(() => {});
await page.waitForTimeout(1000);
const overlap = () => page.evaluate(() => {
  const chips = [...document.querySelectorAll("button")].find((b) => /^(Roads|Filters|Hide filters)$/.test(b.textContent.trim()));
  const types = [...document.querySelectorAll("button")].find((b) => /Show place types/.test(b.textContent));
  const ghost = document.querySelector('[aria-label^="Ghost trail"]');
  const r = (e) => e && e.offsetParent ? e.getBoundingClientRect() : null;
  const low = [r(chips), r(types)].filter(Boolean).reduce((a, b) => Math.max(a, b.bottom), 0);
  return { chip: chips?.textContent.trim() ?? null, lowestFilter: Math.round(low), buttonsTop: ghost ? Math.round(r(ghost)?.top ?? 0) : null };
});
const before = await overlap();
console.log("  sheet as it opens:", JSON.stringify(before));
for (const h of [700, 640, 600, 560, 520, 480]) {
  await page.setViewportSize({ width: 369, height: h }); await page.waitForTimeout(1500);
  const o = await overlap();
  console.log(`  ${h}px tall:`, JSON.stringify(o));
  check(`${h}px: filters clear the bottom buttons`, o.buttonsTop == null || o.buttonsTop < 0 || o.lowestFilter <= o.buttonsTop, o);
  if (h === 560) await page.screenshot({ path: "tests/browser/.run/sc/short-map.png" });
}
check("no page errors", !errs.length, errs);
console.log(fails ? `${fails} FAILED` : "ALL PASS"); await browser.close();
