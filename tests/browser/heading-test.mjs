// Which way you're facing: a phone held to read the map, rolled a little in the hand, still points the same way.
import { chromium } from "playwright";
const BASE = "http://127.0.0.1:8080";
let fails = 0; const check = (l, c, x) => { if (!c) fails++; console.log((c ? "PASS " : "FAIL ") + l, c ? "" : JSON.stringify(x ?? "").slice(0, 300)); };
const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH || undefined });
const P = await (await browser.newContext()).newPage();
await P.goto(BASE + "/"); await P.waitForTimeout(2500);
const r = await P.evaluate(async () => {
  const { facingOf } = await import("/src/lib/heading.ts");
  const off = (d, want) => Math.abs(((d - want + 540) % 360) - 180);
  return {
    flat: facingOf(90, 2, 0),
    held: [0, 8, 15, -15, 25].map((g) => off(facingOf(30, 40, g), 330)),
    steep: [0, 10, -10].map((g) => off(facingOf(30, 60, g), 330)),
    upright: off(facingOf(30, 88, 0), 330),
    blend: [62, 66, 70, 74, 78, 80].map((b) => facingOf(30, b, 0)),
  };
});
check("flat on a table: the top edge", Math.abs(r.flat - 270) < 0.01, r.flat);
check("held to read the map, rolled up to 25° either way: still the same way (within 1°)", r.held.every((d) => d < 1), r.held);
check("tipped up to 60°, rolled 10°: the same", r.steep.every((d) => d < 1), r.steep);
check("upright (through the camera): the way the back points", r.upright < 1, r.upright);
check("no jump between the two", r.blend.every((d, i, a) => !i || Math.abs(((d - a[i - 1] + 540) % 360) - 180) < 5), r.blend);
console.log(fails ? `${fails} FAILED` : "ALL PASS"); await browser.close();
