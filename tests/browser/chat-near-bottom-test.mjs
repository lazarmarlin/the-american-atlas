// A new text while you're scrolled up: a few texts up, it brings you down to it; a long way up,
// you stay where you are (with the "New message" button). And the typing bubble's size.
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
for (let i = 0; i < 60; i++) await B.call(M, "sendToThread", { thread: { kind: "friend", id: aId }, id: `m-${stamp}x${i}`, kind: "text", body: `message number ${i}` });
await A.openChat("ben"); await A.page.waitForTimeout(4000);
const scroller = `(() => { let n = document.getElementById("chat-m-${stamp}x59"); while (n && !(n.scrollHeight > n.clientHeight + 10 && getComputedStyle(n).overflowY !== "visible")) n = n.parentElement; return n; })()`;
const gap = () => A.page.evaluate((js) => { const n = eval(js); return Math.round(n.scrollHeight - n.scrollTop - n.clientHeight); }, scroller);
const up = (px) => A.page.evaluate(([js, px]) => { const n = eval(js); n.scrollTop = n.scrollHeight - n.clientHeight - px; n.dispatchEvent(new Event("scroll")); }, [scroller, px]);
check("opens at the newest", (await gap()) < 10, await gap());
await up(200); await A.page.waitForTimeout(500);
await B.call(M, "sendToThread", { thread: { kind: "friend", id: aId }, id: `m-${stamp}y1`, kind: "text", body: "just a few up" });
await A.page.waitForTimeout(6500);
check("a few texts up: a new one brings you down", (await gap()) < 20, await gap());
await up(1600); await A.page.waitForTimeout(500);
await B.call(M, "sendToThread", { thread: { kind: "friend", id: aId }, id: `m-${stamp}y2`, kind: "text", body: "a long way up" });
await A.page.waitForTimeout(6500);
const far = await gap();
check("a long way up: you stay put", far > 1000, far);
check("…with the New message button", (await A.page.getByRole("button", { name: /New message/ }).count()) >= 1);
// A reply to an old message: tapping its quote goes up to it.
await B.call(M, "sendToThread", { thread: { kind: "friend", id: aId }, id: `m-${stamp}r1`, kind: "text", body: "replying to that", replyTo: `m-${stamp}x3` });
await A.page.getByRole("button", { name: /New message/ }).click().catch(() => {}); await A.page.waitForTimeout(6000);
await A.page.evaluate((js) => { const n = eval(js); n.scrollTop = n.scrollHeight; }, scroller); await A.page.waitForTimeout(800);
await A.page.locator(`#chat-m-${stamp}r1`).getByRole("button", { name: /Go to the message/ }).click(); await A.page.waitForTimeout(1500);
const there = await A.page.evaluate((id) => { const el = document.getElementById(id); if (!el) return null; const r = el.getBoundingClientRect(); return { top: Math.round(r.top), bottom: Math.round(r.bottom), lit: el.className.includes("bg-accent") }; }, `chat-m-${stamp}x3`);
check("tapping a reply's quote goes up to the message it answers", there && there.top > 0 && there.bottom < 844, there);
check("…and lights it up", there?.lit, there);
// Three texts fired off quickly in a row: none dropped while the last is still going, in order.
const boxA = A.page.getByPlaceholder("Message");
for (const w of ["one", "two", "three"]) { await boxA.fill(`quick ${w}`); await boxA.press("Enter"); }
await A.page.waitForTimeout(4000);
const got = (await A.call(M, "listThread", { thread: { kind: "friend", id: bId } })).ok.filter((r) => /^quick /.test(r.body)).map((r) => r.body);
check("quick texts in a row: all sent, in order", got.join(",") === "quick one,quick two,quick three", got);
check("…and the box is empty after", (await boxA.inputValue()) === "");
// Slide right to reply: a short, quick slide does it (about 45 px, a tenth of a second's hold).
const swipeOn = A.page.locator(`#chat-m-${stamp}x59 div.rounded-2xl`).first();
await swipeOn.scrollIntoViewIfNeeded();
const sb = await swipeOn.boundingBox();
const y0 = sb.y + sb.height / 2;
await A.page.mouse.move(sb.x + 20, y0); await A.page.mouse.down();
for (let k = 1; k <= 8; k++) await A.page.mouse.move(sb.x + 20 + k * 6.5, y0);
await A.page.waitForTimeout(220); await A.page.mouse.up(); await A.page.waitForTimeout(500);
check("a short, quick slide starts a reply", (await A.page.getByTestId("reply-box").count()) === 1);
await A.page.getByRole("button", { name: "Cancel reply" }).click().catch(() => {});
check("no page errors", !A.errs.length && !B.errs.length, [...A.errs, ...B.errs]);
await browser.close();
console.log(fails ? `${fails} FAILED` : "ALL PASS");
process.exit(fails ? 1 : 0);
