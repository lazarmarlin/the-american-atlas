import { chromium } from "playwright";
const browser = await chromium.launch({ executablePath: "/usr/bin/google-chrome" });
const page = await browser.newPage();
page.on("pageerror", (e) => console.log("ERR", e.message));
await page.goto("http://127.0.0.1:8080/"); await page.waitForTimeout(3000);
const t = Date.now();
const b64 = await page.evaluate(async () => {
  const { CARDS } = await import("/src/lib/sightings/cards.ts");
  const { printableCards } = await import("/src/lib/sightings/print-cards.ts");
  const blob = await printableCards({ cards: CARDS.map((c) => c.id), backs: true, extras: true, rules: true });
  const buf = new Uint8Array(await blob.arrayBuffer());
  let s = ""; for (let i = 0; i < buf.length; i += 0x8000) s += String.fromCharCode(...buf.subarray(i, i + 0x8000));
  return btoa(s);
});
console.log("made in", Date.now() - t, "ms");
(await import("node:fs")).writeFileSync("/tmp/sightings.pdf", Buffer.from(b64, "base64"));
await browser.close();
