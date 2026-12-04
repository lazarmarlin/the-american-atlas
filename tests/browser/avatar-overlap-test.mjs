import { chromium } from "playwright";
const BASE = "http://127.0.0.1:8080";
const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH || undefined, args: ["--use-gl=swiftshader", "--enable-webgl", "--ignore-gpu-blocklist"] });
let fails = 0; const check = (l, c, x) => { if (!c) fails++; console.log((c ? "PASS " : "FAIL ") + l, c ? "" : JSON.stringify(x ?? "").slice(0, 400)); };
const ctx = await browser.newContext({ viewport: { width: 412, height: 915 }, deviceScaleFactor: 1.75, permissions: ["geolocation"], geolocation: { latitude: 40.0, longitude: -83.0 } });
await ctx.route(/openfreemap/, (r) => r.fulfill({ contentType: "application/json", body: JSON.stringify({ version: 8, sources: {}, layers: [] }) }));
await ctx.route(/open-meteo/, (r) => r.fulfill({ contentType: "application/json", body: "[]" }));
const p = await ctx.newPage(); const errs = []; p.on("pageerror", (e) => errs.push(e.message));
await p.goto(BASE + "/"); await p.waitForTimeout(3500);
await p.evaluate(async () => fetch("/api/auth/sign-up/email", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ email: "av-" + Date.now() + "@test.dev", password: "correct-horse-9", name: "lazar" }) }));
await p.goto(BASE + "/"); await p.waitForTimeout(3000); await p.getByRole("button", { name: "Skip" }).click().catch(() => {});
await p.evaluate(async () => { const { useSettings } = await import("/src/lib/atlas-settings.ts"); useSettings.getState().setTrackTravel(true); });
await p.reload(); await p.waitForFunction(() => typeof window.atlasPushFixes === "function", null, { timeout: 30000 }); await p.waitForTimeout(8000);
await p.evaluate(() => window.atlasPushFixes([{ lat: 40.0, lon: -83.0, t: Date.now() }]));
await p.getByRole("button", { name: "Move the menu down" }).click().catch(() => {}); await p.waitForTimeout(1000);
// Overlap: the messages button and the minus button.
const rects = await p.evaluate(() => {
  const r = (el) => { const b = el.getBoundingClientRect(); return { l: b.left, t: b.top, r: b.right, b: b.bottom }; };
  const mail = [...document.querySelectorAll("button")].find((b) => /^Messages/.test(b.getAttribute("aria-label") ?? ""));
  const minus = document.querySelector(".maplibregl-ctrl-zoom-out");
  const attrib = document.querySelector(".maplibregl-ctrl-attrib");
  return { mail: mail && r(mail), minus: minus && r(minus), attrib: attrib && r(attrib) };
});
const hit = (a, b) => a.l < b.r && a.r > b.l && a.t < b.b && a.b > b.t;
console.log(JSON.stringify(rects));
check("messages and minus buttons don't overlap", rects.mail && rects.minus && !hit(rects.mail, rects.minus), rects);
check("the minus sits above the button row", rects.minus.b <= rects.mail.t + 1, rects);
await p.screenshot({ path: "tests/browser/.run/games/controls.png" });
// Avatar size: the same on screen at zoom 6 and in, smaller zoomed right out.
const size = await p.evaluate(() => JSON.stringify(window.__atlasMap.getLayoutProperty("you-dot", "icon-size")));
check("your marker scales with zoom (full size from 5.7)", /interpolate/.test(size) && /5\.7,(1|\["\*",1,)/.test(size.replace(/\s/g, "")), size);
for (const [z, name] of [[6, "z6"], [2, "z2"]]) {
  await p.evaluate((z) => window.__atlasMap.jumpTo({ center: [-90, 38], zoom: z }), z);
  await p.waitForTimeout(1500);
  await p.screenshot({ path: `tests/browser/.run/games/avatar-${name}.png` });
}
check("no page errors", !errs.length, errs);
console.log(fails ? `${fails} FAILED` : "ALL PASS");
await browser.close();
