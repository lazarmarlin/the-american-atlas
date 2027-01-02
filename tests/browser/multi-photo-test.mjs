// Several photos at once: from the camera's photo picker (the app's camera: one send sheet for all of
// them; a chat's camera: one album with a caption), and on a place's card (all added to your photos).
import { chromium } from "playwright";
const BASE = "http://127.0.0.1:8080";
let fails = 0; const check = (l, c, x) => { if (!c) fails++; console.log((c ? "PASS " : "FAIL ") + l, c ? "" : JSON.stringify(x ?? "").slice(0, 400)); };
const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH || undefined, args: ["--use-fake-ui-for-media-stream", "--use-fake-device-for-media-stream", "--disable-dev-shm-usage"] });
const stamp = Date.now().toString(36);
async function person(tag) {
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, permissions: ["geolocation", "camera"], geolocation: { latitude: 36.16, longitude: -86.78 } });
  await ctx.route(/openfreemap/, (r) => r.fulfill({ contentType: "application/json", body: JSON.stringify({ version: 8, sources: {}, layers: [] }) }));
  const page = await ctx.newPage(); const errs = []; page.on("pageerror", (e) => errs.push(e.message));
  await page.goto(BASE + "/"); await page.waitForTimeout(3000);
  await page.evaluate(async (email) => fetch("/api/auth/sign-up/email", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ email, password: "correct-horse-9", name: email.split("-")[0] }) }), `${tag}-${stamp}@test.dev`);
  await page.goto(BASE + "/"); await page.waitForTimeout(3500);
  await page.getByRole("button", { name: "Skip" }).click().catch(() => {});
  const call = (mod, fn, data) => page.evaluate(async ([mod, fn, data]) => { try { const m = await import(mod); return { ok: await m[fn](data === undefined ? undefined : { data }) }; } catch (e) { return { err: String(e?.message ?? e) }; } }, [mod, fn, data]);
  return { page, call, errs };
}
const A = await person("ann"), B = await person("bob");
const code = (await A.call("/src/lib/friend-requests.ts", "newFriendInvite")).ok.code; await B.call("/src/lib/friends.ts", "acceptFriend", { code });
const bId = (await A.call("/src/lib/friends.ts", "listFriends")).ok[0].id;
const pics = ["tests/browser/fixtures/gps.jpg", "tests/browser/fixtures/nogps.jpg", "tests/browser/fixtures/gps.jpg"];
const p = A.page;

// 1. The app's camera: pick three, one send sheet for all of them.
await p.getByRole("button", { name: "Take a picture to send" }).click(); await p.waitForTimeout(2500);
await p.getByTestId("camera-pick").setInputFiles(pics); await p.waitForTimeout(2000);
const sheet = await p.locator("body").innerText();
check("app camera: pick three photos, one sheet sends them together", /Send 3 photos|3 photos/.test(sheet), sheet.slice(0, 300));
await p.getByRole("button", { name: /bob/i }).first().click(); await p.waitForTimeout(500);
const sendBtn = p.getByRole("button", { name: /^Send( to bob)?$/i }).last();
if (await sendBtn.count()) await sendBtn.click();
await p.waitForTimeout(5000);
const thread = await B.call("/src/lib/messages.ts", "listThread", { thread: { kind: "friend", id: (await B.call("/src/lib/friends.ts", "listFriends")).ok[0].id } });
const photos = (thread.ok ?? []).filter((m) => m.kind === "photo");
check("…Bob gets three photos, as one album", photos.length === 3 && new Set(photos.map((m) => m.album)).size === 1 && photos[0].album, photos.map((m) => [m.kind, m.album]));

// 2. A place's card: add two photos at once.
await A.call("/src/lib/marks.ts", "saveMark", { id: "county:47037", name: "Davidson County", category: "county", state: "TN", lat: 36.17, lon: -86.78, sys: "", paths: [], visits: [{ id: "v1", visitedOn: "2026-10-05", note: "", photo: "" }] });
await p.goto(BASE + "/"); await p.waitForTimeout(4000);
const before = ((await A.call("/src/lib/photos.ts", "listPhotos")).ok ?? []).length;
await p.evaluate(() => [...document.querySelectorAll("button")].find((b) => b.textContent?.trim() === "Yours")?.click()); await p.waitForTimeout(800);
await p.getByText("Davidson County").first().click(); await p.waitForTimeout(1500);
await p.getByTestId("place-photo-input").first().setInputFiles(pics.slice(0, 2)); await p.waitForTimeout(8000);
const after = ((await A.call("/src/lib/photos.ts", "listPhotos")).ok ?? []);
check("place card: two photos added at once", after.length - before === 2 && after.filter((x) => x.poiId === "county:47037").length === 2, { before, after: after.length });
const said = await p.evaluate(() => document.body.textContent); check("…and it says so", /Added 2 photos to your photos/.test(said), said.match(/Added[^.]*\./)?.[0] ?? said.slice(0, 200));
check("no page errors", A.errs.length === 0, A.errs);
await browser.close();
console.log(fails ? `${fails} FAILED` : "ALL PASS");
process.exit(fails ? 1 : 0);
