// Database transfer, the rest: places sync by fingerprint (only new or changed ones download), a
// game check sends only "same" when nothing moved, presence leaves the streak out between its
// checks, and friends' photo pins skip previews the phone has.
import { chromium } from "playwright";
const BASE = "http://127.0.0.1:8080";
let fails = 0; const check = (l, c, x) => { if (!c) fails++; console.log((c ? "PASS " : "FAIL ") + l, c ? "" : JSON.stringify(x ?? "")); };
const browser = await chromium.launch({ executablePath: "/usr/bin/google-chrome" });
const stamp = Date.now().toString(36);
async function person(tag) {
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 } });
  await ctx.route(/openfreemap/, (r) => r.fulfill({ contentType: "application/json", body: JSON.stringify({ version: 8, sources: {}, layers: [] }) }));
  const page = await ctx.newPage(); const errs = []; page.on("pageerror", (e) => errs.push(e.message));
  await page.goto(BASE + "/"); await page.waitForTimeout(2500);
  await page.evaluate(async (email) => fetch("/api/auth/sign-up/email", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ email, password: "correct-horse-9", name: email.split("-")[0] }) }), `${tag}-${stamp}@test.dev`);
  await page.goto(BASE + "/"); await page.waitForTimeout(3000);
  await page.getByRole("button", { name: "Skip" }).click().catch(() => {});
  const call = (mod, fn, data) => page.evaluate(async ([mod, fn, data]) => { try { const m = await import(mod); return { ok: await m[fn](data === undefined ? undefined : { data }) }; } catch (e) { return { err: String(e?.message ?? e) }; } }, [mod, fn, data]);
  return { page, call, errs };
}
const A = await person("ana"), B = await person("ben");
const code = (await A.call("/src/lib/friend-requests.ts", "newFriendInvite")).ok.code; await B.call("/src/lib/friends.ts", "acceptFriend", { code });
const p = A.page;
const bId = (await A.call("/src/lib/friends.ts", "listFriends")).ok[0].id;
const aId = (await B.call("/src/lib/friends.ts", "listFriends")).ok[0].id;
const M = "/src/lib/marks.ts";
const jpg = await p.evaluate(() => { const c = document.createElement("canvas"); c.width = 60; c.height = 40; c.getContext("2d").fillStyle = "#c84"; c.getContext("2d").fillRect(0, 0, 60, 40); return c.toDataURL("image/jpeg", 0.7); });
const mark = (id, state, category) => ({ id, name: "x", category, state, lat: 43.9, lon: -89.8, points: 0, sys: "", paths: [], visitedOn: "2026-06-01", note: "", photo: jpg, visits: [{ id: "v1", visitedOn: "2026-06-01", note: "nice", photo: jpg }] });
check("two places saved", !(await A.call(M, "saveMark", mark("county:55001", "WI", "county"))).err && !(await A.call(M, "saveMark", mark("state:OH", "OH", "state"))).err);

