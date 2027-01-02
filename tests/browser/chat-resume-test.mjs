// Coming back to the app with a chat open: Android hands the page back at a different size (and
// the keyboard takes its share). At the newest message, the chat stays there in every frame, with
// no moment showing older messages higher up.
import { chromium } from "playwright";
const BASE = "http://127.0.0.1:8080";
const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH || undefined });
const stamp = Date.now().toString(36);
let fails = 0; const check = (l, c, x) => { if (!c) fails++; console.log((c ? "PASS " : "FAIL ") + l, c ? "" : JSON.stringify(x ?? "").slice(0, 600)); };
async function person(tag) {
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 } });
  await ctx.route(/openfreemap/, (r) => r.fulfill({ contentType: "application/json", body: JSON.stringify({ version: 8, sources: {}, layers: [] }) }));
  const page = await ctx.newPage(); const errs = []; page.on("pageerror", (e) => errs.push(e.message));
  await page.goto(BASE + "/"); await page.waitForTimeout(3000);
  await page.evaluate(async (email) => fetch("/api/auth/sign-up/email", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ email, password: "correct-horse-9", name: email.split("-")[0] }) }), `${tag}-${stamp}@test.dev`);
  await page.goto(BASE + "/"); await page.waitForTimeout(3000);
  await page.getByRole("button", { name: "Skip" }).click().catch(() => {});
  const call = (mod, fn, data) => page.evaluate(async ([mod, fn, data]) => { try { const m = await import(mod); return { ok: await m[fn](data === undefined ? undefined : { data }) }; } catch (e) { return { err: String(e?.message ?? e) }; } }, [mod, fn, data]);
  return { page, call, errs };
}
const A = await person("ann"), B = await person("bea");
await B.call("/src/lib/friends.ts", "acceptFriend", { code: (await A.call("/src/lib/friend-requests.ts", "newFriendInvite")).ok.code });
const aId = (await B.call("/src/lib/friends.ts", "listFriends")).ok[0].id;
for (let i = 0; i < 30; i++) await B.call("/src/lib/messages.ts", "sendToThread", { thread: { kind: "friend", id: aId }, id: `m-${stamp}${String(i).padStart(2, "0")}`, kind: "text", body: `message number ${i}, a little longer so the list is good and tall` });
const P = A.page;
await P.getByRole("navigation", { name: "Main" }).getByRole("button", { name: /^Chats/ }).click(); await P.waitForTimeout(1500);
await P.getByRole("button", { name: /bea/ }).first().click(); await P.waitForTimeout(5000);
const gap = () => P.evaluate(() => { const n = document.querySelector(".chat-messages"); return Math.round(n.scrollHeight - n.scrollTop - n.clientHeight); });
check("open at the newest message", (await gap()) < 5, await gap());
// Put away: the page goes hidden and Android shrinks it (the app-switcher thumbnail).
await P.evaluate(() => { Object.defineProperty(document, "visibilityState", { configurable: true, get: () => "hidden" }); document.dispatchEvent(new Event("visibilitychange")); });
await P.setViewportSize({ width: 390, height: 300 }); await P.waitForTimeout(400);
// Back: visible, full size, then the keyboard takes the bottom part. Watch every frame.
await P.evaluate(() => {
  Object.defineProperty(document, "visibilityState", { configurable: true, get: () => "visible" }); document.dispatchEvent(new Event("visibilitychange"));
  window.__gaps = []; const n = document.querySelector(".chat-messages");
  const tick = () => { window.__gaps.push(Math.round(n.scrollHeight - n.scrollTop - n.clientHeight)); if (window.__gaps.length < 60) requestAnimationFrame(tick); };
  requestAnimationFrame(tick);
});
await P.setViewportSize({ width: 390, height: 844 }); await P.waitForTimeout(150);
await P.setViewportSize({ width: 390, height: 520 }); await P.waitForTimeout(800);
const gaps = await P.evaluate(() => window.__gaps);
check("every frame shows the newest message", gaps.length > 10 && gaps.every((g) => g < 5), gaps);
check("no page errors", !A.errs.length, A.errs);
await browser.close();
console.log(fails ? `${fails} FAILED` : "ALL PASS"); process.exit(fails ? 1 : 0);
