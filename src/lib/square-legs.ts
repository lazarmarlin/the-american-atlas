/**
 * City squares, Legs (city-squares.ts): there's always somewhere to head. Each leg is an X a mile
 * or two off, in the biggest patch of empty squares around there, so following them fills the
 * area in sensible sweeps. Get there and the empty squares right around it are yours, and the next
 * leg starts from there. Cards still turn up at random on the way.
 *
 * And for a game without legs: after a card, the nearest patch of empty squares, as a hint.
 */
import { inGrid, squareCenter, type Grid } from "@/lib/city-grid";

/** A leg's X: about this far off (miles). */
export const LEG_NEAR_MILES = 0.8;
export const LEG_FAR_MILES = 2;
/** Get to the X: this many of the empty squares around it are yours too. */
export const LEG_BONUS = 3;

const xy = (grid: Grid, i: number): [number, number] => [i % grid.w, Math.floor(i / grid.w)];

/** How wide a square is, in miles (about 150 m at zoom 18, twice that each level out). */
export const squareMilesWide = (grid: Grid) => (150 * 2 ** (18 - grid.zoom)) / 1609.34;

function open(grid: Grid, filled: Set<number>) {
  const out: number[] = [];
  for (let i = 0; i < grid.w * grid.h; i++) if (inGrid(grid, i) && !filled.has(i)) out.push(i);
  return out;
}

/** How many empty squares are in the 5×5 around one (how much a trip there would fill in). */
function emptyAround(grid: Grid, i: number, filled: Set<number>) {
  const [x, y] = xy(grid, i);
  let n = 0;
  for (let dy = -2; dy <= 2; dy++)
    for (let dx = -2; dx <= 2; dx++) {
      const nx = x + dx;
      const ny = y + dy;
      if (nx < 0 || ny < 0 || nx >= grid.w || ny >= grid.h) continue;
      const m = nx + ny * grid.w;
      if (inGrid(grid, m) && !filled.has(m)) n++;
    }
  return n;
}

/**
 * The next leg's X from `from`: an empty square LEG_NEAR–LEG_FAR miles off in the emptiest patch
 * (one of the best few, so it isn't always the same), not too near anyone else's X. Nearer when
 * there's nothing that far; null when everything's filled.
 */
export function legTarget(grid: Grid, from: number, filled: Set<number>, avoid: number[] = [], pick: () => number = Math.random): number | null {
  const empty = open(grid, filled);
  if (!empty.length) return null;
  const wide = squareMilesWide(grid);
  const [fx, fy] = xy(grid, from);
  const miles = (i: number) => Math.hypot(xy(grid, i)[0] - fx, xy(grid, i)[1] - fy) * wide;
  const apart = (i: number) => avoid.every((a) => Math.hypot(xy(grid, i)[0] - xy(grid, a)[0], xy(grid, i)[1] - xy(grid, a)[1]) * wide >= 0.75);
  let pool = empty.filter((i) => miles(i) >= LEG_NEAR_MILES && miles(i) <= LEG_FAR_MILES && apart(i));
  if (!pool.length) pool = empty.filter((i) => miles(i) <= LEG_FAR_MILES && i !== from && apart(i));
  // Nothing empty within reach: the nearest empty squares (not the emptiest patch across town).
  if (!pool.length) {
    const others = empty.filter((i) => i !== from);
    const near = (others.some(apart) ? others.filter(apart) : others).sort((a, b) => miles(a) - miles(b));
    pool = near.slice(0, 40);
  }
  if (!pool.length) pool = empty;
  // Too many to weigh: a spread-out sample.
  if (pool.length > 1500) {
    const step = pool.length / 1500;
    pool = Array.from({ length: 1500 }, (_, k) => pool[Math.floor(k * step)]!);
  }
  const best = pool.map((i) => [i, emptyAround(grid, i, filled)] as const).sort((a, b) => b[1] - a[1]);
  const top = best.slice(0, 5);
  return top[Math.floor(pick() * top.length)]![0];
}

/** The leg's reward: up to LEG_BONUS empty squares right around the X. */
export function legBonus(grid: Grid, target: number, filled: Set<number>): number[] {
  const [x, y] = xy(grid, target);
  const out: number[] = [];
  for (const [dx, dy] of [[0, -1], [1, 0], [0, 1], [-1, 0], [1, -1], [1, 1], [-1, 1], [-1, -1]] as const) {
    const nx = x + dx;
    const ny = y + dy;
    if (nx < 0 || ny < 0 || nx >= grid.w || ny >= grid.h) continue;
    const m = nx + ny * grid.w;
    if (inGrid(grid, m) && !filled.has(m)) out.push(m);
    if (out.length >= LEG_BONUS) break;
  }
  return out;
}

/** The nearest patch of empty squares (one with a few empty around it, else just the nearest empty one). */
export function nearestGap(grid: Grid, from: number, filled: Set<number>): number | null {
  const empty = open(grid, filled);
  if (!empty.length) return null;
  const [fx, fy] = xy(grid, from);
  const d = (i: number) => Math.hypot(xy(grid, i)[0] - fx, xy(grid, i)[1] - fy);
  const sorted = empty.sort((a, b) => d(a) - d(b));
  return sorted.slice(0, 60).find((i) => i !== from && emptyAround(grid, i, filled) >= 6) ?? sorted.find((i) => i !== from) ?? sorted[0]!;
}

/** "1.4 mi northeast" from where you are to a square. */
export function headingTo(grid: Grid, at: { lat: number; lon: number }, square: number) {
  const [lat, lon] = squareCenter(grid, square);
  const dy = (lat - at.lat) * 69;
  const dx = (lon - at.lon) * 69 * Math.cos((at.lat * Math.PI) / 180);
  const miles = Math.hypot(dx, dy);
  const names = ["north", "northeast", "east", "southeast", "south", "southwest", "west", "northwest"];
  const way = names[Math.round(((Math.atan2(dx, dy) * 180) / Math.PI + 360) / 45) % 8]!;
  const far = miles < 0.1 ? `${Math.max(50, Math.round((miles * 5280) / 50) * 50)} ft` : `${miles < 10 ? miles.toFixed(1) : Math.round(miles)} mi`;
  return { miles, way, text: `${far} ${way}` };
}
