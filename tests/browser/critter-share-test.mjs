// Critter posts sent to a chat show as a post card (tap: its comments); $tickers in any text open
// the stock ($jack or $JACK); the message menu's words can't be selected.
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
const thread = { kind: "friend", id: bId };
// A Critter post as the Send button sends it.
const body = await A.page.evaluate(async () => {
  const { critterShareBody } = await import("/src/lib/critter-share.ts");
  const { feed } = await import("/src/lib/critter.ts");
  const p = feed(Date.now()).find((x) => x.sym) ?? feed(Date.now())[0];
  window.__post = p;
  return critterShareBody(p);
});
check("the shared text fits a chat message (500)", body.length <= 500, body.length);
const post = await A.page.evaluate(() => window.__post);
await A.call(M, "sendToThread", { thread, id: `m-${stamp}cr`, kind: "text", body });
await A.call(M, "sendToThread", { thread, id: `m-${stamp}tk`, kind: "text", body: "should I buy $jack or $XYZQ" });
await B.openChat("ana"); await B.page.waitForTimeout(4000);
const card = B.page.locator(`#chat-m-${stamp}cr`);
const tkCount = () => B.page.locator(`#chat-m-${stamp}tk`).count();
check("the post shows as a card: who and the words", (await card.getByRole("button", { name: new RegExp(`Critter post by`) }).count()) === 1 && (await card.innerText()).includes(post.who.name), await card.innerText());
check("…without the card's details showing", !(await card.innerText()).includes("critter:{"));
const list = (await B.call(M, "listThread", { thread: { kind: "friend", id: aId } })).ok;
await card.getByRole("button", { name: /Critter post by/ }).click(); await B.page.waitForTimeout(1500);
check("tapping it opens its comments", (await B.page.getByRole("dialog", { name: "Comments" }).count()) === 1);
await B.page.getByRole("dialog", { name: "Comments" }).getByRole("button").first().click(); await B.page.waitForTimeout(1200);
check("comments close back to the chat", (await B.page.getByRole("dialog", { name: "Comments" }).count()) === 0 && (await tkCount()) === 1);
await B.page.waitForTimeout(800);
// $jack: the stock opens; $XYZQ isn't a stock, so it's just words.
const tk = B.page.locator(`#chat-m-${stamp}tk`);
check("$jack is tappable, $XYZQ isn't", (await tk.getByRole("button", { name: "$jack" }).count()) === 1 && (await tk.getByRole("button", { name: "$XYZQ" }).count()) === 0);
await tk.getByRole("button", { name: "$jack" }).click(); await B.page.waitForTimeout(2500);
check("…and opens the stock: JACK, Jackalope Ventures", (await B.page.getByRole("dialog", { name: /^JACK / }).count()) === 1);
await B.page.screenshot({ path: "tests/browser/.run/sc/ticker-from-chat.png" });
await B.page.getByRole("dialog", { name: /^JACK / }).getByRole("button").first().click(); await B.page.waitForTimeout(1000);
// The message menu: nothing in it selects.
await B.page.evaluate(() => [...document.querySelectorAll('[role=dialog][aria-label^="JACK"]')].forEach((d) => d.remove()));
const bubble = tk.locator("div.rounded-2xl").first();
const bb = await bubble.boundingBox();
await B.page.mouse.move(bb.x + 10, bb.y + 10); await B.page.mouse.down(); await B.page.waitForTimeout(700); await B.page.mouse.up(); await B.page.waitForTimeout(600);
const menu = B.page.getByRole("dialog", { name: "Message" });
const sel = await B.page.evaluate(() => { const d = document.querySelector('[role=dialog][aria-label="Message"] .select-none'); return d ? getComputedStyle(d).userSelect : "none found"; });
check("the message menu's words can't be selected", (await menu.count()) === 1 && sel === "none", { menu: await menu.count(), sel });
check("no page errors", !A.errs.length && !B.errs.length, [...A.errs, ...B.errs]);
await browser.close();
console.log(fails ? `${fails} FAILED` : "ALL PASS");
process.exit(fails ? 1 : 0);
