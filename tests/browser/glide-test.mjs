import { chromium } from "playwright";
const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH || undefined, args: ["--use-gl=swiftshader","--enable-webgl","--ignore-gpu-blocklist"] });
const check = (l, c, x) => console.log((c ? "PASS " : "FAIL ") + l, c ? "" : JSON.stringify(x ?? "").slice(0, 400));
const ctx = await browser.newContext({ viewport: { width: 360, height: 780 }, permissions: ["geolocation"], geolocation: { latitude: 38.18, longitude: -99.0 } });
await ctx.route(/openfreemap/, (r) => r.fulfill({ contentType: "application/json", body: JSON.stringify({ version: 8, sources: {}, layers: [] }) }));
const p = await ctx.newPage(); const errs = []; p.on("pageerror", (e) => errs.push(e.message));
await p.goto("http://127.0.0.1:8080/"); await p.waitForTimeout(4500);
await p.evaluate(async () => fetch("/api/auth/sign-up/email", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ email: "gl-" + Date.now() + "@test.dev", password: "correct-horse-9", name: "gl" }) }));
await p.goto("http://127.0.0.1:8080/"); await p.waitForTimeout(4000); await p.getByRole("button", { name: "Skip" }).click().catch(() => {});
await p.evaluate(async () => { const { useSettings } = await import("/src/lib/atlas-settings.ts"); useSettings.getState().setTrackTravel(true); });
await p.reload(); await p.waitForFunction(() => typeof window.atlasPushFixes === "function", null, { timeout: 30000 }); await p.waitForTimeout(3000);
await p.getByRole("button", { name: "Move the menu down" }).click().catch(() => {});
await p.getByRole("button", { name: "Drive", exact: true }).click(); await p.waitForTimeout(2000);
// Driving west at ~70 mph: a fix every second (0.0004° lon ≈ 70 mph here).
const samples = [];
let lon = -99.0;
const t0 = Date.now();
for (let i = 0; i < 12; i++) {
  await p.evaluate(([lon]) => window.atlasPushFixes([{ lat: 38.18, lon, t: Date.now() }]), [lon]);
  for (let j = 0; j < 5; j++) {
    await p.waitForTimeout(200);
    samples.push(await p.evaluate(() => { const m = window.__atlasMap; const d = m.getSource("you").serialize().data.features[0]?.geometry.coordinates; return { dot: d ? d[0] : null, cam: m.getCenter().lng }; }));
  }
  lon -= 0.0004;
}
const dots = samples.map((s) => s.dot).filter((v) => v != null);
const cams = samples.map((s) => s.cam);
const distinctDots = new Set(dots.map((v) => v.toFixed(6))).size;
const distinctCams = new Set(cams.map((v) => v.toFixed(6))).size;
const maxDotStep = Math.max(...dots.slice(1).map((v, i) => Math.abs(v - dots[i])));
console.log("samples", samples.length, "distinct dot", distinctDots, "distinct camera", distinctCams, "largest dot step", maxDotStep.toFixed(6));
check("the dot moves with every fix, gliding (no long stalls then jumps)", distinctDots >= 40 && maxDotStep < 0.0004, { distinctDots, maxDotStep });
check("the camera glides with it while driving", distinctCams >= 40, { distinctCams });
const lastDot = dots.at(-1), trailHead = await p.evaluate(async () => { const { useGhost } = await import("/src/lib/ghost-trail.ts"); const l = useGhost.getState().live; return l.at(-1)?.lon; });
check("the dot ends at the trail's head", Math.abs(lastDot - trailHead) < 0.00005, { lastDot, trailHead });
check("no page errors", !errs.length, errs);
await browser.close();
