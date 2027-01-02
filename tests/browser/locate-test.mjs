import { chromium } from "playwright";
const BASE = "http://127.0.0.1:8080";
const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH || undefined });
const stamp = Date.now().toString(36);
let fails = 0; const check = (l, c, x) => { if (!c) fails++; console.log((c ? "PASS " : "FAIL ") + l, c ? "" : JSON.stringify(x ?? "").slice(0, 400)); };
async function person(tag, viewport) {
  const ctx = await browser.newContext({ viewport: viewport ?? { width: 390, height: 844 }, permissions: ["geolocation"], geolocation: { latitude: 36.16, longitude: -86.78 } });
  await ctx.route(/openfreemap/, (r) => r.fulfill({ contentType: "application/json", body: JSON.stringify({ version: 8, sources: {}, layers: [] }) }));
  await ctx.route(/open-meteo/, (r) => r.fulfill({ contentType: "application/json", body: "[]" }));
  const page = await ctx.newPage(); const errs = []; page.on("pageerror", (e) => errs.push(e.message));
  await page.goto(BASE + "/"); await page.waitForTimeout(3500);
  await page.evaluate(async (email) => fetch("/api/auth/sign-up/email", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ email, password: "correct-horse-9", name: email.split("-")[0] }) }), `${tag}-${stamp}@test.dev`);
  await page.goto(BASE + "/"); await page.waitForTimeout(3000);
  await page.getByRole("button", { name: "Skip" }).click().catch(() => {});
  const call = (mod, fn, data) => page.evaluate(async ([mod, fn, data]) => { try { const m = await import(mod); return { ok: await m[fn](data === undefined ? undefined : { data }) }; } catch (e) { return { err: String(e?.message ?? e) }; } }, [mod, fn, data]);
  return { page, call, errs };
}
const F = "/src/lib/friends.ts", L = "/src/lib/live-share.ts";
const A = await person("lazar"), B = await person("bea"), C = await person("cal");
const code = (await A.call("/src/lib/friend-requests.ts", "newFriendInvite")).ok.code;
await B.call(F, "acceptFriend", { code }); await C.call(F, "acceptFriend", { code: (await A.call("/src/lib/friend-requests.ts", "newFriendInvite")).ok.code });
const ids = async (P) => (await P.call(F, "listFriends")).ok;
const aFromB = (await ids(B))[0].id, aFromC = (await ids(C))[0].id;
await B.call(L, "setLiveViewers", [aFromB]); await C.call(L, "setLiveViewers", [aFromC]);
const now = Date.now();
await B.call(L, "pushLiveTrail", [[36.15, -86.8, now - 5000], [36.152, -86.8, now]]);       // Nashville, close
await C.call(L, "pushLiveTrail", [[39.74, -104.99, now - 5000], [39.742, -104.99, now]]);   // Denver, far
await B.page.context().close(); await C.page.context().close(); // whole contexts: three dev-mode pages at once runs the box out of memory
const P = A.page;
await P.evaluate(async () => { const { useSettings } = await import("/src/lib/atlas-settings.ts"); useSettings.getState().setTrackTravel(true); localStorage.setItem("atlas.drive-settings", JSON.stringify({ voice: "off", autoDrive: false, headingUp: true })); });
await P.reload(); await P.waitForFunction(() => typeof window.atlasPushFixes === "function", null, { timeout: 30000 }); await P.waitForTimeout(9000);
// Driving past somewhere new can pop up its Wikipedia card ("About …"): tap it away first.
const clearCards = async () => { for (let i = 0; i < 3 && (await P.getByRole("dialog", { name: /^About / }).count()); i++) { await P.mouse.click(8, 120); await P.waitForTimeout(400); } };
const btn = P.getByRole("button", { name: "Follow me. Double-tap for friends" });
check("locate button is on the map", await btn.count() === 1);
// It sits above the zoom buttons.
const pos = await P.evaluate(() => { const b = document.querySelector(".atlas-locate-button").getBoundingClientRect(); const z = document.querySelector(".maplibregl-ctrl-zoom-in").getBoundingClientRect(); return { b: [b.x, b.y, b.width], z: [z.x, z.y] }; });
check("above the + / − buttons, same column", Math.abs(pos.b[0] - pos.z[0]) < 2 && pos.b[1] < pos.z[1], pos);
// Driving north-east-ish: east at ~35 mph.
let lon = -86.78;
const drive = async (n) => { const t0 = await P.evaluate(() => Date.now()); const f = []; for (let i = 0; i <= n; i++) f.push({ lat: 36.16, lon: lon + i * 0.0009, t: t0 - (n - i) * 5000 }); lon = f[f.length - 1].lon; await P.evaluate((f) => window.atlasPushFixes(f), f); };
await drive(14); await P.waitForTimeout(1500);
await P.evaluate(() => window.__atlasMap.jumpTo({ center: [-86.3, 36.4], zoom: 9, bearing: 0 }));
await clearCards(); await btn.click(); await P.waitForTimeout(1400);
let cam = await P.evaluate(() => ({ b: Math.round(window.__atlasMap.getBearing()), z: +window.__atlasMap.getZoom().toFixed(1), c: window.__atlasMap.getCenter() }));
check("single tap: on you, zoomed in, facing east", Math.abs(((cam.b + 360) % 360) - 90) <= 10 && cam.z >= 12.5 && Math.abs(cam.c.lng - lon) < 0.05, cam);
check("button shows it's following", (await btn.getAttribute("aria-pressed")) === "true");
const before = cam.c.lng;
await drive(6); await P.waitForTimeout(2500);
cam = await P.evaluate(() => ({ c: window.__atlasMap.getCenter() }));
check("keeps following as you move", cam.c.lng > before + 0.002, { before, after: cam.c.lng });
// Drag the map: it keeps turning the way you're going, but stops pulling the map back to you
// (until the button's tapped again).
const box = await P.locator(".maplibregl-canvas").boundingBox();
await P.mouse.move(box.x + 230, box.y + 225); await P.mouse.down(); await P.mouse.move(box.x + 300, box.y + 165, { steps: 8 }); await P.mouse.up();
await P.waitForTimeout(1200);
console.log("bearing after 1.2s", await P.evaluate(() => window.__atlasMap.getBearing()), "map", JSON.stringify(box));
await P.waitForTimeout(1800);
check("dragging: still following (the button's on)", (await btn.getAttribute("aria-pressed")) === "true");
check("still turned the way you're going (east)", Math.abs(((await P.evaluate(() => window.__atlasMap.getBearing())) + 360) % 360 - 90) <= 15);
const dragged = await P.evaluate(() => window.__atlasMap.getCenter().lng);
await drive(4); await P.waitForTimeout(1500);
{ const after = await P.evaluate(() => window.__atlasMap.getCenter().lng); // (Driving, the drive view keeps the camera on you anyway.)
  check("driving: the drive view keeps you in view (centered a little ahead of you)", after - lon > -0.0005 && after - lon < 0.006, { dragged, after, you: lon }); }