// Places by fingerprint.
const all = (await A.call(M, "syncMarks", { have: {} })).ok;
check("a first sync sends every place, each with a fingerprint", all.marks.length === 2 && all.order.length === 2 && all.marks.every((m) => m.sig), all);
check("the place's photo still comes (from its visit)", all.marks.find((m) => m.id === "county:55001")?.photo?.startsWith("data:image/"));
const have = Object.fromEntries(all.marks.map((m) => [m.id, m.sig]));
const again = (await A.call(M, "syncMarks", { have })).ok;
check("nothing changed: nothing sent but the list of ids", again.marks.length === 0 && again.order.length === 2, again);
await A.call(M, "updateVisits", { id: "state:OH", visits: [{ id: "v1", visitedOn: "2026-06-01", note: "changed", photo: "" }] });
const one = (await A.call(M, "syncMarks", { have })).ok;
check("one changed: just that one comes", one.marks.length === 1 && one.marks[0].id === "state:OH" && one.marks[0].note === "changed", one.marks.map((m) => m.id));
const wrong = (await A.call(M, "syncMarks", { have: { "county:55001": "made-up" } })).ok;
check("a fingerprint that doesn't match gets the place sent", wrong.marks.length === 2, wrong.marks.length);
const listed = (await A.call(M, "listMarks")).ok;
check("the old full list still works", listed.length === 2 && listed.find((m) => m.id === "county:55001")?.photo?.startsWith("data:image/"));
// The app's own sync (the device copy): a place changed on the phone loses its fingerprint.
const vault = await p.evaluate(async () => {
  const v = await import("/src/lib/vault.ts");
  const first = await v.refreshVault();
  const signed = first?.marks.filter((m) => m.sig).length ?? -1;
  const m = first.marks.find((x) => x.id === "county:55001");
  await v.vaultSaveMark({ ...m, note: "edited here" });
  const after = (await v.readVault()).marks.find((x) => x.id === "county:55001");
  for (let i = 0; i < 20 && (await v.readVault()).pending; i++) { await v.flushVault(); await new Promise((r) => setTimeout(r, 300)); }
  const second = await v.refreshVault();
  return { signed, lost: after?.sig === undefined, back: second?.marks.find((x) => x.id === "county:55001")?.sig ? true : false, count: second?.marks.length };
});
check("the app's sync keeps fingerprints, drops one on a change here, and gets it back", vault.signed === 2 && vault.lost && vault.back && vault.count === 2, vault);

// Games: only "same" when nothing moved.
const G = "/src/lib/board-play.ts";
const ttt = (await A.call("/src/lib/boards.ts", "createBoard", { kind: "ttt" })).ok;
const full = (await A.call(G, "pollGame", { id: ttt.id })).ok;
check("a game check with no version: the whole game", full.state && !full.same);
const same = (await A.call(G, "pollGame", { id: ttt.id, have: full.version })).ok;
check("same version: just 'same'", same.same === true && !same.state, same);
await A.call(G, "playGame", { id: ttt.id, move: { t: "cell", i: 4 } });
const moved = (await A.call(G, "pollGame", { id: ttt.id, have: full.version })).ok;
check("after a move: the game again", moved.state && moved.version > full.version);
check("someone else's game can't be checked", !!(await B.call(G, "pollGame", { id: ttt.id, have: 0 })).err);

// Presence: the streak only when asked.
const P = "/src/lib/chat-pulse.ts";
const thread = { kind: "friend", id: bId };
const withStreak = (await A.call(P, "chatPulse", { thread, typing: false, zone: "America/New_York" })).ok;
const without = (await A.call(P, "chatPulse", { thread, typing: false, zone: "America/New_York", streak: false })).ok;
check("presence asks for the streak by default", !withStreak.kept);
check("between streak checks: left out, marked kept", without.kept === true && without.streak === null, without);

// Friends' photo pins: previews the phone has aren't sent again.
const shot = `ph-${stamp}pin`;
await B.call("/src/lib/photos.ts", "savePhoto", { id: shot, poiId: "county:55001", caption: "", takenAt: Date.now(), lat: 43.9, lon: -89.8, thumb: jpg, image: jpg });
await B.call("/src/lib/photos.ts", "setPhotoAudience", { id: shot, audience: "all", friends: [] });
const pins = (await A.call("/src/lib/photos.ts", "friendPhotoPinsSince", { have: [] })).ok;
const known = (await A.call("/src/lib/photos.ts", "friendPhotoPinsSince", { have: [shot] })).ok;
check("a new pin comes with its preview", pins.find((x) => x.id === shot)?.thumb?.length > 50, pins.map((x) => x.id));
check("one the phone has comes without", known.find((x) => x.id === shot)?.thumb === "", known.find((x) => x.id === shot)?.thumb?.slice(0, 20));
check("no page errors", !A.errs.length && !B.errs.length, [...A.errs, ...B.errs]);
await browser.close();
process.exit(fails ? 1 : 0);
