// Signal history into a chat here: Ana imports an older Signal .backup, then from her chat with Ben
// (menu › Add Signal history) adds her Signal chat with Dana into it, Dana's messages as Ben's.
// Ben sees them (marked "From Signal · added by ana"), at their Signal dates, not unread; adding
// again adds nothing; undo takes them back; in an encrypted chat they go in locked and both open
// them; into a trip chat with who's-who picked; from the history screen too.
import { chromium } from "playwright";
import { execFileSync } from "node:child_process";
import { mkdirSync } from "node:fs";
const BASE = "http://127.0.0.1:8080";
let fails = 0; const check = (l, c, x) => { if (!c) fails++; console.log((c ? "PASS " : "FAIL ") + l, c ? "" : JSON.stringify(x ?? "").slice(0, 500)); };
const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH || undefined });
const stamp = Date.now().toString(36);
mkdirSync("tests/browser/.run/sc", { recursive: true });
execFileSync("npx", ["--yes", "tsx", "--tsconfig", "tsconfig.json", "tests/signal-legacy-fixture.mts", "tests/browser/.run/old.backup"]);
async function person(tag) {
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 } });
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
    if (await page.getByRole("dialog", { name: `Chat with ${name}` }).count()) return;
    // Friends lives under Chats now: go that way when the old route doesn't show them.
    if (!(await page.locator(".app-sheet").getByText(name, { exact: true }).count())) {
      await page.getByRole("button", { name: "Chats", exact: true }).last().click(); await page.waitForTimeout(1200);
      await page.getByText(name, { exact: true }).first().click(); await page.waitForTimeout(1500);
    } else { await page.locator(".app-sheet").getByText(name, { exact: true }).first().click(); await page.waitForTimeout(1500); }
    if (await page.getByRole("dialog", { name: `Chat with ${name}` }).count()) return;
    await page.getByRole("button", { name: new RegExp(`^Message ${name}`) }).click(); await page.waitForTimeout(2000);
  };
  const back = () => page.evaluate(async () => (await import("/src/lib/sheet-back.ts")).hideCoveringSheet());
  return { page, call, errs, openChat, back };
}
const A = await person("ana"), B = await person("ben");
const code = (await A.call("/src/lib/friend-requests.ts", "newFriendInvite")).ok.code; await B.call("/src/lib/friends.ts", "acceptFriend", { code });
const bId = (await A.call("/src/lib/friends.ts", "listFriends")).ok[0].id;
const aId = (await B.call("/src/lib/friends.ts", "listFriends")).ok[0].id;
const M = "/src/lib/messages.ts";
await B.call(M, "sendToThread", { thread: { kind: "friend", id: aId }, id: `m-${stamp}b1`, kind: "text", body: "hello from the app" });

// Ana imports the old backup (Settings › Chats › Backups).
await A.page.goto(BASE + "/?settings=chats"); await A.page.waitForTimeout(3500);
await A.page.getByRole("button", { name: "Import", exact: true }).click(); await A.page.waitForTimeout(400);
await A.page.getByTestId("backup-file").setInputFiles("tests/browser/.run/old.backup"); await A.page.waitForTimeout(600);
await A.page.getByLabel("The 30-digit passphrase").fill("123451234512345123451234512345");
await A.page.getByRole("button", { name: "Import", exact: true }).last().click();
await A.page.getByRole("dialog", { name: "old.backup" }).waitFor({ timeout: 30000 });
await A.back(); await A.page.waitForTimeout(400);
await A.page.goto(BASE + "/"); await A.page.waitForTimeout(3500);

