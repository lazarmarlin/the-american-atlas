// Cryptid photos go into a chat like any photo, with what it is and where: just to look at.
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
// A friend to send it to.
const friendPage = await (await browser.newContext()).newPage();
await friendPage.goto(BASE + "/"); await friendPage.waitForTimeout(2500);
await friendPage.evaluate(async (email) => fetch("/api/auth/sign-up/email", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ email, password: "correct-horse-9", name: "Pal" }) }), `pal-${Date.now()}@test.dev`);
await friendPage.goto(BASE + "/"); await friendPage.waitForTimeout(2500);
const fcall = (P, mod, fn, data) => P.evaluate(async ([mod, fn, data]) => { const m = await import(mod); return m[fn](data === undefined ? undefined : { data }); }, [mod, fn, data]);
const code = (await fcall(page, "/src/lib/friend-requests.ts", "newFriendInvite")).code;
await fcall(friendPage, "/src/lib/friends.ts", "acceptFriend", { code });
const meId = (await fcall(friendPage, "/src/lib/friends.ts", "listFriends"))[0].id;
await page.getByRole("navigation", { name: "Main" }).getByRole("button", { name: "Map" }).click().catch(() => {}); await page.getByRole("button", { name: "Cryptid Hunt" }).click(); await page.waitForTimeout(5000);
await page.getByRole("button", { name: "Field guide" }).click(); await page.waitForTimeout(800);
await page.locator(`[role="dialog"][aria-label="Field guide"] li button[aria-label^="${name}"]`).first().click(); await page.waitForTimeout(1000);
await page.getByRole("button", { name: "See the photo" }).last().click(); await page.waitForTimeout(1200);
await page.getByRole("button", { name: "Send to a chat" }).click(); await page.waitForTimeout(1500);
await page.getByRole("button", { name: /^Pal/ }).first().click(); await page.waitForTimeout(300);
await page.screenshot({ path: "tests/browser/.run/sc/cryptid-send.png" });
await page.getByRole("button", { name: "Send", exact: true }).click(); await page.waitForTimeout(3000);
const got = await fcall(friendPage, "/src/lib/messages.ts", "listThread", { thread: { kind: "friend", id: meId } });
const last = got[got.length - 1];
check("Pal gets a photo with what it is and where", last?.kind === "photo" && /^📸 Bigfoot/.test(last.body) && /Oneida/.test(last.body) && last.thumb, last && { kind: last.kind, body: last.body });
check("no page errors", !errs.length, errs);
await browser.close();
console.log(fails ? `${fails} FAILED` : "ALL PASS");
process.exit(fails ? 1 : 0);
