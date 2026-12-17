// Explorer mode's abandoned buildings (OpenStreetMap, looked up an area at a time): zoomed in on
// Youngstown, closed schools and churches come up on the map with their access ring; tap one for its
// card (what it was, check access, how far); save it and report on it (the server finds it again).
import http from "node:http";
import { chromium } from "playwright";
const BASE = "http://127.0.0.1:8080";
let fails = 0; const check = (l, c, x) => { if (!c) fails++; console.log((c ? "PASS " : "FAIL ") + l, c ? "" : JSON.stringify(x ?? "").slice(0, 600)); };
const HERE = { latitude: 41.0998, longitude: -80.6495 };

// A stand-in Overpass: a few of Youngstown's empty buildings in whatever box is asked for.
let asks = 0;
const osm = http.createServer((req, res) => {
  let body = ""; req.on("data", (c) => (body += c)); req.on("end", () => {
    const q = decodeURIComponent(new URLSearchParams(body).get("data") ?? "");
    const m = /bbox:([-\d.]+),([-\d.]+),([-\d.]+),([-\d.]+)/.exec(q);
    const [s, w, n, e] = m ? m.slice(1).map(Number) : [0, 0, 0, 0];
    const els = [];
    if (/disused:amenity/.test(q)) {
      asks++;
      const inBox = (lat, lon) => lat >= s && lat <= n && lon >= w && lon <= e;
      const all = [
        { type: "way", id: 501, center: { lat: 41.1101, lon: -80.6602 }, tags: { "disused:amenity": "school", name: "North Side School", building: "school" } },
        { type: "way", id: 502, center: { lat: 41.0921, lon: -80.6551 }, tags: { "disused:amenity": "place_of_worship", name: "Saint Casimirs Church", access: "private" } },
        { type: "way", id: 503, center: { lat: 41.0812, lon: -80.6301 }, tags: { "disused:industrial": "steelworks", name: "Brier Hill Works" } },
        { type: "way", id: 504, center: { lat: 41.1001, lon: -80.6431 }, tags: { "abandoned:highway": "residential", name: "Campbell Street" } },
        { type: "node", id: 505, lat: 41.1002, lon: -80.6432, tags: { "disused:shop": "department_store", name: "Strouss" } },
      ];
      for (const el of all) if (inBox(el.center?.lat ?? el.lat, el.center?.lon ?? el.lon)) els.push(el);
    }
    res.setHeader("content-type", "application/json"); res.end(JSON.stringify({ elements: els }));
  });
});
await new Promise((r) => osm.listen(8099, "127.0.0.1", r));

const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH || undefined, args: ["--disable-dev-shm-usage"] });
const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, geolocation: HERE, permissions: ["geolocation"] });
await ctx.route(/openfreemap/, (r) => r.fulfill({ contentType: "application/json", body: JSON.stringify({ version: 8, sources: {}, layers: [] }) }));
const page = await ctx.newPage(); const errs = []; page.on("pageerror", (e) => errs.push(e.message));
await page.goto(BASE + "/"); await page.waitForTimeout(3000);
await page.evaluate(async (email) => fetch("/api/auth/sign-up/email", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ email, password: "correct-horse-9", name: "Remy" }) }), `derelict-${Date.now()}@test.dev`);
await page.goto(BASE + "/"); await page.waitForTimeout(4000);
await page.getByRole("button", { name: "Skip" }).click().catch(() => {});
await page.evaluate(([lat, lon]) => localStorage.setItem("atlas.last-fix", JSON.stringify({ lat, lon, t: Date.now() })), [HERE.latitude, HERE.longitude]);
// A new account opens with You half up (the map's controls step aside): down to the map.
if (!(await page.getByRole("button", { name: "Explorer" }).isVisible().catch(() => false))) { await page.locator('nav[aria-label="Main"]').getByRole("button", { name: /^Map/ }).click(); await page.waitForTimeout(800); }
if (await page.getByRole("button", { name: "Filters" }).count()) await page.getByRole("button", { name: "Filters" }).click();
await page.getByRole("button", { name: "Explorer" }).click(); await page.waitForTimeout(3000);
await page.waitForFunction(() => window.__atlasMap?.loaded?.(), null, { timeout: 30000 }).catch(() => {});

// Zoomed out: none looked up.
check("zoomed out: no areas looked up", asks === 0, asks);
await page.evaluate(async ([lat, lon]) => { const map = window.__atlasMap; map.jumpTo({ center: [lon, lat], zoom: 12 }); await new Promise((r) => map.once("idle", r)); }, [HERE.latitude, HERE.longitude]);
await page.waitForTimeout(6000);
const feats = await page.evaluate(() => window.__atlasMap.querySourceFeatures("offer-places").filter((f) => f.properties.kind === "derelict").map((f) => [f.properties.id, f.properties.acc]));
const all = [...new Set(feats.map((f) => f[0]))];
// The stand-in's own (ids 501–505), on top of the ones shipped with the app (our OpenStreetMap copy).
const ids = all.filter((id) => /osm[wn]50\d$/.test(id));
check(`zoomed in on Youngstown: the shipped abandoned buildings are there (${all.length - ids.length})`, all.length - ids.length >= 20, all.length);
check(`…plus ones looked up live that the shipped list doesn't have (${ids.length})`, ids.length === 3, ids);
check("…each with its access ring (no private ones unless asked)", feats.filter((f) => ids.includes(f[0])).every((f) => f[1] === "check") && !ids.some((id) => id.endsWith("osmw502")), feats);
check("…not old streets", !ids.some((id) => /osmw504/.test(id)), ids);
await page.getByRole("group", { name: "Explorer key" }).locator("summary").click().catch(() => {}); await page.waitForTimeout(300);
check("…and the key counts them", /Plus 4 more found around here/.test(await page.getByRole("group", { name: "Explorer key" }).innerText().catch(() => "")), await page.getByRole("group", { name: "Explorer key" }).innerText().catch(() => ""));

