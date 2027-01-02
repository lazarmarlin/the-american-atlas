import { chromium } from "playwright";
const BASE = "http://127.0.0.1:8080";
const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH || undefined, args: ["--use-gl=swiftshader","--enable-webgl","--ignore-gpu-blocklist"] });
const stamp = Date.now().toString(36);
const check = (l, c, x) => console.log((c ? "PASS " : "FAIL ") + l, c ? "" : JSON.stringify(x));
async function person(tag) {
  const ctx = await browser.newContext({ viewport: { width: 380, height: 820 }, timezoneId: "America/Chicago" });
  await ctx.route(/openfreemap/, (r) => r.fulfill({ contentType: "application/json", body: JSON.stringify({ version: 8, sources: {}, layers: [] }) }));
  const page = await ctx.newPage(); page.on("pageerror", (e) => console.log(tag, "ERR", e.message)); page.on("console", (m) => m.text().includes("DBGSCAN") && console.log(tag, m.text().slice(0, 400)));
  await page.goto(BASE + "/");
  await page.evaluate(async (email) => fetch("/api/auth/sign-up/email", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ email, password: "correct-horse-9", name: email.split("-")[0] }) }), `${tag}-${stamp}@test.dev`);
  await page.goto(BASE + "/"); await page.waitForTimeout(2500);
  const call = (mod, fn, data) => page.evaluate(async ([mod, fn, data]) => { try { const m = await import(mod); return { ok: await m[fn](data === undefined ? undefined : { data }) }; } catch (e) { return { err: String(e?.message ?? e) }; } }, [mod, fn, data]);
  return { page, call };
}
const A = await person("ann"), B = await person("bob");
const code = (await A.call("/src/lib/friend-requests.ts", "newFriendInvite")).ok.code; await B.call("/src/lib/friends.ts", "acceptFriend", { code });
const v = { id: "v1", visitedOn: "2026-10-05", note: "", photo: "" };
await A.call("/src/lib/marks.ts", "saveMark", { id: "county:55001", name: "Adams County", category: "county", state: "WI", lat: 43.97, lon: -89.77, sys: "", paths: [], visits: [v] });
await A.call("/src/lib/marks.ts", "saveMark", { id: "county:17001", name: "Adams County", category: "county", state: "IL", lat: 39.99, lon: -91.19, sys: "", paths: [], visits: [v] });
const p = A.page; await p.reload();
// Wait for the atlas to open (not a fixed time: it takes longer on a slow machine).
await p.waitForFunction(() => !document.body.innerText.includes("Opening the atlas"), null, { timeout: 60000 }); await p.waitForTimeout(1500);
await p.mouse.click(186, 452); await p.waitForTimeout(500);
await p.evaluate(() => [...document.querySelectorAll("button")].find((b) => b.textContent?.trim() === "Photos")?.click());
await p.waitForTimeout(800);
await p.locator('input[type=file][multiple]').first().setInputFiles(["tests/browser/fixtures/gps.jpg", "tests/browser/fixtures/nogps.jpg"]);
await p.waitForTimeout(6000); void ("INPUTS", await p.locator("input[type=file]").count(), (await p.evaluate(() => document.body.innerText)).slice(0, 1500).replace(/\n/g, " | ")); await p.getByText("Nothing is saved until you add them.").first().waitFor({ timeout: 60000 });
// The review: photos grouped by place (the one with a location already matched), one to place by hand.
const review = p.getByRole("dialog", { name: "Review photos" });
check("gps photo matched to Adams WI", (await review.getByText("Adams County, WI", { exact: true }).count()) === 1, await review.innerText());
await review.getByRole("button", { name: "Pick a place", exact: true }).click();
await p.getByRole("dialog", { name: "Pick a place" }).getByPlaceholder("Search places you've added").fill("adams il");
await p.getByRole("dialog", { name: "Pick a place" }).getByRole("button", { name: /Adams County, IL/ }).click();
await p.waitForTimeout(500);
check("manual pick set", (await review.getByText("Adams County, IL", { exact: true }).count()) === 1, await review.innerText());
await p.screenshot({ path: "tests/browser/.run/ph-1-candidates.png" });
await review.getByRole("button", { name: /^Add all/ }).click();
await p.getByText(/Added 2 photos/).first().waitFor({ timeout: 60000 });
const list = (await A.call("/src/lib/photos.ts", "listPhotos")).ok;
check("two photos saved", list.length === 2, list.map((x) => x.poiId));
const gpsRow = list.find((x) => x.poiId === "county:55001");
const local = await p.evaluate((t) => new Date(t).toString(), gpsRow?.takenAt);
check("EXIF time read as local 6:30 PM", local.includes("Oct 05 2026 18:30"), local);
// Done reviewing: back to the photos.
await p.getByRole("dialog", { name: "Review photos" }).getByRole("button", { name: "Done", exact: true }).click().catch(() => {}); await p.waitForTimeout(600);
await p.getByRole("button", { name: "month", exact: true }).click(); await p.waitForTimeout(400);
await p.screenshot({ path: "tests/browser/.run/ph-2-month.png" });
await p.getByRole("button", { name: "trip", exact: true }).click(); await p.waitForTimeout(400);
check("trip grouping shows a name", await p.getByText("Not on a trip").count() > 0);
await p.getByRole("button", { name: "Cancel" }).click().catch(() => {}); await p.locator("ul").last().locator("img").first().click(); await p.waitForTimeout(1500);
await p.screenshot({ path: "tests/browser/.run/ph-3-open.png" });
// Share it with all friends: Share › All friends › Save.
await p.getByRole("button", { name: "Share", exact: true }).click(); await p.waitForTimeout(500);
const shareSheet = p.getByRole("dialog", { name: "Share photo" });
await shareSheet.getByText("All friends", { exact: true }).click();
await shareSheet.getByRole("button", { name: "Save", exact: true }).click(); await p.waitForTimeout(1500);
await p.getByRole("button", { name: "Remove photo" }).click();
check("remove asks first", await p.getByRole("button", { name: "Keep it" }).count() === 1);
await p.getByRole("button", { name: "Keep it" }).click();
const shared = (await A.call("/src/lib/photos.ts", "listPhotos")).ok.find((x) => x.shared);
const aId = (await B.call("/src/lib/friends.ts", "listFriends")).ok[0].id;
const big = await B.call("/src/lib/photos.ts", "loadFriendPhoto", { friendId: aId, id: shared.id });
check("friend opens shared photo", big.ok?.image?.startsWith("data:image/jpeg"), big.err);
const notShared = list.find((x) => x.id !== shared.id);
check("friend can't open private photo", !!(await B.call("/src/lib/photos.ts", "loadFriendPhoto", { friendId: aId, id: notShared.id })).err);
// place card add button
await p.evaluate(() => [...document.querySelectorAll("button")].find((b) => b.textContent?.trim() === "Yours")?.click());
await p.waitForTimeout(700);
await p.getByText("Adams County").first().click(); await p.waitForTimeout(1200);
await p.getByText("Add a photo of this place").scrollIntoViewIfNeeded().catch(() => {});
await p.screenshot({ path: "tests/browser/.run/ph-4-place.png" });
await browser.close();
