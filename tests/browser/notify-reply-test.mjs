// Replying from a notification (/api/notify-reply) and photo previews in notifications
// (/api/notify-photo), both with the phone's device token as the Android app sends them. An encrypted
// chat answers a plain reply with the keys to lock it to (409), and takes it locked.
import { chromium } from "playwright";
const BASE = "http://127.0.0.1:8080";
let fails = 0; const check = (l, c, x) => { if (!c) fails++; console.log((c ? "PASS " : "FAIL ") + l, c ? "" : JSON.stringify(x ?? "").slice(0, 400)); };
const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH || undefined });
const stamp = Date.now().toString(36);
async function person(tag) {
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 } });
  await ctx.route(/openfreemap/, (r) => r.fulfill({ contentType: "application/json", body: JSON.stringify({ version: 8, sources: {}, layers: [] }) }));
  const page = await ctx.newPage();
  await page.goto(BASE + "/"); await page.waitForTimeout(3000);
  await page.evaluate(async (email) => fetch("/api/auth/sign-up/email", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ email, password: "correct-horse-9", name: email.split("-")[0] }) }), `${tag}-${stamp}@test.dev`);
  await page.goto(BASE + "/"); await page.waitForTimeout(3500);
  await page.getByRole("button", { name: "Skip" }).click().catch(() => {});
  const call = (mod, fn, data) => page.evaluate(async ([mod, fn, data]) => { try { const m = await import(mod); return { ok: await m[fn](data === undefined ? undefined : { data }) }; } catch (e) { return { err: String(e?.message ?? e) }; } }, [mod, fn, data]);
  const openChat = async (name) => {
    if (await page.getByRole("dialog", { name: `Chat with ${name}` }).count()) return;
    await page.evaluate(() => [...document.querySelectorAll("button")].find((b) => b.textContent?.trim().startsWith("Friends") && b.getAttribute("aria-pressed") !== null)?.click()); await page.waitForTimeout(500);
    await page.getByRole("button", { name: "Move the menu up" }).click().catch(() => {}); await page.waitForTimeout(500);
    await page.locator(".app-sheet").getByText(name, { exact: true }).first().click(); await page.waitForTimeout(1500);
    await page.getByRole("button", { name: new RegExp(`^Message ${name}`) }).click(); await page.waitForTimeout(2000);
  };
  return { page, call, openChat };
}
const A = await person("ana"), B = await person("ben");
const M = "/src/lib/messages.ts";
const code = (await A.call("/src/lib/friend-requests.ts", "newFriendInvite")).ok.code; await B.call("/src/lib/friends.ts", "acceptFriend", { code });
const bId = (await A.call("/src/lib/friends.ts", "listFriends")).ok[0].id;
const aId = (await B.call("/src/lib/friends.ts", "listFriends")).ok[0].id;
const token = (await B.call("/src/lib/track-token.ts", "trackToken", { deviceId: `ben-${stamp}` })).ok.token;
const auth = { Authorization: `Bearer ${token}` };
const notify = async () => (await fetch(`${BASE}/api/notify`, { headers: auth })).json();
const reply = async (body, t = token) => { const r = await fetch(`${BASE}/api/notify-reply`, { method: "POST", headers: { Authorization: `Bearer ${t}`, "content-type": "application/json" }, body: JSON.stringify(body) }); return { status: r.status, body: await r.json().catch(() => null) }; };
const newest = async (who, thread) => { const rows = (await who.call(M, "listThread", { thread }))?.ok ?? []; return rows.find((m) => m.id === lastSent) ?? rows.at(-1); };
let lastSent = "";

// ---- A plain reply, in a chat and in a group
await A.call(M, "sendToThread", { thread: { kind: "friend", id: bId }, id: `m-${stamp}t1`, kind: "text", body: "Where are you?" });
lastSent = `m-${stamp}r1`;
let r = await reply({ thread: `friend:${aId}`, id: `m-${stamp}r1`, text: "  Ten minutes out  " });
check("a reply from the notification goes", r.status === 200 && r.body?.id === `m-${stamp}r1`, r);
let last = await newest(A, { kind: "friend", id: bId });
check("…Ana gets it", last?.id === `m-${stamp}r1` && last.body === "Ten minutes out", last);
check("…and it counts as Ben reading the chat (nothing unread for him)", !(await notify()).messages.some((m) => m.thread === `friend:${aId}`), await notify());
check("an empty reply: refused", (await reply({ thread: `friend:${aId}`, id: `m-${stamp}r2`, text: "   " })).status === 400);
check("a bad token: refused", (await reply({ thread: `friend:${aId}`, id: `m-${stamp}r3`, text: "hi" }, "c".repeat(64))).status === 401);
check("someone not a friend: refused", (await reply({ thread: "friend:nobody-here", id: `m-${stamp}r4`, text: "hi" })).status === 400);
const g = (await A.call("/src/lib/chat-groups.ts", "createGroup", { name: "Quarry crew", members: [bId] })).ok;
const gid = g?.id ?? (await B.call(M, "messageBoard")).ok.find((x) => x.thread.kind === "group").thread.id;
lastSent = `m-${stamp}g1`;
r = await reply({ thread: `group:${gid}`, id: `m-${stamp}g1`, text: "I'll bring snacks" });
check("a reply in a group goes", r.status === 200, r);
check("…and lands in the group", (await newest(A, { kind: "group", id: gid }))?.body === "I'll bring snacks");

