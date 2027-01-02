// Encrypted chats: set up a passphrase, turn it on, the friend joins; messages, photos and files are
// locked on the server and open on both phones; plain ones are refused; a new device opens them with
// the passphrase (a wrong one doesn't); turning it off; groups can't be encrypted.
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
    await page.locator(".app-sheet").getByText(name, { exact: true }).first().click(); await page.waitForTimeout(1500);
    await page.getByRole("button", { name: new RegExp(`^Message ${name}`) }).click(); await page.waitForTimeout(2000);
  };
  return { page, call, errs, openChat, email };
}
const A = await person("ana"), B = await person("ben");
const code = (await A.call("/src/lib/friend-requests.ts", "newFriendInvite")).ok.code; await B.call("/src/lib/friends.ts", "acceptFriend", { code });
const bId = (await A.call("/src/lib/friends.ts", "listFriends")).ok[0].id;
const aId = (await B.call("/src/lib/friends.ts", "listFriends")).ok[0].id;
const M = "/src/lib/messages.ts";

// Ana: menu › Encryption › set a passphrase, which turns it on.
await A.openChat("ben");
await A.page.getByRole("button", { name: "More" }).click(); await A.page.waitForTimeout(400);
await A.page.getByRole("button", { name: /^Encryption/ }).click(); await A.page.waitForTimeout(400);
await A.page.getByLabel("Passphrase", { exact: true }).fill("moose lamps at dawn");
await A.page.getByLabel("The same again").fill("moose lamps at dawn");
await A.page.getByRole("button", { name: "Set up and encrypt this chat" }).click(); await A.page.waitForTimeout(4000);
await A.page.screenshot({ path: "tests/browser/.run/sc/e2e-setup.png" });
await A.page.evaluate(async () => (await import("/src/lib/sheet-back.ts")).hideCoveringSheet()); await A.page.waitForTimeout(500);
const lineA = await A.page.getByRole("button", { name: "Encryption" }).first().innerText().catch(() => "");
check("Ana's chat: waiting for Ben to set up", /Waiting for ben to set up encryption/i.test(lineA), lineA);
// Plain still goes while waiting.
let r = await A.call(M, "sendToThread", { thread: { kind: "friend", id: bId }, id: `m-${stamp}aa1`, kind: "text", body: "before it's on" });
check("while waiting, a plain message still goes", !!r.ok, r);

// Ben sees the note and joins.
await B.openChat("ana");
const lineB = await B.page.getByRole("button", { name: "Encryption" }).first().innerText().catch(() => "");
check("Ben's chat: Ana turned it on, set a passphrase to join", /turned on encryption\. Set a passphrase to join/i.test(lineB), lineB);
await B.page.getByRole("button", { name: "Encryption" }).first().click(); await B.page.waitForTimeout(400);
await B.page.getByLabel("Passphrase", { exact: true }).fill("bens own secret");
await B.page.getByLabel("The same again").fill("bens own secret");
await B.page.getByRole("button", { name: /Set up and join/ }).click(); await B.page.waitForTimeout(4000);
await B.page.evaluate(async () => (await import("/src/lib/sheet-back.ts")).hideCoveringSheet()); await B.page.waitForTimeout(800);
const seal = (await B.call("/src/lib/e2e.ts", "chatSeal", { friendId: aId })).ok;
check("now it's on for both", seal?.on && seal.mine && seal.theirs, seal);

