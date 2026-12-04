import { chromium } from "playwright";
const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH || undefined, args: ["--use-gl=swiftshader","--enable-webgl","--ignore-gpu-blocklist"] });
const check = (l, c, x) => console.log((c ? "PASS " : "FAIL ") + l, c ? "" : JSON.stringify(x ?? "").slice(0, 400));
const ctx = await browser.newContext({ viewport: { width: 360, height: 780 }, permissions: ["geolocation"], geolocation: { latitude: 37.69, longitude: -97.33 } });
await ctx.route(/openfreemap/, (r) => r.fulfill({ contentType: "application/json", body: JSON.stringify({ version: 8, sources: {}, layers: [] }) }));
const p = await ctx.newPage(); const errs = []; p.on("pageerror", (e) => errs.push(e.message));
await p.goto("http://127.0.0.1:8080/"); await p.waitForTimeout(4500);
await p.evaluate(async () => fetch("/api/auth/sign-up/email", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ email: "dc-" + Date.now() + "@test.dev", password: "correct-horse-9", name: "dc" }) }));
await p.goto("http://127.0.0.1:8080/"); await p.waitForTimeout(5000); await p.getByRole("button", { name: "Skip" }).click().catch(() => {});
await p.getByRole("button", { name: "Move the menu down" }).click().catch(() => {}); await p.waitForTimeout(800);
// Into Kansas first so its places are on the map
const pt = await p.evaluate(() => { const m = window.__atlasMap; const r = m.getCanvas().getBoundingClientRect(); const q = m.project([-98.5, 38.6]); return { x: r.left + q.x, y: r.top + q.y }; });
await p.mouse.click(pt.x, pt.y); await p.waitForTimeout(2500);
await p.getByRole("button", { name: "Move the menu down" }).click().catch(() => {}); await p.waitForTimeout(800);
const size0 = await p.evaluate(() => JSON.stringify(window.__atlasMap.getLayoutProperty("offer-icons", "icon-size")));
await p.getByRole("button", { name: "Drive", exact: true }).click(); await p.waitForTimeout(3000);
const size1 = await p.evaluate(() => JSON.stringify(window.__atlasMap.getLayoutProperty("offer-icons", "icon-size")));
check("driving makes place icons bigger", size1 !== size0 && size1.includes("1.9"), { size0: size0.slice(0, 80), size1: size1.slice(0, 120) });
// Tap a place near you
const hit = await p.evaluate(() => { const m = window.__atlasMap; const r = m.getCanvas().getBoundingClientRect(); for (const f of m.queryRenderedFeatures({ layers: ["offer-icons", "offer-dots"].filter((l) => m.getLayer(l)) })) { if (f.geometry.type !== "Point") continue; const q = m.project(f.geometry.coordinates); if (q.y > 200 && q.y < r.height - 120 && q.x > 30 && q.x < r.width - 80) return { x: r.left + q.x, y: r.top + q.y }; } return null; });
check("a place to tap", !!hit);
await p.mouse.click(hit.x, hit.y); await p.waitForTimeout(1500);
const sheet = await p.evaluate(() => { const a = document.querySelector(".app-sheet"); const r = a.getBoundingClientRect(); return { h: Math.round(r.height), top: Math.round(r.top), vis: getComputedStyle(a).display }; });
check("the place's card fills the screen", sheet.vis !== "none" && sheet.h >= 770 && sheet.top <= 1 && await p.getByText("Find in Google Maps").isVisible(), sheet);
await p.screenshot({ path: "tests/browser/.run/sc/k1-drive-card.png" });
await p.waitForTimeout(8000);
await p.mouse.move(180, 500); await p.mouse.down(); await p.mouse.up(); // a touch on the card restarts the count
await p.waitForTimeout(8000);
check("touching it keeps it open", await p.getByText("Find in Google Maps").isVisible());
await p.waitForTimeout(5500);
check("12 seconds untouched: it closes, back to driving", !(await p.getByText("Find in Google Maps").isVisible()) && await p.getByRole("button", { name: "Done", exact: true }).isVisible());
await p.getByRole("button", { name: "Done", exact: true }).click(); await p.waitForTimeout(800);
const size2 = await p.evaluate(() => JSON.stringify(window.__atlasMap.getLayoutProperty("offer-icons", "icon-size")));
check("Done puts icons back to normal size", size2 === size0);
check("no page errors", !errs.length, errs);
await browser.close();
