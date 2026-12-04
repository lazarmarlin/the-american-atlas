// Holding a card: its places show on the game map with the card's own drawing; cards and map share drawings.
import http from "node:http";
import { chromium } from "playwright";
const BASE = "http://127.0.0.1:8080";
const overpass = http.createServer((req, res) => { res.setHeader("content-type", "application/json"); res.end(JSON.stringify({ elements: [
  { type: "node", id: 1, lat: 39.9612, lon: -82.9988, tags: { amenity: "library", name: "Main Library" } },
  { type: "node", id: 2, lat: 39.965, lon: -82.99, tags: { amenity: "library", name: "East Library" } },
  { type: "way", id: 11, center: { lat: 39.958, lon: -83.0 }, tags: { leisure: "pitch", sport: "baseball" } },
] })); }).listen(8099);
const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH || undefined, args: ["--use-gl=swiftshader", "--enable-webgl", "--ignore-gpu-blocklist"] });
let fails = 0; const check = (l, c, x) => { if (!c) fails++; console.log((c ? "PASS " : "FAIL ") + l, c ? "" : JSON.stringify(x ?? "").slice(0, 500)); };
const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2 });
await ctx.route(/openfreemap/, (r) => r.fulfill({ contentType: "application/json", body: JSON.stringify({ version: 8, sources: {}, layers: [] }) }));
await ctx.route(/open-meteo/, (r) => r.fulfill({ contentType: "application/json", body: "[]" }));
const P = await ctx.newPage(); const errs = []; P.on("pageerror", (e) => errs.push(e.message));
await P.goto(BASE + "/"); await P.waitForTimeout(3000);
await P.evaluate(async (email) => fetch("/api/auth/sign-up/email", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ email, password: "correct-horse-9", name: "ann" }) }), `cm-${Date.now()}@test.dev`);
await P.goto(BASE + "/"); await P.waitForTimeout(3000); await P.getByRole("button", { name: "Skip" }).click().catch(() => {});
const unit = await P.evaluate(async () => {
  const C = await import("/src/lib/square-cards.ts"); const G = await import("/src/lib/glyphs.ts");
  const ids = C.SQUARE_CARDS.map((c) => G.CARD_GLYPHS[c.id]);
  return { cards: C.SQUARE_CARDS.length, mapped: ids.filter(Boolean).length, unique: new Set(ids).size, missing: ids.filter((g) => g && !G.GLYPHS[g]) };
});
check("every card has its own drawing (no two alike)", unit.mapped === unit.cards && unit.unique === unit.cards && !unit.missing.length, unit);
const id = await P.evaluate(async () => {
  const g = await import("/src/lib/city-grid.ts"); const Bk = await import("/src/lib/boards.ts"); const S = await import("/src/lib/city-squares.ts");
  const towns = await (await import("/src/lib/towns-overlay.ts")).loadTowns();
  const town = towns.features.find((f) => f.properties.name === "Columbus" && f.properties.st === "OH"); const grid = g.gridFor(town.geometry, 16);
  const b = await Bk.createBoard({ data: { kind: "squares" } }); await S.setupSquares({ data: { id: b.id, geoid: town.properties.geoid, city: "Columbus", state: "OH", zoom: 16, mode: "together", travel: "car", cards: true, hard: false, x0: grid.x0, y0: grid.y0, w: grid.w, h: grid.h, mask: g.maskToText(grid.mask) } });
  await S.loadSpots({ data: { id: b.id } });
  await S.devDealCard({ data: { id: b.id, card: "library" } });
  (await import("/src/lib/squares-map.ts")).setSquaresOnMap(b.id); return b.id;
});
await P.reload(); await P.waitForTimeout(6000);
await P.getByRole("navigation", { name: "Main" }).getByRole("button", { name: "Map" }).click(); await P.waitForTimeout(1000);
await P.getByRole("button", { name: "Game map" }).click(); await P.waitForTimeout(3500);
const map = await P.evaluate(() => {
  const m = window.__atlasMap; const f = m.getSource("city-squares").serialize().data.features.filter((x) => x.properties.s === "target");
  return { targets: f.length, cards: [...new Set(f.map((x) => x.properties.card))], image: m.hasImage("card-library") && m.hasImage("card-wild") && m.hasImage("card-ink"), layer: m.getLayoutProperty("game-target-icon", "visibility"), spotLib: m.hasImage("spot-library") };
});
check("holding Library: its two libraries are targets, drawn with the Library card's picture", map.targets === 2 && JSON.stringify(map.cards) === '["library"]' && map.image && map.layer === "visible", map);
const same = await P.evaluate(async () => {
  const S = await import("/src/lib/spot-icons.ts");
  const a = S.drawSpotIcon("library").data, b = S.drawCardToken("library").data;
  let diff = 0; for (let i = 0; i < a.length; i++) if (a[i] !== b[i]) diff++;
  return diff;
});
check("a library on the map looks exactly like the Library card's token (same drawing, same color)", same === 0, same);
await P.evaluate(() => window.__atlasMap.jumpTo({ center: [-82.995, 39.962], zoom: 14.2 })); await P.waitForTimeout(2500);
await P.screenshot({ path: "tests/browser/.run/b8/cardmap.png" });
await P.getByRole("button", { name: "Open the game" }).click(); await P.waitForTimeout(2500);
await P.screenshot({ path: "tests/browser/.run/b8/card-held.png" });
check("no page errors", !errs.length, errs);
console.log(fails ? `${fails} FAILED` : "ALL PASS");
await browser.close(); overpass.close();
