// Photos and links from long ago (imported from Signal, hundreds of messages back) show up: in the
// chat when you scroll up to them, staying put when you scroll back down, and in Shared in this chat
// (Photos, Links), where a photo opens when tapped.
import { chromium } from "playwright";
const BASE = "http://127.0.0.1:8080";
let fails = 0; const check = (l, c, x) => { if (!c) fails++; console.log((c ? "PASS " : "FAIL ") + l, c ? "" : JSON.stringify(x ?? "").slice(0, 400)); };
const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH || undefined });
const stamp = Date.now().toString(36);
async function person(tag) {
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 } });
  await ctx.route(/openfreemap/, (r) => r.fulfill({ contentType: "application/json", body: JSON.stringify({ version: 8, sources: {}, layers: [] }) }));
  const page = await ctx.newPage(); const errs = []; page.on("pageerror", (e) => errs.push(e.message));
  await page.goto(BASE + "/"); await page.waitForTimeout(3000);
  const email = `${tag}-${stamp}@test.dev`;
  await page.evaluate(async (email) => fetch("/api/auth/sign-up/email", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ email, password: "correct-horse-9", name: email.split("-")[0] }) }), email);
  await page.goto(BASE + "/"); await page.waitForTimeout(3500);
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

// A year of Signal: 600 messages, a photo every 40th (in four colours, so they can be told apart), a link every 50th.
const [thumbs, images] = await A.page.evaluate(() => {
  const make = (w, h, c, q) => { const k = document.createElement("canvas"); k.width = w; k.height = h; const g = k.getContext("2d"); g.fillStyle = c; g.fillRect(0, 0, w, h); g.fillStyle = "#fff"; g.fillRect(w / 4, h / 4, w / 2, h / 2); return k.toDataURL("image/jpeg", q); };
  const colours = ["#c63", "#36c", "#3a6", "#a3c"];
  return [colours.map((c) => make(160, 120, c, 0.7)), colours.map((c) => make(800, 600, c, 0.8))];
});
const start = Date.now() - 365 * 86_400_000;
const rows = [];
for (let i = 0; i < 600; i++) {
  const from = i % 3 ? aId : bId;
  const at = start + i * 3600_000;
  const id = `m-${stamp}i${i}`;
  if (i % 40 === 5) rows.push({ id, from, name: from === aId ? "Ana" : "Ben", at, kind: "photo", body: "", thumb: thumbs[(i / 40) % 4 | 0], image: images[(i / 40) % 4 | 0] });
  else rows.push({ id, from, name: from === aId ? "Ana" : "Ben", at, kind: "text", body: i % 50 === 7 ? `look https://example.com/page-${i}` : `old message ${i}` });
}
for (let i = 0; i < rows.length; i += 200) {
  const res = await A.call("/src/lib/chat-import.ts", "importToThread", { thread: { kind: "friend", id: bId }, rows: rows.slice(i, i + 200) });
  if (res.err) console.log("import", res.err);
}
// And 250 new messages since.
for (let i = 0; i < 250; i++) await A.call("/src/lib/messages.ts", "sendToThread", { thread: { kind: "friend", id: bId }, id: `m-${stamp}n${i}`, kind: "text", body: `new ${i}` });

// Full-size photos come slowly, as on a phone: the preview shows first, then the picture swaps in.
await B.page.route("**/_serverFn/**", async (route) => {
  if ((route.request().postData() ?? "").includes('"link"')) await new Promise((r) => setTimeout(r, 2500));
  await route.continue().catch(() => {});
});
await B.openChat("ana"); await B.page.waitForTimeout(4000);
const scroller = B.page.locator(".chat-messages");
// Scroll all the way up, a screen at a time, as a thumb would.
for (let i = 0; i < 400; i++) {
  const top = await scroller.evaluate((el) => { el.scrollTop = Math.max(0, el.scrollTop - 700); return el.scrollTop; });
  await B.page.waitForTimeout(120);
  if (top === 0 && i % 10 === 9) {
    const first = await B.page.locator("[id^=chat-m-]").first().getAttribute("id");
    if (first === `chat-m-${stamp}i0`) break;
  }
}
await B.page.waitForTimeout(2500);
const photoRows = rows.filter((r) => r.kind === "photo").map((r) => r.id);
const seen = await B.page.evaluate((ids) => ids.map((id) => { const el = document.getElementById(`chat-${id}`); const img = el?.querySelector("img"); return { id, drawn: Boolean(el), pic: Boolean(img?.getAttribute("src")) }; }), photoRows);
check("scrolled up to the start: every old photo's there with its picture", seen.every((s) => s.drawn && s.pic), seen.filter((s) => !s.drawn || !s.pic));

