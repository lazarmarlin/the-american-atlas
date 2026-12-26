// Star Route (test app only): opens from You › Yours, starts at your Atlas home with the counties and
// towns you've collected, and notices new ones the next time it opens.
// The dev server must run as the test app: VITE_UPDATE_CHANNEL=test bash tests/browser/start.sh
import { mkdirSync } from "node:fs";
import { chromium } from "playwright";
const BASE = "http://127.0.0.1:8080";
const OUT = "tests/browser/.run/star-route";
mkdirSync(OUT, { recursive: true });
const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH || undefined, args: ["--use-gl=swiftshader", "--enable-webgl", "--ignore-gpu-blocklist"] });
let fails = 0;
const check = (l, c, x) => { if (!c) fails++; console.log((c ? "PASS " : "FAIL ") + l, c ? "" : JSON.stringify(x ?? "").slice(0, 500)); };
const HOME = { lat: 36.12, lon: -86.8 };
const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, permissions: ["geolocation"], geolocation: { latitude: HOME.lat, longitude: HOME.lon }, reducedMotion: "reduce" });
await ctx.route(/openfreemap/, (r) => r.fulfill({ contentType: "application/json", body: JSON.stringify({ version: 8, sources: {}, layers: [] }) }));
await ctx.route(/open-meteo/, (r) => r.fulfill({ contentType: "application/json", body: "[]" }));
// No railroads or old weather here: the game has to cope without them.
await ctx.route(/arcgis/, (r) => r.abort());
const page = await ctx.newPage();
const errs = []; page.on("pageerror", (e) => errs.push(e.message));
await page.goto(BASE + "/"); await page.waitForTimeout(3000);
await page.evaluate(async (email) => fetch("/api/auth/sign-up/email", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ email, password: "correct-horse-9", name: "ann" }) }), `sr-${Date.now().toString(36)}@test.dev`);
const call = (mod, fn, data) => page.evaluate(async ([mod, fn, data]) => { try { const m = await import(mod); return { ok: await m[fn](data === undefined ? undefined : { data }) }; } catch (e) { return { err: String(e?.message ?? e) }; } }, [mod, fn, data]);
const today = new Date().toLocaleDateString("en-CA");
const near = await page.evaluate(async () => {
  const c = await (await fetch("/atlas/counties/TN.json")).json(), t = await (await fetch("/atlas/cat/town/TN.json")).json();
  return { counties: c.filter((x) => ["Davidson", "Williamson", "Rutherford", "Wilson"].some((n) => x.name.startsWith(n))), franklin: t.find((x) => x.name === "Franklin"), sumner: c.find((x) => x.name.startsWith("Sumner")) };
});
const mark = (p, category, visitedOn) => call("/src/lib/marks.ts", "saveMark", { id: p.id, name: p.name, category, state: "TN", lat: p.lat, lon: p.lon, sys: "", paths: [], visits: visitedOn ? [{ id: "v1", visitedOn, note: "", photo: "" }] : [] });
for (const c of near.counties) { const r = await mark(c, "county", c.name.startsWith("Wilson") ? today : "2025-05-01"); if (r.err) check("save " + c.name, false, r); }
await mark(near.franklin, "town", "2025-05-01");
const open = async () => {
  await page.goto(BASE + "/"); await page.waitForTimeout(3500);
  await page.getByRole("button", { name: "Skip" }).click({ timeout: 1500 }).catch(() => {});
  await page.getByRole("navigation", { name: "Main" }).getByRole("button", { name: /^You/ }).click(); await page.waitForTimeout(1200);
  await page.locator('[data-tab="yours"]').click().catch(() => {}); await page.waitForTimeout(600);
  await page.screenshot({ path: `${OUT}/yours.png` });
  await page.getByRole("button", { name: /Star Route/ }).click({ timeout: 8000 });
};
const game = page.frameLocator('iframe[title="Star Route"]');
const save = () => page.frames().find((f) => f.url().includes("/star-route/")).evaluate(() => JSON.parse(localStorage["star-route-app"] ?? "null"));

