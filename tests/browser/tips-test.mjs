// Townsfolk tips: set off by what's happening (three catches and never the Long Road: Nancy), once, one a
// session, dismissable; the field manual keeps them and can turn them off.
import { chromium } from "playwright";
const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH || undefined });
let fails = 0; const check = (l, c, x) => { if (!c) fails++; console.log((c ? "PASS " : "FAIL ") + l, c ? "" : JSON.stringify(x ?? "").slice(0, 300)); };
const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, geolocation: { latitude: 45.6366, longitude: -89.4121, accuracy: 8 }, permissions: ["geolocation"] });
const page = await ctx.newPage(); const errs = []; page.on("pageerror", (e) => errs.push(e.message));
await page.goto("http://127.0.0.1:8080/?townfirst=0"); await page.waitForTimeout(2500);
await page.evaluate(() => localStorage.setItem("hunt-walkthrough", "done"));
await page.evaluate(async (email) => fetch("/api/auth/sign-up/email", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ email, password: "correct-horse-9", name: "tp" }) }), `tp-${Date.now()}@test.dev`);
const n = await page.evaluate(async () => {
  const H = { lat: 45.6366, lon: -89.4121 }; const ft = (f, lat = true) => (lat ? f / 364000 : f / (364000 * Math.cos((H.lat * Math.PI) / 180)));
  const { huntTile } = await import("/src/lib/cryptids.ts"); const tile = huntTile(H.lat, H.lon);
  const hunt = await import("/src/lib/hunt.ts");
  const spots = []; for (let i = 0; i < 40; i++) spots.push([`osm:n${340000 + i}`, i % 2 ? "woods" : "park", `Spot ${i}`, +(H.lat + ft(400 + (i % 5) * 300)).toFixed(5), +(H.lon + ft((i % 7) * 200, false)).toFixed(5)]);
  await hunt.devHuntSpots({ data: { tile, spots } });
  let n = 0;
  for (const s of spots) { if (n >= 3) break; if (await hunt.catchCryptid({ data: { tile, spot: s[0], lat: s[3], lon: s[4], accuracy: 5, county: "" } }).then(() => true, () => false)) n++; }
  return n;
});
check("three catches", n === 3, n);
const hunt = () => [...document.querySelectorAll("button")].find((b) => (b.getAttribute("aria-label") || b.textContent.trim()) === "Cryptid Hunt");
const openHunt = async () => {
  await page.goto("http://127.0.0.1:8080/?townfirst=0"); await page.waitForTimeout(3000);
  await page.getByRole("button", { name: "Skip" }).click({ timeout: 4000 }).catch(() => {});
  await page.waitForFunction(`(${hunt})()`, null, { timeout: 30000 }).catch(() => {});
  await page.evaluate(`(${hunt})()?.click()`); await page.waitForTimeout(6000);
};
await openHunt();
const card = page.getByRole("region", { name: "A tip" });
await page.waitForTimeout(2500);
const said = await card.innerText().catch(() => "");
check("Nancy's tip: the Long Road", /Nancy/.test(said) && /Long Road/.test(said), said);
await page.screenshot({ path: "tests/browser/.run/sc/tip.png" });
await card.getByRole("button", { name: "Got it" }).click(); await page.waitForTimeout(400);
check("dismissed", !(await card.count()));
await openHunt();
check("one a session: nothing more this time", !(await card.count()));
const seen = await page.evaluate(() => JSON.parse(localStorage.getItem("hunt-tips-seen") ?? "[]"));
check("kept as seen (for the field manual)", seen.includes("no-road"), seen);
check("no page errors", !errs.length, errs);
await browser.close();
console.log(fails ? `${fails} FAILED` : "ALL PASS");
