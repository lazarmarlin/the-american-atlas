// Hollow Creek's game screens: the ticker board (every stock, the sectors, the passbook, Vance sent away
// and called back), Hal's aisles (compare, basket, pay), Cheapskate at the truck stop (pegs, the bin, the
// register) and the Pro Shop (cases, Brock, the booth). Nothing spills off the side at 390 or 320.
import { chromium } from "playwright";
const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH || undefined });
let fails = 0; const check = (l, c, x) => { if (!c) fails++; console.log((c ? "PASS " : "FAIL ") + l, c ? "" : JSON.stringify(x ?? "").slice(0, 400)); };
const SHOTS = "tests/browser/.run/sc";
const offSide = (page, w, label) => page.evaluate(([w, label]) => { const d = document.querySelector(`[role="dialog"][aria-label="${label}"]`); if (!d) return ["no screen"]; const out = []; for (const el of d.querySelectorAll("button, h1, p, header, main")) { const r = el.getBoundingClientRect(); if (r.width && (r.right > w + 1 || r.left < -1) && !el.closest('[role="tablist"]') && !el.closest('.overflow-x-auto')) out.push(`${el.tagName} ${el.textContent.slice(0, 30)} ${Math.round(r.left)}-${Math.round(r.right)}`); } return out.slice(0, 6); }, [w, label]);
for (const width of [390, 320]) {
  const ctx = await browser.newContext({ viewport: { width, height: 844 } });
  const page = await ctx.newPage(); const errs = []; page.on("pageerror", (e) => errs.push(e.message));
  await page.goto("http://127.0.0.1:8080/"); await page.waitForTimeout(3000);
  await page.evaluate(async (email) => fetch("/api/auth/sign-up/email", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ email, password: "correct-horse-9", name: "hg" }) }), `hg${width}-${Date.now()}@test.dev`);
  await page.evaluate(() => import("/src/lib/bounty.ts").then((m) => m.devCash({ data: { cash: 2000 } })));
  await page.evaluate(() => localStorage.setItem("hunt-delivery-day", new Date().toDateString())); await page.goto("http://127.0.0.1:8080/"); await page.waitForTimeout(3500);
  await page.getByRole("button", { name: "Skip" }).click({ timeout: 3000 }).catch(() => {});
  const hunt = () => [...document.querySelectorAll("button")].find((b) => (b.getAttribute("aria-label") || b.textContent.trim()) === "Cryptid Hunt");
  await page.waitForFunction(`(${hunt})()`, null, { timeout: 30000 }).catch(() => {});
  await page.evaluate(`(${hunt})()?.click()`);
  await page.getByRole("button", { name: "Basecamp" }).waitFor({ timeout: 30000 }).catch(() => {});
  await page.getByRole("button", { name: "Basecamp" }).click(); await page.waitForTimeout(1500);
  const town = page.getByRole("dialog", { name: "Hollow Creek" });
  const enter = async (place) => { await town.getByRole("button", { name: new RegExp(`^${place}\\.`) }).click(); await page.waitForTimeout(300); await town.getByRole("button", { name: "Go inside" }).click(); await page.waitForTimeout(800); };
  const back = async () => { await page.evaluate(() => import("/src/lib/sheet-back.ts").then((m) => m.hideCoveringSheet())); await page.waitForTimeout(500); };

  // --- The ticker board
  await enter("First Bank");
  await town.getByRole("button", { name: /^The Exchange/ }).first().click(); await page.waitForTimeout(1500);
  const ex = page.getByRole("dialog", { name: "The Exchange" });
  check(`${width}px the ticker board opens`, await ex.isVisible());
  const rows = () => ex.getByRole("list", { name: "Stocks" }).getByRole("button").count();
  check(`${width}px every stock is on the board`, (await rows()) === 35, await rows());
  await ex.getByRole("tab", { name: /^Gear/ }).click(); await page.waitForTimeout(200);
  check(`${width}px the Gear plate shows the gear stocks`, (await rows()) === 9, await rows());
  await ex.getByRole("tab", { name: /^All/ }).click();
  const boardH = () => ex.locator("main").evaluate((m) => m.getBoundingClientRect().height);
  const before = await boardH();
  const vance = ex.getByRole("button", { name: /Vance Kettle/ }).first();
  await vance.click(); await page.waitForTimeout(150); // finishes the line
  await ex.getByRole("button", { name: /Tap to send Vance Kettle away/ }).click(); await page.waitForTimeout(500);
  const after = await boardH();
  check(`${width}px sending Vance away makes the board bigger`, after > before + 40, [before, after]);
  await page.screenshot({ path: `${SHOTS}/hg-${width}-board-tall.png` });
  await ex.getByRole("button", { name: "Call Vance Kettle back" }).click(); await page.waitForTimeout(500);
  check(`${width}px Vance comes back`, Math.abs((await boardH()) - before) < 4, [before, await boardH()]);
  await ex.getByRole("list", { name: "Stocks" }).getByRole("button").first().click(); await page.waitForTimeout(800);
  const book = page.getByRole("dialog", { name: /your passbook/ });
  check(`${width}px tapping a stock opens your passbook`, await book.isVisible());
  check(`${width}px the passbook can buy`, (await book.getByRole("button", { name: /^Buy 1/ }).count()) === 1);
  await page.screenshot({ path: `${SHOTS}/hg-${width}-passbook.png` });
  await back();
  check(`${width}px back closes the passbook, not the board`, (await book.count()) === 0 && (await ex.isVisible()));
  check(`${width}px board: nothing off the side`, !(await offSide(page, width, "The Exchange")).length, await offSide(page, width, "The Exchange"));
  await back();
  check(`${width}px back leaves the board for the bank`, (await town.locator("h1").first().textContent()) === "First Bank");
  await town.getByRole("button", { name: "Back to Main Street" }).click(); await page.waitForTimeout(400);

  // --- Hal's aisles
  await enter("Brandt Hardware");
  await town.getByRole("button", { name: /^Browse the aisles/ }).click(); await page.waitForTimeout(1500);
  const hw = page.getByRole("dialog", { name: "Brandt Hardware" });
  check(`${width}px Hal's aisles open`, await hw.isVisible());
  await page.waitForFunction(() => document.querySelectorAll('[aria-label^="Plain Binoculars"]').length > 0, null, { timeout: 15000 }).catch(() => {});
  const cash0 = await page.evaluate(() => import("/src/lib/hunt-wallet.ts").then((m) => m.useWallet.getState().wallet?.cash ?? null));
  await hw.getByRole("button", { name: /^Plain Binoculars/ }).click();
  await hw.getByRole("button", { name: /^Abominable Supply Co\. Binoculars/ }).click(); await page.waitForTimeout(200);
  check(`${width}px two boxes compare side by side`, (await hw.getByText("Holds up").count()) === 1);
  await page.screenshot({ path: `${SHOTS}/hg-${width}-hal-compare.png` });
  await hw.getByRole("button", { name: "Add to basket" }).first().click();
  await hw.getByRole("tab", { name: /Weather/ }).click(); await page.waitForTimeout(200);
  await hw.getByRole("button", { name: /^Plain Rain cover/ }).click();
  await hw.getByRole("button", { name: "Add to basket" }).first().click();
  await hw.getByRole("button", { name: /^Basket: 2/ }).click(); await page.waitForTimeout(300);
  const rc = page.getByRole("dialog", { name: "Your receipt" });
  check(`${width}px the receipt shows the basket`, await rc.isVisible() && (await rc.getByText("Plain binoculars").count()) === 1);
  check(`${width}px the receipt shows your bag`, (await rc.getByText(/Binoculars: \d+ of \d+/).count()) === 1);
  await page.screenshot({ path: `${SHOTS}/hg-${width}-receipt.png` });
  await rc.getByRole("button", { name: /^Pay \$/ }).click(); await page.getByRole("status").filter({ hasText: /^(Paid|Bought)/ }).waitFor({ timeout: 15000 }).catch(() => {});
  const cash1 = await page.evaluate(() => import("/src/lib/hunt-wallet.ts").then((m) => m.useWallet.getState().wallet?.cash ?? null));
  check(`${width}px paying buys both`, cash0 != null && cash1 != null && cash1 < cash0 && (await page.getByRole("status").filter({ hasText: /^Paid/ }).count()) === 1, [cash0, cash1]);
  check(`${width}px Hal's: nothing off the side`, !(await offSide(page, width, "Brandt Hardware")).length, await offSide(page, width, "Brandt Hardware"));
  await back(); await town.getByRole("button", { name: "Back to Main Street" }).click(); await page.waitForTimeout(400);

  // --- Cheapskate, at the truck stop
  await enter("Truck stop");
  await town.getByRole("button", { name: /^Cheapskate Outdoors/ }).first().click(); await page.waitForTimeout(300);
  await town.getByRole("button", { name: /^Shop Cheapskate/ }).click(); await page.waitForTimeout(1500);
  const cs = page.getByRole("dialog", { name: "Cheapskate Outdoors" });
  check(`${width}px Cheapskate opens`, await cs.isVisible());
  await page.waitForTimeout(800);
  check(`${width}px the pegboard has packs`, (await cs.getByRole("button", { name: /^(Cheapskate|Blurrytech|Grainy Images|Hoaxmart) .*\$\d+/ }).count()) >= 8);
  await page.screenshot({ path: `${SHOTS}/hg-${width}-pegboard.png` });
  await cs.getByRole("tab", { name: "Bargain bin" }).click();
  await cs.getByRole("button", { name: /^Dig in/ }).click(); await page.waitForTimeout(800);
  check(`${width}px digging turns up three things`, (await cs.getByRole("button", { name: /\$\d+/ }).count()) === 3);
  await page.screenshot({ path: `${SHOTS}/hg-${width}-bin.png` });
  await cs.getByRole("tab", { name: "By the register" }).click(); await page.waitForTimeout(200);
  check(`${width}px the Squatchmastr is behind the register`, (await cs.getByText(/^Squatchmastr /).count()) >= 3);
  await page.screenshot({ path: `${SHOTS}/hg-${width}-register.png` });
  check(`${width}px Cheapskate: nothing off the side`, !(await offSide(page, width, "Cheapskate Outdoors")).length, await offSide(page, width, "Cheapskate Outdoors"));
  await back(); await town.getByRole("button", { name: "Back to Main Street" }).click(); await page.waitForTimeout(400);

  // --- The Pro Shop, on Main Street
  await town.getByRole("button", { name: /^Squatchmaster Pro Shop/ }).first().click(); await page.waitForTimeout(300);
  await town.getByRole("button", { name: "Open" }).click(); await page.waitForTimeout(1500);
  const ps = page.getByRole("dialog", { name: "The Pro Shop" });
  check(`${width}px the Pro Shop opens`, await ps.isVisible());
  check(`${width}px Brock steers you to the Squatchmaster`, (await ps.getByText(/Or you could get serious/).count()) === 1);
  await ps.getByRole("button", { name: "Try it in the booth" }).click(); await page.waitForTimeout(300);
  check(`${width}px the demo booth opens`, await page.getByRole("dialog", { name: "The demo booth" }).isVisible());
  await page.screenshot({ path: `${SHOTS}/hg-${width}-booth.png` });
  await back();
  await page.screenshot({ path: `${SHOTS}/hg-${width}-proshop.png` });
  check(`${width}px Pro Shop: nothing off the side`, !(await offSide(page, width, "The Pro Shop")).length, await offSide(page, width, "The Pro Shop"));
  check(`${width}px no page errors`, !errs.length, errs);
  await ctx.close();
}
await browser.close();
console.log(fails ? `${fails} FAILED` : "ALL PASS");
process.exit(fails ? 1 : 0);
