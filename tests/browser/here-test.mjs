import { chromium } from "playwright";
const BASE = "http://127.0.0.1:8080";
const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH || undefined, args: ["--use-gl=swiftshader","--enable-webgl","--ignore-gpu-blocklist"] });
const stamp = Date.now().toString(36);
const check = (l, c, x) => console.log((c ? "PASS " : "FAIL ") + l, c ? "" : JSON.stringify(x ?? "").slice(0, 300));
async function person(tag) {
  const ctx = await browser.newContext({ viewport: { width: 360, height: 780 }, permissions: ["geolocation"], geolocation: { latitude: 36.6825, longitude: -101.4812 } });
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
await B.call("/src/lib/messages.ts", "sendToThread", { thread: { kind: "friend", id: aId }, id: `m-${stamp}x`, kind: "text", body: "where u at" });
const p = A.page;
// tracking on, sitting in Guymon; a stop 20 miles back that ended 10 minutes ago
const t = Date.now() - 50 * 60_000;
await A.call("/src/lib/stops.ts", "saveStops", { stops: [{ id: `s-${t.toString(36)}`, lat: 36.95, lon: -101.48, start: t, end: Date.now() - 10 * 60_000, label: "Far Away Truck Stop", state: "KS", poiId: null }] });
await p.evaluate(async () => { const { useSettings } = await import("/src/lib/atlas-settings.ts"); useSettings.getState().setTrackTravel(true); });
await p.reload(); await p.waitForFunction(() => typeof window.atlasPushFixes === "function", null, { timeout: 30000 }); await p.waitForTimeout(6000);
await p.evaluate(() => window.atlasPushFixes([{ lat: 36.6825, lon: -101.4812, t: Date.now() }])); await p.waitForTimeout(2000);
// chat + menu
await p.getByRole("button", { name: /^Chats/ }).first().click(); await p.waitForTimeout(1500);
await p.getByRole("dialog", { name: "Messages" }).getByText("taylor", { exact: true }).click(); await p.waitForTimeout(2000);
await p.getByRole("button", { name: "Send a photo or a place" }).click();
await p.waitForTimeout(3000);
const menu = p.getByRole("dialog", { name: "Send" });
const hereText = await menu.locator("button").first().innerText();
check("+ menu: I'm here shows the spot's name", /I'm here/.test(hereText) && /Guymon/.test(hereText), hereText);
check("+ menu: Camera / Gallery / Place / Trail tiles", (await menu.getByRole("button", { name: "Camera" }).count()) === 1 && (await menu.getByRole("button", { name: "Gallery" }).count()) === 1 && (await menu.getByRole("button", { name: "Place" }).count()) === 1 && (await menu.getByRole("button", { name: "Trail" }).count()) === 1);
await p.screenshot({ path: "tests/browser/.run/sc/i1-menu.png" });
await menu.locator("button").first().click(); await p.waitForTimeout(3000);
const th = (await B.call("/src/lib/messages.ts", "listThread", { thread: { kind: "friend", id: aId } })).ok;
const here = th.find((m) => m.kind === "here");
check("sends an I'm here card named Guymon", here && /Guymon/.test(here.here.label) && Math.abs(here.here.lat - 36.6825) < 0.05, here?.here);
await p.screenshot({ path: "tests/browser/.run/sc/i2-card.png" });
// tap the card's map button: zoomed in on the spot, and it stays there
await p.getByRole("button", { name: "Show on map" }).click(); await p.waitForTimeout(1500);
const v1 = await p.evaluate(() => ({ z: window.__atlasMap.getZoom(), c: window.__atlasMap.getCenter() }));
await p.waitForTimeout(4000);
const v2 = await p.evaluate(() => ({ z: window.__atlasMap.getZoom(), c: window.__atlasMap.getCenter() }));
check("card opens the map on the spot (not the whole country)", v1.z > 10 && Math.abs(v1.c.lat - 36.68) < 0.1, v1);
check("and stays there", v2.z > 10 && Math.abs(v2.c.lat - 36.68) < 0.1, v2);
check("a card on top says whose spot it is", (await p.getByText(/You were here · .*Guymon/).count()) === 1);
await p.screenshot({ path: "tests/browser/.run/sc/i3-map.png" });
await p.getByRole("button", { name: "Close", exact: true }).first().click(); await p.waitForTimeout(800);
check("× closes it and the usual card is back", (await p.getByText(/You were here/).count()) === 0 && (await p.getByText(/on the map$/).isVisible()));
// Drive: I'm here doesn't send the far-away stop
await p.getByRole("button", { name: "Drive" }).click(); await p.waitForTimeout(2000);
await p.getByRole("button", { name: "I'm here" }).click(); await p.waitForTimeout(3000);
const hint = await p.getByRole("dialog", { name: "I'm here" }).innerText();
check("Drive: sheet names where you are, not the old stop", /Guymon/.test(hint) && !/Far Away/.test(hint), hint);
await p.getByRole("dialog", { name: "I'm here" }).getByRole("button", { name: "taylor" }).first().click(); await p.getByRole("dialog", { name: "I'm here" }).getByRole("button", { name: /^Send( to \d+)?$/ }).click(); await p.waitForTimeout(2500);
const th2 = (await B.call("/src/lib/messages.ts", "listThread", { thread: { kind: "friend", id: aId } })).ok.filter((m) => m.kind === "here");
check("Drive: sent card is where you are", th2.length === 2 && /Guymon/.test(th2[1].here.label) && !/Far Away/.test(th2[1].here.label), th2.map((m) => m.here));
check("no page errors", !A.errs.length, A.errs);
await browser.close();
