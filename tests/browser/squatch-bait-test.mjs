// A dud recipe set out: the bait's used and nothing comes; a working one calls something.
import { chromium } from "playwright";
const BASE = "http://127.0.0.1:8080";
let fails = 0; const check = (n, ok, d) => { console.log((ok ? "PASS " : "FAIL ") + n + (ok || d === undefined ? "" : " :: " + JSON.stringify(d).slice(0, 400))); if (!ok) fails++; };
const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH || undefined });
const ctx = await browser.newContext({ viewport: { width: 390, height: 844 } });
const page = await ctx.newPage();
await page.goto(BASE + "/"); await page.waitForTimeout(2500);
await page.evaluate(async (email) => fetch("/api/auth/sign-up/email", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ email, password: "correct-horse-9", name: "Baiter" }) }), `bait-${Date.now()}@test.dev`);
const call = (mod, fn, data) => page.evaluate(async ([mod, fn, data]) => { try { const m = await import(mod); return { ok: await m[fn](data === undefined ? undefined : { data }) }; } catch (e) { return { err: String(e?.message ?? e) }; } }, [mod, fn, data]);
const HERE = { lat: 44.5136, lon: -88.0133 };
const tile = await page.evaluate(async ([lat, lon]) => (await import("/src/lib/cryptids.ts")).huntTile(lat, lon), [HERE.lat, HERE.lon]);
const spots = ["woods", "park", "trail", "lake", "river", "field"].map((k, i) => [`osm:n77${i}`, k, `Spot ${k}`, HERE.lat + i * 0.00002, HERE.lon]);
await call("/src/lib/hunt.ts", "devHuntSpots", { tile, spots });
const give = (item) => call("/src/lib/story.ts", "devStoryGive", { item });
await give("bait:Organic Cryptid Kale Chips");
const dud = await call("/src/lib/hunt.ts", "setBait", { spot: spots[0][0], food: "Organic Cryptid Kale Chips", lat: HERE.lat, lon: HERE.lon, tile, accuracy: 5 });
const left = (await call("/src/lib/hunt.ts", "huntBag")).ok.bait["Organic Cryptid Kale Chips"] ?? 0;
check("a dud: nothing comes, and the bait's gone", /kale chips/i.test(dud.err ?? "") && left === 0, { dud, left });
let worked = null;
for (const sp of spots) { await give("bait:Marge's Midnight Meatloaf"); const r = await call("/src/lib/hunt.ts", "setBait", { spot: sp[0], food: "Marge's Midnight Meatloaf", lat: sp[3], lon: sp[4], tile, accuracy: 5 }); if (r.ok?.out) { worked = r.ok.out; break; } else console.log("   ", sp[1], r.err); }
check("a good one calls something", worked != null, worked);
console.log(fails ? `${fails} FAILED` : "ALL PASS"); await browser.close();
