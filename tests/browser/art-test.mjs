// Creature art: listed by the server from R2, downloaded once, kept on the phone, shown on paper; silhouettes for unseen.
import { chromium } from "playwright";
const BASE = "http://127.0.0.1:8080";
const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH || undefined });
let fails = 0; const check = (l, c, x) => { if (!c) fails++; console.log((c ? "PASS " : "FAIL ") + l, c ? "" : JSON.stringify(x ?? "").slice(0, 500)); };
const ctx = await browser.newContext({ viewport: { width: 390, height: 844 } });
await ctx.route(/openfreemap|open-meteo/, (r) => r.fulfill({ contentType: "application/json", body: "{}" }));
const page = await ctx.newPage(); const errs = []; page.on("pageerror", (e) => errs.push(e.message));
let artFetches = 0; page.on("request", (r) => { if (/hunt\/art\/.*\.webp/.test(r.url())) artFetches++; });
await page.goto(BASE + "/"); await page.waitForTimeout(3500);
await page.evaluate(async (email) => fetch("/api/auth/sign-up/email", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ email, password: "correct-horse-9", name: "artie" }) }), `art-${Date.now().toString(36)}@test.dev`);
await page.goto(BASE + "/"); await page.waitForTimeout(3500);
await page.getByRole("button", { name: "Skip" }).click().catch(() => {});

const listed = await page.evaluate(async () => { try { return (await (await import("/src/lib/hunt.ts")).huntArt()).art; } catch (e) { return { err: String(e) }; } });
check("server lists the two drawings with versions and links", listed.jackalope?.v?.length === 12 && listed.mothman?.full && listed.mothman?.thumb, listed);

// Download + keep.
const first = await page.evaluate(async () => { const a = await import("/src/lib/cryptid-art.ts"); return { j: await a.creatureArt("jackalope", "full"), jt: await a.creatureArt("jackalope", "thumb"), m: await a.creatureArt("mothman", "thumb"), none: await a.creatureArt("bench-gremlin", "full") }; });
check("drawings load as images", /^blob:/.test(first.j) && /^blob:/.test(first.jt) && /^blob:/.test(first.m), first);
check("a creature with no drawing yet: none", first.none === null, first);
const n1 = artFetches;
check("downloaded once each (3)", n1 === 3, n1);
const kept = await page.evaluate(() => new Promise((res) => { const r = indexedDB.open("atlas-art"); r.onsuccess = () => { const all = r.result.transaction("kv").objectStore("kv").getAllKeys(); all.onsuccess = () => res(all.result); }; }));
check("kept on the phone", kept.includes(`img:jackalope:${listed.jackalope.v}:full`) && kept.includes("listing"), kept);

// Reload: nothing downloaded again, even with R2 unreachable.
await ctx.route(/127\.0\.0\.1:8098\/.*hunt\/art/, (r) => r.abort());
await page.reload(); await page.waitForTimeout(3000);
const again = await page.evaluate(async () => { const a = await import("/src/lib/cryptid-art.ts"); return { j: await a.creatureArt("jackalope", "full"), m: await a.creatureArt("mothman", "thumb") }; });
check("after a reload: from the phone, no new downloads", /^blob:/.test(again.j) && /^blob:/.test(again.m) && artFetches === n1, { again, artFetches, n1 });
await ctx.unroute(/127\.0\.0\.1:8098\/.*hunt\/art/);

// On screen: field guide, unseen silhouettes from the drawing.
await page.getByRole("button", { name: /Cryptid Hunt|Hunt/ }).first().click().catch(() => {});
await page.waitForTimeout(1500);
await page.getByRole("button", { name: "Field guide" }).click().catch(() => {});
await page.waitForTimeout(1500);
const guide = page.getByRole("dialog", { name: "Field guide" });
const masks = await page.evaluate(() => [...document.querySelectorAll("[style*='mask-image']")].length);
check("field guide: unseen Jackalope and Mothman show as silhouettes of their drawings", masks >= 2, masks);
await page.screenshot({ path: "tests/browser/.run/sc/art-guide.png" });
// A seen one: lab-free way, render the catch card directly.
await page.evaluate(async () => {
  const React = await import("/node_modules/.vite/deps/react.js").catch(() => null);
});
check("no page errors", !errs.length, errs);
console.log(fails ? `${fails} FAILED` : "ALL PASS");
await browser.close();
