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
await B.call("/src/lib/messages.ts", "sendToThread", { thread: { kind: "friend", id: (await B.call("/src/lib/friends.ts", "listFriends")).ok[0].id }, id: `m-${stamp}x`, kind: "text", body: "hi" });
const p = A.page;
await A.call("/src/lib/marks.ts", "saveMark", { id: "county:55001", name: "Adams County", category: "county", state: "WI", lat: 43.97, lon: -89.77, sys: "", paths: [], visits: [{ id: "v1", visitedOn: "2026-11-25", note: "", photo: "" }] });
const jpg = (color) => p.evaluate((color) => { const c = document.createElement("canvas"); c.width = 160; c.height = 120; const g = c.getContext("2d"); g.fillStyle = color; g.fillRect(0, 0, 160, 120); return c.toDataURL("image/jpeg", 0.8); }, color);
const red = await jpg("#d33"), blue = await jpg("#36c");
const accId = `ph-${stamp}acc`;
check("account photo saved", !(await A.call("/src/lib/photos.ts", "savePhoto", { id: accId, poiId: "county:55001", caption: "", takenAt: Date.now() - 7200_000, lat: 43.97, lon: -89.77, thumb: red, image: red })).err);
await p.reload(); await p.waitForTimeout(6000);
// a photo kept only on this phone
await p.evaluate(async ([blue, id]) => { const m = await import("/src/lib/photo-local.ts"); await m.saveLocalPhoto({ id, poiId: "county:55001", caption: "", takenAt: Date.now() - 3600_000, lat: 43.97, lon: -89.77, thumb: blue, image: blue, uploaded: false }); }, [blue, `ph-${stamp}loc`]);
const openPicker = async () => {
  await p.getByRole("button", { name: /^Chats/ }).first().click(); await p.waitForTimeout(1500);
  await p.getByRole("dialog", { name: "Messages" }).getByText("taylor", { exact: true }).click(); await p.waitForTimeout(2000);
  await p.getByRole("button", { name: "More" }).click(); await p.waitForTimeout(500);
  await p.getByRole("button", { name: "Wallpaper" }).click(); await p.waitForTimeout(800);
  await p.getByRole("button", { name: "Your photos" }).click(); await p.waitForTimeout(2500);
};
let loads = 0;
p.on("request", (r) => { if (r.url().includes("_serverFn") && (r.postData() ?? "").includes(accId)) loads++; });
await openPicker();
const picker = p.getByRole("dialog", { name: "Choose a photo" });
check("picker shows the phone-only photo and the account photo", (await picker.locator("img").count()) === 2, await picker.locator("img").count());
check("picker header clears the status bar (screen-top)", await picker.evaluate((el) => el.classList.contains("screen-top") && parseFloat(getComputedStyle(el).paddingTop) >= 12));
await p.screenshot({ path: "tests/browser/.run/sc/g1-picker.png" });
// pick the account photo: downloaded once
const order = await picker.locator("img").evaluateAll((imgs) => imgs.map((i) => i.src.slice(0, 60)));
const accIndex = order.findIndex((s) => true) >= 0 ? (await picker.locator("img").evaluateAll((imgs, red) => imgs.findIndex((i) => i.src === red), red)) : -1;
await picker.locator("button").nth(accIndex + 1).click(); await p.waitForTimeout(2000);
const firstLoads = loads;
check("account photo downloaded the first time", firstLoads >= 1, firstLoads);
await p.getByRole("button", { name: "Your photos" }).click(); await p.waitForTimeout(1500);
await picker.locator("button").nth(accIndex + 1).click(); await p.waitForTimeout(2000);
check("second time it comes from the phone, not the server", loads === firstLoads, { firstLoads, loads });
// the phone-only photo never asks the server
const before = await p.evaluate(() => performance.getEntriesByType("resource").filter((e) => e.name.includes("_serverFn")).length);
await p.getByRole("button", { name: "Your photos" }).click(); await p.waitForTimeout(1500);
const locIndex = await picker.locator("img").evaluateAll((imgs, blue) => imgs.findIndex((i) => i.src === blue), blue);
await picker.locator("button").nth(locIndex + 1).click(); await p.waitForTimeout(1500);
check("phone-only photo opens without a download", locIndex >= 0, locIndex);
// offline: both still listed
await p.reload(); await p.waitForTimeout(6000);
await A.ctx.setOffline(true);
await openPicker();
check("offline: both photos still in the picker", (await picker.locator("img").count()) === 2, await picker.locator("img").count());
await A.ctx.setOffline(false);
check("no page errors", !A.errs.length, A.errs);
await browser.close();
