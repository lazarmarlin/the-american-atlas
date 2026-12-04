import { chromium } from "playwright";
const BASE = "http://127.0.0.1:8080";
let fails = 0; const check = (l, c, x) => { if (!c) fails++; console.log((c ? "PASS " : "FAIL ") + l, c ? "" : JSON.stringify(x ?? "").slice(0, 500)); };
const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH || undefined });
const page = await (await browser.newContext()).newPage(); const errs = []; page.on("pageerror", (e) => errs.push(e.message));
await page.goto(BASE + "/"); await page.waitForTimeout(3000);
const r = await page.evaluate(async () => {
  const c = await import("/src/lib/cryptids.ts"); const s = await import("/src/lib/hunt-states.ts");
  const spots = []; for (let i = 0; i < 400; i++) spots.push([`osm:n${i}`, ["woods", "park", "water", "high", "graves", "library", "bridge", "ruins"][i % 8], "", 40.0 + (i % 20) * 0.01, -82.9 + Math.floor(i / 20) * 0.01]);
  let reg = 0, prev = 0; const ids = new Set();
  for (let w = 0; w < 60; w++) { const t = c.windowOf(Date.UTC(2027, 5, 1)) + w; for (const x of c.spawnsFor(spots, t, s.huntStateOf)) if (x.creature.preview) prev++; else reg++; for (const x of c.spawnsFor(spots, t, s.huntStateOf, undefined, true)) if (x.creature.preview) ids.add(x.creature.id); }
  return { reg, prev, previewSeen: ids.size, shown: c.SHOWN_CREATURES.length, all: c.CREATURES.length, testApp: c.TEST_APP };
});
check("the real app never spawns preview creatures; the test app does", r.prev === 0 && r.reg > 0 && r.previewSeen > 5, r);
check("the real app's field guide lists only released creatures", r.shown === 202 && r.all === 263 && r.testApp === false, r);
check("no page errors", !errs.length, errs);
console.log(fails ? `${fails} FAILED` : "ALL PASS");
await browser.close();
