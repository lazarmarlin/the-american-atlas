import { chromium } from "playwright";
const BASE = "http://127.0.0.1:8080";
const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH || undefined, args: ["--use-gl=swiftshader", "--enable-webgl", "--ignore-gpu-blocklist"] });
const stamp = Date.now().toString(36);
let fails = 0; const check = (l, c, x) => { if (!c) fails++; console.log((c ? "PASS " : "FAIL ") + l, c ? "" : JSON.stringify(x ?? "").slice(0, 400)); };
async function person(tag) {
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, permissions: ["geolocation"], geolocation: { latitude: 36.16, longitude: -86.78 } });
  await ctx.route(/openfreemap/, (r) => r.fulfill({ contentType: "application/json", body: JSON.stringify({ version: 8, sources: {}, layers: [] }) }));
  await ctx.route(/open-meteo/, (r) => r.fulfill({ contentType: "application/json", body: "[]" }));
  const page = await ctx.newPage(); const errs = []; page.on("pageerror", (e) => errs.push(e.message));
  await page.goto(BASE + "/"); await page.waitForTimeout(3000);
  await page.evaluate(async (email) => fetch("/api/auth/sign-up/email", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ email, password: "correct-horse-9", name: email.split("-")[0] }) }), `${tag}-${stamp}@test.dev`);
  await page.goto(BASE + "/"); await page.waitForTimeout(2500);
  await page.getByRole("button", { name: "Skip" }).click().catch(() => {});
  const call = (mod, fn, data) => page.evaluate(async ([mod, fn, data]) => { try { const m = await import(mod); return { ok: await m[fn](data === undefined ? undefined : { data }) }; } catch (e) { return { err: String(e?.message ?? e) }; } }, [mod, fn, data]);
  return { page, call, errs };
}
const F = "/src/lib/friends.ts", L = "/src/lib/live-share.ts";
const A = await person("ann"), B = await person("bea"), C = await person("cal");
const code = (await A.call("/src/lib/friend-requests.ts", "newFriendInvite")).ok.code;
await B.call(F, "acceptFriend", { code }); await C.call(F, "acceptFriend", { code: (await A.call("/src/lib/friend-requests.ts", "newFriendInvite")).ok.code });
const aB = (await B.call(F, "listFriends")).ok[0].id, aC = (await C.call(F, "listFriends")).ok[0].id;
await B.call(L, "setLiveViewers", [aB]); await C.call(L, "setLiveViewers", [aC]);
const now = Date.now();
// Bea about 300 ft east of Ann, Cal about 300 ft north; a friend far away in Denver stays full size.
await B.call(L, "pushLiveTrail", [[36.16, -86.779, now]]);
await C.call(L, "pushLiveTrail", [[36.1608, -86.78, now]]);
await B.page.close(); await C.page.close();
const P = A.page;
await P.evaluate(async () => { const { useSettings } = await import("/src/lib/atlas-settings.ts"); useSettings.getState().setTrackTravel(true); });
await P.reload(); await P.waitForFunction(() => typeof window.atlasPushFixes === "function", null, { timeout: 30000 }); await P.waitForTimeout(8000);
await P.evaluate(() => window.atlasPushFixes([{ lat: 36.16, lon: -86.78, t: Date.now() }]));
await P.getByRole("button", { name: "Move the menu down" }).click().catch(() => {});
const ks = () => P.evaluate(() => {
  const m = window.__atlasMap;
  const friends = m.getSource("friend-people").serialize().data.features.map((f) => f.properties.k ?? 1);
  const you = m.getSource("you").serialize().data.features[0]?.properties?.k ?? 1;
  return { you, friends };
});
await P.evaluate(() => window.__atlasMap.jumpTo({ center: [-86.78, 36.16], zoom: 13 })); await P.waitForTimeout(2500);
let k = await ks();
console.log("  zoom 13:", JSON.stringify(k));
check("zoomed out, close together: all three shrink", k.you < 1 && k.friends.length === 2 && k.friends.every((v) => v < 1), k);
check("but no smaller than half", k.you >= 0.5 && k.friends.every((v) => v >= 0.5), k);
const overlap = await P.evaluate(() => {
  const m = window.__atlasMap; const z = m.getZoom();
  const scale = z >= 5.7 ? 1 : z >= 3.5 ? 0.68 + ((z - 3.5) / 2.2) * 0.32 : 0.48;
  const all = [];
  for (const f of m.getSource("you").serialize().data.features) all.push({ f, base: 1 });
  for (const f of m.getSource("friend-people").serialize().data.features) all.push({ f, base: 0.92 });
  const discs = all.map(({ f, base }) => { const p = m.project(f.geometry.coordinates); const k = f.properties.k ?? 1; const o = f.properties.o ?? [0, 0]; const iconSize = base * scale * k; const size = 42 * iconSize; return { x: p.x + o[0] * iconSize, y: p.y + o[1] * iconSize, r: size / 2 }; });
  let worst = Infinity; for (let i = 0; i < discs.length; i++) for (let j = i + 1; j < discs.length; j++) { const a = discs[i], b = discs[j]; worst = Math.min(worst, Math.hypot(a.x - b.x, a.y - b.y) - a.r - b.r); }
  const maxShift = Math.max(...all.map(({ f, base }) => { const k = f.properties.k ?? 1; const o = f.properties.o ?? [0, 0]; return Math.hypot(o[0], o[1]) * base * scale * k; }));
  return { worst, maxShift };
});
console.log("  overlap:", JSON.stringify(overlap));
check("nudged so they don't overlap (gap ≥ 0)", overlap.worst >= -0.5, overlap);
check("and they stay close to where they really are (under 25 px)", overlap.maxShift < 25, overlap);
await P.screenshot({ path: "tests/browser/.run/games/spread-13.png" });
// In between: shrink only as much as needed.
await P.evaluate(() => window.__atlasMap.jumpTo({ center: [-86.78, 36.16], zoom: 14.6 })); await P.waitForTimeout(2500);
k = await ks();
console.log("  zoom 14.6:", JSON.stringify(k));
check("in between: shrunk only partly", [k.you, ...k.friends].some((v) => v > 0.5 && v < 1), k);
await P.evaluate(() => window.__atlasMap.jumpTo({ center: [-86.78, 36.16], zoom: 17.5 })); await P.waitForTimeout(2500);
k = await ks();
console.log("  zoom 17.5:", JSON.stringify(k));
check("zoomed in, apart on screen: full size again", k.you === 1 && k.friends.every((v) => v === 1), k);
check("no page errors", !A.errs.length, A.errs);
console.log(fails ? `${fails} FAILED` : "ALL PASS");
await browser.close();
