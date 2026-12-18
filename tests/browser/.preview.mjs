import { chromium } from "playwright";
const ids = process.argv.slice(2);
const browser = await chromium.launch({ executablePath: "/usr/bin/google-chrome" });
const page = await browser.newPage({ viewport: { width: 1400, height: 1000 }, deviceScaleFactor: 1 });
page.on("pageerror", (e) => console.log("ERR", e.message));
await page.goto("http://127.0.0.1:8080/"); await page.waitForTimeout(3000);
const data = await page.evaluate(async (ids) => {
  const { cardOf } = await import("/src/lib/sightings/cards.ts");
  const d = await import("/src/lib/sightings/draw-card.ts");
  const im = await import("/src/lib/sightings/card-images.ts");
  await d.loadCardFonts();
  const W = 330, cols = Math.min(4, ids.length), rows = Math.ceil(ids.length / cols);
  const c = document.createElement("canvas"); c.width = cols * (W + 16) + 16; c.height = rows * (W * 1.4 + 16) + 16;
  const ctx = c.getContext("2d"); ctx.fillStyle = "#777"; ctx.fillRect(0, 0, c.width, c.height);
  for (let i = 0; i < ids.length; i++) {
    const x = 16 + (i % cols) * (W + 16), y = 16 + Math.floor(i / cols) * (W * 1.4 + 16);
    if (ids[i] === "back") d.drawCardBack(ctx, x, y, W);
    else if (ids[i].startsWith("haunt:")) d.drawHauntCard(ctx, ids[i].slice(6), x, y, W, await im.hauntArt(ids[i].slice(6)));
    else if (ids[i] === "clock") d.drawClockCard(ctx, x, y, W);
    else { const card = cardOf(ids[i]); d.drawCard(ctx, card, x, y, W, await im.cardArt(card), await im.cardExtras(card)); }
  }
  return c.toDataURL("image/png");
}, ids);
const fs = await import("node:fs");
fs.writeFileSync("/tmp/cards.png", Buffer.from(data.split(",")[1], "base64"));
await browser.close();
