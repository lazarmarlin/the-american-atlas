// Your own stickers: made from a picture, sent as a sticker (not a photo), saved from a friend's, locked in an encrypted chat.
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
// A cut-out: a red circle on a see-through square, as a PNG file.
const png = await A.page.evaluate(() => { const c = document.createElement("canvas"); c.width = c.height = 600; const g = c.getContext("2d"); g.fillStyle = "#e23d2b"; g.beginPath(); g.arc(300, 300, 180, 0, Math.PI * 2); g.fill(); return c.toDataURL("image/png"); });
const fs = await import("node:fs");
fs.mkdirSync("tests/browser/.run", { recursive: true });
fs.writeFileSync("tests/browser/.run/cutout.png", Buffer.from(png.split(",")[1], "base64"));
await A.call(M, "sendToThread", { thread: { kind: "friend", id: bId }, id: `m-${stamp}hi`, kind: "text", body: "hi" });
await A.openChat("ben"); await A.page.waitForTimeout(2000);
const p = A.page;
await p.getByRole("button", { name: "More" }).first().click(); await p.waitForTimeout(400);
await p.getByRole("button", { name: "My stickers" }).click(); await p.waitForTimeout(800);
const sheet = p.getByRole("dialog", { name: "My stickers" });
check("My stickers in the chat menu", (await sheet.count()) === 1);
await sheet.getByLabel("A picture for a sticker").setInputFiles("tests/browser/.run/cutout.png"); await p.waitForTimeout(2500);
let mine = (await A.call("/src/lib/my-stickers.ts", "listMyStickers")).ok;
check("a picture made into a sticker, kept with the account", mine?.length === 1, mine);
const made = (await A.call("/src/lib/my-stickers.ts", "myStickerImage", { id: mine[0].id })).ok?.image ?? "";
const look = await p.evaluate((src) => new Promise((res) => { const i = new Image(); i.onload = () => { const c = document.createElement("canvas"); c.width = i.width; c.height = i.height; const g = c.getContext("2d"); g.drawImage(i, 0, 0); res({ w: i.width, h: i.height, corner: g.getImageData(0, 0, 1, 1).data[3], middle: g.getImageData(i.width >> 1, i.height >> 1, 1, 1).data[3] }); }; i.src = src; }), made);
check("…trimmed to the cut-out, no bigger than 512 px, the see-through kept", /^data:image\/(webp|png)/.test(made) && look.w <= 512 && look.w < 600 && look.corner < 30 && look.middle > 200, { type: made.slice(0, 20), ...look });
await sheet.getByRole("button", { name: "Send this sticker" }).first().click(); await p.waitForTimeout(2500);
let rows = (await B.call(M, "listThread", { thread: { kind: "friend", id: aId } })).ok;
let st = rows.at(-1);
check("tap it: sent as a sticker (not a photo), with its picture", st?.kind === "sticker" && st.sticker?.id === "custom" && /^data:image\/(webp|png)/.test(st.thumb ?? ""), st && { kind: st.kind, sticker: st.sticker, thumb: (st.thumb ?? "").slice(0, 24) });
await p.screenshot({ path: "tests/browser/.run/sc/sticker-sent.png" });
// The drawer's Mine tab sends it too.
await p.getByRole("button", { name: /^Stickers$|Sticker/ }).first().click().catch(() => {}); await p.waitForTimeout(600);
const mineTab = p.getByRole("button", { name: "Mine", exact: true });
check("the sticker drawer has a Mine tab", (await mineTab.count()) === 1);
await mineTab.click(); await p.waitForTimeout(800);
await p.getByRole("button", { name: "Send this sticker" }).first().click(); await p.waitForTimeout(2000);
rows = (await B.call(M, "listThread", { thread: { kind: "friend", id: aId } })).ok;
check("…and from there", rows.filter((r) => r.sticker?.id === "custom").length === 2, rows.length);
// Bea's side: a sticker, no frame; she saves it.
await B.openChat("ana"); await B.page.waitForTimeout(2500);
const shown = await B.page.evaluate(() => { const img = [...document.querySelectorAll('img[alt="Sticker"]')].at(-1); if (!img) return null; const bubble = img.parentElement; return { w: img.getBoundingClientRect().width, bg: getComputedStyle(bubble).backgroundColor }; });
check("Ben sees the sticker, no bubble behind it", shown && shown.w > 40 && shown.w <= 145 && /rgba\(0, 0, 0, 0\)|transparent/.test(shown.bg), shown);
await B.page.screenshot({ path: "tests/browser/.run/sc/sticker-got.png" });
const last = B.page.locator('img[alt="Sticker"]').last();
const box = await last.boundingBox();
await B.page.mouse.move(box.x + box.width / 2, box.y + box.height / 2); await B.page.mouse.down(); await B.page.waitForTimeout(700); await B.page.mouse.up(); await B.page.waitForTimeout(600);
await B.page.getByRole("button", { name: "Save to My stickers" }).click(); await B.page.waitForTimeout(2000);
const hers = (await B.call("/src/lib/my-stickers.ts", "listMyStickers")).ok;
check("Ben saves it to her own stickers", hers?.length === 1, hers);
// Encrypted chat: the picture goes locked, and opens on Ben's phone.
await A.page.evaluate(async (me) => (await import("/src/lib/e2e-client.ts")).setUpE2e(me, "moose lamps at dawn"), aId);
await B.page.evaluate(async (me) => (await import("/src/lib/e2e-client.ts")).setUpE2e(me, "bens own secret"), bId);
await A.call("/src/lib/e2e.ts", "setChatSeal", { friendId: bId, on: true });
await A.page.waitForTimeout(500);
const sealed = await A.page.evaluate(async ([me, friend, image]) => (await import("/src/lib/e2e-client.ts")).sealForSend(me, { thread: { kind: "friend", id: friend }, id: "m-x", kind: "sticker", body: "Sticker", thumb: image, sticker: { id: "custom" } }), [aId, bId, made]);
check("encrypted chat: the picture's locked before it goes", sealed.enc === true && !String(sealed.thumb).startsWith("data:image/"), { enc: sealed.enc, thumb: String(sealed.thumb).slice(0, 30) });
const r = await A.call(M, "sendToThread", { ...sealed, id: `m-${stamp}enc` });
check("…the server takes it", !r.err, r);
const raw = (await B.call(M, "listThread", { thread: { kind: "friend", id: aId } })).ok.find((m) => m.id === `m-${stamp}enc`);
const opened = await B.page.evaluate(async ([me, friend, rows]) => (await import("/src/lib/e2e-client.ts")).openRows(me, friend, rows), [bId, aId, [raw]]);
check("…and opens on Ben's phone as the sticker", opened[0]?.kind === "sticker" && /^data:image\//.test(opened[0].thumb ?? "") && !opened[0].locked, { kind: opened[0]?.kind, thumb: (opened[0]?.thumb ?? "").slice(0, 24), locked: opened[0]?.locked });
check("no page errors", !A.errs.length && !B.errs.length, [...A.errs, ...B.errs]);
await browser.close();
if (fails) process.exitCode = 1; else console.log("ALL PASS");
