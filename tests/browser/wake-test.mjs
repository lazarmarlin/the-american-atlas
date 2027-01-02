import { chromium } from "playwright";
const BASE = "http://127.0.0.1:8080";
const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH || undefined, args: ["--use-gl=swiftshader", "--enable-webgl", "--ignore-gpu-blocklist"] });
const stamp = Date.now().toString(36);
const T0 = Date.now(); const at = () => `${Math.round((Date.now() - T0) / 1000)}s`;
let fails = 0; const check = (l, c, x) => { if (!c) fails++; console.log((c ? "PASS " : "FAIL ") + `[${at()}] ` + l, c ? "" : JSON.stringify(x ?? "").slice(0, 400)); };
async function person(tag, map = false) {
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 } });
  await ctx.route(/openfreemap/, (r) => r.fulfill({ contentType: "application/json", body: JSON.stringify({ version: 8, sources: {}, layers: [] }) }));
  await ctx.route(/open-meteo/, (r) => r.fulfill({ contentType: "application/json", body: "[]" }));
  const page = await ctx.newPage(); const errs = []; page.on("pageerror", (e) => errs.push(e.message));
  await page.goto(BASE + "/"); await page.waitForTimeout(3000);
  await page.evaluate(async (email) => fetch("/api/auth/sign-up/email", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ email, password: "correct-horse-9", name: email.split("-")[0] }) }), `${tag}-${stamp}@test.dev`);
  await page.goto(BASE + "/"); await page.waitForTimeout(3000);
  await page.getByRole("button", { name: "Skip" }).click().catch(() => {});
  const call = (mod, fn, data) => page.evaluate(async ([mod, fn, data]) => { try { const m = await import(mod); return { ok: await m[fn](data === undefined ? undefined : { data }) }; } catch (e) { return { err: String(e?.message ?? e) }; } }, [mod, fn, data]);
  return { page, call, errs };
}
const F = "/src/lib/friends.ts", L = "/src/lib/live-share.ts";
const A = await person("ann"), B = await person("bea"), C = await person("cal");
const codeA = (await A.call("/src/lib/friend-requests.ts", "newFriendInvite")).ok.code;
await B.call(F, "acceptFriend", { code: codeA }); await C.call(F, "acceptFriend", { code: (await A.call("/src/lib/friend-requests.ts", "newFriendInvite")).ok.code });
const friendsOfA = (await A.call(F, "listFriends")).ok;
const bId = friendsOfA.find((f) => f.name === "bea").id;
const aId = (await B.call(F, "listFriends")).ok[0].id;
await A.call(L, "setLiveViewers", [bId]);   // A shares with B only (not C)
// A's phone: a track token, as the location service has.
const token = await A.page.evaluate(async () => (await (await import("/src/lib/track-token.ts")).trackToken({ data: { deviceId: "phone12345" } })).token);
const post = (lat, lon) => A.page.evaluate(async ([token, lat, lon]) => { const r = await fetch("/api/track", { method: "POST", headers: { authorization: `Bearer ${token}`, "content-type": "application/json" }, body: JSON.stringify({ latitude: lat, longitude: lon, time: Date.now() }) }); return { status: r.status, live: r.headers.get("X-Atlas-Live") }; }, [token, lat, lon]);
// 1. Nobody looking: the phone is told to go quiet, but the fix still counts.
let r = await post(36.16, -86.78);
check("nobody looking: phone told to go quiet (X-Atlas-Live 0)", r.status === 204 && r.live === "0", r);
let inc = (await B.call(L, "incomingLive")).ok;
check("friend sees you live, with when", inc?.length === 1 && inc[0].live === true && Math.abs(inc[0].seenAt - Date.now()) < 15000 && Math.abs(inc[0].lat - 36.16) < 0.001, inc);
let tr = await A.call(L, "pushLiveTrail", { points: [[36.16, -86.78, Date.now()]], deviceId: "web12345" });
check("in-app sender: told nobody's watching", tr.ok?.ok === true && tr.ok?.watching === false, tr);
// 2. Only friends you share with can ping.
const cp = await C.call(L, "pingLive", { id: aId });
check("a friend you don't share with can't wake your phone", !!cp.err, cp);
await C.page.close();
// 3. B looks: watched now; fresh location, so no push.
let pg = await B.call(L, "pingLive", { id: aId });
check("looking at a fresh location: no push needed", pg.ok?.woke === false, pg);
await A.page.waitForTimeout(11000);
r = await post(36.161, -86.78);
check("someone looking: phone told to post every fix (X-Atlas-Live 1)", r.live === "1", r);
tr = await A.call(L, "pushLiveTrail", { points: [[36.161, -86.78, Date.now()]], deviceId: "web12345" });
const lastUpdate = Date.now();
check("in-app sender: told someone's watching", tr.ok?.watching === true, tr);
// 4. A minute later with nothing new: a push to wake the phone, but only one a minute.
await A.page.waitForTimeout(62000);
pg = await B.call(L, "pingLive", { id: aId });
check("location over a minute old: the phone is woken", pg.ok?.woke === true, pg);
const again = await B.call(L, "pingLive", { id: aId });
check("asking again straight away doesn't send another push", again.ok?.woke === false, again);
// 5. Three minutes with nothing new: "last seen", still on the map, trail still readable.
await A.page.waitForTimeout(Math.max(0, lastUpdate + 3 * 60_000 + 8_000 - Date.now()));
inc = (await B.call(L, "incomingLive")).ok;
console.log("  incoming:", JSON.stringify(inc));
check("after 3 minutes: still there, as last seen", inc?.length === 1 && inc[0].live === false && inc[0].seenAt > 0, inc);
const pulled = (await B.call(L, "pullLiveTrail", aId)).ok;
check("their trail can still be shown", Array.isArray(pulled) && pulled.length >= 1, pulled);
// 6. B's app: a faded marker, "Last seen", no auto-watch, and opening their page asks their phone.
const P = B.page;
let pings = 0;
// A ping's body carries {id: <their id>}; pulling their trail sends the id alone.
P.on("request", (req) => { const body = req.postData() ?? ""; if (req.method() === "POST" && body.includes(aId) && body.includes('"id"')) pings++; });
await P.reload(); await P.waitForTimeout(9000);
const feat = await P.evaluate(() => window.__atlasMap?.getSource("friend-people")?.serialize().data.features ?? []);
check("their marker is on the map, faded (last seen)", feat.length === 1 && feat[0].properties.stale === true, feat.map((f) => f.properties));
check("a last-seen friend isn't auto-watched", (await P.getByText(/live · Hide/).count()) === 0);
const before = pings;
await P.evaluate(() => window.__atlasMap.jumpTo({ center: [-86.78, 36.16], zoom: 13 })); await P.waitForTimeout(2500);
check("zooming in on them asks their phone", pings > before, { before, after: pings });
await P.evaluate(() => window.__atlasMap.jumpTo({ center: [-90.2, 38.6], zoom: 11 })); await P.waitForTimeout(1500);
// Their page.
try {
  await P.getByRole("button", { name: "Move the menu up" }).click({ timeout: 3000 }).catch(() => {});
  await P.getByRole("button", { name: /Friends/ }).first().click({ timeout: 8000 }); await P.waitForTimeout(1500);
  await P.getByRole("button", { name: /ann/ }).first().click({ timeout: 8000 }); await P.waitForTimeout(2500);
} catch (err) {
  console.log("  (navigating to their page:", String(err.message).split("\n")[0], ")");
  await P.screenshot({ path: "tests/browser/.run/games/lastseen-nav.png" });
}
check("their page says when they were last seen", (await P.getByText(/Last seen \d+ min ago · Show on map/).count()) === 1);
check("and that their phone is being asked", (await P.getByText("Asking their phone where they are now. It updates here if it can.").count()) === 1);
await P.screenshot({ path: "tests/browser/.run/games/lastseen-page.png" });
// 7. The watch ends a couple of minutes after the last look: phone goes quiet again.
await P.close();
await A.page.waitForTimeout(160000);
r = await post(36.162, -86.78);
check("no one looking any more: phone told to go quiet again", r.live === "0", r);
check("no page errors", !A.errs.length && !B.errs.length, [...A.errs, ...B.errs]);
console.log(fails ? `${fails} FAILED` : "ALL PASS");
await browser.close();
