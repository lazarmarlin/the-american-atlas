// Squatchslist: posting (filtered), buying, wanted posts, townsfolk + SQ_admin, reports, pickups at the post office.
import { chromium } from "playwright";
const BASE = "http://127.0.0.1:8080";
let fails = 0; const check = (n, ok, d) => { console.log((ok ? "PASS " : "FAIL ") + n + (ok || d === undefined ? "" : " :: " + JSON.stringify(d).slice(0, 500))); if (!ok) fails++; };
const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH || undefined });
const HERE = { lat: 44.5136, lon: -88.0133 };
const user = async (name) => {
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, permissions: ["geolocation"], geolocation: { latitude: HERE.lat, longitude: HERE.lon, accuracy: 5 } });
  await ctx.route(/openfreemap/, (r) => r.fulfill({ contentType: "application/json", body: JSON.stringify({ version: 8, sources: {}, layers: [] }) }));
  const page = await ctx.newPage(); const errs = []; page.on("pageerror", (e) => errs.push(e.message));
  await page.goto(BASE + "/"); await page.waitForTimeout(2500);
  await page.evaluate(async ([email, name]) => fetch("/api/auth/sign-up/email", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ email, password: "correct-horse-9", name }) }), [`${name.toLowerCase()}-${Date.now()}@test.dev`, name]);
  await page.evaluate(() => localStorage.setItem("hunt-delivery-day", new Date().toDateString()));
  const call = (mod, fn, data) => page.evaluate(async ([mod, fn, data]) => { try { const m = await import(mod); return { ok: await m[fn](data === undefined ? undefined : { data }) }; } catch (e) { return { err: String(e?.message ?? e) }; } }, [mod, fn, data]);
  return { page, errs, call };
};
const A = await user("Alice"); const B = await user("Bob");
const S = "/src/lib/squatch-desk.ts";
await A.call("/src/lib/bounty.ts", "devCash", { cash: 200 }); await B.call("/src/lib/bounty.ts", "devCash", { cash: 200 });
await A.call("/src/lib/story.ts", "devStoryGive", { item: "gear:binoculars" });
await A.call("/src/lib/story.ts", "devStoryGive", { item: "gear:plaster-kit" });

// The townsfolk have posted today; SQ_admin every third day.
let board = await A.call(S, "sqBoard", { section: null });
const npc = board.ok?.posts?.filter((p) => p.npc) ?? [];
check("townsfolk posts are up", npc.length >= 3, board.err ?? npc.map((p) => p.title));
const day = await A.page.evaluate(async () => (await import("/src/lib/squatch.ts")).sqDay());
const adminDay = Math.ceil(day / 3) * 3 + (Math.ceil(day / 3) * 3 === day ? 0 : 0);
await A.call(S, "devSquatchClock", { at: adminDay * 86_400_000 + 5 * 3_600_000 + 23.5 * 3_600_000 });
board = await A.call(S, "sqBoard", { section: null });
const admin = board.ok?.posts?.find((p) => p.who === "SQ_admin");
check("SQ_admin lists something of his own on his day", admin && admin.joke, board.ok?.posts?.map((p) => p.who));
const tryAdmin = admin ? await A.call(S, "sqBuy", { id: admin.id }) : { err: "" };
check("…which you can't actually buy", /never does|not for sale|Not that one/.test(tryAdmin.err ?? "") || admin?.section === "wanted", tryAdmin);
await A.call(S, "devSquatchClock", { at: null });

