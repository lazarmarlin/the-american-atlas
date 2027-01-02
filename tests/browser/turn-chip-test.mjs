// A game in the chat that's waiting on you, pushed up out of sight by chatting: a "your turn" chip
// floats over the chat and takes you back to it; with the game on screen it's not there.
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
const G = "/src/lib/board-play.ts", M = "/src/lib/messages.ts";
const made = (await A.call("/src/lib/boards.ts", "createBoard", { kind: "twenty" })).ok;
await A.call("/src/lib/boards.ts", "sendBoardTo", { id: made.id, thread: { kind: "friend", id: bId }, role: "check" });
await A.call(G, "playGame", { id: made.id, move: { t: "secret", text: "a moose", cat: "An animal" } });
await B.call(G, "playGame", { id: made.id, move: { t: "ask", q: "Is it bigger than a dog?", guess: false } });
// Chatting pushes the game up.
for (let i = 0; i < 30; i++) await B.call(M, "sendToThread", { thread: { kind: "friend", id: aId }, id: `m-${stamp}c${i}`, kind: "text", body: `chatting away ${i}` });
await A.openChat("ben"); await A.page.waitForTimeout(8000);
const chip = A.page.getByRole("button", { name: /Answer their question in Twenty questions/ });
check("Ana's turn, game out of sight: the chip", (await chip.count()) === 1);
await A.page.screenshot({ path: "tests/browser/.run/sc/turn-chip.png" });
await chip.click(); await A.page.waitForTimeout(1800);
const seen = await A.page.evaluate(() => { const el = [...document.querySelectorAll("[id^=chat-]")].find((e) => /Twenty questions/i.test(e.textContent ?? "")); const r = el?.getBoundingClientRect(); return r && { top: Math.round(r.top), bottom: Math.round(r.bottom) }; });
check("tapping it goes to the game", seen && seen.bottom > 100 && seen.top < 700, seen);
check("…and the chip goes while it's on screen", (await chip.count()) === 0);
// Ana answers: no longer her turn, the chip doesn't come back when she scrolls down.
await A.call(G, "playGame", { id: made.id, move: { t: "answer", i: 0, a: "yes" } });
await A.page.evaluate(() => { const n = [...document.querySelectorAll(".overflow-y-auto")].sort((a, b) => b.scrollHeight - a.scrollHeight)[0]; n.scrollTop = n.scrollHeight; });
await A.page.waitForTimeout(7500);
check("answered: no chip", (await A.page.getByRole("button", { name: /in Twenty questions/ }).count()) === 0);
check("Ben (waiting on Ana before) has no chip either now… or a turn chip only when it's his", (await B.page.getByRole("button", { name: /Answer their question/ }).count()) === 0);
check("no page errors", !A.errs.length && !B.errs.length, [...A.errs, ...B.errs]);
await browser.close();
console.log(fails ? `${fails} FAILED` : "ALL PASS");
process.exit(fails ? 1 : 0);
