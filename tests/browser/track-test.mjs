import { chromium } from "playwright";
const BASE = "http://127.0.0.1:8080";
const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH || undefined });
const stamp = Date.now().toString(36);
const check = (l, c, x) => console.log((c ? "PASS " : "FAIL ") + l, c ? "" : JSON.stringify(x));
async function person(tag) {
  const ctx = await browser.newContext();
  await ctx.route(/openfreemap/, (r) => r.fulfill({ contentType: "application/json", body: JSON.stringify({ version: 8, sources: {}, layers: [] }) }));
  const page = await ctx.newPage(); page.on("pageerror", (e) => console.log(tag, "ERR", e.message));
  await page.goto(BASE + "/"); await page.waitForTimeout(4000);
  await page.evaluate(async (email) => fetch("/api/auth/sign-up/email", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ email, password: "correct-horse-9", name: email.split("-")[0] }) }), `${tag}-${stamp}@test.dev`);
  await page.goto(BASE + "/"); await page.waitForTimeout(2500);
  const call = (mod, fn, data) => page.evaluate(async ([mod, fn, data]) => { try { const m = await import(mod); return { ok: await m[fn](data === undefined ? undefined : { data }) }; } catch (e) { return { err: String(e?.message ?? e) }; } }, [mod, fn, data]);
  return { page, call };
}
const A = await person("ann"), B = await person("bob");
const code = (await A.call("/src/lib/friend-requests.ts", "newFriendInvite")).ok.code; await B.call("/src/lib/friends.ts", "acceptFriend", { code });
const bobId = (await A.call("/src/lib/friends.ts", "listFriends")).ok[0].id;
const annId = (await B.call("/src/lib/friends.ts", "listFriends")).ok[0].id;
const tok = (await A.call("/src/lib/track-token.ts", "trackToken", { deviceId: "abcdef123456" })).ok?.token;
check("token issued", /^[0-9a-f]{64}$/.test(tok ?? ""), tok);
const post = (token, body) => A.page.evaluate(async ([token, body]) => (await fetch("/api/track", { method: "POST", headers: { authorization: `Bearer ${token}`, "content-type": "application/json" }, body: JSON.stringify(body) })).status, [token, body]);
check("bad token 401", (await post("0".repeat(64), { latitude: 41, longitude: -88, time: Date.now() })) === 401);
check("not sharing: 204, no trail", (await post(tok, { latitude: 41, longitude: -88, time: Date.now() })) === 204);
const r = await A.call("/src/lib/live-share.ts", "setLiveViewers", [bobId]);
if (r.err) console.log("setLiveViewers", r.err);
check("sharing: post accepted", (await post(tok, { latitude: 41.5, longitude: -88.1, time: Date.now(), source: "native" })) === 204);
const trail = await B.call("/src/lib/live-share.ts", "pullLiveTrail", annId);
check("friend sees the natively posted point", JSON.stringify(trail.ok ?? trail).includes("41.5"), trail);
check("second post within 10s ignored", (await post(tok, { latitude: 41.6, longitude: -88.2, time: Date.now() })) === 204 && !JSON.stringify((await B.call("/src/lib/live-share.ts", "pullLiveTrail", annId)).ok).includes("41.6"));
const tok2 = (await A.call("/src/lib/track-token.ts", "trackToken", { deviceId: "abcdef123456" })).ok?.token;
check("new token replaces the old one", (await post(tok, { latitude: 41, longitude: -88, time: Date.now() })) === 401 && tok2 !== tok);
// Catch-up: a stand-in location log
const res = await A.page.evaluate(async () => {
  const now = Date.now();
  const entries = [
    { id: 1, latitude: 41.0, longitude: -88.0, time: now - 600000 },
    { id: 2, latitude: 41.0001, longitude: -88.0, time: now - 590000 },
    { id: 3, latitude: 41.01, longitude: -88.0, time: now - 500000 },
    { id: 4, latitude: 41.02, longitude: -88.0, time: now - 400000 },
  ];
  let cleared = null;
  const BG = { getLocationLog: async ({ afterId } = {}) => ({ entries: afterId ? [] : entries }), clearLocationLog: async ({ upToId }) => { cleared = upToId; } };
  localStorage.setItem("atlas-last-fix-at", String(now - 595000));
  const { missedFixes } = await import("/src/lib/native-tracking.ts");
  const fixes = await missedFixes(BG);
  return { fixes, cleared, last: Number(localStorage.getItem("atlas-last-fix-at")) === now - 400000 };
});
check("catch-up returns only fixes newer than the last handled, spaced out", res.fixes?.length === 3 && res.fixes[0].lat === 41.0001 && res.cleared === 4 && res.last, res);
const g = await A.page.evaluate(async () => {
  const { appendTrail } = await import("/src/lib/ghost-trail.ts");
  const now = Date.now();
  const t = appendTrail([], [{ lat: 41, lon: -88, t: now - 60000 }, { lat: 41.01, lon: -88, t: now - 30000 }], now);
  return t.map((p) => now - p.t);
});
check("trail keeps the logged times", g[0] === 60000 && g[1] === 30000, g);
await browser.close();
