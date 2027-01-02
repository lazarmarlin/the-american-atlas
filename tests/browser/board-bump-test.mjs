// A board changed in the chat comes down to the bottom (like it was sent again); a tall photo's
// bubble is the photo's shape (no bars either side).
import { chromium } from "playwright";
const BASE = "http://127.0.0.1:8080";
let fails = 0; const check = (l, c, x) => { if (!c) fails++; console.log((c ? "PASS " : "FAIL ") + l, c ? "" : JSON.stringify(x ?? "").slice(0, 400)); };
const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH || undefined });
const stamp = Date.now().toString(36);
async function person(tag) {
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 } });
  await ctx.route(/openfreemap/, (r) => r.fulfill({ contentType: "application/json", body: JSON.stringify({ version: 8, sources: {}, layers: [] }) }));
  const page = await ctx.newPage(); const errs = []; page.on("pageerror", (e) => errs.push(e.message));
  await page.goto(BASE + "/"); await page.waitForTimeout(2500);
  await page.evaluate(async (email) => fetch("/api/auth/sign-up/email", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ email, password: "correct-horse-9", name: email.split("-")[0] }) }), `${tag}-${stamp}@test.dev`);
  await page.goto(BASE + "/"); await page.waitForTimeout(3000);
  await page.getByRole("button", { name: "Skip" }).click().catch(() => {});
  const call = (mod, fn, data) => page.evaluate(async ([mod, fn, data]) => { try { const m = await import(mod); return { ok: await m[fn](data === undefined ? undefined : { data }) }; } catch (e) { return { err: String(e?.message ?? e) }; } }, [mod, fn, data]);
  const tab = async (label) => { await page.evaluate((label) => [...document.querySelectorAll("button")].find((b) => b.textContent?.trim().startsWith(label) && b.getAttribute("aria-pressed") !== null)?.click(), label); await page.waitForTimeout(900); };
  const openChat = async (name) => {
    await tab("Friends"); await page.getByRole("button", { name: "Move the menu up" }).click().catch(() => {}); await page.waitForTimeout(500);
    if (await page.getByRole("dialog", { name: `Chat with ${name}` }).count()) return;
    await page.locator(".app-sheet").getByText(name, { exact: true }).first().click(); await page.waitForTimeout(1500);
    if (await page.getByRole("dialog", { name: `Chat with ${name}` }).count()) return;
    await page.getByRole("button", { name: new RegExp(`^Message ${name}`) }).click(); await page.waitForTimeout(2000);
  };
  return { page, call, errs, openChat };
}
const A = await person("ana"), B = await person("ben");
const code = (await A.call("/src/lib/friend-requests.ts", "newFriendInvite")).ok.code; await B.call("/src/lib/friends.ts", "acceptFriend", { code });
const bId = (await A.call("/src/lib/friends.ts", "listFriends")).ok[0].id;
const aId = (await B.call("/src/lib/friends.ts", "listFriends")).ok[0].id;
const M = "/src/lib/messages.ts", G = "/src/lib/board-play.ts";
const thread = { kind: "friend", id: bId };
const made = (await A.call("/src/lib/boards.ts", "createBoard", { kind: "ttt" })).ok;
await A.call("/src/lib/boards.ts", "sendBoardTo", { id: made.id, thread, role: "check" });
// A tall photo: 160 x 320.
const tall = await A.page.evaluate(() => { const k = document.createElement("canvas"); k.width = 160; k.height = 320; const g = k.getContext("2d"); g.fillStyle = "#c63"; g.fillRect(0, 0, 160, 320); return k.toDataURL("image/jpeg", 0.8); });
await A.call(M, "sendToThread", { thread, id: `m-${stamp}tall`, kind: "photo", body: "", thumb: tall, image: tall, lat: null, lon: null, takenAt: null });
for (let i = 0; i < 12; i++) await B.call(M, "sendToThread", { thread: { kind: "friend", id: aId }, id: `m-${stamp}c${i}`, kind: "text", body: `chatting ${i}` });
await B.openChat("ana"); await B.page.waitForTimeout(4000);
const lastIds = () => B.page.evaluate(() => [...document.querySelectorAll("[id^=chat-m-]")].slice(-2).map((e) => e.id));
const before = await lastIds();
check("before a move: the board's up where it was sent", (await B.page.evaluate(() => { const ids = [...document.querySelectorAll("[id^=chat-m-]")].map((e) => e.id); const b = [...document.querySelectorAll("[id^=chat-m-]")].findIndex((e) => /Tic-tac-toe/i.test(e.textContent ?? "")); return b >= 0 && b < ids.length - 5; })), before);
// The tall photo: the bubble hugs it.
const fit = await B.page.evaluate((id) => { const el = document.getElementById(id); const img = el?.querySelector("img"); const bub = img?.closest("div.rounded-2xl"); if (!img || !bub) return null; const a = img.getBoundingClientRect(), b = bub.getBoundingClientRect(); return { img: Math.round(a.width), h: Math.round(a.height), bubble: Math.round(b.width) }; }, `chat-m-${stamp}tall`);
check("a tall photo: the bubble's the photo's shape, no bars", fit && fit.bubble - fit.img <= 30 && Math.abs(fit.img * 2 - fit.h) <= 4, fit);
// A move, a little later: the board comes down to the bottom.
await A.page.waitForTimeout(6000);
await A.call(G, "playGame", { id: made.id, move: { t: "cell", i: 4 } });
await B.page.waitForTimeout(6500);
const bottom = await B.page.evaluate(() => { const els = [...document.querySelectorAll("[id^=chat-m-]")]; return /Tic-tac-toe/i.test(els.at(-1)?.textContent ?? ""); });
check("after a move: the board's at the bottom", bottom, await lastIds());
const count = await B.page.evaluate(() => [...document.querySelectorAll("[id^=chat-m-]")].filter((e) => /Tic-tac-toe/i.test(e.textContent ?? "")).length);
check("…once (moved, not copied)", count === 1, count);
const seen = await B.page.evaluate(() => { const el = [...document.querySelectorAll("[id^=chat-m-]")].at(-1); const r = el.getBoundingClientRect(); return r.top < innerHeight; });
check("…and in view (you were at the bottom)", seen);
await B.page.screenshot({ path: "tests/browser/.run/sc/board-bumped.png" });
check("no page errors", !A.errs.length && !B.errs.length, [...A.errs, ...B.errs]);
await browser.close();
console.log(fails ? `${fails} FAILED` : "ALL PASS");
process.exit(fails ? 1 : 0);
