import { chromium } from "playwright";
const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH || undefined });
const check = (l, c, x) => console.log((c ? "PASS " : "FAIL ") + l, c ? "" : JSON.stringify(x ?? ""));
const page = await (await browser.newContext()).newPage();
await page.goto("http://127.0.0.1:8080/"); await page.waitForTimeout(4000);
const r = await page.evaluate(async () => {
  const { lowPowerNext: f, batteryInfo } = await import("/src/lib/power.ts");
  return {
    at50: f(false, { level: 50, charging: false }),
    at20: f(false, { level: 20, charging: false }),
    at25wasLow: f(true, { level: 25, charging: false }),
    at25wasNormal: f(false, { level: 25, charging: false }),
    at30wasLow: f(true, { level: 30, charging: false }),
    lowButCharging: f(true, { level: 10, charging: true }),
    unknown: f(true, null),
    web: await batteryInfo(),
  };
});
check("normal at 50%", r.at50 === false);
check("low at 20%", r.at20 === true);
check("stays low at 25% (no flip-flop)", r.at25wasLow === true && r.at25wasNormal === false, r);
check("back to normal at 30%", r.at30wasLow === false);
check("charging → normal even at 10%", r.lowButCharging === false);
check("no battery info → normal; website has none", r.unknown === false && r.web === null, r);
await browser.close();