// ---- A photo: flagged for a preview, and the preview fetched with the token
const pic = await A.page.evaluate(() => { const k = document.createElement("canvas"); k.width = 120; k.height = 80; const c = k.getContext("2d"); c.fillStyle = "#2a7"; c.fillRect(0, 0, 120, 80); return k.toDataURL("image/jpeg"); });
await A.call(M, "sendToThread", { thread: { kind: "friend", id: bId }, id: `m-${stamp}p1`, kind: "photo", body: "the trailhead", thumb: pic, image: pic });
let n = await notify();
const item = n.messages.find((m) => m.id === `m-${stamp}p1`);
check("a photo message is flagged for a preview", item?.picture === true, n.messages);
check("a text isn't", !n.messages.some((m) => m.id !== `m-${stamp}p1` && m.picture));
let res = await fetch(`${BASE}/api/notify-photo?thread=friend:${aId}&id=m-${stamp}p1`, { headers: auth });
const bytes = Buffer.from(await res.arrayBuffer());
check("the preview: a JPEG", res.status === 200 && /image\/jpeg/.test(res.headers.get("content-type") ?? "") && bytes[0] === 0xff && bytes[1] === 0xd8, [res.status, res.headers.get("content-type")]);
check("…not without the token", (await fetch(`${BASE}/api/notify-photo?thread=friend:${aId}&id=m-${stamp}p1`)).status === 401);
check("…not from another chat", (await fetch(`${BASE}/api/notify-photo?thread=group:${gid}&id=m-${stamp}p1`, { headers: auth })).status === 404);

// ---- Encrypted: both set up, then a plain reply gets the keys back; locked, it goes
for (const [who, other, pass, button] of [[A, "ben", "moose lamps at dawn", "Set up and encrypt this chat"], [B, "ana", "bens own secret", /Set up and join/]]) {
  await who.openChat(other);
  // Ana turns it on from the chat's menu; Ben joins from the line Ana's turning it on put in his chat.
  if (who === A) { await who.page.getByRole("button", { name: "More" }).click(); await who.page.waitForTimeout(400); }
  await who.page.getByRole("button", { name: /^Encryption/ }).first().click(); await who.page.waitForTimeout(400);
  await who.page.getByLabel("Passphrase", { exact: true }).fill(pass);
  await who.page.getByLabel("The same again").fill(pass);
  await who.page.getByRole("button", { name: button }).click(); await who.page.waitForTimeout(4000);
  await who.page.evaluate(async () => (await import("/src/lib/sheet-back.ts")).hideCoveringSheet()); await who.page.waitForTimeout(600);
}
const seal = (await B.call("/src/lib/e2e.ts", "chatSeal", { friendId: aId })).ok;
check("encryption on for both", seal?.on === true, seal);
r = await reply({ thread: `friend:${aId}`, id: `m-${stamp}e1`, text: "locked one" });
check("encrypted chat, plain reply: the keys to lock it to (409)", r.status === 409 && r.body?.seal?.mine === seal.mine && r.body.seal.theirs?.kid === seal.theirs.kid && !!r.body.seal.theirs.pub, r);
// The phone locks it (here the web's own lock, which the Android code matches) and sends it again.
// Ben's own id is bId; the friend he's writing to is Ana (aId).
const sealed2 = await B.page.evaluate(async ([me, friend]) => (await import("/src/lib/e2e-client.ts")).sealText(me, friend, "locked one"), [bId, aId]).catch((e) => String(e));
check("locked on the phone", typeof sealed2 === "string" && sealed2.startsWith('{"e":1'), sealed2);
r = await reply({ thread: `friend:${aId}`, id: `m-${stamp}e1`, text: "locked one", sealed: sealed2 });
check("…the locked reply goes", r.status === 200, r);
await A.page.reload(); await A.page.waitForTimeout(3500); await A.openChat("ben"); await A.page.waitForTimeout(2500);
check("…and Ana's phone opens it", (await A.page.getByText("locked one", { exact: true }).count()) >= 1, (await A.page.locator("body").innerText()).slice(-400));
// An encrypted photo's preview comes still locked, for the phone's key.
const pic2 = await A.page.evaluate(() => { const k = document.createElement("canvas"); k.width = 90; k.height = 60; k.getContext("2d").fillRect(0, 0, 90, 60); return k.toDataURL("image/jpeg"); });
const sealedPhoto = await A.page.evaluate(async ([me, friend, id, pic]) => {
  const e = await import("/src/lib/e2e-client.ts");
  return e.sealForSend(me, { id, thread: { kind: "friend", id: friend }, kind: "photo", body: "locked pic", thumb: pic, image: pic });
}, [aId, bId, `m-${stamp}e2`, pic2]).catch((e) => ({ err: String(e) }));
check("an encrypted photo locked on Ana's side", sealedPhoto?.enc === true, sealedPhoto);
await A.call(M, "sendToThread", sealedPhoto);
n = await notify();
check("…flagged for a preview", n.messages.find((m) => m.id === `m-${stamp}e2`)?.picture === true, n.messages.map((m) => m.id));
res = await fetch(`${BASE}/api/notify-photo?thread=friend:${aId}&id=m-${stamp}e2`, { headers: auth });
check("…its preview comes locked (for the phone's key)", res.status === 200 && /octet-stream/.test(res.headers.get("content-type") ?? ""), [res.status, res.headers.get("content-type")]);
await browser.close();
if (fails) { console.log(`${fails} FAILED`); process.exitCode = 1; } else console.log("ALL PASS");
