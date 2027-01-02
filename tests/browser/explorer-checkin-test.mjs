// The safety check-in: Ana checks in at Bodie with Ben for an hour; Ben gets a note in their chat.
// More time: Ben hears the new time. Overdue: Ben gets a warning with where her phone was last, and
// her banner says he's been told. Out, safe: Ben hears she's fine. One check-in at a time, friends
// only. And saving the map around a place for no signal.
import { chromium } from "playwright";
const BASE = "http://127.0.0.1:8080";
let fails = 0; const check = (l, c, x) => { if (!c) fails++; console.log((c ? "PASS " : "FAIL ") + l, c ? "" : JSON.stringify(x ?? "").slice(0, 600)); };
const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH || undefined, args: ["--disable-dev-shm-usage"] });
const stamp = Date.now().toString(36);
// Near Bodie.
const HERE = { latitude: 38.2115, longitude: -119.0122 };
async function person(tag) {
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, geolocation: HERE, permissions: ["geolocation"] });
  // A map style with one vector source, so saving an area has tiles to save (each a few bytes).
  await ctx.route(/openfreemap/, (r) => {
    const u = r.request().url();
    if (/\.pbf/.test(u)) return r.fulfill({ contentType: "application/x-protobuf", body: Buffer.from([1, 2, 3, 4]) });
    if (/\/planet$/.test(u)) return r.fulfill({ contentType: "application/json", body: JSON.stringify({ tiles: ["https://tiles.openfreemap.org/planet/test/{z}/{x}/{y}.pbf"], minzoom: 0, maxzoom: 14 }) });
    return r.fulfill({ contentType: "application/json", body: JSON.stringify({ version: 8, sources: { openmaptiles: { type: "vector", url: "https://tiles.openfreemap.org/planet" } }, layers: [] }) });
  });
  await ctx.route(/wikipedia\.org|wikidata\.org/, (r) => r.fulfill({ contentType: "application/json", body: JSON.stringify({ query: { geosearch: [], search: [], pages: {} }, search: [], entities: {} }) }));
  await ctx.route(/commons\.wikimedia\.org/, (r) => r.fulfill({ contentType: "image/svg+xml", body: '<svg xmlns="http://www.w3.org/2000/svg" width="10" height="10"/>' }));
  const page = await ctx.newPage(); const errs = []; page.on("pageerror", (e) => errs.push(e.message));
  await page.goto(BASE + "/"); await page.waitForTimeout(2500);
  await page.evaluate(async (email) => fetch("/api/auth/sign-up/email", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ email, password: "correct-horse-9", name: email.split("-")[0] }) }), `${tag}-${stamp}@test.dev`);
  await page.goto(BASE + "/"); await page.waitForTimeout(3500);
  await page.getByRole("button", { name: "Skip" }).click().catch(() => {});
  const call = (mod, fn, data) => page.evaluate(async ([mod, fn, data]) => { try { const m = await import(mod); return { ok: await m[fn](data === undefined ? undefined : { data }) }; } catch (e) { return { err: String(e?.message ?? e) }; } }, [mod, fn, data]);
  return { page, call, errs };
}
const A = await person("ana"), B = await person("ben"), C = await person("cal");
const code = (await A.call("/src/lib/friend-requests.ts", "newFriendInvite")).ok.code; await B.call("/src/lib/friends.ts", "acceptFriend", { code });
const bId = (await A.call("/src/lib/friends.ts", "listFriends")).ok[0].id;
const aId = (await B.call("/src/lib/friends.ts", "listFriends")).ok[0].id;
const K = "/src/lib/explorer-checkin.ts";
const bensChat = async () => ((await B.call("/src/lib/messages.ts", "listThread", { thread: { kind: "friend", id: aId } })).ok ?? []).filter((m) => m.kind === "here").map((m) => m.here?.label ?? "");

// Ana opens Bodie (Place finder › California › Ghost towns › Bodie › On the map).
const page = A.page;
await page.evaluate(async () => (await import("/src/lib/boards.ts")).createBoard({ data: { kind: "finder", title: "Bodie run" } }));
await page.locator('nav[aria-label="Main"]').getByRole("button", { name: /^Boards/ }).click(); await page.waitForTimeout(1500);
const boards = page.getByRole("dialog", { name: "Boards" });
await boards.getByRole("button", { name: /Bodie run/ }).first().click(); await page.waitForTimeout(2500);
await boards.getByRole("button", { name: /^Where:/ }).click(); await page.waitForTimeout(400);
await page.getByRole("option", { name: /^California/ }).click(); await page.waitForTimeout(800);
await boards.getByRole("button", { name: /^Kind of place:/ }).click(); await page.waitForTimeout(400);
await page.getByRole("option", { name: /^Ghost towns/ }).click(); await page.waitForTimeout(1500);
await boards.getByLabel("Search by name").fill("Bodie"); await page.waitForTimeout(1200);
const row = boards.getByRole("list", { name: "What it found" }).getByRole("listitem").filter({ hasText: "Bodie" }).first();
await row.getByRole("button").first().click(); await page.waitForTimeout(800);
await row.getByRole("button", { name: "On the map" }).click(); await page.waitForTimeout(3000);
const panel = page.getByTestId("checkin-panel").first();
await panel.waitFor({ timeout: 10000 }).catch(() => {});