// Double tap: friends one by one.
await clearCards(); await btn.dblclick(); await P.waitForTimeout(2600);
let chip = (await P.locator(".atlas-locate-chip").textContent()) ?? "";
cam = await P.evaluate(() => window.__atlasMap.getCenter());
const first = chip;
check("double tap: a friend, with their name", /bea|cal/.test(chip) && /1 of 2/.test(chip), chip);
await P.screenshot({ path: "tests/browser/.run/games/locate-friend.png" });
await clearCards(); await btn.dblclick(); await P.waitForTimeout(2600);
chip = (await P.locator(".atlas-locate-chip").textContent()) ?? "";
const cam2 = await P.evaluate(() => window.__atlasMap.getCenter());
check("double tap again: the next friend", /2 of 2/.test(chip) && chip !== first && Math.hypot(cam2.lng - cam.lng, cam2.lat - cam.lat) > 5, { chip, cam, cam2 });
await clearCards(); await btn.dblclick(); await P.waitForTimeout(2600);
check("and round again", /1 of 2/.test((await P.locator(".atlas-locate-chip").textContent()) ?? ""));
// Tap the name: opens that friend.
await P.locator(".atlas-locate-chip").click(); await P.waitForTimeout(1500);
check("tapping the name opens the friend", await P.getByText(/live|trail|badges/i).count() > 0);
await P.keyboard.press("Escape").catch(() => {});
// Single tap: back to you.
await clearCards(); await btn.click(); await P.waitForTimeout(1400);
cam = await P.evaluate(() => window.__atlasMap.getCenter());
check("single tap: back on you", Math.abs(cam.lng - lon) < 0.05 && Math.abs(cam.lat - 36.16) < 0.05, { cam, lon });
await P.screenshot({ path: "tests/browser/.run/games/locate-you.png" });
check("no page errors", !A.errs.length, A.errs);
console.log(fails ? `${fails} FAILED` : "ALL PASS");
await browser.close();
