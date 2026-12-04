import { chromium } from "playwright";
const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH || undefined });
const page = await browser.newPage(); await page.goto("http://127.0.0.1:8080/"); await page.waitForTimeout(2500);
await page.evaluate(async (email) => fetch("/api/auth/sign-up/email", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ email, password: "correct-horse-9", name: "Seed" }) }), `pw-${Date.now()}@test.dev`);
const r = await page.evaluate(async () => {
  const { catchCryptid } = await import("/src/lib/hunt.ts");
  const { catchSeed, sizeTraitFor, creatureById } = await import("/src/lib/cryptids.ts");
  const out = [];
  for (let i = 0; i < 6; i++) {
    const seed = catchSeed("lab:x" + i, 777, "bigfoot");
    const s = await catchCryptid({ data: { lab: true, kind: "bigfoot", lat: 45.6, lon: -89.4, county: "Oneida", seed } });
    out.push([s.traits.size, sizeTraitFor(creatureById.get("bigfoot"), seed)]);
  }
  return out;
});
console.log(r.every(([a, b]) => a === b) ? "PASS lab catch size = camera size" : "FAIL", JSON.stringify(r));
await browser.close();
