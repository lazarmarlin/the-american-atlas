// The chat ideas: message effects, conversation weather, living sky, letters, the doodle margin, scratch-to-reveal photos.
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
const code = (await A.call("/src/lib/friends.ts", "myFriendCode")).ok.code; await B.call("/src/lib/friends.ts", "acceptFriend", { code });
const p = A.page, q = B.page;
const bId = (await A.call("/src/lib/friends.ts", "listFriends")).ok[0].id;
const aId = (await B.call("/src/lib/friends.ts", "listFriends")).ok[0].id;
for (let i = 0; i < 6; i++) await B.call("/src/lib/messages.ts", "sendToThread", { thread: { kind: "friend", id: aId }, id: `m-w${stamp}${i}`, kind: "text", body: `Short note ${i}` });
const openChat = async (page, name) => { await page.getByRole("navigation", { name: "Main" }).getByRole("button", { name: /^Chats/ }).click(); await page.waitForTimeout(1500); await page.getByText(name, { exact: true }).first().click(); await page.waitForTimeout(3500); };
await openChat(p, "ben"); await openChat(q, "ana");

// 1. Living sky and conversation weather.
check("the living sky is behind the chat", (await p.getByTestId("chat-sky").count()) === 1 && !!(await p.locator("[data-sky]").first().getAttribute("data-sky")));
const chip = p.getByTestId("chat-weather");
check("a weather chip", (await chip.count()) === 1, await chip.getAttribute("data-weather").catch(() => null));
await chip.click(); await p.waitForTimeout(400);
const card = p.getByRole("dialog", { name: "Conversation weather" });
check("tap it: the weather and the week", /This week/.test(await card.textContent()) && /never what they say/.test(await card.textContent()));
await p.mouse.click(200, 400); await p.waitForTimeout(300);

// 2. Message effects: hold Send, pick Slam.
const box = p.getByPlaceholder("Message");
await box.fill("Gloptastic wumble incoming");
const send = p.getByRole("button", { name: "Send", exact: true });
const sb = await send.boundingBox();
await p.mouse.move(sb.x + sb.width / 2, sb.y + sb.height / 2); await p.mouse.down(); await p.waitForTimeout(650); await p.mouse.up(); await p.waitForTimeout(400);
const picker = p.getByRole("menu", { name: "Send with an effect" });
check("holding Send opens the effects", (await picker.count()) === 1);
check("…and doesn't send yet", (await p.getByText("Gloptastic wumble incoming").count()) === 0);
await picker.getByRole("menuitem", { name: /Slam/ }).click(); await p.waitForTimeout(2500);
check("sent with the effect", (await p.locator('[data-fx="slam"]').count()) === 1);
const slam = q.locator('[data-fx="slam"]');
await slam.waitFor({ timeout: 20000 }).catch(() => {});
check("the friend gets it with the effect, the tag hidden", (await slam.count()) === 1 && !/fx:/.test(await slam.textContent()), await slam.textContent().catch(() => ""));
await box.fill("Plain one after");
await send.click(); await p.waitForTimeout(1500);
check("a normal tap still sends straight away", (await p.getByText("Plain one after").count()) === 1);

// 3. A letter.
await p.getByRole("button", { name: "Send a photo or a place" }).click(); await p.waitForTimeout(600);
await p.getByRole("button", { name: "Letter" }).click(); await p.waitForTimeout(800);
await p.getByPlaceholder("Dear friend,").fill("Dear Ben, the flumpets are blooming.");
await p.getByRole("radio", { name: /Airmail/ }).click();
await p.getByRole("button", { name: "Seal and post" }).click(); await p.waitForTimeout(3000);
const mineLetter = p.getByTestId("letter-card").last();
check("my letter shows, on its way", (await mineLetter.getAttribute("data-state")) === "travelling" && /flumpets/.test(await mineLetter.textContent()) && /Arrives in/.test(await mineLetter.textContent()), await mineLetter.textContent());
const theirLetter = q.getByTestId("letter-card").last();
await theirLetter.waitFor({ timeout: 20000 }).catch(() => {});
check("their letter is in the air, sealed", (await theirLetter.getAttribute("data-state")) === "travelling" && !/flumpets/.test(await theirLetter.textContent()) && /Airmail/.test(await theirLetter.textContent()), await theirLetter.textContent().catch(() => ""));
const capId = await q.evaluate(() => (document.body.innerHTML.match(/cap_[A-Za-z0-9_-]+/) || [])[0] ?? null);
const all = JSON.stringify((await B.call("/src/lib/messages.ts", "listThread", { thread: { kind: "friend", id: aId } })).ok);
const letterCap = (all.match(/cap_[A-Za-z0-9_-]{8,40}/) || [])[0];
const early = letterCap ? await B.call("/src/lib/capsules.ts", "openCapsule", { id: letterCap }) : null;
check("not openable before it lands", !letterCap || (early?.ok && early.ok.open === false), [capId, letterCap, early]);

