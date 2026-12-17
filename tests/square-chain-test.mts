// Chain race rules (square-chain.ts): start edges, the goal, claiming along a chain, cuts and coming back.
import { around, claim, connected, depthFrom, goalSquare, nearestStart, safeSquares, sideFor, startSquares, stepsToGoal } from "../src/lib/square-chain.ts";
import type { Grid } from "../src/lib/city-grid.ts";
let fails = 0;
const check = (label: string, ok: boolean, got?: unknown) => { if (!ok) fails++; console.log((ok ? "PASS " : "FAIL ") + label, ok ? "" : JSON.stringify(got)); };
// A 10×5 area, every square in it.
const grid: Grid = { zoom: 16, x0: 0, y0: 0, w: 10, h: 5, mask: new Uint8Array(Math.ceil(50 / 8)).fill(255), count: 50 };
const at = (x: number, y: number) => x + y * 10;

check("far: everyone starts west (the long way across)", [0, 1, 2].every((t) => sideFor(grid, "far", t) === "west"));
check("middle: west, east, then north, south, then round again", ["west", "east", "north", "south", "west"].every((s, t) => sideFor(grid, "middle", t) === s));
// The first edge is the one nearest the first player: east of the middle starts east, goal west.
check("nearest edge: east of the middle → east", nearestStart(grid, 7.5, 1) === "east" && nearestStart(grid, 2, 4) === "west");
check("far, started east: everyone east, goal on the west edge", [0, 1].every((t) => sideFor(grid, "far", t, "east") === "east") && goalSquare(grid, "far", "east") === at(0, 2), goalSquare(grid, "far", "east"));
check("middle, started east: east, west, north, south", ["east", "west", "north", "south"].every((s, t) => sideFor(grid, "middle", t, "east") === s));
check("a start off the way across is ignored", sideFor(grid, "far", 0, "north") === "west");
const tall: Grid = { ...grid, w: 5, h: 10 };
check("tall area: nearest of north/south", nearestStart(tall, 1, 8) === "south" && sideFor(tall, "far", 0, "south") === "south");
const west = startSquares(grid, "west");
check("start edge: the west column", west.size === 5 && [...west].every((n) => n % 10 === 0), [...west]);
check("safe: the first two columns in", safeSquares(grid, "east").has(at(8, 2)) && !safeSquares(grid, "east").has(at(7, 2)));
check("goal (far): the east edge, middle row", goalSquare(grid, "far") === at(9, 2), goalSquare(grid, "far"));
check("goal (middle): the middle", [at(4, 2), at(5, 2)].includes(goalSquare(grid, "middle")), goalSquare(grid, "middle"));
check("depth counts in from the side", depthFrom(grid, "east").get(at(6, 0)) === 3);
check("corners touch", around(grid, at(1, 1)).includes(at(2, 2)) && around(grid, at(0, 0)).length === 3);

// Claiming.
let mine = new Set<number>();
let got = claim(grid, [at(3, 2), at(4, 2)], mine, new Set(), west);
check("nothing off the chain before you've started it", got.length === 0, got);
got = claim(grid, [at(2, 2), at(0, 2), at(1, 2), at(5, 4)], mine, new Set(), west);
check("a drive in from the start edge fills a line (any order); a far-off square doesn't", got.sort((a, b) => a - b).join() === [at(0, 2), at(1, 2), at(2, 2)].join(), got);
mine = new Set(got);
got = claim(grid, [at(3, 3)], mine, new Set(), west);
check("corner to corner counts", got.join() === String(at(3, 3)), got);
mine.add(at(3, 3));
got = claim(grid, [at(4, 3)], mine, new Set([at(4, 3)]), west);
check("someone else's square doesn't fill (it has to be captured)", got.length === 0);

// A cut: lose (1,2), and everything past it greys out (still yours); take it back and it's all back.
const before = connected(grid, mine, west);
check("the chain is whole", before.size === 4, [...before]);
const cutMine = new Set([...mine].filter((n) => n !== at(1, 2)));
const after = connected(grid, cutMine, west);
check("cut at (1,2): only the start square still joins up", after.size === 1 && after.has(at(0, 2)), [...after]);
got = claim(grid, [at(4, 4)], cutMine, new Set([at(1, 2)]), west);
check("…and you can't build on from the cut-off part", got.length === 0, got);
const routeAround = claim(grid, [at(1, 3)], cutMine, new Set([at(1, 2)]), west);
check("going round the cut: (1,3) touches your start square", routeAround.join() === String(at(1, 3)), routeAround);
const back = connected(grid, new Set([...cutMine, at(1, 3)]), west);
check("…and the cut-off squares come back", back.has(at(2, 2)) && back.has(at(3, 3)), [...back]);

// Skipped squares join anyone's chain.
const skips = new Set([at(1, 0)]);
got = claim(grid, [at(2, 0)], new Set([at(0, 0)]), new Set(), west, skips);
check("a skipped square passes your chain on", got.join() === String(at(2, 0)), got);
check("steps to the goal", stepsToGoal(grid, new Set([at(7, 2)]), at(9, 2)) === 2 && stepsToGoal(grid, new Set(), at(9, 2)) === null);
// An oddly shaped area: an L (the bottom-right block missing). The west edge is a straight line,
// but north is the top row on the left and, on the right, a row far down: only the top counts.
const L: Grid = { zoom: 16, x0: 0, y0: 0, w: 10, h: 10, mask: new Uint8Array(13), count: 0 };
for (let y = 0; y < 10; y++) for (let x = 0; x < 10; x++) if (x < 5 || y >= 7) L.mask[(x + y * 10) >> 3] |= 1 << ((x + y * 10) & 7);
const north = [...startSquares(L, "north")];
check("an L: the north edge is only its top row, not the inner corner far down", north.length === 5 && north.every((n) => n < 10), north);
check("…and its safe squares are those two rows in", [...safeSquares(L, "north")].every((n) => n < 20) && safeSquares(L, "north").size === 10);
if (fails) process.exit(1);
console.log("ALL PASS");
