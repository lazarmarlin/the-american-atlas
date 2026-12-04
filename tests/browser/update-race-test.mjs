import { chromium } from "playwright";
const BASE = "http://127.0.0.1:8080";
const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH || undefined });
let fails = 0; const check = (l, c, x) => { if (!c) fails++; console.log((c ? "PASS " : "FAIL ") + l, c ? "" : JSON.stringify(x ?? "").slice(0, 500)); };
const ctx = await browser.newContext();
// A stand-in for @capacitor/core: "the Android app", with a fake updater that downloads slowly.
const FAKE_CORE = `
const listeners = [];
const log = (window.__log = []);
let files = { ready: false };
let running = 0;
async function slowDownload(kind) {
  running += 1; log.push({ start: kind, running });
  for (let p = 0; p <= 100; p += 10) { await new Promise((r) => setTimeout(r, 60)); for (const fn of listeners) fn({ percent: p, bytes: p * 150000 }); }
  running -= 1; files.ready = true; log.push({ done: kind });
}
const fakes = {
  ApkUpdater: {
    canInstall: async () => ({ allowed: true }),
    download: async () => { await slowDownload("background"); return { bytes: 15000000 }; },
    ready: async () => ({ ready: files.ready }),
    installReady: async () => { log.push({ installReady: true }); },
    install: async () => { await slowDownload("button"); log.push({ installer: true }); },
    lastError: async () => ({ message: "" }),
    openInstallSettings: async () => {},
    addListener: async (_e, fn) => { listeners.push(fn); return { remove: async () => { const i = listeners.indexOf(fn); if (i >= 0) listeners.splice(i, 1); } }; },
  },
  App: { getInfo: async () => ({ build: "100", version: "1" }), addListener: async () => ({ remove: async () => {} }) },
};
export const registerPlugin = (name) => fakes[name] ?? new Proxy({}, { get: () => async () => ({}) });
export const Capacitor = { isNativePlatform: () => true, getPlatform: () => "android", isPluginAvailable: () => true, convertFileSrc: (s) => s };
export class WebPlugin {}
export default { registerPlugin, Capacitor };
`;
await ctx.route(/@capacitor_core\.js/, (r) => r.fulfill({ contentType: "text/javascript", body: FAKE_CORE }));
await ctx.route(/api\.github\.com\/repos\/.*\/releases\/latest/, (r) => r.fulfill({ contentType: "application/json", body: JSON.stringify({ tag_name: "build-101", body: "New stuff", assets: [{ name: "american-atlas.apk", browser_download_url: "https://github.com/lazarmarlin/the-american-atlas/releases/download/build-101/american-atlas.apk", size: 15000000 }] }) }));
await ctx.route(/\/src\/lib\/native\.ts/, (r) => r.fulfill({ contentType: "text/javascript", body: 'export const nativeApp = true; export const apiOrigin = ""; export const NATIVE_SCHEME = "com.lazarmarlin.americanatlas"; export function apiUrl(p) { return p; }' }));
await ctx.route(BASE + "/__blank", (r) => r.fulfill({ contentType: "text/html", body: "<!doctype html><title>t</title>" }));
const page = await ctx.newPage(); const errs = []; page.on("pageerror", (e) => errs.push(e.message));
await page.goto(BASE + "/__blank");
const out = await page.evaluate(async () => {
  localStorage.clear();
  const mod = await import("/src/lib/app-update.ts");
  const seen = [];
  mod.useUpdate.subscribe((s) => { if (s.status === "downloading") seen.push(s.percent); });
  await mod.checkForUpdate(true);            // finds build 101 and starts the background download
  await new Promise((r) => setTimeout(r, 250)); // partway through it...
  const before = { background: mod.useUpdate.getState().background };
  await mod.installUpdate();                  // ...you tap Update
  return { before, seen, log: window.__log, state: { status: mod.useUpdate.getState().status, ready: mod.useUpdate.getState().ready, message: mod.useUpdate.getState().message } };
});
console.log(JSON.stringify(out.log));
check("the background download was running when Update was tapped", out.before.background === true, out.before);
check("no second download started (never two at once)", !out.log.some((e) => e.start === "button") && Math.max(...out.log.filter((e) => e.running).map((e) => e.running)) === 1, out.log);
check("installs from the finished download", out.log.some((e) => e.installReady) && out.state.status === "installing", out);
const backwards = out.seen.some((p, i) => i > 0 && p < out.seen[i - 1]);
check("the progress bar only moves forward", out.seen.length > 2 && !backwards, out.seen);
// Already downloaded: Update installs straight away.
const out2 = await page.evaluate(async () => {
  const mod = await import("/src/lib/app-update.ts");
  window.__log.length = 0;
  mod.useUpdate.setState({ status: "idle", ready: true, background: false });
  await mod.installUpdate();
  return { log: window.__log, status: mod.useUpdate.getState().status };
});
check("already downloaded: installs straight away, no download", out2.log.length === 1 && out2.log[0].installReady && out2.status === "installing", out2);
check("no page errors", !errs.length, errs);
console.log(fails ? `${fails} FAILED` : "ALL PASS");
await browser.close();
