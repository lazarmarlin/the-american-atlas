// The send button: a bigger place to tap than the button itself (up a little, out to the edge), keeping the keyboard up.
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
    // Chats are under the Chats tab now.
    await page.getByRole("button", { name: "Chats", exact: true }).last().click(); await page.waitForTimeout(1500);
    await page.getByRole("dialog", { name: "Messages" }).getByText(name, { exact: true }).first().click(); await page.waitForTimeout(2000);
  };
  return { page, call, errs, openChat };
}
const A = await person("ana"), B = await person("ben");
const code = (await A.call("/src/lib/friend-requests.ts", "newFriendInvite")).ok.code; await B.call("/src/lib/friends.ts", "acceptFriend", { code });
const bId = (await A.call("/src/lib/friends.ts", "listFriends")).ok[0].id;
const aId = (await B.call("/src/lib/friends.ts", "listFriends")).ok[0].id;
const M = "/src/lib/messages.ts";
await A.call(M, "sendToThread", { thread: { kind: "friend", id: bId }, id: `m-${stamp}hi`, kind: "text", body: "hi" });
await A.openChat("ben"); await A.page.waitForTimeout(2000);
const p = A.page;
const box = p.getByPlaceholder("Message");
const send = p.getByRole("button", { name: "Send", exact: true });
const sent = async () => (await B.call(M, "listThread", { thread: { kind: "friend", id: aId } })).ok.filter((r) => r.kind === "text").map((r) => r.body);
await box.click(); await box.fill("one");
let b = await send.boundingBox();
const vw = p.viewportSize().width;
// Just above the button (where the thumb lands short of it).
await p.mouse.click(b.x + b.width / 2, b.y - 30); await p.waitForTimeout(1500);
check("a tap a little above the button sends", (await sent()).includes("one"), await sent());
check("…and the keyboard stays up (the box keeps focus)", await box.evaluate((el) => document.activeElement === el));
await box.fill("two"); b = await send.boundingBox();
await p.mouse.click(vw - 2, b.y + b.height / 2); await p.waitForTimeout(1500);
check("a tap out at the screen's edge sends", (await sent()).includes("two"));
await box.fill("three"); b = await send.boundingBox();
const sticker = await p.getByRole("button", { name: "Stickers" }).boundingBox();
await p.mouse.click(sticker.x + sticker.width / 2, sticker.y + sticker.height / 2); await p.waitForTimeout(800);
check("the sticker button still opens stickers (not covered)", (await p.getByRole("dialog", { name: "Stickers" }).count()) === 1 && !(await sent()).includes("three"));
await p.keyboard.press("Escape"); await p.getByRole("dialog", { name: "Stickers" }).getByRole("button", { name: /Close/ }).click().catch(() => {}); await p.waitForTimeout(600);
// Nothing typed: no send button, so nothing to tap above it.
await box.fill(""); await p.waitForTimeout(300);
check("no text, no send button (or reach)", (await p.getByTestId("send-reach").count()) === 0);
await p.screenshot({ path: "tests/browser/.run/sc/send-reach.png" });
check("no page errors", !A.errs.length, A.errs);
await browser.close();
if (fails) { console.log(`${fails} FAILED`); process.exitCode = 1; } else console.log("ALL PASS");
