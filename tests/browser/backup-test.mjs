// Chat backups in Signal's format: export one chat from its menu (text, a photo, an encrypted
// message), save the .zip, see the recovery key; import it in Settings › Chats › Backups with the
// key (a wrong key refused) and read it as history; export all chats; import an older-style
// Signal .backup built by the node test's writer; remove an import.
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
const bId = (await A.call("/src/lib/friends.ts", "listFriends")).ok[0].id;
const aId = (await B.call("/src/lib/friends.ts", "listFriends")).ok[0].id;
const M = "/src/lib/messages.ts";

// A short chat: Ben says hi, Ana sends a photo (from the screen), a place card goes as text.
await B.call(M, "sendToThread", { thread: { kind: "friend", id: aId }, id: `m-${stamp}b1`, kind: "text", body: "found tracks by the creek" });
await A.openChat("ben");
const pic = await A.page.evaluate(() => { const k = document.createElement("canvas"); k.width = 320; k.height = 200; const g = k.getContext("2d"); g.fillStyle = "#c42"; g.fillRect(0, 0, 320, 200); return k.toDataURL("image/jpeg").split(",")[1]; });
await A.page.locator('input[type="file"][accept="image/*"][multiple]').setInputFiles([{ name: "p.jpg", mimeType: "image/jpeg", buffer: Buffer.from(pic, "base64") }]);
await A.page.waitForTimeout(500);
await A.page.getByPlaceholder(/A line about this photo/).fill("plaster cast");
await A.page.getByRole("button", { name: "Send", exact: true }).last().click(); await A.page.waitForTimeout(4000);
await A.page.getByPlaceholder("Message").fill("size 17, easily");
await A.page.getByRole("button", { name: "Send", exact: true }).click(); await A.page.waitForTimeout(2500);

// Menu › Export this chat.
await A.page.getByRole("button", { name: "More" }).click(); await A.page.waitForTimeout(400);
await A.page.getByRole("button", { name: "Export this chat" }).click(); await A.page.waitForTimeout(400);
await A.page.getByRole("button", { name: "Export this chat" }).last().click();
await A.page.getByTestId("recovery-key").waitFor({ timeout: 30000 });
const shownKey = await A.page.getByTestId("recovery-key").innerText();
check("a recovery key shows, in groups of four like Signal's", /^([0-9A-Z]{4} ){15}[0-9A-Z]{4}$/.test(shownKey.trim()), shownKey);
const summary = await A.page.getByRole("dialog", { name: /Export ben/ }).innerText();
check("it says what's in it", /3 messages and 1 photo/.test(summary), summary);
await A.page.screenshot({ path: "tests/browser/.run/sc/backup-key.png" });
const [dl] = await Promise.all([A.page.waitForEvent("download"), A.page.getByRole("button", { name: "Save the backup file" }).click()]);
const zipPath = `tests/browser/.run/${dl.suggestedFilename()}`;
await dl.saveAs(zipPath);
writeFileSync("tests/browser/.run/backup-key.txt", `${zipPath}\n${shownKey.trim()}\n`);
check("the file is named like a Signal snapshot", /^signal-backup-\d{4}(-\d\d){5}-ben\.zip$/.test(dl.suggestedFilename()), dl.suggestedFilename());
const names = execFileSync("unzip", ["-Z1", zipPath]).toString().trim().split("\n");
check("inside: SignalBackups/signal-backup-…/{metadata,main,files} and files/xx/…", names.some((n) => /^SignalBackups\/signal-backup-[\d-]+\/main$/.test(n)) && names.some((n) => /\/metadata$/.test(n)) && names.some((n) => /^SignalBackups\/files\/[0-9a-f]{2}\/[0-9a-f]{64}$/.test(n)), names);
check("no plain words in the file", !readFileSync(zipPath).includes(Buffer.from("plaster")), "");
await A.page.getByRole("button", { name: "Close" }).click(); await A.page.waitForTimeout(400);