// ---- Check in
await panel.getByRole("button", { name: "Going in? Check in with a friend" }).click(); await page.waitForTimeout(1200);
check("the check-in: Ben's there to pick (picked, the only friend), and how long", (await panel.getByRole("button", { name: "ben", pressed: true }).count()) === 1 && (await panel.getByRole("button", { name: "1 hour", pressed: true }).count()) === 1);
await panel.getByRole("button", { name: /^Check in: out by/ }).click(); await page.waitForTimeout(2500);
const banner = page.getByTestId("checkin-banner");
let text = await banner.innerText().catch(() => "");
check("checked in: a banner over the map, out by when, and Ben hears if not", /Checked in at Bodie: out by \d{1,2}:\d\d [AP]M \(in (59|60) min\)/.test(text) && /ben hears if you don't check out/.test(text), text);
let chat = await bensChat();
check("Ben gets a note in their chat: where she's exploring, and when she'll be out", chat.some((l) => /^🧭 Exploring Bodie\. Back out by \d{1,2}:\d\d [AP]M\./.test(l)), chat);
check("one check-in at a time", /checked in at Bodie/.test((await A.call(K, "startCheckin", { friendId: bId, placeName: "Rhyolite", lat: 36.9, lon: -116.8, minutes: 60, zone: "America/Los_Angeles" })).err ?? ""));
check("friends only", /only check in with a friend/.test((await C.call(K, "startCheckin", { friendId: aId, placeName: "Bodie", lat: 38.2, lon: -119, minutes: 60, zone: "America/Los_Angeles" })).err ?? ""));

// ---- More time
await banner.getByRole("button", { name: "+30 min" }).click(); await page.waitForTimeout(2000);
text = await banner.innerText();
check("+30 min: an hour and a half now", /in 1 h (29|30) min/.test(text), text);
chat = await bensChat();
check("…and Ben hears the new time", chat.some((l) => /^⏱️ Staying longer at Bodie\. New time to be out: /.test(l)), chat);

// ---- Overdue
await A.call(K, "pingCheckin", { lat: 38.2125, lon: -119.0135 });
const swept = (await A.call(K, "devOverdue")).ok;
check("overdue: the sweep tells her friend (once)", swept?.told === 1, swept);
chat = await bensChat();
const warn = chat.find((l) => l.startsWith("⚠️"));
check("Ben gets the warning: who, where, when she was due, where her phone was last, call 911", /^⚠️ ana hasn't checked out of Bodie\. They were due back at \d{1,2}:\d\d [AP]M\. This is where their phone was \d+ min ago\. Try calling them\. If you can't reach them, call 911\.$/.test(warn ?? ""), warn);
const warnMsg = ((await B.call("/src/lib/messages.ts", "listThread", { thread: { kind: "friend", id: aId } })).ok ?? []).find((m) => m.kind === "here" && m.here?.label?.startsWith("⚠️"));
check("…as a location card at her last spot", Math.abs((warnMsg?.here?.lat ?? 0) - 38.2125) < 0.001 && Math.abs((warnMsg?.here?.lon ?? 0) + 119.0135) < 0.001, warnMsg?.here);
check("…only once", (await A.call(K, "devOverdue")).ok?.told === 0);
await page.evaluate(async () => { const { useCheckin } = await import("/src/components/explorer-checkin.tsx"); await useCheckin.getState().refresh(); }); await page.waitForTimeout(800);
text = await banner.innerText();
check("her banner: overdue, and ben has been told", /You're overdue at Bodie\./.test(text) && /ben has been told where your phone was last/.test(text), text);

// ---- Out, safe
await banner.getByRole("button", { name: "I'm out, safe" }).click(); await page.waitForTimeout(2000);
check("I'm out, safe: the banner goes", !(await banner.count()));
chat = await bensChat();
check("…and Ben hears she's fine", chat.some((l) => l === "✅ Back out of Bodie, safe. Sorry for the scare: I'm fine."), chat);

// ---- The map around it, for no signal
const save = page.getByTestId("save-area").first();
await save.getByRole("button", { name: /Save the map around here/ }).click();
await save.getByText(/The map around here is saved/).waitFor({ timeout: 60000 }).catch(() => {});
check("save the map around here: saved, a few miles at street level", /The map around here is saved/.test(await save.innerText()), await save.innerText());
const region = await page.evaluate(async () => (await import("/src/lib/offline-maps.ts")).useOfflineMaps.getState().regions.find((r) => r.abbr.startsWith("area:")));
check("…kept as its own saved map, down to street level", region?.label === "Bodie" && region.zoom >= 14 && region.tiles > 50, region && { label: region.label, zoom: region.zoom, tiles: region.tiles });
check("no page errors", !A.errs.length && !B.errs.length, [...A.errs, ...B.errs]);
await browser.close();
console.log(fails ? `${fails} FAILED` : "ALL PASS");
process.exit(fails ? 1 : 0);
