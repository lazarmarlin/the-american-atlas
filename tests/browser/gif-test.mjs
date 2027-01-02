// GIFs in chats: the picker (no GIPHY key here: it says so), a GIF message, and one sent to play in the chat's background.
import { chromium } from "playwright";
const BASE = "http://127.0.0.1:8080";
const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH || undefined, args: ["--use-gl=swiftshader", "--enable-webgl", "--ignore-gpu-blocklist", "--use-fake-device-for-media-stream", "--use-fake-ui-for-media-stream"] });
const stamp = Date.now().toString(36);
let fails = 0; const check = (l, c, x) => { if (!c) fails++; console.log((c ? "PASS " : "FAIL ") + l, c ? "" : JSON.stringify(x ?? "").slice(0, 500)); };
async function person(tag) {
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, permissions: ["geolocation", "camera"], geolocation: { latitude: 36.16, longitude: -86.78 } });
  await ctx.route(/openfreemap/, (r) => r.fulfill({ contentType: "application/json", body: JSON.stringify({ version: 8, sources: {}, layers: [] }) }));
  // GIPHY's picture servers, faked with a local clip.
  await ctx.route(/giphy\.com\/.*\.mp4/, (r) => r.fulfill({ path: "tests/browser/.run/gif/clip.mp4", contentType: "video/mp4" }));
  await ctx.route(/giphy\.com\/.*\.webp/, (r) => r.fulfill({ path: "tests/browser/.run/gif/small.webp", contentType: "image/webp" }));
  await ctx.route(/open-meteo/, (r) => r.fulfill({ contentType: "application/json", body: "[]" }));
  const page = await ctx.newPage(); const errs = []; page.on("pageerror", (e) => errs.push(e.message));
  await page.goto(BASE + "/"); await page.waitForTimeout(3000);
  await page.evaluate(async (email) => fetch("/api/auth/sign-up/email", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ email, password: "correct-horse-9", name: email.split("-")[0] }) }), `${tag}-${stamp}@test.dev`);
  await page.goto(BASE + "/"); await page.waitForTimeout(3000);
  await page.getByRole("button", { name: "Skip" }).click().catch(() => {});
  const call = (mod, fn, data) => page.evaluate(async ([mod, fn, data]) => { try { const m = await import(mod); return { ok: await m[fn](data === undefined ? undefined : { data }) }; } catch (e) { return { err: String(e?.message ?? e) }; } }, [mod, fn, data]);
  return { page, call, errs };
}
const F = "/src/lib/friends.ts";
const A = await person("ann"), B = await person("bea");
const code = (await A.call("/src/lib/friend-requests.ts", "newFriendInvite")).ok.code;
await B.call(F, "acceptFriend", { code });
const aId = (await B.call(F, "listFriends")).ok[0].id;
const bId = (await A.call(F, "listFriends")).ok[0].id;
// Ann picks a frog avatar, so the "you" stickers and the peek show it.
await A.call("/src/lib/profile.ts", "saveProfile", { name: "ann", photo: "", markerIcon: "frog", markerColor: "#9ed68a" }).catch(() => {});
await A.page.evaluate(async () => { const { useSettings } = await import("/src/lib/atlas-settings.ts"); const s = useSettings.getState(); s.setMarkerIcon?.("frog"); s.setMarkerColor?.("#9ed68a"); });
await B.page.evaluate(async () => { const { useSettings } = await import("/src/lib/atlas-settings.ts"); const s = useSettings.getState(); s.setMarkerIcon?.("raccoon"); s.setMarkerColor?.("#e58ab0"); });
await B.call("/src/lib/profile.ts", "saveProfile", { name: "bea", photo: "", markerIcon: "raccoon", markerColor: "#e58ab0" }).catch(() => {});

async function openChat(P, name) {
  if (!(await P.getByRole("dialog", { name: "Messages" }).count())) {
    await P.getByRole("navigation", { name: "Main" }).getByRole("button", { name: /^Chats/ }).click({ timeout: 8000 }).catch(async (e) => { await P.screenshot({ path: "tests/browser/.run/fun/open-fail.png" }); throw e; });
    await P.waitForTimeout(1500);
  }
  await P.getByRole("button", { name: new RegExp(name) }).first().click(); await P.waitForTimeout(1500);
  return (await P.getByRole("dialog", { name: `Chat with ${name}` }).count()) === 1;
}
check("ann opens the chat with bea", await openChat(A.page, "bea"));
check("bea opens the chat with ann", await openChat(B.page, "ann"));

