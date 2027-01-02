import { chromium } from "playwright";
const BASE = "http://127.0.0.1:8080";
const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH || undefined, args: ["--use-gl=swiftshader","--enable-webgl","--ignore-gpu-blocklist"] });
let fails = 0; const check = (l, c, x) => { if (!c) fails++; console.log((c ? "PASS " : "FAIL ") + l, c ? "" : JSON.stringify(x ?? "").slice(0, 500)); };
const ctx = await browser.newContext({ viewport: { width: 400, height: 860 }, permissions: ["geolocation"], geolocation: { latitude: 37.17, longitude: -101.93 } });
await ctx.route(/openfreemap/, (r) => r.fulfill({ contentType: "application/json", body: JSON.stringify({ version: 8, sources: {}, layers: [] }) }));
await ctx.route(/open-meteo/, (r) => r.fulfill({ contentType: "application/json", body: "[]" }));
await ctx.addInitScript(() => { window.__said = []; const synth = { speak: (u) => window.__said.push(u.text), cancel() {} }; Object.defineProperty(window, "speechSynthesis", { value: synth, configurable: true }); window.SpeechSynthesisUtterance = function (t) { this.text = t; }; });
const page = await ctx.newPage(); const errs = []; page.on("pageerror", (e) => errs.push(e.message));
await page.goto(BASE + "/"); await page.waitForTimeout(4500);
await page.evaluate(async (email) => fetch("/api/auth/sign-up/email", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ email, password: "correct-horse-9", name: "lazar" }) }), `dg-${Date.now()}@test.dev`);
await page.goto(BASE + "/"); await page.waitForTimeout(3500);
await page.getByRole("button", { name: "Skip" }).click().catch(() => {});
const call = (mod, fn, data) => page.evaluate(async ([mod, fn, data]) => { try { const m = await import(mod); return { ok: await m[fn](data === undefined ? undefined : { data }) }; } catch (e) { return { err: String(e?.message ?? e) }; } }, [mod, fn, data]);
const BK = "/src/lib/boards.ts";
const county = (await call(BK, "createBoard", { kind: "county" })).ok;
const trivia = (await call(BK, "createBoard", { kind: "trivia" })).ok;
const guess = (await call(BK, "createBoard", { kind: "guess" })).ok;
const g0 = (await call(BK, "openBoard", { id: guess.id })).ok;
await call(BK, "saveBoard", { id: guess.id, title: guess.title, base: g0.doc, doc: { ...g0.doc, items: [{ id: "bi-gsaaaaaa01", text: "10", note: "", done: false, by: g0.me, at: Date.now(), meta: { round: Date.now() - 600000, min: 10 } }], extra: { roundAt: Date.now() - 600000, from: "KS", result: null, to: null } } });
await page.evaluate(async () => { const { useSettings } = await import("/src/lib/atlas-settings.ts"); useSettings.getState().setTrackTravel(true); localStorage.setItem("atlas.drive-settings", JSON.stringify({ voice: "all", autoDrive: true, headingUp: true })); });
await page.reload(); await page.waitForFunction(() => typeof window.atlasPushFixes === "function", null, { timeout: 30000 }); await page.waitForTimeout(8000);
// Drive west at ~60 mph from Grant County, KS, toward Colorado.
let lon = -101.93;
const drive = async (n) => { const now = await page.evaluate(() => Date.now()); const f = []; for (let i = 0; i <= n; i++) f.push({ lat: 37.17, lon: lon - i * 0.0015, t: now - (n - i) * 5000 }); lon = f[f.length - 1].lon; await page.evaluate((f) => window.atlasPushFixes(f), f); };
// A passenger: answer buttons on the move (quiet-drive-test has the driver's side).
const passenger = () => page.evaluate(async () => { const q = await import("/src/lib/quiet-drive.ts"); if (q.useQuietDrive.getState().driving) q.sayPassenger(true); });
const hud = () => page.locator("div.rounded-card", { hasText: "mph" }).first();
let sawCounty = false, answeredCounty = false, sawTrivia = false, answeredTrivia = false;
for (let k = 0; k < 60 && lon > -102.15; k++) {
  await drive(3); await passenger(); await page.waitForTimeout(2600);
  const text = await hud().innerText().catch(() => "");
  if (/Name that county/i.test(text)) {
    sawCounty = true;
    if (!answeredCounty) { check("next county row hidden during the question", !/Next county/i.test(text), text); await page.screenshot({ path: "tests/browser/.run/games/d-county.png" }); await hud().locator("button.min-h-11").first().click(); answeredCounty = true; await page.waitForTimeout(800); }
  }
  if (/State trivia/i.test(text)) {
    sawTrivia = true;
    if (!answeredTrivia) { await page.screenshot({ path: "tests/browser/.run/games/d-trivia.png" }); await hud().locator("button.min-h-11").first().click(); answeredTrivia = true; await page.waitForTimeout(800); }
  }
}
console.log("ended at lon", lon.toFixed(3));
check("Drive: name that county asked before a county line", sawCounty);
check("Drive: state trivia asked on crossing into Colorado", sawTrivia);
await page.waitForTimeout(1500);
const cy = (await call(BK, "openBoard", { id: county.id })).ok;
const tv = (await call(BK, "openBoard", { id: trivia.id })).ok;
check("county answer counted", cy.doc.items.some((i) => i.meta?.asked >= 1), cy.doc.items);
check("trivia answer counted", tv.doc.items.some((i) => i.meta?.asked === 1), tv.doc.items);
const gd = (await call(BK, "openBoard", { id: guess.id })).ok;
check("state line guess settled on crossing", gd.doc.extra?.to === "CO" && gd.doc.extra?.result >= 9, gd.doc.extra);
const said = await page.evaluate(() => window.__said);
check("spoken: county question and trivia", said.some((s) => /Name that county/.test(s)) && said.some((s) => /State trivia:.*\?/.test(s)), said);
console.log("said:", JSON.stringify(said.filter((s) => /county|Trivia|Right|It's|guess/i.test(s))).slice(0, 600));
await page.getByRole("button", { name: "Done", exact: true }).click().catch(() => {}); await page.waitForTimeout(1000);
check("answered by tapping: not on the list at the end", (await page.getByTestId("who-got-these").getByRole("listitem").count()) <= 2);
check("no page errors", !errs.length, errs);
console.log(fails ? `${fails} FAILED` : "ALL PASS");
await browser.close();
