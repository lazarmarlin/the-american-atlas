import { chromium } from "playwright";
const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH || undefined });
const ctx = await browser.newContext(); const page = await ctx.newPage();
let serverAsked = 0; page.on("request", (r) => { if (/_serverFn/.test(r.url()) && /huntArt/.test(Buffer.from((r.url().split("/_serverFn/")[1] || "").split("?")[0], "base64").toString())) serverAsked++; });
await page.goto("http://127.0.0.1:8080/"); await page.waitForTimeout(3000);
const r = await page.evaluate(async () => {
  const A = await import("/src/lib/cryptid-art.ts");
  const out = {};
  for (const id of ["bigfoot", "the-greeter", "sock-goblin", "postcard-moth", "nope-not-a-creature"]) {
    const u = await A.creatureArt(id, "thumb");
    out[id] = u ? (await fetch(u)).headers.get("content-type") : null;
  }
  return out;
});
console.log(JSON.stringify(r), "server asked:", serverAsked);
await browser.close();
