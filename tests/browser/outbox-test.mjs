import { chromium } from "playwright";
const BASE = "http://127.0.0.1:8080";
const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH || undefined });
const stamp = Date.now().toString(36);
const check = (l, c, x) => console.log((c ? "PASS " : "FAIL ") + l, c ? "" : JSON.stringify(x ?? "").slice(0, 300));
async function person(tag) {
  const ctx = await browser.newContext({ viewport: { width: 360, height: 780 } });
  await ctx.route(/openfreemap/, (r) => r.fulfill({ contentType: "application/json", body: JSON.stringify({ version: 8, sources: {}, layers: [] }) }));
  const page = await ctx.newPage(); const errs = []; page.on("pageerror", (e) => errs.push(e.message));
  await page.goto(BASE + "/"); await page.waitForTimeout(4500);
  await page.evaluate(async (email) => fetch("/api/auth/sign-up/email", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ email, password: "correct-horse-9", name: email.split("-")[0] }) }), `${tag}-${stamp}@test.dev`);
  await page.goto(BASE + "/"); await page.waitForTimeout(3500);
  await page.getByRole("button", { name: "Skip" }).click().catch(() => {});
  const call = (mod, fn, data) => page.evaluate(async ([mod, fn, data]) => { try { const m = await import(mod); return { ok: await m[fn](data === undefined ? undefined : { data }) }; } catch (e) { return { err: String(e?.message ?? e) }; } }, [mod, fn, data]);
  return { ctx, page, call, errs };
}
const A = await person("lazar"), B = await person("taylor");
const code = (await A.call("/src/lib/friend-requests.ts", "newFriendInvite")).ok.code; await B.call("/src/lib/friends.ts", "acceptFriend", { code });
const aId = (await B.call("/src/lib/friends.ts", "listFriends")).ok[0].id;
const bThread = async () => (await B.call("/src/lib/messages.ts", "listThread", { thread: { kind: "friend", id: aId } })).ok.map((m) => m.body);
const p = A.page;
const openChat = async () => { await p.getByRole("button", { name: /^Chats/ }).first().click(); await p.waitForTimeout(1500); await p.getByRole("dialog", { name: "Messages" }).getByText("taylor", { exact: true }).click(); await p.waitForTimeout(2000); };
await openChat();
// 1. no signal
await A.ctx.setOffline(true); await p.waitForTimeout(500);
await p.getByPlaceholder("Message").fill("No bars out here");
await p.getByRole("button", { name: "Send", exact: true }).click(); await p.waitForTimeout(1500);
await p.getByPlaceholder("Message").fill("Second one");
await p.getByRole("button", { name: "Send", exact: true }).click(); await p.waitForTimeout(1500);
check("offline: message stays in the chat", await p.getByText("No bars out here").count() === 1 && await p.getByText("Second one").count() === 1);
check("offline: marked Sending…, box cleared, no error", (await p.getByText("Sending…").count()) === 2 && (await p.getByPlaceholder("Message").inputValue()) === "" && !(await p.getByText(/Couldn't|Failed/).count()));
await p.screenshot({ path: "tests/browser/.run/sc/a1-offline.png" });
// close and reopen the chat, still offline
await p.evaluate(async () => { const { hideCoveringSheet } = await import("/src/lib/sheet-back.ts"); hideCoveringSheet(); }); await p.waitForTimeout(600);
await p.getByRole("dialog", { name: "Messages" }).getByText("taylor", { exact: true }).click(); await p.waitForTimeout(2500);
check("reopened chat (still offline) still shows them as Sending…", (await p.getByText("Sending…").count()) === 2, await p.getByText("Sending…").count());
// 2. signal back
await A.ctx.setOffline(false);
await p.waitForTimeout(6000);
const got = await bThread();
check("back online: both delivered, in order", got.indexOf("No bars out here") >= 0 && got.indexOf("No bars out here") < got.indexOf("Second one"), got);
check("Sending… gone", (await p.getByText("Sending…").count()) === 0);
// 3. weak signal: online, but every send fails; then the app is closed and reopened
await A.ctx.route(/_serverFn/, (r) => (r.request().postData() ?? "").includes("Lost in a dead zone") ? r.abort("failed") : r.continue());
await p.getByPlaceholder("Message").fill("Lost in a dead zone");
await p.getByRole("button", { name: "Send", exact: true }).click(); await p.waitForTimeout(2000);
check("weak signal: kept as Sending…", (await p.getByText("Sending…").count()) === 1);
await p.reload(); await p.waitForTimeout(6000);
await openChat(); await p.waitForTimeout(1500);
check("after reopening the app: still in the chat as Sending…", (await p.getByText("Lost in a dead zone").count()) === 1 && (await p.getByText("Sending…").count()) === 1);
await A.ctx.unroute(/_serverFn/);
await p.waitForTimeout(18000);
check("signal good again: goes out on its own (chat open)", (await bThread()).includes("Lost in a dead zone"));
// 4. server refuses: text comes back with the reason
const long = "x".repeat(5000);
await p.getByPlaceholder("Message").fill(long);
await p.getByRole("button", { name: "Send", exact: true }).click(); await p.waitForTimeout(2500);
check("server refusal: text back in the box, nothing left Sending…", (await p.getByPlaceholder("Message").inputValue()).length > 1000 && (await p.getByText("Sending…").count()) === 0);
// 5. place adds retried while 'online' but failing
await p.getByPlaceholder("Message").fill("");
await p.evaluate(async () => { const { hideCoveringSheet } = await import("/src/lib/sheet-back.ts"); hideCoveringSheet(); hideCoveringSheet(); }); await p.waitForTimeout(800);
await A.ctx.route(/_serverFn/, (r) => (r.request().postData() ?? "").includes("county:55001") ? r.abort("failed") : r.continue());
await p.evaluate(async () => { const v = await import("/src/lib/vault.ts"); await v.vaultSaveMark({ id: "county:55001", name: "Adams County", category: "county", state: "WI", lat: 43.97, lon: -89.77, points: 10, sys: "", paths: [], visitedOn: null, note: "", photo: "", visits: [{ id: "v1", visitedOn: "2026-11-26", note: "", photo: "" }] }); });
await p.reload(); await p.waitForTimeout(6000);
const pend = await p.evaluate(async () => (await (await import("/src/lib/vault.ts")).readVault()).pending);
check("place waiting to sync", pend >= 1, pend);
await A.ctx.unroute(/_serverFn/);
await p.waitForTimeout(34000);
const pend2 = await p.evaluate(async () => (await (await import("/src/lib/vault.ts")).readVault()).pending);
const onServer = (await A.call("/src/lib/marks.ts", "listMarks")).ok.some((m) => m.id === "county:55001");
check("retried within 30 s without the phone going offline", pend2 === 0 && onServer, { pend2, onServer });
check("no page errors", !A.errs.length && !B.errs.length, [...A.errs, ...B.errs]);
await browser.close();
