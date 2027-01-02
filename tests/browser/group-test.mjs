import { chromium } from "playwright";
const BASE = "http://127.0.0.1:8080";
let fails = 0; const check = (l, c, x) => { if (!c) fails++; console.log((c ? "PASS " : "FAIL ") + l, c ? "" : JSON.stringify(x ?? "").slice(0, 600)); };
const HOME = { lat: 45.6366, lon: -89.4121 };
const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH || undefined });
const stamp = Date.now().toString(36);
async function person(tag) {
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, permissions: ["geolocation"], geolocation: { latitude: HOME.lat, longitude: HOME.lon, accuracy: 8 } });
  await ctx.route(/openfreemap/, (r) => r.fulfill({ contentType: "application/json", body: JSON.stringify({ version: 8, sources: {}, layers: [] }) }));
  await ctx.route(/open-meteo/, (r) => r.fulfill({ contentType: "application/json", body: "{}", headers: { "access-control-allow-origin": "*" } }));
  await ctx.route(/nominatim/, (r) => r.fulfill({ contentType: "application/json", body: JSON.stringify({ address: { county: "Oneida County" } }) }));
  const page = await ctx.newPage(); const errs = []; page.on("pageerror", (e) => errs.push(e.message));
  await page.goto(BASE + "/"); await page.waitForTimeout(3500);
  await page.evaluate(async (email) => fetch("/api/auth/sign-up/email", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ email, password: "correct-horse-9", name: email.split("-")[0] }) }), `${tag}-${stamp}@test.dev`);
  await page.goto(BASE + "/"); await page.waitForTimeout(3500);
  await page.getByRole("button", { name: "Skip" }).click().catch(() => {});
  const call = (mod, fn, data) => page.evaluate(async ([mod, fn, data]) => { try { const m = await import(mod); return { ok: await m[fn](data === undefined ? undefined : { data }) }; } catch (e) { return { err: String(e?.message ?? e) }; } }, [mod, fn, data]);
  return { page, call, errs };
}
const H = "/src/lib/hunt.ts";
const A = await person("ann"), B = await person("bob"), C = await person("cal");
const code = (await A.call("/src/lib/friend-requests.ts", "newFriendInvite")).ok.code;
await B.call("/src/lib/friends.ts", "acceptFriend", { code });
const tile = await A.page.evaluate(async ([lat, lon]) => (await import("/src/lib/cryptids.ts")).huntTile(lat, lon), [HOME.lat, HOME.lon]);
// Not every spot draws a legendary for a group (GROUP_DRAW): one that does this window, one that doesn't.
const [drawsId, quietId] = await A.page.evaluate(async () => {
  const c = await import("/src/lib/cryptids.ts");
  const win = c.windowOf(Date.now());
  let yes = null, no = null;
  for (let i = 0; i < 400 && !(yes && no); i++) {
    const id = `osm:n${(Date.now() % 1e8) * 10 + i}`;
    if (c.groupCreature(id, win, 2)) yes ??= id;
    else no ??= id;
  }
  return [yes, no];
});
const spot = [drawsId, "park", "Pioneer Park", HOME.lat, HOME.lon];
const quiet = [quietId, "park", "Quiet Park", HOME.lat + 0.0001, HOME.lon];
let r = await A.call(H, "devHuntSpots", { tile, spots: [spot, quiet], supplies: [] });
check("dev spot placed", r.ok?.ok, r);
const where = { spot: spot[0], tile, lat: HOME.lat, lon: HOME.lon, accuracy: 5 };
let g = (await A.call(H, "gatherHere", where)).ok;
check("Ann alone: nothing yet", g && g.here.length === 1 && !g.creature, g);
let e = await A.call(H, "catchGroup", where);
check("can't catch alone", /at least two/.test(e.err ?? ""), e);
e = await A.call(H, "gatherHere", { ...where, lat: HOME.lat + 0.01 });
check("must be at the spot", /Get closer/.test(e.err ?? ""), e);
g = (await C.call(H, "gatherHere", where)).ok;
check("Cal (not a friend) doesn't count for Ann's group", g.here.length === 1, g);
g = (await B.call(H, "gatherHere", where)).ok;
check("Bob joins: a legendary turns up", g.here.length === 2 && g.creature, g);
console.log("    group creature:", g.creature);
const ga = (await A.call(H, "gatheringNow", { spot: spot[0] })).ok;
check("Ann sees it too", ga.creature === g.creature && ga.here.length === 2, ga);
// A team photo: nobody can take it until everyone gathered has shot.
e = await A.call(H, "catchGroup", where);
check("before any shots: can't take it", /shot in first/.test(e.err ?? ""), e);
const jpeg = (page, color) => page.evaluate((color) => { const k = document.createElement("canvas"); k.width = 64; k.height = 48; const c = k.getContext("2d"); c.fillStyle = color; c.fillRect(0, 0, 64, 48); return k.toDataURL("image/jpeg", 0.7); }, color);
const PHOTO_A = await jpeg(A.page, "#336"), PHOTO_B = await jpeg(B.page, "#c63");
let t = (await A.call(H, "groupShot", { ...where, photo: PHOTO_A, clear: false, odds: 4, clarity: 0.9, framing: 0.6 })).ok;
check("Ann shoots first (blurry): the minute starts, Bob still to shoot", t?.team && !t.team.done && t.team.members.length === 2 && t.team.members.find((m) => m.me)?.shot && !t.team.members.find((m) => !m.me)?.shot && t.team.endsAt - t.team.startedAt === 60000, t?.team);
e = await A.call(H, "catchGroup", where);
check("still can't take it while Bob hasn't shot", /shot in first/.test(e.err ?? ""), e);
// What each phone shows mid-minute (the group panel, drawn on its own).
const panel = async (P, at = spot) => P.page.evaluate(async ([spot, tile, home]) => {
  const Rm = await import("/node_modules/.vite/deps/react.js"); const React = Rm.default ?? Rm;
  const Dm = await import("/node_modules/.vite/deps/react-dom_client.js"); const createRoot = Dm.createRoot ?? Dm.default.createRoot;
  const { GroupHunt } = await import("/src/components/hunt-group.tsx");
  document.getElementById("gh")?.remove();
  const el = document.createElement("div"); el.id = "gh"; el.style.cssText = "position:fixed;inset:auto 0 0 0;z-index:9999;background:#fff;padding:8px";
  document.body.append(el);
  createRoot(el).render(React.createElement(GroupHunt, { spot, tile, fix: { lat: home.lat, lon: home.lon, accuracy: 5 }, preview: false, county: async () => "Oneida County", onCaught: () => {} }));
  await new Promise((r) => setTimeout(r, 2500));
  return el.innerText;
}, [at, tile, HOME]);
const seenA = await panel(A), seenB = await panel(B);
await B.page.screenshot({ path: "tests/browser/.run/group-team-bob.png" });
check("Ann's panel: her shot's in, waiting on Bob, with seconds left", /Your shot's in\. Waiting on bob: \d+s left/.test(seenA) && /✓\s*You/.test(seenA), seenA);
check("Bob's panel: take your shot, seconds left, and a Camera button", /Take your shot: \d+s left/.test(seenB) && /Camera/.test(seenB) && /✓\s*ann/.test(seenB), seenB);
await A.page.evaluate(() => document.getElementById("gh")?.remove()); await B.page.evaluate(() => document.getElementById("gh")?.remove());
t = (await B.call(H, "groupShot", { ...where, photo: PHOTO_B, clear: true, odds: 4, clarity: 1.2, framing: 0.8 })).ok;
check("Bob shoots (clear): everyone's in, his is the best", t?.team?.done && t.team.bestBy === "bob" && t.team.bestClear, t?.team);
const sa = (await A.call(H, "catchGroup", where)).ok;
check("Ann catches her own (form group)", sa?.form === "group" && sa.kind === g.creature && sa.members.length === 2, sa);
check("…with the group's best shot: Bob's clear one", sa?.photo?.url === PHOTO_B && sa.photo.by === "bob" && sa.photo.clear === true, sa?.photo && { ...sa.photo, url: sa.photo.url.slice(0, 40) });
e = await A.call(H, "catchGroup", where);
check("once per window", /already caught/.test(e.err ?? ""), e);
const sb = (await B.call(H, "catchGroup", where)).ok;
check("Bob catches his own, the same best shot", sb?.kind === g.creature && sb.photo?.url === PHOTO_B, sb && { kind: sb.kind, by: sb.photo?.by });
// A spot where nothing turned up this window: says so.
const whereQ = { ...where, spot: quiet[0], lat: quiet[3], lon: quiet[4] };
await A.call(H, "gatherHere", whereQ);
const gq = (await B.call(H, "gatherHere", whereQ)).ok;
check("not every spot: nothing turned up here", gq?.here.length === 2 && !gq.creature && gq.quiet === "nothing", gq);
const nextWin = await A.page.evaluate(async () => { const c = await import("/src/lib/cryptids.ts"); return (c.windowOf(Date.now()) + 1) * c.WINDOW_MS; });
check("…and says when the next window is", gq?.nextAt === nextWin, { nextAt: gq?.nextAt, nextWin });
const quietSpot = [quietId, "park", "Quiet Park", HOME.lat + 0.0001, HOME.lon];
const seenQ = await panel(A, quietSpot);
check("the panel counts down to it", /come back: next window (in \d+ min|in \d+ h( \d+ min)?|any moment now)\./.test(seenQ), seenQ);
await A.page.evaluate(() => document.getElementById("gh")?.remove());
// One group legendary a day each: Ann's had hers, so another spot that would draw one doesn't for her.
const [nextId] = await A.page.evaluate(async () => {
  const c = await import("/src/lib/cryptids.ts");
  const win = c.windowOf(Date.now());
  for (let i = 0; i < 400; i++) {
    const id = `osm:n${(Date.now() % 1e8) * 10 + 500 + i}`;
    if (c.groupCreature(id, win, 2)) return [id];
  }
  return [null];
});
const next = [nextId, "park", "Next Park", HOME.lat - 0.0001, HOME.lon];
await A.call(H, "devHuntSpots", { tile, spots: [spot, quiet, next], supplies: [] });
const whereN = { ...where, spot: next[0], lat: next[3], lon: next[4] };
await B.call(H, "gatherHere", whereN);
const gn = (await A.call(H, "gatherHere", whereN)).ok;
check("one a day: Ann's had hers today", gn?.here.length === 2 && !gn.creature && gn.quiet === "rested", gn);
check("…back 24 hours after her catch", gn?.nextAt && Math.abs(gn.nextAt - (sa.caughtAt + 24 * 3600e3)) < 5000, { nextAt: gn?.nextAt, caught: sa?.caughtAt });
const seenR = await panel(A, next);
check("the panel says when her next one is", /Your next one in about 2[34] h\./.test(seenR), seenR);
await A.page.evaluate(() => document.getElementById("gh")?.remove());
e = await A.call(H, "catchGroup", whereN);
check("…and can't catch another", /legendary with friends today/.test(e.err ?? ""), e);
// The minute runs out before everyone shoots: it slips away until the next window.
const D = await person("dee");
const codeC = (await C.call("/src/lib/friend-requests.ts", "newFriendInvite")).ok.code;
await D.call("/src/lib/friends.ts", "acceptFriend", { code: codeC });
const [missId] = await A.page.evaluate(async () => {
  const c = await import("/src/lib/cryptids.ts");
  const win = c.windowOf(Date.now());
  for (let i = 0; i < 400; i++) {
    const id = `osm:n${(Date.now() % 1e8) * 10 + 900 + i}`;
    if (c.groupCreature(id, win, 2)) return [id];
  }
  return [null];
});
const miss = [missId, "park", "Miss Park", HOME.lat + 0.0002, HOME.lon];
await A.call(H, "devHuntSpots", { tile, spots: [spot, quiet, next, miss], supplies: [] });
const whereM = { ...where, spot: miss[0], lat: miss[3], lon: miss[4] };
await C.call(H, "gatherHere", whereM);
const gm = (await D.call(H, "gatherHere", whereM)).ok;
check("Cal and Dee draw one", gm?.creature && gm.here.length === 2, gm);
await C.call(H, "groupShot", { ...whereM, photo: await jpeg(C.page, "#393"), clear: true, odds: 3 });
console.log("    waiting out the minute…");
await C.page.waitForTimeout(61_500);
const gl = (await D.call(H, "gatheringNow", { spot: miss[0] })).ok;
check("the minute's up: it slipped away, back next window", gl && !gl.creature && gl.quiet === "missed" && gl.nextAt === nextWin, gl);
e = await D.call(H, "groupShot", { ...whereM, photo: await jpeg(D.page, "#933"), clear: true, odds: 3 });
check("a late shot is refused", /minute ran out|Too late/.test(e.err ?? ""), e);
e = await C.call(H, "catchGroup", whereM);
check("and nobody can take it", /minute ran out/.test(e.err ?? ""), e);
const badges = (await A.call("/src/lib/badges.ts", "loadBadges")).ok ?? (await A.call("/src/lib/badges.ts", "myBadges")).ok;
console.log("    badges fn:", badges ? "ok" : "n/a");
check("no page errors", !A.errs.length && !B.errs.length && !C.errs.length && !D.errs.length, [...A.errs, ...B.errs, ...C.errs, ...D.errs]);
console.log(fails ? `${fails} FAILED` : "ALL PASS"); await browser.close();
