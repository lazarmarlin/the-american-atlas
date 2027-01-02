import { chromium } from "playwright";
const BASE = "http://127.0.0.1:8080";
const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH || undefined, args: ["--use-gl=swiftshader","--enable-webgl","--ignore-gpu-blocklist"] });
const stamp = Date.now().toString(36);
const check = (l, c, x) => console.log((c ? "PASS " : "FAIL ") + l, c ? "" : JSON.stringify(x ?? "").slice(0, 400));
async function person(tag, geo) {
  const ctx = await browser.newContext({ viewport: { width: 360, height: 780 }, permissions: ["geolocation"], geolocation: geo });
  await ctx.route(/openfreemap/, (r) => r.fulfill({ contentType: "application/json", body: JSON.stringify({ version: 8, sources: {}, layers: [] }) }));
  const page = await ctx.newPage(); const errs = []; page.on("console", (m) => { if (m.text().startsWith("[[")) console.log("feat", m.text().slice(0, 400)); }); page.on("pageerror", (e) => errs.push(e.message));
  await page.goto(BASE + "/"); await page.waitForTimeout(4500);
  await page.evaluate(async (email) => fetch("/api/auth/sign-up/email", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ email, password: "correct-horse-9", name: email.split("-")[0] }) }), `${tag}-${stamp}@test.dev`);
  await page.goto(BASE + "/"); await page.waitForTimeout(3500);
  await page.getByRole("button", { name: "Skip" }).click().catch(() => {});
  const call = (mod, fn, data) => page.evaluate(async ([mod, fn, data]) => { try { const m = await import(mod); return { ok: await m[fn](data === undefined ? undefined : { data }) }; } catch (e) { return { err: String(e?.message ?? e) }; } }, [mod, fn, data]);
  const back = () => page.evaluate(async () => { const { hideCoveringSheet } = await import("/src/lib/sheet-back.ts"); return hideCoveringSheet() ? "closed" : "EXIT"; }).then(async (r) => { await page.waitForTimeout(800); return r; });
  const tab = async (label) => { await page.evaluate((label) => [...document.querySelectorAll("button")].find((b) => b.textContent?.trim().startsWith(label) && b.getAttribute("aria-pressed") !== null)?.click(), label); await page.waitForTimeout(900); };
  return { page, call, back, tab, errs, ctx };
}
const A = await person("lazar", { latitude: 38.88, longitude: -99.3 }), B = await person("taylor", { latitude: 38.88, longitude: -98.9 });
const code = (await A.call("/src/lib/friend-requests.ts", "newFriendInvite")).ok.code; await B.call("/src/lib/friends.ts", "acceptFriend", { code });
const tId = (await A.call("/src/lib/friends.ts", "listFriends")).ok[0].id;
const g = (await A.call("/src/lib/chat-groups.ts", "createGroup", { name: "Kansas loop", members: [tId] })).ok;
const gid = g?.id ?? (await A.call("/src/lib/chat-groups.ts", "listGroups")).ok[0].id;
const p = A.page;

// --- A starts a trip from the Trips tab and drives along I-70 (fixes pushed like the phone does)
await A.tab("Trips"); await p.getByRole("button", { name: "Move the menu up" }).click().catch(() => {}); await p.waitForTimeout(400);
await p.getByRole("button", { name: "Start a trip" }).click(); await p.getByPlaceholder("Lake Superior loop").fill("I-70 run"); await p.getByRole("button", { name: "Start", exact: true }).click();
await p.waitForTimeout(3000);
await p.waitForFunction(() => typeof window.atlasPushFixes === "function", null, { timeout: 20000 });
console.log("state before drive", await p.evaluate(async () => (await import("/src/lib/atlas-store.ts")).useAtlas.getState().stateAbbr));
const t0 = Date.now() - 90 * 60000;
const fixes = []; for (let i = 0; i <= 60; i++) fixes.push({ lat: 38.88, lon: -99.6 + i * 0.0125, t: t0 + i * 60000 }); // ~40 miles east
await p.evaluate((fx) => window.atlasPushFixes(fx), fixes);
await p.waitForTimeout(20000);
const trips = (await A.call("/src/lib/trips.ts", "listTrips")).ok;
const trip = trips.find((t) => t.name === "I-70 run");
check("trip is recording with a start time", trip?.recording && trip.startedAt > 0, { recording: trip?.recording, startedAt: trip?.startedAt });

