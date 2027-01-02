import { chromium } from "playwright";
const BASE = "http://127.0.0.1:8080";
const browser = await chromium.launch({
  executablePath: process.env.CHROME_PATH || undefined,
  args: ["--use-gl=swiftshader", "--enable-webgl", "--ignore-gpu-blocklist"],
});
const stamp = Date.now().toString(36); console.log("STAMP", stamp);
async function person(tag) {
  const ctx = await browser.newContext({ viewport: { width: 420, height: 860 } });
  await ctx.route(/openfreemap/, (r) => r.fulfill({ contentType: "application/json", body: JSON.stringify({ version: 8, sources: {}, layers: [] }) }));
  const page = await ctx.newPage();
  page.on("pageerror", (e) => console.log(tag, "PAGEERROR", e.message));
  await page.goto(BASE + "/");
  const r = await page.evaluate(async ([email]) => {
    const res = await fetch("/api/auth/sign-up/email", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ email, password: "correct-horse-9", name: email.split("@")[0] }) });
    return res.status;
  }, [`${tag}-${stamp}@test.dev`]);
  await page.goto(BASE + "/");
  await page.waitForTimeout(1500);
  return { ctx, page, tag, signup: r };
}
const call = (p, mod, fn, data) =>
  p.page.evaluate(async ([mod, fn, data]) => {
    try {
      const m = await import(mod);
      return { ok: await m[fn](data === undefined ? undefined : { data }) };
    } catch (e) {
      return { err: String(e?.message ?? e) };
    }
  }, [mod, fn, data]);
const F = "/src/lib/friends.ts", G = "/src/lib/ghost-sync.ts", R = "/src/lib/recap.ts", D = "/src/lib/drive-log.ts", M = "/src/lib/marks.ts";
const check = (label, cond, extra) => console.log((cond ? "PASS " : "FAIL ") + label, cond ? "" : JSON.stringify(extra));

const A = await person("ann"), B = await person("bob"), C = await person("cy");
console.log("signups", A.signup, B.signup, C.signup);
const r1 = await call(A, F, "myFriendCode"); console.log("code call", JSON.stringify(r1)); const code1 = r1.ok.code;
await call(B, F, "acceptFriend", { code: code1 });
const REQ = "/src/lib/friend-requests.ts";
const asked = (await call(A, REQ, "friendRequests")).ok;
check("A accepts B's request", asked?.length === 1 && !(await call(A, REQ, "answerRequest", { id: asked[0].id, yes: true })).err, asked);

// Trails: 3.3 km straight line north, one point every ~110 m.
const now = Date.now();
const pts = Array.from({ length: 31 }, (_, i) => [43 + i * 0.001, -89.4, now - (31 - i) * 10000]);
const base = { startedAt: now - 400000, savedAt: now, points: pts, hidden: false };
await call(A, G, "saveGhostTrail", { ...base, id: "g-one", name: "Long drive", shared: false });
await call(A, G, "saveGhostTrail", { ...base, id: "g-two", name: "Secret", shared: false });
await call(A, G, "saveGhostTrail", { ...base, id: "g-tiny", name: "Tiny", points: pts.slice(0, 8), shared: false });
let page = (await call(B, F, "loadFriend", { id: (await call(B, F, "listFriends")).ok[0].id })).ok;
const aId = (await call(B, F, "listFriends")).ok[0].id;
check("unshared trails hidden from friend", page.trails.length === 0, page.trails);
check("friend list counts 0 shared", (await call(B, F, "listFriends")).ok[0].trails === 0);
await call(A, G, "setGhostTrailShared", { id: "g-one", shared: true });
await call(A, G, "setGhostTrailShared", { id: "g-tiny", shared: true });
page = (await call(B, F, "loadFriend", { id: aId })).ok;
check("one shared trail visible (tiny one dropped)", page.trails.length === 1 && page.trails[0].id === "g-one", page.trails);
check("friend list counts only openable trails", (await call(B, F, "listFriends")).ok[0].trails === 1);
const ft = (await call(B, F, "friendTrail", { friendId: aId, id: "g-one" })).ok;
const startGap = (ft[0][0] - 43) * 110540;
const endGap = (43.03 - ft[ft.length - 1][0]) * 110540;
check("trimmed ≥500 m from start and end", startGap >= 500 && endGap >= 500, { startGap, endGap, n: ft.length });
check("times coarsened to one day value", new Set(ft.map((p) => p[2])).size === 1 && ft[0][2] % 86400000 === 1, ft.slice(0, 2));
check("unshared trail refused", !!(await call(B, F, "friendTrail", { friendId: aId, id: "g-two" })).err);
check("stranger refused", !!(await call(C, F, "friendTrail", { friendId: aId, id: "g-one" })).err);
const lst = (await call(A, G, "listGhostTrails")).ok;
check("owner sees shared flag", lst.find((t) => t.id === "g-one")?.shared === true && lst.find((t) => t.id === "g-two")?.shared === false, lst.map((t) => [t.id, t.shared]));

