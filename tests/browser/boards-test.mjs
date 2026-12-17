import { chromium } from "playwright";
const BASE = "http://127.0.0.1:8080";
const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH || undefined });
const check = (l, c, x) => console.log((c ? "PASS " : "FAIL ") + l, c ? "" : JSON.stringify(x ?? "").slice(0, 400));
const ctx = await browser.newContext({ viewport: { width: 390, height: 844 } });
await ctx.route(/openfreemap/, (r) => r.fulfill({ contentType: "application/json", body: JSON.stringify({ version: 8, sources: {}, layers: [] }) }));
const page = await ctx.newPage(); const errs = []; page.on("pageerror", (e) => errs.push(e.message));
await page.goto(BASE + "/"); await page.waitForTimeout(4000);
await page.evaluate(async (email) => fetch("/api/auth/sign-up/email", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ email, password: "correct-horse-9", name: "lazar" }) }), `bd-${Date.now()}@test.dev`);
await page.goto(BASE + "/"); await page.waitForTimeout(3500);
await page.getByRole("button", { name: "Skip" }).click().catch(() => {});

// Merge: two people start from the same version; one checks an item off, the other adds one. Both changes stay.
const merge = await page.evaluate(async () => {
  const b = await import("/src/lib/boards.ts");
  const board = await b.createBoard({ data: { kind: "pack" } });
  const v1 = await b.saveBoard({ data: { id: board.id, title: board.title, doc: { start: null, end: null, items: [{ id: "bi-aaaaaa1", text: "Tent", note: "", done: false }, { id: "bi-bbbbbb2", text: "Stove", note: "", done: false }] } } });
  const base = v1.doc;
  // Friend ticks Tent (from v1).
  await b.saveBoard({ data: { id: board.id, title: board.title, doc: { ...base, items: base.items.map((i) => (i.id === "bi-aaaaaa1" ? { ...i, done: true } : i)) }, base } });
  // Owner, still on v1, adds Lantern and removes Stove.
  const out = await b.saveBoard({ data: { id: board.id, title: board.title, doc: { ...base, items: [base.items[0], { id: "bi-cccccc3", text: "Lantern", note: "", done: false }] }, base } });
  const list = await b.listBoards();
  return { items: out.doc.items.map((i) => `${i.text}:${i.done}`), row: list.find((r) => r.id === board.id) };
});
check("merge: the friend's tick and my add both stay, my removal holds", merge.items.join() === "Tent:true,Lantern:false", merge);
check("board list has progress", merge.row?.done === 1 && merge.row?.total === 2, merge.row);