const P = A.page, Q = B.page;
await P.getByRole("button", { name: "Send a photo or a place" }).click(); await P.waitForTimeout(500);
await P.getByRole("button", { name: "GIF", exact: true }).click(); await P.waitForTimeout(2500);
const picker = P.getByRole("dialog", { name: "GIFs" });
check("the GIF picker opens", await picker.isVisible());
check("it shows GIPHY's GIFs", (await picker.locator(".gif-tile").count()) === 12);
check("it credits GIPHY", (await picker.getByText("Powered by GIPHY").count()) === 1);
await picker.locator(".gif-tile").first().click(); await P.waitForTimeout(500);
check("picking one shows a little preview of how it'll play behind the chat (Fit width to start)", await picker.getByLabel("Preview: fits the width").isVisible());
await picker.getByRole("radio", { name: "Fill" }).click(); await P.waitForTimeout(300);
check("Fill changes the preview", await picker.getByLabel("Preview: fills the chat").isVisible());
await picker.getByRole("radio", { name: "Fit width" }).click(); await P.waitForTimeout(300);
await P.screenshot({ path: "tests/browser/.run/fun/gif-picker.png" });
await picker.getByRole("button", { name: "Play in the background" }).click(); await P.waitForTimeout(2000);
check("sent to the background, fitted", (await P.locator(".gif-backdrop.gif-fit").count()) === 1);
await P.waitForTimeout(7000);
// Bea away, so they arrive unread.
await Q.goto(BASE + "/"); await Q.waitForTimeout(2500);
const gif = { id: "abc", title: "test pattern", s: "https://media2.giphy.com/media/abc/200.webp", w: 356, h: 200, v: "https://media2.giphy.com/media/abc/giphy.mp4" };
const bodies = await P.evaluate(async (g) => { const m = await import("/src/lib/gifs.ts"); return [m.gifBody(g, false), m.gifBody(g, true), m.gifBody({ ...g, s: "https://evil.example/x.webp" }, false)]; }, gif);
check("a GIF is a text with its details on a hidden line", /^GIF · test pattern\ngif:\{/.test(bodies[0]) && /"bg":1/.test(bodies[1]));
check("only GIPHY's own picture servers are shown", await P.evaluate(async (b) => (await import("/src/lib/gifs.ts")).readGif(b) === null, bodies[2]));
for (const [i, body] of bodies.slice(0, 2).entries()) { const res = await A.call("/src/lib/messages.ts", "sendToThread", { thread: { kind: "friend", id: bId }, id: `m-${stamp}g${i}`, kind: "text", body }); if (res.err) console.log("send", res.err); }
await P.waitForTimeout(2500);
await P.screenshot({ path: "tests/browser/.run/fun/gif-ann.png" });
check("Ann sees all three as GIFs, no bubble text", (await P.locator(".gif-card").count()) === 3);
check("no link preview with the GIF's name under them", (await P.getByText(/media2\.giphy\.com/).count()) === 0);
const boxes = await P.locator(".gif-card").evaluateAll((els) => els.map((e) => { const r = e.getBoundingClientRect(); return { w: r.width, right: r.right }; }));
check("Ann's sit on the right", boxes.every((b) => b.right > 360), boxes);
check("the background ones are small previews", boxes[0].w <= 120 && boxes[2].w <= 120 && boxes[1].w > 150, boxes);
await Q.getByRole("button", { name: "Skip" }).click().catch(() => {});
await openChat(Q, "ann"); await Q.waitForTimeout(1500);
check("Bea gets the background ones played behind the chat", (await Q.locator(".gif-backdrop video").count()) === 1);
await Q.waitForTimeout(800);
await Q.screenshot({ path: "tests/browser/.run/fun/gif-backdrop.png" });
await Q.waitForTimeout(7000);
await Q.waitForTimeout(14000);
check("and they go after a few seconds", (await Q.locator(".gif-backdrop").count()) === 0);
check("the background ones have a play button; the plain one doesn't", (await Q.getByRole("button", { name: "Play it in the background" }).count()) === 2);
await Q.getByRole("button", { name: "Play it in the background" }).last().click(); await Q.waitForTimeout(800);
check("which plays it again", (await Q.locator(".gif-backdrop video").count()) === 1);
await Q.screenshot({ path: "tests/browser/.run/fun/gif-chat.png" });
check("no page errors", !A.errs.length && !B.errs.length, [...A.errs, ...B.errs]);
console.log(fails ? `${fails} FAILED` : "ALL PASS");
await browser.close();
