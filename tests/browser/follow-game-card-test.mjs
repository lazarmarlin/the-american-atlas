// In a chat, a move in a game brings its card down to the bottom; the chat follows it there, so the
// card stays in front of you instead of you having to scroll down to find it.
import { chromium } from "playwright";
const BASE = "http://127.0.0.1:8080";
let fails = 0; const check = (l, c, x) => { if (!c) fails++; console.log((c ? "PASS " : "FAIL ") + l, c ? "" : JSON.stringify(x ?? "")); };
const browser = await chromium.launch({ executablePath: "/usr/bin/google-chrome" });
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
  return { page, call, errs };
}
const A = await person("ana"), B = await person("ben");
const code = (await A.call("/src/lib/friend-requests.ts", "newFriendInvite")).ok.code; await B.call("/src/lib/friends.ts", "acceptFriend", { code });
const p = A.page;
const bId = (await A.call("/src/lib/friends.ts", "listFriends")).ok[0].id;
const aId = (await B.call("/src/lib/friends.ts", "listFriends")).ok[0].id;
const made = (await A.call("/src/lib/boards.ts", "createBoard", { kind: "memory" })).ok;
await A.call("/src/lib/boards.ts", "sendBoardTo", { id: made.id, thread: { kind: "friend", id: bId }, role: "check" });
for (let i = 0; i < 18; i++) await B.call("/src/lib/messages.ts", "sendToThread", { thread: { kind: "friend", id: aId }, id: `m-${stamp}${i}`, kind: "text", body: `Message number ${i} to push the game up the chat` });
await p.getByRole("navigation", { name: "Main" }).getByRole("button", { name: /^Chats/ }).click(); await p.waitForTimeout(1500);
await p.getByText("ben", { exact: true }).first().click(); await p.waitForTimeout(4000);
const card = p.locator("div.text-ink", { has: p.getByText("Memory match", { exact: true }) }).last();
await card.scrollIntoViewIfNeeded(); await p.waitForTimeout(800);
const scroller = await p.evaluate(() => { const n = [...document.querySelectorAll("div")].find((d) => d.scrollHeight > d.clientHeight + 200 && getComputedStyle(d).overflowY !== "visible"); return n ? n.scrollHeight - n.scrollTop - n.clientHeight : -1; });
check("scrolled up to the game, away from the bottom", scroller > 300, scroller);
await card.getByRole("button", { name: "Face-down card" }).first().click();
// The card comes down when the chat next looks at its boards.
for (let i = 0; i < 20; i++) {
  await p.waitForTimeout(1000);
  const last = await p.evaluate(() => [...document.querySelectorAll("p")].filter((n) => /Message number|MEMORY MATCH|Memory match/.test(n.textContent ?? "")).at(-1)?.textContent ?? "");
  if (/memory match/i.test(last)) break;
}
await p.waitForTimeout(1500);
const after = await p.evaluate(() => { const n = [...document.querySelectorAll("div")].find((d) => d.scrollHeight > d.clientHeight + 200 && getComputedStyle(d).overflowY !== "visible"); return n ? n.scrollHeight - n.scrollTop - n.clientHeight : -1; });
const moved = p.locator("div.text-ink", { has: p.getByText("Memory match", { exact: true }) }).last();
const box2 = await moved.boundingBox();
await p.screenshot({ path: "tests/browser/.run/sc/follow-card.png" });
check("the chat followed the card down to the bottom", after >= 0 && after < 60, after);
check("the card is on screen", box2 && box2.y < 844 && box2.y + box2.height > 100, box2);
check("no page errors", !A.errs.length, A.errs);
await browser.close();
process.exit(fails ? 1 : 0);
