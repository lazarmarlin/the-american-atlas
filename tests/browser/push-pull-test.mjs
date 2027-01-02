// A message push with the app open: the open chat pulls it at once instead of waiting for its next check.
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
const M = "/src/lib/messages.ts";
await B.call(M, "sendToThread", { thread: { kind: "friend", id: aId }, id: `m-${stamp}hi`, kind: "text", body: "hi" });
await B.openChat("ana"); await B.page.waitForTimeout(3000);
const shown = (id) => B.page.evaluate((id) => !!document.getElementById(`chat-${id}`), id);
// Each round: ana sends, the push for this chat comes in, the message is on screen well inside
// the chat's own 4-second check (three in a row by luck is about a 1-in-200 chance).
let quick = 0;
for (let i = 0; i < 3; i++) {
  await B.page.waitForTimeout(300 + i * 700);
  const id = `m-${stamp}p${i}`;
  await A.call(M, "sendToThread", { thread: { kind: "friend", id: bId }, id, kind: "text", body: `pushed ${i}` });
  await B.page.evaluate((key) => window.dispatchEvent(new CustomEvent("atlas:push", { detail: key })), `friend:${aId}`);
  let ok = false;
  for (let t = 0; t < 8 && !ok; t++) { await B.page.waitForTimeout(100); ok = await shown(id); }
  if (ok) quick++;
}
check("a push for the open chat shows the message straight away", quick === 3, quick);
// A push for some other chat: nothing breaks, and the message still arrives by the regular check.
const other = `m-${stamp}other`;
await A.call(M, "sendToThread", { thread: { kind: "friend", id: bId }, id: other, kind: "text", body: "no push" });
await B.page.evaluate(() => window.dispatchEvent(new CustomEvent("atlas:push", { detail: "friend:someone-else" })));
let late = false;
for (let t = 0; t < 30 && !late; t++) { await B.page.waitForTimeout(300); late = await shown(other); }
check("without a push it still comes in on the regular check", late);
check("no page errors", !A.errs.length && !B.errs.length, [...A.errs, ...B.errs]);
await browser.close();
if (fails) process.exitCode = 1; else console.log("ALL PASS");
