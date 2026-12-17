// Google Photos (here a stand-in, gphotos-mock.mjs): connect, pick in "Google's" picker, and the picks
// land in the photo review. Google strips the location, so a photo taken while your trail was
// recording is placed from it, one taken during a recorded trip from the trip's route, and the rest
// you place yourself.
import { chromium } from "playwright";
const BASE = "http://127.0.0.1:8080";
const MOCK = "http://127.0.0.1:8093";
let fails = 0; const check = (l, c, x) => { if (!c) fails++; console.log((c ? "PASS " : "FAIL ") + l, c ? "" : JSON.stringify(x ?? "").slice(0, 600)); };
const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH || undefined, args: ["--use-gl=swiftshader", "--enable-webgl", "--ignore-gpu-blocklist", "--disable-dev-shm-usage"] });
const ctx = await browser.newContext({ viewport: { width: 380, height: 820 }, timezoneId: "America/Chicago" });
await ctx.route(/openfreemap/, (r) => r.fulfill({ contentType: "application/json", body: JSON.stringify({ version: 8, sources: {}, layers: [] }) }));
const p = await ctx.newPage(); const errs = []; p.on("pageerror", (e) => errs.push(e.message));
await p.goto(BASE + "/");
const email = `gp-${Date.now().toString(36)}@test.dev`;
await p.evaluate(async (email) => fetch("/api/auth/sign-up/email", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ email, password: "correct-horse-9", name: "Gia" }) }), email);
await p.goto(BASE + "/"); await p.waitForTimeout(2500);
const call = (mod, fn, data) => p.evaluate(async ([mod, fn, data]) => { try { const m = await import(mod); return { ok: await m[fn](data === undefined ? undefined : { data }) }; } catch (e) { return { err: String(e?.message ?? e) }; } }, [mod, fn, data]);

// ---- Places, a trail on this phone, and a recorded trip
const v = { id: "v1", visitedOn: "2026-10-05", note: "", photo: "" };
await call("/src/lib/marks.ts", "saveMark", { id: "county:55001", name: "Adams County", category: "county", state: "WI", lat: 43.97, lon: -89.77, sys: "", paths: [], visits: [v] });
await call("/src/lib/marks.ts", "saveMark", { id: "county:17001", name: "Adams County", category: "county", state: "IL", lat: 39.99, lon: -91.19, sys: "", paths: [], visits: [v] });
const now = Date.now(); const min = 60_000;
const trip = (await call("/src/lib/trips.ts", "saveTrip", { name: "Down to Quincy" })).ok;
await call("/src/lib/trips.ts", "setTripRecording", { id: trip.id, on: true });
const tripPts = [[-91.2, 39.98, now - 6 * min], [-91.19, 39.99, now - 2 * min]];
check("a trip route uploaded", !!(await call("/src/lib/trips.ts", "appendTripTrack", { tripId: trip.id, points: tripPts })).ok);
await fetch(`${MOCK}/setup`, { method: "POST", body: JSON.stringify({ items: [
  { id: "trail-pic", createTime: new Date(now - 100 * min).toISOString() },
  { id: "trip-pic", createTime: new Date(now - 4 * min).toISOString() },
  { id: "old-pic", createTime: "2020-06-01T18:00:00Z" },
  { id: "a-video", createTime: new Date(now - 50 * min).toISOString(), type: "VIDEO" },
] }) });

// ---- The server on its own
const st0 = (await call("/src/lib/google-photos.ts", "googlePhotosStatus")).ok;
check("set up on the server, not connected yet", st0?.ready === true && st0.connected === false, st0);
const early = await call("/src/lib/google-photos.ts", "startGooglePick");
check("picking before connecting: asks to connect", /Connect Google Photos/.test(early.err ?? ""), early);

await p.reload();
await p.waitForFunction(() => !document.body.innerText.includes("Opening the atlas"), null, { timeout: 60000 }); await p.waitForTimeout(1500);
// The trail on this phone: along the road at Adams County, WI, 100 minutes ago.
await p.evaluate(async ([t]) => {
  const { useGhost } = await import("/src/lib/ghost-trail.ts");
  useGhost.setState({ live: [{ lat: 43.95, lon: -89.8, t: t - 104 * 60000 }, { lat: 43.97, lon: -89.77, t: t - 97 * 60000 }] });
}, [now]);
await p.mouse.click(186, 452); await p.waitForTimeout(500);
await p.evaluate(() => [...document.querySelectorAll("button")].find((b) => b.textContent?.trim() === "Photos")?.click());
await p.waitForTimeout(1000);
const gbtn = p.getByRole("button", { name: "Add from Google Photos" });
check("the Google Photos button", (await gbtn.count()) === 1, (await p.locator("body").innerText()).slice(0, 600));