// Reset link
const code2 = (await call(A, F, "resetFriendCode")).ok.code;
check("new code differs", code2 && code2 !== code1, { code1, code2 });
check("old code refused", !!(await call(C, F, "acceptFriend", { code: code1 })).err);
check("B still friend after reset", (await call(B, F, "listFriends")).ok.length === 1);
check("myFriendCode returns new code", (await call(A, F, "myFriendCode")).ok.code === code2);

// Marks for A
const v = (id, d) => ({ id, visitedOn: d, note: "", photo: "" });
const mark = (id, name, category, state, visits) => ({ id, name, category, state, lat: null, lon: null, sys: "", paths: [], visits });
const saves = [
  mark("county:55001", "Adams County", "county", "WI", [v("v1", "2026-10-05")]),
  mark("county:55003", "Ashland County", "county", "WI", [v("v1", "2026-11-20")]),
  mark("p:town:MN:2700172", "Ada", "town", "MN", [v("v1", null)]),
  mark("county:17001", "Adams County", "county", "IL", [v("v1", "2026-10-10"), v("v2", "2026-11-15")]),
];
for (const s of saves) {
  const r = await call(A, M, "saveMark", s);
  if (r.err) console.log("saveMark", s.id, r.err);
}
await call(B, M, "saveMark", mark("county:17003", "Alexander County", "county", "IL", [v("v1", "2026-11-02")]));

// Drive log: two devices, retried upload
await call(A, D, "saveDriveDays", { deviceId: "deviceaaaa1", days: [{ day: "2026-11-21", miles: 12.5 }] });
await call(A, D, "saveDriveDays", { deviceId: "deviceaaaa1", days: [{ day: "2026-11-21", miles: 12.5 }] });
await call(A, D, "saveDriveDays", { deviceId: "devicebbbb2", days: [{ day: "2026-11-21", miles: 3 }, { day: "2026-10-03", miles: 40 }] });

const tz = await A.page.evaluate(() => new Date().getTimezoneOffset());
const nov = (await call(A, R, "getRecap", { from: "2026-11-01", to: "2026-11-30", tz })).ok;
console.log("Nov", JSON.stringify(nov));
check("Nov counts", nov.places === 2 && nov.counties === 1 && nov.towns === 1 && nov.points === 29 && JSON.stringify(nov.newStates) === '["MN"]', nov);
check("Nov miles 15.5 over 1 day", nov.miles === 15.5 && nov.driveDays === 1, nov);
check("Nov longest trail", nov.longestTrail?.name && nov.longestTrail.miles > 2, nov.longestTrail);
const oct = (await call(A, R, "getRecap", { from: "2026-10-01", to: "2026-10-31", tz })).ok;
console.log("Oct", JSON.stringify(oct));
check("Oct counts", oct.places === 2 && oct.counties === 2 && oct.points === 20 && JSON.stringify(oct.newStates) === '["IL","WI"]' && oct.miles === 40 && oct.longestTrail === null, oct);
const yr = (await call(A, R, "getRecap", { from: "2026-01-01", to: "2026-12-31", tz })).ok;
check("Year counts", yr.places === 4 && yr.counties === 3 && yr.points === 49 && yr.newStates.length === 3 && yr.miles === 55.5, yr);
check("bad range refused", !!(await call(A, R, "getRecap", { from: "2026-12-01", to: "2026-01-01", tz })).err);

const board = (await call(B, R, "friendsLeaderboard", { from: "2026-11-01", to: "2026-11-30", tz })).ok;
console.log("board", JSON.stringify(board.map((r) => [r.name, r.me, r.points, r.counties])));
check("leaderboard order and me flag", board.length === 2 && board[0].points === 29 && !board[0].me && board[1].me && board[1].name === "You" && board[1].points === 10 && board[1].counties === 1, board);
const cBoard = (await call(C, R, "friendsLeaderboard", { from: "2026-11-01", to: "2026-11-30", tz })).ok;
check("non-friend board only self", cBoard.length === 1 && cBoard[0].me, cBoard);

// UI: Recap tab + share card (download path on web), Friends leaderboard, trail toggle
await A.page.reload();
await A.page.waitForTimeout(2500);
await A.page.getByRole("button", { name: "Recap", exact: true }).click();
await A.page.getByText("miles driven").first().waitFor({ timeout: 20000 });
await A.page.screenshot({ path: "tests/browser/.run/recap-month.png" });
const dl = A.page.waitForEvent("download", { timeout: 15000 }).catch(() => null);
await A.page.getByRole("button", { name: "Share as a card" }).click();
const file = await dl;
if (file) await file.saveAs("tests/browser/.run/card.png");
check("card downloaded", !!file);
await A.page.getByRole("button", { name: "Last month" }).click();
await A.page.waitForTimeout(2500);
await A.page.screenshot({ path: "tests/browser/.run/recap-last.png" });
await B.page.reload();
await B.page.waitForTimeout(2500);
await B.page.getByRole("button", { name: "Friends", exact: true }).click();
await B.page.getByText("Points and new counties this month.").waitFor({ timeout: 20000 });
await B.page.screenshot({ path: "tests/browser/.run/friends-board.png", fullPage: true });
await browser.close();
