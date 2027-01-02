// Encrypted chats, more: earlier messages get encrypted once it is on (texts, a photo); replies to
// encrypted messages, the chat list and notification previews say what they say; the "Encrypted" note
// can be put away (and brought back); reactions are solid.
import { chromium } from "playwright";
const BASE = "http://127.0.0.1:8080";
let fails = 0; const check = (l, c, x) => { if (!c) fails++; console.log((c ? "PASS " : "FAIL ") + l, c ? "" : JSON.stringify(x ?? "").slice(0, 400)); };
const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH || undefined });
const stamp = Date.now().toString(36);
async function person(tag, signUp = true) {
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 } });
  await ctx.route(/openfreemap/, (r) => r.fulfill({ contentType: "application/json", body: JSON.stringify({ version: 8, sources: {}, layers: [] }) }));
  const page = await ctx.newPage(); const errs = []; page.on("pageerror", (e) => errs.push(e.message));
  await page.goto(BASE + "/"); await page.waitForTimeout(3000);
  const email = `${tag}-${stamp}@test.dev`;
  await page.evaluate(async ([email, up]) => fetch(up ? "/api/auth/sign-up/email" : "/api/auth/sign-in/email", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ email, password: "correct-horse-9", name: email.split("-")[0] }) }), [email, signUp]);
  await page.goto(BASE + "/"); await page.waitForTimeout(3500);
  await page.getByRole("button", { name: "Skip" }).click().catch(() => {});
  const call = (mod, fn, data) => page.evaluate(async ([mod, fn, data]) => { try { const m = await import(mod); return { ok: await m[fn](data === undefined ? undefined : { data }) }; } catch (e) { return { err: String(e?.message ?? e) }; } }, [mod, fn, data]);
  const tab = async (label) => { await page.evaluate((label) => [...document.querySelectorAll("button")].find((b) => b.textContent?.trim().startsWith(label) && b.getAttribute("aria-pressed") !== null)?.click(), label); await page.waitForTimeout(900); };
  const openChat = async (name) => {
    if (await page.getByRole("dialog", { name: `Chat with ${name}` }).count()) return;
    await tab("Friends"); await page.getByRole("button", { name: "Move the menu up" }).click().catch(() => {}); await page.waitForTimeout(500);
    if (await page.getByRole("dialog", { name: `Chat with ${name}` }).count()) return;
    await page.locator(".app-sheet").getByText(name, { exact: true }).first().click(); await page.waitForTimeout(1500);
    if (await page.getByRole("dialog", { name: `Chat with ${name}` }).count()) return;
    await page.getByRole("button", { name: new RegExp(`^Message ${name}`) }).click(); await page.waitForTimeout(2000);
  };
  return { page, call, errs, openChat, email };
}
const A = await person("ana"), B = await person("ben");
const code = (await A.call("/src/lib/friend-requests.ts", "newFriendInvite")).ok.code; await B.call("/src/lib/friends.ts", "acceptFriend", { code });
const bId = (await A.call("/src/lib/friends.ts", "listFriends")).ok[0].id;
const aId = (await B.call("/src/lib/friends.ts", "listFriends")).ok[0].id;
const M = "/src/lib/messages.ts";

const back = (P) => P.page.evaluate(async () => (await import("/src/lib/sheet-back.ts")).hideCoveringSheet());

// Before encryption: plain texts, a photo, a reaction.
const jpeg = await A.page.evaluate(() => { const k = document.createElement("canvas"); k.width = 240; k.height = 160; const g = k.getContext("2d"); g.fillStyle = "#c63"; g.fillRect(0, 0, 240, 160); return k.toDataURL("image/jpeg", 0.8); });
await B.call(M, "sendToThread", { thread: { kind: "friend", id: aId }, id: `m-${stamp}b0`, kind: "text", body: "the old secret spot" });
await A.call(M, "sendToThread", { thread: { kind: "friend", id: bId }, id: `m-${stamp}a0`, kind: "photo", body: "old photo", thumb: jpeg, image: jpeg });
await A.call(M, "toggleReaction", { thread: { kind: "friend", id: bId }, id: `m-${stamp}b0`, mark: "heart" });