// Settings › Chats › Backups › Import (Ben imports it: anyone with the file and the key can read it).
await B.page.goto(BASE + "/?settings=chats"); await B.page.waitForTimeout(3500);
check("Settings › Chats has Backups", (await B.page.getByRole("heading", { name: "Backups" }).count()) === 1);
await B.page.getByRole("button", { name: "Import", exact: true }).click(); await B.page.waitForTimeout(400);
await B.page.getByTestId("backup-file").setInputFiles(zipPath); await B.page.waitForTimeout(600);
await B.page.getByLabel(/recovery key/).fill("aaaa".repeat(16));
await B.page.getByRole("button", { name: "Import", exact: true }).last().click(); await B.page.waitForTimeout(2500);
const wrong = await B.page.getByRole("dialog", { name: "Import a backup" }).innerText();
check("a wrong key is refused", /doesn't open this backup/.test(wrong), wrong);
await B.page.getByLabel(/recovery key/).fill(shownKey.toLowerCase());
await B.page.getByRole("button", { name: "Import", exact: true }).last().click();
await B.page.getByRole("dialog", { name: /signal-backup-/ }).waitFor({ timeout: 20000 });
const list = await B.page.getByRole("dialog", { name: /signal-backup-/ }).innerText();
check("the imported backup lists the chat", /This app/.test(list) && /\bben\b/.test(list) && /3 messages/.test(list), list);
await B.page.getByRole("button", { name: /^ben/ }).click(); await B.page.waitForTimeout(1500);
const chatText = await B.page.getByTestId("history-messages").innerText();
check("history: the messages, in order", /found tracks by the creek[\s\S]*plaster cast[\s\S]*size 17, easily/.test(chatText), chatText);
const imgOk = await B.page.locator('[data-testid="history-messages"] img').evaluate((img) => img.complete && img.naturalWidth === 320).catch(() => false);
check("history: the photo opens", imgOk);
await B.page.screenshot({ path: "tests/browser/.run/sc/backup-history.png" });
await B.page.evaluate(async () => (await import("/src/lib/sheet-back.ts")).hideCoveringSheet()); await B.page.waitForTimeout(600);
check("back steps from the chat to the list", (await B.page.getByRole("dialog", { name: /signal-backup-/ }).innerText()).includes("Remove from this phone"));

// An older-style Signal .backup (written by the node test's writer), imported with its passphrase.
execFileSync("npx", ["--yes", "tsx", "--tsconfig", "tsconfig.json", "tests/signal-legacy-fixture.mts", "tests/browser/.run/old.backup"]);
await B.page.evaluate(async () => (await import("/src/lib/sheet-back.ts")).hideCoveringSheet()); await B.page.waitForTimeout(600);
await B.page.getByRole("button", { name: "Import", exact: true }).click(); await B.page.waitForTimeout(400);
await B.page.getByTestId("backup-file").setInputFiles("tests/browser/.run/old.backup"); await B.page.waitForTimeout(600);
await B.page.getByLabel("The 30-digit passphrase").fill("12345 12345 12345 12345 12345 12345");
await B.page.getByRole("button", { name: "Import", exact: true }).last().click();
await B.page.getByRole("dialog", { name: "old.backup" }).waitFor({ timeout: 30000 });
const old = await B.page.getByRole("dialog", { name: "old.backup" }).innerText();
check("older .backup: its chats", /Signal \(older backup\)/.test(old) && /Dana Scully/.test(old) && /Camping crew/.test(old), old);
await B.page.getByRole("button", { name: /^Camping crew/ }).click(); await B.page.waitForTimeout(1000);
const camp = await B.page.getByTestId("history-messages").innerText();
check("older .backup: group messages with who sent them", /Dana Scully[\s\S]*Tents packed/.test(camp), camp);
await B.page.evaluate(async () => (await import("/src/lib/sheet-back.ts")).hideCoveringSheet()); await B.page.waitForTimeout(500);
await B.page.getByRole("button", { name: "Remove from this phone" }).click();
await B.page.getByRole("button", { name: "Remove", exact: true }).click(); await B.page.waitForTimeout(800);
const left = await B.page.locator("section", { has: B.page.getByRole("heading", { name: "Backups" }) }).innerText();
check("removed: only the first import left", !/old\.backup/.test(left) && /signal-backup-/.test(left), left);

// Export all chats from Settings.
await A.page.goto(BASE + "/?settings=chats"); await A.page.waitForTimeout(3500);
await A.page.getByRole("button", { name: "Export chats" }).click(); await A.page.waitForTimeout(400);
await A.page.getByRole("button", { name: "Export all chats" }).click();
await A.page.getByTestId("recovery-key").waitFor({ timeout: 30000 });
const all = await A.page.getByRole("dialog", { name: "Export chats" }).innerText();
check("export all: every chat", /3 messages and 1 photo/.test(all), all);

check("no page errors", !A.errs.length && !B.errs.length, [...A.errs, ...B.errs]);
await browser.close();
console.log(fails ? `${fails} FAILED` : "ALL PASS");
process.exit(fails ? 1 : 0);