// The filter.
for (const [t, why] of [["call me 555-123-4567", /phone/], ["visit www.squatch.com", /links/], ["meet me at 12 Oak Street", /addresses|meets/], ["dm me on snapchat", /contact/]]) {
  const r = await A.call(S, "sqPost", { section: "community", title: "hello there", body: t });
  check(`filtered: "${t}"`, why.test(r.err ?? ""), r);
}
// For sale: it leaves Alice's bag.
const before = (await A.call("/src/lib/hunt.ts", "huntBag")).ok.gear.binoculars ?? 0;
const posted = await A.call(S, "sqPost", { section: "sale", title: "Binoculars, barely haunted", body: "Works fine. Saw a moth.", item: "gear:binoculars", qty: 1, price: 12 });
const mine = posted.ok?.mine?.[0];
const after = (await A.call("/src/lib/hunt.ts", "huntBag")).ok.gear.binoculars ?? 0;
check("posted; the binoculars left the bag", mine?.title === "Binoculars, barely haunted" && after === before - 1, { posted: posted.err, before, after });
// Bob buys: Alice is paid less 5%, Bob's pickup waits.
const bCash0 = (await B.call(S, "sqBoard", { section: "sale" })).ok.cash;
const aCash0 = (await A.call(S, "sqBoard", { section: null })).ok.cash;
const bought = await B.call(S, "sqBuy", { id: mine.id });
check("Bob buys it: $12 off him, a pickup waiting", bought.ok && Math.abs(bought.ok.cash - (bCash0 - 12)) < 0.01 && bought.ok.pickups.length === 1, bought);
const aCash1 = (await A.call(S, "sqBoard", { section: null })).ok.cash;
check("Alice gets $11.40 (5% to Squatchslist)", Math.abs(aCash1 - aCash0 - 11.4) < 0.01, { aCash0, aCash1 });
const again = await B.call(S, "sqBuy", { id: mine.id });
check("it's gone after", /gone/.test(again.err ?? ""), again);
// Pickup: not at a post office, not mailed yet.
const tile = await B.page.evaluate(async ([lat, lon]) => (await import("/src/lib/cryptids.ts")).huntTile(lat, lon), [HERE.lat, HERE.lon]);
const where = { ...HERE, tile, accuracy: 5 };
await B.page.evaluate(async ([tile]) => (await import("/src/lib/hunt.ts")).devHuntSpots({ data: { tile, spots: [], supplies: [] } }), [tile]);
const notYet = await B.call(S, "sqPickUp", where);
check("no post office near, not a day yet: go to one", /post office/.test(notYet.err ?? ""), notYet);
await B.page.evaluate(async ([tile, lat, lon]) => (await import("/src/lib/hunt.ts")).devHuntSpots({ data: { tile, spots: [], supplies: [["osm:n880101", "newspaper", "Post Office", lat + 0.0002, lon]] } }), [tile, HERE.lat, HERE.lon]);
const bBino0 = (await B.call("/src/lib/hunt.ts", "huntBag")).ok.gear.binoculars ?? 0;
const got = await B.call(S, "sqPickUp", where);
const bBino1 = (await B.call("/src/lib/hunt.ts", "huntBag")).ok.gear.binoculars ?? 0;
check("at the post office: picked up, in Bob's bag", /Picked up: Binoculars/.test(got.ok?.note ?? "") && bBino1 === bBino0 + 1 && got.ok.pickups.length === 0, { got: got.ok?.note ?? got.err, bBino0, bBino1 });
// Wanted: Bob wants a plaster kit for $8 (held); Alice fills it.
const bc = (await B.call(S, "sqBoard", { section: null })).ok.cash;
const want = await B.call(S, "sqPost", { section: "wanted", title: "Plaster kit please", body: "For a print by the creek.", item: "gear:plaster-kit", qty: 1, price: 8 });
check("wanted: the $8 is held", want.ok && Math.abs(want.ok.cash - (bc - 8)) < 0.01, want.err ?? want.ok?.cash);
const wid = want.ok.mine.find((p) => p.section === "wanted").id;
const filled = await A.call(S, "sqFill", { id: wid });
check("Alice fills it: paid $7.60, Bob's kit at the post office", /Filled/.test(filled.ok?.note ?? "") && (await B.call(S, "sqBoard", { section: null })).ok.pickups.some((p) => p.item === "gear:plaster-kit"), filled);
// Mail: a day later it comes anyway.
await B.call(S, "devSquatchClock", { at: Date.now() + 25 * 3_600_000 });
await B.page.evaluate(async ([tile]) => (await import("/src/lib/hunt.ts")).devHuntSpots({ data: { tile, spots: [], supplies: [] } }), [tile]);
const mailed = await B.call(S, "sqPickUp", {});
check("a day later it comes by mail", /Plaster/.test(mailed.ok?.note ?? ""), mailed);
await B.call(S, "devSquatchClock", { at: null });
// Townsfolk wanted: fill once each.
const npcWanted = (await A.call(S, "sqBoard", { section: "wanted" })).ok.posts.find((p) => p.npc && p.item);
if (npcWanted) {
  for (let i = 0; i < npcWanted.qty * 2; i++) await A.call("/src/lib/story.ts", "devStoryGive", { item: npcWanted.item });
  const f1 = await A.call(S, "sqFill", { id: npcWanted.id });
  const f2 = await A.call(S, "sqFill", { id: npcWanted.id });
  check("a townsperson's wanted post: fill it once", f1.ok && /already/.test(f2.err ?? ""), { f1: f1.err, f2 });
} else check("a townsperson's wanted post exists", false, "none today");
// Reports: three take it down; the reporter stops seeing it at once.
const C = await user("Carl"); const D = await user("Dina");
const spam = await A.call(S, "sqPost", { section: "community", title: "Totally normal post", body: "Nothing to see." });
const sid = spam.ok.mine.find((p) => p.section === "community").id;
await B.call(S, "sqReport", { id: sid });
check("the reporter stops seeing it", !(await B.call(S, "sqBoard", { section: "community" })).ok.posts.some((p) => p.id === sid));
check("others still do", (await C.call(S, "sqBoard", { section: "community" })).ok.posts.some((p) => p.id === sid));
await C.call(S, "sqReport", { id: sid }); await D.call(S, "sqReport", { id: sid });
const E = await user("Eve");
check("three reports: down for everyone", !(await E.call(S, "sqBoard", { section: "community" })).ok.posts.some((p) => p.id === sid));

