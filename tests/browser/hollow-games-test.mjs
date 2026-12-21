// Hollow Creek's game screens: the ticker board (every stock, the sectors, the passbook, Vance sent away
// and called back), Hal's aisles (compare, basket, pay), Cheapskate at the truck stop (pegs, the bin, the
// register) and the Pro Shop (its room, the cases, Brock). Nothing spills off the side at 390 or 320.
import { chromium } from "playwright";
const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH || undefined });
let fails = 0; const check = (l, c, x) => { if (!c) fails++; console.log((c ? "PASS " : "FAIL ") + l, c ? "" : JSON.stringify(x ?? "").slice(0, 400)); };
const SHOTS = "tests/browser/.run/sc";
const offSide = (page, w, label) => page.evaluate(([w, label]) => { const d = document.querySelector(`[role="dialog"][aria-label="${label}"]`); if (!d) return ["no screen"]; const out = []; for (const el of d.querySelectorAll("button, h1, p, header, main")) { const r = el.getBoundingClientRect(); if (r.width && (r.right > w + 1 || r.left < -1) && !el.closest('[role="tablist"]') && !el.closest('.overflow-x-auto')) out.push(`${el.tagName} ${el.textContent.slice(0, 30)} ${Math.round(r.left)}-${Math.round(r.right)}`); } return out.slice(0, 6); }, [w, label]);
for (const width of [390, 320]) {
  const ctx = await browser.newContext({ viewport: { width, height: 844 } });
  const page = await ctx.newPage(); await page.addInitScript(() => localStorage.setItem("hunt-town-all-open", "1")); const errs = []; page.on("pageerror", (e) => errs.push(e.message));
  await page.goto("http://127.0.0.1:8080/?hollowcreek=1"); await page.waitForTimeout(3000);
  await page.evaluate(async (email) => fetch("/api/auth/sign-up/email", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ email, password: "correct-horse-9", name: "hg" }) }), `hg${width}-${Date.now()}@test.dev`);
  await page.evaluate(() => import("/src/lib/bounty.ts").then((m) => m.devCash({ data: { cash: 2000 } })));
  await page.evaluate(() => localStorage.setItem("hunt-delivery-day", new Date().toDateString())); await page.goto("http://127.0.0.1:8080/?hollowcreek=1"); await page.waitForTimeout(3500);
  await page.getByRole("button", { name: "Skip" }).click({ timeout: 3000 }).catch(() => {});
  const hunt = () => [...document.querySelectorAll("button")].find((b) => (b.getAttribute("aria-label") || b.textContent.trim()) === "Cryptid Hunt");
  await page.waitForFunction(`(${hunt})()`, null, { timeout: 30000 }).catch(() => {});
  await page.evaluate(`(${hunt})()?.click()`);
  await page.getByRole("button", { name: "Into town" }).waitFor({ timeout: 30000 }).catch(() => {});
  await page.getByRole("button", { name: "Into town" }).click(); await page.waitForTimeout(1500);
  const town = page.getByRole("dialog", { name: "Hollow Creek" });
  const enter = async (place) => { await town.getByRole("button", { name: new RegExp(`^${place}\\.`) }).click(); await page.waitForTimeout(300); await page.waitForTimeout(800); };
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
  await town.getByRole("button", { name: /^Hardware shop/ }).click(); await page.waitForTimeout(1500);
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

  // --- The Pro Shop, on Main Street: its own building and room, then the glass cases
  await enter("Squatchmaster Pro Shop");
  await town.getByRole("button", { name: /^Pro shop/ }).first().click(); await page.waitForTimeout(1500);
  const ps = page.getByRole("dialog", { name: "The Pro Shop" });
  check(`${width}px the Pro Shop opens`, await ps.isVisible());
  check(`${width}px nothing picked until you tap a case`, (await ps.getByRole("button", { name: "Put it back" }).count()) === 0);
  await ps.getByRole("button", { name: /^Night Owl Thermal/i }).first().click(); await page.waitForTimeout(500);
  check(`${width}px Brock steers you to the Squatchmaster`, (await ps.getByText(/Or you could get serious/).count()) === 1);
  check(`${width}px no demo booth`, (await ps.getByRole("button", { name: /booth/i }).count()) === 0);
  check(`${width}px it says how it stacks up against plain gear`, await ps.getByLabel("Next to plain gear").isVisible());
  await page.screenshot({ path: `${SHOTS}/hg-${width}-proshop.png` });
  check(`${width}px Pro Shop: nothing off the side`, !(await offSide(page, width, "The Pro Shop")).length, await offSide(page, width, "The Pro Shop"));
  await back(); await page.waitForTimeout(300);
  check(`${width}px back puts the card away first`, (await ps.getByRole("button", { name: "Put it back" }).count()) === 0 && (await ps.isVisible()));
  await back(); await page.waitForTimeout(300);
  await page.screenshot({ path: `${SHOTS}/hg-${width}-proshop-room.png` });
  await town.getByRole("button", { name: "Back to Main Street" }).click(); await page.waitForTimeout(400);

  // --- The Bureau's job board
  await enter("The Bureau");
  await town.getByRole("button", { name: /^Contracts/ }).first().click(); await page.waitForTimeout(2000);
  const jb = page.getByRole("dialog", { name: "Job board" });
  check(`${width}px the job board opens`, await jb.isVisible());
  const notes = jb.locator("main button");
  await page.waitForTimeout(1000);
  check(`${width}px contracts are pinned up`, (await notes.count()) >= 1, await notes.count());
  await page.screenshot({ path: `${SHOTS}/hg-${width}-jobs.png` });
  await notes.first().click(); await page.waitForTimeout(400);
  check(`${width}px pulling one down shows the contract`, (await page.getByText("BUREAU OF CRYPTOZOOLOGY · CONTRACT").count()) === 1);
  await page.screenshot({ path: `${SHOTS}/hg-${width}-contract.png` });
  await back(); await back();
  await town.getByRole("button", { name: "Back to Main Street" }).click(); await page.waitForTimeout(400);

  // --- Bev's kennels: adopt a dog
  await enter("Animal rescue");
  await town.getByRole("button", { name: /^Adopt a pet/ }).first().click(); await page.waitForTimeout(1500);
  const kn = page.getByRole("dialog", { name: "The kennels" });
  check(`${width}px the kennels open`, await kn.isVisible());
  check(`${width}px a kennel for every kind of pet`, (await kn.locator("main button").count()) === 14, await kn.locator("main button").count());
  await page.screenshot({ path: `${SHOTS}/hg-${width}-kennels.png` });
  await kn.getByRole("textbox", { name: "Their name" }).fill("Biscuit");
  await kn.getByRole("button", { name: /^Adopt ·/ }).click();
  await page.getByRole("status").filter({ hasText: /^Welcome home|full/ }).waitFor({ timeout: 15000 }).catch(() => {});
  check(`${width}px adopting brings them home`, (await page.getByRole("status").filter({ hasText: /^Welcome home, Biscuit/ }).count()) === 1);
  check(`${width}px kennels: nothing off the side`, !(await offSide(page, width, "The kennels")).length, await offSide(page, width, "The kennels"));
  await back(); await town.getByRole("button", { name: "Back to Main Street" }).click(); await page.waitForTimeout(400);

  // --- Dr. Halvorsen's notebook
  await enter("The Bureau");
  await town.getByRole("button", { name: /^The lab/ }).first().click(); await page.waitForTimeout(300);
  await town.getByRole("button", { name: /^Halvorsen/ }).first().click(); await page.waitForTimeout(2000);
  const nb = page.getByRole("dialog", { name: "Research" });
  check(`${width}px the notebook opens`, await nb.isVisible());
  check(`${width}px a chapter per branch, four on each page`, (await nb.getByRole("tab").count()) === 3 && (await nb.locator("main button").count()) === 5, [await nb.getByRole("tab").count(), await nb.locator("main button").count()]);
  await nb.getByRole("tab", { name: "Photography" }).click(); await page.waitForTimeout(200);
  check(`${width}px turning to Photography`, (await nb.getByRole("button", { name: /^Steady hands/ }).count()) === 1);
  await page.screenshot({ path: `${SHOTS}/hg-${width}-notebook.png` });
  check(`${width}px notebook: nothing off the side`, !(await offSide(page, width, "Research")).length, await offSide(page, width, "Research"));
  await back(); await town.getByRole("button", { name: "Back to Main Street" }).click(); await page.waitForTimeout(400);

  // --- Squatchslist on Luann's corkboard
  await enter("Luann’s Diner");
  await town.getByRole("button", { name: /^Corkboard/ }).first().click(); await page.waitForTimeout(300);
  await town.getByRole("button", { name: /^Squatchslist/ }).first().click(); await page.waitForTimeout(2500);
  const cb = page.getByRole("dialog", { name: "Squatchslist" });
  check(`${width}px the corkboard opens`, await cb.isVisible());
  await page.waitForFunction(() => document.querySelectorAll('[role="dialog"][aria-label="Squatchslist"] main .grid > button').length > 0, null, { timeout: 15000 }).catch(() => {});
  const cards = cb.locator("main .grid > button");
  check(`${width}px cards are pinned up`, (await cards.count()) >= 1, await cards.count());
  await page.screenshot({ path: `${SHOTS}/hg-${width}-corkboard.png` });
  if (await cards.count()) {
    await cards.first().click(); await page.waitForTimeout(400);
    check(`${width}px a card comes off the board`, (await page.getByRole("button", { name: "Leave it up" }).count()) === 1);
    await page.screenshot({ path: `${SHOTS}/hg-${width}-sq-card.png` });
    await back();
  }
  await cb.getByRole("button", { name: /Pin a card/ }).click(); await page.waitForTimeout(1500);
  check(`${width}px the whole of Squatchslist is a tap away`, await page.getByRole("dialog", { name: "All of Squatchslist" }).isVisible());
  await back();
  check(`${width}px corkboard: nothing off the side`, !(await offSide(page, width, "Squatchslist")).length, await offSide(page, width, "Squatchslist"));
  await back(); await town.getByRole("button", { name: "Back to Main Street" }).click(); await page.waitForTimeout(400);

  // --- Consumer Squatch Reports, at Hal's counter
  await enter("Brandt Hardware");
  await town.getByRole("button", { name: /^The counter/ }).first().click(); await page.waitForTimeout(300);
  await town.getByRole("button", { name: /^Consumer Squatch Reports/ }).click(); await page.waitForTimeout(1500);
  const mag = page.getByRole("dialog", { name: "On the magazine rack" });
  check(`${width}px the magazine opens`, await mag.isVisible());
  check(`${width}px binoculars: every brand rated, the knockoff to avoid`, (await mag.getByText("Avoid").count()) === 1 && (await mag.getByText("Best buy").count()) === 1);
  await page.screenshot({ path: `${SHOTS}/hg-${width}-reports.png` });
  check(`${width}px magazine: nothing off the side`, !(await offSide(page, width, "On the magazine rack")).length, await offSide(page, width, "On the magazine rack"));
  await back(); await town.getByRole("button", { name: "Back to Main Street" }).click(); await page.waitForTimeout(400);

  // --- The computer at your station: order by mail
  const home = async () => {
    const st = town.getByRole("button", { name: /^Your station\./ }).first();
    await st.click();
    await page.waitForTimeout(300);
    await page.waitForTimeout(2500);
  };
  await home();
  await town.getByRole("button", { name: /^The computer/ }).click(); await page.waitForTimeout(2000);
  const pc = page.getByRole("dialog", { name: "Your computer" });
  check(`${width}px the computer opens on Squatchslist`, await pc.isVisible() && (await pc.getByText("squatchslist").count()) >= 1);
  await page.screenshot({ path: `${SHOTS}/hg-${width}-computer.png` });
  await pc.getByRole("tab", { name: "Ridgeway" }).click(); await page.waitForTimeout(500);
  await pc.getByRole("button", { name: "Add to cart" }).first().click();
  await page.screenshot({ path: `${SHOTS}/hg-${width}-computer-shop.png` });
  await pc.getByRole("button", { name: "Order by mail" }).click();
  await page.getByRole("status").filter({ hasText: /^Ordered/ }).waitFor({ timeout: 15000 }).catch(() => {});
  check(`${width}px ordering by mail`, (await page.getByRole("status").filter({ hasText: /^Ordered\. It'll be on your porch/ }).count()) === 1, await page.getByRole("status").allTextContents());
  await pc.getByRole("tab", { name: /^Mail/ }).click(); await page.waitForTimeout(300);
  check(`${width}px it's in the mail`, (await pc.locator("li").filter({ hasText: /on your porch (today|tomorrow)/ }).count()) === 1);
  check(`${width}px computer: nothing off the side`, !(await offSide(page, width, "Your computer")).length, await offSide(page, width, "Your computer"));
  await back(); await town.getByRole("button", { name: "Back to Main Street" }).click(); await page.waitForTimeout(400);
  await page.evaluate(() => import("/src/lib/bounty.ts").then((m) => m.devMailNow()));
  await home();
  await town.getByRole("status").filter({ hasText: /The mail came/ }).waitFor({ timeout: 15000 }).catch(() => {});
  check(`${width}px the mail comes to your station`, (await town.getByRole("status").filter({ hasText: /The mail came/ }).count()) === 1, await town.getByRole("status").allTextContents());
  await page.screenshot({ path: `${SHOTS}/hg-${width}-porch.png` });
  await town.getByRole("button", { name: "Back to Main Street" }).click(); await page.waitForTimeout(400);

  // --- The Big Book, on the coffee table at your station
  await enter("Your station"); await page.waitForTimeout(2000);
  await town.getByRole("group", { name: "In your station" }).getByRole("button", { name: /^Big Book/ }).click(); await page.waitForTimeout(1500);
  const bk = page.getByRole("dialog", { name: "The Big Book" });
  check(`${width}px the catalog opens`, await bk.isVisible());
  await bk.getByRole("tab", { name: "Hard to find" }).click(); await page.waitForTimeout(200);
  check(`${width}px something only sold by mail`, (await bk.getByText("ONLY BY MAIL").count()) >= 1);
  await page.screenshot({ path: `${SHOTS}/hg-${width}-catalog-rare.png` });
  await bk.getByRole("tab", { name: "Weather" }).click(); await page.waitForTimeout(200);
  await bk.getByRole("button", { name: /^Tick / }).first().click();
  await bk.getByRole("button", { name: /^Fill out the order card · 1/ }).click(); await page.waitForTimeout(300);
  await page.screenshot({ path: `${SHOTS}/hg-${width}-order-card.png` });
  await page.getByRole("dialog", { name: "Order card" }).getByRole("button", { name: "Drop it in the mailbox" }).click();
  await page.getByRole("status").filter({ hasText: /^Mailed/ }).waitFor({ timeout: 15000 }).catch(() => {});
  check(`${width}px mailing the order card`, (await page.getByRole("status").filter({ hasText: /^Mailed\. On your porch/ }).count()) === 1, await page.getByRole("status").allTextContents());
  check(`${width}px catalog: nothing off the side`, !(await offSide(page, width, "The Big Book")).length, await offSide(page, width, "The Big Book"));
  check(`${width}px no page errors`, !errs.length, errs);
  await ctx.close();
}
await browser.close();
console.log(fails ? `${fails} FAILED` : "ALL PASS");
process.exit(fails ? 1 : 0);
