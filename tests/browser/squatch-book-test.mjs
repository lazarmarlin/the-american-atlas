// Squatchslist's book of townsfolk posts (src/lib/squatch-book.ts) and the shops' daily listings:
// everything in it is valid, every section fills every day, nothing repeats while it's still up,
// and selling trail cam photos (the Bureau pays less; they list on Squatchslist like any photo).
import fs from "node:fs";
import { chromium } from "playwright";
const BASE = "http://127.0.0.1:8080";
let fails = 0; const check = (l, c, x) => { if (!c) fails++; console.log((c ? "PASS " : "FAIL ") + l, c ? "" : JSON.stringify(x ?? "").slice(0, 400)); };
const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH || undefined, args: ["--disable-dev-shm-usage"] });
const ctx = await browser.newContext();
await ctx.route(/openfreemap/, (r) => r.fulfill({ contentType: "application/json", body: JSON.stringify({ version: 8, sources: {}, layers: [] }) }));
const page = await ctx.newPage();
const errs = []; page.on("pageerror", (e) => errs.push(e.message));
await page.goto(BASE + "/"); await page.waitForTimeout(3000);

// ---- The book and the shops (worked out in the page: these modules need the app's build)
const r = await page.evaluate(async () => {
  const { BOOK, BOOK_A_DAY, bookPostsOn } = await import("/src/lib/squatch-book.ts");
  const { TRADE_ITEMS, TITLE_MAX, BODY_MAX, spareKind, itemName } = await import("/src/lib/squatch.ts");
  const { castByHandle } = await import("/src/lib/cast.ts");
  const { shopListingsOn } = await import("/src/lib/squatch-shops.ts");
  const all = Object.values(BOOK).flat();
  const goods = (item) => TRADE_ITEMS.includes(item) || (spareKind(item) !== null && spareKind(item) !== "costume");
  const days = Array.from({ length: 60 }, (_, i) => 20800 + i);
  const per = days.map((d) => bookPostsOn(d).map((p) => ({ s: p.section, t: p.title })));
  const shops = days.map((d) => shopListingsOn(d).map((l) => ({ item: l.item, title: l.title })));
  return {
    n: all.length,
    strangers: all.filter((p) => !castByHandle.has(p.who.toLowerCase())).map((p) => p.who),
    long: all.filter((p) => p.title.length > TITLE_MAX || p.body.length > BODY_MAX).map((p) => p.title),
    titles: all.map((p) => p.title.toLowerCase()),
    badGoods: [...BOOK.sale, ...BOOK.wanted, ...BOOK.free].filter((p) => !p.item || !goods(p.item)).map((p) => `${p.title}: ${p.item}`),
    kitNames: BOOK.sale.filter((p) => p.item?.startsWith("spare:")).map((p) => itemName(p.item)),
    saleKinds: new Set(BOOK.sale.map((p) => p.item)).size,
    pics: all.filter((p) => p.pic).map((p) => p.pic),
    unpictured: [...BOOK.missed, ...BOOK.photos].filter((p) => !p.pic).map((p) => p.title),
    photosSell: BOOK.photos.filter((p) => p.item).length,
    perDay: BOOK_A_DAY,
    per,
    shops,
  };
});
check(`a big book (${r.n} posts)`, r.n >= 140, r.n);
check("everyone in it lives in town", !r.strangers.length, r.strangers);
check("titles and bodies fit", !r.long.length, r.long);
check("no title twice in the book", new Set(r.titles).size === r.titles.length, r.titles.filter((k, i) => r.titles.indexOf(k) !== i));
check("for sale, wanted and free: each has a real thing", !r.badGoods.length, r.badGoods);
check("used kit has a name", r.kitNames.length >= 9 && r.kitNames.every((n) => /\(used\)$/.test(n)), r.kitNames);
check(`for sale: lots of different things, so lots of pictures (${r.saleKinds})`, r.saleKinds >= 18, r.saleKinds);
const picOk = (pic) => fs.existsSync(pic.startsWith("print-") ? `public/hunt-prints/${pic}.webp` : `public/hunt-glyphs/${pic}.webp`);
check("every picture exists", r.pics.every(picOk), r.pics.filter((p) => !picOk(p)));
check("missed connections and photos all have a picture", !r.unpictured.length, r.unpictured);
check("photos: townsfolk asking, not selling", r.photosSell === 0);
check("every section gets its posts every day", r.per.every((list) => Object.entries(r.perDay).every(([k, n]) => list.filter((p) => p.s === k).length === n)));
let clash = [];
for (let i = 2; i < r.per.length; i++) {
  const up = [...r.per[i - 2], ...r.per[i - 1], ...r.per[i]].map((p) => p.t);
  if (new Set(up).size !== up.length) clash = up.filter((t, j) => up.indexOf(t) !== j);
}
check("nothing repeats while it's still up (three days)", !clash.length, clash);
for (const k of Object.keys(r.perDay)) {
  const seen = new Map(); let gap = Infinity;
  for (const [i, list] of r.per.entries()) for (const p of list.filter((x) => x.s === k)) { const was = seen.get(p.t); if (was != null) gap = Math.min(gap, i - was); seen.set(p.t, i); }
  check(`${k}: a post comes back after ${gap} days at the soonest`, gap >= 9, gap);
}
check("the shops put up 9 a day", r.shops.every((l) => l.length === 9), r.shops.map((l) => l.length));
check("two days running share nothing (each stays up two days)", r.shops.every((l, i) => i === 0 || !l.some((x) => r.shops[i - 1].some((y) => y.item === x.item))));
check("a day's titles are all different", r.shops.every((l) => new Set(l.map((x) => x.title)).size === l.length));
const first = new Map(); let differ = 0;
for (const l of r.shops) for (const x of l) { const was = first.get(x.item); if (was && was !== x.title) differ++; first.set(x.item, x.title); }
check("a shop thing is worded differently from one time to the next", differ > 10, differ);

