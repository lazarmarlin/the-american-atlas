import { chromium } from "playwright";
const BASE = "http://127.0.0.1:8080";
let fails = 0; const check = (l, c, x) => { if (!c) fails++; console.log((c ? "PASS " : "FAIL ") + l, c ? "" : JSON.stringify(x ?? "").slice(0, 700)); };
const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH || undefined });
const page = await (await browser.newContext({ viewport: { width: 390, height: 844 } })).newPage(); const errs = []; page.on("pageerror", (e) => errs.push(e.message));
await page.goto(BASE + "/"); await page.waitForTimeout(3000);
const r = await page.evaluate(async () => {
  const o = await import("/src/lib/hunt-osm.ts"); const f = await import("/src/lib/store-plate-for.ts"); const sp = await import("/src/lib/store-plates.ts");
  const cases = [
    [{ tourism: "information", information: "visitor_centre" }, "visitors"], [{ tourism: "information", information: "office" }, "tourist-information"],
    [{ man_made: "tower", "tower:type": "observation" }, "observation-tower"], [{ leisure: "bird_hide" }, "bird-blind"], [{ amenity: "ranger_station" }, "rangers"],
    [{ aeroway: "aerodrome" }, "airport"], [{ amenity: "fire_station" }, "station"], [{ power: "plant" }, "power-plant"], [{ power: "substation" }, "substation"],
    [{ shop: "outdoor" }, "outfitters"], [{ shop: "hunting" }, "hunting"], [{ shop: "fishing" }, "tackle"], [{ shop: "farm" }, "farm-feed"],
    [{ shop: "hardware" }, "hardware"], [{ shop: "doityourself" }, "home-improvement"], [{ shop: "craft" }, "craft"],
    [{ amenity: "post_office" }, "post-office"], [{ shop: "newsagent" }, "newsstand"], [{ shop: "antiques" }, "antique"],
    [{ shop: "bakery" }, "bakery"], [{ shop: "seafood" }, "seafood"], [{ amenity: "restaurant", cuisine: "sushi" }, "seafood"], [{ man_made: "pier" }, "pier"], [{ leisure: "fishing" }, "fishing-spot"],
    [{ shop: "greengrocer" }, "produce-stand"], [{ shop: "supermarket" }, "grocery"], [{ amenity: "marketplace" }, "farmers-market"],
    [{ amenity: "cafe" }, "cafe"], [{ amenity: "cafe", cuisine: "coffee_shop" }, "coffee"], [{ amenity: "ice_cream" }, "ice-cream"], [{ shop: "confectionery" }, "candy"], [{ shop: "chocolate" }, "chocolate"],
    [{ amenity: "fast_food", cuisine: "donut" }, "donut"], [{ amenity: "restaurant", cuisine: "dessert" }, "dessert"],
    [{ amenity: "restaurant" }, "diner"], [{ amenity: "fast_food" }, "fast-food"], [{ shop: "deli" }, "deli"], [{ shop: "butcher" }, "butcher"],
  ];
  const wrong = cases.filter(([t, want]) => o.plateOf(t) !== want).map(([t, want]) => ({ t, want, got: o.plateOf(t) }));
  const allExist = cases.every(([, want]) => sp.STORE_PLATES.has(want));
  const unused = [...sp.STORE_PLATES].filter((p) => !cases.some(([, w]) => w === p));
  const fb = [
    f.plateFor(["a", "sugar", "Dunkin'", 0, 0]), f.plateFor(["a", "plaster-kit", "The Home Depot", 0, 0]), f.plateFor(["a", "meat", "Joe's", 0, 0]), f.plateFor(["a", "thermal", "Town Park", 0, 0, "the fire station", "station"]), f.plateFor(["a", "produce", "Kroger", 0, 0, null, null]),
  ];
  return { wrong, allExist, unused, fb, n: sp.STORE_PLATES.size };
});
check("every kind of place gets its own plate", r.wrong.length === 0 && r.allExist, r.wrong);
check("plates nobody gets: only the generic market", JSON.stringify(r.unused) === JSON.stringify(["market"]), r.unused);
check("older area files: a guess from the name, else by kind", JSON.stringify(r.fb) === JSON.stringify(["donut", "home-improvement", "diner", "station", "grocery"]), r.fb);
const sizes = await page.evaluate(async (names) => Promise.all(names.map(async (n) => { const res = await fetch(`/hunt-stores/${n}.webp`); return [n, res.status, (await res.blob()).size]; })), ["hardware", "airport", "donut", "market"]);
check("the plates ship with the app", sizes.every(([, st, size]) => st === 200 && size > 20000), sizes);
check("no page errors", !errs.length, errs);
console.log(fails ? `${fails} FAILED` : "ALL PASS");
await browser.close();
