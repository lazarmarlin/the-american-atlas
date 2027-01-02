// Account backup: Settings › Account › Download my data makes one .zip with every kind of data that is
// yours (a photo from storage as a file, a chat, a friend), and none of the sign-in secrets.
import { chromium } from "playwright";
import { readFileSync, mkdirSync, writeFileSync } from "node:fs";
import { execFileSync } from "node:child_process";
const BASE = "http://127.0.0.1:8080";
let fails = 0; const check = (l, c, x) => { if (!c) fails++; console.log((c ? "PASS " : "FAIL ") + l, c ? "" : JSON.stringify(x ?? "").slice(0, 400)); };
const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH || undefined });
const stamp = Date.now().toString(36);
mkdirSync("tests/browser/.run/sc", { recursive: true });
async function person(tag) {
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, acceptDownloads: true });
  await ctx.route(/openfreemap/, (r) => r.fulfill({ contentType: "application/json", body: JSON.stringify({ version: 8, sources: {}, layers: [] }) }));
  const page = await ctx.newPage(); const errs = []; page.on("pageerror", (e) => errs.push(e.message));
  await page.goto(BASE + "/"); await page.waitForTimeout(3000);
  const email = `${tag}-${stamp}@test.dev`;
  await page.evaluate(async (email) => fetch("/api/auth/sign-up/email", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ email, password: "correct-horse-9", name: email.split("-")[0] }) }), email);
  await page.goto(BASE + "/"); await page.waitForTimeout(3500);
  await page.getByRole("button", { name: "Skip" }).click().catch(() => {});
  const call = (mod, fn, data) => page.evaluate(async ([mod, fn, data]) => { try { const m = await import(mod); return { ok: await m[fn](data === undefined ? undefined : { data }) }; } catch (e) { return { err: String(e?.message ?? e) }; } }, [mod, fn, data]);
  const tab = async (label) => { await page.evaluate((label) => [...document.querySelectorAll("button")].find((b) => b.textContent?.trim().startsWith(label) && b.getAttribute("aria-pressed") !== null)?.click(), label); await page.waitForTimeout(900); };
  const openChat = async (name) => {
    if (await page.getByRole("dialog", { name: `Chat with ${name}` }).count()) return;
    await tab("Friends"); await page.getByRole("button", { name: "Move the menu up" }).click().catch(() => {}); await page.waitForTimeout(500);
    await page.locator(".app-sheet").getByText(name, { exact: true }).first().click(); await page.waitForTimeout(1500);
    await page.getByRole("button", { name: new RegExp(`^Message ${name}`) }).click(); await page.waitForTimeout(2000);
  };
  return { page, call, errs, openChat };
}
const A = await person("ana"), B = await person("ben");
const code = (await A.call("/src/lib/friend-requests.ts", "newFriendInvite")).ok.code; await B.call("/src/lib/friends.ts", "acceptFriend", { code });
const aId = (await B.call("/src/lib/friends.ts", "listFriends")).ok[0].id;
const bId = (await A.call("/src/lib/friends.ts", "listFriends")).ok[0].id;
await B.call("/src/lib/messages.ts", "sendToThread", { thread: { kind: "friend", id: aId }, id: `m-${stamp}b1`, kind: "text", body: "found tracks by the creek" });
await A.call("/src/lib/messages.ts", "sendToThread", { thread: { kind: "friend", id: bId }, id: `m-${stamp}a1`, kind: "text", body: "on my way" });
const jpg = await A.page.evaluate(() => { const c = document.createElement("canvas"); c.width = 120; c.height = 90; const g = c.getContext("2d"); g.fillStyle = "#3aa0c8"; g.fillRect(0, 0, 120, 90); return c.toDataURL("image/jpeg", 0.7); });
const photoId = `ph-${stamp}`;
const saved = await A.call("/src/lib/photos.ts", "savePhoto", { id: photoId, poiId: "county:55001", caption: "creek crossing", takenAt: Date.now() - 3600_000, lat: 43.97, lon: -89.77, thumb: jpg, image: jpg });
check("a photo saved", !saved.err, saved.err);

// Settings › Account › Your data.
await A.page.goto(BASE + "/?settings=account");
await A.page.getByRole("heading", { name: "Your data" }).waitFor({ timeout: 30000 }).catch(() => {});
check("Settings › Account has Your data", (await A.page.getByRole("heading", { name: "Your data" }).count()) === 1);
const [download] = await Promise.all([
  A.page.waitForEvent("download", { timeout: 60000 }),
  A.page.getByRole("button", { name: "Download my data" }).click(),
]);
const zipPath = `tests/browser/.run/account-${stamp}.zip`;
await download.saveAs(zipPath);
await A.page.screenshot({ path: "tests/browser/.run/sc/account-backup.png" });
check("named for the app and the day", /^american-atlas-backup-\d{4}-\d{2}-\d{2}\.zip$/.test(download.suggestedFilename()), download.suggestedFilename());
check("the summary shows", (await A.page.getByTestId("account-backup-done").count()) === 1);

const { unzipSync, strFromU8 } = await import("fflate");
const files = unzipSync(new Uint8Array(readFileSync(zipPath)));
const names = Object.keys(files);
const json = (n) => JSON.parse(strFromU8(files[n]));
check("README and account.json", names.includes("README.txt") && names.includes("account.json"), names.slice(0, 20));
const account = json("account.json");
check("account.json names the account", account.user.email === `ana-${stamp}@test.dev`, account.user);
const kinds = account.tables.map((t) => t.name);
check("profile, friends, messages and photos are in it", ["profiles", "friendships", "messages", "photos"].every((k) => kinds.includes(k)), kinds);
const photos = json("data/photos.json");
const photo = photos.find((p) => p.id === photoId);
check("the photo's row is there with its caption", photo?.caption === "creek crossing", photo);
check("the photo's picture is a file in the zip", typeof photo?.image === "string" && names.includes(photo.image) && files[photo.image][0] === 0xff && files[photo.image][1] === 0xd8, photo?.image);
const msgs = json("data/messages.json");
check("both sides of the chat are in it", msgs.length >= 2, msgs.length);
check("nothing missing", !names.includes("missing.txt"));
const all = names.filter((n) => n.startsWith("data/")).map((n) => strFromU8(files[n])).join("\n");
check("no sign-in secrets", !/"(token|password|token_hash|access_token|refresh_token)"\s*:/.test(all) && !names.some((n) => /session|push_tokens|track_tokens/.test(n)));
check("nobody else's rows (Ben's photos aren't there)", photos.every((p) => p.user_id === photo.user_id));

// Ben can't ask for Ana's rows: the server only ever reads the asker's.
const benPage = await B.call("/src/lib/account-export.ts", "accountExportPage", { table: "photos", from: 0 });
check("another account sees only its own rows", !benPage.err && JSON.parse(benPage.ok.rows).length === 0, benPage);
const bad = await B.call("/src/lib/account-export.ts", "accountExportPage", { table: "session", from: 0 });
check("sign-in tables can't be asked for", !!bad.err, bad);
check("no page errors", !A.errs.length && !B.errs.length, [...A.errs, ...B.errs]);
await browser.close();
console.log(fails ? `${fails} FAILED` : "all passed");
process.exit(fails ? 1 : 0);
