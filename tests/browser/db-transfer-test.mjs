// Database transfer: a chat checks every few seconds, so previews the phone already has are left out
// by the database itself (they come back empty), while new ones still come with the message.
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
const thread = { kind: "friend", id: bId };
const jpg = await p.evaluate(() => { const c = document.createElement("canvas"); c.width = 80; c.height = 60; c.getContext("2d").fillStyle = "#3aa0c8"; c.getContext("2d").fillRect(0, 0, 80, 60); return c.toDataURL("image/jpeg", 0.7); });
const id = `m-${stamp}ph`;
const sent = await A.call("/src/lib/messages.ts", "sendToThread", { thread, id, kind: "photo", body: "creek", thumb: jpg, image: jpg });
check("a photo sent", !sent.err, sent.err);
const fresh = (await A.call("/src/lib/messages.ts", "listThread", { thread, media: true })).ok.find((m) => m.id === id);
check("a new photo comes with its preview", fresh?.thumb?.startsWith("data:image/") || fresh?.thumb?.startsWith("http"), fresh?.thumb?.slice(0, 30));
const known = (await A.call("/src/lib/messages.ts", "listThread", { thread, have: [id], media: true })).ok.find((m) => m.id === id);
check("one the phone has comes without it", known && known.thumb === "", known?.thumb?.slice(0, 30));
await p.getByRole("navigation", { name: "Main" }).getByRole("button", { name: /^Chats/ }).click(); await p.waitForTimeout(1500);
await p.getByText("ben", { exact: true }).first().click(); await p.waitForTimeout(9000);
const img = await p.evaluate(() => [...document.querySelectorAll("img")].some((i) => i.src.startsWith("data:image/") || i.src.startsWith("blob:")));
check("the preview still shows in the chat after several checks", img);
check("no page errors", !A.errs.length, A.errs);
await browser.close();
process.exit(fails ? 1 : 0);
