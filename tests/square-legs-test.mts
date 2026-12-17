// City squares legs (square-legs.ts): where the X goes, the reward, the nearest gap, which way.
import { headingTo, legBonus, legTarget, nearestGap, squareMilesWide } from "../src/lib/square-legs.ts";
import type { Grid } from "../src/lib/city-grid.ts";
let fails = 0;
const check = (label: string, ok: boolean, got?: unknown) => { if (!ok) fails++; console.log((ok ? "PASS " : "FAIL ") + label, ok ? "" : JSON.stringify(got)); };
// 40×40 Big squares (~0.37 mi each): about 15 miles across.
const grid: Grid = { zoom: 16, x0: 0, y0: 0, w: 40, h: 40, mask: new Uint8Array(200).fill(255), count: 1600 };
const at = (x: number, y: number) => x + y * 40;
const wide = squareMilesWide(grid);
const dist = (a: number, b: number) => Math.hypot((a % 40) - (b % 40), Math.floor(a / 40) - Math.floor(b / 40)) * wide;
check("a Big square is about a third of a mile", wide > 0.3 && wide < 0.45, wide);
const from = at(20, 20);
// Fill everything west of x=23 (just over a mile east of you): the X should go east, into the empty part.
const filled = new Set<number>();
for (let i = 0; i < 1600; i++) if (i % 40 < 23) filled.add(i);
const xs = Array.from({ length: 20 }, (_, k) => legTarget(grid, from, filled, [], () => (k % 5) / 5));
check("the X is 0.8–2 miles off", xs.every((x) => x != null && dist(from, x) >= 0.8 && dist(from, x) <= 2), xs.map((x) => dist(from, x!).toFixed(2)));
check("…in the empty part (east)", xs.every((x) => (x! % 40) >= 23), xs.map((x) => x! % 40));
const other = legTarget(grid, from, filled, [xs[0]!], () => 0);
check("a friend's X: yours is at least ¾ mile from it", other != null && dist(other, xs[0]!) >= 0.75, other);
check("everything filled: no leg", legTarget(grid, from, new Set(Array.from({ length: 1600 }, (_, i) => i))) === null);
const bonus = legBonus(grid, at(30, 30), new Set([at(30, 29)]));
check("getting there: three empty squares around the X (not filled ones)", bonus.length === 3 && !bonus.includes(at(30, 29)), bonus);
const gap = nearestGap(grid, from, filled);
check("nearest gap: just past the filled part", gap != null && gap % 40 >= 23 && dist(from, gap) < 1.6, gap);
// Nothing empty for miles: the nearest empty squares, not some patch across town.
const most = new Set<number>(); for (let i = 0; i < 1600; i++) if (i % 40 < 33) most.add(i);
const far = legTarget(grid, from, most, [], () => 0);
check("nothing empty within 2 miles: the nearest empty patch", far != null && far % 40 >= 33 && dist(from, far) < 6, far != null && dist(from, far));
const h = headingTo(grid, { lat: 40, lon: -83 }, 0);
check("which way, in words", /^\d+(\.\d)? mi|ft /.test(h.text) && typeof h.way === "string", h);
if (fails) process.exit(1);
console.log("ALL PASS");
