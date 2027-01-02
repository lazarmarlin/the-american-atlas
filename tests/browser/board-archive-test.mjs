// Archiving boards (just for you: your own, or one shared with you), the Chats tab going straight back
// into the chat you were in (no list first), and the tab bar stepping aside while you type.
import { chromium } from "playwright";
const BASE = "http://127.0.0.1:8080";
let fails = 0; const check = (l, c, x) => { if (!c) fails++; console.log((c ? "PASS " : "FAIL ") + l, c ? "" : JSON.stringify(x ?? "").slice(0, 400)); };
const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH || undefined, args: ["--disable-dev-shm-usage"] });
const stamp = Date.now().toString(36);
async function person(tag) {
  // A phone: touch, so the typing rule (pointer: coarse) applies.
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });
  await ctx.route(/openfreemap/, (r) => r.fulfill({ contentType: "application/json", body: JSON.stringify({ version: 8, sources: {}, layers: [] }) }));
  const page = await ctx.newPage(); const errs = []; page.on("pageerror", (e) => errs.push(e.message));
  await page.goto(BASE + "/"); await page.waitForTimeout(3000);
  await page.evaluate(async (email) => fetch("/api/auth/sign-up/email", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ email, password: "correct-horse-9", name: email.split("-")[0] }) }), `${tag}-${stamp}@test.dev`);
  await page.goto(BASE + "/"); await page.waitForTimeout(3500);
  await page.getByRole("button", { name: "Skip" }).click().catch(() => {});
  const call = (mod, fn, data) => page.evaluate(async ([mod, fn, data]) => { try { const m = await import(mod); return { ok: await m[fn](data === undefined ? undefined : { data }) }; } catch (e) { return { err: String(e?.message ?? e) }; } }, [mod, fn, data]);
  const tab = async (name) => { await page.locator('nav[aria-label="Main"]').getByRole("button", { name: new RegExp(`^${name}`) }).click(); await page.waitForTimeout(1200); };
  return { page, call, tab, errs };
}
const A = await person("ana"), B = await person("ben");
const BD = "/src/lib/boards.ts";
const code = (await A.call("/src/lib/friend-requests.ts", "newFriendInvite")).ok.code; await B.call("/src/lib/friends.ts", "acceptFriend", { code });
const bId = (await A.call("/src/lib/friends.ts", "listFriends")).ok[0].id;
const snacks = (await A.call(BD, "createBoard", { kind: "todo", title: "Road snacks" })).ok;
const old = (await A.call(BD, "createBoard", { kind: "todo", title: "Old trip" })).ok;
await A.call(BD, "sendBoardTo", { id: snacks.id, thread: { kind: "friend", id: bId }, role: "edit" });

// ---- The server
let r = await B.call(BD, "setBoardArchived", { id: snacks.id, on: true });
check("Ben archives a board shared with him", r.ok?.archived === true, r);
check("…it's archived for him", (await B.call(BD, "listBoards")).ok.find((b) => b.id === snacks.id)?.archived === true);
check("…not for Ana", !(await A.call(BD, "listBoards")).ok.find((b) => b.id === snacks.id)?.archived);
const stranger = await person("cal");
check("someone not on the board can't", /./.test((await stranger.call(BD, "setBoardArchived", { id: snacks.id, on: true })).err ?? ""));
await stranger.page.context().close();

