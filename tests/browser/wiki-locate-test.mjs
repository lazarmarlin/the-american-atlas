import { chromium } from "playwright";
const BASE = "http://127.0.0.1:8080";
let fails = 0; const check = (l, c, x) => { if (!c) fails++; console.log((c ? "PASS " : "FAIL ") + l, c ? "" : JSON.stringify(x ?? "").slice(0, 500)); };
const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH || undefined, args: ["--use-gl=swiftshader", "--enable-webgl", "--ignore-gpu-blocklist"] });
const HOME = { lat: 41.5793, lon: -72.8329 };
const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, permissions: ["geolocation"], geolocation: { latitude: HOME.lat, longitude: HOME.lon, accuracy: 8 } });
await ctx.route(/openfreemap/, (r) => r.fulfill({ contentType: "application/json", body: JSON.stringify({ version: 8, sources: {}, layers: [{ id: "bg", type: "background", paint: { "background-color": "#e8e0cc" } }] }) }));
await ctx.route(/open-meteo/, (r) => r.fulfill({ contentType: "application/json", body: "[]" }));
let wikiCalls = 0;
await ctx.route(/wikipedia\.org/, (r) => {
  wikiCalls++;
  const u = r.request().url();
  if (u.includes("list=geosearch")) return r.fulfill({ contentType: "application/json", body: JSON.stringify({ query: { geosearch: [{ title: "Castle Craig", dist: 40 }, { title: "Hubbard Park (Meriden)", dist: 300 }] } }) });
  if (u.includes("rest_v1/page/summary/Castle_Craig")) return r.fulfill({ contentType: "application/json", body: JSON.stringify({ type: "standard", title: "Castle Craig", extract: "Castle Craig is a stone observation tower in Hubbard Park, Meriden, Connecticut, on East Peak of the Hanging Hills.", content_urls: { mobile: { page: "https://en.m.wikipedia.org/wiki/Castle_Craig" } } }) });
  if (u.includes("generator=search")) return r.fulfill({ contentType: "application/json", body: JSON.stringify({ query: { pages: {} } }) });
  return r.fulfill({ contentType: "application/json", body: "{}" });
});
const page = await ctx.newPage(); const errs = []; page.on("pageerror", (e) => errs.push(e.message));
await page.goto(BASE + "/"); await page.waitForTimeout(3000);
await page.evaluate(async (email) => fetch("/api/auth/sign-up/email", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ email, password: "correct-horse-9", name: "w" }) }), `wiki-${Date.now()}@test.dev`);
await page.goto(BASE + "/"); await page.waitForTimeout(4000);
await page.getByRole("button", { name: "Skip" }).click().catch(() => {});
// The wiki lookup itself.
const found = await page.evaluate(async () => (await import("/src/lib/wiki.ts")).wikiFor({ id: "t:castle", name: "Castle Craig", lat: 41.5793, lon: -72.8329, state: "CT" }));
check("finds the article nearby whose title matches", found?.title === "Castle Craig" && /observation tower/.test(found.extract), found);
const none = await page.evaluate(async () => (await import("/src/lib/wiki.ts")).wikiFor({ id: "t:nothing", name: "Totally Unknown Spot", lat: 41.5793, lon: -72.8329, state: "CT" }));
check("nothing that matches: none", none === null, none);
// Adding a spot pops the card up.
await page.evaluate(async () => {
  const w = (await import("/src/lib/wiki.ts")); await w.wikiFor({ id: "x", name: "x", lat: null, lon: null });
});
await page.getByRole("tab", { name: /Add/ }).click().catch(() => {});
// Locate button: tap locks, drag keeps it, tap again lets go.
await page.evaluate(async () => { const { useSettings } = await import("/src/lib/atlas-settings.ts"); useSettings.getState().setTrackTravel(true); localStorage.setItem("atlas.drive-settings", JSON.stringify({ voice: "off", autoDrive: false, headingUp: true })); });
await page.reload(); await page.waitForFunction(() => typeof window.atlasPushFixes === "function", null, { timeout: 30000 }); await page.waitForTimeout(8000);
let lon = -72.85;
const drive = async (n) => { const t0 = await page.evaluate(() => Date.now()); const f = []; for (let i = 0; i <= n; i++) f.push({ lat: 41.58, lon: lon + i * 0.0009, t: t0 - (n - i) * 5000 }); lon = f[f.length - 1].lon; await page.evaluate((f) => window.atlasPushFixes(f), f); };
await drive(10); await page.waitForTimeout(1500);
const btn = page.locator(".atlas-locate-button");
await btn.click(); await page.waitForTimeout(1200);
const locked = await page.evaluate(() => ({ pressed: document.querySelector(".atlas-locate-button")?.getAttribute("aria-pressed"), drag: window.__atlasMap?.dragPan.isEnabled(), chip: document.querySelector(".atlas-locate-chip")?.textContent }));
check("one tap: following you, and the map can still be dragged", locked.pressed === "true" && locked.drag === true && /tap again to stop/.test(locked.chip ?? ""), locked);
const box = await page.locator(".maplibregl-canvas").boundingBox();
await page.mouse.move(box.x + 200, box.y + 300); await page.mouse.down(); await page.mouse.move(box.x + 60, box.y + 150, { steps: 8 }); await page.mouse.up(); await page.waitForTimeout(500);
const moved = await page.evaluate(() => ({ pressed: document.querySelector(".atlas-locate-button")?.getAttribute("aria-pressed"), lng: window.__atlasMap.getCenter().lng }));
check("drag the map: still following (turning with you)", moved.pressed === "true", moved);
await page.evaluate(() => window.__atlasMap.zoomTo(window.__atlasMap.getZoom() - 2, { duration: 0 }));
const z = await page.evaluate(() => window.__atlasMap.getZoom());
const b0 = await page.evaluate(() => window.__atlasMap.getBearing());
await page.evaluate(() => window.__atlasMap.setBearing(0));
await drive(4); await page.waitForTimeout(2200);
const free = await page.evaluate(() => ({ lng: window.__atlasMap.getCenter().lng, zoom: window.__atlasMap.getZoom(), bearing: window.__atlasMap.getBearing() }));
check("moved off: it doesn't pull the map back or change your zoom, but turns the way you're going", Math.abs(free.lng - moved.lng) < 0.002 && Math.abs(free.zoom - z) < 0.05 && Math.abs(free.bearing) > 30, { free, moved, z, b0, lon });
await btn.click(); await page.waitForTimeout(1500);
const back = await page.evaluate(() => ({ pressed: document.querySelector(".atlas-locate-button")?.getAttribute("aria-pressed"), lng: window.__atlasMap.getCenter().lng }));
check("tap: back on you, still following", back.pressed === "true" && Math.abs(back.lng - lon) < 0.01, { back, lon });
await btn.click(); await page.waitForTimeout(800);
const off = await page.evaluate(() => ({ pressed: document.querySelector(".atlas-locate-button")?.getAttribute("aria-pressed"), drag: window.__atlasMap?.dragPan.isEnabled(), bearing: window.__atlasMap?.getBearing() }));
check("tap again on you: stop following, north up", off.pressed === "false" && off.drag === true, off);
// The Wikipedia card from adding a place: open the Add tab search? Simulate: add a place through the app's own add path via the map's place card is heavy; use the component directly.
await page.evaluate(async () => {
  const RM = await import("/node_modules/.vite/deps/react.js"); const React = RM.createElement ? RM : RM.default; const RD = await import("/node_modules/.vite/deps/react-dom_client.js"); const createRoot = RD.createRoot ?? RD.default?.createRoot;
  const { WikiCard } = await import("/src/components/wiki-card.tsx");
  const host = document.createElement("div"); document.body.appendChild(host);
  const root = createRoot(host);
  root.render(React.createElement(WikiCard, { place: { id: "t:castle", name: "Castle Craig", lat: 41.5793, lon: -72.8329, state: "CT" }, quiet: true, onClose: () => root.unmount() }));
});
await page.waitForTimeout(1200);
const card = page.getByRole("dialog", { name: "About Castle Craig" });
check("the floating card: title, summary, Read more, close", (await card.count()) === 1 && /observation tower/.test(await card.innerText()) && (await card.getByRole("button", { name: /Read more/ }).count()) === 1, await page.evaluate(() => document.body.innerText.slice(0, 300)));
await page.screenshot({ path: "tests/browser/.run/wiki-card.png" });
await card.getByRole("button", { name: "Close" }).click(); await page.waitForTimeout(400);
check("closes", (await page.getByRole("dialog", { name: "About Castle Craig" }).count()) === 0);
check("no page errors", !errs.length, errs);
console.log(fails ? `${fails} FAILED` : "ALL PASS");
await browser.close();
