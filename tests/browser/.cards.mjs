// Sightings from the Hunt: the Cards screen (collection, packs, building a deck, printing).
import { chromium } from "playwright";
const BASE = "http://127.0.0.1:8080";
let fails = 0; const check = (l, c, x) => { if (!c) fails++; console.log((c ? "PASS " : "FAIL ") + l, c ? "" : JSON.stringify(x ?? "")); };
const browser = await chromium.launch({ executablePath: "/usr/bin/google-chrome" });
const stamp = Date.now().toString(36);
async function person(tag) {
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, permissions: ["geolocation"], geolocation: { latitude: 40.0, longitude: -105.0 } });
  await ctx.route(/openfreemap/, (r) => r.fulfill({ contentType: "application/json", body: JSON.stringify({ version: 8, sources: {}, layers: [] }) }));
  const page = await ctx.newPage(); const errs = []; page.on("pageerror", (e) => errs.push(e.message));
  await page.goto(BASE + "/"); await page.waitForTimeout(2500);
  await page.evaluate(async (email) => fetch("/api/auth/sign-up/email", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ email, password: "correct-horse-9", name: email.split("-")[0] }) }), `${tag}-${stamp}@test.dev`);
  await page.goto(BASE + "/"); await page.waitForTimeout(3000);
  await page.getByRole("button", { name: "Skip" }).click().catch(() => {});
  const call = (mod, fn, data) => page.evaluate(async ([mod, fn, data]) => { try { const m = await import(mod); return { ok: await m[fn](data === undefined ? undefined : { data }) }; } catch (e) { return { err: String(e?.message ?? e) }; } }, [mod, fn, data]);
  return { page, call, errs, ctx };
}
const A = await person("cara");
const p = A.page;
await p.getByRole("navigation", { name: "Main" }).getByRole("button", { name: /^Map/ }).click().catch(() => {}); await p.waitForTimeout(1500);
await p.getByRole("button", { name: "Cryptid Hunt" }).click(); await p.waitForTimeout(4000);
await p.getByRole("button", { name: "Sightings cards" }).click(); await p.getByTestId("sg-screen").waitFor({ timeout: 15000 }); await p.waitForTimeout(800);
await p.getByRole("tab", { name: "Collection" }).click(); await p.waitForTimeout(2000);
for (const name of ["Snowbound Bigfoot", "Goatman on Halloween", "Spotlight"]) {
  await p.getByTestId("sg-collection").getByRole("button", { name: new RegExp("^" + name) }).first().click(); await p.waitForTimeout(1500);
  await p.screenshot({ path: `tests/browser/.run/sc/new-${name.split(" ")[0]}.png` });
  await p.getByRole("dialog", { name: "Card", exact: true }).click({ position: { x: 10, y: 10 } }); await p.waitForTimeout(400);
}
await p.screenshot({ path: "tests/browser/.run/sc/new-grid.png" });
console.log("errs", A.errs);
await browser.close();
