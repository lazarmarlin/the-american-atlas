/**
 * City squares, Chain race (city-squares.ts mode "chain"): each player builds a chain of squares
 * from their start edge to the goal square, and the first chain to reach it wins.
 *
 *  - Layouts: "far": everyone starts on the same edge and the goal is on the far side;
 *    "middle": players start on opposite edges (west, east, then north, south…) and the goal is
 *    in the middle. The long way across the area is the one raced.
 *  - A square is yours if you're the first to get it (squares change hands only by capture).
 *  - Your squares only count while they join up with your start edge: corners touching count,
 *    and skipped squares (nobody can get in) join anyone's.
 *  - A new square only fills if it's on your start edge or touches your chain.
 *  - Capturing (city-squares.ts): park in someone's square; their chain is cut there, and the
 *    squares beyond it come back as soon as they join up again.
 *  - Safe: the goal, the first two squares in from each player's start edge, and a square
 *    you've just taken back (SAFE_MS).
 */
import { inGrid, type Grid, type Side } from "@/lib/city-grid";

export type ChainLayout = "far" | "middle";

/** Park this long in someone's square to take it (less to take back one of your own). */
export const CAPTURE_MS = 2 * 60_000;
export const RETAKE_MS = 60_000;
/** A square you've just taken back can't be taken again for this long. */
export const SAFE_MS = 10 * 60_000;

const xy = (grid: Grid, i: number): [number, number] => [i % grid.w, Math.floor(i / grid.w)];

/** Every square of the area. */
function all(grid: Grid) {
  const out: number[] = [];
  for (let i = 0; i < grid.w * grid.h; i++) if (inGrid(grid, i)) out.push(i);
  return out;
}

/** The eight squares around one (corners count), inside the area. */
export function around(grid: Grid, i: number): number[] {
  const [x, y] = xy(grid, i);
  const out: number[] = [];
  for (let dy = -1; dy <= 1; dy++)
    for (let dx = -1; dx <= 1; dx++) {
      if (!dx && !dy) continue;
      const nx = x + dx;
      const ny = y + dy;
      if (nx < 0 || ny < 0 || nx >= grid.w || ny >= grid.h) continue;
      const n = nx + ny * grid.w;
      if (inGrid(grid, n)) out.push(n);
    }
  return out;
}

/** The way across that's raced: the long one (west to east when it's wider than tall). */
const across = (grid: Grid): [Side, Side] => (grid.w >= grid.h ? ["west", "east"] : ["north", "south"]);

const opposite: Record<Side, Side> = { west: "east", east: "west", north: "south", south: "north" };

/** The start edge nearest a spot (grid coordinates, in squares): the nearer end of the way across. */
export function nearestStart(grid: Grid, gx: number, gy: number): Side {
  const [a] = across(grid);
  return a === "west" ? (gx < grid.w / 2 ? "west" : "east") : gy < grid.h / 2 ? "north" : "south";
}

/** The game's first edge: the one it was given (nearest the first player), or west/north. */
const firstSide = (grid: Grid, start?: Side | null): Side => {
  const [a, b] = across(grid);
  return start === a || start === b ? start : a;
};

/** The side each player starts on, by their turn (0, 1, 2…). start: the game's first edge. */
export function sideFor(grid: Grid, layout: ChainLayout, turn: number, start?: Side | null): Side {
  const first = firstSide(grid, start);
  if (layout === "far") return first;
  const [c, d]: Side[] = across(grid)[0] === "west" ? ["north", "south"] : ["west", "east"];
  const order: Side[] = [first, opposite[first], c, d];
  return order[turn % 4]!;
}

/**
 * How far in from a side each square is, along its row (west, east) or column (north, south):
 * 0 for the edge square, 1 for the next one in, and so on (across gaps in the area too).
 */
export function depthFrom(grid: Grid, side: Side): Map<number, number> {
  const lines = new Map<number, number[]>();
  for (const i of all(grid)) {
    const [x, y] = xy(grid, i);
    const key = side === "west" || side === "east" ? y : x;
    lines.set(key, [...(lines.get(key) ?? []), i]);
  }
  const out = new Map<number, number>();
  for (const line of lines.values()) {
    const pos = (i: number) => (side === "west" || side === "east" ? xy(grid, i)[0] : xy(grid, i)[1]);
    const sorted = [...line].sort((p, q) => (side === "west" || side === "north" ? pos(p) - pos(q) : pos(q) - pos(p)));
    sorted.forEach((i, d) => out.set(i, d));
  }
  return out;
}

/**
 * The squares you can start a chain from: the area's outer edge on that side, within the first
 * fifth of the way across (an oddly shaped city's edge can dip far in; those don't count).
 */
