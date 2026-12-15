// Map posters: the year poster from Recap (a year chip draws it; it saves as a print-size PNG) and the trip poster from a trip recap.
import { chromium } from "playwright";
const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH || undefined, args: ["--use-gl=swiftshader","--enable-webgl","--ignore-gpu-blocklist"] });
const check = (l, c, x) => console.log((c ? "PASS " : "FAIL ") + l, c ? "" : JSON.stringify(x ?? "").slice(0, 400));
const ctx = await browser.newContext({ viewport: { width: 360, height: 780 }, acceptDownloads: true }); await ctx.route(/openfreemap/, (r) => r.fulfill({ contentType: "application/json", body: JSON.stringify({ version: 8, sources: {}, layers: [] }) }));
const p = await ctx.newPage(); const errs = []; p.on("pageerror", (e) => errs.push(e.message));
await p.goto("http://127.0.0.1:8080/"); await p.waitForTimeout(4500);
await p.evaluate(async () => fetch("/api/auth/sign-up/email", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ email: "mem-" + Date.now() + "@test.dev", password: "correct-horse-9", name: "mem" }) }));
await p.goto("http://127.0.0.1:8080/"); await p.waitForTimeout(4000); await p.getByRole("button", { name: "Skip" }).click().catch(() => {});
const call = (mod, fn, data) => p.evaluate(async ([mod, fn, data]) => { try { const m = await import(mod); return { ok: await m[fn](data === undefined ? undefined : { data }) }; } catch (e) { return { err: String(e?.message ?? e) }; } }, [mod, fn, data]);
const days = await p.evaluate(async () => { const localDay = (t) => { const x = new Date(t); const pad = (n) => String(n).padStart(2, "0"); return `${x.getFullYear()}-${pad(x.getMonth() + 1)}-${pad(x.getDate())}`; }; const d = (n) => localDay(Date.now() - n * 86400000); const t = d(0); return { today: t, y1: `${+t.slice(0, 4) - 1}${t.slice(4)}`, y3: `${+t.slice(0, 4) - 3}${t.slice(4)}`, d1: d(1), d2: d(2), w1: d(8), w2: d(15) }; });
const v = (id, day) => ({ id, visitedOn: day, note: "", photo: "" });
await call("/src/lib/marks.ts", "saveMark", { id: "p:park:PA:12110805", name: "Johnstown Flood National Memorial", category: "park", state: "PA", lat: 40.35, lon: -78.77, points: 50, sys: "", paths: [], visits: [v("a", days.y1)] });
await call("/src/lib/marks.ts", "saveMark", { id: "p:historic:KS:nicodemus", name: "Nicodemus National Historic Site", category: "historic", state: "KS", lat: 39.39, lon: -99.62, points: 40, sys: "", paths: [], visits: [v("b", days.y3), v("b2", days.d1)] });
await call("/src/lib/marks.ts", "saveMark", { id: "county:20065", name: "Graham County", category: "county", state: "KS", lat: 39.35, lon: -99.88, points: 10, sys: "", paths: [], visits: [v("c", days.d2)] });
await call("/src/lib/marks.ts", "saveMark", { id: "county:20163", name: "Rooks County", category: "county", state: "KS", lat: 39.35, lon: -99.32, points: 10, sys: "", paths: [], visits: [v("d", days.w1)] });
await call("/src/lib/marks.ts", "saveMark", { id: "county:20141", name: "Osborne County", category: "county", state: "KS", lat: 39.35, lon: -98.77, points: 10, sys: "", paths: [], visits: [v("e", days.w2)] });
await p.reload(); await p.waitForTimeout(5000);
await p.evaluate(() => [...document.querySelectorAll("button")].find((b) => b.textContent?.trim() === "Recap" && b.getAttribute("aria-pressed") !== null)?.click()); await p.waitForTimeout(1000);
await p.waitForTimeout(800);
const year = days.today.slice(0, 4);
check("Recap has the year map poster", (await p.getByTestId("year-poster-start").count()) === 1);
check("this year and last year to pick from", (await p.getByTestId("year-poster-start").getByRole("button", { name: year }).count()) === 1 && (await p.getByTestId("year-poster-start").getByRole("button", { name: String(+year - 1) }).count()) === 1);
await p.getByTestId("year-poster-start").getByRole("button", { name: year }).click();
await p.getByTestId("poster-image").waitFor({ timeout: 60000 }).catch(() => {});
const size = await p.getByTestId("poster-image").evaluate((img) => [img.naturalWidth, img.naturalHeight]).catch(() => null);
check("the year poster draws at print size", size?.[0] === 2400 && size?.[1] === 3600, size);
await p.screenshot({ path: "tests/browser/.run/sc/year-poster-screen.png" });
const [download] = await Promise.all([p.waitForEvent("download", { timeout: 30000 }), p.getByRole("button", { name: "Save poster" }).click()]);
check("it saves as a PNG", download.suggestedFilename() === `atlas-${year}-poster.png`, download.suggestedFilename());
await download.saveAs(`tests/browser/.run/sc/year-poster-saved.png`);
check("Send to a chat is offered", (await p.getByRole("button", { name: "Send to a chat" }).count()) === 1);

// The trip poster draws from a trip's route and stops.
const trip = await p.evaluate(async () => {
  const m = await import("/src/lib/map-poster.ts");
  const blob = await m.drawTripPoster({ name: "Kansas loop", dates: "", lines: [[[-99.9, 39.3], [-99.3, 39.35], [-98.8, 39.4]]], dots: [[-99.88, 39.35, 1]], marks: [], counties: ["county:20065"], stats: { miles: 80, stops: 3, fresh: 2, counties: 3, states: 1 } });
  const bmp = await createImageBitmap(blob);
  return [bmp.width, bmp.height, blob.type];
});
check("the trip poster draws at print size", trip[0] === 2400 && trip[1] === 3600 && trip[2] === "image/png", trip);
const none = await p.evaluate(async () => { try { await (await import("/src/lib/map-poster.ts")).drawTripPoster({ name: "x", dates: "", lines: [], dots: [], marks: [], counties: [], stats: { miles: 0, stops: 0, fresh: 0, counties: 0, states: 0 } }); return "drew"; } catch (e) { return String(e.message); } });
check("a trip with nothing to draw says so", /no route or stops/.test(none), none);
check("no page errors", !errs.length, errs);
await browser.close();
