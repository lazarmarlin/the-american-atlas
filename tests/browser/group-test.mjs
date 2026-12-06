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
const code = (await A.call("/src/lib/friends.ts", "myFriendCode")).ok.code;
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
const sa = (await A.call(H, "catchGroup", where)).ok;
check("Ann catches her own (form group)", sa?.form === "group" && sa.kind === g.creature && sa.members.length === 2, sa);
e = await A.call(H, "catchGroup", where);
check("once per window", /already caught/.test(e.err ?? ""), e);
const sb = (await B.call(H, "catchGroup", where)).ok;
check("Bob catches his own", sb?.kind === g.creature, sb);
// A spot where nothing turned up this window: says so.
const whereQ = { ...where, spot: quiet[0], lat: quiet[3], lon: quiet[4] };
await A.call(H, "gatherHere", whereQ);
const gq = (await B.call(H, "gatherHere", whereQ)).ok;
check("not every spot: nothing turned up here", gq?.here.length === 2 && !gq.creature && gq.quiet === "nothing", gq);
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
e = await A.call(H, "catchGroup", whereN);
check("…and can't catch another", /legendary with friends today/.test(e.err ?? ""), e);
const badges = (await A.call("/src/lib/badges.ts", "loadBadges")).ok ?? (await A.call("/src/lib/badges.ts", "myBadges")).ok;
console.log("    badges fn:", badges ? "ok" : "n/a");
check("no page errors", !A.errs.length && !B.errs.length, [...A.errs, ...B.errs]);
console.log(fails ? `${fails} FAILED` : "ALL PASS"); await browser.close();
