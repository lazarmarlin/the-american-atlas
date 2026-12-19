import { chromium } from "playwright";
let fails = 0; const check = (l, c, x) => { if (!c) fails++; console.log((c ? "PASS " : "FAIL ") + l, c ? "" : JSON.stringify(x ?? "").slice(0, 600)); };
const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH || undefined });
const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, hasTouch: false });
await ctx.route(/openfreemap/, (r) => r.fulfill({ contentType: "application/json", body: JSON.stringify({ version: 8, sources: {}, layers: [] }) }));
const page = await ctx.newPage(); const errs = []; page.on("pageerror", (e) => errs.push(e.message));
await page.goto("http://127.0.0.1:8080/"); await page.waitForTimeout(3000);
await page.evaluate(async (email) => fetch("/api/auth/sign-up/email", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ email, password: "correct-horse-9", name: "roomy" }) }), `roomy-${Date.now()}@test.dev`);
await page.evaluate(() => localStorage.setItem("hunt-delivery-day", new Date().toDateString()));
await page.goto("http://127.0.0.1:8080/"); await page.waitForTimeout(3500);
await page.getByRole("button", { name: "Skip" }).click().catch(() => {});
const call = (fn, data) => page.evaluate(async ([fn, data]) => { try { const m = await import("/src/lib/pets.ts"); return { ok: await m[fn](data === undefined ? undefined : { data }) }; } catch (e) { return { err: String(e?.message ?? e) }; } }, [fn, data]);
// Old-style room reads as a layout
const v1 = await page.evaluate(async () => { const s = await import("/src/lib/station.ts"); return s.readLayout({ wall: ["antlers", null], floor: ["rug", "rocker"], desk: ["oil-lamp"] }, "tent"); });
check("an old room (slots) becomes a layout", v1.wall.length === 1 && v1.floor.length === 3 && v1.floor.find((f) => f.id === "rug"), v1);
// Cash
await page.evaluate(async () => { const { catchCryptid } = await import("/src/lib/hunt.ts"); const b = await import("/src/lib/bounty.ts"); for (const k of ["bigfoot", "mothman", "jersey-devil", "bigfoot", "mothman", "jersey-devil", "bigfoot", "mothman"]) { const sp = await catchCryptid({ data: { lab: true, kind: k, lat: 40, lon: -80, county: "" } }); await b.filePhoto({ data: { id: sp.id, clear: true } }); await b.sellPhoto({ data: { id: sp.id, clear: true, state: "PA", to: "bureau" } }).catch(() => {}); } });
for (const id of ["rug", "rocker", "woodstove", "antlers", "topo-map", "oil-lamp"]) await call("buyDecor", { id });
let den = (await call("myDen")).ok;
check("bought things go straight into the room", den.layout.floor.length + den.layout.wall.length >= 5 && den.station === "tent", den.layout);
check("comfort counts what's out", den.comfort >= 7, den.comfort);
await call("adoptPet", { species: "cat", breed: "calico", name: "Biscuit" });
await call("adoptPet", { species: "hound", breed: "corgi", name: "Waffles" });
// Server checks
let r = await call("arrangeRoom", { floor: [{ id: "rocker", x: 0, y: 0, rot: 0 }, { id: "woodstove", x: 0, y: 0, rot: 0 }], wall: [] });
check("two things on one tile: refused", /in the way/.test(r.err ?? ""), r);
r = await call("arrangeRoom", { floor: [{ id: "rocker", x: 9, y: 0, rot: 0 }], wall: [] });
check("off the edge of a tent: refused", /edge|way/.test(r.err ?? ""), r);
r = await call("arrangeRoom", { floor: [{ id: "ham-radio", x: 1, y: 1, rot: 0 }], wall: [] });
check("something you don't own: refused", /don't own/.test(r.err ?? ""), r);
r = await call("arrangeRoom", { floor: [{ id: "rug", x: 1, y: 1, rot: 0 }, { id: "rocker", x: 1, y: 1, rot: 0 }], wall: [{ id: "antlers", wall: "l", at: 2 }] });
check("a chair on the rug is fine; antlers on the left wall", r.ok && r.ok.layout.floor.length === 2 && r.ok.layout.wall[0]?.wall === "l", r);
const old = await call("placeDecor", { slot: "floor", index: 1, id: "woodstove" });
check("older app versions can still put a thing out", old.ok?.layout.floor.some((f) => f.id === "woodstove"), old);
// UI
await page.getByRole("navigation", { name: "Main" }).getByRole("button", { name: "Map" }).click().catch(() => {}); await page.getByRole("button", { name: "Cryptid Hunt" }).click(); await page.waitForTimeout(4000);
await page.getByRole("button", { name: "Basecamp" }).click(); await page.waitForTimeout(800);
await page.getByRole("tab", { name: "Station" }).click(); await page.waitForTimeout(3000);
const room = page.getByLabel(/^Your room:/);
await room.scrollIntoViewIfNeeded();
await page.waitForTimeout(4500);
await page.screenshot({ path: "tests/browser/.run/sc/room.png" });
check("the room shows things and pets", /3 things out, 2 pets|things out, 2 pets/.test(await room.getAttribute("aria-label")), await room.getAttribute("aria-label"));
check("pets are in the room", await room.getByRole("button", { name: /Biscuit, level/ }).count() === 1);
await room.getByRole("button", { name: /Biscuit, level/ }).click(); await page.waitForTimeout(800);
const petSheet = page.getByRole("dialog", { name: "Your pet" });
check("tap a pet: its page opens", await petSheet.count() === 1 && /Biscuit/.test(await petSheet.innerText()) && /Customize/.test(await petSheet.innerText()), await petSheet.innerText().catch(() => ""));
await page.screenshot({ path: "tests/browser/.run/sc/pet-sheet.png" });
await page.mouse.click(195, 60); await page.waitForTimeout(500);
check("and closes", await petSheet.count() === 0);
await page.getByRole("button", { name: "Arrange the room" }).click(); await page.waitForTimeout(400);
// Drag the woodstove somewhere else
const stove = room.getByRole("button", { name: "Woodstove" });
const before = (await call("myDen")).ok.layout.floor.find((f) => f.id === "woodstove");
const box = await stove.boundingBox(); const rb = await room.boundingBox();
await page.mouse.move(box.x + box.width / 2, box.y + box.height * 0.8); await page.mouse.down();
await page.mouse.move(rb.x + rb.width * 0.5, rb.y + rb.height * 0.85, { steps: 8 }); await page.mouse.up(); await page.waitForTimeout(300);
await page.screenshot({ path: "tests/browser/.run/sc/room-arrange.png" });
await page.getByRole("button", { name: "Done" }).click(); await page.waitForTimeout(1500);
let after = (await call("myDen")).ok;
const stoveAfter = after.layout.floor.find((f) => f.id === "woodstove");
check("dragging moved the woodstove, and it saved", stoveAfter && (stoveAfter.x !== before.x || stoveAfter.y !== before.y), { before, stoveAfter });
// From storage onto a wall: the topo map
await page.getByRole("button", { name: "Arrange the room" }).click(); await page.waitForTimeout(300);
await page.getByRole("button", { name: /Topo map/ }).click(); await page.waitForTimeout(200);
const slots = room.getByRole("button", { name: /Hang it on the/ });
check("wall spots light up for a wall piece", await slots.count() > 0, await slots.count());
await slots.first().click(); await page.waitForTimeout(200);
// From storage onto the floor: the oil lamp, then tap a tile to move it
await page.getByRole("button", { name: /Oil lamp/ }).last().click(); await page.waitForTimeout(200);
await page.screenshot({ path: "tests/browser/.run/sc/room-arrange2.png" });
await page.getByRole("button", { name: "Done" }).click(); await page.waitForTimeout(1500);
after = (await call("myDen")).ok;
check("the map's on the wall and the lamp's out", after.layout.wall.some((w) => w.id === "topo-map") && after.layout.floor.some((f) => f.id === "oil-lamp"), after.layout);
// Put the rug away
await page.getByRole("button", { name: "Arrange the room" }).click(); await page.waitForTimeout(300);
await room.locator("g").filter({ has: page.locator("image") }).last().dispatchEvent("pointerdown");
await page.waitForTimeout(200);
const picked = await page.locator("span.truncate.text-sm.font-medium").first().innerText().catch(() => "");
await page.getByRole("button", { name: "Put away" }).click(); await page.waitForTimeout(200);
await page.getByRole("button", { name: "Done" }).click(); await page.waitForTimeout(1500);
after = (await call("myDen")).ok;
check(`put away (${picked}): out of the room, still yours`, !after.layout.floor.some((f) => f.id === "rug") && after.owned.includes("rug"), { picked, layout: after.layout });
// Cabin: a bigger room
const fd = await page.evaluate(async () => { const s = await import("/src/lib/station.ts"); return [s.roomSize("tent"), s.roomSize("cabin"), s.roomSize("lighthouse")]; });
check("bigger stations, bigger rooms", fd[1].w > fd[0].w && fd[2].w > fd[1].w, fd);
const wide = await page.evaluate(() => { const out = []; for (const el of document.querySelectorAll('[role="dialog"] *')) { const r = el.getBoundingClientRect(); if (r.width && r.right > innerWidth + 1) { let a = el.parentElement, sc = false; while (a) { const o = getComputedStyle(a).overflowX; if ((o === "auto" || o === "scroll" || o === "hidden") && a.getBoundingClientRect().right <= innerWidth + 1) { sc = true; break; } a = a.parentElement; } if (!sc) out.push(el.tagName + "." + String(el.className).slice(0, 30)); } } return out.slice(0, 5); });
check("nothing off the side", !wide.length, wide);
check("no page errors", !errs.length, errs);
console.log(fails ? `${fails} FAILED` : "ALL PASS"); await browser.close();
