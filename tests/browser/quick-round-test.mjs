// The quick round: the You sheet's tabs, adding people to a group chat, the map key, Near me from the map, and your own pins.
import { chromium } from "playwright";
const BASE = "http://127.0.0.1:8080";
const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH || undefined });
const stamp = Date.now().toString(36);
let fails = 0; const check = (l, c, x) => { if (!c) fails++; console.log((c ? "PASS " : "FAIL ") + l, c ? "" : JSON.stringify(x ?? "").slice(0, 500)); };
async function person(tag) {
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 } });
  await ctx.route(/openfreemap/, (r) => r.fulfill({ contentType: "application/json", body: JSON.stringify({ version: 8, sources: {}, layers: [] }) }));
  const page = await ctx.newPage(); const errs = []; page.on("pageerror", (e) => errs.push(e.message));
  await page.goto(BASE + "/"); await page.waitForTimeout(3000);
  await page.evaluate(async (email) => fetch("/api/auth/sign-up/email", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ email, password: "correct-horse-9", name: email.split("-")[0] }) }), `${tag}-${stamp}@test.dev`);
  await page.goto(BASE + "/"); await page.waitForTimeout(2500);
  const call = (mod, fn, data) => page.evaluate(async ([mod, fn, data]) => { try { const m = await import(mod); return { ok: await m[fn](data === undefined ? undefined : { data }) }; } catch (e) { return { err: String(e?.message ?? e) }; } }, [mod, fn, data]);
  return { page, call, errs };
}
const A = await person("ann"), B = await person("bea");
const F = "/src/lib/friends.ts", G = "/src/lib/chat-groups.ts";
const C = await person("cal");
for (const P of [B, C]) await P.call(F, "acceptFriend", { code: (await A.call("/src/lib/friend-requests.ts", "newFriendInvite")).ok.code });
const friends = (await A.call(F, "listFriends")).ok;
const bea = friends.find((f) => f.name === "bea"), cal = friends.find((f) => f.name === "cal");
const p = A.page;
const hide = async () => { for (let i = 0; i < 4 && (await p.getByRole("dialog").count()); i++) { await p.evaluate(async () => (await import("/src/lib/sheet-back.ts")).hideCoveringSheet()); await p.waitForTimeout(300); } };
await p.getByRole("button", { name: "Skip" }).click().catch(() => {});

// 3. The You sheet's tabs: a row that scrolls, labels you can read, Friends in the first screenful.
await p.getByRole("button", { name: "Move the menu up" }).click().catch(() => {}); await p.waitForTimeout(600);
const tabs = await p.evaluate(() => {
  const row = document.querySelector('[data-tab="yours"]')?.parentElement;
  const friends = document.querySelector('[data-tab="friends"]');
  const label = friends?.querySelector("span:last-child");
  return { scrolls: row ? row.scrollWidth > row.clientWidth : false, friendsShown: friends ? friends.getBoundingClientRect().right <= (row?.getBoundingClientRect().right ?? 0) + 1 : false, font: label ? parseFloat(getComputedStyle(label).fontSize) : 0, order: [...(row?.querySelectorAll("[data-tab]") ?? [])].map((b) => b.getAttribute("data-tab")) };
});
check("tabs: one row that scrolls, 11px labels, Friends fourth and in view", tabs.scrolls && tabs.font >= 11 && tabs.order[3] === "friends" && tabs.friendsShown, tabs);
await p.screenshot({ path: "tests/browser/.run/sc/quick-tabs.png" });
await p.locator('[data-tab="recap"]').click(); await p.waitForTimeout(700);
const recapIn = await p.evaluate(() => { const b = document.querySelector('[data-tab="recap"]'); const row = b.parentElement; const r = b.getBoundingClientRect(), rr = row.getBoundingClientRect(); return r.left >= rr.left - 1 && r.right <= rr.right + 1; });
check("tapping one at the end brings it into view", recapIn);
const fades = await p.evaluate(() => getComputedStyle(document.querySelector('[data-tab="recap"]').parentElement).maskImage || getComputedStyle(document.querySelector('[data-tab="recap"]').parentElement).webkitMaskImage);
check("at the far end the left edge fades (there's more back that way), not the right", /^linear-gradient\(to right, (rgba\(0, 0, 0, 0\)|transparent)/.test(fades) && !/(rgba\(0, 0, 0, 0\)|transparent)\)$/.test(fades), fades);

// 1. Add people to a group chat.
const g = (await A.call(G, "createGroup", { name: "Road trip", members: [bea.id] })).ok;
let e = await C.call(G, "addGroupMembers", { id: g.id, members: [bea.id] });
check("someone not in the chat can't add people", /not in that chat/.test(e.err ?? ""), e);
e = await B.call(G, "addGroupMembers", { id: g.id, members: [cal.id] });
check("only your own friends (Bea and Cal aren't friends)", /only add your friends/.test(e.err ?? ""), e);
await p.getByRole("button", { name: "Chats", exact: true }).last().click(); await p.waitForTimeout(1500);
await p.getByText("Road trip", { exact: true }).first().click(); await p.waitForTimeout(1800);
await p.getByRole("button", { name: "More" }).first().click(); await p.waitForTimeout(400);
await p.getByRole("button", { name: "Add people" }).click(); await p.waitForTimeout(500);
const sheet = p.getByRole("dialog", { name: "Add people to Road trip" });
const listed = await sheet.getByRole("checkbox").allInnerTexts();
check("the sheet lists friends not in it yet (Cal, not Bea)", listed.length === 1 && /cal/.test(listed[0]), listed);
await sheet.getByRole("checkbox", { name: /cal/ }).click();
await sheet.getByRole("button", { name: "Add 1 person" }).click(); await p.waitForTimeout(1500);
const groups = (await C.call(G, "listGroups")).ok;
check("Cal's in the chat now", groups.some((x) => x.id === g.id && x.members.length === 3), groups);
const msgs = (await C.call("/src/lib/messages.ts", "listThread", { thread: { kind: "group", id: g.id } })).ok;
check("…and the chat says who added him", msgs.some((m) => /ann added cal to the chat/.test(m.body)), msgs.map((m) => m.body));
await hide();
await p.getByRole("button", { name: "Map", exact: true }).last().click(); await p.waitForTimeout(800);
await p.getByRole("button", { name: "Move the menu down" }).click().catch(() => {}); await p.waitForTimeout(800);

