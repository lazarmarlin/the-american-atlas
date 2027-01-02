// The Living sky's extras: shared between the people in a chat, shooting stars across both phones, lights for messages.
import { chromium } from "playwright";
const BASE = "http://127.0.0.1:8080";
const SHOTS = process.env.SHOTS || "tests/browser/.run/sc";
let fails = 0; const check = (l, c, x) => { if (!c) fails++; console.log((c ? "PASS " : "FAIL ") + l, c ? "" : JSON.stringify(x ?? "")); };
const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH || "/usr/bin/google-chrome" });
const stamp = Date.now().toString(36);
async function person(tag, geo) {
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, permissions: ["geolocation"], geolocation: geo });
  await ctx.route(/openfreemap/, (r) => r.fulfill({ contentType: "application/json", body: JSON.stringify({ version: 8, sources: {}, layers: [] }) }));
  const page = await ctx.newPage(); const errs = []; page.on("pageerror", (e) => errs.push(e.message));
  await page.goto(BASE + "/"); await page.waitForTimeout(2500);
  await page.evaluate(async (email) => fetch("/api/auth/sign-up/email", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ email, password: "correct-horse-9", name: email.split("-")[0] }) }), `${tag}-${stamp}@test.dev`);
  await page.goto(BASE + "/"); await page.waitForTimeout(3000);
  await page.getByRole("button", { name: "Skip" }).click().catch(() => {});
  const call = (mod, fn, data) => page.evaluate(async ([mod, fn, data]) => { try { const m = await import(mod); return { ok: await m[fn](data === undefined ? undefined : { data }) }; } catch (e) { return { err: String(e?.message ?? e) }; } }, [mod, fn, data]);
  return { page, call, errs, ctx };
}
const A = await person("ana", { latitude: 40.0, longitude: -105.0 }), B = await person("ben", { latitude: 40.0, longitude: -105.0 });
const code = (await A.call("/src/lib/friend-requests.ts", "newFriendInvite")).ok.code; await B.call("/src/lib/friends.ts", "acceptFriend", { code });
const aId = (await B.call("/src/lib/friends.ts", "listFriends")).ok[0].id;
// Ana turns every extra on; Ben keeps the defaults.
const ALL = ["sunpath", "horizon", "tilt", "wildlife", "seasons", "events", "fireflies", "mood", "stars", "together", "cameo"];
await A.page.evaluate(async (all) => { const { useSettings } = await import("/src/lib/atlas-settings.ts"); for (const f of all) useSettings.getState().setSkyFx(f, true); }, ALL);
await A.page.waitForTimeout(1500);
for (let i = 0; i < 4; i++) await B.call("/src/lib/messages.ts", "sendToThread", { thread: { kind: "friend", id: aId }, id: `m-s${stamp}${i}`, kind: "text", body: `Hello ${i}` });
const openChat = async (page, name) => { await page.getByRole("navigation", { name: "Main" }).getByRole("button", { name: /^Chats/ }).click(); await page.waitForTimeout(1500); await page.getByText(name, { exact: true }).first().click(); await page.waitForTimeout(3500); };
await openChat(A.page, "ben"); await openChat(B.page, "ana");
const fxOf = (page) => page.getByTestId("chat-sky").getAttribute("data-fx").catch(() => "");

// Settings: the extras are listed.
const aFx = await fxOf(A.page);
check("Ana's sky has all her extras on", ALL.every((f) => aFx.split(" ").includes(f)), aFx);
// Ben gets Ana's extras through the chat's heartbeat.
let bFx = "";
for (let i = 0; i < 10 && !bFx.includes("cameo"); i++) { await B.page.waitForTimeout(1500); bFx = await fxOf(B.page); }
check("Ben's sky turns on what Ana has on", ["wildlife", "stars", "cameo", "mood"].every((f) => bFx.split(" ").includes(f)), bFx);
const land = await B.page.locator("[data-sky]").first().getAttribute("data-land");
check("a horizon for where they are", ["mountains", "desert", "coast", "plains", "hills", "gulf", "town"].includes(land), land);

// Ben turns the Living sky off himself: Ana still has it on, so it stays.
await B.page.evaluate(async () => { const { useSettings } = await import("/src/lib/atlas-settings.ts"); useSettings.getState().setLivingSky(false); });
await B.page.waitForTimeout(1500);
check("Ben's sky stays while Ana has it on", (await B.page.getByTestId("chat-sky").count()) === 1);

// A double-tap on the empty sky: a shooting star on Ana's phone, then on Ben's.
// Empty sky: the right side, below the messages.
await A.page.mouse.click(330, 560); await A.page.waitForTimeout(120); await A.page.mouse.click(330, 560);
await A.page.waitForTimeout(200);
check("double-tap: a shooting star", (await A.page.getByTestId("sky-shooting-star").count()) >= 1);
// Tapping a message twice is not the sky.
const bubble = A.page.locator("[data-bubble]").first(); const bb = await bubble.boundingBox();
await A.page.waitForTimeout(1800);
await A.page.mouse.click(bb.x + 10, bb.y + 10); await A.page.waitForTimeout(120); await A.page.mouse.click(bb.x + 10, bb.y + 10); await A.page.waitForTimeout(200);
check("a double-tap on a message is not a shooting star", (await A.page.getByTestId("sky-shooting-star").count()) === 0);
await A.page.keyboard.press("Escape").catch(() => {});
let got = 0; for (let i = 0; i < 16 && !got; i++) { await B.page.waitForTimeout(500); got = await B.page.getByTestId("sky-shooting-star").count(); }
check("…and it crosses Ben's sky too", got >= 1);

// A message sends a light up the sky.
await B.call("/src/lib/messages.ts", "sendToThread", { thread: { kind: "friend", id: aId }, id: `m-l${stamp}`, kind: "text", body: "A light for this one" });
let motes = 0; for (let i = 0; i < 16 && !motes; i++) { await A.page.waitForTimeout(500); motes = await A.page.locator(".sky-rise").count(); }
check("a new message sends a light up", motes >= 1);
await A.page.screenshot({ path: `${SHOTS}/sky-ana.png` }); await B.page.screenshot({ path: `${SHOTS}/sky-ben.png` });
await B.page.setViewportSize({ width: 320, height: 640 }); await B.page.waitForTimeout(600); await B.page.screenshot({ path: `${SHOTS}/sky-ben-320.png` });

// Settings › Chats lists the extras.
await A.page.goto(BASE + "/"); await A.page.waitForTimeout(2500);
const settingsOk = await A.page.evaluate(async () => { const m = await import("/src/lib/sky-fx.ts"); return m.SKY_FX.length; });
check("eleven extras in Settings", settingsOk === 11, settingsOk);
check("no page errors", !A.errs.length && !B.errs.length, [...A.errs, ...B.errs].slice(0, 3));
console.log(fails ? `${fails} FAILED` : "ALL PASS");
await browser.close();
