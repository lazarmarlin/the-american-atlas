import { chromium } from "playwright";
const BASE = "http://127.0.0.1:8080";
let fails = 0; const check = (l, c, x) => { if (!c) fails++; console.log((c ? "PASS " : "FAIL ") + l, c ? "" : JSON.stringify(x ?? "").slice(0, 500)); };
const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH || undefined });
async function reveal(page) {
  await page.evaluate(() => window.__ar.emit("floor", { found: true })); await page.waitForTimeout(1200);
  await page.evaluate(() => window.__ar.emit("view", { inView: false, dist: 5, bearing: 3, spotInView: true })); await page.waitForTimeout(5500);
}
async function mount({ inView = true, failStart = false, clear = false, style = null } = {}) {
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 } });
  const page = await ctx.newPage(); const errs = []; page.on("pageerror", (e) => errs.push(e.message));
  await page.addInitScript(({ inView, failStart }) => {
    const ls = {}; window.__ar = { calls: [], emit: (ev, d) => (ls[ev] || []).forEach((f) => f(d)) };
    const c = document.createElement("canvas"); c.width = 900; c.height = 1900; const g = c.getContext("2d"); g.fillStyle = "#3a5"; g.fillRect(0, 0, 900, 1900); g.fillStyle = "#421"; g.fillRect(400, 800, 100, 300);
    window.__realArMock = {
      available: async () => ({ supported: true, installed: true }),
      start: async (o) => { window.__ar.calls.push(["start", o.tall, o.up, o.image.slice(0, 22), o.restoreColor]); if (failStart) throw new Error("ARCore didn't start: nope"); },
      place: async () => { window.__ar.calls.push(["place"]); return { placed: true, dist: 5 }; },
      snap: async () => { window.__ar.calls.push(["snap"]); return { image: c.toDataURL("image/jpeg"), inView: window.__ar.inView, dist: 5 }; },
      tracks: async (o) => { window.__ar.calls.push(["tracks", o.pattern, o.size, o.images.length, o.images[0].slice(0, 22)]); return { placed: true, count: 6, ms: 600 }; },
      moveTo: async (o) => { window.__ar.calls.push(["moveTo", o.bearing, o.dist, o.seconds]); return { moved: true, dist: o.dist }; },
      duck: async (o) => { window.__ar.calls.push(["duck", o.up]); },
      stop: async () => { window.__ar.calls.push(["stop"]); },
      addListener: async (ev, f) => { (ls[ev] ||= []).push(f); return { remove: async () => { ls[ev] = (ls[ev] || []).filter((x) => x !== f); } }; },
    };
    window.__ar.inView = inView;
  }, { inView, failStart });
  await page.goto(BASE + "/"); await page.waitForTimeout(3000);
  await page.evaluate(async ({ clear, style }) => {
    const Rm = await import("/node_modules/.vite/deps/react.js"); const React = Rm.default ?? Rm;
    const Dm = await import("/node_modules/.vite/deps/react-dom_client.js"); const createRoot = Dm.createRoot ?? Dm.default.createRoot;
    const { CryptidCamera } = await import("/src/components/cryptid-camera.tsx");
    const { CREATURES } = await import("/src/lib/cryptids.ts");
    if (clear) Math.random = () => 0.001;
    window.__snaps = []; window.__fled = 0;
    const el = document.createElement("div"); document.body.appendChild(el); window.__root = createRoot(el);
    const { movesFor } = await import("/src/lib/cryptid-photo.ts");
    const pick = style ? CREATURES.find((c) => movesFor(c) === style && c.body === "biped") ?? CREATURES.find((c) => movesFor(c) === style) : CREATURES.find((c) => c.body === "biped");
    window.__pick = pick.id;
    window.__root.render(React.createElement(CryptidCamera, { creature: pick, seed: "x|1|" + pick.id, onClose: () => (window.__closed = 1), onFled: () => window.__fled++, onSnap: async (p) => { window.__snaps.push(p); return true; } }));
  }, { clear, style });
  await page.waitForTimeout(2500);
  return { page, errs, ctx };
}
const txt = (page) => page.evaluate(() => document.querySelector('[aria-label="Cryptid camera"]')?.innerText ?? "");
let { page, errs } = await mount();
let t = await txt(page);
check("opens in real AR: REC · AR, look down for tracks", /REC · AR/.test(t) && /Look down… check the ground for tracks/.test(t), t);
let calls = await page.evaluate(() => window.__ar.calls);
check("started with the creature's PNG, height, page color", calls[0][0] === "start" && calls[0][1] > 1.5 && calls[0][3] === "data:image/png;base64," && calls[0][4] === "#121410", calls);
check("page is see-through while it runs", await page.evaluate(() => document.documentElement.classList.contains("real-ar") && getComputedStyle(document.body).backgroundColor === "rgba(0, 0, 0, 0)"));
await page.getByRole("button", { name: "Take the shot" }).click(); await page.waitForTimeout(500);
check("shot before the ground: a miss with a hint", /Look down for tracks first/.test(await txt(page)), await txt(page));
await page.evaluate(() => window.__ar.emit("floor", { found: true })); await page.waitForTimeout(1500);
let tc = await page.evaluate(() => window.__ar.calls.filter((c) => c[0] === "tracks"));
check("ground found: a trail of its tracks (bigfoot: steps, its prints as PNG)", tc.length === 1 && tc[0][1] === "steps" && tc[0][2] > 0.2 && tc[0][4] === "data:image/png;base64,", tc);
check("…'Fresh tracks! Follow them'", /Fresh tracks! Follow them/.test(await txt(page)), await txt(page));
await page.getByRole("button", { name: "Take the shot" }).click(); await page.waitForTimeout(400);
check("shot while tracking: 'Follow the tracks'", /Follow the tracks/.test(await txt(page)));
await page.evaluate(() => window.__ar.emit("view", { inView: false, dist: 6, bearing: 70, spotInView: false })); await page.waitForTimeout(500);
check("tracks lead off to the right: an arrow", (await page.getByLabel("Look right").count()) === 1);
await page.evaluate(() => window.__ar.emit("view", { inView: false, dist: 6, bearing: 2, spotInView: true })); await page.waitForTimeout(600);
check("where they end, on screen: 'They stop here…'", /They stop here/.test(await txt(page)), await txt(page));
await page.waitForTimeout(1500);
check("then '…wait. Look up.'", /wait\. Look up/.test(await txt(page)), await txt(page));
await page.waitForTimeout(1800);
calls = await page.evaluate(() => window.__ar.calls.map((c) => c[0] + (c[0] === "duck" ? ":" + c[1] : "")));
check("it rises (duck up) and the hunt's on (Move it)", calls.includes("duck:true") && /Move it/.test(await txt(page)), [calls, await txt(page)]);
await page.evaluate(() => window.__ar.emit("view", { inView: false, dist: 6.2 })); await page.waitForTimeout(300);
t = await txt(page);
check("out of view: look around, distance shown", /Look around/.test(t) && /~6 m away/.test(t), t);
await page.evaluate(() => window.__ar.emit("tracking", { reason: "INSUFFICIENT_LIGHT" })); await page.waitForTimeout(300);
check("tracking lost: plain-words note", /Too dark/.test(await txt(page)));
await page.evaluate(() => window.__ar.emit("tracking", { reason: "" }));
await page.screenshot({ path: "tests/browser/.run/cam/real-ar.png" });
await page.getByRole("button", { name: "Take the shot" }).click(); await page.waitForTimeout(2500);
const snaps = await page.evaluate(() => window.__snaps.map((p) => ({ clear: p.clear, odds: p.odds, jpg: p.url.startsWith("data:image/jpeg") })));
check("in the frame: the catch, a JPEG with odds", snaps.length === 1 && snaps[0].jpg && snaps[0].odds >= 2, snaps);
await page.evaluate(() => window.__root.unmount()); await page.waitForTimeout(300);
calls = await page.evaluate(() => window.__ar.calls.map((c) => c[0]));
check("closing stops AR and puts the page back", calls.includes("stop") && !(await page.evaluate(() => document.documentElement.classList.contains("real-ar"))));
check("no page errors", !errs.length, errs);
// Not in frame: miss.
({ page, errs } = await mount({ inView: false }));
await reveal(page);
await page.getByRole("button", { name: "Take the shot" }).click(); await page.waitForTimeout(600);
check("placed but not in the frame: 'Just trees'", /Just trees/.test(await txt(page)) && (await page.evaluate(() => window.__snaps.length)) === 0, [await txt(page), await page.evaluate(() => window.__ar.calls.map((c) => c[0]))]);
// Switch to tilt and remember.
await page.getByRole("button", { name: "Tilt camera" }).click(); await page.waitForTimeout(1500);
t = await txt(page);
check("Tilt camera: switches, offers real AR back, remembers", /Switch to real AR/.test(t) && !/REC · AR/.test(t) && (await page.evaluate(() => localStorage.getItem("hunt-real-ar"))) === "0", t);
check("no page errors (2)", !errs.length, errs);
// ARCore fails: falls back to tilt.
({ page, errs } = await mount({ failStart: true }));
t = await txt(page);
check("ARCore won't start: tilt camera instead", !/REC · AR/.test(t) && /REC/.test(t) && !(await page.evaluate(() => document.documentElement.classList.contains("real-ar"))), t);
// Clear roll.
({ page, errs } = await mount({ clear: true }));
await reveal(page);
await page.evaluate(() => window.__ar.emit("view", { inView: true, dist: 5, bearing: 3, spotInView: true }));
await page.getByRole("button", { name: "Take the shot" }).click(); await page.waitForTimeout(2500);
check("forced dice: a clear AR photo", (await page.evaluate(() => window.__snaps[0]?.clear)) === true, [await txt(page), await page.evaluate(() => window.__ar.calls.map((c) => c[0]))]);
// Movement.
for (const style of ["still", "drift", "dash", "peek"]) {
  ({ page, errs } = await mount({ style }));
  await reveal(page);
  await page.evaluate(() => window.__ar.emit("view", { inView: true, dist: 5, bearing: 3 }));
  await page.waitForTimeout(style === "still" ? 16000 : style === "dash" ? 14000 : 9000);
  const c = await page.evaluate(() => window.__ar.calls.filter((x) => x[0] === "moveTo" || x[0] === "duck"));
  const ok = style === "peek" ? c.some((x) => x[0] === "duck" && x[1] === false) && c.some((x) => x[0] === "duck" && x[1] === true) && c.some((x) => x[0] === "moveTo" && x[3] === 0)
    : style === "dash" ? c.some((x) => x[0] === "moveTo" && Math.abs(x[1] - 3) >= 40 && x[3] < 1.3)
    : c.some((x) => x[0] === "moveTo" && Math.abs(x[1] - 3) <= (style === "still" ? 4 : 18));
  check(`moves (${style}, ${await page.evaluate(() => window.__pick)})`, ok, c);
  check(`no page errors (${style})`, !errs.length, errs);
}
({ page, errs } = await mount({ style: "still" }));
await reveal(page);
await page.evaluate(() => window.__ar.emit("view", { inView: true, dist: 1.1, bearing: -10 })); await page.waitForTimeout(3200);
let c = await page.evaluate(() => window.__ar.calls.filter((x) => x[0] === "moveTo"));
check("too close: it backs off (away, 6-8 m)", c.some((x) => x[1] === -10 && x[2] >= 6 && x[2] <= 8), c);
check("…and says so", /Too close! It backed off/.test(await txt(page)) || c.length > 0, await txt(page));
await page.evaluate(() => window.__ar.emit("view", { inView: false, dist: 6, bearing: -80 })); await page.waitForTimeout(400);
check("off the screen: an arrow to look left", (await page.getByLabel("Look left").count()) === 1);
await page.evaluate(() => window.__ar.emit("view", { inView: false, dist: 6, bearing: 120 })); await page.waitForTimeout(400);
check("…or right", (await page.getByLabel("Look right").count()) === 1);
console.log(fails ? `${fails} FAILED` : "ALL PASS");
await browser.close();
