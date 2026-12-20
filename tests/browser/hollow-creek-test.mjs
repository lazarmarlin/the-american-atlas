// Hollow Creek: Basecamp opens the town (on by default); every building opens its room, every
// room's first action opens a real screen, the phone and backpack sheets open, and nothing spills off the side.
import { chromium } from "playwright";
const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH || undefined });
let fails = 0; const check = (l, c, x) => { if (!c) fails++; console.log((c ? "PASS " : "FAIL ") + l, c ? "" : JSON.stringify(x ?? "").slice(0, 500)); };
const SHOTS = "tests/browser/.run/sc";
const offSide = (page, w) => page.evaluate((w) => { const d = document.querySelector('[role="dialog"][aria-label="Hollow Creek"]'); if (!d) return ["no town"]; const out = []; for (const el of d.querySelectorAll("button, h1, p, nav, header")) { const r = el.getBoundingClientRect(); if (r.width && (r.right > w + 1 || r.left < -1)) out.push(`${el.tagName} ${el.textContent.slice(0, 30)} ${Math.round(r.left)}-${Math.round(r.right)}`); } return out.slice(0, 6); }, w);
for (const width of [390, 320]) {
  const ctx = await browser.newContext({ viewport: { width, height: 844 } });
  const page = await ctx.newPage(); await page.addInitScript(() => localStorage.setItem("hunt-town-all-open", "1")); const errs = []; page.on("pageerror", (e) => errs.push(e.message));
  await page.goto("http://127.0.0.1:8080/?hollowcreek=1"); await page.waitForTimeout(3000);
  await page.evaluate(async (email) => fetch("/api/auth/sign-up/email", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ email, password: "correct-horse-9", name: "hc" }) }), `hc${width}-${Date.now()}@test.dev`);
  // Hollow Creek is on by default now: no switch set.
  await page.evaluate(() => localStorage.setItem("hunt-delivery-day", new Date().toDateString())); await page.goto("http://127.0.0.1:8080/?hollowcreek=1"); await page.waitForTimeout(3500);
  await page.getByRole("button", { name: "Skip" }).click({ timeout: 3000 }).catch(() => {});
  // The map's controls can be tucked away on a short screen: press the Hunt button wherever it is.
  const hunt = () => [...document.querySelectorAll("button")].find((b) => (b.getAttribute("aria-label") || b.textContent.trim()) === "Cryptid Hunt");
  await page.waitForFunction(`(${hunt})()`, null, { timeout: 30000 }).catch(() => {});
  await page.evaluate(`(${hunt})()?.click()`);
  await page.getByRole("button", { name: "Into town" }).waitFor({ timeout: 30000 }).catch(() => {});
  await page.getByRole("button", { name: "Into town" }).click(); await page.waitForTimeout(1500);
  const town = page.getByRole("dialog", { name: "Hollow Creek" });
  check(`${width}px Basecamp opens Hollow Creek`, await town.isVisible());
  await page.screenshot({ path: `${SHOTS}/hc-${width}-town.png` });
  check(`${width}px town: nothing off the side`, !(await offSide(page, width)).length, await offSide(page, width));

  const rooms = [["Creek Courier", "Today’s papers", "Newspapers"], ["The Bureau", "Contracts", "Job board"], ["Terry’s shack", "Trail cams", "Trail cams"], ["Luann’s Diner", "Who’s around", "Who’s around"], ["Brandt Hardware", "Hardware shop", "Brandt Hardware"], ["Sasquatch Mutual", "Insurance", "Sasquatch Mutual"], ["First Bank", "The Exchange", "The Exchange"], ["Animal rescue", "Adopt a pet", "The kennels"], ["Truck stop", null, null]];
  for (const [name, action, opens] of rooms) {
    await town.getByRole("button", { name: new RegExp(`^${name}\\.`) }).click(); await page.waitForTimeout(300);
    await page.waitForTimeout(900);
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
  // Talking: the line types out; a tap shows all of it; the speaker's face is at the side.
  await town.getByRole("button", { name: /^The Bureau\./ }).click(); await page.waitForTimeout(250);
  const talking = town.getByRole("button", { name: /is talking\. Tap to show the whole line/ });
  check(`${width}px the line types out`, await talking.count() === 1);
  await talking.click(); await page.waitForTimeout(150);
  check(`${width}px a tap shows the whole line`, await town.getByRole("button", { name: /^Dr\. Eleanor Halvorsen: Contracts come in overnight/ }).count() === 1);
  await town.getByRole("button", { name: "Back to Main Street" }).click(); await page.waitForTimeout(300);
  // The speaker button opens the sound menu: a switch for every sound, and a level for each.
  await town.getByRole("button", { name: "Sound (on)" }).click(); await page.waitForTimeout(300);
  const menu = page.getByRole("dialog", { name: "Sound" });
  check(`${width}px the sound menu opens`, await menu.isVisible());
  await page.screenshot({ path: `${SHOTS}/hc-${width}-sound-menu.png` });
  await menu.getByRole("switch", { name: "All sounds" }).click();
  check(`${width}px the switch turns every sound off`, (await page.evaluate(() => localStorage.getItem("hollow-sound"))) === "off");
  await menu.getByRole("switch", { name: "All sounds" }).click();
  check(`${width}px and back on`, (await page.evaluate(() => localStorage.getItem("hollow-sound"))) === "on");
  await menu.getByRole("slider", { name: "Draw a card level" }).fill("1.8");
  check(`${width}px each sound has its own level`, (await page.evaluate(() => JSON.parse(localStorage.getItem("sfx-levels") || "{}")["card-draw"])) === 1.8);
  const wideMenu = await page.evaluate((w) => [...document.querySelectorAll('[role="dialog"][aria-label="Sound"] *')].filter((el) => { const r = el.getBoundingClientRect(); return r.width && (r.right > w + 1 || r.left < -1); }).length, width);
  check(`${width}px the menu fits`, wideMenu === 0, wideMenu);
  await menu.getByRole("button", { name: "Close" }).click(); await page.waitForTimeout(300);
  // Every sound plays without an error (the made-up ones; no custom files yet).
  const bad = await page.evaluate(async () => { const s = await import("/src/lib/sfx.ts"); const out = []; for (const k of ["tap", "doorBell", "swoosh", "drive", "shutter", "cash", "lost", "bigfoot", "eerie", "legend", "cardDraw", "cardPlace", "cardFaceDown", "cardFlip", "clash", "ambush", "hoax", "bluff", "scared", "proof", "wound", "yourTurn", "won", "shuffle"]) { try { s[k](); } catch (e) { out.push(k + ": " + e.message); } } try { s.voice(1, "a", "luann"); s.cardEvents([{ e: "draw", side: 0 }, { e: "proof", side: 0 }], 0, 2); } catch (e) { out.push(e.message); } await new Promise((r) => setTimeout(r, 1500)); return out; });
  check(`${width}px every sound plays`, !bad.length, bad);
  // The vault gag.
  await town.getByRole("button", { name: /^First Bank\./ }).click(); await page.waitForTimeout(700);
  await town.getByRole("button", { name: /^The vault/ }).click(); await town.getByRole("button", { name: /^Look closer/ }).click(); await page.waitForTimeout(200);
  await town.getByRole("button", { name: /is talking\. Tap/ }).click(); await page.waitForTimeout(150);
  check(`${width}px the vault's IOU`, await town.getByRole("button", { name: /IOU everything/ }).count() === 1);
  await town.getByRole("button", { name: "Back to Main Street" }).click(); await page.waitForTimeout(400);

  // Your station: the Hunt's room, portrait.
  await town.getByRole("button", { name: /^Your station\./ }).click(); await page.waitForTimeout(3000);
  const room = await town.locator("svg").evaluateAll((ss) => ss.map((s) => s.getBoundingClientRect()).filter((r) => r.width > 200).map((r) => Math.round(r.height)));
  check(`${width}px station room drawn tall`, room.some((h) => h > width * 0.85), room);
  await page.screenshot({ path: `${SHOTS}/hc-${width}-station.png` });
  await town.getByRole("button", { name: "Back to Main Street" }).click(); await page.waitForTimeout(400);

  for (const [btn, sheet, tile, opens] of [["Phone", "Your phone", "Wallet", "Your wallet"], ["Backpack", "Your backpack", "Field guide", "Field guide"]]) {
    await town.locator("nav").getByRole("button", { name: new RegExp(btn) }).click(); await page.waitForTimeout(500);
    check(`${width}px ${sheet} opens`, await page.getByRole("dialog", { name: sheet }).isVisible());
    await page.screenshot({ path: `${SHOTS}/hc-${width}-${btn}.png` });
    await page.getByRole("dialog", { name: sheet }).getByRole("button", { name: new RegExp(`^${tile}`) }).click(); await page.waitForTimeout(1500);
    check(`${width}px ${sheet} › ${tile} opens ${opens}`, await page.getByRole("dialog", { name: opens }).first().isVisible());
    await page.evaluate(() => import("/src/lib/sheet-back.ts").then((m) => m.hideCoveringSheet())); await page.waitForTimeout(500);
    check(`${width}px back from ${opens}: ${sheet} again`, await page.getByRole("dialog", { name: sheet }).isVisible());
    if (btn === "Phone") {
      await page.getByRole("dialog", { name: sheet }).getByRole("button", { name: /^Inbox/ }).click(); await page.waitForTimeout(400);
      check(`${width}px the phone's inbox`, /Inbox/.test(await page.getByRole("dialog", { name: sheet }).innerText()));
      await page.screenshot({ path: `${SHOTS}/hc-${width}-inbox.png` });
    }
    await page.evaluate(() => import("/src/lib/sheet-back.ts").then((m) => m.hideCoveringSheet())); await page.waitForTimeout(500);
  }
  await page.screenshot({ path: `${SHOTS}/hc-${width}-after-pockets.png` });
  check(`${width}px back in town after the pockets`, await town.isVisible());
  console.log("dialogs", JSON.stringify(await page.evaluate(() => [...document.querySelectorAll('[role="dialog"]')].map((d) => [d.getAttribute("aria-label"), d.closest("[aria-hidden]")?.tagName ?? null, d.closest("[inert]")?.tagName ?? null, getComputedStyle(d).visibility, d.getBoundingClientRect().height]))));
  if (!(await town.isVisible())) await page.getByRole("button", { name: "Into town" }).click().catch(() => {});
  await page.waitForTimeout(800);
  // The town directory: every place and screen, and the old Basecamp at its foot.
  await town.getByRole("button", { name: "Town directory" }).click(); await page.waitForTimeout(500);
  const dir = page.getByRole("dialog", { name: "Town directory" });
  check(`${width}px the directory lists every place`, (await dir.locator("section").count()) === 11, await dir.locator("section").count());
  await dir.getByRole("textbox").fill("insur"); await page.waitForTimeout(200);
  check(`${width}px the directory finds a screen`, (await dir.locator("section").count()) === 1 && (await dir.getByRole("button", { name: /^Insurance/ }).count()) === 1);
  await page.screenshot({ path: `${SHOTS}/hc-${width}-directory.png` });
  await dir.getByRole("textbox").fill("");
  check(`${width}px no old Basecamp menus for players`, (await dir.getByRole("button", { name: "The old Basecamp menus" }).count()) === 0);
  // Back from a screen opened in the directory comes back to the directory.
  await dir.getByRole("button", { name: /^Contracts/ }).click(); await page.waitForTimeout(1500);
  await page.evaluate(() => import("/src/lib/sheet-back.ts").then((m) => m.hideCoveringSheet())); await page.waitForTimeout(600);
  check(`${width}px back from a screen: the directory again`, await page.getByRole("dialog", { name: "Town directory" }).isVisible());
  await page.evaluate(() => import("/src/lib/sheet-back.ts").then((m) => m.hideCoveringSheet())); await page.waitForTimeout(400);
  await town.getByRole("button", { name: /^Head out/ }).click(); await page.waitForTimeout(500);
  check(`${width}px Head out closes the town`, !(await town.isVisible()));
  check(`${width}px no page errors`, !errs.length, errs);
  await ctx.close();
}
console.log(fails ? `${fails} FAILED` : "ALL PASS"); await browser.close();
