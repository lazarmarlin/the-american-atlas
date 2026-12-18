// Hollow Creek: Basecamp opens the town (with ?hollowcreek=1); every building opens its room, every
// room's first action opens a real screen, the phone and backpack sheets open, and nothing spills off the side.
import { chromium } from "playwright";
const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH || undefined });
let fails = 0; const check = (l, c, x) => { if (!c) fails++; console.log((c ? "PASS " : "FAIL ") + l, c ? "" : JSON.stringify(x ?? "").slice(0, 500)); };
const SHOTS = "tests/browser/.run/sc";
const offSide = (page, w) => page.evaluate((w) => { const d = document.querySelector('[role="dialog"][aria-label="Hollow Creek"]'); if (!d) return ["no town"]; const out = []; for (const el of d.querySelectorAll("button, h1, p, nav, header")) { const r = el.getBoundingClientRect(); if (r.width && (r.right > w + 1 || r.left < -1)) out.push(`${el.tagName} ${el.textContent.slice(0, 30)} ${Math.round(r.left)}-${Math.round(r.right)}`); } return out.slice(0, 6); }, w);
for (const width of [390, 320]) {
  const ctx = await browser.newContext({ viewport: { width, height: 844 } });
  const page = await ctx.newPage(); const errs = []; page.on("pageerror", (e) => errs.push(e.message));
  await page.goto("http://127.0.0.1:8080/?hollowcreek=1"); await page.waitForTimeout(3000);
  await page.evaluate(async (email) => fetch("/api/auth/sign-up/email", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ email, password: "correct-horse-9", name: "hc" }) }), `hc${width}-${Date.now()}@test.dev`);
  await page.evaluate(() => (localStorage.setItem("hunt-delivery-day", new Date().toDateString()), localStorage.setItem("hunt-hollow-creek", "1"))); await page.goto("http://127.0.0.1:8080/"); await page.waitForTimeout(3500);
  await page.getByRole("button", { name: "Skip" }).click({ timeout: 3000 }).catch(() => {});
  // The map's controls can be tucked away on a short screen: press the Hunt button wherever it is.
  await page.evaluate(() => [...document.querySelectorAll("button")].find((b) => (b.getAttribute("aria-label") || b.textContent.trim()) === "Cryptid Hunt")?.click()); await page.waitForTimeout(4000);
  await page.getByRole("button", { name: "Basecamp" }).click(); await page.waitForTimeout(1500);
  const town = page.getByRole("dialog", { name: "Hollow Creek" });
  check(`${width}px Basecamp opens Hollow Creek`, await town.isVisible());
  await page.screenshot({ path: `${SHOTS}/hc-${width}-town.png` });
  check(`${width}px town: nothing off the side`, !(await offSide(page, width)).length, await offSide(page, width));

  const rooms = [["Creek Courier", "Today’s papers", "Newspapers"], ["The Bureau", "Contracts", "Basecamp"], ["Terry’s shack", "Your trail cams", "Trail cams"], ["Luann’s Diner", "What’s going on in town", "Basecamp"], ["Brandt Hardware", "Buy gear", "Basecamp"], ["Sasquatch Mutual", "Insurance", "Basecamp"], ["First Bank", "The Exchange", "Basecamp"], ["Animal rescue", "Adopt a pet", "Basecamp"], ["Truck stop", null, null]];
  for (const [name, action, opens] of rooms) {
    await town.getByRole("button", { name: new RegExp(`^${name}\\.`) }).click(); await page.waitForTimeout(300);
    await town.getByRole("button", { name: "Go inside" }).click(); await page.waitForTimeout(900);
    const h = await town.locator("h1").first().textContent();
    check(`${width}px ${name}: room opens`, h === name, h);
    const art = await town.locator("img").first().evaluate((i) => i.complete && i.naturalWidth > 0).catch(() => null);
    check(`${width}px ${name}: drawing loads (or placeholder)`, art !== false, art);
    await page.screenshot({ path: `${SHOTS}/hc-${width}-${name.replace(/\W+/g, "-")}.png` });
    check(`${width}px ${name}: nothing off the side`, !(await offSide(page, width)).length, await offSide(page, width));
    if (action) {
      await town.getByRole("button", { name: new RegExp(`^${action}`) }).first().click(); await page.waitForTimeout(1800);
      const shown = await page.getByRole("dialog", { name: opens }).first().isVisible().catch(() => false);
      check(`${width}px ${name}: “${action}” opens ${opens}`, shown);
      await page.keyboard.press("Escape").catch(() => {});
      await page.evaluate(() => import("/src/lib/sheet-back.ts").then((m) => m.hideCoveringSheet())); await page.waitForTimeout(600);
      check(`${width}px ${name}: back returns to the room`, (await town.locator("h1").first().textContent()) === name);
    }
    await town.getByRole("button", { name: "Back to Main Street" }).click(); await page.waitForTimeout(500);
  }
  // The vault gag.
  await town.getByRole("button", { name: /^First Bank\./ }).click(); await town.getByRole("button", { name: "Go inside" }).click(); await page.waitForTimeout(700);
  await town.getByRole("button", { name: /^The vault/ }).click(); await town.getByRole("button", { name: /^Look closer/ }).click(); await page.waitForTimeout(200);
  check(`${width}px the vault's IOU`, await town.getByText("IOU everything").isVisible());
  await town.getByRole("button", { name: "Back to Main Street" }).click(); await page.waitForTimeout(400);

  // Your station: the Hunt's room, portrait.
  await town.getByRole("button", { name: /^Your station\./ }).click(); await town.getByRole("button", { name: "Go inside" }).click(); await page.waitForTimeout(3000);
  const room = await town.locator("svg").evaluateAll((ss) => ss.map((s) => s.getBoundingClientRect()).filter((r) => r.width > 200).map((r) => Math.round(r.height)));
  check(`${width}px station room drawn tall`, room.some((h) => h > width * 0.85), room);
  await page.screenshot({ path: `${SHOTS}/hc-${width}-station.png` });
  await town.getByRole("button", { name: "Back to Main Street" }).click(); await page.waitForTimeout(400);

  for (const [btn, sheet, tile, opens] of [["Phone", "Your phone", "Wallet", "Basecamp"], ["Backpack", "Your backpack", "Field journal", "Field guide"]]) {
    await town.locator("nav").getByRole("button", { name: new RegExp(btn) }).click(); await page.waitForTimeout(500);
    check(`${width}px ${sheet} opens`, await page.getByRole("dialog", { name: sheet }).isVisible());
    await page.screenshot({ path: `${SHOTS}/hc-${width}-${btn}.png` });
    await page.getByRole("dialog", { name: sheet }).getByRole("button", { name: new RegExp(`^${tile}`) }).click(); await page.waitForTimeout(1500);
    check(`${width}px ${sheet} › ${tile} opens ${opens}`, await page.getByRole("dialog", { name: opens }).first().isVisible());
    await page.evaluate(() => import("/src/lib/sheet-back.ts").then((m) => m.hideCoveringSheet())); await page.waitForTimeout(500);
  }
  await town.getByRole("button", { name: "Classic Basecamp" }).click(); await page.waitForTimeout(1000);
  check(`${width}px Classic Basecamp still there`, await page.getByRole("dialog", { name: "Basecamp" }).isVisible());
  await page.evaluate(() => import("/src/lib/sheet-back.ts").then((m) => m.hideCoveringSheet())); await page.waitForTimeout(400);
  await town.getByRole("button", { name: "Head out hunting" }).click(); await page.waitForTimeout(500);
  check(`${width}px Head out closes the town`, !(await town.isVisible()));
  check(`${width}px no page errors`, !errs.length, errs);
  await ctx.close();
}
console.log(fails ? `${fails} FAILED` : "ALL PASS"); await browser.close();
