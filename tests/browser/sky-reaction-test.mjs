// Sky reactions: sent from the Sky tab of the sticker drawer, they play across the chat for both people, then go; tapping one plays it again.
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

// 1. In the chat: bea's avatar peeks in the corner on ann's screen.
await A.page.waitForSelector(".chat-peek", { timeout: 12000 }).catch(() => {});
check("bea's avatar shows in the corner for ann", (await A.page.locator(".chat-peek").count()) === 1 && (await A.page.getByText("bea is in the chat").count()) === 1);
check("and ann's for bea", (await B.page.locator(".chat-peek").count()) === 1);
// 2. Typing dots.
await B.page.locator("textarea").fill("hold on, typing a long one");
await A.page.waitForSelector(".chat-typing", { timeout: 8000 }).catch(() => {});
check("bea typing: dots by her avatar", (await A.page.locator(".chat-typing").count()) === 1);
await A.page.screenshot({ path: "tests/browser/.run/fun/peek-typing.png" });
await B.page.locator("textarea").fill("");
await A.page.getByRole("button", { name: "Stickers", exact: true }).click(); await A.page.waitForTimeout(800);
await A.page.getByRole("button", { name: "Sky", exact: true }).click(); await A.page.waitForTimeout(500);
check("the Sky tab has all 51 reactions", (await A.page.getByRole("button", { name: /^Send (Storm|Good morning|Good night|Meteor shower|To the Milky Way|Fireworks|Northern lights|Rainbow|Snow day|Whirlwind|Saturn|Eclipse|UFO|Love|Confetti|Fuming|Rain on me|Heat wave|Bigfoot|Bats|Tumbleweed|Mind blown|Make a wish|Thinking of you|High five|Laughing|Sigh|Birthday|Cherry blossoms|Lanterns|On my way|Hot air balloons|Mothman|Jackalope|Thunderbird|Fall leaves|To the moon|Happy New Year|You did it|Dance party|Gone fishing|Payday|Thank you|Shook|Feeling bubbly|Need coffee|Big hug|Lake monster|Boo|Cozy|Beach day)$/ }).count()) === 51);
await A.page.screenshot({ path: "tests/browser/.run/fun/sky-tray.png" });
await A.page.getByRole("button", { name: "Send Storm" }).click();
await A.page.waitForTimeout(1300);
check("ann sees the storm", (await A.page.locator('[data-testid="sky-reaction"][data-kind="sky-storm"]').count()) === 1);
await A.page.screenshot({ path: "tests/browser/.run/fun/sky-storm-a.png" });
await B.page.waitForFunction(() => document.querySelector('[data-testid="sky-reaction"]'), null, { timeout: 15000 }).catch(() => {});
check("bea sees it too", (await B.page.locator('[data-testid="sky-reaction"][data-kind="sky-storm"]').count()) === 1);
await B.page.waitForTimeout(300); await B.page.screenshot({ path: "tests/browser/.run/fun/sky-storm-b.png" });
await A.page.waitForTimeout(6000);
check("then it's gone", (await A.page.locator('[data-testid="sky-reaction"]').count()) === 0);
const ALL = [["Good morning", "morning"], ["Good night", "night"], ["Meteor shower", "meteors"], ["To the Milky Way", "zoom"], ["Fireworks", "fireworks"], ["Northern lights", "aurora"], ["Rainbow", "rainbow"], ["Snow day", "snow"], ["Whirlwind", "whirlwind"], ["Saturn", "saturn"], ["Eclipse", "eclipse"], ["UFO", "ufo"], ["Love", "love"], ["Confetti", "confetti"], ["Fuming", "fuming"], ["Rain on me", "drizzle"], ["Heat wave", "heat"], ["Bigfoot", "bigfoot"], ["Bats", "bats"]];
for (const [name, id] of ALL) {
  await A.page.getByRole("button", { name: "Stickers", exact: true }).click(); await A.page.waitForTimeout(500);
  await A.page.getByRole("button", { name: "Sky", exact: true }).click(); await A.page.waitForTimeout(300);
  await A.page.getByRole("button", { name: `Send ${name}` }).scrollIntoViewIfNeeded(); await A.page.getByRole("button", { name: `Send ${name}` }).click();
  await A.page.waitForTimeout(400);
  if (!(await A.page.locator(`[data-testid="sky-reaction"][data-kind="sky-${id}"]`).count())) check(`${name} plays`, false);
  for (const at of [1200, 2800]) { await A.page.waitForTimeout(at === 1200 ? 1200 : 1600); await A.page.screenshot({ path: `tests/browser/.run/fun/sky-${id}-${at}.png` }); }
  await A.page.waitForTimeout(3500);
}
// Tapping one in the chat plays it again.
await A.page.getByRole("button", { name: "Storm", exact: true }).last().click(); await A.page.waitForTimeout(800);
check("tapping it plays it again", (await A.page.locator('[data-testid="sky-reaction"][data-kind="sky-storm"]').count()) === 1);
await A.page.waitForTimeout(6000); await A.page.screenshot({ path: "tests/browser/.run/fun/sky-row.png" }); await B.page.screenshot({ path: "tests/browser/.run/fun/sky-row-b.png" });
check("no page errors", !A.errs.length && !B.errs.length, [...A.errs, ...B.errs]);
console.log(fails ? `${fails} FAILED` : "ALL PASS");
await browser.close();
