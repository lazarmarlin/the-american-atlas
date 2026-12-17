// Trail cams and newspapers: phone-side logic and screens.
import { chromium } from "playwright";
const BASE = "http://127.0.0.1:8080";
let fails = 0; const check = (l, c, x) => { if (!c) fails++; console.log((c ? "PASS " : "FAIL ") + l, c ? "" : JSON.stringify(x ?? "").slice(0, 600)); };
const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH || undefined, args: ["--use-fake-device-for-media-stream", "--use-fake-ui-for-media-stream"] });
const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, permissions: ["camera"] });
await ctx.route(/nominatim/, (r) => r.fulfill({ contentType: "application/json", body: JSON.stringify({ address: { city: "Rhinelander" } }) }));
const page = await ctx.newPage(); const errs = []; page.on("pageerror", (e) => errs.push(e.message));
await page.goto(BASE + "/"); await page.waitForTimeout(3000);
const SETUP = `
  const c = await import("/src/lib/cryptids.ts"); const st = await import("/src/lib/hunt-states.ts");
  const spots = []; for (let i = 0; i < 300; i++) spots.push(["osm:n" + i, ["woods", "park", "water", "high", "graves", "library", "bridge", "ruins"][i % 8], "Spot " + i, 45.62 + (i % 15) * 0.002, -89.43 + Math.floor(i / 15) * 0.002]);
`;
// 1. Builds: one per store a day, an hour each, any number at once.
const r1 = await page.evaluate(async () => {
  const t = await import("/src/lib/trail-cams.ts");
  const a = await t.startBuild(["s1", "plaster-kit", "Ace Hardware", 45.63, -89.41]);
  const again = await t.startBuild(["s1", "plaster-kit", "Ace Hardware", 45.63, -89.41]);
  const b = await t.startBuild(["s2", "plaster-kit", "Menards", 45.64, -89.41]);
  let s = await t.loadCams();
  const before = { builds: s.builds.length, ready: s.ready };
  // An hour later (fake it: move the builds back).
  const idb = (await import("/src/lib/idb-kv.ts")).kvStore("trail-cams");
  const raw = await idb.get("state"); raw.builds = raw.builds.map((x) => ({ ...x, at: x.at - 3_600_001 }));
  await idb.put("state", raw);
  location.hash = "x";
  return { a, again, b, before, hw: t.isHardware(["s", "plaster-kit", "x", 0, 0]), notHw: t.isHardware(["s", "binoculars", "x", 0, 0]) };
});
check("start builds at two stores; a second at the same store today is refused", r1.a === null && /already started/.test(r1.again ?? "") && r1.b === null && r1.before.builds === 2 && r1.before.ready === 0, r1);
check("hardware stores are the plaster-kit places", r1.hw && !r1.notHw);
await page.reload(); await page.waitForTimeout(2500);
// 2. Place two cams: sightings planned from real spawns near it, over 3 days.
const r2 = await page.evaluate(async (SETUP) => {
  const run = new Function("return (async () => {" + SETUP + "return { c, st, spots }; })()");
  const { c, st, spots } = await run();
  const t = await import("/src/lib/trail-cams.ts");
  let s = await t.loadCams();
  const ready = s.ready;
  const cv = document.createElement("canvas"); cv.width = 720; cv.height = 960; const g = cv.getContext("2d"); g.fillStyle = "#4a6b3a"; g.fillRect(0, 0, 720, 960); g.fillStyle = "#2b2b1f"; g.fillRect(0, 600, 720, 360);
  const photo = cv.toDataURL("image/jpeg", 0.8);
  const cam = await t.placeCam({ lat: 45.635, lon: -89.42, photo, spots, preview: true });
  const cam2 = await t.placeCam({ lat: 30.0, lon: -100.0, photo, spots, preview: true });
  const none = await t.placeCam({ lat: 45.635, lon: -89.42, photo, spots, preview: true });
  s = await t.loadCams();
  // Every sighting is a creature really at a spot near the cam in that window.
  const near = spots.filter((p) => c.feetBetween(45.635, -89.42, p[3], p[4]) <= t.CAM_FEET);
  const real = cam.sightings.every((x) => c.spawnsFor(near, c.windowOf(x.at), st.huntStateOf, undefined, true, 1).some((sp) => sp.creature.id === x.kind && sp.spot[2] === x.spot));
  const gaps = cam.sightings.every((x, i) => i === 0 || x.at - cam.sightings[i - 1].at >= 6 * 3600_000);
  const span = cam.sightings.every((x) => x.at > cam.at && x.at <= cam.at + t.BATTERY_MS + 2 * 3600_000);
  return { ready, after: s.ready, out: s.cams.length, n: [cam.n, cam2.n], near: cam.near, count: cam.sightings.length, real, gaps, span, none, far: cam2.sightings.length, farKinds: cam2.sightings.map((x) => c.creatureById.get(x.kind)?.tier) };
}, SETUP);
check("two built cams are ready; placing uses them up; a third has none to place", r2.ready === 2 && r2.after === 0 && r2.out === 2 && /don't have a trail cam/.test(r2.none), r2);
check("cam 1 is by the nearest spot and numbered", r2.n[0] === 1 && r2.n[1] === 2 && /^Spot /.test(r2.near), r2);
check("its sightings: a few over 3 days, real spawns at spots near it, 6+ hours apart", r2.count >= 1 && r2.count <= 12 && r2.real && r2.gaps && r2.span, r2);
check("a cam with no spots near: now and then a common creature", r2.farKinds.every((k) => k === "common"), r2);
// 3. A sighting's photo: night vision or grey, blurry, stamped.
const r3 = await page.evaluate(async () => {
  const t = await import("/src/lib/trail-cams.ts");
  const s = await t.loadCams();
  const cam = s.cams.find((x) => x.n === 1);
  const day = { at: Date.UTC(2026, 10, 29, 18, 0), kind: cam.sightings[0].kind, spot: "x" }; // noon in WI
  const night = { at: Date.UTC(2026, 10, 30, 8, 0), kind: cam.sightings[0].kind, spot: "x" }; // 2am in WI
  const a = await t.drawSighting(cam, day); const b = await t.drawSighting(cam, night);
  const tint = async (url) => { const img = new Image(); img.src = url; await img.decode(); const cv = document.createElement("canvas"); cv.width = 64; cv.height = 64; const g = cv.getContext("2d"); g.drawImage(img, 0, 0, 64, 64); const d = g.getImageData(0, 0, 64, 64).data; let r = 0, gr = 0, bl = 0; for (let i = 0; i < d.length; i += 4) { r += d[i]; gr += d[i + 1]; bl += d[i + 2]; } return { r, g: gr, b: bl }; };
  window.__day = a; window.__night = b;
  return { day: await tint(a), night: await tint(b), nightAt: t.nightAt(night.at, cam.lon), dayAt: t.nightAt(day.at, cam.lon) };
});
check("night shot is green (night vision), day shot is grey", r3.nightAt && !r3.dayAt && r3.night.g > r3.night.r * 1.3 && Math.abs(r3.day.r - r3.day.g) < r3.day.g * 0.12, r3);
await page.evaluate(() => { const w = window.open(); }).catch(() => {});
for (const k of ["day", "night"]) { const url = await page.evaluate((k) => window["__" + k], k); const p2 = await ctx.newPage(); await p2.setContent(`<body style="margin:0;background:#000"><img src="${url}" style="width:390px"></body>`); await p2.screenshot({ path: `tests/browser/.run/cam/trail-${k}.png` }); await p2.close(); }
// 4. Newspapers: the first one now, true to the spawns, and the next written ahead.
const r4 = await page.evaluate(async (SETUP) => {
  const run = new Function("return (async () => {" + SETUP + "return { c, st, spots }; })()");
  const { c, st, spots } = await run();
  const n = await import("/src/lib/newspapers.ts");
  await n.refreshPapers({ center: { lat: 45.635, lon: -89.42 }, spots, stateOf: st.huntStateOf, preview: true, fallbackTown: async () => "Oneida County" });
  const all = await n.loadIssues();
  const out = n.outNow(all);
  const first = out[0];
  const near = spots.filter((p) => c.feetBetween(45.635, -89.42, p[3], p[4]) <= 3 * 5280);
  const truthful = first && c.spawnsFor(near, c.windowOf(first.back), st.huntStateOf, undefined, true, 1).some((sp) => sp.creature.id === first.kind && sp.spot[2] === first.spot);
  // Again: nothing new.
  await n.refreshPapers({ center: { lat: 45.635, lon: -89.42 }, spots, stateOf: st.huntStateOf, preview: true, fallbackTown: async () => "Oneida County" });
  const again = (await n.loadIssues()).length;
  return { total: all.length, again, out: out.length, unread: n.unreadIssues(all), first, truthful, ahead: all.filter((i) => i.at > Date.now()).map((i) => new Date(i.at).getHours()) };
}, SETUP);
check("the first paper is out now, from Rhinelander, with a headline, story and tip", r4.out === 1 && r4.unread === 1 && /^The Rhinelander /.test(r4.first?.paper) && r4.first.headline && r4.first.body.length > 40 && /trail cam/.test(r4.first.tip), r4);
check("the paper's sighting is true: that creature is at that spot at that time", r4.truthful, r4.first);
check("the next paper is written ahead, out at 8 AM; refreshing again adds nothing", r4.ahead.length === 1 && r4.ahead[0] === 8 && r4.again === r4.total, r4);
// 5. Screens.
await page.evaluate(async () => {
  const Rm = await import("/node_modules/.vite/deps/react.js"); const React = Rm.default ?? Rm;
  const Dm = await import("/node_modules/.vite/deps/react-dom_client.js"); const createRoot = Dm.createRoot ?? Dm.default.createRoot;
  const m = await import("/src/components/hunt-papers-cams.tsx");
  const el = document.createElement("div"); document.body.appendChild(el);
  window.__root = createRoot(el);
  window.__show = (name, props) => window.__root.render(React.createElement(m[name], { onClose: () => (window.__closed = name), ...props }));
  window.__show("NewspapersScreen", {});
});
await page.waitForTimeout(800);
await page.screenshot({ path: "tests/browser/.run/cam/papers.png" });
await page.locator('[role="dialog"][aria-label="Newspapers"] li button').first().click();
await page.waitForTimeout(2500);
const art = await page.evaluate(() => { const d = [...document.querySelectorAll('[role="dialog"]')].at(-1); return { text: d.innerText, img: d.querySelector("img")?.src.slice(0, 20) }; });
check("the article: paper name, headline, a halftone photo, hunter's tip", /Rhinelander/.test(art.text) && art.img.startsWith("data:image/jpeg"), art);
await page.screenshot({ path: "tests/browser/.run/cam/article.png" });
const read = await page.evaluate(async () => (await (await import("/src/lib/newspapers.ts")).loadIssues()).find((i) => i.at <= Date.now()).read);
check("opening it marks it read (and keeps the photo)", read === true);
await page.evaluate(() => window.__show("TrailCamsScreen", {}));
await page.waitForTimeout(800);
// Make cam 1's first sighting already happened.
await page.evaluate(async () => {
  const idb = (await import("/src/lib/idb-kv.ts")).kvStore("trail-cams");
  const raw = await idb.get("state"); const cam = raw.cams.find((x) => x.n === 1); cam.sightings[0].at = Date.now() - 60_000; await idb.put("state", raw);
});
await page.reload(); await page.waitForTimeout(2500);
await page.evaluate(async () => {
  const Rm = await import("/node_modules/.vite/deps/react.js"); const React = Rm.default ?? Rm;
  const Dm = await import("/node_modules/.vite/deps/react-dom_client.js"); const createRoot = Dm.createRoot ?? Dm.default.createRoot;
  const m = await import("/src/components/hunt-papers-cams.tsx");
  const el = document.createElement("div"); document.body.appendChild(el);
  createRoot(el).render(React.createElement(m.TrailCamsScreen, { onClose: () => {} }));
});
await page.waitForTimeout(1200);
const list = await page.evaluate(() => document.querySelector('[role="dialog"][aria-label="Trail cams"]')?.innerText);
check("trail cams screen: ready/out counts, both cams, cam 1 has a new photo", /2\/5/.test(list) && /Cam 1/.test(list) && /Cam 2/.test(list) && /1 new/.test(list), list);
await page.screenshot({ path: "tests/browser/.run/cam/cams.png" });
await page.getByText("1 new").click(); await page.waitForTimeout(700);
await page.locator('[role="dialog"][aria-label^="Cam 1"] li button').first().click(); await page.waitForTimeout(2500);
const shot = await page.evaluate(() => { const d = document.querySelector('[role="dialog"][aria-label="Trail cam photo"]'); return { text: d?.innerText, img: d?.querySelector("img")?.src.slice(0, 20) }; });
check("the photo opens: 'Is that a …?', when, and a clue it may come back", /Is that a/.test(shot.text) && /come back/.test(shot.text) && shot.img.startsWith("data:image/jpeg"), shot);
await page.screenshot({ path: "tests/browser/.run/cam/shot.png" });
// Selling it: Sell (the Bureau) and List on Squatchslist, under the photo (the sale itself needs an
// account: squatch-book-test sells one).
const shotDialog = page.locator('[role="dialog"][aria-label="Trail cam photo"]');
check("a trail cam photo can be sold or listed", (await shotDialog.getByRole("button", { name: "Sell", exact: true }).count()) === 1 && (await shotDialog.getByRole("button", { name: "List on Squatchslist" }).count()) === 1, await shotDialog.innerText());
await shotDialog.getByRole("button", { name: "Sell", exact: true }).click(); await page.waitForTimeout(1500);
check("…tapping it doesn't close the photo", (await shotDialog.count()) === 1);
// 6. Place flow (fake camera).
await page.evaluate(async () => {
  const Rm = await import("/node_modules/.vite/deps/react.js"); const React = Rm.default ?? Rm;
  const Dm = await import("/node_modules/.vite/deps/react-dom_client.js"); const createRoot = Dm.createRoot ?? Dm.default.createRoot;
  const m = await import("/src/components/hunt-papers-cams.tsx");
  const el = document.createElement("div"); document.body.appendChild(el);
  createRoot(el).render(React.createElement(m.PlaceCam, { onClose: () => {}, onPlace: async (p) => { window.__placed = p.length; return null; } }));
});
await page.waitForTimeout(3000);
await page.getByRole("button", { name: "Take the photo" }).click(); await page.waitForTimeout(500);
await page.getByRole("button", { name: "Place the trail cam" }).click(); await page.waitForTimeout(500);
check("place flow: photo of the spot, then place it", (await page.evaluate(() => window.__placed)) > 5000);
check("no page errors", !errs.length, errs);
console.log(fails ? `${fails} FAILED` : "ALL PASS");
await browser.close();
