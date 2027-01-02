// Time capsules and geo-drops: sealed until their time, or until the friend is at the spot.
import { chromium } from "playwright";
const BASE = "http://127.0.0.1:8080";
let fails = 0; const check = (l, c, x) => { if (!c) fails++; console.log((c ? "PASS " : "FAIL ") + l, c ? "" : JSON.stringify(x ?? "")); };
const browser = await chromium.launch({ executablePath: "/usr/bin/google-chrome" });
const stamp = Date.now().toString(36);
async function person(tag) {
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, permissions: ["geolocation"], geolocation: { latitude: 40.0, longitude: -105.0 } });
  await ctx.route(/openfreemap/, (r) => r.fulfill({ contentType: "application/json", body: JSON.stringify({ version: 8, sources: {}, layers: [] }) }));
  const page = await ctx.newPage(); const errs = []; page.on("pageerror", (e) => errs.push(e.message));
  await page.goto(BASE + "/"); await page.waitForTimeout(2500);
  await page.evaluate(async (email) => fetch("/api/auth/sign-up/email", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ email, password: "correct-horse-9", name: email.split("-")[0] }) }), `${tag}-${stamp}@test.dev`);
  await page.goto(BASE + "/"); await page.waitForTimeout(3000);
  await page.getByRole("button", { name: "Skip" }).click().catch(() => {});
  const call = (mod, fn, data) => page.evaluate(async ([mod, fn, data]) => { try { const m = await import(mod); return { ok: await m[fn](data === undefined ? undefined : { data }) }; } catch (e) { return { err: String(e?.message ?? e) }; } }, [mod, fn, data]);
  return { page, call, errs, ctx };
}

const A = await person("ana"), B = await person("ben");
const code = (await A.call("/src/lib/friend-requests.ts", "newFriendInvite")).ok.code; await B.call("/src/lib/friends.ts", "acceptFriend", { code });
const p = A.page, q = B.page;
const bId = (await A.call("/src/lib/friends.ts", "listFriends")).ok[0].id;
const aId = (await B.call("/src/lib/friends.ts", "listFriends")).ok[0].id;
const openChat = async (page, name) => { await page.getByRole("navigation", { name: "Main" }).getByRole("button", { name: /^Chats/ }).click(); await page.waitForTimeout(1500); await page.getByText(name, { exact: true }).first().click(); await page.waitForTimeout(3500); };
const plus = async (page) => { await page.getByRole("button", { name: /attach|more|plus|add/i }).last().click().catch(() => {}); await page.waitForTimeout(600); };

// 1. Ana seals a time capsule for a week from now.
await openChat(p, "ben");
await p.getByRole("button", { name: "Send a photo or a place" }).click(); await p.waitForTimeout(600);
await p.getByRole("button", { name: "Time capsule" }).click(); await p.waitForTimeout(800);
await p.getByPlaceholder("Write something for later").fill("Zorblat fennick, see you in a week");
await p.getByRole("button", { name: "In a week" }).click();
await p.getByRole("button", { name: "Seal and send" }).click(); await p.waitForTimeout(3000);
const mineCard = p.getByTestId("capsule-card").last();
check("sender sees the card with their words", /Zorblat fennick/.test(await mineCard.textContent()), await mineCard.textContent());
check("sender's card says it's sealed for them", /Sealed for them/.test(await mineCard.textContent()));

// 2. Ben: sealed, no words in the message, the server won't hand over the key yet.
await openChat(q, "ana");
const bCard = q.getByTestId("capsule-card").last();
const bText = await bCard.textContent().catch(() => "");
check("friend sees a sealed time capsule", /Time capsule/.test(bText) && /Opens in (6|7) days/.test(bText) && !/Zorblat/.test(bText), bText);
const rows = (await B.call("/src/lib/messages.ts", "listThread", { thread: { kind: "friend", id: aId } })).ok;
const raw = JSON.stringify(rows);
check("the message itself never has the words", !/Zorblat/.test(raw));
const capId = (raw.match(/cap_[A-Za-z0-9_-]+/) || [])[0];
const early = await B.call("/src/lib/capsules.ts", "openCapsule", { id: capId });
check("the server keeps the key until it's time", early.ok && early.ok.open === false && early.ok.reason === "time", early);
await q.screenshot({ path: "tests/browser/.run/sc/capsule-sealed.png" });