await page.getByRole("group", { name: "Explorer key" }).locator("summary").click().catch(() => {}); await page.waitForTimeout(300);
// Tap one.
const pt = await page.evaluate(async () => {
  const map = window.__atlasMap;
  const box = map.getCanvas().getBoundingClientRect();
  map.jumpTo({ center: [-80.6602, 41.1101], zoom: 14 });
  await new Promise((r) => map.once("idle", r));
  map.panBy([0, map.project([-80.6602, 41.1101]).y - (320 - box.top)], { duration: 0 });
  await new Promise((r) => map.once("idle", r));
  const p = map.project([-80.6602, 41.1101]);
  return { x: box.left + p.x, y: box.top + p.y };
});
await page.waitForTimeout(1500);
await page.mouse.click(pt.x, pt.y); await page.waitForTimeout(2500);
check("tap it: North Side School's card", (await page.getByRole("heading", { name: "North Side School" }).count()) > 0);
await page.getByRole("button", { name: "Show the whole card" }).first().click().catch(() => {}); await page.waitForTimeout(1000);
const fit = await page.getByTestId("explorer-section").first().evaluate((el) => {
  let box = el.parentElement;
  while (box && getComputedStyle(box).overflowY !== "auto") box = box.parentElement;
  const sheet = el.closest(".app-sheet").getBoundingClientRect();
  if (!box) return { sheetTop: sheet.top, scroller: false };
  const before = box.scrollTop; box.scrollTop = 400; const moved = box.scrollTop - before; box.scrollTop = 0;
  return { sheetTop: Math.round(sheet.top), scroller: true, tall: box.scrollHeight > box.clientHeight, moved };
});
check("the whole card stays below the top of the screen, and scrolls", fit.sheetTop >= 40 && fit.scroller && fit.tall && fit.moved > 0, fit);
const card = page.getByTestId("place-card");
check("…a fade at the bottom while there's more, none at the top yet", (await page.getByTestId("card-fade-bottom").count()) === 1 && (await page.getByTestId("card-fade-top").count()) === 0);
const gap = await page.evaluate(() => { const f = document.querySelector("[data-testid=card-fade-bottom]").getBoundingClientRect(); const c = document.querySelector("[data-testid=place-card]").getBoundingClientRect(); return Math.round(c.bottom - f.bottom); });
check("…the bottom fade reaches the card's bottom edge (nothing crisp under it)", Math.abs(gap) <= 1, gap);
await card.evaluate((el) => el.scrollTo(0, 300)); await page.waitForTimeout(400);
const arrows = await page.getByTestId("card-arrows").evaluate((el) => { const a = el.getBoundingClientRect(); const c = el.closest("[data-testid=place-card]").getBoundingClientRect(); return { a: Math.round(a.top), c: Math.round(c.top) }; });
check("…scrolled: the arrows stay at the top, with a fade under them", Math.abs(arrows.a - arrows.c) <= 2 && (await page.getByTestId("card-fade-top").count()) === 1 && (await page.getByRole("button", { name: "Shrink the card" }).isVisible()), arrows);
await card.evaluate((el) => el.scrollTo(0, el.scrollHeight)); await page.waitForTimeout(400);
check("…at the very bottom: no bottom fade", (await page.getByTestId("card-fade-bottom").count()) === 0);
await card.evaluate((el) => el.scrollTo(0, 0)); await page.waitForTimeout(300);
await page.screenshot({ path: "tests/browser/.run/card-fades.png" });
const section = page.getByTestId("explorer-section").first();
const text = await section.innerText().catch(() => "");
check("…Check access, private property, a closed school, and how far", /Check access/.test(text) && /private property/.test(text) && /Closed school/.test(text) && /mi (north|northwest|west)[a-z]* of you|ft/.test(text), text.slice(0, 500));
const id = ids.find((x) => x.endsWith("osmw501"));
const saved = await page.evaluate(async (id) => { try { const r = await (await import("/src/lib/explorer-reports.ts")).addReport({ data: { placeId: id, state: "fenced", note: "" } }); return r.reports.filter((x) => x.mine).length; } catch (e) { return String(e.message ?? e); } }, id);
check("…the server knows it: a report on it goes in", saved === 1, saved);
await page.getByRole("button", { name: "Add to map" }).first().click(); await page.waitForTimeout(2500);
const mine = await page.evaluate(async () => { try { const m = await import("/src/lib/marks.ts"); const list = await m.listMarks(); return list.filter((x) => x.category === "derelict").map((x) => [x.name, x.points]); } catch (e) { return String(e.message ?? e); } });
check("…and it saves to your map, worth 10 points", Array.isArray(mine) && mine.some(([n, p]) => n === "North Side School" && p === 10), mine);
await page.screenshot({ path: "tests/browser/.run/derelict.png" });
check("no page errors", errs.length === 0, errs);
await browser.close(); osm.close();
console.log(fails ? `${fails} FAILED` : "ALL PASS");
process.exit(fails ? 1 : 0);