// From the chat with Ben: menu › Add Signal history › Dana Scully.
const addFromMenu = async (pick) => {
  await A.openChat("ben");
  await A.page.getByRole("button", { name: "More" }).click(); await A.page.waitForTimeout(400);
  await A.page.getByRole("button", { name: "Add Signal history" }).click(); await A.page.waitForTimeout(800);
  await A.page.getByRole("button", { name: new RegExp(`^${pick}`) }).click(); await A.page.waitForTimeout(1500);
};
await addFromMenu("Dana Scully");
const sheet = A.page.getByRole("dialog", { name: "Signal history into ben" });
const who = await sheet.getByLabel("Who is Dana Scully").inputValue();
check("who's who: Dana (the only other person) is guessed as Ben", who === bId, who);
await A.page.screenshot({ path: "tests/browser/.run/sc/into-who.png" });
await sheet.getByRole("button", { name: "Add 2 messages" }).click();
await A.page.getByTestId("into-done").waitFor({ timeout: 30000 });
check("added", /Added 2 messages to ben/.test(await A.page.getByTestId("into-done").innerText()));
await A.back(); await A.page.waitForTimeout(500);

// Ben's side.
let rows = (await B.call(M, "listThread", { thread: { kind: "friend", id: aId } })).ok;
const truth = rows.find((m) => m.body === "The truth is out there");
const cabin = rows.find((m) => m.kind === "photo" && m.body === "Here's the cabin");
check("Ben has Dana's line as his own, Ana's photo as Ana's, both marked imported by Ana", truth?.fromId === bId && cabin?.fromId === aId && truth?.imported?.byId === aId && cabin?.imported?.by === "ana", rows.map((m) => [m.body, m.fromId === aId ? "ana" : "ben", m.imported]));
check("at their Signal dates, before the app's message", truth && new Date(truth.at).getUTCFullYear() === 2024 && rows.findIndex((m) => m === truth) < rows.findIndex((m) => m.body === "hello from the app"), rows.map((m) => [m.body, m.at]));
const un = (await B.call(M, "unreadSummary")).ok;
check("not unread for Ben", !un.friends[aId], un);
await B.openChat("ana"); await B.page.waitForTimeout(1500);
const label = await B.page.getByTestId("from-signal").first().innerText().catch(() => "");
check("Ben's chat shows them as From Signal, added by ana", /From Signal · added by ana/.test(label), label);
const pic = await B.page.locator("img").evaluateAll((imgs) => imgs.some((i) => i.complete && i.naturalWidth > 0 && i.src.startsWith("data:image/jpeg")));
check("the photo shows for Ben", pic);
await B.page.screenshot({ path: "tests/browser/.run/sc/into-ben.png" });

// Again: nothing doubles. Then undo.
await addFromMenu("Dana Scully");
await A.page.getByRole("dialog", { name: "Signal history into ben" }).getByRole("button", { name: "Add 2 messages" }).click();
await A.page.getByTestId("into-done").waitFor({ timeout: 30000 });
const again = await A.page.getByTestId("into-done").innerText();
check("adding the same again adds nothing", /Added 0 messages/.test(again) && /2 were already there/.test(again), again);
await A.page.getByRole("button", { name: /^Undo/ }).click(); await A.page.waitForTimeout(1500);
rows = (await B.call(M, "listThread", { thread: { kind: "friend", id: aId } })).ok;
check("undo takes them back (the app's message stays)", !rows.some((m) => m.imported) && rows.some((m) => m.body === "hello from the app"), rows.map((m) => m.body));
check("Ben can't import as Ana into... a chat he's not in", !!(await B.call("/src/lib/chat-import.ts", "importToThread", { thread: { kind: "friend", id: "nobody-here" }, rows: [{ id: "m-zzzzzz1", from: aId, name: "x", at: Date.UTC(2024, 0, 1), kind: "text", body: "fake" }] })).err);
const strangerFrom = await A.call("/src/lib/chat-import.ts", "importToThread", { thread: { kind: "friend", id: bId }, rows: [{ id: "m-zzzzzz2", from: "someone-else", name: "x", at: Date.UTC(2024, 0, 1), kind: "text", body: "fake" }] });
check("only the chat's own people can be senders", /Only people in this chat/.test(strangerFrom.err ?? ""), strangerFrom);
await A.back(); await A.page.waitForTimeout(400);

