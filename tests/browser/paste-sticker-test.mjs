// Pasting into the chat: a cut-out (a sticker copied from Google Photos) goes as a sticker and lands in My stickers; a photo goes as a photo.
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
// Paste a picture into the message box, the way the keyboard or a long-press Paste does.
const pasteInto = (kind) => p.evaluate(async (kind) => {
  const c = document.createElement("canvas"); c.width = 500; c.height = 400; const g = c.getContext("2d");
  if (kind === "sticker") { g.fillStyle = "#6dbb5a"; g.beginPath(); g.ellipse(250, 200, 140, 170, 0, 0, Math.PI * 2); g.fill(); }
  else { g.fillStyle = "#87a8c9"; g.fillRect(0, 0, 500, 400); g.fillStyle = "#3d6b2f"; g.fillRect(0, 260, 500, 140); }
  const blob = await new Promise((r) => c.toBlob(r, kind === "sticker" ? "image/png" : "image/jpeg", 0.9));
  const dt = new DataTransfer(); dt.items.add(new File([blob], kind === "sticker" ? "sticker.png" : "photo.jpg", { type: blob.type }));
  const box = document.querySelector('textarea[placeholder="Message"]'); box.focus();
  box.dispatchEvent(new ClipboardEvent("paste", { clipboardData: dt, bubbles: true, cancelable: true }));
}, kind);
await pasteInto("sticker"); await p.waitForTimeout(4000);
let rows = (await B.call(M, "listThread", { thread: { kind: "friend", id: aId } })).ok;
let last = rows.at(-1);
check("a pasted cut-out goes as a sticker, not a photo", last?.kind === "sticker" && last.sticker?.id === "custom" && /^data:image\/(webp|png)/.test(last.thumb ?? ""), last && { kind: last.kind, sticker: last.sticker });
let mine = (await A.call("/src/lib/my-stickers.ts", "listMyStickers")).ok;
check("…and it's saved to My stickers", mine?.length === 1, mine);
check("…saying so", /saved to My stickers/.test(await p.locator("body").innerText()));
await p.screenshot({ path: "tests/browser/.run/sc/paste-sticker.png" });
await pasteInto("sticker"); await p.waitForTimeout(4000);
mine = (await A.call("/src/lib/my-stickers.ts", "listMyStickers")).ok;
rows = (await B.call(M, "listThread", { thread: { kind: "friend", id: aId } })).ok;
check("pasting the same one again sends it but doesn't save it twice", mine?.length === 1 && rows.filter((r) => r.kind === "sticker").length === 2, { mine: mine?.length, stickers: rows.filter((r) => r.kind === "sticker").length });
await pasteInto("photo"); await p.waitForTimeout(2500);
rows = (await B.call(M, "listThread", { thread: { kind: "friend", id: aId } })).ok;
check("a pasted photo isn't a sticker: it waits for a caption, like a picked photo", rows.filter((r) => r.kind === "sticker").length === 2 && (await p.getByText(/^Add a caption$/i).count()) >= 1, await p.locator("body").innerText().then((t) => t.slice(-300)));
check("text still pastes as text", await p.evaluate(() => { const box = document.querySelector('textarea[placeholder="Message"]'); const dt = new DataTransfer(); dt.setData("text/plain", "hello"); const ev = new ClipboardEvent("paste", { clipboardData: dt, bubbles: true, cancelable: true }); box.dispatchEvent(ev); return !ev.defaultPrevented; }));
check("no page errors", !A.errs.length && !B.errs.length, [...A.errs, ...B.errs]);
await browser.close();
if (fails) { console.log(`${fails} FAILED`); process.exitCode = 1; } else console.log("ALL PASS");
