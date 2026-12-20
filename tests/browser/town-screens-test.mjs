// Every screen the town opens is drawn as the town: no Basecamp tabs, a back button to town, and your
// own theme back once you head out. Walks every room's actions that open a Hunt screen, and the station.
import { chromium } from "playwright";
const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH || undefined });
let fails = 0; const check = (l, c, x) => { if (!c) fails++; console.log((c ? "PASS " : "FAIL ") + l, c ? "" : JSON.stringify(x ?? "").slice(0, 300)); };
const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, geolocation: { latitude: 45.6366, longitude: -89.4121, accuracy: 8 }, permissions: ["geolocation"] });
const page = await ctx.newPage(); const errs = []; page.on("pageerror", (e) => errs.push(e.message));
await page.goto("http://127.0.0.1:8080/?hollowcreek=1&townfirst=1"); await page.waitForTimeout(2500);
await page.evaluate(() => (localStorage.setItem("hunt-walkthrough", "done"), localStorage.setItem("atlas.theme", "neon")));
await page.evaluate(async (email) => fetch("/api/auth/sign-up/email", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ email, password: "correct-horse-9", name: "ts" }) }), `ts-${Date.now()}@test.dev`);
await page.goto("http://127.0.0.1:8080/?hollowcreek=1&townfirst=1"); await page.waitForTimeout(3000);
await page.getByRole("button", { name: "Skip" }).click({ timeout: 4000 }).catch(() => {});
const before = await page.evaluate(() => document.documentElement.dataset.palette ?? null);
const hunt = () => [...document.querySelectorAll("button")].find((b) => (b.getAttribute("aria-label") || b.textContent.trim()) === "Cryptid Hunt");
await page.waitForFunction(`(${hunt})()`, null, { timeout: 30000 }).catch(() => {});
await page.evaluate(`(${hunt})()?.click()`); await page.waitForTimeout(5000);
const town = page.getByRole("dialog", { name: "Hollow Creek" });
page.setDefaultTimeout(6000);
check("in town, the page is on the town's paper", (await page.evaluate(() => document.documentElement.dataset.palette)) === "hollow");
// Every room action that opens a Hunt screen (not a game, the road, or a line of text).
const list = await page.evaluate(async () => {
  const { PLACES } = await import("/src/lib/hollow-creek.ts");
  const out = [];
  for (const p of PLACES) for (const s of p.room?.spots ?? []) for (const a of s.actions) if (a.go.to === "basecamp") out.push({ place: p.name, spot: s.name, action: a.label, note: a.note });
  return out;
});
check("found the town's Hunt screens", list.length >= 15, list.length);
const bad = []; console.log("actions:", list.length);
for (const it of list) {
  try {
    const chip = town.getByRole("button", { name: new RegExp(`^${it.place}\\.`) }).first();
    if ((await chip.getAttribute("aria-pressed")) !== "true") await chip.click();
    await page.waitForTimeout(250);
    await town.getByRole("button", { name: /^(Go inside|Open)$/ }).click(); await page.waitForTimeout(700);
    await town.getByRole("button", { name: new RegExp(`^${it.spot}`) }).first().click(); await page.waitForTimeout(250);
    const esc = (t) => t.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    await town.getByRole("button", { name: new RegExp(`^${esc(it.action)}\\s*${esc(it.note.slice(0, 12))}`) }).first().click(); await page.waitForTimeout(1500);
    const shown = await page.evaluate(() => { const d = [...document.querySelectorAll('[role="dialog"]')].filter((x) => x.getAttribute("aria-label") !== "Hollow Creek").pop(); return { name: d?.getAttribute("aria-label"), tabs: d ? d.querySelectorAll('[role="tablist"][aria-label$="screens"], [role="tablist"]:not([aria-label])').length : -1, back: !!d?.querySelector('[aria-label="Back to town"]') }; });
    if (shown.name === "Basecamp" || shown.tabs > 0 || !shown.back) bad.push({ ...it, ...shown });
    await page.getByRole("button", { name: "Back to town" }).click().catch(() => {}); await page.waitForTimeout(500);
    await town.getByRole("button", { name: "Back to Main Street" }).click().catch(() => {}); await page.waitForTimeout(300);
  } catch (e) {
    bad.push({ ...it, err: e.message.split("\n")[0].slice(0, 120) });
    await page.screenshot({ path: "tests/browser/.run/sc/ts-fail.png" }).catch(() => {});
    await page.getByRole("button", { name: "Back to town" }).click().catch(() => {});
    await town.getByRole("button", { name: "Back to Main Street" }).click().catch(() => {});
  }
}
check("every one opens as the town (no Basecamp tabs, a way back)", !bad.length, bad);
// The station: its things are screens of their own.
await town.getByRole("button", { name: /^Your station\./ }).first().click(); await page.waitForTimeout(250);
await town.getByRole("button", { name: /^(Go inside|Open)$/ }).click(); await page.waitForTimeout(2000);
check("the station has no Basecamp tabs", (await page.getByRole("tablist", { name: "Station screens" }).count()) === 0);
const things = await page.getByRole("group", { name: "In your station" }).getByRole("button").allInnerTexts();
check("the station's things", things.length >= 8, things);
await page.getByRole("group", { name: "In your station" }).getByRole("button", { name: "Pets", exact: true }).click(); await page.waitForTimeout(1500);
check("Your pets opens on its own", await page.getByRole("dialog", { name: "Your pets" }).isVisible());
await page.getByRole("button", { name: "Back to town" }).click(); await page.waitForTimeout(600);
check("back returns to the station", await town.getByRole("group", { name: "In your station" }).isVisible());
// Heading out: your own theme again.
await town.getByRole("button", { name: /^Head out/ }).click(); await page.waitForTimeout(1500);
check("heading out brings your theme back", (await page.evaluate(() => document.documentElement.dataset.palette ?? null)) === before, { before });
check("no page errors", !errs.length, errs);
await browser.close();
console.log(fails ? `${fails} FAILED` : "ALL PASS");