// Encrypted: both set up, chat on; the import goes in locked and opens on both phones.
await A.page.evaluate(async (me) => (await import("/src/lib/e2e-client.ts")).setUpE2e(me, "moose lamps at dawn"), aId);
await B.page.evaluate(async (me) => (await import("/src/lib/e2e-client.ts")).setUpE2e(me, "bens own secret"), bId);
await A.call("/src/lib/e2e.ts", "setChatSeal", { friendId: bId, on: true });
const seal = (await B.call("/src/lib/e2e.ts", "chatSeal", { friendId: aId })).ok;
check("encryption on for both", seal?.on, seal);
await A.page.reload(); await A.page.waitForTimeout(3500);
await addFromMenu("Dana Scully");
await A.page.getByRole("dialog", { name: "Signal history into ben" }).getByRole("button", { name: "Add 2 messages" }).click();
await A.page.getByTestId("into-done").waitFor({ timeout: 30000 });
rows = (await B.call(M, "listThread", { thread: { kind: "friend", id: aId } })).ok;
const sealed = rows.filter((m) => m.imported);
check("in an encrypted chat they go in locked", sealed.length === 2 && sealed.every((m) => m.sealed) && !JSON.stringify(rows).includes("truth is out there"), sealed.map((m) => m.body.slice(0, 30)));
const opened = await B.page.evaluate(async ([me, friend, rows]) => (await import("/src/lib/e2e-client.ts")).openRows(me, friend, rows), [bId, aId, rows]);
const openedA = await A.page.evaluate(async ([me, friend]) => { const m = await import("/src/lib/messages.ts"); const r = await m.listThread({ data: { thread: { kind: "friend", id: friend }, media: true } }); return (await import("/src/lib/e2e-client.ts")).openRows(me, friend, r); }, [aId, bId]);
check("Ben opens them (Dana's line as his)", opened.some((m) => m.body === "The truth is out there" && !m.locked && m.fromId === bId), opened.map((m) => [m.body, m.locked]));
check("Ana opens them too", openedA.some((m) => m.body === "The truth is out there" && !m.locked) && openedA.some((m) => m.kind === "photo" && m.body === "Here's the cabin" && !m.locked && m.thumb.startsWith("data:image/jpeg")), openedA.map((m) => [m.kind, m.body, m.locked]));
await A.back(); await A.page.waitForTimeout(400);

// A trip chat, from the history screen: Camping crew into "Road trip", Dana picked as Ben by hand.
const g = await A.call("/src/lib/chat-groups.ts", "createGroup", { name: "Road trip", members: [bId] });
check("trip chat made", !!g.ok, g);
await A.page.goto(BASE + "/?settings=chats"); await A.page.waitForTimeout(3500);
await A.page.getByRole("button", { name: /^old\.backup/ }).click(); await A.page.waitForTimeout(800);
await A.page.getByRole("button", { name: /^Camping crew/ }).click(); await A.page.waitForTimeout(800);
await A.page.getByRole("button", { name: "Add to a chat here" }).click(); await A.page.waitForTimeout(1500);
const pickSheet = A.page.getByRole("dialog", { name: "Add to a chat here" });
await pickSheet.getByRole("button", { name: /^Road trip/ }).click(); await A.page.waitForTimeout(1500);
const guess = await pickSheet.getByLabel("Who is Dana Scully").inputValue();
check("no name match in the trip chat: left out until picked", guess === "", guess);
check("nothing to add yet", await pickSheet.getByRole("button", { name: "Add 0 messages" }).isDisabled());
await pickSheet.getByLabel("Who is Dana Scully").selectOption(bId);
await pickSheet.getByRole("button", { name: "Add 1 message" }).click();
await A.page.getByTestId("into-done").waitFor({ timeout: 30000 });
const groupId = g.ok?.id ?? (await A.call("/src/lib/chat-groups.ts", "listGroups")).ok.find((x) => x.name === "Road trip")?.id;
const grows = (await B.call(M, "listThread", { thread: { kind: "group", id: groupId } })).ok;
check("the trip chat has it, from Ben, imported by Ana", grows.some((m) => m.body === "Tents packed" && m.fromId === bId && m.imported?.byId === aId), grows.map((m) => [m.body, m.fromId, m.imported]));

