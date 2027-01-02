// The newer sky reactions: each plays; Rain on me rains on one side; the same one from both of you within 10 seconds plays bigger.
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

const send = async (P, name) => {
  await P.getByRole("button", { name: "Stickers", exact: true }).click(); await P.waitForTimeout(500);
  await P.getByRole("button", { name: "Sky", exact: true }).click(); await P.waitForTimeout(300);
  if (process.env.TRAY) { await P.getByRole("button", { name: "Send Beach day" }).scrollIntoViewIfNeeded(); await P.waitForTimeout(300); await P.screenshot({ path: "tests/browser/.run/fun/sky-tray-new.png" }); }
  const b = P.getByRole("button", { name: `Send ${name}` }); await b.scrollIntoViewIfNeeded(); await b.click();
};
const NEW = [["On my way", "onmyway"], ["Fall leaves", "autumn"], ["To the moon", "rocket"], ["Happy New Year", "newyear"], ["You did it", "trophy"], ["Dance party", "disco"], ["Gone fishing", "fishing"], ["Payday", "payday"], ["Thank you", "roses"], ["Shook", "shook"], ["Feeling bubbly", "bubbles"], ["Need coffee", "coffee"], ["Big hug", "hug"], ["Lake monster", "lakemonster"], ["Boo", "ghosts"], ["Cozy", "campfire"], ["Beach day", "beach"]];
const only = process.env.ONLY ? process.env.ONLY.split(",") : null;
for (const [name, id] of NEW) {
  if (only && !only.includes(id)) continue;
  await send(A.page, name); await A.page.waitForTimeout(300);
  check(`${name} plays`, (await A.page.locator(`[data-testid="sky-reaction"][data-kind="sky-${id}"]`).count()) === 1);
  for (const at of [1000, 2400, 3600]) { await A.page.waitForTimeout(at === 1000 ? 700 : at === 2400 ? 1400 : 1200); await A.page.screenshot({ path: `tests/browser/.run/fun/more-${id}-${at}.png` }); }
  await A.page.waitForTimeout(2600);
}
if (!only) {
  // Both of you, the same one, close together: it plays bigger.
  for (const [name, id] of [["Rainbow", "rainbow"], ["Fireworks", "fireworks"], ["Bigfoot", "bigfoot"], ["Mothman", "mothman"]]) {
    await send(A.page, name); await A.page.waitForTimeout(1500);
    await send(B.page, name);
    await A.page.waitForFunction((k) => document.querySelector(`[data-testid="sky-reaction"][data-kind="sky-${k}"][data-double]`), id, { timeout: 15000 }).catch(() => {});
    check(`${name} twice: bigger for ann`, (await A.page.locator(`[data-testid="sky-reaction"][data-kind="sky-${id}"][data-double]`).count()) === 1);
    await B.page.waitForTimeout(300);
    check(`${name} twice: bigger for bea`, (await B.page.locator(`[data-testid="sky-reaction"][data-kind="sky-${id}"][data-double]`).count()) === 1);
    await A.page.waitForTimeout(1600); await A.page.screenshot({ path: `tests/browser/.run/fun/double-${id}.png` });
    await A.page.waitForTimeout(5000);
  }
  // Too far apart: just the ordinary one.
  await send(A.page, "Love"); await A.page.waitForTimeout(12000); await send(B.page, "Love");
  await A.page.waitForFunction(() => document.querySelector('[data-testid="sky-reaction"][data-kind="sky-love"]'), null, { timeout: 15000 }).catch(() => {});
  check("more than 10 seconds apart: not doubled", (await A.page.locator('[data-testid="sky-reaction"][data-kind="sky-love"]').count()) === 1 && (await A.page.locator("[data-double]").count()) === 0);
}
check("no page errors", !A.errs.length && !B.errs.length, [...A.errs, ...B.errs]);
console.log(fails ? `${fails} FAILED` : "ALL PASS");
await browser.close();
