import { chromium } from "playwright";
const BASE = "http://127.0.0.1:8080";
const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH || undefined, args: ["--use-gl=swiftshader","--enable-webgl","--ignore-gpu-blocklist"] });
const stamp = Date.now().toString(36);
const check = (l, c, x) => console.log((c ? "PASS " : "FAIL ") + l, c ? "" : JSON.stringify(x ?? "").slice(0, 400));
async function person(tag) {
  const ctx = await browser.newContext({ viewport: { width: 360, height: 780 }, hasTouch: true, isMobile: true });
  await ctx.route(/openfreemap/, (r) => r.fulfill({ contentType: "application/json", body: JSON.stringify({ version: 8, sources: {}, layers: [] }) }));
  const page = await ctx.newPage(); const errs = []; page.on("pageerror", (e) => errs.push(e.message));
  await page.goto(BASE + "/"); await page.waitForTimeout(4500);
  await page.evaluate(async (email) => fetch("/api/auth/sign-up/email", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ email, password: "correct-horse-9", name: email.split("-")[0] }) }), `${tag}-${stamp}@test.dev`);
  await page.goto(BASE + "/"); await page.waitForTimeout(3500);
  await page.getByRole("button", { name: "Skip" }).click().catch(() => {});
  const call = (mod, fn, data) => page.evaluate(async ([mod, fn, data]) => { try { const m = await import(mod); return { ok: await m[fn](data === undefined ? undefined : { data }) }; } catch (e) { return { err: String(e?.message ?? e) }; } }, [mod, fn, data]);
  return { page, call, errs, ctx };
}
const A = await person("lazar"), B = await person("taylor");
const code = (await A.call("/src/lib/friends.ts", "myFriendCode")).ok.code; await B.call("/src/lib/friends.ts", "acceptFriend", { code });
const tId = (await A.call("/src/lib/friends.ts", "listFriends")).ok[0].id;
for (let i = 0; i < 14; i++) await A.call("/src/lib/messages.ts", "sendToThread", { thread: { kind: "friend", id: tId }, id: `m-${stamp}${i}x`, kind: "text", body: `Message number ${i}` });
const p = A.page;
await p.evaluate(() => [...document.querySelectorAll("button")].find((b) => b.textContent?.trim().startsWith("Friends") && b.getAttribute("aria-pressed") !== null)?.click()); await p.waitForTimeout(900);
await p.getByRole("button", { name: "Move the menu up" }).click().catch(() => {}); await p.waitForTimeout(500);
await p.getByText("taylor", { exact: true }).first().click(); await p.waitForTimeout(1500);
await p.getByRole("button", { name: /^Message taylor/ }).click(); await p.waitForTimeout(2000);
// First learn where the menu's buttons appear, then hold a message sitting right where one of them will be.
const cdp = await A.ctx.newCDPSession(p);
const hold = async (x, y, ms) => { await cdp.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [{ x, y }] }); await p.waitForTimeout(ms); };
const lift = async () => { await cdp.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] }); await p.waitForTimeout(800); };
const b13 = await p.getByText("Message number 13").boundingBox();
await hold(b13.x + b13.width / 2, b13.y + b13.height / 2, 800); 
const buttons = await p.evaluate(() => [...document.querySelectorAll('[role=dialog][aria-label="Message"] button')].map((b) => { const r = b.getBoundingClientRect(); return { t: b.textContent.trim(), top: r.top, bottom: r.bottom, left: r.left, right: r.right }; }));
await lift(); await p.getByRole("dialog", { name: "Message" }).getByRole("button", { name: "Close" }).tap(); await p.waitForTimeout(600);
console.log("menu buttons", JSON.stringify(buttons.map((b) => [b.t, Math.round(b.top), Math.round(b.bottom)])));
const target = buttons.find((b) => /Delete|Unsend|Hide|Copy/.test(b.t)) ?? buttons[0];
const bubbles = await p.evaluate(() => [...document.querySelectorAll("p.break-words")].map((n) => { const r = n.parentElement.getBoundingClientRect(); return { t: n.textContent, cx: r.left + r.width / 2, cy: r.top + r.height / 2 }; }));
const pick = bubbles.find((b) => b.cy > target.top + 4 && b.cy < target.bottom - 4 && b.cx > target.left && b.cx < target.right);
console.log("target", target.t, "message under it", pick?.t);
const x = pick.cx, y = pick.cy;
await hold(x, y, 800);
const menu = p.getByRole("dialog", { name: "Message" });
check("holding opens the menu", await menu.count() === 1);
// Find whatever button now sits under the finger
const under = await p.evaluate(([x, y]) => document.elementFromPoint(x, y)?.closest("button")?.textContent?.trim() ?? null, [x, y]);
console.log("button under the finger:", under);
await lift();
const still = await p.getByText(pick.t, { exact: true }).count();
check("lifting the finger over a menu button doesn't press it", await menu.count() === 1 && still === 1, { under, menuOpen: await menu.count(), still });
// A real tap afterwards works
await menu.getByRole("button", { name: "Close" }).tap(); await p.waitForTimeout(600);
check("a tap after lifting works normally", await menu.count() === 0);
check("no page errors", !A.errs.length, A.errs);
await browser.close();
