// Share what I'm listening to: Ana's phone posts the song; in Ben's chat with her it shows by her
// name ("Listening to … by … on Spotify"), sliding sideways when it's too long; gone when it stops.
import { chromium } from "playwright";
const BASE = "http://127.0.0.1:8080";
let fails = 0; const check = (l, c, x) => { if (!c) fails++; console.log((c ? "PASS " : "FAIL ") + l, c ? "" : JSON.stringify(x ?? "").slice(0, 400)); };
const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH || undefined });
const stamp = Date.now().toString(36);
async function person(tag) {
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 } });
  await ctx.route(/openfreemap/, (r) => r.fulfill({ contentType: "application/json", body: JSON.stringify({ version: 8, sources: {}, layers: [] }) }));
  const page = await ctx.newPage(); const errs = []; page.on("pageerror", (e) => errs.push(e.message));
  await page.goto(BASE + "/"); await page.waitForTimeout(2500);
  await page.evaluate(async (email) => fetch("/api/auth/sign-up/email", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ email, password: "correct-horse-9", name: email.split("-")[0] }) }), `${tag}-${stamp}@test.dev`);
  await page.goto(BASE + "/"); await page.waitForTimeout(3000);
  await page.getByRole("button", { name: "Skip" }).click().catch(() => {});
  const call = (mod, fn, data) => page.evaluate(async ([mod, fn, data]) => { try { const m = await import(mod); return { ok: await m[fn](data === undefined ? undefined : { data }) }; } catch (e) { return { err: String(e?.message ?? e) }; } }, [mod, fn, data]);
  const tab = async (label) => { await page.evaluate((label) => [...document.querySelectorAll("button")].find((b) => b.textContent?.trim().startsWith(label) && b.getAttribute("aria-pressed") !== null)?.click(), label); await page.waitForTimeout(900); };
  const openChat = async (name) => {
    await tab("Friends"); await page.getByRole("button", { name: "Move the menu up" }).click().catch(() => {}); await page.waitForTimeout(500);
    if (await page.getByRole("dialog", { name: `Chat with ${name}` }).count()) return;
    await page.locator(".app-sheet").getByText(name, { exact: true }).first().click(); await page.waitForTimeout(1500);
    if (await page.getByRole("dialog", { name: `Chat with ${name}` }).count()) return;
    await page.getByRole("button", { name: new RegExp(`^Message ${name}`) }).click(); await page.waitForTimeout(2000);
  };
  return { page, call, errs, openChat };
}
const A = await person("ana"), B = await person("ben");
const code = (await A.call("/src/lib/friend-requests.ts", "newFriendInvite")).ok.code; await B.call("/src/lib/friends.ts", "acceptFriend", { code });
const bId = (await A.call("/src/lib/friends.ts", "listFriends")).ok[0].id;
const aId = (await B.call("/src/lib/friends.ts", "listFriends")).ok[0].id;
const token = (await A.call("/src/lib/track-token.ts", "trackToken", { deviceId: `dev-${stamp}` })).ok?.token;
check("a device token", /^[0-9a-f]{64}$/.test(token ?? ""), token);
const post = (body) => A.page.evaluate(async ([t, b]) => (await fetch("/api/now-playing", { method: "POST", headers: { Authorization: `Bearer ${t}`, "Content-Type": "application/json" }, body: JSON.stringify(b) })).status, [token, body]);
check("no token: refused", (await A.page.evaluate(async () => (await fetch("/api/now-playing", { method: "POST", body: "{}" })).status)) === 401);
check("the song posted", (await post({ title: "Shake It Off", artist: "Taylor Swift", app: "Spotify" })) === 204);
await B.openChat("ana"); await B.page.waitForTimeout(6000);
const header = B.page.locator("header").first();
const line = B.page.getByLabel("Listening to Shake It Off by Taylor Swift on Spotify");
check("by her name: what she's listening to", (await line.count()) === 1, await header.innerText());
check("tapping it opens the song in Spotify", (await line.getAttribute("href")) === "https://open.spotify.com/search/Shake%20It%20Off%20Taylor%20Swift" && (await line.getAttribute("target")) === "_blank", await line.getAttribute("href"));
const sizes = await B.page.evaluate(() => { const l = document.querySelector('[aria-label^="Listening to"]'); const n = l?.parentElement?.firstElementChild; return { line: getComputedStyle(l).fontSize, name: n ? getComputedStyle(n).fontSize : null }; });
check("small, beside the bigger name", parseFloat(sizes.line) < parseFloat(sizes.name ?? "0"), sizes);
await B.page.screenshot({ path: "tests/browser/.run/sc/now-playing.png", clip: { x: 0, y: 0, width: 390, height: 120 } });
await post({ title: "Mine", artist: "", app: "" });
await B.page.waitForTimeout(6000);
check("short enough: it doesn't slide", (await B.page.getByLabel("Listening to Mine").count()) === 1 && (await B.page.locator(".slide-text").count()) === 0);
await post({ title: "All Too Well (10 Minute Version) (Taylor's Version) (From The Vault)", artist: "Taylor Swift", app: "Spotify" });
await B.page.waitForTimeout(6000);
check("too long: it slides sideways instead of being cut off", (await B.page.locator(".slide-text").count()) === 1);
await B.page.screenshot({ path: "tests/browser/.run/sc/now-playing-long.png", clip: { x: 0, y: 0, width: 390, height: 120 } });
await post({ stopped: true });
await B.page.waitForTimeout(6000);
check("stopped: gone", (await B.page.getByLabel(/^Listening to/).count()) === 0);
check("no page errors", !A.errs.length && !B.errs.length, [...A.errs, ...B.errs]);
await browser.close();
console.log(fails ? `${fails} FAILED` : "ALL PASS");
process.exit(fails ? 1 : 0);