// ---- Connect (Google's page opens in a new tab and says so when done), then the picker opens by itself
const tabs = [];
ctx.on("page", (tab) => tabs.push(tab));
await gbtn.click();
await p.getByRole("dialog", { name: "Review photos" }).waitFor({ timeout: 45000 }).catch(() => {});
await p.waitForTimeout(800);
const connectTab = tabs[0];
check("Google's page opened in a new tab, which said connected", !!connectTab && (/Google Photos connected/.test(await connectTab.content().catch(() => "")) || connectTab.isClosed()), tabs.map((t) => t.url()));
const st1 = (await call("/src/lib/google-photos.ts", "googlePhotosStatus")).ok;
check("…now connected", st1?.connected === true, st1);
check("…the picker opened next, closing itself when done (autoclose)", tabs.some((t) => /\/pick\/s-\d+\/autoclose$/.test(t.url())), tabs.map((t) => t.url()));

if (process.env.DEBUG) { console.log("BODY", (await p.locator("body").innerText()).slice(-900).replace(/\n/g, " | ")); console.log("LOG", JSON.stringify((await (await fetch(`${MOCK}/log`)).json()).log.slice(-15))); }
const review = p.getByRole("dialog", { name: "Review photos" });
const text = await review.innerText().catch(() => "");
check("the review: the trail photo at Adams County, WI", /Adams County, WI/.test(text), text);
check("…the trip photo at Adams County, IL", /Adams County, IL/.test(text), text);
check("…one (no trail then) to place yourself", (await review.getByRole("button", { name: "Pick a place", exact: true }).count()) === 1, text);
check("…the video left out (three photos)", (await review.locator("img").count()) >= 3, await review.locator("img").count());
await p.screenshot({ path: "tests/browser/.run/sc/google-photos-review.png" });
// Place the last one by hand.
await review.getByRole("button", { name: "Pick a place", exact: true }).click();
await p.getByRole("dialog", { name: "Pick a place" }).getByPlaceholder("Search places you've added").fill("adams wi");
await p.getByRole("dialog", { name: "Pick a place" }).getByRole("button", { name: /Adams County, WI/ }).click();
await p.waitForTimeout(400);
await review.getByRole("button", { name: /^Add all/ }).click();
await p.getByText(/Added 3 photos/).first().waitFor({ timeout: 60000 }).catch(() => {});
const list = (await call("/src/lib/photos.ts", "listPhotos")).ok ?? [];
check("three photos saved, at the right places", list.length === 3 && list.filter((x) => x.poiId === "county:55001").length === 2 && list.filter((x) => x.poiId === "county:17001").length === 1, list.map((x) => x.poiId));
const old = list.find((x) => x.takenAt === Date.parse("2020-06-01T18:00:00Z"));
check("…with when they were taken, from Google", !!old, list.map((x) => x.takenAt));
const log = await (await fetch(`${MOCK}/log`)).json();
check("the pick is let go afterwards", log.sessions.at(-1)?.[1].deleted === true, log.sessions);
check("photos fetched at app size", log.log.some((l) => /\/media\/trail-pic=w1440-h1440$/.test(l)), log.log.slice(-12));

// ---- Only Google's own photo addresses are fetched
const foreign = await call("/src/lib/google-photos.ts", "googlePhotoData", { baseUrl: "https://example.com/x" });
check("someone else's address: refused", /isn't a Google Photos photo/.test(foreign.err ?? ""), foreign);

// ---- Disconnect
await call("/src/lib/google-photos.ts", "disconnectGooglePhotos");
const st2 = (await call("/src/lib/google-photos.ts", "googlePhotosStatus")).ok;
check("disconnected", st2?.connected === false, st2);
check("no page errors", !errs.length, errs);
await browser.close();
if (fails) { console.log(`${fails} FAILED`); process.exitCode = 1; } else console.log("ALL PASS");
