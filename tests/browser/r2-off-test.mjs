// With no R2 settings: everything is stored and served exactly as before.
import { chromium } from "playwright";
const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH || undefined });
let fails = 0; const check = (l, c, x) => { if (!c) fails++; console.log((c ? "PASS " : "FAIL ") + l, c ? "" : JSON.stringify(x ?? "").slice(0, 400)); };
const page = await (await browser.newContext()).newPage(); const errs = []; page.on("pageerror", (e) => errs.push(e.message));
await page.goto("http://127.0.0.1:8080/"); await page.waitForTimeout(2500);
await page.evaluate(async (email) => fetch("/api/auth/sign-up/email", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ email, password: "correct-horse-9", name: "off" }) }), `off-${Date.now()}@test.dev`);
await page.goto("http://127.0.0.1:8080/"); await page.waitForTimeout(2500);
const r = await page.evaluate(async () => {
  const c = document.createElement("canvas"); c.width = 120; c.height = 80; c.getContext("2d").fillRect(0, 0, 50, 50); const img = c.toDataURL("image/jpeg", 0.8);
  const P = await import("/src/lib/photos.ts"); const G = await import("/src/lib/file-get.ts"); const pid = "ph-offx" + Date.now().toString(36);
  await P.savePhoto({ data: { id: pid, poiId: "p:town:OH:3918000", tripId: "", caption: "", takenAt: Date.now(), lat: 1, lon: 1, thumb: img, image: img } });
  const plain = (await P.loadPhoto({ data: pid })).image; const link = (await P.loadPhoto({ data: { id: pid, link: true } })).image;
  const viaGet = await G.getFile((link) => P.loadPhoto({ data: { id: pid, link } }));
  const token = (await (await import("/src/lib/track-token.ts")).trackToken({ data: { deviceId: "dev-off" } })).token;
  const n = await fetch("/api/notify", { headers: { authorization: "Bearer " + token } });
  return { same: plain === img, linkIsData: link === img, viaGet: viaGet === img, notify: n.status };
});
check("no R2: the photo is kept and served as before (a link request just gets the picture)", r.same && r.linkIsData && r.viaGet, r);
check("no R2: the phone's check works as before", r.notify === 200, r);
check("no page errors", !errs.length, errs);
console.log(fails ? `${fails} FAILED` : "ALL PASS");
await browser.close();
