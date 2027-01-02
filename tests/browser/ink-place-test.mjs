// Drawings stay on their message: when older messages appear above (scrolling up), and on a wider screen where the message sits on the other side.
import { chromium } from "playwright";
const BASE = "http://127.0.0.1:8080";
let fails = 0; const check = (l, c, x) => { if (!c) fails++; console.log((c ? "PASS " : "FAIL ") + l, c ? "" : JSON.stringify(x ?? "")); };
const browser = await chromium.launch({ executablePath: "/usr/bin/google-chrome" });
const stamp = Date.now().toString(36);
async function person(tag, width = 390, height = 844) {
  const ctx = await browser.newContext({ viewport: { width, height }, permissions: ["geolocation"], geolocation: { latitude: 40.0, longitude: -105.0 } });
  await ctx.route(/openfreemap/, (r) => r.fulfill({ contentType: "application/json", body: JSON.stringify({ version: 8, sources: {}, layers: [] }) }));
  const page = await ctx.newPage(); const errs = []; page.on("pageerror", (e) => errs.push(e.message));
  await page.goto(BASE + "/"); await page.waitForTimeout(2500);
  await page.evaluate(async (email) => fetch("/api/auth/sign-up/email", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ email, password: "correct-horse-9", name: email.split("-")[0] }) }), `${tag}-${stamp}@test.dev`);
  await page.goto(BASE + "/"); await page.waitForTimeout(3000);
  await page.getByRole("button", { name: "Skip" }).click().catch(() => {});
  const call = (mod, fn, data) => page.evaluate(async ([mod, fn, data]) => { try { const m = await import(mod); return { ok: await m[fn](data === undefined ? undefined : { data }) }; } catch (e) { return { err: String(e?.message ?? e) }; } }, [mod, fn, data]);
  return { page, call, errs, ctx };
}
const A = await person("ana"), B = await person("ben", 1100, 800);
const code = (await A.call("/src/lib/friend-requests.ts", "newFriendInvite")).ok.code; await B.call("/src/lib/friends.ts", "acceptFriend", { code });
const p = A.page, q = B.page;
const aId = (await B.call("/src/lib/friends.ts", "listFriends")).ok[0].id;
// A long chat: more than the 120 messages shown at first.
await q.evaluate(async ([aId, stamp]) => {
  const m = await import("/src/lib/messages.ts");
  for (let i = 1; i <= 140; i++) await m.sendToThread({ data: { thread: { kind: "friend", id: aId }, id: `m-l${stamp}${String(i).padStart(3, "0")}`, kind: "text", body: `Line ${i}` } });
}, [aId, stamp]);
const openChat = async (page, name) => { await page.getByRole("navigation", { name: "Main" }).getByRole("button", { name: /^Chats/ }).click(); await page.waitForTimeout(1500); await page.getByText(name, { exact: true }).first().click(); await page.waitForTimeout(4500); };
await openChat(p, "ben");
const target = p.getByText("Line 137", { exact: true });
await target.scrollIntoViewIfNeeded(); await p.waitForTimeout(500);
// Ana circles "Line 137".
await p.getByTestId("ink-pen").click(); await p.waitForTimeout(300);
const t = await target.boundingBox();
const cx = t.x + t.width / 2, cy = t.y + t.height / 2, rx = t.width / 2 + 16, ry = t.height / 2 + 10;
await p.mouse.move(cx - rx, cy); await p.mouse.down();
for (let i = 1; i <= 24; i++) { const a = (i / 24) * Math.PI * 2; await p.mouse.move(cx - Math.cos(a) * rx, cy - Math.sin(a) * ry); }
await p.mouse.up(); await p.waitForTimeout(3200);
await p.getByRole("button", { name: "Done drawing" }).click(); await p.waitForTimeout(400);
const off = async (page, text) => {
  const ink = await page.getByTestId("ink").first().boundingBox();
  const msg = await page.getByText(text, { exact: true }).boundingBox();
  return ink && msg ? { dx: Math.round(ink.x + ink.width / 2 - (msg.x + msg.width / 2)), dy: Math.round(ink.y + ink.height / 2 - (msg.y + msg.height / 2)) } : null;
};
const before = await off(p, "Line 137");
check("the circle is around the message", before && Math.abs(before.dx) < 12 && Math.abs(before.dy) < 12, before);
// Scroll to the top: older messages appear above and push everything down.
const hasOld = async () => (await p.getByText("Line 5", { exact: true }).count()) > 0;
check("at first, the oldest aren't shown", !(await hasOld()));
for (let i = 0; i < 6 && !(await hasOld()); i++) { await p.locator(".chat-messages").evaluate((el) => { el.scrollTop = 0; el.dispatchEvent(new Event("scroll")); }); await p.waitForTimeout(900); }
check("scrolling up shows older messages", await hasOld());
await target.scrollIntoViewIfNeeded(); await p.waitForTimeout(600);
const after = await off(p, "Line 137");
check("…and the circle stays on its message", after && Math.abs(after.dx) < 12 && Math.abs(after.dy) < 12, after);
// Anything appearing above (a "loading older" row, a date line): the circle moves with its message.
await p.locator(".chat-messages").evaluate((el) => { const d = document.createElement("div"); d.style.height = "90px"; d.dataset.testSpacer = ""; el.prepend(d); });
await p.waitForTimeout(400);
const pushed = await off(p, "Line 137");
check("something added above: the circle moves with its message", pushed && Math.abs(pushed.dx) < 12 && Math.abs(pushed.dy) < 12, pushed);
await p.locator(".chat-messages [data-test-spacer]").evaluate((el) => el.remove()); await p.waitForTimeout(300);
// Ben, on a wide screen, where the message is his own (on the right).
await openChat(q, "ana");
await q.getByTestId("ink").first().waitFor({ timeout: 20000 }).catch(() => {});
await q.getByText("Line 137", { exact: true }).scrollIntoViewIfNeeded(); await q.waitForTimeout(600);
const wide = await off(q, "Line 137");
check("on a wide screen, other side: still around the same message", wide && Math.abs(wide.dx) < 14 && Math.abs(wide.dy) < 14, wide);
// A drawing in the open (a smile to the right of Ben's messages): same shape and size on a wide screen.
await p.getByText("Line 139", { exact: true }).scrollIntoViewIfNeeded(); await p.waitForTimeout(400);
const row = await p.getByText("Line 139", { exact: true }).boundingBox();
await p.getByTestId("ink-pen").click(); await p.waitForTimeout(300);
const sx = 250, sy = row.y + 10;
await p.mouse.move(sx, sy); await p.mouse.down();
for (let i = 1; i <= 16; i++) await p.mouse.move(sx + i * 6, sy + Math.sin((i / 16) * Math.PI) * 22);
await p.mouse.up(); await p.waitForTimeout(3200);
await p.getByRole("button", { name: "Done drawing" }).click(); await p.waitForTimeout(1500);
const lastInk = async (page) => { const all = page.getByTestId("ink"); return all.nth((await all.count()) - 1).boundingBox(); };
const narrow = await lastInk(p);
await q.waitForTimeout(4000);
await q.getByText("Line 139", { exact: true }).scrollIntoViewIfNeeded(); await q.waitForTimeout(800);
const broad = await lastInk(q);
check("an open drawing keeps its size on a wide screen (no stretching)", narrow && broad && Math.abs(narrow.width - broad.width) < 4 && Math.abs(narrow.height - broad.height) < 4, { narrow, broad });
const dotOff = async (page) => {
  const ink = await lastInk(page);
  const badges = page.getByTestId("ink-badge");
  const dot = await badges.nth((await badges.count()) - 1).boundingBox();
  const c = { x: dot.x + dot.width / 2, y: dot.y + dot.height / 2 };
  return { outside: c.x < ink.x - 3 || c.x > ink.x + ink.width + 3 || c.y < ink.y - 3 || c.y > ink.y + ink.height + 3, c, ink };
};
const d1 = await dotOff(p), d2 = await dotOff(q);
check("the artist's dot sits off the drawing, not on it", d1.outside && d2.outside, { d1, d2 });
// Ana circles her OWN message (on the right), and the screen narrows so the bubble wraps to a new width
// (another phone, a bigger font): the circle stays around it, and on screen.
await p.evaluate(async ([bId, stamp]) => {
  const m = await import("/src/lib/messages.ts");
  await m.sendToThread({ data: { thread: { kind: "friend", id: bId }, id: `m-own${stamp}`, kind: "text", body: "This one is mine and long enough to wrap onto more than one line on a phone" } });
}, [(await A.call("/src/lib/friends.ts", "listFriends")).ok[0].id, stamp]);
await p.waitForTimeout(3500);
const mine = p.getByText("This one is mine and long enough", { exact: false });
await mine.scrollIntoViewIfNeeded(); await p.waitForTimeout(500);
await p.getByTestId("ink-pen").click(); await p.waitForTimeout(300);
const mb = await mine.boundingBox();
const mx = mb.x + mb.width / 2, my = mb.y + mb.height / 2, mrx = mb.width / 2 + 14, mry = mb.height / 2 + 10;
await p.mouse.move(mx - mrx, my); await p.mouse.down();
for (let i = 1; i <= 24; i++) { const a = (i / 24) * Math.PI * 2; await p.mouse.move(mx - Math.cos(a) * mrx, my - Math.sin(a) * mry); }
await p.mouse.up(); await p.waitForTimeout(3200);
await p.getByRole("button", { name: "Done drawing" }).click(); await p.waitForTimeout(800);
const ownOff = async () => {
  const ink = await lastInk(p);
  const msg = await mine.boundingBox();
  const vw = p.viewportSize().width;
  return { dx: Math.round(ink.x + ink.width / 2 - (msg.x + msg.width / 2)), right: Math.round(ink.x + ink.width), vw };
};
const own1 = await ownOff();
check("a circle around your own message is around it", Math.abs(own1.dx) < 14, own1);
await p.setViewportSize({ width: 330, height: 844 }); await p.waitForTimeout(1200);
await mine.scrollIntoViewIfNeeded(); await p.waitForTimeout(600);
const own2 = await ownOff();
check("narrower screen, the bubble re-wraps: the circle stays with your message", Math.abs(own2.dx) < 24, own2);
check("…and isn't cut off at the edge", own2.right <= own2.vw, own2);
check("no page errors", !A.errs.length && !B.errs.length, [...A.errs, ...B.errs]);
await browser.close();
process.exit(fails ? 1 : 0);