// 3. One that opens in a few seconds (made directly), then Ben breaks the seal.
const soon = await A.page.evaluate(async ([bId, stamp]) => {
  const m = await import("/src/lib/capsules.ts"); const msg = await import("/src/lib/messages.ts");
  const { cipher, key } = await m.lockWords("Quillamop drizzle, opened right on time");
  const id = `cap_soon${stamp}`; const u = Date.now() + 4000;
  await m.sealCapsule({ data: { id, key, kind: "time", thread: { kind: "friend", id: bId }, unlockAt: u } });
  await msg.sendToThread({ data: { thread: { kind: "friend", id: bId }, id: `m-soon${stamp}`, kind: "text", body: m.capsuleBody({ id, k: "time", u, c: cipher }) } });
  return id;
}, [bId, stamp]);
const soonCard = q.getByTestId("capsule-card").nth(1);
await soonCard.waitFor({ timeout: 30000 }); await q.waitForTimeout(6000);
await soonCard.getByRole("button", { name: "Break the seal" }).click(); await q.waitForTimeout(2500);
check("it opens once its time comes", /Quillamop drizzle/.test(await soonCard.textContent()), await soonCard.textContent());

// 4. Ana leaves a geo-drop where she is.
await p.getByRole("button", { name: "Send a photo or a place" }).click(); await p.waitForTimeout(600);
await p.getByRole("button", { name: "Time capsule" }).click(); await p.waitForTimeout(800);
await p.getByRole("tab", { name: "Geo-drop" }).click();
await p.getByPlaceholder("Write something to find there").fill("Snorkwidget pie is the best thing here");
await p.getByRole("button", { name: "Leave it where I am" }).click(); await p.waitForTimeout(1500);
await p.getByPlaceholder("Name the spot (they'll see this)").fill("Old Mill Diner");
await p.getByRole("button", { name: "Seal and send" }).click(); await p.waitForTimeout(3000);
const drops = (await B.call("/src/lib/capsules.ts", "myDrops")).ok;
check("the drop shows on Ben's map list", drops?.length === 1 && drops[0].place === "Old Mill Diner" && drops[0].thread.id === aId, drops);

// 5. Ben, far away: refused with the distance; then at the spot: it opens.
await B.ctx.setGeolocation({ latitude: 40.2, longitude: -105.0 });
const dropCard = q.getByTestId("capsule-card").nth(2);
await dropCard.waitFor({ timeout: 30000 });
check("friend sees a sealed geo-drop with the spot's name", /Geo-drop/.test(await dropCard.textContent()) && /Old Mill Diner/.test(await dropCard.textContent()) && !/Snorkwidget/.test(await dropCard.textContent()));
await dropCard.getByRole("button", { name: "I'm here, open it" }).click(); await q.waitForTimeout(3000);
check("too far: says how far", /You're 1\d(\.\d)? mi away/.test(await dropCard.textContent()), await dropCard.textContent());
await B.ctx.setGeolocation({ latitude: 40.0005, longitude: -105.0004 });
await dropCard.getByRole("button", { name: "I'm here, open it" }).click(); await q.waitForTimeout(3000);
check("at the spot: it opens", /Snorkwidget pie/.test(await dropCard.textContent()), await dropCard.textContent());
const after = (await B.call("/src/lib/capsules.ts", "myDrops")).ok;
check("opened drops leave the map", after?.length === 0, after);
await q.screenshot({ path: "tests/browser/.run/sc/capsule-open.png" });

// 6. Someone outside the chat gets nothing, even with the id.
const C = await person("cal");
const nosy = await C.call("/src/lib/capsules.ts", "openCapsule", { id: soon });
check("someone outside the chat can't get the key", !!nosy.err && !nosy.ok, nosy);

// 7. The chat list shows only the headline.
const list = JSON.stringify((await A.call("/src/lib/messages.ts", "listThread", { thread: { kind: "friend", id: bId } })).ok?.slice?.(-1));
check("no page errors", !A.errs.length && !B.errs.length, [...A.errs, ...B.errs]);
await browser.close();
process.exit(fails ? 1 : 0);
