import { chromium } from "playwright";
const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH || undefined, args: ["--use-gl=swiftshader","--enable-webgl","--ignore-gpu-blocklist"] });
const check = (l, c, x) => console.log((c ? "PASS " : "FAIL ") + l, c ? "" : JSON.stringify(x ?? "").slice(0, 400));
// An iPhone on its side: notch on the left.
const ctx = await browser.newContext({ viewport: { width: 844, height: 390 }, permissions: ["geolocation"], geolocation: { latitude: 38.0, longitude: -98.8 } });
await ctx.route(/openfreemap/, (r) => r.fulfill({ contentType: "application/json", body: JSON.stringify({ version: 8, sources: {}, layers: [] }) }));
const p = await ctx.newPage(); const errs = []; p.on("pageerror", (e) => errs.push(e.message));
const cdp = await ctx.newCDPSession(p);
try { await cdp.send("Emulation.setSafeAreaInsetsOverride", { insets: { left: 47, right: 47, top: 0, bottom: 21 } }); console.log("insets emulated"); } catch (e) { console.log("no inset emulation:", e.message); }
await p.goto("http://127.0.0.1:8080/"); await p.waitForTimeout(4500);
await p.evaluate(async () => fetch("/api/auth/sign-up/email", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ email: "nt-" + Date.now() + "@test.dev", password: "correct-horse-9", name: "nt" }) }));
await p.goto("http://127.0.0.1:8080/"); await p.waitForTimeout(5000); await p.getByRole("button", { name: "Skip" }).click().catch(() => {});
const inset = await p.evaluate(() => { const d = document.createElement("div"); d.style.paddingLeft = "env(safe-area-inset-left)"; document.body.append(d); const v = getComputedStyle(d).paddingLeft; d.remove(); return v; });
console.log("safe-area-inset-left =", inset);
await p.getByRole("button", { name: "Move the menu down" }).click().catch(() => {}); await p.waitForTimeout(800);
const leftOf = (sel) => p.evaluate((t) => { const b = [...document.querySelectorAll("button, div")].find((x) => x.textContent.trim().startsWith(t)); return b ? Math.round(b.getBoundingClientRect().left) : null; }, sel);
const ghost = await leftOf("Ghost trail");
check("bottom buttons clear the notch", ghost >= 47, ghost);
await p.screenshot({ path: "tests/browser/.run/sc/j0-landscape.png" });
await p.getByRole("button", { name: "Drive", exact: true }).click(); await p.waitForTimeout(2000);
const card = await p.evaluate(() => { const el = [...document.querySelectorAll("p")].find((x) => x.textContent === "Driving")?.parentElement; const r = el.getBoundingClientRect(); return { left: Math.round(r.left), right: Math.round(r.right) }; });
const stats = await p.evaluate(() => [...document.querySelectorAll("div")].some((d) => /on the map$/.test(d.textContent.trim()) && d.offsetParent !== null));
check("driving card clears the notch", card.left >= 47, card);
check("no info card under the driving card", !stats);
await p.screenshot({ path: "tests/browser/.run/sc/j1-drive-landscape.png" });
check("no page errors", !errs.length, errs);
await browser.close();