check("places passed went on the trip", trip?.stops.length > 0, trip?.stops);
await p.screenshot({ path: "tests/browser/.run/sc/a0-before-end.png" });
await p.getByRole("button", { name: "End trip" }).first().click(); await p.waitForTimeout(4000);
check("ending the trip opens its recap", await p.getByRole("dialog", { name: "I-70 run recap" }).count() === 1);
const stats = await p.getByRole("dialog", { name: "I-70 run recap" }).innerText();
const miles = Number((stats.match(/([\d,]+)\s*miles/i) ?? [])[1]?.replace(/,/g, ""));
check("recap has the miles driven (about 42)", miles >= 35 && miles <= 50, stats.slice(0, 300));
const nPaths = await p.locator('svg[aria-label="Map of the trip"] path').count();
check("recap has new places and a drawing", /new place/i.test(stats) && nPaths > 1, { nPaths });
await p.screenshot({ path: "tests/browser/.run/sc/a1-recap.png" });
// send to the trip chat
await p.getByRole("button", { name: "Send to a chat" }).click(); await p.waitForTimeout(1200);
await p.getByRole("button", { name: /Kansas loop/ }).first().click(); await p.getByRole("button", { name: /^Send( to \d+)?$/ }).click(); await p.waitForTimeout(300);
const sentNote = await p.getByText("Sent to Kansas loop.").count();
await p.waitForTimeout(1500);
const inGroup = (await A.call("/src/lib/messages.ts", "listThread", { thread: { kind: "group", id: g.id } })).ok ?? [];
check("sent (and the sheet closes itself)", sentNote === 1 && inGroup.some((m) => m.kind === "trip") && !(await p.getByRole("dialog", { name: "Send the recap" }).count()), { sentNote, kinds: inGroup.map((m) => m.kind) });
// show on the map
console.log("state before show", await p.evaluate(async () => (await import("/src/lib/atlas-store.ts")).useAtlas.getState().stateAbbr));
await p.getByRole("button", { name: "Show on the map" }).click();
for (let i = 0; i < 8; i++) { await p.waitForTimeout(250); console.log("cam", JSON.stringify(await p.evaluate(async () => { const { useAtlas } = await import("/src/lib/atlas-store.ts"); const m = window.__atlasMap; return [m.getZoom().toFixed(2), m.getCenter().lat.toFixed(2), m.getCenter().lng.toFixed(2), useAtlas.getState().stateAbbr, useAtlas.getState().selected]; }))); }
const routeOn = await p.evaluate(() => { const m = window.__atlasMap; return { f: m.getSource("trip-routes")?.serialize().data?.features?.length ?? 0, z: m.getZoom(), c: m.getCenter() }; });
check("route drawn on the map and in view", routeOn.f > 1 && Math.abs(routeOn.c.lat - 38.88) < 1, routeOn);
await p.screenshot({ path: "tests/browser/.run/sc/a2-route.png" });
await p.getByRole("button", { name: /I-70 run · Hide/ }).click(); await p.waitForTimeout(600);
check("Hide clears it", await p.evaluate(() => window.__atlasMap.getSource("trip-routes").serialize().data.features.length) === 0);
// B sees the recap in the chat
const bThread = (await B.call("/src/lib/messages.ts", "listThread", { thread: { kind: "group", id: gid } })).ok;
const card = bThread.find((m) => m.kind === "trip");
check("B gets the trip card in the chat", card?.trip?.name === "I-70 run" && card.trip.miles > 30 && card.trip.lines.length > 0, card);
const bp = B.page;
await B.tab("Friends"); await bp.getByRole("button", { name: "Move the menu up" }).click().catch(() => {}); await bp.waitForTimeout(500);
await bp.getByRole("button", { name: /Kansas loop/ }).click(); await bp.waitForTimeout(2500);
check("trip card renders in B's chat", await bp.getByText("I-70 run").count() > 0 && await bp.locator('[role=dialog] svg[aria-label="Map of the trip"]').count() === 1);
await bp.screenshot({ path: "tests/browser/.run/sc/a3-chat-card.png" });
// --- Shared trip: B starts one from the chat menu, A joins
await bp.getByRole("button", { name: "More" }).click(); await bp.waitForTimeout(400);
await bp.getByRole("button", { name: "Start a shared trip" }).click(); await bp.waitForTimeout(3500);
const bTrips = (await B.call("/src/lib/trips.ts", "listTrips")).ok;
check("B's shared trip is recording, tied to the chat", bTrips.some((t) => t.recording && t.groupId === gid), bTrips);
await bp.waitForFunction(() => typeof window.atlasPushFixes === "function", null, { timeout: 20000 });
const fb = []; for (let i = 0; i <= 50; i++) fb.push({ lat: 38.5 + i * 0.008, lon: -98.2, t: Date.now() - (50 - i) * 60000 });
await bp.evaluate((fx) => window.atlasPushFixes(fx), fb); await bp.waitForTimeout(15000);
await B.call("/src/lib/trip-track.ts", "flushTripTrack");
// A joins
await A.tab("Friends"); await p.waitForTimeout(600);
await p.getByRole("button", { name: /Kansas loop/ }).click(); await p.waitForTimeout(2500);
const noteA = await p.getByRole("dialog", { name: "Chat with Kansas loop" }).innerText();
check("A sees the shared trip note", /Shared trip: taylor/.test(noteA), noteA.slice(0, 300));
await p.getByRole("button", { name: "More" }).click(); await p.waitForTimeout(400);
check("A is offered Join", await p.getByRole("button", { name: "Join the shared trip" }).count() === 1);
await p.getByRole("button", { name: "Join the shared trip" }).click(); await p.waitForTimeout(3500);
const fa = []; for (let i = 0; i <= 50; i++) fa.push({ lat: 39.0, lon: -97.9 + i * 0.01, t: Date.now() - (50 - i) * 30000 });
await p.evaluate((fx) => window.atlasPushFixes(fx), fa); await p.waitForTimeout(15000);
await A.call("/src/lib/trip-track.ts", "flushTripTrack");
const shared = (await A.call("/src/lib/trips.ts", "sharedTrip", gid)).ok;
check("shared trip has both travelers with routes", shared?.length === 2 && shared.every((t) => t.track.length > 5), shared?.map((t) => [t.name, t.track.length, t.stops.length]));
await p.getByRole("button", { name: "More" }).click(); await p.waitForTimeout(400);
check("A's menu now offers to end their part", await p.getByRole("button", { name: "End my part of the shared trip" }).count() === 1);
await p.getByRole("button", { name: "See everyone's routes" }).click(); await p.waitForTimeout(2500);
await p.waitForTimeout(1000); const both = await p.evaluate(() => { const fs = window.__atlasMap.getSource("trip-routes").serialize().data.features; console.log(JSON.stringify(fs.map((f) => [f.geometry.type, f.properties.color]))); return [...new Set(fs.map((f) => f.properties.color))].length; });
check("everyone's routes on the map in two colors", both === 2, both);
await p.screenshot({ path: "tests/browser/.run/sc/a4-shared.png" });
check("no page errors", !A.errs.length && !B.errs.length, [...A.errs, ...B.errs]);
await browser.close();
