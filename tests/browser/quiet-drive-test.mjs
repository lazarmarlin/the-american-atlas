// A quiet screen while driving: at 40 mph with a City squares card, a badge and a county question,
// nothing covers the map or shows a button. They come once you've really stopped, or when Drive ends.
import { mkdirSync } from "node:fs";
import { chromium } from "playwright";
const BASE = "http://127.0.0.1:8080", SHOTS = "tests/browser/.run/sc"; mkdirSync(SHOTS, { recursive: true });
let fails = 0; const check = (l, c, x) => { if (!c) fails++; console.log((c ? "PASS " : "FAIL ") + l, c ? "" : JSON.stringify(x ?? "").slice(0, 600)); };
const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH || undefined, args: ["--use-gl=swiftshader", "--enable-webgl", "--ignore-gpu-blocklist"] });
const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, permissions: ["geolocation"], geolocation: { latitude: 37.17, longitude: -102.02 } });
await ctx.route(/openfreemap/, (r) => r.fulfill({ contentType: "application/json", body: JSON.stringify({ version: 8, sources: {}, layers: [] }) }));
await ctx.route(/open-meteo/, (r) => r.fulfill({ contentType: "application/json", body: "[]" }));
await ctx.addInitScript(() => { window.__said = []; const synth = { speak: (u) => window.__said.push(u.text), cancel() {} }; Object.defineProperty(window, "speechSynthesis", { value: synth, configurable: true }); window.SpeechSynthesisUtterance = function (t) { this.text = t; }; });
const page = await ctx.newPage(); page.setDefaultTimeout(9000); const errs = []; page.on("pageerror", (e) => errs.push(e.message));
await page.goto(BASE + "/privacy.html").catch(() => {});

// The 20-second buffer, on its own.
const buffer = await page.evaluate(async () => {
  const { nextMotion } = await import("/src/lib/quiet-drive.ts");
  let s = { moving: false, slowSince: null }; const out = [];
  // Driving, a red light with GPS jumping about, off again, then a real stop.
  const speeds = [40, 30, 2, 1, 4, 0, 2, 0, 25, 40, ...Array(14).fill(0.5)];
  speeds.forEach((v, i) => { s = nextMotion(s, v, i * 2000); out.push(s.moving); });
  return out;
});
check("a red light (and GPS jumping at it) still counts as moving", buffer.slice(0, 19).every(Boolean), buffer);
check("…and 20 seconds under 3 mph is stopped", buffer[19] === true && buffer.at(-1) === false && buffer.indexOf(false) === 20, buffer.indexOf(false));
const wander = await page.evaluate(async () => {
  const m = await import("/src/lib/motion.ts?wander"); const now = Date.now(); const f = [];
  for (let i = 0; i <= 30; i++) f.push({ lat: 37 + (i % 2) * 0.00005, lon: -100 + (i % 3) * 0.00005, t: now - (30 - i) * 1000 });
  m.noteMotion(f); return [m.groundMph(), m.speedMph(20000)];
});
check("GPS wandering round a parked car is under 3 mph", wander[0] < 3 && wander[1] > 3, wander);

await page.evaluate(async (email) => fetch("/api/auth/sign-up/email", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ email, password: "correct-horse-9", name: "lazar" }) }), `qd-${Date.now()}@test.dev`);
const call = (mod, fn, data) => page.evaluate(async ([mod, fn, data]) => { try { const m = await import(mod); return { ok: await m[fn](data === undefined ? undefined : { data }) }; } catch (e) { return { err: String(e?.message ?? e) }; } }, [mod, fn, data]);
const BK = "/src/lib/boards.ts";
const county = (await call(BK, "createBoard", { kind: "county" })).ok, trivia = (await call(BK, "createBoard", { kind: "trivia" })).ok;
await page.goto(BASE + "/"); await page.getByRole("button", { name: "Skip" }).click().catch(() => {});
// Starting a driving game asks about the voice.
await page.getByRole("navigation", { name: "Main" }).getByRole("button", { name: /^Boards/ }).click();
await page.getByText("Name that county").first().click();
const ask = page.getByRole("dialog", { name: "Turn on spoken announcements?" });
await ask.waitFor(); await page.screenshot({ path: `${SHOTS}/voice-ask.png` });
await ask.getByRole("button", { name: "Turn on" }).click();
check("the game asks about the voice, and turns it on", (await page.evaluate(() => JSON.parse(localStorage["atlas.drive-settings"]).voice)) === "highlights");

