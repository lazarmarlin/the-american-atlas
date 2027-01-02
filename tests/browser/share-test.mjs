import { chromium } from "playwright";
const BASE = "http://127.0.0.1:8080";
const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH || undefined, args: ["--use-gl=swiftshader","--enable-webgl","--ignore-gpu-blocklist"] });
const stamp = Date.now().toString(36);
const check = (l, c, x) => console.log((c ? "PASS " : "FAIL ") + l, c ? "" : JSON.stringify(x));
async function person(tag) {
  const ctx = await browser.newContext({ viewport: { width: 380, height: 820 } });
  await ctx.route(/openfreemap/, (r) => r.fulfill({ contentType: "application/json", body: JSON.stringify({ version: 8, sources: {}, layers: [] }) }));
  const page = await ctx.newPage(); page.on("pageerror", (e) => console.log(tag, "ERR", e.message));
  await page.goto(BASE + "/");
  await page.evaluate(async (email) => fetch("/api/auth/sign-up/email", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ email, password: "correct-horse-9", name: email.split("-")[0] }) }), `${tag}-${stamp}@test.dev`);
  await page.goto(BASE + "/"); await page.waitForTimeout(2500);
  await page.getByRole("button", { name: "Skip" }).click().catch(() => {});
  const call = (mod, fn, data) => page.evaluate(async ([mod, fn, data]) => { try { const m = await import(mod); return { ok: await m[fn](data === undefined ? undefined : { data }) }; } catch (e) { return { err: String(e?.message ?? e) }; } }, [mod, fn, data]);
  return { page, call };
}
const A = await person("ann"), B = await person("bob"), C = await person("cal");
const code = (await A.call("/src/lib/friend-requests.ts", "newFriendInvite")).ok.code;
await B.call("/src/lib/friends.ts", "acceptFriend", { code }); await C.call("/src/lib/friends.ts", "acceptFriend", { code: (await A.call("/src/lib/friend-requests.ts", "newFriendInvite")).ok.code });
const fr = (await A.call("/src/lib/friends.ts", "listFriends")).ok;
const bobId = fr.find((f) => f.name === "bob").id, calId = fr.find((f) => f.name === "cal").id;
const annId = (await B.call("/src/lib/friends.ts", "listFriends")).ok[0].id;
const jpg = "data:image/jpeg;base64," + (await import("fs")).readFileSync("tests/browser/fixtures/gps.jpg").toString("base64").slice(0, 0);
// tiny real jpeg
const tiny = await A.page.evaluate(() => { const c = document.createElement("canvas"); c.width = c.height = 8; c.getContext("2d").fillRect(0,0,8,8); return c.toDataURL("image/jpeg", 0.5); });
const mk = (i, poi) => ({ id: `ph-${i}x${stamp}`.replace("x","a"), poiId: poi, caption: "", takenAt: 1700000000000 + i * 1000, lat: 40 + (i % 5), lon: -90, thumb: tiny, image: tiny });
let fails = 0;
for (let i = 0; i < 90; i++) { const r = await A.call("/src/lib/photos.ts", "savePhoto", mk(i, `county:5500${i % 5}`)); if (r.err) { fails++; if (fails < 2) console.log(r.err); } }
check("90 photos saved, no limit", fails === 0 && (await A.call("/src/lib/photos.ts", "listPhotos")).ok.length === 90, fails);
const id = (i) => `ph-${i}x${stamp}`.replace("x","a");
// all friends: 0..9 ; some(bob): 10 ; private: rest
for (let i = 0; i < 10; i++) await A.call("/src/lib/photos.ts", "setPhotoAudience", { id: id(i), audience: "all", friends: [] });
const some = await A.call("/src/lib/photos.ts", "setPhotoAudience", { id: id(10), audience: "some", friends: [bobId] });
check("pick-friends saved", some.ok?.sharedWith?.[0] === bobId && some.ok.shared === false, some);
const stranger = await A.call("/src/lib/photos.ts", "setPhotoAudience", { id: id(11), audience: "some", friends: ["notafriend"] });
check("can't share with a non-friend", !!stranger.err || !(stranger.ok?.sharedWith ?? []).length, stranger);
const load = (P, i) => P.call("/src/lib/photos.ts", "loadFriendPhoto", { friendId: annId, id: id(i) });
check("bob sees all-friends photo", !!(await load(B, 0)).ok);
check("cal sees all-friends photo", !!(await load(C, 0)).ok);
check("bob sees picked photo", !!(await load(B, 10)).ok);
check("cal can't see bob-only photo", !!(await load(C, 10)).err);
check("bob can't see private", !!(await load(B, 20)).err);
const pinsB = (await B.call("/src/lib/photos.ts", "friendPhotoPins")).ok;
check("pins one per place (5 places)", pinsB.length === 5 && new Set(pinsB.map((p) => p.poiId)).size === 5, pinsB.map((p) => p.poiId));
const listedB = (await B.call("/src/lib/photos.ts", "friendPhotos", { id: annId })).ok;
check("bob's list = 11, cal's = 10", listedB.length === 11 && (await C.call("/src/lib/photos.ts", "friendPhotos", { id: annId })).ok.length === 10, listedB.length);
const mine = (await A.call("/src/lib/photos.ts", "listPhotos")).ok.find((p) => p.id === id(10));
check("owner sees sharedWith", mine.sharedWith?.[0] === bobId);
// back to private
await A.call("/src/lib/photos.ts", "setPhotoAudience", { id: id(10), audience: "private", friends: [] });
check("made private again hides from bob", !!(await load(B, 10)).err);
await A.call("/src/lib/photos.ts", "setPhotoAudience", { id: id(10), audience: "some", friends: [bobId] });
await B.call("/src/lib/friends.ts", "removeFriend", { id: annId });
check("unfriend drops access", !!(await load(B, 10)).err && !!(await load(B, 0)).err);

// UI: share sheet
const p = A.page; await p.reload(); await p.waitForTimeout(2500); await p.getByRole("button", { name: "Skip" }).click().catch(() => {});
await p.evaluate(() => [...document.querySelectorAll("button")].find((b) => b.textContent?.trim() === "Photos")?.click());
await p.waitForTimeout(1500);
await p.screenshot({ path: "tests/browser/.run/sh-1-gallery.png" });
check("gallery shows Shared badge", (await p.getByText("Shared", { exact: true }).count()) > 0);
await p.locator("ul").last().locator("img").first().click(); await p.waitForTimeout(1200);
await p.getByRole("button", { name: /^(Change|Share)$/ }).click(); await p.waitForTimeout(500);
await p.getByRole("radio", { name: /Friends I pick/ }).click();
await p.getByRole("checkbox", { name: "cal" }).click();
await p.screenshot({ path: "tests/browser/.run/sh-2-sheet.png" });
await p.getByRole("button", { name: "Save" }).click(); await p.waitForTimeout(1500);
await p.screenshot({ path: "tests/browser/.run/sh-3-after.png" });
check("status shows cal", (await p.getByText("cal", { exact: true }).count()) > 0, (await p.evaluate(() => document.body.innerText)).slice(0, 600));
// settings toggles
await p.evaluate(() => window.localStorage && 0);
await browser.close();
