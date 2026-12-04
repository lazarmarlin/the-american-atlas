import { chromium } from "playwright";
const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH || undefined });
const check = (l, c, x) => console.log((c ? "PASS " : "FAIL ") + l, c ? "" : JSON.stringify(x ?? "").slice(0, 300));
const ctx = await browser.newContext({ viewport: { width: 360, height: 780 } });
// Pretend to be the Android app, with a fake updater and a newer release on GitHub.
await ctx.addInitScript(() => {
  window.__calls = [];
  window.Capacitor = { isNativePlatform: () => true, getPlatform: () => "android", isPluginAvailable: () => true, registerPlugin: undefined };
});
await ctx.route(/api\.github\.com\/repos\/.*\/releases\/latest/, (r) => r.fulfill({ contentType: "application/json", body: JSON.stringify({ tag_name: "build-999", body: "New stuff", assets: [{ name: "american-atlas.apk", browser_download_url: "https://github.com/lazarmarlin/the-american-atlas/releases/download/build-999/american-atlas.apk", size: 15000000 }] }) }));
const page = await ctx.newPage(); const errs = []; page.on("pageerror", (e) => errs.push(e.message));
await page.goto("http://127.0.0.1:8080/"); await page.waitForTimeout(4000);
// drive the store directly with a mocked plugin (the native side only exists on the phone)
const r = await page.evaluate(async () => {
  const core = await import("/node_modules/.vite/deps/@capacitor_core.js").catch(() => null);
  const mod = await import("/src/lib/app-update.ts");
  return { has: typeof mod.installReadyUpdate === "function" && typeof mod.lastInstallError === "function" };
});
check("update module exposes the self-update calls", r.has, r);
check("no page errors", !errs.length, errs);
await browser.close();
