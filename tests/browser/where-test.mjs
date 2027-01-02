import { chromium } from "playwright";
const BASE = "http://127.0.0.1:8080";
const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH || undefined });
const stamp = Date.now().toString(36);
let fails = 0; const check = (l, c, x) => { if (!c) fails++; console.log((c ? "PASS " : "FAIL ") + l, c ? "" : JSON.stringify(x ?? "").slice(0, 500)); };
async function person(tag, geo) {
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, permissions: ["geolocation"], geolocation: geo });
  await ctx.route(/openfreemap/, (r) => r.fulfill({ contentType: "application/json", body: JSON.stringify({ version: 8, sources: {}, layers: [] }) }));
  await ctx.route(/open-meteo/, (r) => r.fulfill({ contentType: "application/json", body: "[]" }));
  const page = await ctx.newPage(); const errs = []; page.on("pageerror", (e) => errs.push(e.message));
  await page.goto(BASE + "/"); await page.waitForTimeout(4000);
  await page.evaluate(async (email) => fetch("/api/auth/sign-up/email", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ email, password: "correct-horse-9", name: email.split("-")[0] }) }), `${tag}-${stamp}@test.dev`);
  await page.goto(BASE + "/"); await page.waitForTimeout(3500);
  await page.getByRole("button", { name: "Skip" }).click().catch(() => {});
  const call = (mod, fn, data) => page.evaluate(async ([mod, fn, data]) => { try { const m = await import(mod); return { ok: await m[fn](data === undefined ? undefined : { data }) }; } catch (e) { return { err: String(e?.message ?? e) }; } }, [mod, fn, data]);
  return { page, call, errs };
}
const A = await person("lazar", { latitude: 35.19, longitude: -101.85 }), B = await person("taylor", { latitude: 40.7, longitude: -74 });
const code = (await A.call("/src/lib/friend-requests.ts", "newFriendInvite")).ok.code; await B.call("/src/lib/friends.ts", "acceptFriend", { code });
const tId = (await A.call("/src/lib/friends.ts", "listFriends")).ok[0].id;
const lId = (await B.call("/src/lib/friends.ts", "listFriends")).ok[0].id;
const A_TO = { kind: "friend", id: tId }, B_AS = { kind: "friend", id: lId };
const M = "/src/lib/messages.ts";
const id = "m-where" + stamp;
const sent = await A.call(M, "sendToThread", { thread: A_TO, id, kind: "where", where: { label: "Cadillac Ranch", state: "TX", lat: 35.18722, lon: -101.98712 } });
check("where: sends", !sent.err, sent);
let tb = (await B.call(M, "listThread", { thread: B_AS })).ok;
let w = tb.find((m) => m.id === id);
check("where: hidden from the friend before they guess", w?.kind === "where" && w.where?.spot === null && w.lat == null && !JSON.stringify(w).includes("Cadillac"), w);
const ta = (await A.call(M, "listThread", { thread: A_TO })).ok.find((m) => m.id === id);
check("where: the sender sees their spot", ta?.where?.spot?.label === "Cadillac Ranch", ta);
const search = await B.call(M, "searchChats", { q: "Cadillac" });
check("where: chat search doesn't give it away", !JSON.stringify(search).includes(id), search);
const own = await A.call(M, "guessWhere", { thread: A_TO, id, state: "TX", lat: 31, lon: -99 });
check("where: can't guess your own", !!own.err, own);
const g = await B.call(M, "guessWhere", { thread: B_AS, id, state: "OK", lat: 35.5, lon: -97.5 });
check("where: wrong state scores miles", g.ok && g.ok.miles > 200 && g.ok.miles < 300 && g.ok.spot.label === "Cadillac Ranch", g);
const again = await B.call(M, "guessWhere", { thread: B_AS, id, state: "TX", lat: 31, lon: -99 });
check("where: one guess each", again.ok?.state === "OK", again);
tb = (await B.call(M, "listThread", { thread: B_AS })).ok;
w = tb.find((m) => m.id === id);
check("where: revealed after guessing, with guesses", w.where.spot?.state === "TX" && w.where.mine?.state === "OK" && w.where.guesses.length === 1 && w.where.guesses[0].name === "You", w.where);
const ta2 = (await A.call(M, "listThread", { thread: A_TO })).ok.find((m) => m.id === id);
check("where: sender sees the guess with the name", ta2.where.guesses[0]?.name === "taylor", ta2.where);

// UI: B sends one from the + menu; A guesses it on the tile map
const P = B.page, Q = A.page;
async function openChat(page, name) {
  await page.getByRole("button", { name: /Friends/ }).first().click(); await page.waitForTimeout(1200);
  await page.getByRole("button", { name: new RegExp(name) }).first().click(); await page.waitForTimeout(1500);
  await page.getByRole("button", { name: `Message ${name}` }).click(); await page.waitForTimeout(2500);
}
await P.evaluate(async () => { const { useSettings } = await import("/src/lib/atlas-settings.ts"); useSettings.getState().setTrackTravel?.(false); });
await openChat(P, "lazar");
await P.screenshot({ path: "tests/browser/.run/games/w0.png" });
await P.getByRole("button", { name: "Send a photo or a place" }).click();
await P.waitForTimeout(800);
const hasItem = await P.getByRole("button", { name: "Where am I?" }).count();
check("UI: Where am I? in the + menu", hasItem > 0);
if (hasItem) { await P.getByRole("button", { name: "Where am I?" }).click(); await P.waitForTimeout(3500); }
await P.screenshot({ path: "tests/browser/.run/games/w1-sent.png" });
await openChat(Q, "taylor");
await Q.waitForTimeout(3000);
const card = Q.getByText("Where's taylor?");
check("UI: friend sees a guess card", await card.count() > 0);
await Q.getByRole("button", { name: "New York", exact: true }).last().click().catch(() => {});
await Q.waitForTimeout(300);
await Q.screenshot({ path: "tests/browser/.run/games/w2-pick.png" });
await Q.getByRole("button", { name: /^Guess New York/ }).click().catch(() => {});
await Q.waitForTimeout(2000);
await Q.screenshot({ path: "tests/browser/.run/games/w3-result.png" });
check("UI: result and spot shown after guessing", await Q.getByText(/miles off|Right state!/).count() > 0 && await Q.getByText("Near Hoboken").count() > 0);
check("no page errors", !A.errs.length && !B.errs.length, [...A.errs, ...B.errs]);
console.log(fails ? `${fails} FAILED` : "ALL PASS");
await browser.close();
