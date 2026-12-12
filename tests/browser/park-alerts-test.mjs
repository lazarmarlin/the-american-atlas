// Park alerts (National Park Service, here a stand-in): a chip on the map near a park with alerts, the list
// (closures first), and a park's own alerts by name. None without alerts.
import { chromium } from "playwright";
const BASE = "http://127.0.0.1:8080";
let fails = 0; const check = (l, c, x) => { if (!c) fails++; console.log((c ? "PASS " : "FAIL ") + l, c ? "" : JSON.stringify(x ?? "").slice(0, 500)); };
const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH || undefined, args: ["--use-gl=swiftshader", "--enable-webgl", "--ignore-gpu-blocklist", "--disable-dev-shm-usage"] });
const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, permissions: ["geolocation"], geolocation: { latitude: 37.2, longitude: -112.99 } });
await ctx.route(/openfreemap/, (r) => r.fulfill({ contentType: "application/json", body: JSON.stringify({ version: 8, sources: {}, layers: [] }) }));
await ctx.route(/open-meteo/, (r) => r.fulfill({ contentType: "application/json", body: "[]" }));
const page = await ctx.newPage(); const errs = []; page.on("pageerror", (e) => errs.push(e.message));
await page.goto(BASE + "/"); await page.waitForTimeout(2500);
await page.evaluate(async (email) => fetch("/api/auth/sign-up/email", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ email, password: "correct-horse-9", name: "ranger" }) }), `ranger-${Date.now()}@test.dev`);
await page.goto(BASE + "/"); await page.waitForTimeout(6000);
await page.getByRole("button", { name: "Skip" }).click().catch(() => {});
const call = (data) => page.evaluate(async (data) => { try { return { ok: await (await import("/src/lib/park-alerts.ts")).parkAlerts({ data }) }; } catch (e) { return { err: String(e?.message ?? e) }; } }, data);

// ---- The server
const near = (await call({ lat: 37.2, lon: -112.99, miles: 40 })).ok;
check("near Zion: Zion's alerts (Bryce is close too, but has none)", near?.on && near.parks.length === 1 && near.parks[0].code === "zion" && near.parks[0].alerts.length === 2, near);
check("…closures first, the Park Service's page linked", near?.parks[0].alerts[0].kind === "closure" && /nps\.gov\/zion/.test(near.parks[0].url));
check("…the words without the web page bits", !/<p>/.test(JSON.stringify(near)));
const byName = (await call({ name: "Zion National Park", lat: 37.3, lon: -113.03 })).ok;
check("Zion by name (its card): the same two", byName?.parks[0]?.code === "zion" && byName.parks[0].alerts.length === 2, byName);
const quiet = (await call({ name: "Acadia National Park" })).ok;
check("a park with none: found, no alerts", quiet?.parks[0]?.code === "acad" && quiet.parks[0].alerts.length === 0, quiet);
const far = (await call({ lat: 41.5, lon: -81.7, miles: 40 })).ok;
check("nowhere near a park: nothing", far?.parks.length === 0, far);

// ---- On the map: the chip, then the list
// A new account opens with You half up (the map's controls step aside): down to the map.
if (!(await page.getByRole("button", { name: "Near me" }).isVisible().catch(() => false))) { await page.locator('nav[aria-label="Main"]').getByRole("button", { name: /^Map/ }).click(); await page.waitForTimeout(800); }
await page.getByRole("button", { name: "Near me" }).click(); await page.waitForTimeout(4000);
await page.getByRole("button", { name: /Move the menu down|Close/ }).first().click().catch(() => {}); await page.waitForTimeout(800);
const chip = page.getByRole("button", { name: /Zion · 2 alerts/ });
check("a chip on the map: Zion · 2 alerts", (await chip.count()) === 1, await page.locator("body").innerText().then((t) => t.slice(0, 300)));
if (await chip.count()) {
  await chip.click(); await page.waitForTimeout(800);
  const sheet = page.getByRole("dialog", { name: "Park alerts" });
  const text = await sheet.innerText();
  check("…opens the list: Zion, how far, closure first", /Zion National Park/.test(text) && /miles away|You're here/.test(text) && text.indexOf("Kolob") < text.indexOf("Angels"), text.slice(0, 400));
  await sheet.getByRole("button", { name: /Kolob Terrace/ }).click(); await page.waitForTimeout(300);
  check("…tap one for all of it", /closed past Lava Point until spring/.test(await sheet.innerText()));
  await page.screenshot({ path: "tests/browser/.run/sc/park-alerts.png" });
}
check("no page errors", !errs.length, errs);
await browser.close();
if (fails) { console.log(`${fails} FAILED`); process.exitCode = 1; } else console.log("ALL PASS");
