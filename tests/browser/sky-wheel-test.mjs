// The sky wheel: holding the chat's empty background opens a wheel of sky reactions; slide onto one and let go, or tap one, to send it.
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

const A_ = A.page;
const box = await A_.locator(".chat-messages").boundingBox();
const spot = { x: box.x + box.width / 2, y: box.y + 60 };
// A quick tap is just a tap.
await A_.mouse.move(spot.x, spot.y); await A_.mouse.down(); await A_.waitForTimeout(150); await A_.mouse.up(); await A_.waitForTimeout(500);
check("a quick tap opens nothing", (await A_.getByRole("dialog", { name: "Sky reactions" }).count()) === 0);
// Hold, slide onto Rainbow, let go.
await A_.mouse.down(); await A_.waitForTimeout(700);
const wheel = A_.getByRole("dialog", { name: "Sky reactions" });
check("holding the background opens the wheel", await wheel.isVisible());
check("seven kinds on the inner ring", (await wheel.locator('[data-sky-pick^="cat:"]').count()) === 7);
const kinds = await A_.evaluate(async () => { const m = await import("/src/components/sky-wheel.tsx"); const placed = m.SKY_CATS.flatMap((c) => c.ids); return { all: m.SKY_PICKS.length, placed: placed.length, unique: new Set(placed).size }; });
check("every sky reaction has exactly one kind", kinds.all === 51 && kinds.placed === 51 && kinds.unique === 51, kinds);
check("with nothing sent yet it opens at Party", (await wheel.getByRole("button", { name: "Party", pressed: true }).count()) === 1 && (await wheel.getByRole("button", { name: "Fireworks", exact: true }).count()) === 1);
// Slide over Weather (inner ring) and the outer ring switches to it; then out onto Rainbow.
const wk = await wheel.getByRole("button", { name: "Weather", exact: true }).boundingBox();
await A_.mouse.move(wk.x + wk.width / 2, wk.y + wk.height / 2, { steps: 6 }); await A_.waitForTimeout(250);
check("sliding over a kind opens it", (await wheel.getByRole("button", { name: "Weather", pressed: true }).count()) === 1 && (await wheel.getByRole("button", { name: "Rainbow", exact: true }).count()) === 1);
const rb = await wheel.getByRole("button", { name: "Rainbow", exact: true }).boundingBox();
await A_.mouse.move(rb.x + rb.width / 2, rb.y + rb.height / 2, { steps: 6 }); await A_.waitForTimeout(250);
check("the middle names the one under your finger", (await wheel.getByText("Rainbow", { exact: true }).count()) === 1);
await A_.screenshot({ path: "tests/browser/.run/fun/wheel.png" });
await A_.mouse.up(); await A_.waitForTimeout(1200);
check("letting go sends it: ann's sky", (await A_.locator('[data-testid="sky-reaction"][data-kind="sky-rainbow"]').count()) === 1 && (await wheel.count()) === 0);
await B.page.waitForFunction(() => document.querySelector('[data-testid="sky-reaction"][data-kind="sky-rainbow"]'), null, { timeout: 15000 }).catch(() => {});
check("and bea's", (await B.page.locator('[data-testid="sky-reaction"][data-kind="sky-rainbow"]').count()) === 1);
await A_.waitForTimeout(6000);
// Hold, let go off the wheel: it stays up to tap; tap Snow day.
await A_.mouse.move(spot.x, spot.y); await A_.mouse.down(); await A_.waitForTimeout(700); await A_.mouse.up(); await A_.waitForTimeout(300);
check("letting go off a reaction keeps the wheel up", await wheel.isVisible());
check("next time it opens at Recent, with Rainbow in it", (await wheel.getByRole("button", { name: "Recent", pressed: true }).count()) === 1 && (await wheel.getByRole("button", { name: "Rainbow", exact: true }).count()) === 1);
await A_.screenshot({ path: "tests/browser/.run/fun/wheel-recent.png" });
await wheel.getByRole("button", { name: "Weather", exact: true }).click(); await A_.waitForTimeout(300);
await wheel.getByRole("button", { name: "Snow day", exact: true }).click(); await A_.waitForTimeout(1200);
check("tapping one sends it", (await A_.locator('[data-testid="sky-reaction"][data-kind="sky-snow"]').count()) === 1);
await A_.waitForTimeout(6000);
// Tapping off the wheel puts it away; so does back.
await A_.mouse.move(spot.x, spot.y); await A_.mouse.down(); await A_.waitForTimeout(700); await A_.mouse.up();
await A_.mouse.click(8, 840); await A_.waitForTimeout(300);
check("tapping off the wheel closes it", (await wheel.count()) === 0);
await A_.mouse.move(spot.x, spot.y); await A_.mouse.down(); await A_.waitForTimeout(700); await A_.mouse.up();
await A_.evaluate(() => import("/src/lib/sheet-back.ts").then((m) => m.hideCoveringSheet())); await A_.waitForTimeout(400);
check("back closes it, and the chat stays", (await wheel.count()) === 0 && (await A_.getByRole("dialog", { name: "Chat with bea" }).count()) === 1);
// Holding a message is the message's menu, not the wheel.
const bubble = await A_.locator("[data-bubble]").last().boundingBox();
await A_.mouse.move(bubble.x + bubble.width / 2, bubble.y + bubble.height / 2); await A_.mouse.down(); await A_.waitForTimeout(700); await A_.mouse.up(); await A_.waitForTimeout(300);
check("holding a message doesn't open the wheel", (await wheel.count()) === 0);
check("no page errors", !A.errs.length && !B.errs.length, [...A.errs, ...B.errs]);
console.log(fails ? `${fails} FAILED` : "ALL PASS");
await browser.close();