// Back again later, with no full-size photos on the phone yet: the preview shows first, then the whole
// picture swaps in, at the same size, so the photo you're looking at stays where it is.
await B.page.evaluate(() => new Promise((resolve) => {
  const req = indexedDB.open("atlas-chat-cache", 1);
  req.onsuccess = () => {
    const db = req.result; const tx = db.transaction("kv", "readwrite"); const kv = tx.objectStore("kv");
    const keys = kv.getAllKeys();
    keys.onsuccess = () => { for (const k of keys.result) if (String(k).includes(":photo:")) kv.delete(k); };
    tx.oncomplete = () => { db.close(); resolve(); };
  };
}));
await B.page.reload(); await B.page.waitForTimeout(3500); await B.page.getByRole("button", { name: "Skip" }).click().catch(() => {});
await B.openChat("ana"); await B.page.waitForTimeout(3000);
const target = photoRows[photoRows.length - 3];
for (let i = 0; i < 200 && !(await B.page.locator(`#chat-${target}`).count()); i++) {
  await B.page.locator(".chat-messages").evaluate((el) => (el.scrollTop = Math.max(0, el.scrollTop - 700)));
  await B.page.waitForTimeout(150);
}
await B.page.evaluate((id) => document.getElementById(`chat-${id}`)?.scrollIntoView({ block: "center" }), target);
await B.page.waitForTimeout(300);
const look = () => B.page.evaluate((id) => { const el = document.getElementById(`chat-${id}`); const img = el?.querySelector("img"); return { top: Math.round(el?.getBoundingClientRect().top ?? 0), h: Math.round(img?.getBoundingClientRect().height ?? 0), sharp: !(img?.getAttribute("src") ?? "").startsWith("data:image/jpeg;base64,/9j/4AAQ") || (img?.naturalWidth ?? 0) > 300 }; }, target);
const before = await look();
await B.page.waitForTimeout(5000);
const after = await look();
check("the full picture came in", after.sharp && !before.sharp, { before, after });
check("…at the same size as the preview", Math.abs(after.h - before.h) < 3 && after.h > 120, { before, after });
check("…and the photo didn't move", Math.abs(after.top - before.top) < 6, { before, after });
const scroller2 = B.page.locator(".chat-messages");
await scroller2.evaluate((el) => (el.scrollTop += 300)); await B.page.waitForTimeout(1500);
const later = await look();
check("scrolling down 300 px moves it up 300 px, no jumps", Math.abs(after.top - 300 - later.top) < 6, { after, later });

// Shared in this chat: every photo and link, however far back; a photo opens when tapped.
await B.page.getByRole("button", { name: "More" }).click(); await B.page.waitForTimeout(400);
await B.page.getByRole("button", { name: /Shared in this chat/ }).click(); await B.page.waitForTimeout(3000);
const shared = B.page.getByRole("dialog", { name: "Shared in this chat" });
await shared.getByRole("button", { name: "Photos", exact: true }).click(); await B.page.waitForTimeout(2500);
for (let i = 0; i < 6; i++) { await shared.locator(".overflow-y-auto").last().evaluate((el) => (el.scrollTop = el.scrollHeight)); await B.page.waitForTimeout(800); }
const photoTiles = await shared.locator("img").count();
check(`Photos: all ${photoRows.length} old photos`, photoTiles >= photoRows.length, photoTiles);
await shared.locator("img").first().click(); await B.page.waitForTimeout(2500);
const viewer = await B.page.evaluate(() => [...document.querySelectorAll("[role=dialog]")].map((d) => d.getAttribute("aria-label")));
check("tapping a photo opens it", viewer.some((l) => /photo/i.test(l ?? "")), viewer);
await B.page.keyboard.press("Escape").catch(() => {});
await B.page.evaluate(async () => (await import("/src/lib/sheet-back.ts")).hideCoveringSheet()); await B.page.waitForTimeout(600);
await shared.getByRole("button", { name: "Links", exact: true }).click(); await B.page.waitForTimeout(2500);
const linkCount = await shared.getByText(/example\.com\/page-/).count();
const wantLinks = rows.filter((r) => r.body?.includes("https://")).length;
check(`Links: all ${wantLinks} old links`, linkCount >= wantLinks, linkCount);

check("no page errors", !A.errs.length && !B.errs.length, [...A.errs, ...B.errs]);
await browser.close();
console.log(fails ? `${fails} FAILED` : "ALL PASS");
process.exit(fails ? 1 : 0);
