import { chromium } from "playwright";
const BASE = "http://127.0.0.1:8080";
const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH || undefined });
const stamp = Date.now().toString(36);
let fails = 0; const check = (l, c, x) => { if (!c) fails++; console.log((c ? "PASS " : "FAIL ") + l, c ? "" : JSON.stringify(x ?? "").slice(0, 300)); };
async function person(tag) {
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 } });
  await ctx.route(/openfreemap/, (r) => r.fulfill({ contentType: "application/json", body: JSON.stringify({ version: 8, sources: {}, layers: [] }) }));
  const page = await ctx.newPage();
  await page.goto(BASE + "/"); await page.waitForTimeout(3000);
  await page.evaluate(async (email) => fetch("/api/auth/sign-up/email", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ email, password: "correct-horse-9", name: email.split("-")[0] }) }), `${tag}-${stamp}@test.dev`);
  await page.goto(BASE + "/"); await page.waitForTimeout(3000);
  await page.getByRole("button", { name: "Skip" }).click().catch(() => {});
  const call = (mod, fn, data) => page.evaluate(async ([mod, fn, data]) => { try { const m = await import(mod); return { ok: await m[fn](data === undefined ? undefined : { data }) }; } catch (e) { return { err: String(e?.message ?? e) }; } }, [mod, fn, data]);
  return { page, call };
}
const F = "/src/lib/friends.ts", L = "/src/lib/live-share.ts";
const A = await person("lazar"), B = await person("bea");
await B.call(F, "acceptFriend", { code: (await A.call("/src/lib/friend-requests.ts", "newFriendInvite")).ok.code });
const bId = (await A.call(F, "listFriends")).ok[0].id, aId = (await B.call(F, "listFriends")).ok[0].id;
const P = A.page;
await P.evaluate(async () => { const { useSettings } = await import("/src/lib/atlas-settings.ts"); useSettings.getState().setTrackTravel(true); });
await P.reload(); await P.waitForFunction(() => typeof window.atlasPushFixes === "function", null, { timeout: 30000 }); await P.waitForTimeout(6000);
await A.call(L, "setLiveViewers", [bId]);
await P.evaluate(async ([id]) => { const { useLiveShare } = await import("/src/lib/live-share.ts"); useLiveShare.setState({ viewers: [id] }); }, [bId]);
// The app goes off screen.
await P.evaluate(() => { Object.defineProperty(document, "visibilityState", { configurable: true, get: () => "hidden" }); Object.defineProperty(document, "hidden", { configurable: true, get: () => true }); document.dispatchEvent(new Event("visibilitychange")); });
const send = (lon) => P.evaluate((lon) => window.atlasPushFixes([{ lat: 36.16, lon, t: Date.now() }]), lon);
await send(-86.78); await P.waitForTimeout(13000); await send(-86.77); await P.waitForTimeout(2500);
const trail = (await B.call(L, "pullLiveTrail", aId)).ok ?? [];
const last = trail.at(-1);
console.log("friend sees", trail.length, "points; last:", JSON.stringify(last));
check("off screen: your friend still gets your new location", trail.length >= 2 && Math.abs((last?.[1] ?? last?.lon) - -86.77) < 0.001, trail);
console.log(fails ? `${fails} FAILED` : "ALL PASS");
await browser.close();