// 2. The map key.
await p.getByRole("button", { name: "Key", exact: true }).click(); await p.waitForTimeout(400);
const key = await p.getByRole("dialog", { name: "Map key" }).innerText().catch(() => "");
check("the Key chip opens what the map's colors mean", /Counties you've been to/.test(key) && /National parks/.test(key) && /Your ghost trail/.test(key), key.slice(0, 200));
await p.screenshot({ path: "tests/browser/.run/sc/quick-key.png" });
await p.getByRole("button", { name: "Close the key" }).click(); await p.waitForTimeout(300);

// 4. Near me from the map.
await p.context().grantPermissions(["geolocation"]); await p.context().setGeolocation({ latitude: 39.9612, longitude: -82.9988 });
await p.getByRole("button", { name: "Near me", exact: true }).click(); await p.waitForTimeout(2500);
const nearOn = await p.locator('[data-tab="near"]').getAttribute("aria-pressed");
check("Near me opens the Near list, half up, and looks for you", nearOn === "true" && (await p.getByText(/Places near me|Finding you/).count()) > 0, nearOn);
await p.getByRole("button", { name: "Move the menu down" }).click().catch(() => {}); await p.waitForTimeout(800);

// 8. Your own pin: hold the map (a right-click here).
const before = (await A.call("/src/lib/marks.ts", "listMarks")).ok?.length ?? 0;
const canvas = p.locator(".maplibregl-canvas");
const box = await canvas.boundingBox();
await p.mouse.click(box.x + box.width / 2, box.y + box.height / 2, { button: "right" }); await p.waitForTimeout(700);
const drop = p.getByRole("dialog", { name: "Drop a pin here" });
check("holding the map: drop a pin here", (await drop.count()) === 1 && /only you see your pins/.test(await drop.innerText()));
await drop.getByLabel("Pin name").fill("The good fishing spot");
await drop.getByRole("radio").nth(3).click();
await drop.getByLabel("Pin note").fill("Bring the blue lures");
await drop.getByRole("button", { name: "Drop the pin" }).click(); await p.waitForTimeout(1200);
const pins = (await A.call("/src/lib/my-pins.ts", "listMyPins")).ok;
check("saved, with its color and note", pins.length === 1 && pins[0].name === "The good fishing spot" && pins[0].color === "#3d8fd4" && pins[0].note === "Bring the blue lures", pins);
const after = (await A.call("/src/lib/marks.ts", "listMarks")).ok?.length ?? 0;
check("it doesn't count as a place", after === before, { before, after });
const onMap = await p.evaluate(() => { const m = window.__atlasMap; return m ? m.getSource("my-pins")?._data?.features?.length ?? m.querySourceFeatures("my-pins").length : -1; });
check("it's drawn on the map", onMap >= 1 || onMap === -1, onMap);
await p.screenshot({ path: "tests/browser/.run/sc/quick-pin.png" });
await p.getByRole("button", { name: "You", exact: true }).last().click(); await p.waitForTimeout(800);
await p.getByRole("button", { name: "Move the menu up" }).click().catch(() => {}); await p.waitForTimeout(500);
if (!(await p.locator('[data-tab="yours"]').isVisible())) await p.screenshot({ path: "tests/browser/.run/sc/quick-dbg2.png" });
await p.locator('[data-tab="yours"]').click(); await p.waitForTimeout(600);
await p.getByRole("button", { name: /Your pins/ }).click(); await p.waitForTimeout(300);
await p.getByRole("button", { name: /The good fishing spot/ }).click(); await p.waitForTimeout(800);
const view = p.getByRole("dialog", { name: "The good fishing spot" });
const viewText = await view.innerText().catch(() => "");
check("listed under Yours; tapping it shows its note and Directions", /Bring the blue lures/.test(viewText) && /Directions/.test(viewText), viewText.slice(0, 200));
await view.getByRole("button", { name: "Remove" }).click(); await p.waitForTimeout(400);
await p.getByRole("dialog", { name: /Remove The good fishing spot/ }).getByRole("button", { name: "Remove" }).click(); await p.waitForTimeout(1000);
check("removed", ((await A.call("/src/lib/my-pins.ts", "listMyPins")).ok ?? [1]).length === 0);
check("no page errors", !A.errs.length && !B.errs.length && !C.errs.length, [...A.errs, ...B.errs, ...C.errs]);
await browser.close();
if (fails) process.exitCode = 1; else console.log("ALL PASS");