// A big one: 2,000 messages and 134 photos. Asked about the photos (texts only), then into the chat
// with Ben (encrypted by now) in a few requests; a stopped import carries on where it got to.
const bigKey = execFileSync("npx", ["--yes", "tsx", "--tsconfig", "tsconfig.json", "tests/signal-big-fixture.mts", "tests/browser/.run/big.zip", "2000", "15"]).toString().trim().split("\n").at(-1);
await A.page.goto(BASE + "/?settings=chats"); await A.page.waitForTimeout(3500);
await A.page.getByRole("button", { name: "Import", exact: true }).click(); await A.page.waitForTimeout(400);
await A.page.getByTestId("backup-file").setInputFiles("tests/browser/.run/big.zip"); await A.page.waitForTimeout(600);
await A.page.getByLabel(/recovery key/).fill(bigKey);
await A.page.getByRole("button", { name: "Import", exact: true }).last().click();
await A.page.getByTestId("photo-choice").waitFor({ timeout: 90000 }).catch(async () => console.log("DIALOG:", await A.page.getByRole("dialog").last().innerText(), A.errs));
const choice = await A.page.getByTestId("photo-choice").innerText();
check("lots of photos: asked first, with how many and how big", /2,000 messages in 1 chat/.test(choice) && /134 photos, about/.test(choice), choice);
await A.page.getByRole("button", { name: "Texts only" }).click();
await A.page.getByRole("dialog", { name: "big.zip" }).waitFor({ timeout: 30000 });
await A.page.getByRole("button", { name: /^Fox Mulder/ }).click(); await A.page.waitForTimeout(1500);
const bigText = await A.page.getByTestId("history-messages").innerText();
check("texts only: photos noted as not brought in", /Message 2000/.test(bigText) && /A photo \(not brought in\)/.test(bigText), bigText.slice(-300));
await A.back(); await A.page.waitForTimeout(300); await A.back(); await A.page.waitForTimeout(300);
await A.page.goto(BASE + "/"); await A.page.waitForTimeout(3500);
await addFromMenu("Fox Mulder");
const bigSheet = A.page.getByRole("dialog", { name: "Signal history into ben" });
check("one-on-one: Fox is guessed as Ben", (await bigSheet.getByLabel("Who is Fox Mulder").inputValue()) === bId);
const t0 = Date.now();
await bigSheet.getByRole("button", { name: "Add 2,000 messages" }).click();
await A.page.getByTestId("into-done").waitFor({ timeout: 120000 });
const took = Date.now() - t0;
check(`2,000 messages added (locked) in ${Math.round(took / 1000)} s`, /Added 2,000 messages/.test(await A.page.getByTestId("into-done").innerText()) && took < 60000, took);
let page1 = (await B.call(M, "listThread", { thread: { kind: "friend", id: aId } })).ok;
let pages = 1, sawFirst = false;
while (page1.length && pages < 40) {
  const open = await B.page.evaluate(async ([me, friend, rows]) => (await import("/src/lib/e2e-client.ts")).openRows(me, friend, rows), [bId, aId, page1]);
  if (open.some((m) => m.body === "Message 1")) { sawFirst = true; break; }
  page1 = (await B.call(M, "listThread", { thread: { kind: "friend", id: aId }, before: page1[0].id })).ok; pages++;
}
check("Ben scrolls back to Message 1, a page at a time", sawFirst, pages);
// Stopped half way (as if the app closed): the sheet offers to carry on.
await A.back(); await A.page.waitForTimeout(400);
const imp = await A.page.evaluate(async () => (await import("/src/lib/chat-backup.ts")).listImports());
const big = imp.find((x) => x.name === "big.zip");
await A.page.evaluate(async ([importId, chatId, meId, bId]) => { const { kvStore } = await import("/src/lib/idb-kv.ts"); const key = `into:${importId}:${chatId}:${[meId, bId].sort().join(":")}`; await kvStore("atlas-history").put(key, { done: 1000, total: 2000, photos: false }); }, [big.id, big.chats[0].id, aId, bId]);
await addFromMenu("Fox Mulder");
const stopped = await A.page.getByTestId("into-stopped").innerText().catch(() => "");
check("a stopped import: carry on from where it got to", /Stopped at 1,000 of 2,000/.test(stopped), stopped);
await A.page.getByRole("button", { name: "Carry on from there" }).click();
await A.page.getByTestId("into-done").waitFor({ timeout: 60000 });
const carried = await A.page.getByTestId("into-done").innerText();
check("carrying on adds nothing twice", /Added 0 messages/.test(carried) && /1,000 were already there/.test(carried), carried);