// ---- Trail cam photos: kept, sold to the Bureau for less, listed on Squatchslist
await page.evaluate(async (email) => fetch("/api/auth/sign-up/email", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ email, password: "correct-horse-9", name: "Cam" }) }), `cam-${Date.now()}@test.dev`);
await page.goto(BASE + "/"); await page.waitForTimeout(2500);
const call = (mod, fn, data) => page.evaluate(async ([mod, fn, data]) => { try { const m = await import(mod); return { ok: await m[fn](data === undefined ? undefined : { data }) }; } catch (e) { return { err: String(e?.message ?? e) }; } }, [mod, fn, data]);
const B = "/src/lib/bounty.ts";
// A creature that's out at the hour the "shot" is taken (and isn't sacred).
const pick = await page.evaluate(async () => {
  const { CREATURES, sunHour, whenOk } = await import("/src/lib/cryptids.ts");
  const lon = -89.4, lat = 43.07;
  for (let back = 1; back < 48; back++) {
    const at = Date.now() - back * 3600000;
    const hour = sunHour(at, lon);
    const c = CREATURES.find((x) => !x.sacred && x.tier === "common" && whenOk(x.when, hour));
    const wrong = CREATURES.find((x) => !x.sacred && !whenOk(x.when, hour));
    if (c && wrong) return { at, lat, lon, kind: c.id, wrong: wrong.id, sacred: CREATURES.find((x) => x.sacred)?.id ?? null };
  }
  return null;
});
check("a creature out at that hour (for the test)", !!pick, pick);
const camId = "0a1b2c3d-1111-4222-8333-444455556666";
const shot = { camId, at: pick.at, kind: pick.kind, lat: pick.lat, lon: pick.lon };
let kept = await call(B, "fileCamShot", shot);
check("a trail cam photo kept", /^tc-/.test(kept.ok?.id ?? ""), kept);
const id = kept.ok.id;
check("the same shot again: the same photo", (await call(B, "fileCamShot", shot)).ok?.id === id);
check("not one that isn't out at that hour", /isn't right/.test((await call(B, "fileCamShot", { ...shot, at: pick.at + 1, kind: pick.wrong })).err ?? ""));
if (pick.sacred) check("not a sacred figure", /sacred/.test((await call(B, "fileCamShot", { ...shot, at: pick.at + 2, kind: pick.sacred })).err ?? ""));
check("not one from weeks ago", /too old/.test((await call(B, "fileCamShot", { ...shot, at: Date.now() - 20 * 86400000 })).err ?? ""));
const coll = (await call(B, "myCollection")).ok ?? [];
check("in your collection (Money)", coll.some((o) => o.specimenId === id && o.clear === false), coll.map((o) => o.specimenId));
const offers = (await call(B, "photoOffers", { id, clear: false, state: "WI" })).ok;
check("the Bureau buys it, for less: trail cam footage", offers?.bureau?.amount >= 1 && offers.bureau.parts.some((p) => /Trail cam footage ×0\.4/.test(p)), offers);
const camera = await page.evaluate(async ([kind]) => {
  const { bureauPrice } = await import("/src/lib/photo-market.ts");
  const { creatureById } = await import("/src/lib/cryptids.ts");
  return bureauPrice({ creature: creatureById.get(kind), clear: false, size: "Average", notable: false, grade: null, enhanced: false }, "WI", 0).amount;
}, [pick.kind]);
check(`…well under a camera photo's ($${offers?.bureau?.amount} vs $${camera})`, offers.bureau.amount < camera, [offers.bureau.amount, camera]);
// Listed on Squatchslist: up under photos.
const jpg = await page.evaluate(() => { const c = document.createElement("canvas"); c.width = 64; c.height = 48; c.getContext("2d").fillRect(0, 0, 64, 48); return c.toDataURL("image/jpeg"); });
const listed = await call(B, "listPhoto", { id, clear: false, price: 9, image: jpg, thumb: jpg });
check("listed on Squatchslist", /^ml-/.test(listed.ok?.id ?? ""), listed);
const photos = (await call("/src/lib/squatch-desk.ts", "sqBoard", { section: "photos" })).ok?.posts ?? [];
check("…up under photos", photos.some((p) => p.id === listed.ok.id), photos.map((p) => p.title));
const sold = await call(B, "sellPhoto", { id, clear: false, state: "WI", to: "bureau" });
check("listed: the Bureau can't buy it till it's taken down", /listed/i.test(sold.err ?? ""), sold);
check("no page errors", !errs.length, errs);
await browser.close();
if (fails) { console.log(`${fails} FAILED`); process.exitCode = 1; } else console.log("ALL PASS");
