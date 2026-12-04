import { chromium } from "playwright";
const BASE = "http://127.0.0.1:8080";
const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH || undefined, args: ["--use-gl=swiftshader","--enable-webgl","--ignore-gpu-blocklist"] });
const check = (l, c, x) => console.log((c ? "PASS " : "FAIL ") + l, c ? "" : JSON.stringify(x ?? "").slice(0, 400));
const ctx = await browser.newContext({ viewport: { width: 400, height: 860 }, permissions: ["geolocation"], geolocation: { latitude: 37.17, longitude: -101.6 } });
await ctx.route(/openfreemap/, (r) => r.fulfill({ contentType: "application/json", body: JSON.stringify({ version: 8, sources: {}, layers: [] }) }));
const page = await ctx.newPage(); const errs = []; page.on("pageerror", (e) => errs.push(e.message));
await page.goto(BASE + "/"); await page.waitForTimeout(4500);
await page.evaluate(async (email) => fetch("/api/auth/sign-up/email", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ email, password: "correct-horse-9", name: "lazar" }) }), `more-${Date.now()}@test.dev`);
await page.goto(BASE + "/"); await page.waitForTimeout(3500);
await page.getByRole("button", { name: "Skip" }).click().catch(() => {});
// maps ahead: which states
const pick = await page.evaluate(async () => {
  const { statesAhead } = await import("/src/lib/maps-ahead.ts");
  const { loadMeta } = await import("/src/lib/atlas-model.ts");
  const meta = loadMeta ? await loadMeta() : null;
  const states = meta?.states ?? [];
  const ks = statesAhead({ lat: 38.5, lon: -98.5 }, null, states).map((s) => s.abbr);
  const kc = statesAhead({ lat: 39.1, lon: -94.6 }, null, states).map((s) => s.abbr);
  const east = statesAhead({ lat: 38.5, lon: -95.0 }, 90, states).map((s) => s.abbr);
  return { n: states.length, ks, kc, east };
});
console.log("maps ahead:", JSON.stringify(pick));
check("middle of Kansas: just Kansas", pick.ks.join() === "KS", pick);
check("Kansas City: Kansas and Missouri", pick.kc.includes("KS") && pick.kc.includes("MO") && pick.kc.length <= 3, pick);
check("heading east near the line: Missouri too", pick.east.includes("MO"), pick);
const ok = await page.evaluate(async () => { const { bigDownloadOk } = await import("/src/lib/power.ts"); return { wifi: await bigDownloadOk(false), any: await bigDownloadOk(true) }; });
check("no Wi-Fi known on the web: nothing big downloads in Wi-Fi mode", ok.wifi === false && ok.any === true, ok);
const title = await page.evaluate(async () => { const { noteTitle } = await import("/src/lib/track-note.ts"); return [noteTitle(3, 25, 42.4), noteTitle(1, 0, 0.3), noteTitle(0, 0, 0)]; });
check("notification title", title[0] === "3 places · 25 pts · 42 mi today" && title[1] === "1 place today" && title[2] === "Tracking your trip", title);
// settings: offline maps section
await page.evaluate(async () => { const m = await import("/src/lib/sheet-back.ts"); m.hideCoveringSheet?.(); });
await page.goto(BASE + "/?settings=atlas").catch(() => {});
await page.waitForTimeout(2500);
let found = await page.getByRole("radiogroup", { name: "Save maps ahead" }).count();
if (!found) {
  // Settings lives in a sheet: open the Offline maps page if there is one.
  const link = page.getByRole("button", { name: /Offline maps/i }).first();
  if (await link.count()) { await link.click(); await page.waitForTimeout(1000); }
  found = await page.getByRole("radiogroup", { name: "Save maps ahead" }).count();
}
check("Settings: Save maps ahead control", found === 1, found);
if (found) {
  const group = page.getByRole("radiogroup", { name: "Save maps ahead" });
  check("defaults to On Wi-Fi", (await group.getByRole("radio", { name: "On Wi-Fi" }).getAttribute("aria-checked")) === "true");
  await group.getByRole("radio", { name: "Off" }).click();
  const stored = await page.evaluate(() => JSON.parse(localStorage.getItem("atlas.drive-settings") || "{}").mapsAhead);
  check("Off is kept", stored === "off", stored);
  await group.getByRole("radio", { name: "On Wi-Fi" }).click();
  await group.scrollIntoViewIfNeeded();
  await page.screenshot({ path: "tests/browser/.run/sc/maps-ahead.png" });
}
check("no page errors", !errs.length, errs);
await browser.close();
