// Things kept only on the phone (trail cams here) survive the phone's storage failing for a moment:
// a read that fails is tried again, and if it still can't be read, nothing is written over it.
// (Before: one failed read came back as "no trail cams", and that was saved over the real ones.)
import { chromium } from "playwright";
const BASE = "http://127.0.0.1:8080";
let fails = 0; const check = (l, c, x) => { if (!c) fails++; console.log((c ? "PASS " : "FAIL ") + l, c ? "" : JSON.stringify(x ?? "").slice(0, 300)); };
const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH || undefined });
const page = await (await browser.newContext()).newPage();
const errs = []; page.on("pageerror", (e) => errs.push(e.message));
await page.goto(BASE + "/"); await page.waitForTimeout(2500);

const out = await page.evaluate(async () => {
  const raw = () => new Promise((resolve) => {
    const req = indexedDB.open("trail-cams", 1);
    req.onupgradeneeded = () => req.result.createObjectStore("kv");
    req.onsuccess = () => { const db = req.result; const g = db.transaction("kv").objectStore("kv").get("state"); g.onsuccess = () => { db.close(); resolve(g.result); }; };
  });
  const write = (value) => new Promise((resolve) => {
    const req = indexedDB.open("trail-cams", 1);
    req.onupgradeneeded = () => req.result.createObjectStore("kv");
    req.onsuccess = () => { const db = req.result; const tx = db.transaction("kv", "readwrite"); tx.objectStore("kv").put(value, "state"); tx.oncomplete = () => { db.close(); resolve(); }; };
  });
  const cam = { id: "cam-1", n: 1, lat: 40, lon: -80, at: Date.now() - 3600_000, photo: "", near: "Creek", sightings: [{ at: Date.now() - 60_000, kind: "bigfoot", spot: "" }] };
  await write({ builds: [], ready: 0, cams: [cam], storeDays: {}, nextN: 2 });
  const real = IDBDatabase.prototype.transaction;
  const res = {};
  // One hiccup: the read is tried again and finds the cam.
  let left = 1;
  IDBDatabase.prototype.transaction = function (...a) { if (left-- > 0) throw new DOMException("The database connection is closing.", "InvalidStateError"); return real.apply(this, a); };
  const m1 = await import("/src/lib/trail-cams.ts?fresh=1");
  res.afterHiccup = (await m1.loadCams()).cams.length;
  res.storedAfterHiccup = (await raw())?.cams?.length;
  // It can't be read at all: an error, and nothing written over it.
  IDBDatabase.prototype.transaction = function () { throw new DOMException("The database connection is closing.", "InvalidStateError"); };
  const m2 = await import("/src/lib/trail-cams.ts?fresh=2");
  res.unreadable = await m2.loadCams().then(() => "loaded", (e) => String(e.message));
  IDBDatabase.prototype.transaction = real;
  res.storedAfterFailure = (await raw())?.cams?.length;
  // Read fine again: there it is.
  res.later = (await m2.loadCams()).cams.length;
  return res;
});
check("a moment's hiccup: the cam is still found", out.afterHiccup === 1, out);
check("…and still saved", out.storedAfterHiccup === 1, out);
check("can't be read: says so, rather than 'no trail cams'", /Couldn't read/.test(out.unreadable), out);
check("nothing written over the saved cam", out.storedAfterFailure === 1, out);
check("once it reads again, the cam's back", out.later === 1, out);
check("no page errors", !errs.length, errs);
await browser.close();
console.log(fails ? `${fails} FAILED` : "ALL PASS");
process.exit(fails ? 1 : 0);
