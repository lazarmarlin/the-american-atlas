import { chromium } from "playwright";
const BASE = "http://127.0.0.1:8080";
const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH || undefined, args: ["--use-gl=swiftshader","--enable-webgl","--ignore-gpu-blocklist"] });
const stamp = Date.now().toString(36);
const check = (l, c, x) => console.log((c ? "PASS " : "FAIL ") + l, c ? "" : JSON.stringify(x ?? "").slice(0, 400));
async function person(tag) {
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 } });
  await ctx.route(/openfreemap/, (r) => r.fulfill({ contentType: "application/json", body: JSON.stringify({ version: 8, sources: {}, layers: [] }) }));
  const page = await ctx.newPage(); const errs = []; page.on("pageerror", (e) => errs.push(e.message));
  await page.goto(BASE + "/"); await page.waitForTimeout(4500);
  await page.evaluate(async (email) => fetch("/api/auth/sign-up/email", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ email, password: "correct-horse-9", name: email.split("-")[0] }) }), `${tag}-${stamp}@test.dev`);
  await page.goto(BASE + "/"); await page.waitForTimeout(3500);
  await page.getByRole("button", { name: "Skip" }).click().catch(() => {});
  const call = (mod, fn, data) => page.evaluate(async ([mod, fn, data]) => { try { const m = await import(mod); return { ok: await m[fn](data === undefined ? undefined : { data }) }; } catch (e) { return { err: String(e?.message ?? e) }; } }, [mod, fn, data]);
  const back = () => page.evaluate(async () => { const { hideCoveringSheet } = await import("/src/lib/sheet-back.ts"); return hideCoveringSheet() ? "closed" : "EXIT"; }).then(async (r) => { await page.waitForTimeout(600); return r; });
  const tab = async (label) => { await page.evaluate((label) => [...document.querySelectorAll("button")].find((b) => b.textContent?.trim().startsWith(label) && b.getAttribute("aria-pressed") !== null)?.click(), label); await page.waitForTimeout(900); };
  return { page, call, back, tab, errs };
}
const A = await person("ann"), B = await person("bob");
const code = (await A.call("/src/lib/friend-requests.ts", "newFriendInvite")).ok.code;
await B.call("/src/lib/friends.ts", "acceptFriend", { code });
const bobId = (await A.call("/src/lib/friends.ts", "listFriends")).ok[0].id;
const annId = (await B.call("/src/lib/friends.ts", "listFriends")).ok[0].id;
const group = (await A.call("/src/lib/chat-groups.ts", "createGroup", { name: "Road crew", members: [bobId] })).ok;
const send = async (thread, n, body) => { const r = await B.call("/src/lib/messages.ts", "sendToThread", { thread, id: `m-${stamp}${n}`, kind: "text", body }); if (r.err) console.log("send failed", r.err); return r; };
const unread = async () => (await A.call("/src/lib/messages.ts", "unreadSummary")).ok;
const p = A.page;

// 1. Something arriving while the chat's open, after its last check: read once you leave.
await send({ kind: "friend", id: annId }, "a", "First one");
await p.reload(); await p.waitForFunction(() => !document.body.innerText.includes("Opening the atlas"), null, { timeout: 60000 }); await p.waitForTimeout(2500);
await p.getByRole("navigation", { name: "Main" }).getByRole("button", { name: /^Chats/ }).click(); await p.waitForTimeout(1500);
await p.getByText("bob", { exact: true }).first().click(); await p.waitForTimeout(2500);
await send({ kind: "friend", id: annId }, "b", "Second one");
await p.waitForTimeout(500);
await A.back();
await p.waitForTimeout(1500);
let un = await unread();
check("leaving a chat marks what came in while it was open", !un.friends[bobId], un);

// 2. Mark all as read: friends, groups and thumbs-up.
await send({ kind: "friend", id: annId }, "c", "Third one");
if (group?.id) await send({ kind: "group", id: group.id }, "d", "Group hello");
await p.evaluate(() => document.dispatchEvent(new Event("visibilitychange")));
await p.waitForTimeout(800);
await p.waitForTimeout(1500);
const btn = p.getByTestId("mark-all-read");
check("the Messages list shows Mark all as read when something's unread", (await btn.count()) === 1);
await p.screenshot({ path: "tests/browser/.run/sc/mark-all-read.png" });
check("the list shows the newest message once it comes in", (await p.getByText("Third one").count()) > 0 && (await p.getByText("Group hello").count()) > 0);
await btn.click(); await p.waitForTimeout(1500);
un = await unread();
check("Mark all as read clears every chat", !Object.values(un.friends).some(Boolean) && !Object.values(un.groups).some(Boolean) && !un.likes, un);
check("the button goes away once nothing's unread", (await btn.count()) === 0);
check("no page errors", !A.errs.length, A.errs);
await browser.close();