// Both set up; Ana turns it on.
await A.openChat("ben");
await A.page.getByRole("button", { name: "More" }).click(); await A.page.waitForTimeout(400);
await A.page.getByRole("button", { name: /^Encryption/ }).click(); await A.page.waitForTimeout(400);
await A.page.getByLabel("Passphrase", { exact: true }).fill("moose lamps at dawn");
await A.page.getByLabel("The same again").fill("moose lamps at dawn");
await A.page.getByRole("button", { name: "Set up and encrypt this chat" }).click(); await A.page.waitForTimeout(4000);
await back(A); await A.page.waitForTimeout(400);
await B.openChat("ana");
await B.page.getByRole("button", { name: "Encryption" }).first().click(); await B.page.waitForTimeout(400);
await B.page.getByLabel("Passphrase", { exact: true }).fill("bens own secret");
await B.page.getByLabel("The same again").fill("bens own secret");
await B.page.getByRole("button", { name: /Set up and join/ }).click(); await B.page.waitForTimeout(6000);
await back(B); await B.page.waitForTimeout(500);

// Ben's phone (on, ready) encrypts what went before.
let rows = [];
for (let i = 0; i < 20; i++) {
  rows = (await A.call(M, "listThread", { thread: { kind: "friend", id: bId }, media: true })).ok;
  if (rows.length && rows.every((m) => m.sealed || !["text", "photo"].includes(m.kind))) break;
  await A.page.waitForTimeout(1500);
}
check("earlier messages are encrypted on the server (text and photo)", rows.length >= 2 && rows.every((m) => m.sealed) && !JSON.stringify(rows).includes("old secret spot") && !JSON.stringify(rows).includes("old photo"), rows.map((m) => [m.kind, m.sealed, m.body.slice(0, 20)]));
const openA = await A.page.evaluate(async ([me, f, rows]) => (await import("/src/lib/e2e-client.ts")).openRows(me, f, rows), [aId, bId, rows]);
check("…and open for Ana (text, photo caption and preview)", openA.some((m) => m.body === "the old secret spot" && !m.locked) && openA.some((m) => m.kind === "photo" && m.body === "old photo" && m.thumb.startsWith("data:image/jpeg")), openA.map((m) => [m.kind, m.body, m.locked]));
const fullPhoto = await A.page.evaluate(async ([me, f, id]) => { const e = await import("/src/lib/e2e-client.ts"); const m = await import("/src/lib/messages.ts"); const { getFile } = await import("/src/lib/file-get.ts"); const got = await getFile((link) => m.loadThreadPhoto({ data: { thread: { kind: "friend", id: f }, id, link } })); return (await e.chatFile(me, { kind: "friend", id: f }, id, got)).slice(0, 30); }, [aId, bId, `m-${stamp}a0`]);
check("…the full photo opens", fullPhoto.startsWith("data:image/jpeg"), fullPhoto);
const openB = await B.page.evaluate(async ([me, f]) => { const m = await import("/src/lib/messages.ts"); const r = await m.listThread({ data: { thread: { kind: "friend", id: f }, media: true } }); return (await import("/src/lib/e2e-client.ts")).openRows(me, f, r); }, [bId, aId]);
check("…and for Ben", openB.some((m) => m.body === "the old secret spot" && !m.locked), openB.map((m) => [m.body, m.locked]));

