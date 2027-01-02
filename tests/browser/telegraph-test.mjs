// The chat's telegraph: key Morse in (or type it, or tap the chart), send it; the other person gets a telegram to play or decode.
import { chromium } from "playwright";
const BASE = "http://127.0.0.1:8080";
const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH || undefined, args: ["--use-gl=swiftshader", "--enable-webgl", "--ignore-gpu-blocklist", "--use-fake-device-for-media-stream", "--use-fake-ui-for-media-stream"] });
const stamp = Date.now().toString(36);
let fails = 0; const check = (l, c, x) => { if (!c) fails++; console.log((c ? "PASS " : "FAIL ") + l, c ? "" : JSON.stringify(x ?? "").slice(0, 500)); };
async function person(tag) {
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, permissions: ["geolocation", "camera"], geolocation: { latitude: 36.16, longitude: -86.78 } });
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
await P.getByRole("button", { name: "Send a photo or a place" }).click(); await P.waitForTimeout(500);
await P.getByRole("button", { name: "Telegraph", exact: true }).click(); await P.waitForTimeout(1200);
const panel = P.getByRole("group", { name: "Telegraph" });
check("the telegraph opens in place of the keyboard", await panel.isVisible() && !(await P.getByPlaceholder("Message").isVisible()));
await panel.getByRole("radio", { name: "Slow" }).click();
const key = panel.getByRole("button", { name: /Telegraph key/ });
const kb = await key.boundingBox();
await P.mouse.move(kb.x + kb.width * 0.8, kb.y + kb.height * 0.4);
const tapKey = async (ms) => { await P.mouse.down(); await P.waitForTimeout(ms); await P.mouse.up(); await P.waitForTimeout(140); };
for (const m of "...") await tapKey(70);
await P.waitForTimeout(900);
for (const m of "---") await tapKey(560);
await P.waitForTimeout(900);
for (const m of "...") await tapKey(70);
await P.waitForTimeout(1900);
const tape = panel.getByLabel("Your telegram so far");
const letters = async () => (await tape.locator(".tg-ch").allInnerTexts()).join("");
check("keying ... --- ... spells SOS on the tape", (await letters()) === "SOS", await letters());
check("a long pause doesn't add a space by itself", (await tape.locator(".tg-gap").count()) === 0);
await P.screenshot({ path: "tests/browser/.run/fun/telegraph-key.png" });
// Typing instead
await panel.getByRole("button", { name: "Type instead" }).click(); await P.waitForTimeout(300);
await panel.getByLabel("Type your telegram").fill("hi bea"); await P.waitForTimeout(300);
check("typing turns into Morse on the tape", (await letters()) === "HIBEA", await letters());
await P.screenshot({ path: "tests/browser/.run/fun/telegraph-type.png" });
await panel.getByRole("button", { name: "Use the key" }).click();
await panel.getByRole("button", { name: "Code chart" }).click(); await P.waitForTimeout(300);
check("the key stays up with the chart open", await key.isVisible());
await panel.getByRole("button", { name: "Numbers in the chart" }).click(); await P.waitForTimeout(200);
check("the numbers row can be put away", (await panel.getByRole("listitem", { name: /^5:/ }).count()) === 0 && (await panel.getByRole("listitem").count()) === 26);
check("no 'tap a letter' line under the chart", (await panel.getByText("Tap a letter to see").count()) === 0);
await panel.getByRole("listitem", { name: /^Y:/ }).click(); await P.waitForTimeout(300);
check("tapping a letter in the chart doesn't key it for you", (await letters()) === "HIBEA", await letters());
check("it shows as a guide instead", /Now a dash/.test(await panel.locator(".tg-guide").innerText()));
const kb2 = await key.boundingBox();
await P.mouse.move(kb2.x + kb2.width * 0.8, kb2.y + kb2.height * 0.4);
await tapKey(560);
check("a right mark goes green", (await panel.locator(".tg-g-ok").count()) === 1);
await tapKey(70);
check("as you key, the chart narrows to what it could still be", (await panel.locator(".tg-chart-cell:not(.tg-chart-dim)").count()) < 12);
await P.screenshot({ path: "tests/browser/.run/fun/telegraph-chart.png" });
for (const m of "--") await tapKey(560);
await P.waitForTimeout(1100);
check("keying it yourself puts it on the tape", (await letters()) === "HIBEAY", await letters());
await panel.getByRole("button", { name: "Rub out the last letter" }).click(); await P.waitForTimeout(200);
check("rub out takes it off", (await letters()) === "HIBEA", await letters());
// Bea away from the chat, so it waits unread (as it would for a notification).
await B.page.goto(BASE + "/"); await B.page.waitForTimeout(2500);
await panel.getByRole("button", { name: "Send" }).click(); await P.waitForTimeout(1500);
const sent = await A.call("/src/lib/messages.ts", "listThread", { thread: { kind: "friend", id: bId } });
const rows = sent.ok?.messages ?? sent.ok?.rows ?? sent.ok ?? [];
const last = Array.isArray(rows) ? rows[rows.length - 1] : null;
check("it goes as a telegram text", last?.body === '.... .. / -... . .-\ntelegram:{"wpm":8}', [last?.body, sent.err]);
check("my card reads it out", (await P.locator(".tg-card").last().getAttribute("aria-label")) === "Telegram: HI BEA");
await P.getByRole("button", { name: "Close the telegraph" }).click(); await P.waitForTimeout(300);
check("closing brings the keyboard back", await P.getByPlaceholder("Message").isVisible());
const un = await B.call("/src/lib/messages.ts", "unreadSummary");
check("the unread list carries the telegram's speed, for the phone to play it", (un.ok?.latest ?? []).some((m) => m.wpm === 8 && m.preview === ".... .. / -... . .-"), un);
await B.page.getByRole("button", { name: "Skip" }).click().catch(() => {});
await openChat(B.page, "ann");
// Bea
const Q = B.page;
await Q.waitForSelector(".tg-card", { timeout: 15000 }).catch(() => {});
const card = Q.locator(".tg-card").last();
check("bea gets a telegram, not decoded yet", (await card.count()) === 1 && (await card.getAttribute("aria-label")) === "Telegram" && (await card.getByRole("button", { name: "Decode" }).count()) === 1);
check("with a play button", (await card.getByRole("button", { name: "Play it" }).count()) === 1);
await Q.screenshot({ path: "tests/browser/.run/fun/telegram-card.png" });
await Q.evaluate(() => localStorage.setItem("hollow-sound", "off")); // game sounds off: a telegram still plays
await Q.evaluate(() => { window.__osc = []; const st = OscillatorNode.prototype.start; OscillatorNode.prototype.start = function (...a) { window.__osc.push({ hz: this.frequency.value, state: this.context.state }); return st.apply(this, a); }; });
await card.getByRole("button", { name: "Play it" }).click(); await Q.waitForTimeout(1200);
const osc = await Q.evaluate(() => window.__osc);
check("play actually starts the tone", osc.some((o) => o.hz === 680), osc);
await Q.screenshot({ path: "tests/browser/.run/fun/telegram-playing.png" });
await card.getByRole("button", { name: "Stop" }).click().catch(() => {});
await card.getByRole("button", { name: "Decode" }).click(); await Q.waitForTimeout(300);
check("decode reads it", (await card.getAttribute("aria-label")) === "Telegram: HI BEA");
await Q.reload(); await Q.waitForTimeout(3000);
await openChat(Q, "ann");
check("and it stays decoded", (await Q.locator(".tg-card").last().getAttribute("aria-label")) === "Telegram: HI BEA");
check("no page errors", !A.errs.length && !B.errs.length, [...A.errs, ...B.errs]);
console.log(fails ? `${fails} FAILED` : "ALL PASS");
await browser.close();
