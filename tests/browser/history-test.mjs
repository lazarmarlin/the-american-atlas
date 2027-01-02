// Whole chat history: older pages from the server, saved on the phone, drawn as you scroll back.
import { chromium } from "playwright";
const BASE = "http://127.0.0.1:8080";
const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH || undefined, args: ["--use-gl=swiftshader", "--enable-webgl", "--ignore-gpu-blocklist"] });
const stamp = Date.now().toString(36);
let fails = 0;
const check = (l, c, x) => { if (!c) fails++; console.log((c ? "PASS " : "FAIL ") + l, c ? "" : JSON.stringify(x ?? "").slice(0, 400)); };
async function person(tag) {
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true });
  await ctx.route(/openfreemap|open-meteo/, (r) => r.fulfill({ contentType: "application/json", body: "{}" }));
  const page = await ctx.newPage(); const errs = []; page.on("pageerror", (e) => errs.push(e.message));
  await page.goto(BASE + "/"); await page.waitForTimeout(4000);
  await page.evaluate(async (email) => fetch("/api/auth/sign-up/email", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ email, password: "correct-horse-9", name: email.split("-")[0] }) }), `${tag}-${stamp}@test.dev`);
  await page.goto(BASE + "/"); await page.waitForTimeout(3500);
  await page.getByRole("button", { name: "Skip" }).click().catch(() => {});
  const call = (mod, fn, data) => page.evaluate(async ([mod, fn, data]) => { try { const m = await import(mod); return { ok: await m[fn](data === undefined ? undefined : { data }) }; } catch (e) { return { err: String(e?.message ?? e) }; } }, [mod, fn, data]);
  const tab = async (label) => { await page.evaluate((label) => [...document.querySelectorAll("button")].find((b) => b.textContent?.trim().startsWith(label) && b.getAttribute("aria-pressed") !== null)?.click(), label); await page.waitForTimeout(900); };
  return { page, ctx, call, tab, errs };
}
const F = "/src/lib/friends.ts", M = "/src/lib/messages.ts";
const A = await person("lazar"), B = await person("taylor");
const code = (await A.call("/src/lib/friend-requests.ts", "newFriendInvite")).ok.code; await B.call(F, "acceptFriend", { code });
const toA = { kind: "friend", id: (await B.call(F, "listFriends")).ok[0].id };
const N = 350;
// Seed fast, in the page, in order.
const seeded = await B.page.evaluate(async ([toA, stamp, N]) => {
  const m = await import("/src/lib/messages.ts"); let bad = 0;
  for (let i = 0; i < N; i++) { try { await m.sendToThread({ data: { thread: toA, id: `m-${stamp}h${i}`, kind: "text", body: `History ${i}` } }); } catch { bad++; } }
  return bad;
}, [toA, stamp, N]);
check(`seeded ${N} messages`, seeded === 0, seeded);
// Server paging
const first = (await B.call(M, "listThread", { thread: toA })).ok;
check("newest page is 100", first.length === 100 && first.at(-1).body === `History ${N - 1}`, first.length);
const older = (await B.call(M, "listThread", { thread: toA, before: first[0].id })).ok;
check("the page before it is the 100 before", older.length === 100 && older.at(-1).body === `History ${N - 101}` && older[0].body === `History ${N - 200}`, [older[0]?.body, older.at(-1)?.body]);
const p = A.page;
const open = async () => {
  await A.tab("Friends"); await p.getByRole("button", { name: "Move the menu up" }).click().catch(() => {}); await p.waitForTimeout(500);
  await p.getByText("taylor", { exact: true }).first().click(); await p.waitForTimeout(1500);
  const msgBtn = p.getByRole("button", { name: /^Message taylor/ });
  if (await msgBtn.count()) { await msgBtn.click(); await p.waitForTimeout(1500); }
};
await open();
const count = () => p.evaluate(() => [...document.querySelectorAll(".chat-messages [id^='chat-']")].length);
const c0 = await count();
check("draws only the newest messages at first", c0 > 0 && c0 <= 130, c0);
// Background fill: whole history saved on the phone.
await p.waitForTimeout(6000);
const saved = await p.evaluate(async () => new Promise((res) => { const r = indexedDB.open("atlas-chat-cache"); r.onsuccess = () => { const st = r.result.transaction("kv").objectStore("kv"); const all = st.getAll(); all.onsuccess = () => res(Math.max(0, ...all.result.filter(Array.isArray).map((x) => x.length))); }; }));
check(`whole conversation saved on the phone (${N})`, saved === N, saved);
// Scroll back to the very first message.
for (let i = 0; i < 10; i++) { await p.evaluate(() => { const n = document.querySelector(".chat-messages"); n.scrollTop = 0; n.dispatchEvent(new Event("scroll")); }); await p.waitForTimeout(500); }
check("scrolling back reaches the first message", (await p.locator(".chat-messages").getByText("History 0", { exact: true }).count()) === 1, await count());
check("all messages drawn once, in order", await p.evaluate((N) => { const t = [...document.querySelectorAll(".chat-messages [id^='chat-']")].map((e) => e.textContent.match(/History (\d+)/)?.[1]).filter(Boolean).map(Number); return t.length === N && t.every((v, i) => v === i); }, N));
check("no 'earlier messages' hint at the start", (await p.getByText(/earlier messages/).count()) === 0);
await p.screenshot({ path: "tests/browser/.run/sc/hist-1-top.png" });
// Scroll position stays put when more are drawn above: check middle.
// Offline reopen: everything from the phone.
const backOut = () => p.evaluate(async () => { const { hideCoveringSheet } = await import("/src/lib/sheet-back.ts"); return hideCoveringSheet(); });
await backOut(); await p.waitForTimeout(800);
check("chat closed", (await p.getByRole("dialog", { name: "Chat with taylor" }).count()) === 0);
await A.ctx.setOffline(true);
await p.evaluate(() => [...document.querySelectorAll("button, [role=button]")].find((b) => /^(Message )?taylor/.test(b.getAttribute("aria-label") ?? b.textContent?.trim() ?? ""))?.click());
await p.waitForTimeout(1500);
if (!(await p.getByRole("dialog", { name: "Chat with taylor" }).count())) { await p.evaluate(() => [...document.querySelectorAll("button")].filter((b) => /^Message taylor/.test(b.getAttribute("aria-label") ?? "")).at(-1)?.click()); await p.waitForTimeout(1500); }
check("offline: chat opens", (await p.getByRole("dialog", { name: "Chat with taylor" }).count()) === 1);
for (let i = 0; i < 6; i++) { await p.evaluate(() => { const n = document.querySelector(".chat-messages"); n.scrollTop = 0; n.dispatchEvent(new Event("scroll")); }); await p.waitForTimeout(400); }
check("offline: whole saved chat scrolls back to the first message", (await p.locator(".chat-messages").getByText("History 0", { exact: true }).count()) === 1, await count());
await A.ctx.setOffline(false);
check("no page errors", !A.errs.length && !B.errs.length, [...A.errs, ...B.errs]);
console.log(fails ? `${fails} FAILED` : "ALL PASS");
await browser.close();
