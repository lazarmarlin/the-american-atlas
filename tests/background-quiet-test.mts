// The phone app in the background: repeating timers skip their turns after 20 s away, and carry
// on when it's back. npx tsx --tsconfig tsconfig.json tests/background-quiet-test.mts
let fails = 0;
const check = (ok: unknown, what: string) => {
  console.log((ok ? "ok   " : "FAIL ") + what);
  if (!ok) fails++;
};
let now = 1_000_000;
Date.now = () => now;
const listeners: (() => void)[] = [];
const doc = { visibilityState: "visible", addEventListener: (_: string, f: () => void) => listeners.push(f) };
const timers: (() => void)[] = [];
const win = { setInterval: (f: () => void) => (timers.push(f), timers.length) };
Object.assign(globalThis, { window: win, document: doc });
const { installBackgroundQuiet, quietNow, keepTicking } = await import("../src/lib/background-quiet.ts");
installBackgroundQuiet(true);
let runs = 0;
window.setInterval(() => runs++, 1000);
const tick = () => timers.forEach((f) => f());
const show = (v: "visible" | "hidden") => {
  doc.visibilityState = v;
  listeners.forEach((f) => f());
};
tick();
check(runs === 1, "on screen: the timer runs");
show("hidden");
now += 5_000;
tick();
check(runs === 2 && !quietNow(), "just gone to the background (a glance at another app): still runs");
now += 30_000;
tick();
tick();
check(runs === 2 && quietNow(), "a while in the background: skips its turns");
show("visible");
tick();
check(runs === 3 && !quietNow(), "back on screen: runs again");
show("hidden");
now += 10_000;
check(!quietNow(), "away again: the 20 s counts from going away this time");
let tracked = 0;
keepTicking(() => tracked++, 1000);
now += 60_000;
const before = runs;
tick();
check(quietNow() && runs === before && tracked === 1, "a web tab in the background: checks skip, tracking keeps going");
if (fails) {
  console.log(`${fails} failed`);
  process.exit(1);
}
console.log("ALL PASS");