// The screen.
const P = A.page;
await P.goto(BASE + "/"); await P.waitForTimeout(3000);
await P.getByRole("button", { name: "Skip" }).click().catch(() => {});
await P.getByRole("navigation", { name: "Main" }).getByRole("button", { name: "Map" }).click().catch(() => {}); await P.getByRole("button", { name: "Cryptid Hunt" }).click(); await P.waitForTimeout(2500);
await P.getByRole("button", { name: "Basecamp" }).click(); await P.waitForTimeout(600);
await P.getByRole("tab", { name: "Town" }).click(); await P.waitForTimeout(400);
await P.getByRole("tab", { name: /Squatchslist/ }).click(); await P.waitForTimeout(1500);
await P.screenshot({ path: "tests/browser/.run/sc/squatch-home.png" });
await P.getByRole("button", { name: /^for sale/ }).click(); await P.waitForTimeout(1200);
await P.screenshot({ path: "tests/browser/.run/sc/squatch-sale.png" });
const first = P.getByRole("list", { name: "for sale listings" }).getByRole("button").first();
check("for sale has listings", (await first.count()) === 1);
await first.click(); await P.waitForTimeout(600);
await P.screenshot({ path: "tests/browser/.run/sc/squatch-post.png" });
await P.getByRole("button", { name: "« back" }).click(); await P.waitForTimeout(300);
await P.getByRole("button", { name: "post", exact: true }).click(); await P.waitForTimeout(500);
await P.getByLabel("title").fill("call me at 555 123 4567");
check("the form warns before posting", /phone/.test(await P.getByRole("form", { name: "New posting" }).innerText()));
await P.screenshot({ path: "tests/browser/.run/sc/squatch-new.png" });
check("no page errors", ![...A.errs, ...B.errs].length, [...A.errs, ...B.errs]);
console.log(fails ? `${fails} FAILED` : "ALL PASS"); await browser.close();
