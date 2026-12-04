import { chromium } from "playwright";
const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH || undefined, args: ["--use-gl=swiftshader","--enable-webgl","--ignore-gpu-blocklist"] });
const check = (l, c, x) => console.log((c ? "PASS " : "FAIL ") + l, c ? "" : JSON.stringify(x));
const ctx = await browser.newContext({ viewport: { width: 420, height: 860 } });
await ctx.route(/openfreemap/, (r) => r.fulfill({ contentType: "application/json", body: JSON.stringify({ version: 8, sources: {}, layers: [] }) }));
const page = await ctx.newPage(); page.on("pageerror", (e) => console.log("ERR", e.message));
await page.goto("http://127.0.0.1:8080/"); await page.waitForTimeout(6000);
await page.evaluate(async () => fetch("/api/auth/sign-up/email", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ email: `n-${Date.now()}@test.dev`, password: "correct-horse-9", name: "n" }) }));
await page.goto("http://127.0.0.1:8080/"); await page.waitForTimeout(3000); await page.getByRole("button", { name: "Skip" }).click().catch(() => {});
// Pick Kansas by tapping it on the map
await page.evaluate(() => window.__atlasMap.jumpTo({ center: [-98.4, 38.5], zoom: 6.3 })); await page.waitForTimeout(1500);
await page.mouse.click(210, 230); await page.waitForTimeout(5000);
const z = await page.evaluate(() => window.__atlasMap.getZoom());
const ids = await page.evaluate(async () => {
  const map = window.__atlasMap;
  await new Promise((r) => (map.loaded() ? r() : map.once("idle", r)));
  await new Promise((r) => setTimeout(r, 1500));
  const layers = map.getStyle().layers.map((l) => l.id).filter((id) => /place|offer/.test(id));
  return map.queryRenderedFeatures({ layers }).map((f) => f.properties.id);
});
check(`Kansas at state zoom (${z.toFixed(1)}): Nicodemus is drawn`, ids.includes("p:historic:KS:nicodemus"), ids.filter((i) => /historic/.test(i)).slice(0, 5));
check("an ordinary historic site is still hidden at that zoom", !ids.some((i) => i.startsWith("p:historic:KS:") && i !== "p:historic:KS:nicodemus" && i !== "p:historic:KS:brownvboardofeducationnationalhistoricsite"), ids.filter((i) => i.startsWith("p:historic:KS:")));
const p2 = await page.evaluate(() => { const p = window.__atlasMap.project([-99.6175, 39.3908]); return [p.x, p.y]; });
await page.screenshot({ path: "tests/browser/.run/nps-ks.png", clip: { x: Math.max(0, p2[0] - 120), y: Math.max(0, p2[1] - 90), width: 240, height: 180 } });
await browser.close();
