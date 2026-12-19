import { chromium } from "playwright";
const BASE = "http://127.0.0.1:8080";
let fails = 0; const check = (l, c, x) => { if (!c) fails++; console.log((c ? "PASS " : "FAIL ") + l, c ? "" : JSON.stringify(x ?? "").slice(0, 600)); };
const HOME = { lat: 45.6366, lon: -89.4121 };
const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH || undefined });
const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, permissions: ["geolocation"], geolocation: { latitude: HOME.lat, longitude: HOME.lon, accuracy: 8 } });
await ctx.route(/openfreemap/, (r) => r.fulfill({ contentType: "application/json", body: JSON.stringify({ version: 8, sources: {}, layers: [] }) }));
await ctx.route(/open-meteo/, (r) => r.fulfill({ contentType: "application/json", body: "[]" }));
await ctx.route(/nominatim/, (r) => r.fulfill({ contentType: "application/json", body: JSON.stringify({ address: { city: "Rhinelander" } }) }));
await ctx.route(/_serverFn\//, (route) => {
  const u = route.request().url();
  const fn = Buffer.from((u.split("/_serverFn/")[1] || "").split("?")[0], "base64").toString();
  if (!/mySpecimens/.test(fn) || !u.includes("?")) return route.continue();
  const [base, q] = u.split("?");
  const payload = '{"t":{"t":10,"i":0,"p":{"k":["data","context"],"v":[{"t":10,"i":1,"p":{"k":["lab"],"v":[{"t":2,"s":2}]},"o":0},{"t":11,"i":2,"p":{"k":["bearerToken"],"v":[{"t":2,"s":1}]},"o":0}]},"o":0},"f":127,"m":[]}';
  return route.continue({ url: base + "?payload=" + encodeURIComponent(payload) });
});
const page = await ctx.newPage(); const errs = []; page.on("pageerror", (e) => errs.push(e.message));
await page.goto(BASE + "/"); await page.waitForTimeout(3000);
await page.evaluate(async (email) => fetch("/api/auth/sign-up/email", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ email, password: "correct-horse-9", name: "Photog" }) }), `ph-${Date.now()}@test.dev`);
await page.goto(BASE + "/"); await page.waitForTimeout(3500);
await page.getByRole("button", { name: "Skip" }).click().catch(() => {});
const name = await page.evaluate(async ([lat, lon]) => {
  const { catchCryptid } = await import("/src/lib/hunt.ts");
  const { saveHuntPhoto } = await import("/src/lib/hunt-photos.ts");
  const { creatureById } = await import("/src/lib/cryptids.ts");
  const c = document.createElement("canvas"); c.width = 720; c.height = 900; const g = c.getContext("2d");
  for (let k = 0; k < 3; k++) {
    const sp = await catchCryptid({ data: { lab: true, kind: "bigfoot", lat, lon, county: "Oneida" } });
    g.fillStyle = ["#553", "#335", "#535"][k]; g.fillRect(0, 0, 720, 900);
    if (k < 2) await saveHuntPhoto(sp.id, { url: c.toDataURL("image/jpeg"), clear: k === 1, odds: 20, at: Date.now() });
  }
  return creatureById.get("bigfoot").name;
}, [HOME.lat, HOME.lon]);
await page.getByRole("navigation", { name: "Main" }).getByRole("button", { name: "Map" }).click().catch(() => {}); await page.getByRole("button", { name: "Cryptid Hunt" }).click(); await page.waitForTimeout(5000);
await page.getByRole("button", { name: "Field guide" }).click(); await page.waitForTimeout(800);
console.log(await page.evaluate(() => [...document.querySelectorAll(`[role="dialog"][aria-label="Field guide"] li button[aria-label]`)].map((b) => b.getAttribute("aria-label")).filter((l) => !/^Unknown/.test(l)).slice(0, 10)));
await page.locator(`[role="dialog"][aria-label="Field guide"] li button[aria-label^="${name}"]`).first().click(); await page.waitForTimeout(1000);
const thumbs = page.getByRole("button", { name: "See the photo" });
check("catches with photos: tappable thumbnails (2 of 3)", (await thumbs.count()) === 2, await thumbs.count());
await thumbs.first().click(); await page.waitForTimeout(600);
const v = () => page.evaluate((n) => document.querySelector(`[role="dialog"][aria-label="${n} photo"]`)?.innerText ?? "", name);
let t = await v();
check("opens big: name, traits, where and when, share button, 1 of 3", t.includes(name) && /Share/.test(t) && /of 3/.test(t) && /Oneida|·/.test(t), t);
check("the photo is shown full size", await page.evaluate((n) => { const img = document.querySelector(`[role="dialog"][aria-label="${n} photo"] img`); return img && img.getBoundingClientRect().width > 300; }, name));
await page.screenshot({ path: "tests/browser/.run/cam/catch-photo.png" });
await page.getByRole("button", { name: "Next catch" }).click(); await page.waitForTimeout(500);
t = await v();
const n1 = t.match(/(\d) of 3/)?.[1];
await page.getByRole("button", { name: "Next catch" }).click(); await page.waitForTimeout(500);
t = await v();
// All three (the catches were made in the same instant, so their order isn't fixed): one has no photo, and says so.
const seen = [t];
for (let i = 0; i < 2; i++) {
  await page.getByRole("button", { name: "Next catch" }).click(); await page.waitForTimeout(500);
  seen.push(await v());
}
check("step through catches; one with no photo says so", seen.some((x) => /No photo/.test(x)), seen);
await page.keyboard.press("Escape").catch(() => {});
await page.getByRole("button", { name: "Close" }).last().click(); await page.waitForTimeout(400);
check("close: back on the creature page", !(await v()) && (await page.getByRole("button", { name: "See the photo" }).count()) === 2);
check("no page errors", !errs.length, errs);
console.log(fails ? `${fails} FAILED` : "ALL PASS"); await browser.close();
