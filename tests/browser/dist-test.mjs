import { chromium } from "playwright";
const BASE = "http://127.0.0.1:8080";
const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH || undefined, args: ["--use-gl=swiftshader","--enable-webgl","--ignore-gpu-blocklist"] });
const stamp = Date.now().toString(36);
const check = (l, c, x) => console.log((c ? "PASS " : "FAIL ") + l, c ? "" : JSON.stringify(x ?? "").slice(0, 400));
async function person(tag) {
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 } });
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

const A = await person("ann"), B = await person("bob");
const code = (await A.call("/src/lib/friend-requests.ts", "newFriendInvite")).ok.code;
await B.call("/src/lib/friends.ts", "acceptFriend", { code });
const bobId = (await A.call("/src/lib/friends.ts", "listFriends")).ok[0].id;
const FD = "/src/lib/friend-distance.ts";
// Off by default: nothing seen
let r = (await A.call(FD, "friendDistances")).ok;
check("off by default", r.on === false && r.friends.length === 0, r);
// Ann on, Bob off: Ann sees nothing
await A.call(FD, "setDistanceSettings", { share: true, unit: "miles" });
await A.call(FD, "reportDistanceSpot", { lat: 42.1292, lon: -80.0851 }); // Erie
r = (await A.call(FD, "friendDistances")).ok;
check("only you on: no friends shown", r.on && r.friends.length === 0, r);
// Bob reports while off: ignored
await B.call(FD, "reportDistanceSpot", { lat: 40.4406, lon: -79.9959 });
await B.call(FD, "setDistanceSettings", { share: true, unit: "bananas" });
r = (await A.call(FD, "friendDistances")).ok;
check("spot sent while off is not kept", r.friends.length === 0, r);
await B.call(FD, "reportDistanceSpot", { lat: 40.4406, lon: -79.9959 }); // Pittsburgh
r = (await A.call(FD, "friendDistances")).ok;
check("both on: ~117 mi, bananas", r.friends[0]?.miles > 110 && r.friends[0]?.miles < 125 && r.friends[0].unit === "bananas", r);
check("no coordinates in the reply", !JSON.stringify(r).includes("40.44"), r);
// UI
await A.tab("Friends"); await A.page.waitForTimeout(2500);
await A.page.getByText("Show it to them in").scrollIntoViewIfNeeded(); await A.page.waitForTimeout(300);
await A.page.screenshot({ path: "tests/browser/.run/sc/dist-list.png" });
check("row shows bananas", await A.page.getByText(/bananas away/).count() > 0);
await A.page.getByText("bob", { exact: true }).first().click(); await A.page.waitForTimeout(2500);
await A.page.getByRole("button", { name: "Switch between their unit and miles" }).click().catch(() => {});
await A.page.waitForTimeout(400);
await A.page.screenshot({ path: "tests/browser/.run/sc/dist-page.png" });
check("tap shows real miles", await A.page.getByText(/1\d\d miles away/).count() > 0);
// Close range
await B.call(FD, "reportDistanceSpot", { lat: 42.13, lon: -80.09 });
r = (await A.call(FD, "friendDistances")).ok;
check("close: under a mile (null)", r.friends[0]?.miles === null, r);
// Off forgets
await B.call(FD, "setDistanceSettings", { share: false, unit: "bananas" });
await B.call(FD, "setDistanceSettings", { share: true, unit: "bananas" });
r = (await A.call(FD, "friendDistances")).ok;
check("switching off forgets the spot", r.friends.length === 0, r);
// Bogus unit falls back
const s = (await B.call(FD, "setDistanceSettings", { share: true, unit: "<script>" })).ok;
check("unknown unit -> miles", s.unit === "miles", s);
// Removed friend: gone
await B.call(FD, "reportDistanceSpot", { lat: 40.44, lon: -79.99 });
await A.call("/src/lib/friends.ts", "removeFriend", { id: bobId });
r = (await A.call(FD, "friendDistances")).ok;
check("removed friend not shown", r.friends.length === 0, r);
check("no page errors", !A.errs.length && !B.errs.length, [...A.errs, ...B.errs]);
await browser.close();
