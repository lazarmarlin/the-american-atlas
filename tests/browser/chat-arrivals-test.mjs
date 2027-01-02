// Things waiting for you in a chat: sky reactions sent while you were away play one after another, in
// the order they were sent, when you open it; and a letter that has arrived moves to the bottom.
import { chromium } from "playwright";
const BASE = "http://127.0.0.1:8080";
const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH || undefined });
const stamp = Date.now().toString(36);
let fails = 0; const check = (l, c, x) => { if (!c) fails++; console.log((c ? "PASS " : "FAIL ") + l, c ? "" : JSON.stringify(x ?? "").slice(0, 600)); };
async function person(tag) {
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, permissions: ["geolocation"], geolocation: { latitude: 36.16, longitude: -86.78 } });
  await ctx.route(/openfreemap/, (r) => r.fulfill({ contentType: "application/json", body: JSON.stringify({ version: 8, sources: {}, layers: [] }) }));
  await ctx.route(/open-meteo/, (r) => r.fulfill({ contentType: "application/json", body: "[]" }));
  const page = await ctx.newPage(); const errs = []; page.on("pageerror", (e) => errs.push(e.message));
  await page.goto(BASE + "/"); await page.waitForTimeout(3000);
  await page.evaluate(async (email) => fetch("/api/auth/sign-up/email", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ email, password: "correct-horse-9", name: email.split("-")[0] }) }), `${tag}-${stamp}@test.dev`);
  await page.goto(BASE + "/"); await page.waitForTimeout(3000);
  await page.getByRole("button", { name: "Skip" }).click().catch(() => {});
  const call = (mod, fn, data) => page.evaluate(async ([mod, fn, data]) => { try { const m = await import(mod); return { ok: await m[fn](data === undefined ? undefined : { data }) }; } catch (e) { return { err: String(e?.message ?? e) }; } }, [mod, fn, data]);
  return { page, call, errs };
}
const F = "/src/lib/friends.ts", M = "/src/lib/messages.ts";
const A = await person("ann"), B = await person("bea");
const code = (await A.call("/src/lib/friend-requests.ts", "newFriendInvite")).ok.code;
await B.call(F, "acceptFriend", { code });
const aId = (await B.call(F, "listFriends")).ok[0].id;
const toAnn = { kind: "friend", id: aId };
// Ann's had the chat open once (so it has a "read up to").
await A.call(M, "listMessages", { thread: { kind: "friend", id: (await A.call(F, "listFriends")).ok[0].id }, have: [] }).catch(() => {});
await B.call(M, "sendToThread", { thread: toAnn, id: `m-${stamp}hi`, kind: "text", body: "hi before" });
await A.page.waitForTimeout(1200);
// 1. Bea sends a letter that's already arrived, then a message after it; then three sky reactions.
const letterId = `cap_${stamp}`;
const letterBody = await B.page.evaluate(async ([id]) => (await import("/src/lib/capsules.ts")).capsuleBody({ id, k: "letter", u: Date.now() - 60_000, t: Date.now() - 3 * 3600_000, sp: "pony", c: "AAAAAAAAAAAAAAAAAAAAAA==", pm: "Nashville" }), [letterId]);
const sent = [];
sent.push(await B.call(M, "sendToThread", { thread: toAnn, id: `m-${stamp}lt`, kind: "text", body: letterBody }));
sent.push(await B.call(M, "sendToThread", { thread: toAnn, id: `m-${stamp}af`, kind: "text", body: "a message after the letter" }));
const skies = ["sky-storm", "sky-rainbow", "sky-ufo"];
for (const [i, id] of skies.entries()) { await B.page.waitForTimeout(400); sent.push(await B.call(M, "sendToThread", { thread: toAnn, id: `m-${stamp}s${i}`, kind: "sticker", sticker: { id, icon: "raccoon", color: "#e58ab0" } })); }
check("bea's messages went", sent.every((r) => r.ok), sent.filter((r) => !r.ok));
// Ann comes back an hour later, as far as the 45-second rule goes: only "came in while away" plays them.
await A.page.evaluate(() => { const real = Date.now.bind(Date); Date.now = () => real() + 3600_000; });
await A.page.waitForTimeout(500);
// 2. Ann opens the chat: watch which reactions play, in what order.
await A.page.evaluate(() => {
  window.__skySeen = [];
  const look = () => { const el = document.querySelector('[data-testid="sky-reaction"]'); const k = el?.getAttribute("data-kind"); if (k && window.__skySeen.at(-1) !== k) window.__skySeen.push(k); };
  new MutationObserver(look).observe(document.body, { subtree: true, childList: true, attributes: true, attributeFilter: ["data-kind"] });
});
await A.page.getByRole("navigation", { name: "Main" }).getByRole("button", { name: /^Chats/ }).click(); await A.page.waitForTimeout(1500);
await A.page.getByRole("button", { name: /bea/ }).first().click();
await A.page.waitForTimeout(2500);
await A.page.screenshot({ path: "/tmp/mdt/arrivals-open.png" });
// Each plays for a few seconds; wait for all three.
await A.page.waitForFunction(() => (window.__skySeen ?? []).length >= 3, null, { timeout: 40000 }).catch(() => {});
const seen = await A.page.evaluate(() => window.__skySeen);
check("all three play, one after another, in the order sent", JSON.stringify(seen) === JSON.stringify(skies), seen);
// 3. The letter's at the bottom, after the message sent after it (and the stickers).
const order = await A.page.evaluate(() => [...document.querySelectorAll("[data-bubble]")].map((el) => el.getAttribute("data-bubble")));
const iL = order.indexOf(`m-${stamp}lt`), iAfter = order.indexOf(`m-${stamp}af`);
check("the arrived letter moved to the bottom", iL >= 0 && iL === order.length - 1 && iAfter < iL, order.slice(-6));
await A.page.screenshot({ path: "/tmp/mdt/arrivals-letter.png" });
// Opening again: it stays put, and nothing plays twice.
await A.page.reload(); await A.page.waitForTimeout(3500);
await A.page.getByRole("button", { name: "Skip" }).click().catch(() => {});
await A.page.evaluate(() => { window.__skySeen = []; const look = () => { const k = document.querySelector('[data-testid="sky-reaction"]')?.getAttribute("data-kind"); if (k && window.__skySeen.at(-1) !== k) window.__skySeen.push(k); }; new MutationObserver(look).observe(document.body, { subtree: true, childList: true, attributes: true }); });
await A.page.getByRole("navigation", { name: "Main" }).getByRole("button", { name: /^Chats/ }).click(); await A.page.waitForTimeout(1500);
await A.page.getByRole("button", { name: /bea/ }).first().click(); await A.page.waitForTimeout(4000);
const again = await A.page.evaluate(() => [...document.querySelectorAll("[data-bubble]")].map((el) => el.getAttribute("data-bubble")));
check("next time, the letter's still at the bottom", again.at(-1) === `m-${stamp}lt`, again.slice(-4));
check("and the reactions don't play again", (await A.page.evaluate(() => window.__skySeen.length)) === 0, await A.page.evaluate(() => window.__skySeen));
check("no page errors", !A.errs.length && !B.errs.length, [...A.errs, ...B.errs]);
await browser.close();
console.log(fails ? `${fails} FAILED` : "ALL PASS"); process.exit(fails ? 1 : 0);
