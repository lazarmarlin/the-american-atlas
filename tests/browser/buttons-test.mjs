import { chromium } from "playwright";
const BASE = "http://127.0.0.1:8080";
const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH || undefined, args: ["--use-gl=swiftshader","--enable-webgl","--ignore-gpu-blocklist"] });
const stamp = Date.now().toString(36);
const check = (l, c, x) => console.log((c ? "PASS " : "FAIL ") + l, c ? "" : JSON.stringify(x ?? "").slice(0, 400));
async function person(tag) {
  const ctx = await browser.newContext({ viewport: { width: 360, height: 780 }, permissions: ["geolocation"], geolocation: { latitude: 38.2, longitude: -99.0 } });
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
const code = (await A.call("/src/lib/friend-requests.ts", "newFriendInvite")).ok.code; await B.call("/src/lib/friends.ts", "acceptFriend", { code });
const tId = (await A.call("/src/lib/friends.ts", "listFriends")).ok[0].id;
const aId = (await B.call("/src/lib/friends.ts", "listFriends")).ok[0].id;
// Both sharing live with each other, A tracking: every chip and button at once.
await B.call("/src/lib/live-share.ts", "setLiveViewers", [aId]);
const now = Date.now(); const pts = []; for (let i = 0; i < 10; i++) pts.push([38.3 + i * 0.01, -99.1, now - (10 - i) * 20000]);
await B.call("/src/lib/live-share.ts", "pushLiveTrail", { points: pts, deviceId: "dev-b" });
await A.call("/src/lib/live-share.ts", "setLiveViewers", [tId]);
const p = A.page;
await p.evaluate(async () => { const { useSettings } = await import("/src/lib/atlas-settings.ts"); useSettings.getState().setTrackTravel(true); });
await p.reload(); await p.waitForFunction(() => typeof window.atlasPushFixes === "function", null, { timeout: 30000 }); await p.waitForTimeout(9000);
await p.evaluate(() => window.atlasPushFixes([{ lat: 38.2, lon: -99.0 }])); await p.waitForTimeout(6000);
await p.getByRole("button", { name: "Move the menu down" }).click().catch(() => {}); await p.waitForTimeout(800);
await p.screenshot({ path: "tests/browser/.run/sc/l1-buttons.png" });
const boxes = await p.evaluate(() => { const want = (t) => [...document.querySelectorAll("button")].find((b) => b.textContent.trim().startsWith(t) || b.getAttribute("aria-label")?.startsWith(t)); const r = (b) => { if (!b) return null; const x = b.getBoundingClientRect(); return { l: x.left, t: x.top, r: x.right, b: x.bottom }; }; return { live: r(want("taylor · live")), next: r(want("Nearest new county")), ghost: r(want("Ghost trail")), drive: r(want("Drive")), mail: r(want("Messages")), share: r(want("Ghost trail. Sharing")), zoom: r(document.querySelector(".maplibregl-ctrl-zoom-in")), attrib: r(document.querySelector(".maplibregl-ctrl-attrib")) }; });
console.log(JSON.stringify(boxes));
const all = Object.entries(boxes).filter(([, v]) => v);
const rowRight = Math.max(...["ghost", "drive", "mail", "share"].map((k) => boxes[k]?.r ?? 0));
check("the row fits beside the zoom buttons (nothing scrolled out of sight)", rowRight <= boxes.zoom.l, { rowRight, zoom: boxes.zoom.l });
const overlaps = [];
for (let i = 0; i < all.length; i++) for (let j = i + 1; j < all.length; j++) { const [na, a] = all[i], [nb, b] = all[j]; if (a.l < b.r - 1 && b.l < a.r - 1 && a.t < b.b - 1 && b.t < a.b - 1) overlaps.push(na + "/" + nb); }
check("chips and buttons all showing, none overlapping", boxes.live && boxes.ghost && boxes.share && overlaps.length === 0, overlaps);
await p.getByRole("button", { name: "Tuck the map buttons away" }).click(); await p.waitForTimeout(400);
check("the arrow tucks the buttons away", await p.getByRole("button", { name: /Ghost trail|Live to/ }).count() === 0 && await p.getByRole("button", { name: "Show the map buttons" }).count() === 1);
await p.screenshot({ path: "tests/browser/.run/sc/l2-tucked.png" });
await p.reload(); await p.waitForTimeout(6000);
check("stays tucked after reopening", await p.getByRole("button", { name: "Show the map buttons" }).count() === 1);
await p.getByRole("button", { name: "Show the map buttons" }).click(); await p.waitForTimeout(300);
check("and comes back", await p.getByRole("button", { name: /Ghost trail/ }).count() === 1);
check("no page errors", !A.errs.length && !B.errs.length, [...A.errs, ...B.errs]);
await browser.close();