// A reply to an encrypted message shows what it quotes.
await B.page.evaluate(async ([me, f, id, stamp]) => { const e = await import("/src/lib/e2e-client.ts"); const m = await import("/src/lib/messages.ts"); const data = await e.sealForSend(me, { thread: { kind: "friend", id: f }, id: `m-${stamp}b2`, kind: "text", body: "yes, that one", replyTo: id }); await m.sendToThread({ data }); }, [bId, aId, `m-${stamp}b0`, stamp]);
const withReply = await A.page.evaluate(async ([me, f]) => { const m = await import("/src/lib/messages.ts"); const r = await m.listThread({ data: { thread: { kind: "friend", id: f }, media: true } }); return (await import("/src/lib/e2e-client.ts")).openRows(me, f, r); }, [aId, bId]);
const rep = withReply.find((m) => m.body === "yes, that one");
check("a reply quotes the encrypted message's words", rep?.reply?.text === "the old secret spot", rep?.reply);

// The chat list says what the newest message says.
await A.page.goto(BASE + "/"); await A.page.waitForTimeout(3500); await A.page.getByRole("navigation", { name: "Main" }).getByRole("button", { name: /^Chats/ }).click(); await A.page.waitForTimeout(2500);
const board = await A.page.getByRole("dialog", { name: "Messages" }).innerText().catch(() => "");
check("the chat list shows the message, not \"Encrypted message\"", board.includes("yes, that one") && !board.includes("Encrypted message"), board.slice(0, 300));
// Notifications (the app's own and in-app): the newest unread, opened on the phone.
await B.page.evaluate(async ([me, f, stamp]) => { const e = await import("/src/lib/e2e-client.ts"); const m = await import("/src/lib/messages.ts"); await m.sendToThread({ data: await e.sealForSend(me, { thread: { kind: "friend", id: f }, id: `m-${stamp}b3`, kind: "text", body: "see you at nine" }) }); }, [bId, aId, stamp]);
const sum = (await A.call(M, "unreadSummary")).ok;
const latest = sum.latest.find((m) => m.id === `m-${stamp}b3`);
const said = latest?.sealed ? await A.page.evaluate(async ([me, f, s, k]) => (await import("/src/lib/e2e-client.ts")).openPreview(me, f, s, k), [aId, bId, latest.sealed, latest.kind]) : null;
check("a notification's text opens on the phone", latest?.preview === "Encrypted message" && said === "see you at nine", { latest: latest && { ...latest, sealed: latest.sealed?.slice(0, 20) }, said });
await A.page.goto(BASE + "/"); await A.page.waitForTimeout(3500);

// The note at the top: put away, and back.
await A.openChat("ben"); await A.page.waitForTimeout(1500);
const note = A.page.getByRole("button", { name: "Hide the encrypted note" });
check("the encrypted note can be put away", (await note.count()) === 1);
await note.click(); await A.page.waitForTimeout(300);
check("…gone", (await A.page.getByText(/^Encrypted\. Only you and ben/).count()) === 0);
await A.page.reload(); await A.page.waitForTimeout(3500); await A.openChat("ben"); await A.page.waitForTimeout(1500);
check("…and stays gone", (await A.page.getByText(/^Encrypted\. Only you and ben/).count()) === 0);
await A.page.getByRole("button", { name: "More" }).click(); await A.page.waitForTimeout(400);
await A.page.getByRole("button", { name: /^Encryption/ }).click(); await A.page.waitForTimeout(500);
await A.page.getByLabel(/Show the "Encrypted" note/).check(); await A.page.waitForTimeout(300);
await back(A); await A.page.waitForTimeout(400);
check("…brought back from the encryption sheet", (await A.page.getByText(/^Encrypted\. Only you and ben/).count()) === 1);

// Reactions are solid, not see-through.
const pill = await A.page.locator('button[aria-label^="❤"]').first().evaluate((el) => getComputedStyle(el).backgroundColor).catch(() => null);
check("reaction pills have a background", pill && pill !== "rgba(0, 0, 0, 0)" && !/, 0\)$/.test(pill), pill);
await A.page.screenshot({ path: "tests/browser/.run/sc/e2e-more.png" });

check("no page errors", !A.errs.length && !B.errs.length, [...A.errs, ...B.errs]);
await browser.close();
console.log(fails ? `${fails} FAILED` : "ALL PASS");
process.exit(fails ? 1 : 0);