// UI
await page.getByRole("button", { name: "Boards", exact: true }).first().click(); await page.waitForTimeout(1200);
const dlg = page.getByRole("dialog", { name: "Boards" });
await page.screenshot({ path: "tests/browser/.run/sc/bd-1-list.png" });
if (!(await dlg.getByTestId("board-starters").count())) { await dlg.getByRole("button", { name: "New board" }).click(); await page.waitForTimeout(300); } await dlg.getByTestId("board-starters").getByRole("button", { name: /^To-do/ }).first().click(); await page.waitForTimeout(1200);
const add = async (t) => { await dlg.getByPlaceholder(/Add/).fill(t); await dlg.getByRole("button", { name: "Add", exact: true }).click(); await page.waitForTimeout(500); };
for (const t of ["Oil change", "Book the motel", "Call Grandma", "Download offline maps"]) await add(t);
await dlg.getByRole("button", { name: "Mark done" }).first().click(); await page.waitForTimeout(400);
await dlg.getByRole("button", { name: "Mark done" }).first().click(); await page.waitForTimeout(1500);
check("todo: 2 of 4 done", await dlg.getByText("2 of 4 done").count() === 1);
await dlg.getByText("Call Grandma").click(); await page.waitForTimeout(300);
await dlg.getByPlaceholder("A note").fill("After 6pm her time"); await dlg.getByPlaceholder("A note").blur(); await page.waitForTimeout(1500);
check("todo: a note shows", await dlg.getByText("After 6pm her time").count() >= 1);
await dlg.getByRole("button", { name: /Done · 2/ }).click(); await page.waitForTimeout(300);
await page.screenshot({ path: "tests/browser/.run/sc/bd-2-todo.png", fullPage: false });
// Title edit survives the 5 s refresh.
const title = dlg.getByRole("textbox", { name: "Name" }).first();
await title.click(); await title.fill("Before the drive"); await page.waitForTimeout(6500);
check("title isn't reset by the refresh while typing", (await title.inputValue()) === "Before the drive", await title.inputValue());
await title.press("Enter"); await page.waitForTimeout(1200);
await dlg.getByRole("button", { name: "Back" }).click(); await page.waitForTimeout(1200);
check("list shows the new name", await dlg.getByText("Before the drive").count() >= 1);
// Pack with quick add
if (!(await dlg.getByTestId("board-starters").count())) { await dlg.getByRole("button", { name: "New board" }).click(); await page.waitForTimeout(300); } await dlg.getByTestId("board-starters").getByRole("button", { name: /^Packing list/ }).first().click(); await page.waitForTimeout(1200);
for (const t of ["Phone charger", "Snacks", "Sunglasses"]) { await dlg.getByRole("button", { name: t, exact: true }).click(); await page.waitForTimeout(400); }
await add("Hiking boots");
await dlg.getByRole("button", { name: "Mark packed" }).first().click(); await page.waitForTimeout(1500);
check("pack: quick add + progress", await dlg.getByText("1 of 4 packed").count() === 1);
await page.screenshot({ path: "tests/browser/.run/sc/bd-3-pack.png" });
await dlg.getByRole("button", { name: "Back" }).click(); await page.waitForTimeout(1000);
// Trip
if (!(await dlg.getByTestId("board-starters").count())) { await dlg.getByRole("button", { name: "New board" }).click(); await page.waitForTimeout(300); } await dlg.getByTestId("board-starters").getByRole("button", { name: /^Trip plan/ }).first().click(); await page.waitForTimeout(1200);
const pickDay = async (label, day) => {
  await dlg.getByRole("button", { name: new RegExp(`^${label}:`) }).click(); await page.waitForTimeout(400);
  await page.getByRole("dialog", { name: label }).getByRole("button", { name: day }).click(); await page.waitForTimeout(600);
};
await pickDay("Leave", "Sat, Dec 12, 2026");
await pickDay("Return", "Mon, Dec 14, 2026");
for (const t of ["Tulsa", "Route 66 Museum, Clinton", "Cadillac Ranch", "Santa Fe"]) await add(t);
await dlg.getByRole("button", { name: "Mark been" }).first().click(); await page.waitForTimeout(1500);
check("trip: 3 days", await dlg.getByText("3 days").count() >= 1);
check("trip: progress", await dlg.getByText("1 of 4 stops").count() === 1);
await dlg.getByText("Cadillac Ranch").click(); await dlg.getByRole("button", { name: "Move up" }).click(); await page.waitForTimeout(1500);
const order = await dlg.locator("ol li").allInnerTexts();
check("trip: move up", order[1]?.includes("Cadillac Ranch"), order);
await dlg.getByText("Cadillac Ranch").click(); await page.waitForTimeout(300);
await page.screenshot({ path: "tests/browser/.run/sc/bd-4-trip.png" });
await page.evaluate(() => document.querySelector('[role=dialog][aria-label=Boards] .overflow-y-auto')?.scrollTo(0, 99999)); await page.waitForTimeout(300);
await dlg.getByRole("button", { name: "Delete this board" }).click();
check("delete asks first", await dlg.getByRole("button", { name: "Delete for everyone" }).count() === 1);
await page.screenshot({ path: "tests/browser/.run/sc/bd-5-share.png" });
await dlg.getByRole("button", { name: "Back" }).click(); await page.waitForTimeout(1200);
await page.screenshot({ path: "tests/browser/.run/sc/bd-6-list.png" });
check("no page errors", !errs.length, errs);
await browser.close();