await page.evaluate(async () => { const { useSettings } = await import("/src/lib/atlas-settings.ts"); useSettings.getState().setTrackTravel(true); localStorage.setItem("atlas.drive-settings", JSON.stringify({ voice: "highlights", autoDrive: true, headingUp: true })); });
await page.reload(); await page.waitForFunction(() => typeof window.atlasPushFixes === "function", null, { timeout: 30000 }); await page.waitForTimeout(4000);
const state = () => page.evaluate(async () => { const { useQuietDrive } = await import("/src/lib/quiet-drive.ts"); return useQuietDrive.getState(); });
let lon = -102.0;
const drive = async (n, step = 0.001) => { const now = await page.evaluate(() => Date.now()); const f = []; for (let i = 0; i <= n; i++) f.push({ lat: 37.17, lon: lon - i * step, t: now - (n - i) * 5000 }); lon = f.at(-1).lon; await page.evaluate((f) => window.atlasPushFixes(f), f); };
await drive(14); await page.waitForTimeout(1500);
const hud = page.locator("div.rounded-card", { hasText: "mph" }).first();
await hud.waitFor();
check("Drive's on by itself, and moving", (await state()).moving === true, await state());
// A card, and a badge (queued the way the app does: a new county and state on the way).
await page.evaluate(async () => { const t = await import("/src/lib/squares-map.ts"); t.cardDealt("b-test", "museum", "2 miles north"); });
let question = false, badButtons = [], covered = false, badge = false;
const look = async () => {
  const t = await hud.innerText().catch(() => "");
  if (/Name that county|State trivia/i.test(t) && !question) { question = true; await page.screenshot({ path: `${SHOTS}/quiet-drive.png` }); }
  badButtons.push(...(await page.getByTestId("drive-question").locator("button").allInnerTexts()), ...(await page.getByTestId("drive-card-line").locator("button").allInnerTexts()), ...(await page.getByTestId("passenger-ask").allInnerTexts()));
  covered ||= (await page.getByRole("dialog").count()) > 0;
  badge ||= await page.getByText("Badge unlocked").isVisible();
};
for (let k = 0; k < 16 && lon > -102.1; k++) { await drive(2, 0.003); await page.waitForTimeout(1800); await look(); }
check("a question came up", question);
check("the card is one line in the Drive card", /Museum day: 2 miles north/.test(await page.getByTestId("drive-card-line").innerText()));
check("no buttons for the card or the question", badButtons.length === 0, badButtons);
check("nothing covered the map", !covered && !badge, { covered, badge });
const said = await page.evaluate(() => window.__said);
check("the question was spoken", said.some((s) => /Name that county: .*, or .*\?/.test(s)) && said.some((s) => /State trivia: .*\?/.test(s)), said);
check("…and the answer, at the line", said.some((s) => /This is Baca/.test(s)) && said.some((s) => /the answer was/.test(s)), said);
// Stopped: the passenger question, and buttons only after it. Two minutes: the card.
const still = async (ms) => { await ctx.setGeolocation({ latitude: 37.17, longitude: lon }); await page.evaluate(async ([lat, lon, ms]) => { const now = Date.now(); window.atlasPushFixes(Array.from({ length: 8 }, (_, i) => ({ lat, lon, t: now - (7 - i) * 2000 }))); const { useQuietDrive } = await import("/src/lib/quiet-drive.ts"); useQuietDrive.setState({ slowSince: now - ms }); }, [37.17, lon, ms]); await page.waitForTimeout(2600); };
await page.waitForTimeout(3000); await still(5000); await page.waitForTimeout(100);
check("at a red light: still quiet", (await state()).moving === true && !(await page.getByRole("dialog").count()), await state());
await page.waitForTimeout(6000); await still(21_000);
check("stopped: asks who's holding the phone", await page.getByTestId("passenger-ask").isVisible(), [await state(), await hud.innerText(), await page.evaluate(async () => { const m = await import("/src/lib/motion.ts"); return m.groundMph(); })]);
check("…but the card still waits, and no score list", !(await page.getByRole("dialog").count()));
await page.screenshot({ path: `${SHOTS}/drive-stopped.png` });
await still(125_000);
check("two minutes stopped: the card deals itself", await page.getByRole("dialog", { name: "You drew a card" }).isVisible());
await page.screenshot({ path: `${SHOTS}/drive-card-dealt.png` });
await page.getByRole("button", { name: "Got it" }).click();
// The end of the drive: one list.
await page.getByRole("button", { name: "Done", exact: true }).click();
const list = page.getByTestId("who-got-these"); await list.waitFor();
await page.screenshot({ path: `${SHOTS}/who-got-these.png` });
const n = await list.getByRole("button", { name: "Me" }).count();
check("Who got these? lists them once", n >= 2, n);
await list.getByRole("button", { name: "Me" }).first().click();
await list.getByRole("button", { name: "Save scores" }).click();
await list.waitFor({ state: "detached" });
const score = async (id) => (await call(BK, "openBoard", { id })).ok?.doc.items.find((i) => i.id.startsWith("bi-sc"))?.meta;
const cs = await score(county.id), ts = await score(trivia.id);
check("scores saved", cs.asked + ts.asked === n && cs.right + ts.right === 1, { cs, ts });
check("no page errors", !errs.length, errs);
await browser.close();
console.log(fails ? `${fails} FAILED` : "ALL PASS");
process.exit(fails ? 1 : 0);
