import { chromium } from "playwright";
const BASE = "http://127.0.0.1:8080";
const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH || undefined });
const stamp = Date.now().toString(36);
const check = (l, c, x) => console.log((c ? "PASS " : "FAIL ") + l, c ? "" : JSON.stringify(x ?? "").slice(0, 300));
async function person(tag) {
  const ctx = await browser.newContext({ viewport: { width: 360, height: 780 } });
  await ctx.route(/openfreemap/, (r) => r.fulfill({ contentType: "application/json", body: JSON.stringify({ version: 8, sources: {}, layers: [] }) }));
  const page = await ctx.newPage(); const errs = []; page.on("pageerror", (e) => errs.push(e.message));
  await page.goto(BASE + "/"); await page.waitForTimeout(4500);
  await page.evaluate(async (email) => fetch("/api/auth/sign-up/email", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ email, password: "correct-horse-9", name: email.split("-")[0] }) }), `${tag}-${stamp}@test.dev`);
  await page.goto(BASE + "/"); await page.waitForTimeout(3500);
  await page.getByRole("button", { name: "Skip" }).click().catch(() => {});
  const call = (mod, fn, data) => page.evaluate(async ([mod, fn, data]) => { try { const m = await import(mod); return { ok: await m[fn](data === undefined ? undefined : { data }) }; } catch (e) { return { err: String(e?.message ?? e) }; } }, [mod, fn, data]);
  return { ctx, page, call, errs };
}
const A = await person("lazar"), B = await person("taylor");
const code = (await A.call("/src/lib/friend-requests.ts", "newFriendInvite")).ok.code; await B.call("/src/lib/friends.ts", "acceptFriend", { code });
const aId = (await B.call("/src/lib/friends.ts", "listFriends")).ok[0].id;
// a photo, so we can see the preview isn't re-sent every check
const thumb = await B.page.evaluate(() => { const c = document.createElement("canvas"); c.width = 540; c.height = 400; const g = c.getContext("2d"); for (let i = 0; i < 300; i++) { g.fillStyle = `hsl(${i * 7} 70% 50%)`; g.fillRect((i * 37) % 540, (i * 53) % 400, 20, 20); } return c.toDataURL("image/jpeg", 0.75); });
await B.call("/src/lib/messages.ts", "sendToThread", { thread: { kind: "friend", id: aId }, id: `m-${stamp}p0`, kind: "photo", thumb, image: thumb });
const p = A.page;
await p.getByRole("button", { name: /^Chats/ }).first().click(); await p.waitForTimeout(1500);
await p.getByRole("dialog", { name: "Messages" }).getByText("taylor", { exact: true }).click(); await p.waitForTimeout(3000);
// watch the sizes of the checks
const sizes = [];
p.on("response", async (r) => { if (r.url().includes("_serverFn") && r.request().postData()?.includes('"have"')) { try { sizes.push((await r.body()).length); } catch {} } });
await p.waitForTimeout(9000);
check("checks run every few seconds", sizes.length >= 2, sizes);
check("checks don't re-download the photo preview", sizes.length && Math.max(...sizes.slice(1)) < 20000, sizes);
check("photo still shows its preview", await p.locator('[role=dialog] img').count() >= 1);
// slow connection: a check's answer comes back 3 s late, and we send while it's on its way
const isList = (req) => { const d = req.postData() ?? ""; return req.url().includes("_serverFn") && d.includes('"thread"') && !d.includes('"kind":"text"') && !d.includes("Message"); };
await A.ctx.route(/_serverFn/, async (r) => { if (!isList(r.request())) return r.continue(); const res = await r.fetch(); await new Promise((ok) => setTimeout(ok, 3000)); await r.fulfill({ response: res }); });
await p.getByPlaceholder("Message").fill("On my way");
await p.waitForRequest((req) => isList(req), { timeout: 15000 });
await p.getByRole("button", { name: "Send", exact: true }).click();
let gone = 0; const t0 = Date.now();
while (Date.now() - t0 < 10000) { if (!(await p.getByText("On my way").count())) gone++; await p.waitForTimeout(150); }
check("sent message never disappears on a slow connection", gone === 0, { gone });
await A.ctx.unroute(/_serverFn/);
// a friend's reply: how long until it's on screen
await p.waitForTimeout(1000);
const sentAt = Date.now();
await B.call("/src/lib/messages.ts", "sendToThread", { thread: { kind: "friend", id: aId }, id: `m-${stamp}r1`, kind: "text", body: "See you soon" });
await p.getByText("See you soon").waitFor({ timeout: 15000 }).catch(() => {});
const took = Date.now() - sentAt;
check("friend's reply shows within ~5 s", took < 6000, took);
// back to the app after being away: checks straight away
await p.evaluate(() => { Object.defineProperty(document, "visibilityState", { configurable: true, get: () => "hidden" }); document.dispatchEvent(new Event("visibilitychange")); });
await B.call("/src/lib/messages.ts", "sendToThread", { thread: { kind: "friend", id: aId }, id: `m-${stamp}r2`, kind: "text", body: "Hello again" });
await p.waitForTimeout(5000);
const backAt = Date.now();
await p.evaluate(() => { Object.defineProperty(document, "visibilityState", { configurable: true, get: () => "visible" }); document.dispatchEvent(new Event("visibilitychange")); });
await p.getByText("Hello again").waitFor({ timeout: 10000 }).catch(() => {});
check("on coming back it shows right away", Date.now() - backAt < 2500, Date.now() - backAt);
check("no page errors", !A.errs.length && !B.errs.length, [...A.errs, ...B.errs]);
await browser.close();