// 4. The doodle margin.
await p.getByTestId("doodle-pen").click(); await p.waitForTimeout(400);
const pad = await p.getByTestId("doodle-pad").boundingBox();
const vis = await p.locator(".chat-messages").boundingBox();
const y0 = vis.y + vis.height - 160;
await p.mouse.move(pad.x + 10, y0); await p.mouse.down();
for (let i = 1; i <= 12; i++) await p.mouse.move(pad.x + 10 + (i % 4) * 8, y0 + i * 6);
await p.mouse.up(); await p.waitForTimeout(2500);
check("my doodle sits in the margin", (await p.getByTestId("doodle").count()) === 1);
check("…not as a message", (await p.getByText("Drew in the margin").count()) === 0);
await p.getByTestId("doodle-pen").click(); await p.waitForTimeout(300);
await q.getByTestId("doodle").first().waitFor({ timeout: 20000 }).catch(() => {});
check("the friend sees it in their margin", (await q.getByTestId("doodle").count()) === 1);
await q.getByTestId("doodle").first().click({ force: true }); await q.waitForTimeout(400);
check("tap it: who drew it", /ana drew this/i.test(await q.getByRole("dialog", { name: "Doodle" }).textContent().catch(() => "")));
await q.mouse.click(30, 300); await q.waitForTimeout(300);
await q.getByRole("button", { name: "Hide the doodle margin" }).click(); await q.waitForTimeout(400);
check("hidden: a thin line", (await q.getByTestId("doodle-line").count()) === 1 && (await q.getByTestId("doodle-margin").count()) === 0);
await q.getByTestId("doodle-line").click(); await q.waitForTimeout(400);
check("shown again", (await q.getByTestId("doodle-margin").count()) === 1);
await p.getByTestId("doodle").first().click({ force: true }); await p.waitForTimeout(400);
await p.getByRole("dialog", { name: "Doodle" }).getByRole("button", { name: "Erase" }).click(); await p.waitForTimeout(1500);
check("erase my own", (await p.getByTestId("doodle").count()) === 0);

// 5. Scratch to reveal.
const pic = await p.evaluate(() => { const k = document.createElement("canvas"); k.width = 400; k.height = 300; const g = k.getContext("2d"); g.fillStyle = "#c33"; g.fillRect(0, 0, 400, 300); return k.toDataURL("image/jpeg").split(",")[1]; });
await p.locator('input[type="file"][accept="image/*"][multiple]').setInputFiles([{ name: "s.jpg", mimeType: "image/jpeg", buffer: Buffer.from(pic, "base64") }]); await p.waitForTimeout(800);
await p.getByLabel("Scratch to reveal").check();
await p.getByRole("button", { name: /^Send without a caption$|^Send$/ }).click(); await p.waitForTimeout(3500);
check("sender: covered, not scratched yet", /not scratched yet/.test(await p.getByTestId("reveal-line").last().textContent().catch(() => "")));
check("sender sees their own photo uncovered", (await p.getByTestId("scratch-cover").count()) === 0);
const cover = q.getByTestId("scratch-cover").last();
await cover.waitFor({ timeout: 25000 }).catch(() => {});
check("friend: the photo comes covered", (await cover.count()) === 1);
await q.waitForTimeout(800);
const cb = await cover.boundingBox();
await q.mouse.move(cb.x + 4, cb.y + 4); await q.mouse.down();
for (let row = 0; row < 9; row++) for (let i = 0; i <= 10; i++) await q.mouse.move(cb.x + (row % 2 ? cb.width - (i * cb.width) / 10 : (i * cb.width) / 10), cb.y + (row * cb.height) / 8);
await q.mouse.up(); await q.waitForTimeout(1200);
check("scratched off: the photo shows", (await q.getByTestId("scratch-cover").count()) === 0);
await q.screenshot({ path: "tests/browser/.run/sc/ideas-friend.png" });
let line = "";
for (let i = 0; i < 12; i++) { await p.waitForTimeout(5000); line = await p.getByTestId("reveal-line").last().textContent(); if (/Revealed/.test(line)) break; }
check("the sender sees it was revealed", /Revealed/.test(line), line);
await p.screenshot({ path: "tests/browser/.run/sc/ideas-sender.png" });
check("no page errors", !A.errs.length && !B.errs.length, [...A.errs, ...B.errs]);
await browser.close();
process.exit(fails ? 1 : 0);
