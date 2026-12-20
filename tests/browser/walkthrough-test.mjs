// The first-day walkthrough: a new player lands at Luann's counter; she gives the town and a tip about a
// spot that's out now and holds it; I'll go look heads out; back in town she asks if you're still looking;
// after the first catch, Hal's binoculars (once), selling, and the card table; then what's next.
import { chromium } from "playwright";
const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH || undefined });
let fails = 0; const check = (l, c, x) => { if (!c) fails++; console.log((c ? "PASS " : "FAIL ") + l, c ? "" : JSON.stringify(x ?? "").slice(0, 300)); };
const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, geolocation: { latitude: 45.6366, longitude: -89.4121, accuracy: 8 }, permissions: ["geolocation"] });
const page = await ctx.newPage(); await page.addInitScript(() => localStorage.setItem("hunt-town-all-open", "1")); const errs = []; page.on("pageerror", (e) => errs.push(e.message));
await page.goto("http://127.0.0.1:8080/?hollowcreek=1&townfirst=1"); await page.waitForTimeout(3000);
await page.evaluate(async (email) => fetch("/api/auth/sign-up/email", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ email, password: "correct-horse-9", name: "tf" }) }), `tf-${Date.now()}@test.dev`);
// Forty spots right around you (as the hunt test seeds them), so something's out this window.
await page.evaluate(async () => {
  const H = { lat: 45.6366, lon: -89.4121 }; const ft = (f, lat = true) => (lat ? f / 364000 : f / (364000 * Math.cos((H.lat * Math.PI) / 180)));
  const tile = (await import("/src/lib/cryptids.ts")).huntTile(H.lat, H.lon);
  const spots = []; for (let i = 0; i < 40; i++) spots.push([`osm:n${300000 + i}`, i % 2 ? "woods" : "park", `Spot ${i}`, +(H.lat + ft(400 + (i % 5) * 300)).toFixed(5), +(H.lon + ft((i % 7) * 200, false)).toFixed(5)]);
  await (await import("/src/lib/hunt.ts")).devHuntSpots({ data: { tile, spots } });
});
const hunt = () => [...document.querySelectorAll("button")].find((b) => (b.getAttribute("aria-label") || b.textContent.trim()) === "Cryptid Hunt");
const openHunt = async () => {
  await page.goto("http://127.0.0.1:8080/?hollowcreek=1&townfirst=1"); await page.waitForTimeout(3000);
  await page.getByRole("button", { name: "Skip" }).click({ timeout: 4000 }).catch(() => {});
  await page.waitForFunction(`(${hunt})()`, null, { timeout: 30000 }).catch(() => {});
  await page.evaluate(`(${hunt})()?.click()`); await page.waitForTimeout(6000);
};
await openHunt();
const town = page.getByRole("dialog", { name: "Hollow Creek" });
const card = town.getByRole("region", { name: "Luann’s walkthrough" });
check("a new player lands at Luann's", await card.isVisible() && (await town.getByText("Luann’s Diner").count()) > 0);
const said = [];
for (let n = 0; n < 4 && (await card.getByRole("button", { name: "Next" }).count()); n++) {
  await page.waitForTimeout(1800); said.push(await card.innerText().catch(() => ""));
  await card.getByRole("button", { name: "Next" }).click(); await page.waitForTimeout(400);
}
await page.waitForTimeout(2500); // her last line types out
const tip = await card.innerText();
check("she gives the town in three lines", said.some((s) => /Bureau pays for photos/.test(s)) || /Bureau pays/.test(said.join(" ")), said);
check("her tip names a spot out now", /Somebody saw something by Spot \d+/.test(tip), tip);
await page.screenshot({ path: "tests/browser/.run/sc/walk-diner.png" });
await card.getByRole("button", { name: "I’ll go look" }).click(); await page.waitForTimeout(2000);
check("I'll go look heads out to the map", !(await town.isVisible()));
const holds = await page.evaluate(async () => (await import("/src/lib/hunt.ts")).myHolds());
check("her tip is held for you", holds.holds.length === 1, holds);
await page.getByRole("button", { name: "Into town" }).click(); await page.waitForTimeout(2500);
const still = await card.innerText().catch(() => "");
check("back in town: still looking?", /Still looking\? It’s out at Spot \d+/.test(still), still);
// The first catch.
// The first catch: the held one, at its spot.
const caught = await page.evaluate(async (h) => {
  const H = { lat: 45.6366, lon: -89.4121 }; const ft = (f, lat = true) => (lat ? f / 364000 : f / (364000 * Math.cos((H.lat * Math.PI) / 180)));
  const i = Number(h.spot.replace("osm:n", "")) - 300000;
  const lat = +(H.lat + ft(400 + (i % 5) * 300)).toFixed(5), lon = +(H.lon + ft((i % 7) * 200, false)).toFixed(5);
  const { catchCryptid } = await import("/src/lib/hunt.ts");
  return catchCryptid({ data: { tile: h.tile, spot: h.spot, lat, lon, accuracy: 5, county: "", saw: h.creature } }).then((s) => s.kind, (e) => "error: " + e.message);
}, holds.holds[0]);
check("the held one can be caught", caught === holds.holds[0].creature, caught);
// The first photo ever sold: the town pays a welcome (double, up to $50 more).
const sale = await page.evaluate(async () => {
  const { mySpecimens } = await import("/src/lib/hunt.ts"); const b = await import("/src/lib/bounty.ts");
  const sp = (await mySpecimens({ data: {} }))[0];
  await b.filePhoto({ data: { id: sp.id, clear: false } });
  const offers = await b.photoOffers({ data: { id: sp.id, clear: false, state: "WI" } });
  const r = await b.sellPhoto({ data: { id: sp.id, clear: false, state: "WI", to: "bureau" } });
  return { offer: offers.bureau?.amount, got: r.amount };
});
check("the first photo sold pays a welcome", sale.got === sale.offer + Math.min(50, sale.offer), sale);
await openHunt();
await page.waitForTimeout(1500);
const lines = [];
for (let n = 0; n < 5; n++) {
  await page.waitForTimeout(1800);
  lines.push(await card.innerText().catch(() => ""));
  if (!(await card.getByRole("button", { name: "Next" }).count())) break;
  await card.getByRole("button", { name: "Next" }).click();
}
const all = lines.join(" | ");
check("after the first catch she says so", /Your first one/.test(all), all.slice(0, 300));
check("Hal gives binoculars", /binoculars, on the house/.test(all), all.slice(0, 400));
check("she says how to sell the photo", /sell it/.test(all));
const bag = await page.evaluate(async () => (await import("/src/lib/hunt.ts")).huntBag());
check("the binoculars are in the bag", JSON.stringify(bag).includes("binoculars"), JSON.stringify(bag).slice(0, 200));
const twice = await page.evaluate(async () => (await import("/src/lib/hunt.ts")).walkthroughGift());
check("the gift only comes once", twice.given === false, twice);
await page.screenshot({ path: "tests/browser/.run/sc/walk-caught.png" });
await card.getByRole("button", { name: "Later" }).click(); await page.waitForTimeout(7000);
const next = await card.innerText().catch(() => "");
check("then what's next", /field manual/.test(next), next);
await card.getByRole("button", { name: "Thanks, Luann" }).click(); await page.waitForTimeout(500);
check("and it's done", !(await card.count()));
await openHunt();
check("it doesn't come back", !(await card.count()));
// An old hand (catches, no walkthrough yet) never sees it.
await page.evaluate(() => localStorage.removeItem("hunt-walkthrough"));
await openHunt();
check("an old hand never sees it", !(await card.count()));
check("no page errors", !errs.length, errs);
await browser.close();
console.log(fails ? `${fails} FAILED` : "ALL PASS");
