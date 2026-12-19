// Explorer x Cryptid Hunt: a ghost town after dark is haunted. Ghost spawns there (phone and server agree),
// the EMF meter climbs to 5 when you stand at it, a spirit photo comes out of your camera, and the catch checks out.
import { chromium } from "playwright";
const BASE = "http://127.0.0.1:8080";
let fails = 0; const check = (l, c, x) => { if (!c) fails++; console.log((c ? "PASS " : "FAIL ") + l, c ? "" : JSON.stringify(x ?? "").slice(0, 600)); };

const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH || undefined });
// Find a ghost town where it's dark now with a ghost in it this window, that takes no gear.
const probe = await browser.newPage();
await probe.goto(BASE + "/"); await probe.waitForTimeout(2500);
const pick = await probe.evaluate(async () => {
  const c = await import("/src/lib/cryptids.ts"); const h = await import("/src/lib/haunted.ts"); const s = await import("/src/lib/hunt-states.ts"); const g = await import("/src/lib/hunt-supplies.ts");
  const all = (await import("/src/lib/haunted-spots.json")).default;
  const win = c.windowOf(Date.now());
  for (const tile of Object.keys(all)) {
    const spots = h.hauntSpots(tile);
    for (const sp of c.spawnsFor(spots, win, s.huntStateOf, undefined, false, 1)) {
      if (!h.hauntedHour(c.sunHour(Date.now(), sp.spot[4]))) continue;
      if (!c.isGhost(sp.creature) || g.gearFor(sp.creature).length) continue;
      // Not the last minutes of the window.
      if ((win + 1) * c.WINDOW_MS - Date.now() < 90_000) return { wait: true };
      return { tile, spot: sp.spot, ghost: sp.creature.id };
    }
  }
  return null;
});
await probe.close();
check("a haunted ghost town with a ghost in it right now", pick && pick.spot, pick);
if (!pick?.spot) { await browser.close(); process.exit(1); }
const [id, , town, lat, lon] = pick.spot;
console.log("   ", town, pick.ghost, pick.tile);

const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, permissions: ["geolocation"], geolocation: { latitude: lat, longitude: lon, accuracy: 8 } });
await ctx.route(/openfreemap/, (r) => r.fulfill({ contentType: "application/json", body: JSON.stringify({ version: 8, sources: {}, layers: [] }) }));
await ctx.route(/open-meteo/, (r) => r.fulfill({ contentType: "application/json", body: "[]" }));
const page = await ctx.newPage(); const errs = []; page.on("pageerror", (e) => errs.push(e.message));
await page.goto(BASE + "/"); await page.waitForTimeout(3000);
await page.evaluate(async (email) => fetch("/api/auth/sign-up/email", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ email, password: "correct-horse-9", name: "ghosthunter" }) }), `ghost-${Date.now().toString(36)}@test.dev`);
await page.goto(BASE + "/"); await page.waitForTimeout(3500);
await page.getByRole("button", { name: "Skip" }).click().catch(() => {});
const call = (mod, fn, data) => page.evaluate(async ([mod, fn, data]) => { try { const m = await import(mod); return { ok: await m[fn](data === undefined ? undefined : { data }) }; } catch (e) { return { err: String(e?.message ?? e) } } }, [mod, fn, data]);

// The area's file (a far-off trailhead only: the ghost town comes from haunted.ts on both sides).
check("seed the area", !(await call("/src/lib/hunt.ts", "devHuntSpots", { tile: pick.tile, spots: [["osm:n7770001", "woods", "Far trail", lat + 0.02, lon]] })).err);

await page.getByRole("navigation", { name: "Main" }).getByRole("button", { name: "Map" }).click().catch(() => {}); await page.getByRole("button", { name: "Cryptid Hunt" }).click(); await page.getByTestId("emf-meter").waitFor({ timeout: 20000 }).catch(async () => console.log("   tiles:", await page.evaluate(async () => [...(await import("/src/lib/hunt-tiles.ts")).spotCache.entries()].map(([k, v]) => [k, v.spots.length]))));
const delivery = page.getByRole("dialog", { name: /Delivery System$/ });
if (await delivery.count()) { await delivery.getByRole("button").last().click(); await page.waitForTimeout(500); }
const meter = page.getByTestId("emf-meter");
check("the EMF meter shows in a haunted ghost town", await meter.isVisible(), await page.getByRole("status").filter({ hasText: "Cryptid Hunt" }).innerText().catch(() => ""));
check("it names the town", (await meter.innerText()).includes(town), await meter.innerText());
const level = Number(await meter.getByRole("meter").getAttribute("aria-valuenow"));
check("standing at it: 5 bars", level === 5, level);
check("the sighting is a ghost", /Something .* near the ruins/i.test(await page.getByRole("status").filter({ hasText: "Cryptid Hunt" }).innerText()));

// A spirit photo from a plain gray picture.
const png = Buffer.from(await page.evaluate(async () => { const c = document.createElement("canvas"); c.width = 640; c.height = 480; const g = c.getContext("2d"); g.fillStyle = "#334"; g.fillRect(0, 0, 640, 480); const b = await new Promise((r) => c.toBlob(r, "image/png")); return [...new Uint8Array(await b.arrayBuffer())]; }));
await page.getByTestId("spirit-photo-input").setInputFiles({ name: "night.png", mimeType: "image/png", buffer: png });
await page.waitForTimeout(1500);
const photo = page.getByTestId("spirit-photo");
check("a spirit photo comes out", await photo.isVisible());
const glows = await photo.evaluate(async (img) => { await img.decode(); const c = document.createElement("canvas"); c.width = img.naturalWidth; c.height = img.naturalHeight; const g = c.getContext("2d"); g.drawImage(img, 0, 0); const d = g.getImageData(0, 0, c.width, c.height).data; let bright = 0; for (let i = 0; i < d.length; i += 4) if (d[i] + d[i + 1] + d[i + 2] > 300) bright++; return bright; });
check("with something in it that wasn't there", glows > 500, glows);
await page.screenshot({ path: "tests/browser/.run/haunted.png" });

// The server agrees there's a ghost here.
const caught = await call("/src/lib/hunt.ts", "catchCryptid", { spot: id, tile: pick.tile, lat, lon });
check("the catch checks out on the server", caught.ok && JSON.stringify(caught.ok).includes(pick.ghost), caught);
check("no page errors", errs.length === 0, errs);
await browser.close();
console.log(fails ? `${fails} FAILED` : "ALL PASS");
process.exit(fails ? 1 : 0);