// ---- Ben's Boards: not with the others, under Archived; bring it back
await B.page.reload(); await B.page.waitForTimeout(3500);
await B.tab("Boards");
const boards = B.page.getByRole("dialog", { name: "Boards" });
let text = await boards.innerText();
check("Ben's boards: Road snacks not listed with the others", !/Shared with you[\s\S]*Road snacks/.test(text.split("Archived")[0]), text.slice(-500));
const toggle = boards.getByRole("button", { name: /^Archived \(1\)/ });
check("…an Archived (1) section", (await toggle.count()) === 1, text.slice(-300));
await toggle.click(); await B.page.waitForTimeout(300);
await B.page.screenshot({ path: "tests/browser/.run/sc/board-archived.png" });
await boards.getByRole("button", { name: "Unarchive Road snacks" }).click(); await B.page.waitForTimeout(1200);
text = await boards.innerText();
check("…unarchived: back under Shared with you", /Shared with you[\s\S]*Road snacks/i.test(text) && !/Archived \(/.test(text), text.slice(-160));
check("…on the server too", !(await B.call(BD, "listBoards")).ok.find((b) => b.id === snacks.id)?.archived);

// ---- Ana archives her own from inside it
await A.page.reload(); await A.page.waitForTimeout(3500);
await A.tab("Boards");
const aBoards = A.page.getByRole("dialog", { name: "Boards" });
await aBoards.getByRole("button", { name: /Old trip/ }).first().click(); await A.page.waitForTimeout(1500);
await aBoards.getByRole("button", { name: "Archive this board" }).click(); await A.page.waitForTimeout(1500);
text = await aBoards.innerText();
check("archived from inside: back to the list, under Archived", /Archived \(1\)/.test(text) && !/Yours[\s\S]*Old trip[\s\S]*Archived/.test(text), text.slice(-400));
check("…still there for opening", (await A.call(BD, "listBoards")).ok.find((b) => b.id === old.id)?.archived === true);
await aBoards.getByRole("button", { name: /^Archived/ }).click(); await A.page.waitForTimeout(300);
await aBoards.getByRole("button", { name: /Old trip/ }).first().click(); await A.page.waitForTimeout(1500);
await aBoards.getByRole("button", { name: "Unarchive this board" }).click(); await A.page.waitForTimeout(1200);
check("opened from Archived: Unarchive brings it back", !(await A.call(BD, "listBoards")).ok.find((b) => b.id === old.id)?.archived);

// ---- Chats: back to the chat you were in, with no list in between
await B.call("/src/lib/messages.ts", "sendToThread", { thread: { kind: "friend", id: (await B.call("/src/lib/friends.ts", "listFriends")).ok[0].id }, id: `m-${stamp}c1`, kind: "text", body: "hey ana" });
await A.page.reload(); await A.page.locator('nav[aria-label="Main"]').waitFor({ timeout: 60000 }); await A.page.waitForTimeout(1500);
await A.tab("Chats");
await A.page.getByRole("dialog", { name: "Messages" }).getByText("ben", { exact: true }).first().click(); await A.page.waitForTimeout(2000);
check("Ana's in the chat with Ben", (await A.page.getByRole("dialog", { name: "Chat with ben" }).count()) === 1);
// The tab bar, while typing.
await A.page.getByPlaceholder("Message").focus(); await A.page.waitForTimeout(200);
const typing = await A.page.evaluate(() => ({ cls: document.documentElement.classList.contains("typing"), bar: getComputedStyle(document.querySelector(".app-tabs")).visibility }));
check("typing: the tab bar steps aside at once (before the keyboard)", typing.cls && typing.bar === "hidden", typing);
await A.page.getByPlaceholder("Message").blur(); await A.page.waitForTimeout(200);
const done = await A.page.evaluate(() => ({ cls: document.documentElement.classList.contains("typing"), bar: getComputedStyle(document.querySelector(".app-tabs")).visibility }));
check("…and back when done", !done.cls && done.bar === "visible", done);
// Out of the chat (its back button), over to the map.
await A.page.getByRole("dialog", { name: "Chat with ben" }).getByRole("button", { name: "Back" }).first().click(); await A.page.waitForTimeout(800);
await A.tab("Map");
// Watch for the list showing at all on the way back.
await A.page.evaluate(() => {
  window.__sawList = false;
  new MutationObserver(() => { if (document.querySelector('[role="dialog"][aria-label="Messages"]')) window.__sawList = true; }).observe(document.body, { childList: true, subtree: true });
});
await A.tab("Chats");
check("Chats tab: straight back into the chat", (await A.page.getByRole("dialog", { name: "Chat with ben" }).count()) === 1);
check("…with no chat list in between", (await A.page.evaluate(() => window.__sawList)) === false);
check("no page errors", !A.errs.length && !B.errs.length, [...A.errs, ...B.errs]);
await browser.close();
if (fails) { console.log(`${fails} FAILED`); process.exitCode = 1; } else console.log("ALL PASS");
