// Picking boards: long-press one to start picking, tap others, then archive or delete them together.
// Delete only takes boards you made (one shared with you is skipped, with a note); it asks first.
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
const A = await person("ana"), B = await person("ben");
const BD = "/src/lib/boards.ts";
const code = (await A.call("/src/lib/friend-requests.ts", "newFriendInvite")).ok.code; await B.call("/src/lib/friends.ts", "acceptFriend", { code });
const aId = (await B.call("/src/lib/friends.ts", "listFriends")).ok[0].id;
for (const title of ["Snacks", "Gas money", "Old trip"]) await A.call(BD, "createBoard", { kind: "todo", title });
const benBoard = (await B.call(BD, "createBoard", { kind: "todo", title: "Ben's list" })).ok;
await B.call(BD, "sendBoardTo", { id: benBoard.id, thread: { kind: "friend", id: aId }, role: "edit" });

const { page } = A;
await page.locator('nav[aria-label="Main"]').getByRole("button", { name: /^Boards/ }).click(); await page.waitForTimeout(2000);
const boards = page.getByRole("dialog", { name: "Boards" });
const row = (name) => boards.getByRole("button", { name: new RegExp(name) }).first();
async function longPress(loc) {
  await loc.scrollIntoViewIfNeeded(); await page.waitForTimeout(200);
  const b = await loc.boundingBox();
  await page.mouse.move(b.x + b.width / 2, b.y + b.height / 2);
  await page.mouse.down(); await page.waitForTimeout(700); await page.mouse.up();
  await page.waitForTimeout(400);
}
await longPress(row("Snacks"));
const bar = page.getByRole("toolbar", { name: "Picked boards" });
check("long-press a board: picking starts, with it picked (not opened)", (await bar.isVisible()) && /1 picked/.test(await bar.innerText()) && (await row("Snacks").getAttribute("aria-pressed")) === "true");
await row("Gas money").click(); await row("Ben's list").click(); await page.waitForTimeout(300);
check("…tap others to pick them too", /3 picked/.test(await bar.innerText()));
await row("Ben's list").click(); await row("Ben's list").click(); await page.waitForTimeout(300);
check("…tap again to unpick (and again to pick)", /3 picked/.test(await bar.innerText()));

// Delete: asks, then only Ana's own two go; Ben's is skipped with a note.
await bar.getByRole("button", { name: "Delete" }).click(); await page.waitForTimeout(300);
check("Delete asks first, counting only her own boards", /Delete 2 boards for everyone\? This can't be undone/.test(await bar.innerText()), await bar.innerText());
await bar.getByRole("button", { name: "Keep" }).click(); await page.waitForTimeout(300);
check("…Keep: still picking, nothing gone", /3 picked/.test(await bar.innerText()) && (await row("Snacks").count()) === 1);
await bar.getByRole("button", { name: "Delete" }).click(); await bar.getByRole("button", { name: "Delete" }).click(); await page.waitForTimeout(2000);
const left = (await A.call(BD, "listBoards")).ok.map((b) => b.title);
check("…Delete: her two are gone, Ben's isn't", !left.includes("Snacks") && !left.includes("Gas money") && left.includes("Ben's list") && left.includes("Old trip"), left);
check("…with a note about the shared one", /Deleted 2 boards.*1 shared with you wasn't deleted/.test(await boards.innerText()));
check("…and picking's over", !(await bar.count()));

// Archive several (including the shared one), then bring them back.
await longPress(row("Old trip")); await row("Ben's list").click(); await page.waitForTimeout(300);
await bar.getByRole("button", { name: "Archive" }).click(); await page.waitForTimeout(2000);
const arch = (await A.call(BD, "listBoards")).ok.filter((b) => b.archived).map((b) => b.title).sort();
check("Archive: both put away", JSON.stringify(arch) === JSON.stringify(["Ben's list", "Old trip"]), arch);
check("…not for Ben", !(await B.call(BD, "listBoards")).ok.find((b) => b.id === benBoard.id)?.archived);
await boards.getByRole("button", { name: /Archived \(2\)/ }).click(); await page.waitForTimeout(400);
await longPress(row("Old trip")); await row("Ben's list").click(); await page.waitForTimeout(300);
check("…pick archived ones: Unarchive", /Unarchive/.test(await bar.innerText()));
await bar.getByRole("button", { name: "Unarchive" }).click(); await page.waitForTimeout(2000);
check("…back in her boards", !(await A.call(BD, "listBoards")).ok.some((b) => b.archived));

// Back stops picking; a plain tap still opens a board.
await longPress(row("Old trip")); await page.evaluate(async () => (await import("/src/lib/sheet-back.ts")).hideCoveringSheet()); await page.waitForTimeout(600);
check("back: stops picking, Boards stays open", !(await bar.count()) && (await boards.isVisible()));
await row("Old trip").click(); await page.waitForTimeout(1500);
check("…a plain tap opens the board", (await boards.getByRole("button", { name: "Archive this board" }).count()) === 1);
check("no page errors", A.errs.length === 0 && B.errs.length === 0, [...A.errs, ...B.errs]);
await browser.close();
console.log(fails ? `${fails} FAILED` : "ALL PASS");
process.exit(fails ? 1 : 0);
