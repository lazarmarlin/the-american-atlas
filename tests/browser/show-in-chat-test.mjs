// Shared in this chat: swipe (or tap the arrows) between photos, and Show in chat goes to the message in
// the chat, however far back (loading the history on the way), and lights it up. The chat's own photo
// viewer swipes too.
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
  // One whose whole picture won't draw (a kind the phone can't show): the preview stands in, full size.
  if (i === 445) rows.push({ id, from, name: from === aId ? "Ana" : "Ben", at, kind: "photo", body: "", thumb: thumbs[1], image: "data:image/jpeg;base64," + Buffer.from("not a picture, just bytes ".repeat(40)).toString("base64") });
  else if (i % 40 === 5) rows.push({ id, from, name: from === aId ? "Ana" : "Ben", at, kind: "photo", body: "", thumb: thumbs[(i / 40) % 4 | 0], image: images[(i / 40) % 4 | 0] });
  else rows.push({ id, from, name: from === aId ? "Ana" : "Ben", at, kind: "text", body: i % 50 === 7 ? `look https://example.com/page-${i}` : `old message ${i}` });
}
for (let i = 0; i < rows.length; i += 200) {
  const res = await A.call("/src/lib/chat-import.ts", "importToThread", { thread: { kind: "friend", id: bId }, rows: rows.slice(i, i + 200) });
  if (res.err) console.log("import", res.err);
}
// And 250 new messages since.
for (let i = 0; i < 250; i++) await A.call("/src/lib/messages.ts", "sendToThread", { thread: { kind: "friend", id: bId }, id: `m-${stamp}n${i}`, kind: "text", body: `new ${i}` });

const photoIds = rows.filter((r) => r.kind === "photo").map((r) => r.id);
// The phone keeps the newest 300 here (10,000 for real): the old photos are further back than that.
await B.page.evaluate(() => (window.__atlasThreadMax = 300));
await B.openChat("ana"); await B.page.waitForTimeout(3500);
await B.page.getByRole("button", { name: "More" }).click(); await B.page.waitForTimeout(400);
await B.page.getByRole("button", { name: /Shared in this chat/ }).click(); await B.page.waitForTimeout(2500);
const shared = B.page.getByRole("dialog", { name: "Shared in this chat" });
await shared.getByRole("button", { name: "Photos", exact: true }).click(); await B.page.waitForTimeout(2500);
await shared.getByRole("button", { name: "See the photo" }).first().click(); await B.page.waitForTimeout(1500);
const viewer = B.page.getByRole("dialog", { name: "Photo" }).last();
check("the newest old photo, 1 of 15", /1 of 15/.test(await viewer.innerText()), await viewer.innerText());
await viewer.getByRole("button", { name: "The next photo" }).click(); await B.page.waitForTimeout(800);
check("next: 2 of 15", /2 of 15/.test(await viewer.innerText()));
// A swipe to the left: the one after that.
const box = await viewer.locator("img").boundingBox();
await B.page.evaluate(([x, y]) => {
  const el = document.elementFromPoint(x, y);
  const t = (cx) => new Touch({ identifier: 1, target: el, clientX: cx, clientY: y });
  el.dispatchEvent(new TouchEvent("touchstart", { bubbles: true, touches: [t(x + 100)], changedTouches: [t(x + 100)] }));
  el.dispatchEvent(new TouchEvent("touchend", { bubbles: true, touches: [], changedTouches: [t(x - 100)] }));
}, [box.x + box.width / 2, box.y + box.height / 2]);
await B.page.waitForTimeout(800);
check("a swipe: 3 of 15", /3 of 15/.test(await viewer.innerText()), await viewer.innerText());
const want = photoIds[photoIds.length - 3];
await viewer.getByRole("button", { name: "Show in chat" }).click();
let there = false;
for (let i = 0; i < 40 && !there; i++) {
  await B.page.waitForTimeout(500);
  there = await B.page.evaluate((id) => { const el = document.getElementById(`chat-${id}`); if (!el) return false; const r = el.getBoundingClientRect(); return r.top > 0 && r.bottom < innerHeight; }, want);
}
const where = await B.page.evaluate((id) => { const el = document.getElementById(`chat-${id}`); const r = el?.getBoundingClientRect(); return r && { top: Math.round(r.top), bottom: Math.round(r.bottom), h: innerHeight }; }, want);
check("Show in chat: the chat, at that photo (450 messages back)", there && !(await shared.count()), { there, where, shared: await shared.count() });
check("…lit up for a moment", await B.page.evaluate((id) => document.getElementById(`chat-${id}`)?.className.includes("bg-accent"), want));
await B.page.screenshot({ path: "tests/browser/.run/sc/show-in-chat.png" });
check("further back than the phone keeps: Back to the newest", await B.page.getByRole("button", { name: /Back to the newest/ }).count() === 1);
const shownH = await B.page.evaluate((id) => document.querySelector(`#chat-${id} img`)?.getBoundingClientRect().height ?? 0, want);
check("the photo there drawn full size", shownH > 100, shownH);
// The one that won't draw whole: scroll to it; its preview, not a sliver.
await B.page.locator(`#chat-m-${stamp}i445`).scrollIntoViewIfNeeded().catch(() => {}); await B.page.waitForTimeout(2500);
const badH = await B.page.evaluate((id) => { const img = document.querySelector(`#chat-${id} img`); return img ? { h: Math.round(img.getBoundingClientRect().height), thumb: img.src.length < 20000 } : null; }, `m-${stamp}i445`);
check("a photo whose whole copy won't draw: the preview, full size", badH && badH.h > 100, badH);
const scrollerOf = `(() => { let n = document.getElementById("chat-${want}"); while (n && !(n.scrollHeight > n.clientHeight + 10 && getComputedStyle(n).overflowY !== "visible")) n = n.parentElement; return n; })()`;
for (let i = 0; i < 8 && !(await B.page.locator(`#chat-m-${stamp}i300`).count()); i++) { await B.page.evaluate((js) => { eval(js).scrollTop = 0; }, scrollerOf); await B.page.waitForTimeout(1500); }
check("scrolling up, further back still", await B.page.locator(`#chat-m-${stamp}i300`).count() === 1);
await B.page.getByRole("button", { name: /Back to the newest/ }).click(); await B.page.waitForTimeout(2000);
const atNew = await B.page.evaluate((id) => { const el = document.getElementById(id); if (!el) return false; const r = el.getBoundingClientRect(); return r.top < innerHeight; }, `chat-m-${stamp}n249`);
check("Back to the newest: the newest message, button gone", atNew && !(await B.page.getByRole("button", { name: /Back to the newest/ }).count()));
await B.page.locator(`#chat-m-${stamp}n249`).scrollIntoViewIfNeeded().catch(() => {});
await B.page.evaluate(() => document.querySelector("[role=dialog] .overflow-y-auto")?.scrollBy(0, 1e6));
// Back where it was for the rest.
const wantAgain = await B.page.locator(`#chat-${want}`).count();
if (!wantAgain) {
  await B.page.getByRole("button", { name: "More" }).click(); await B.page.waitForTimeout(400);
  await B.page.getByRole("button", { name: /Shared in this chat/ }).click(); await B.page.waitForTimeout(2500);
  await shared.getByRole("button", { name: "Photos", exact: true }).click(); await B.page.waitForTimeout(2500);
  await shared.getByRole("button", { name: "See the photo" }).nth(2).click(); await B.page.waitForTimeout(1500);
  await B.page.getByRole("dialog", { name: "Photo" }).last().getByRole("button", { name: "Show in chat" }).click(); await B.page.waitForTimeout(4000);
}

