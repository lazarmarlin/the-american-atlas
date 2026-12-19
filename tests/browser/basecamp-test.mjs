import { chromium } from "playwright";
const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH || undefined });
let fails = 0; const check = (l, c, x) => { if (!c) fails++; console.log((c ? "PASS " : "FAIL ") + l, c ? "" : JSON.stringify(x ?? "").slice(0, 500)); };
for (const width of [360, 320]) {
  const ctx = await browser.newContext({ viewport: { width, height: 780 } });
  await ctx.route(/openfreemap/, (r) => r.fulfill({ contentType: "application/json", body: JSON.stringify({ version: 8, sources: {}, layers: [] }) }));
  const page = await ctx.newPage(); const errs = []; page.on("pageerror", (e) => errs.push(e.message));
  await page.goto("http://127.0.0.1:8080/"); await page.waitForTimeout(3000);
  await page.evaluate(async (email) => fetch("/api/auth/sign-up/email", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ email, password: "correct-horse-9", name: "wid" }) }), `wid${width}-${Date.now()}@test.dev`);
  await page.evaluate(() => localStorage.setItem("hunt-delivery-day", new Date().toDateString())); await page.goto("http://127.0.0.1:8080/"); await page.waitForTimeout(3500);
  await page.getByRole("button", { name: "Skip" }).click().catch(() => {});
  // some cash and a pet so the panels are full
  await page.evaluate(async () => { const { catchCryptid } = await import("/src/lib/hunt.ts"); const b = await import("/src/lib/bounty.ts"); for (const k of ["bigfoot", "mothman", "jersey-devil"]) { const sp = await catchCryptid({ data: { lab: true, kind: k, lat: 40, lon: -80, county: "" } }); await b.filePhoto({ data: { id: sp.id, clear: true } }); await b.sellPhoto({ data: { id: sp.id, clear: true, state: "PA", to: "bureau" } }).catch(() => {}); } const p = await import("/src/lib/pets.ts"); await p.adoptPet({ data: { species: "hound", breed: "german-shepherd", name: "A Very Long Pet Name Indeed" } }).catch(() => {}); });
  await page.getByRole("navigation", { name: "Main" }).getByRole("button", { name: "Map" }).click().catch(() => {}); await page.getByRole("button", { name: "Cryptid Hunt" }).click(); await page.waitForTimeout(4000);
  await page.getByRole("button", { name: "Basecamp" }).click(); await page.waitForTimeout(1000);
  for (const tab of ["Bag", "Crafting", "Money", "Station"]) {
    await page.getByRole("tab", { name: tab }).click(); await page.waitForTimeout(tab === "Money" || tab === "Station" ? 2500 : 900);
    const wide = await page.evaluate((w) => { const d = document.querySelector('[role="dialog"][aria-label="Basecamp"]'); const out = []; const inScroller = (el) => { for (let a = el.parentElement; a && a !== d; a = a.parentElement) { const o = getComputedStyle(a).overflowX; if (o === "auto" || o === "scroll") return a.getBoundingClientRect().right <= w + 1 && a.getBoundingClientRect().left >= -1; } return false; }; for (const el of d.querySelectorAll("*")) { if (inScroller(el)) continue; const r = el.getBoundingClientRect(); if (r.width && (r.right > w + 1 || r.left < -1)) out.push(`${el.tagName}.${String(el.className).slice(0, 40)} ${Math.round(r.left)}-${Math.round(r.right)}`); } return { out: out.slice(0, 6), sw: d.scrollWidth, cw: d.clientWidth }; }, width);
    check(`${width}px ${tab}: nothing off the side`, !wide.out.length && wide.sw <= wide.cw, wide);
    await page.screenshot({ path: `tests/browser/.run/sc/basecamp-${width}-${tab}.png` });
  }
  const tabs = await page.evaluate(() => [...document.querySelectorAll('[role="tab"]')].map((t) => t.scrollWidth <= t.clientWidth + 1));
  check(`${width}px tab labels fit`, tabs.every(Boolean), tabs);
  check(`${width}px no page errors`, !errs.length, errs);
  await ctx.close();
}
console.log(fails ? `${fails} FAILED` : "ALL PASS"); await browser.close();
