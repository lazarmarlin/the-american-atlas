// Several photos in one message: picked together, sent as an album, shown as one bubble on both phones.
import { chromium } from "playwright";
const BASE = "http://127.0.0.1:8080";
const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH || undefined, args: ["--use-gl=swiftshader","--enable-webgl","--ignore-gpu-blocklist"] });
const stamp = Date.now().toString(36);
let fails = 0; const check = (l, c, x) => { if (!c) fails++; console.log((c ? "PASS " : "FAIL ") + l, c ? "" : JSON.stringify(x ?? "").slice(0, 300)); };
async function person(tag) {
  const ctx = await browser.newContext({ viewport: { width: 360, height: 780 } });
  await ctx.route(/openfreemap/, (r) => r.fulfill({ contentType: "application/json", body: JSON.stringify({ version: 8, sources: {}, layers: [] }) }));
  const page = await ctx.newPage(); const errs = []; page.on("pageerror", (e) => errs.push(e.message));
  await page.goto(BASE + "/"); await page.waitForTimeout(4500);
  await page.evaluate(async (email) => fetch("/api/auth/sign-up/email", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ email, password: "correct-horse-9", name: email.split("-")[0] }) }), `${tag}-${stamp}@test.dev`);
  await page.goto(BASE + "/"); await page.waitForTimeout(3500);
  await page.getByRole("button", { name: "Skip" }).click().catch(() => {});
  const call = (mod, fn, data) => page.evaluate(async ([mod, fn, data]) => { try { const m = await import(mod); return { ok: await m[fn](data === undefined ? undefined : { data }) }; } catch (e) { return { err: String(e?.message ?? e) }; } }, [mod, fn, data]);
  const back = () => page.evaluate(async () => { const { hideCoveringSheet } = await import("/src/lib/sheet-back.ts"); return hideCoveringSheet() ? "closed" : "EXIT"; }).then(async (r) => { await page.waitForTimeout(600); return r; });
  const tab = async (label) => { await page.evaluate((label) => [...document.querySelectorAll("button")].find((b) => b.textContent?.trim().startsWith(label) && b.getAttribute("aria-pressed") !== null)?.click(), label); await page.waitForTimeout(900); };
  return { page, call, back, tab, errs };
}
const A = await person("ana"), B = await person("ben");
const code = (await A.call("/src/lib/friend-requests.ts", "newFriendInvite")).ok.code; await B.call("/src/lib/friends.ts", "acceptFriend", { code });
const bId = (await A.call("/src/lib/friends.ts", "listFriends")).ok[0].id;
const aId = (await B.call("/src/lib/friends.ts", "listFriends")).ok[0].id;
const p = A.page;
await A.tab("Friends"); await p.getByRole("button", { name: "Move the menu up" }).click().catch(() => {}); await p.waitForTimeout(500);
await p.locator(".app-sheet").getByText("ben", { exact: true }).first().click(); await p.waitForTimeout(1800);
await p.getByRole("button", { name: /^Message ben/ }).click(); await p.waitForTimeout(1500);
// Three pictures at once.
const pics = await p.evaluate(() => ["#c33", "#3a3", "#36c"].map((c) => { const k = document.createElement("canvas"); k.width = 400; k.height = 300; const g = k.getContext("2d"); g.fillStyle = c; g.fillRect(0, 0, 400, 300); return k.toDataURL("image/jpeg").split(",")[1]; }));
await p.locator('input[type="file"][accept="image/*"][multiple]').setInputFiles(pics.map((b, i) => ({ name: `p${i}.jpg`, mimeType: "image/jpeg", buffer: Buffer.from(b, "base64") })));
await p.waitForTimeout(800);
check("the caption sheet shows the three to send", (await p.getByLabel("Photos to send").locator("img").count()) === 3 && (await p.getByRole("button", { name: "Send 3 photos" }).count()) === 1);
await p.getByLabel("Photos to send").getByRole("button", { name: "Take this one out" }).last().click(); await p.waitForTimeout(300);
check("one can be taken out", (await p.getByRole("button", { name: "Send 2 photos" }).count()) === 1);
await p.locator('input[type="file"][accept="image/*"][multiple]').setInputFiles(pics.map((b, i) => ({ name: `p${i}.jpg`, mimeType: "image/jpeg", buffer: Buffer.from(b, "base64") })));
await p.waitForTimeout(600);
await p.getByPlaceholder("A line about these photos").fill("Road trip, day one");
await p.getByRole("button", { name: "Send 3 photos" }).click(); await p.waitForTimeout(5000);
await p.screenshot({ path: "tests/browser/.run/sc/album-sent.png" });
check("one bubble with three photos (sender)", (await p.getByLabel("3 photos").count()) === 1 && (await p.getByLabel("3 photos").getByRole("button", { name: "See the photo" }).count()) === 3);
check("one caption under it", (await p.getByText("Road trip, day one").count()) === 1);
const got = (await B.call("/src/lib/messages.ts", "listThread", { thread: { kind: "friend", id: aId } })).ok.filter((m) => m.kind === "photo");
check("the friend gets three photos in one album", got.length === 3 && new Set(got.map((m) => m.album)).size === 1 && got[0].album, got.map((m) => ({ album: m.album, body: m.body })));
// The friend's screen.
const q = B.page;
await B.tab("Friends"); await q.getByRole("button", { name: "Move the menu up" }).click().catch(() => {}); await q.waitForTimeout(500);
await q.locator(".app-sheet").getByText("ana", { exact: true }).first().click(); await q.waitForTimeout(1800);
await q.getByRole("button", { name: /^Message ana/ }).click(); await q.waitForTimeout(3000);
await q.screenshot({ path: "tests/browser/.run/sc/album-got.png" });
check("one bubble on the friend's phone too", (await q.getByLabel("3 photos").count()) === 1);
await q.getByLabel("3 photos").getByRole("button", { name: "See the photo" }).nth(1).click(); await q.waitForTimeout(1500);
check("tapping one opens it", (await q.getByRole("dialog").filter({ hasText: /photo/i }).count()) >= 1 || (await q.locator("img").count()) > 3);
// One photo alone still goes as a plain photo.
await p.locator('input[type="file"][accept="image/*"][multiple]').setInputFiles([{ name: "solo.jpg", mimeType: "image/jpeg", buffer: Buffer.from(pics[0], "base64") }]);
await p.waitForTimeout(500);
check("one photo: the usual caption sheet", (await p.getByRole("button", { name: "Send without a caption" }).count()) === 1);
await p.getByRole("button", { name: "Send without a caption" }).click(); await p.waitForTimeout(3000);
const all = (await B.call("/src/lib/messages.ts", "listThread", { thread: { kind: "friend", id: aId } })).ok.filter((m) => m.kind === "photo");
check("sent on its own (no album)", all.length === 4 && all.filter((m) => !m.album).length === 1);
check("no page errors", !A.errs.length && !B.errs.length, [...A.errs, ...B.errs]);
console.log(fails ? `${fails} FAILED` : "ALL PASS"); await browser.close();