// Ana sends: text and a photo, from the screen.
await A.page.reload(); await A.page.waitForTimeout(3500); await A.openChat("ben"); await A.page.waitForTimeout(1500);
const lineA2 = await A.page.getByRole("button", { name: "Encryption" }).first().innerText().catch(() => "");
check("Ana's line: encrypted", /^Encrypted\. Only you and ben/i.test(lineA2), lineA2);
await A.page.getByPlaceholder("Message").fill("meet at the quarry, bring the plaster");
await A.page.getByRole("button", { name: "Send", exact: true }).click(); await A.page.waitForTimeout(2500);
const pic = await A.page.evaluate(() => { const k = document.createElement("canvas"); k.width = 300; k.height = 200; const g = k.getContext("2d"); g.fillStyle = "#2a7"; g.fillRect(0, 0, 300, 200); return k.toDataURL("image/jpeg").split(",")[1]; });
await A.page.locator('input[type="file"][accept="image/*"][multiple]').setInputFiles([{ name: "p.jpg", mimeType: "image/jpeg", buffer: Buffer.from(pic, "base64") }]);
await A.page.waitForTimeout(500);
await A.page.getByPlaceholder(/A line about this photo/).fill("the tracks");
await A.page.getByRole("button", { name: "Send", exact: true }).last().click(); await A.page.waitForTimeout(4000);
await A.page.screenshot({ path: "tests/browser/.run/sc/e2e-ana.png" });
check("Ana sees her own message", (await A.page.getByText("meet at the quarry, bring the plaster").count()) >= 1);