// A newer backup of the same chat (the old 2,000 and 30 new): only the new ones are got ready and sent.
await A.page.evaluate(async ([importId, chatId]) => {
  const { kvStore } = await import("/src/lib/idb-kv.ts");
  const store = kvStore("atlas-history");
  const items = await store.get(`chat:${importId}:${chatId}`);
  const last = items.at(-1).at;
  for (let i = 1; i <= 30; i++) items.push({ at: last + i * 60_000, mine: i % 2 === 0, from: i % 2 === 0 ? "You" : "Fox Mulder", text: `Newer ${i}`, photos: [] });
  await store.put(`chat:${importId}:${chatId}`, items);
}, [big.id, big.chats[0].id]);
let uploads = 0;
const countUploads = (req) => { if (req.method() === "POST" && (req.postData() ?? "").includes('"rows"')) uploads++; };
A.page.on("request", countUploads);
const t1 = Date.now();
const newer = await A.page.evaluate(async ([meId, importId, chatId, bId]) => {
  const { importIntoChat } = await import("/src/lib/chat-backup.ts");
  return importIntoChat(meId, importId, chatId, { kind: "friend", id: bId }, { "Fox Mulder": bId }, () => {});
}, [aId, big.id, big.chats[0].id, bId]);
const took2 = Date.now() - t1;
A.page.off("request", countUploads);
check(`newer backup: only the 30 new ones added, in one upload (${(took2 / 1000).toFixed(1)} s, vs ${Math.round(took / 1000)} s for all 2,000)`, newer.added === 30 && newer.skipped === 2000 && uploads === 1 && took2 < took / 2, { newer, uploads, took2 });
// They're at their Signal dates, back in the chat's past: page back for them.
let pageN = (await B.call(M, "listThread", { thread: { kind: "friend", id: aId } })).ok;
const newerSeen = new Set();
for (let n = 0; pageN.length && n < 40 && newerSeen.size < 30; n++) {
  const open = await B.page.evaluate(async ([me, friend, rows]) => (await import("/src/lib/e2e-client.ts")).openRows(me, friend, rows), [bId, aId, pageN]);
  for (const m of open) if (/^Newer \d+$/.test(m.body)) newerSeen.add(m.body);
  pageN = (await B.call(M, "listThread", { thread: { kind: "friend", id: aId }, before: pageN[0].id })).ok;
}
check("…and Ben has all 30, locked like the rest", newerSeen.size === 30, newerSeen.size);

check("no page errors", !A.errs.length && !B.errs.length, [...A.errs, ...B.errs]);
await browser.close();
console.log(fails ? `${fails} FAILED` : "ALL PASS");
process.exit(fails ? 1 : 0);