await open();
await game.locator("#start[open]").waitFor({ timeout: 90_000 });
check("with no home marked, it offers the four sample towns", (await game.locator("#homes button").count()) === 4, await game.locator("#homes").innerText());
await page.getByRole("button", { name: "Back to the Atlas" }).click();
check("back closes it", (await page.locator('iframe[title="Star Route"]').count()) === 0);

const h = await call("/src/lib/home.ts", "setHome", { ...HOME, accuracy: 10, how: "map" });
check("home saves", !h.err, h);
await open();
await game.locator("#start[open]").waitFor({ timeout: 120_000 });
const homes = await game.locator("#homes").innerText();
check("the only home is yours", (await game.locator("#homes button").count()) === 1 && /Nashville, TN/.test(homes), homes);
await game.locator('[data-e="1"]').click(); await game.locator("[data-h=me]").click(); await page.waitForTimeout(500);
let s = await save();
check("opens only the counties you have", s.seen.length === 4 && s.open.length === 4, { seen: s.seen, open: s.open });
check("a county you just visited pays more", s.board.some((l) => l.kn), s.board.length);
await page.screenshot({ path: `${OUT}/map.png` });
await game.locator("#bl").click(); await game.locator(".pickb[data-l]:not([disabled])").first().click(); await page.waitForTimeout(200);
await game.locator("#send").click(); await page.waitForTimeout(300);
await game.locator("#cash").click(); await page.waitForTimeout(200); await page.screenshot({ path: `${OUT}/ledger.png` });
await game.locator('[data-b="x"]').click();
check("money shows", /\$/.test(await game.locator("#cash").innerText()));

// Go somewhere new for real, and it's waiting.
await mark(near.sumner, "county", today);
await open();
await game.locator("#survey").waitFor({ state: "detached", timeout: 60_000 }); await page.waitForTimeout(500);
s = await save();
check("a new county opens free the next time you look", s.open.includes(near.sumner.id), s.open);
check("and says so", /been out.*Sumner/i.test(await game.locator("#hint").innerText()), await game.locator("#hint").innerText());
await page.screenshot({ path: `${OUT}/new-county.png` });

// An older save, 60 days into 1926 with no trucks on the highway: the years go by anyway, and 1956 and the ledger work.
await page.frames().find((f) => f.url().includes("/star-route/")).evaluate(() => {
  const o = JSON.parse(localStorage["star-route-app"]);
  Object.assign(o, { era: 3, won: true, day: 80, base: 20, cash: 9000, board: [], due: [], trouble: null, wag: o.wag.map((w) => ({ ...w, free: 0, sent: false })) });
  for (const k of ["air", "rates", "mk", "tn", "cred", "tod"]) delete o[k];
  localStorage["star-route-app"] = JSON.stringify(o);
});
await open();
await game.locator("#survey").waitFor({ state: "detached", timeout: 60_000 }); await page.waitForTimeout(500);
await game.locator("#send").click(); await game.locator("#rok").click(); await page.waitForTimeout(500);
s = await save();
check("the years go by after 60 days", s.era === 4 && Array.isArray(s.air), { era: s.era, air: s.air });
await game.locator("#lok").click();
await game.locator("#ba").click(); await page.waitForTimeout(200); await game.locator('#sky [data-a="x"]').click();
await game.locator("#cash").click();
for (const k of ["crew", "con", "cash", "bank", "alm"]) { await game.locator(`#bb .ci[data-b="${k}"]`).click(); check(`ledger page opens: ${k}`, (await game.locator("#bb").innerText()).length > 80); await game.locator("#bh .bk").click(); }
await page.screenshot({ path: `${OUT}/1956.png` });
check("no page errors", !errs.length, errs);
console.log(fails ? `${fails} FAILED` : "ALL PASS");
await browser.close();
process.exit(fails ? 1 : 0);
