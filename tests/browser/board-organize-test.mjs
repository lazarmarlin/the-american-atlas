// Organizing boards: a board opened just to look (nothing put in it) is gone again on leaving; one used is kept.
// Search, sort and pin (pinned ones at the top, kept across reloads).
import { chromium } from "playwright";
const BASE = "http://127.0.0.1:8080";
let fails = 0; const check = (l, c, x) => { if (!c) fails++; console.log((c ? "PASS " : "FAIL ") + l, c ? "" : JSON.stringify(x ?? "").slice(0, 400)); };
const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH || undefined, args: ["--disable-dev-shm-usage"] });
const stamp = Date.now().toString(36);
async function person(tag) {
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });
  await ctx.route(/openfreemap/, (r) => r.fulfill({ contentType: "application/json", body: JSON.stringify({ version: 8, sources: {}, layers: [] }) }));
  const page = await ctx.newPage(); const errs = []; page.on("pageerror", (e) => errs.push(e.message));
  await page.goto(BASE + "/"); await page.waitForTimeout(3000);
  await page.evaluate(async (email) => fetch("/api/auth/sign-up/email", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ email, password: "correct-horse-9", name: email.split("-")[0] }) }), `${tag}-${stamp}@test.dev`);
  await page.goto(BASE + "/"); await page.waitForTimeout(3500);
  await page.getByRole("button", { name: "Skip" }).click().catch(() => {});
  const call = (mod, fn, data) => page.evaluate(async ([mod, fn, data]) => { try { const m = await import(mod); return { ok: await m[fn](data === undefined ? undefined : { data }) }; } catch (e) { return { err: String(e?.message ?? e) }; } }, [mod, fn, data]);
  return { page, call, errs };
}
const A = await person("ana");
const BD = "/src/lib/boards.ts";
for (const title of ["Snacks", "Gas money", "Zion trip"]) await A.call(BD, "createBoard", { kind: "todo", title });
const { page } = A;
const openBoards = async () => { await page.locator('nav[aria-label="Main"]').getByRole("button", { name: /^Boards/ }).click(); await page.waitForTimeout(2000); };
await openBoards();
const boards = page.getByRole("dialog", { name: "Boards" });
const titles = async () => (await boards.locator("li .font-serif").allInnerTexts()).map((t) => t.trim());

check("your boards come first; the starters are behind New board", (await boards.getByTestId("board-starters").count()) === 0 && (await titles()).length === 3, await titles());

// Just looking: open a kind, leave with nothing in it.
await boards.getByRole("button", { name: "New board" }).click(); await page.waitForTimeout(300);
await boards.getByTestId("board-starters").getByRole("button", { name: /Packing list/ }).click(); await page.waitForTimeout(1500);
check("the packing list opened", (await boards.getByText("Nothing to pack yet.").count()) > 0 || (await boards.getByPlaceholder(/pack/i).count()) > 0);
await page.screenshot({ path: "tests/browser/.run/sc/organize-open.png" });
await boards.getByRole("button", { name: "Back" }).first().click(); await page.waitForTimeout(1800);
let list = (await A.call(BD, "listBoards")).ok;
check("left with nothing in it: not kept", !list.some((b) => b.kind === "pack"), list.map((b) => b.kind));

// Used: a to-do with something on it stays.
const made = (await A.call(BD, "createBoard", { kind: "todo" })).ok;
await A.call(BD, "saveBoard", { id: made.id, title: made.title, doc: { start: null, end: null, items: [{ id: "bi-abc123", text: "Oil change", note: "", done: false }] } });
check("a board with something in it is never dropped", !(await A.call(BD, "dropIfUntouched", { id: made.id })).ok.dropped);
const blank = (await A.call(BD, "createBoard", { kind: "wish" })).ok;
check("an untouched one is dropped when asked", (await A.call(BD, "dropIfUntouched", { id: blank.id })).ok.dropped);
const renamed = (await A.call(BD, "createBoard", { kind: "wish", title: "Someday" })).ok;
check("one you named is kept", !(await A.call(BD, "dropIfUntouched", { id: renamed.id })).ok.dropped);

// Search, sort, pin.
await page.reload(); await page.waitForTimeout(3500); await openBoards();
await boards.getByRole("searchbox", { name: "Search your boards" }).fill("gas"); await page.waitForTimeout(300);
check("search finds by name", JSON.stringify(await titles()) === JSON.stringify(["Gas money"]), await titles());
await boards.getByRole("searchbox", { name: "Search your boards" }).fill(""); await page.waitForTimeout(300);
await boards.getByRole("group", { name: "Sort boards" }).getByRole("button", { name: "Name" }).click(); await page.waitForTimeout(300);
const byName = await titles();
check("sort by name", JSON.stringify(byName) === JSON.stringify([...byName].sort((a, b) => a.localeCompare(b))), byName);
await boards.getByRole("button", { name: /Zion trip/ }).first().click(); await page.waitForTimeout(1500);
await boards.getByRole("button", { name: "Pin this board" }).click(); await page.waitForTimeout(800);
await boards.getByRole("button", { name: "Back" }).first().click(); await page.waitForTimeout(1500);
check("pinned goes to the top under Pinned", (await titles())[0] === "Zion trip" && (await boards.getByText("Pinned", { exact: true }).count()) === 1, await titles());
await page.reload(); await page.waitForTimeout(3500); await openBoards();
check("pins and the sort are kept", (await titles())[0] === "Zion trip" && (await boards.getByRole("group", { name: "Sort boards" }).getByRole("button", { name: "Name" }).getAttribute("aria-pressed")) === "true", await titles());
await page.screenshot({ path: "tests/browser/.run/sc/organize-list.png" });
check("no page errors", !A.errs.length, A.errs);
await browser.close();
console.log(fails ? `${fails} FAILED` : "all passed");
process.exit(fails ? 1 : 0);
