// Seasonal events: during Hanukkah (December 5, 2026) the hunt card shows it, with candles lit by
// catches after dark; lab catches don't count. Event stickers are locked in the tray until earned.
import { chromium } from "playwright";
const BASE = "http://127.0.0.1:8080";
let fails = 0; const check = (l, c, x) => { if (!c) fails++; console.log((c ? "PASS " : "FAIL ") + l, c ? "" : JSON.stringify(x ?? "").slice(0, 400)); };
const HOME = { lat: 45.6366, lon: -89.4121 };
const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH || undefined });
const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, permissions: ["geolocation"], geolocation: { latitude: HOME.lat, longitude: HOME.lon, accuracy: 8 } });
await ctx.route(/openfreemap/, (r) => r.fulfill({ contentType: "application/json", body: JSON.stringify({ version: 8, sources: {}, layers: [] }) }));
await ctx.route(/open-meteo/, (r) => r.fulfill({ contentType: "application/json", body: "[]" }));
const page = await ctx.newPage(); const errs = []; page.on("pageerror", (e) => errs.push(e.message));
await page.goto(BASE + "/"); await page.waitForTimeout(3000);
await page.evaluate(async (email) => fetch("/api/auth/sign-up/email", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ email, password: "correct-horse-9", name: "Lamp" }) }), `lamp-${Date.now()}@test.dev`);
await page.goto(BASE + "/"); await page.waitForTimeout(3500);
await page.getByRole("button", { name: "Skip" }).click().catch(() => {});
const call = (mod, fn, data) => page.evaluate(async ([mod, fn, data]) => { try { const m = await import(mod); return { ok: await m[fn](data === undefined ? undefined : { data }) }; } catch (e) { return { err: String(e?.message ?? e) }; } }, [mod, fn, data]);
const today = new Date();
const s1 = (await call("/src/lib/hunt-events-api.ts", "huntEventStatus")).ok;
const hanukkahNow = today >= new Date("2026-12-04T19:00:00Z") && today < new Date("2026-12-13T09:00:00Z");
if (hanukkahNow) {
  check("it's Hanukkah: the event's on, no candles yet", s1.now?.id === "hanukkah" && s1.now.count === 0 && s1.now.need === 8, s1.now);
  await call("/src/lib/hunt.ts", "catchCryptid", { lab: true, kind: "bigfoot", lat: HOME.lat, lon: HOME.lon, county: "Oneida" });
  const s2 = (await call("/src/lib/hunt-events-api.ts", "huntEventStatus")).ok;
  check("a practice catch in the lab doesn't light one", s2.now.count === 0, s2.now);
  await page.getByRole("navigation", { name: "Main" }).getByRole("button", { name: "Map" }).click().catch(() => {}); await page.getByRole("button", { name: "Cryptid Hunt" }).click(); await page.waitForTimeout(5000);
  const chip = page.getByRole("button", { name: /^Hanukkah: 0 of 8/ });
  check("the hunt card shows it", (await chip.count()) === 1);
  await chip.click(); await page.waitForTimeout(800);
  const sheet = page.getByRole("dialog", { name: "Hanukkah" });
  check("its sheet: the menorah and what it gives", (await sheet.getByRole("img", { name: "0 of 8 candles lit" }).count()) === 1 && /Latkes/.test(await sheet.innerText()) && /map character/.test(await sheet.innerText()), await sheet.innerText());
  await sheet.screenshot({ path: "tests/browser/.run/sc/hunt-event.png" });
} else {
  check("an event, or the next one", s1.now || s1.next, s1);
}
check("nothing earned yet", (s1.unlocks ?? []).length === 0);
check("no page errors", !errs.length, errs);
await browser.close();
console.log(fails ? `${fails} FAILED` : "ALL PASS");
process.exit(fails ? 1 : 0);