export function startSquares(grid: Grid, side: Side): Set<number> {
  const edge = [...depthFrom(grid, side)].filter(([, d]) => d === 0).map(([i]) => i);
  const along = (i: number) => (side === "west" ? xy(grid, i)[0] : side === "east" ? -xy(grid, i)[0] : side === "north" ? xy(grid, i)[1] : -xy(grid, i)[1]);
  const first = Math.min(...edge.map(along));
  const span = side === "west" || side === "east" ? grid.w : grid.h;
  const band = Math.max(2, Math.ceil(span / 5));
  const near = edge.filter((i) => along(i) - first < band);
  return new Set(near.length >= 3 ? near : edge);
}

/** Can't be captured: your start squares and the next one in from each. */
export function safeSquares(grid: Grid, side: Side): Set<number> {
  const starts = startSquares(grid, side);
  const depth = depthFrom(grid, side);
  const line = (i: number) => (side === "west" || side === "east" ? xy(grid, i)[1] : xy(grid, i)[0]);
  const lines = new Set([...starts].map(line));
  return new Set([...depth].filter(([i, d]) => d <= 1 && lines.has(line(i))).map(([i]) => i));
}

/** Skips in a chain race: a few for the whole game, each one right next to the skipper's chain. */
export const CHAIN_SKIPS = 5;

/** The goal: the middle of the area, or (far) the far side's edge square nearest the middle line. */
export function goalSquare(grid: Grid, layout: ChainLayout, start?: Side | null): number {
  const squares = all(grid);
  const cx = squares.reduce((s, i) => s + xy(grid, i)[0], 0) / squares.length;
  const cy = squares.reduce((s, i) => s + xy(grid, i)[1], 0) / squares.length;
  const dist = (i: number) => Math.hypot(xy(grid, i)[0] - cx, xy(grid, i)[1] - cy);
  if (layout === "middle") return [...squares].sort((p, q) => dist(p) - dist(q))[0]!;
  const far = opposite[firstSide(grid, start)];
  const edge = [...startSquares(grid, far)];
  const off = (i: number) => (far === "east" || far === "west" ? Math.abs(xy(grid, i)[1] - cy) : Math.abs(xy(grid, i)[0] - cx));
  return edge.sort((p, q) => off(p) - off(q))[0]!;
}

/** Your squares that join up with your start edge (through yours and skipped squares). */
export function connected(grid: Grid, mine: Set<number>, starts: Set<number>, skips: Set<number> = new Set()): Set<number> {
  const out = new Set<number>();
  const seen = new Set<number>();
  const queue = [...mine].filter((n) => starts.has(n));
  for (const n of queue) seen.add(n);
  while (queue.length) {
    const n = queue.pop()!;
    if (mine.has(n)) out.add(n);
    for (const m of around(grid, n)) {
      if (seen.has(m) || !(mine.has(m) || skips.has(m))) continue;
      seen.add(m);
      queue.push(m);
    }
  }
  return out;
}

/**
 * Which of the squares you've just been through you get: empty ones on your start edge or
 * touching your chain (each one taken joins the chain, so a drive out from it fills in a line).
 */
export function claim(grid: Grid, fresh: number[], mine: Set<number>, taken: Set<number>, starts: Set<number>, skips: Set<number> = new Set()): number[] {
  const chain = connected(grid, mine, starts, skips);
  // Skipped squares that join your chain pass it on.
  const reach = new Set(chain);
  const spread = [...chain];
  while (spread.length) {
    const n = spread.pop()!;
    for (const m of around(grid, n)) if (skips.has(m) && !reach.has(m)) (reach.add(m), spread.push(m));
  }
  let left = [...new Set(fresh)].filter((n) => inGrid(grid, n) && !taken.has(n) && !mine.has(n) && !skips.has(n));
  const got: number[] = [];
  for (let changed = true; changed && left.length; ) {
    changed = false;
    const still: number[] = [];
    for (const n of left) {
      if (starts.has(n) || around(grid, n).some((m) => reach.has(m))) {
        got.push(n);
        reach.add(n);
        changed = true;
      } else still.push(n);
    }
    left = still;
  }
  return got;
}

/** How many squares your chain is from the goal (0: there). Null with no chain yet. */
export function stepsToGoal(grid: Grid, chain: Set<number>, goal: number): number | null {
  if (!chain.size) return null;
  const [gx, gy] = xy(grid, goal);
  let best = Infinity;
  for (const n of chain) {
    const [x, y] = xy(grid, n);
    best = Math.min(best, Math.max(Math.abs(x - gx), Math.abs(y - gy)));
  }
  return best;
}