// The chat's own viewer: arrows through the chat's photos.
await B.page.locator(`#chat-${want}`).getByRole("button", { name: "See the photo" }).click(); await B.page.waitForTimeout(1000);
const v2 = B.page.getByRole("dialog", { name: "Photo" }).last();
const n0 = (await v2.innerText()).match(/(\d+) of (\d+)/);
await v2.getByRole("button", { name: "The next photo" }).click(); await B.page.waitForTimeout(800);
const n1 = (await v2.innerText()).match(/(\d+) of (\d+)/);
check("in the chat's viewer too: the next photo", n0 && n1 && Number(n1[1]) === Number(n0[1]) + 1, [n0?.[0], n1?.[0]]);
await B.page.keyboard.press("Escape").catch(() => {});

// Links: Show in chat from the list.
await B.page.evaluate(async () => (await import("/src/lib/sheet-back.ts")).hideCoveringSheet()); await B.page.waitForTimeout(500);
await B.page.getByRole("button", { name: "More" }).click(); await B.page.waitForTimeout(400);
await B.page.getByRole("button", { name: /Shared in this chat/ }).click(); await B.page.waitForTimeout(2500);
await shared.getByRole("button", { name: "Links", exact: true }).click(); await B.page.waitForTimeout(2500);
await shared.getByRole("button", { name: "Show in chat" }).nth(3).click();
const linkId = rows.filter((r) => r.body?.includes("https://")).at(-4).id;
let linkThere = false;
for (let i = 0; i < 40 && !linkThere; i++) {
  await B.page.waitForTimeout(500);
  linkThere = await B.page.evaluate((id) => { const el = document.getElementById(`chat-${id}`); if (!el) return false; const r = el.getBoundingClientRect(); return r.top > 0 && r.bottom < innerHeight; }, linkId);
}
check("a link's In chat: there too", linkThere, await B.page.evaluate((id) => ({ el: !!document.getElementById(`chat-${id}`), back: [...document.querySelectorAll("button")].some((b) => /Back to the newest/.test(b.textContent)), shared: !!document.querySelector('[role=dialog][aria-label="Shared in this chat"]'), ids: [...document.querySelectorAll("[id^=chat-m-]")].slice(0, 2).map((e) => e.id) }), linkId));
check("no page errors", !A.errs.length && !B.errs.length, [...A.errs, ...B.errs]);
await browser.close();
console.log(fails ? `${fails} FAILED` : "ALL PASS");
process.exit(fails ? 1 : 0);