// The server only has locked bytes.
const raw = (await B.call(M, "listThread", { thread: { kind: "friend", id: aId } })).ok;
const t = raw.find((m) => m.kind === "text" && m.sealed);
const p = raw.find((m) => m.kind === "photo" && m.sealed);
check("on the server: locked (no words, no picture)", t && /^\{"e":1,"s":"[0-9a-f]{16}","r":"[0-9a-f]{16}","d":/.test(t.body) && !JSON.stringify(raw).includes("quarry") && p && (p.thumb.startsWith("data:application/octet-stream;base64,") || (/^https?:\/\//.test(p.thumb) && (await (await fetch(p.thumb)).arrayBuffer()).byteLength > 0 && !Buffer.from(await (await fetch(p.thumb)).arrayBuffer()).subarray(0, 3).equals(Buffer.from([0xff, 0xd8, 0xff])))), raw.map((m) => ({ k: m.kind, s: m.sealed, b: m.body.slice(0, 40) })));
// The one from before it was on: encrypted too, once both phones were set up (sealEarlier).
let rawNow = raw;
for (let i = 0; i < 10 && rawNow.some((m) => m.kind === "text" && !m.sealed); i++) { await A.page.waitForTimeout(1500); rawNow = (await B.call(M, "listThread", { thread: { kind: "friend", id: aId }, media: true })).ok; }
check("the plain one from before gets encrypted too", !JSON.stringify(rawNow).includes("before it's on") && rawNow.filter((m) => m.kind === "text").every((m) => m.sealed), rawNow.map((m) => [m.kind, m.sealed, m.body.slice(0, 20)]));
// Plain refused now.
r = await B.call(M, "sendToThread", { thread: { kind: "friend", id: aId }, id: `m-${stamp}bb1`, kind: "text", body: "sneaky plain" });
check("a plain message is refused in an encrypted chat", /This chat is encrypted/.test(r.err ?? ""), r);
// A card isn't encrypted (and still goes).
r = await B.call(M, "sendToThread", { thread: { kind: "friend", id: aId }, id: `m-${stamp}bb2`, kind: "sticker", sticker: { id: "wave", icon: "foot", color: "#e2b15a" } });
check("cards aren't encrypted and still go", !!r.ok || /sticker/i.test(r.err ?? ""), r);

// Ben reads them.
await B.page.waitForTimeout(6000);
await B.page.screenshot({ path: "tests/browser/.run/sc/e2e-ben.png" });
check("Ben reads Ana's words", (await B.page.getByText("meet at the quarry, bring the plaster").count()) >= 1);
check("and the photo's caption and preview", (await B.page.getByText("the tracks").count()) >= 1 && (await B.page.locator('img[src^="data:image/jpeg"]').count()) >= 1);
// The full photo opens.
await B.page.getByRole("button", { name: "See the photo" }).last().click(); await B.page.waitForTimeout(2500);
const full = await B.page.evaluate(() => [...document.querySelectorAll("img.object-contain")].map((i) => ({ src: i.src.slice(0, 30), sharp: !i.className.includes("blur") })));
check("the full photo opens (unlocked on the phone)", full.some((f) => f.sharp && f.src.startsWith("data:image/jpeg")), full);
await B.page.evaluate(async () => (await import("/src/lib/sheet-back.ts")).hideCoveringSheet()); await B.page.waitForTimeout(500);
// Ben replies; Ana edits hers (stays locked).
await B.page.getByPlaceholder("Message").fill("on my way");
await B.page.getByRole("button", { name: "Send", exact: true }).click(); await B.page.waitForTimeout(2500);
const mine = (await A.call(M, "listThread", { thread: { kind: "friend", id: bId } })).ok.find((m) => m.kind === "text" && m.sealed && m.fromId !== bId);
r = await A.call(M, "editMessage", { thread: { kind: "friend", id: bId }, id: mine.id, body: "plain edit attempt" });
check("a locked message can't be edited to plain", /Update the app|encrypted/i.test(r.err ?? ""), r);

// A new device for Ana: locked until the passphrase.
const A2 = await person("ana", false);
await A2.openChat("ben"); await A2.page.waitForTimeout(2000);
const line2 = await A2.page.getByRole("button", { name: "Encryption" }).first().innerText().catch(() => "");
check("a new device: encrypted, enter your passphrase", /Enter your passphrase/.test(line2), line2);
check("and it can't read them yet", (await A2.page.getByText("meet at the quarry, bring the plaster").count()) === 0 && (await A2.page.getByText(/key this device doesn't have/).count()) >= 1);
await A2.page.getByRole("button", { name: "Encryption" }).first().click(); await A2.page.waitForTimeout(400);
await A2.page.getByLabel("Your passphrase").fill("wrong one entirely");
await A2.page.getByRole("button", { name: "Open", exact: true }).click(); await A2.page.waitForTimeout(3000);
check("a wrong passphrase doesn't open it", (await A2.page.getByText("That passphrase doesn't open it.").count()) === 1);
await A2.page.getByLabel("Your passphrase").fill("moose lamps at dawn");
await A2.page.getByRole("button", { name: "Open", exact: true }).click(); await A2.page.waitForTimeout(3500);
await A2.page.evaluate(async () => (await import("/src/lib/sheet-back.ts")).hideCoveringSheet()); await A2.page.waitForTimeout(6000);
await A2.page.screenshot({ path: "tests/browser/.run/sc/e2e-newdevice.png" });
check("with the passphrase, the new device reads them all", (await A2.page.getByText("meet at the quarry, bring the plaster").count()) >= 1 && (await A2.page.getByText("on my way").count()) >= 1);

// A long encrypted chat on another new device: it saves the history while still locked; after the
// passphrase, the older messages (further up than the newest page) open too, not just the newest.
await A.page.evaluate(async ([me, bId, stamp]) => {
  const e = await import("/src/lib/e2e-client.ts");
  const { sendToThread } = await import("/src/lib/messages.ts");
  for (let i = 0; i < 230; i++) await sendToThread({ data: await e.sealForSend(me, { thread: { kind: "friend", id: bId }, id: `m-${stamp}old${i}`, kind: "text", body: `old note ${i}` }) });
}, [aId, bId, stamp]);
const A3 = await person("ana", false);
await A3.openChat("ben"); await A3.page.waitForTimeout(9000);
check("a third device, locked: it can't read them", (await A3.page.getByText(/key this device doesn't have/).count()) >= 1);
await A3.page.getByRole("button", { name: "Encryption" }).first().click(); await A3.page.waitForTimeout(400);
await A3.page.getByLabel("Your passphrase").fill("moose lamps at dawn");
await A3.page.getByRole("button", { name: "Open", exact: true }).click(); await A3.page.waitForTimeout(3500);
await A3.page.evaluate(async () => (await import("/src/lib/sheet-back.ts")).hideCoveringSheet()); await A3.page.waitForTimeout(8000);
// Up through the history to the first messages.
for (let i = 0; i < 40 && !(await A3.page.getByText("old note 2", { exact: true }).count()); i++) {
  await A3.page.evaluate(() => { const n = document.querySelector('[role=dialog][aria-label^="Chat with"] .overflow-y-auto') ?? [...document.querySelectorAll(".overflow-y-auto")].sort((a, b) => b.scrollHeight - a.scrollHeight)[0]; n.scrollTop = 0; });
  await A3.page.waitForTimeout(700);
}
await A3.page.screenshot({ path: "tests/browser/.run/sc/e2e-older.png" });
check("after the passphrase, older messages open too", (await A3.page.getByText("old note 2", { exact: true }).count()) >= 1, await A3.page.getByText(/old note \d+$/).count());
check("…with nothing left unreadable", (await A3.page.getByText(/key this device doesn't have/).count()) === 0, await A3.page.getByText(/key this device doesn't have/).count());

// A file, locked before upload, opens on Ben's phone (name, size and contents).
await A.page.locator('input[aria-label="Pick a file"]').setInputFiles([{ name: "map-notes.txt", mimeType: "text/plain", buffer: Buffer.from("Tracks by the old mill, 40 paces north. ".repeat(20)) }]);
await A.page.waitForTimeout(6000);
await A.page.screenshot({ path: "tests/browser/.run/sc/e2e-file.png" });
let files = [];
for (let i = 0; i < 20 && !files.length; i++) {
  files = (await B.call(M, "listThread", { thread: { kind: "friend", id: aId }, media: true })).ok.filter((m) => m.kind === "file");
  if (!files.length) await B.page.waitForTimeout(1000);
}
check("the file's message is locked (no name on the server)", files.length === 1 && files[0].sealed && !files[0].media && !JSON.stringify(files[0]).includes("map-notes"), files);
const opened = await B.page.evaluate(async ([aId, me]) => {
  const { listThread, loadThreadPhoto } = await import("/src/lib/messages.ts");
  const e = await import("/src/lib/e2e-client.ts");
  const thread = { kind: "friend", id: aId };
  const rows = await e.openRows(me, aId, await listThread({ data: { thread, media: true } }));
  const f = rows.find((r) => r.kind === "file");
  const { image } = await loadThreadPhoto({ data: { thread, id: f.id, link: true } });
  const url = await e.chatFile(me, thread, f.id, image);
  const text = atob(url.split(",")[1]);
  return { name: f.media?.name, size: f.media?.size, type: url.slice(5, url.indexOf(";")), start: text.slice(0, 40) };
}, [aId, (await B.call("/src/lib/auth/session.ts", "noop").catch(() => null), await B.page.evaluate(async () => (await (await fetch("/api/auth/get-session")).json())?.user?.id))]);
check("Ben's phone opens it: its name, size and words", opened.name === "map-notes.txt" && opened.size === 800 && /^Tracks by the old mill/.test(opened.start), opened);

// Turning it off; groups can't.
await A.page.getByRole("button", { name: "More" }).click(); await A.page.waitForTimeout(400);
await A.page.getByRole("button", { name: "Encryption: on" }).click(); await A.page.waitForTimeout(400);
await A.page.getByRole("button", { name: "Turn off encryption in this chat" }).click(); await A.page.waitForTimeout(2000);
check("turned off", /Turned off/.test(await A.page.getByRole("status").last().innerText().catch(() => "")));
r = await B.call(M, "sendToThread", { thread: { kind: "friend", id: aId }, id: `m-${stamp}bb3`, kind: "text", body: "plain again" });
check("plain goes again once it's off", !!r.ok, r);
r = await A.call(M, "sendToThread", { thread: { kind: "group", id: "g-nothing" }, id: `m-${stamp}aa9`, kind: "text", body: '{"e":1}', enc: true });
check("groups can't be encrypted", !!r.err, r);
check("no page errors", !A.errs.length && !B.errs.length && !A2.errs.length, [...A.errs, ...B.errs, ...A2.errs]);
console.log(fails ? `${fails} FAILED` : "ALL PASS"); await browser.close();
