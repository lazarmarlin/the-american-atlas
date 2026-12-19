// Developing on the server: quick changes nothing, by eye adds at most 3 quality, the full process at most 6,
// and a near-perfect full process saves a blurry photo at the bottom of clear (55). Once only.
import { chromium } from "playwright";
const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH || undefined });
let fails = 0; const check = (l, c, x) => { if (!c) fails++; console.log((c ? "PASS " : "FAIL ") + l, c ? "" : JSON.stringify(x ?? "").slice(0, 300)); };
const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, geolocation: { latitude: 45.6366, longitude: -89.4121, accuracy: 8 }, permissions: ["geolocation"] });
const page = await ctx.newPage(); const errs = []; page.on("pageerror", (e) => errs.push(e.message));
await page.goto("http://127.0.0.1:8080/"); await page.waitForTimeout(2500);
await page.evaluate(async (email) => fetch("/api/auth/sign-up/email", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ email, password: "correct-horse-9", name: "dv" }) }), `dv-${Date.now()}@test.dev`);
const r = await page.evaluate(async () => {
  const H = { lat: 45.6366, lon: -89.4121 }; const ft = (f, lat = true) => (lat ? f / 364000 : f / (364000 * Math.cos((H.lat * Math.PI) / 180)));
  const { huntTile } = await import("/src/lib/cryptids.ts"); const tile = huntTile(H.lat, H.lon);
  const hunt = await import("/src/lib/hunt.ts"); const b = await import("/src/lib/bounty.ts");
  const spots = []; for (let i = 0; i < 35; i++) spots.push([`osm:n${350000 + i}`, i % 2 ? "woods" : "park", `Spot ${i}`, +(H.lat + ft(400 + (i % 5) * 300)).toFixed(5), +(H.lon + ft((i % 7) * 200, false)).toFixed(5)]);
  await hunt.devHuntSpots({ data: { tile, spots } });
  const ids = [];
  for (const s of spots) { if (ids.length >= 4) break; const sp = await hunt.catchCryptid({ data: { tile, spot: s[0], lat: s[3], lon: s[4], accuracy: 5, county: "" } }).catch(() => null); if (sp) ids.push(sp.id); }
  const go = (id, mode, score) => b.developPhoto({ data: { id, mode, score } }).then((x) => x, (e) => ({ err: e.message }));
  return { n: ids.length, quick: await go(ids[0], "quick", 1), timing: await go(ids[1], "timing", 1), fullSave: await go(ids[2], "full", 0.9), fullMeh: await go(ids[3], "full", 0.5), again: await go(ids[0], "timing", 1) };
});
check("four catches (filed blurry)", r.n === 4, r.n);
check("quick: no change", r.quick.added === 0 && !r.quick.saved, r.quick);
check("by eye: a little (at most 3)", r.timing.added > 0 && r.timing.added <= 3 && !r.timing.clear, r.timing);
check("full process, nearly perfect: a blurry one saved, clear", r.fullSave.saved && r.fullSave.clear, r.fullSave);
check("full process, so-so: a little, still blurry", !r.fullMeh.saved && !r.fullMeh.clear && r.fullMeh.added <= 3, r.fullMeh);
check("once only", /Already developed/.test(r.again.err ?? ""), r.again);
check("no page errors", !errs.length, errs);
await browser.close();
console.log(fails ? `${fails} FAILED` : "ALL PASS");
