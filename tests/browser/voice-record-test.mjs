// Recording a voice note shows that it's recording: a red held mic that pulses with your voice, a bar with the time and a live waveform, and slide left to cancel.
import { chromium } from "playwright";
const BASE = "http://127.0.0.1:8080";
const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH || undefined, args: ["--use-gl=swiftshader", "--enable-webgl", "--ignore-gpu-blocklist", "--use-fake-device-for-media-stream", "--use-fake-ui-for-media-stream"] });
const stamp = Date.now().toString(36);
let fails = 0; const check = (l, c, x) => { if (!c) fails++; console.log((c ? "PASS " : "FAIL ") + l, c ? "" : JSON.stringify(x ?? "").slice(0, 500)); };
async function person(tag) {
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, permissions: ["geolocation", "camera", "microphone"], geolocation: { latitude: 36.16, longitude: -86.78 } });
  await ctx.route(/openfreemap/, (r) => r.fulfill({ contentType: "application/json", body: JSON.stringify({ version: 8, sources: {}, layers: [] }) }));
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

const P = A.page;
const mic = P.getByRole("button", { name: "Hold to record a voice note" });
const box = await mic.boundingBox();
const at = { x: box.x + box.width / 2, y: box.y + box.height / 2 };
const bubbles = async () => P.locator("[data-bubble]").count();
const before = await bubbles();
await P.mouse.move(at.x, at.y); await P.mouse.down(); await P.waitForTimeout(1800);
const bar = P.getByRole("status", { name: /^Recording a voice note/ });
check("holding the mic shows it's recording", await bar.isVisible());
check("…with the time running", /0:0[1-2]/.test(await bar.innerText()), await bar.innerText());
const level = await P.evaluate(() => getComputedStyle(document.querySelector("form")).getPropertyValue("--voice-level"));
check("…and the mic pulsing with your voice", level !== "" , level);
await P.screenshot({ path: "tests/browser/.run/fun/voice-rec.png" });
await P.mouse.up(); await P.waitForTimeout(2500);
check("let go: the bar goes and the note sends", (await bar.count()) === 0 && (await bubbles()) > before, { before, after: await bubbles() });
// Slide left to cancel.
const sent = await bubbles();
await P.mouse.move(at.x, at.y); await P.mouse.down(); await P.waitForTimeout(1500);
await P.mouse.move(at.x - 60, at.y, { steps: 4 }); await P.waitForTimeout(200);
await P.screenshot({ path: "tests/browser/.run/fun/voice-slide.png" });
await P.mouse.move(at.x - 140, at.y, { steps: 4 }); await P.waitForTimeout(400);
check("slide left: cancelled", (await bar.count()) === 0 && /cancelled/i.test(await P.locator("body").innerText()));
await P.mouse.up(); await P.waitForTimeout(2000);
check("…and nothing sent", (await bubbles()) === sent, { sent, now: await bubbles() });
check("no page errors", !A.errs.length && !B.errs.length, [...A.errs, ...B.errs]);
console.log(fails ? `${fails} FAILED` : "ALL PASS");
await browser.close();
