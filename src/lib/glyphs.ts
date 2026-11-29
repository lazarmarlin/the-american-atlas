/**
 * The game's own little drawings: every City squares card, and every place on
 * the game map, from one set so they always match (no emoji, no stock icons).
 *
 * Each is on a 24 × 24 grid: `line` is stroked (round ends, 2 wide), `fill` is
 * filled, both in one color. Drawn as SVG on the cards (glyph.tsx) and on a
 * canvas for the map's tokens (spot-icons.ts).
 */

export type Glyph = { line: string; fill?: string };

/** A circle as path data. */
export function ring(cx: number, cy: number, r: number) {
  return `M${cx - r} ${cy}a${r} ${r} 0 1 0 ${2 * r} 0a${r} ${r} 0 1 0 ${-2 * r} 0`;
}

/** A small square as path data. */
function box(x: number, y: number, s: number) {
  return `M${x} ${y}h${s}v${s}h${-s}z`;
}

/** A four-point sparkle centered at (cx, cy). */
function sparkle(cx: number, cy: number, r: number) {
  const k = r * 0.28;
  return `M${cx} ${cy - r}Q${cx + k} ${cy - k} ${cx + r} ${cy}Q${cx + k} ${cy + k} ${cx} ${cy + r}Q${cx - k} ${cy + k} ${cx - r} ${cy}Q${cx - k} ${cy - k} ${cx} ${cy - r}z`;
}

export const GLYPHS: Record<string, Glyph> = {
  // ---- Everyday places (OpenStreetMap), and their cards.
  library: { line: "M4 6.5c2.6-1.1 5.3-.9 8 1 2.7-1.9 5.4-2.1 8-1v11c-2.6-1.1-5.3-.9-8 1-2.7-1.9-5.4-2.1-8-1zM12 7.5v11" },
  church: { line: "M12 2.8v4.4M10.2 4.6h3.6M7 21v-8.5l5-4.3 5 4.3V21zM4.5 21h15", fill: "M11 21v-3.2a1 1 0 0 1 2 0V21z" },
  school: { line: "M3.5 11.5 12 5l8.5 6.5M6 10v10h12V10M10 7V3.6h4V7", fill: `M10.6 20v-3.4h2.8V20z${ring(12, 12.6, 1.3)}` },
  hall: { line: "M4 9.2 12 4.5l8 4.7zM6.6 11.5v6.5M10.2 11.5v6.5M13.8 11.5v6.5M17.4 11.5v6.5M4 20.5h16" },
  post: { line: "M5 17V11.5a4 4 0 0 1 4-4h7a3 3 0 0 1 3 3V17zM9 7.5a4 4 0 0 1 4 4V17M11 17v4.5", fill: "M15.6 10.5V4.2h3.4v2.4h-1.8v3.9z" },
  grocery: { line: "M3 4.5h2.6l2.1 10.5h10.1l2.2-7.3H6.6", fill: `${ring(9.2, 19, 1.5)}${ring(16.4, 19, 1.5)}` },
  fuel: { line: "M6 20.5V5a1.2 1.2 0 0 1 1.2-1.2h5.6A1.2 1.2 0 0 1 14 5v15.5M4.5 20.5h11M14 9.5h1.6a1.5 1.5 0 0 1 1.5 1.5v4.5a1.6 1.6 0 0 0 3.2 0V8.2l-2.1-2.4", fill: "M8 6.4h4v3.4H8z" },
  tower: { line: "M8.6 13.6 6.6 21M15.4 13.6l2 7.4M12 14.2V21M7.6 17.6h8.8", fill: "M5.6 8.6c0-2.3 2.9-4.4 6.4-4.4s6.4 2.1 6.4 4.4v2.6c0 1.6-2.9 2.9-6.4 2.9s-6.4-1.3-6.4-2.9z" },
  graves: { line: "M7 20.5V10a5 5 0 0 1 10 0v10.5M4 20.5h16M12 10.4v6M9.8 12.6h4.4" },
  bridge: { line: "M2.8 9h18.4M5 9v10M19 9v10M5 19a7 7 0 0 1 14 0M9 9v3.4M12 9v2.6M15 9v3.4" },
  crossing: { line: "M12 9.6V21M8.6 21h6.8M7.8 16.4h8.4", fill: `M4.6 3.2l15.6 7.6-1.3 2.6-15.6-7.6zM19.4 3.2l1.3 2.6-15.6 7.6-1.3-2.6z${ring(7.8, 16.4, 1.9)}${ring(16.2, 16.4, 1.9)}` },
  // A baseball diamond (the "Play ball" card: any ball field or playground).
  diamond: { line: "M12 4.5 19.5 12 12 19.5 4.5 12z", fill: `${box(10.6, 3.1, 2.8)}${box(18.1, 10.6, 2.8)}${box(3.1, 10.6, 2.8)}M10.6 17.6h2.8v1.6L12 20.6l-1.4-1.4z${ring(12, 12, 1.6)}` },

  // Ball fields and playgrounds on the map: each its own picture.
  baseball: { line: `${ring(12, 12, 7.4)}M8 5.9c2.3 2.6 2.3 9.6 0 12.2M16 5.9c-2.3 2.6-2.3 9.6 0 12.2` },
  football: { line: "M5.4 18.6C4.2 13.4 8.4 6.6 14.2 5.4c2.2-.5 3.8-.1 4.4.6.6.6 1 2.2.5 4.4-1.2 5.8-8 10-13.2 8.8zM9.6 14.4l4.8-4.8M10.4 11.6l2 2M12.2 9.8l2 2" },
  basketball: { line: `${ring(12, 12, 7.6)}M12 4.4v15.2M4.4 12h15.2M6.6 6.6c2.6 2.6 2.6 8.2 0 10.8M17.4 6.6c-2.6 2.6-2.6 8.2 0 10.8` },
  soccer: { line: `${ring(12, 12, 7.6)}M12 9.2V4.6M14.6 11l3.9-1.3M13.6 14.1l2.4 3.4M10.4 14.1 8 17.5M9.4 11l-3.9-1.3`, fill: "M12 9.2l2.6 1.8-1 3.1h-3.2l-1-3.1z" },
  tennis: { line: "M15.4 4.4c2.5 2.5 2.1 6.9-.9 9.9s-7.4 3.4-9.9.9-2.1-6.9.9-9.9 7.4-3.4 9.9-.9zM14.5 14.3l4.8 4.8M7.4 12.6l5.4-5.4M7.6 7.4l5.4 5.4", fill: ring(19.2, 5.2, 2.1) },
  volleyball: { line: `${ring(12, 12, 7.6)}M12 12c.4-3.2 2.2-5.8 5.2-7.2M12 12c-2.9 1.4-6 1.4-8.6-.4M12 12c2.6 1.9 4 4.7 3.8 7.8` },
  playground: { line: "M4 20.5 8 4.5h8l4 16M9.8 4.5v9.6M14.2 4.5v9.6M3 20.5h3.4M17.6 20.5H21", fill: "M8.6 13.8h6.8v1.8H8.6z" },
  field: { line: `M4 6.5h16v11H4zM12 6.5v11${ring(12, 12, 2.3)}` },

  // ---- Cards whose places come from the atlas.
  // A historical marker: a plaque on its post.
  marker: { line: "M6 4h12v8.5a2.5 2.5 0 0 1-2.5 2.5h-7A2.5 2.5 0 0 1 6 12.5zM12 15v6M9 21h6M9 7.5h6M9 10.5h6" },
  // A fork and a knife.
  utensils: { line: "M6.5 3v5a2.5 2.5 0 0 0 5 0V3M9 3v18M17.5 21V3c-2.2 1.6-3.3 4.4-3.3 7.8V13h3.3" },
  // Blades of grass.
  grass: { line: "M3 20.5h18M5 20.5c.4-3.4-.2-6.2-1.6-8.4M8.6 20.5c-.2-4.6 1-8.4 3.6-11.4M12.6 20.5c.6-4.2-.4-8.2-3-11.8M16 20.5c-.2-3.8 1-7 3.4-9.4M19.4 20.5c.2-2.4-.2-4.6-1.2-6.4" },
  // A framed painting.
  painting: { line: "M4 6h16v13H4zM8.6 6 12 3l3.4 3M6.6 16.4l3.6-4.4 2.6 2.8 2.2-2.6 2.8 4.2", fill: ring(15.6, 9.4, 1.3) },
  // A mug of beer.
  mug: { line: "M6 9h9v11H6zM15 11.5h1.8a2.2 2.2 0 0 1 2.2 2.2v2.6a2.2 2.2 0 0 1-2.2 2.2H15M9 12v5M12 12v5", fill: "M5.4 9.6c-.6-2 .7-3.9 2.6-4 .8-1.6 3.4-2 4.7-.4 1.6-.5 3.2.6 3.3 2.3.1 1-.4 1.8-1 2.1z" },
  // A drop of water.
  drop: { line: "M12 3c3.4 4.4 5.6 7.6 5.6 10.4a5.6 5.6 0 0 1-11.2 0C6.4 10.6 8.6 7.4 12 3zM9.4 14.2a2.8 2.8 0 0 0 2.4 2.6M4 8.2 2.6 6.8M20 8.2l1.4-1.4" },
  // A suspension bridge.
  suspension: { line: "M6.5 5v15M17.5 5v15M2.5 15.5h19M2.5 8c1.8 2.6 2.9 3.6 4 3.6M21.5 8c-1.8 2.6-2.9 3.6-4 3.6M6.5 6c2.4 5.4 8.6 5.4 11 0M9.5 9.8v5.7M12 10.6v4.9M14.5 9.8v5.7" },
  // A flying saucer (roadside weird).
  ufo: { line: "M3 13.2c0-2 4-3.5 9-3.5s9 1.5 9 3.5-4 3.2-9 3.2-9-1.2-9-3.2zM8 10.2a4 4 0 0 1 8 0M8.6 17.4 7 21M15.4 17.4 17 21", fill: `${ring(7.6, 13.4, 0.9)}${ring(12, 14, 0.9)}${ring(16.4, 13.4, 0.9)}` },
  // A ghost.
  ghost: { line: "M6 20.5V11a6 6 0 0 1 12 0v9.5l-2-1.5-2 1.5-2-1.5-2 1.5-2-1.5z", fill: `${ring(9.8, 11.2, 1.2)}${ring(14.2, 11.2, 1.2)}` },
  // A drive-thru cup with its straw.
  cup: { line: "M7.4 8.6h9.2L15.4 21H8.6zM6.4 6.2h11.2v2.4H6.4zM12.8 6.2l1.6-3.4h2.6M8 13h8", fill: "" },
  // A train from the front.
  train: { line: "M7.5 3h9A2.5 2.5 0 0 1 19 5.5v9.5a3 3 0 0 1-3 3H8a3 3 0 0 1-3-3V5.5A2.5 2.5 0 0 1 7.5 3zM5 10.5h14M8.6 18l-1.8 3.2M15.4 18l1.8 3.2M10 6h4", fill: `${ring(8.4, 14.4, 1.2)}${ring(15.6, 14.4, 1.2)}` },
  // A cannon (battlefields).
  cannon: { line: `M3.6 10.6 16.4 6.4l1.4 4.2L5 14.8z${ring(9.4, 16.4, 3.6)}M9.4 12.8v7.2M5.8 16.4h7.2M3 20.6h18`, fill: ring(18.6, 7.6, 1.2) },
  // A camera.
  camera: { line: `M3.5 8.2h4l1.6-2.4h5.8l1.6 2.4h4v11h-17z${ring(12, 13.4, 3.4)}`, fill: ring(17.6, 10.6, 0.9) },
  // A cup of coffee.
  coffee: { line: "M5 10h11v4.5a5.5 5.5 0 0 1-5.5 5.5A5.5 5.5 0 0 1 5 14.5zM16 11.2h1.4a2.6 2.6 0 0 1 0 5.2H16M8.6 7.4c0-1.2 1.2-1.6 1.2-2.8M12.4 7.4c0-1.2 1.2-1.6 1.2-2.8" },
  // Skip: a circle crossed out.
  skip: { line: `${ring(12, 12, 8)}M6.4 6.4l11.2 11.2` },
  // Wild: a star, and sparkles.
  star: { line: "", fill: "M12 2.8l2.7 6 6.5.6-4.9 4.3 1.5 6.4L12 16.8l-5.8 3.3 1.5-6.4-4.9-4.3 6.5-.6z" },
  sparkles: { line: "", fill: `${sparkle(10, 13, 7.6)}${sparkle(18.4, 5.6, 3.2)}${sparkle(19, 18.4, 2.4)}` },

  // ---- Grid cards.
  corners: { line: "M4 9.5V4h5.5M14.5 4H20v5.5M20 14.5V20h-5.5M9.5 20H4v-5.5", fill: `${box(4, 4, 3)}${box(17, 4, 3)}${box(17, 17, 3)}${box(4, 17, 3)}` },
  target: { line: `${ring(12, 12, 7.4)}M12 2.6v4M12 17.4v4M2.6 12h4M17.4 12h4`, fill: ring(12, 12, 2.2) },
  edge: { line: "M3.6 3.6h16.8v16.8H3.6zM8.4 8.4h7.2v7.2H8.4z", fill: `${box(3.6, 3.6, 4.8)}${box(15.6, 15.6, 4.8)}` },
  far: { line: "M5 19 17.4 6.6M10 6.6h7.4V14", fill: ring(5, 19, 2.2) },
  back: { line: "M16 20.5V11a4 4 0 0 0-8 0v6.4M4.8 14.6 8 17.8l3.2-3.2", fill: "M16 20.5h3.4v-3.2H16z" },
  run: { line: "M17.8 12h3.6M19.6 9.8l2.2 2.2-2.2 2.2", fill: `${box(2.4, 10.3, 3.4)}${box(6.6, 10.3, 3.4)}${box(10.8, 10.3, 3.4)}${box(15, 10.3, 2)}` },
  hole: { line: "", fill: `${box(3.4, 3.4, 4.8)}${box(9.6, 3.4, 4.8)}${box(15.8, 3.4, 4.8)}${box(3.4, 9.6, 4.8)}${box(15.8, 9.6, 4.8)}${box(3.4, 15.8, 4.8)}${box(9.6, 15.8, 4.8)}${box(15.8, 15.8, 4.8)}` },
  moon: { line: "M15.4 3.6a8.6 8.6 0 1 0 5 13.6A7.4 7.4 0 0 1 15.4 3.6z", fill: sparkle(19.2, 6, 2.6) },
  footprints: { line: "", fill: "M6.4 2.6c-1.8 0-2.9 2.6-2.9 5.4 0 2.4 1.1 3.9 2.7 3.9s2.7-1.5 2.7-3.9c0-2.8-.9-5.4-2.5-5.4zM6.6 13.4c1.4 0 2.4.7 2.4 1.8s-1 1.8-2.4 1.8-2.4-.7-2.4-1.8 1-1.8 2.4-1.8zM17.4 7c-1.8 0-2.9 2.6-2.9 5.4 0 2.4 1.1 3.9 2.7 3.9s2.7-1.5 2.7-3.9c0-2.8-.9-5.4-2.5-5.4zM17.6 17.8c1.4 0 2.4.7 2.4 1.8s-1 1.8-2.4 1.8-2.4-.7-2.4-1.8 1-1.8 2.4-1.8z" },

  // ---- More cards (atlas places).
  stadium: { line: "M3 10c0-2.5 4-4.5 9-4.5s9 2 9 4.5v5c0 2.5-4 4.5-9 4.5s-9-2-9-4.5zM3 10c0 2.5 4 4.5 9 4.5s9-2 9-4.5M7 6.2V2.8l2.4 1-2.4 1M17 6.2V2.8l2.4 1-2.4 1" },
  paw: { line: "", fill: `${ring(6.4, 10.2, 1.9)}${ring(9.6, 6.2, 1.9)}${ring(14.4, 6.2, 1.9)}${ring(17.6, 10.2, 1.9)}M12 11.4c-3 0-5.6 3.6-5.6 6 0 1.8 1.4 2.6 3 2.2 1.1-.3 1.8-.6 2.6-.6s1.5.3 2.6.6c1.6.4 3-.4 3-2.2 0-2.4-2.6-6-5.6-6z` },
  mortarboard: { line: "M2.5 9 12 4.5 21.5 9 12 13.5zM6.5 11v4.5c0 1.6 2.5 3 5.5 3s5.5-1.4 5.5-3V11M21.5 9v5.5" },
  lighthouse: { line: "M9.5 21 10.6 8h2.8L14.5 21zM8 21h8M10.2 8V5.6h3.6V8M12 3.2v2.4M15.8 6.2l3.4-1.2M8.2 6.2 4.8 5M10.4 12.5h3.2M10.1 16.5h3.8" },
  cave: { line: "M2 20.5h20M3.4 20.5C3.4 13.4 7.2 8 12 8s8.6 5.4 8.6 12.5M8.6 20.5c0-3.4 1.5-6 3.4-6s3.4 2.6 3.4 6M6.4 6.4 8 4.4M12 4.8V2.6M17.6 6.4 16 4.4" },
  bag: { line: "M5.5 8h13l-1 12.5h-11zM9 8V6.5a3 3 0 0 1 6 0V8M9 11.5a3 3 0 0 0 6 0" },
  plane: { line: "M21 12c0-.8-.7-1.4-1.6-1.4H14L9.8 3.5H7.6l2.2 7.1H5.6L4 8.4H2.4l1.2 3.6-1.2 3.6H4l1.6-2.2h4.2l-2.2 7.1h2.2L14 13.4h5.4c.9 0 1.6-.6 1.6-1.4z" },
  mountain: { line: "M2.5 19.5 9 8l3.4 5.6L15 10l6.5 9.5zM15 10V3.8l3.2 1.3L15 6.4" },
  stateline: { line: "M12 2.8v2.6M12 8.2v2.6M12 13.6v2.6M12 19v2.2M8.6 12H3.4M5.4 9.6 3 12l2.4 2.4M15.4 12h5.2M18.6 9.6 21 12l-2.4 2.4" },
  anchor: { line: `${ring(12, 4.8, 2)}M12 6.8V21M7.5 10h9M4.5 14.5c.4 3.6 3.6 6.5 7.5 6.5s7.1-2.9 7.5-6.5M4.5 14.5 3 16.3M19.5 14.5l1.5 1.8` },

  // ---- More everyday places (OpenStreetMap), and their cards.
  togo: { line: "M7.2 7.5h9.6L15.6 21H8.4zM6.2 5h11.6v2.5H6.2zM7.8 11.6h8.4M8.1 15.6h7.8M10 5l.6-2.2h2.8L14 5" },
  cone: { line: "M7.4 10.6h9.2L12 21.5zM7.4 10.6a4.6 4.6 0 0 1 9.2 0M9.6 13.4l3.9 3.6M14.4 13.4l-3.4 3.2M12 6V3.6" },
  books: { line: "M4 20.5V5h4v15.5zM8 20.5V7.5h4v13zM13.2 7.8l3.8-1 3.6 13.6-3.8 1zM3 20.5h18M5.2 8h1.6M9.2 10.5h1.6" },
  palette: { line: "M12 3.5c-5 0-8.5 3.6-8.5 8.2 0 4.2 3.4 7.8 7.4 7.8 1.4 0 1.8-1 1.4-2-.5-1.2.3-2.3 1.6-2.3h2.3c2.3 0 4.3-1.8 4.3-4.2 0-4-3.7-7.5-8.5-7.5z", fill: `${ring(8, 10.2, 1.3)}${ring(11.4, 7, 1.3)}${ring(15.6, 8.2, 1.3)}${ring(8.6, 14.4, 1.3)}` },
  fountain: { line: "M3.5 20.5h17M5.5 20.5V17h13v3.5M12 17V9M12 9c-2.2-3.2-5-3.6-7.2-2.2M12 9c2.2-3.2 5-3.6 7.2-2.2M12 9V3.4M4.8 6.8v2.4M19.2 6.8v2.4" },
  bone: { line: "", fill: `${ring(5.4, 9, 2.5)}${ring(5.4, 15, 2.5)}${ring(18.6, 9, 2.5)}${ring(18.6, 15, 2.5)}M5.8 9.8h12.4v4.4H5.8z` },
  binoculars: { line: `${ring(7, 15.4, 3.6)}${ring(17, 15.4, 3.6)}M10.6 15 10.8 6.4h2.4l.2 8.6M3.4 15.2 6 5.4h3M20.6 15.2 18 5.4h-3` },
  basket: { line: "M4 11h16l-1.6 9.5H5.6zM8 11a4 4 0 0 1 8 0M4.6 14.6h14.8M9.2 11v9.5M14.8 11v9.5" },
  golfflag: { line: "M8 21V3.5l9.5 3.6L8 10.7M4 21h11", fill: ring(18.2, 19.6, 1.7) },
  pin: { line: "M12 3.5c1.3 0 2 1 2 2.4 0 1.3-.9 2.2-.9 3.2 0 1.3 2.4 3 2.4 6.2 0 3-1.4 5.2-3.5 5.2s-3.5-2.2-3.5-5.2c0-3.2 2.4-4.9 2.4-6.2 0-1-.9-1.9-.9-3.2 0-1.4.7-2.4 2-2.4zM10.4 9.6h3.2" },
  joystick: { line: "M4.5 15h15v5.5h-15zM12 15V8.6", fill: `${ring(12, 6.4, 2.7)}${ring(16.4, 17.8, 1.1)}` },
  tag: { line: "M3.5 11.6V3.5h8.1l9 9-8.1 8.1z", fill: ring(7.8, 7.8, 1.5) },
  carwash: { line: "M4 18v-3.4l1.8-4.6h12.4l1.8 4.6V18zM4 18v2.4M20 18v2.4M6.6 15h2M15.4 15h2M8 3c0 1.6-1.3 2-1.3 3.3a1.3 1.3 0 0 0 2.6 0C9.3 5 8 4.6 8 3zM16 3c0 1.6-1.3 2-1.3 3.3a1.3 1.3 0 0 0 2.6 0C17.3 5 16 4.6 16 3z" },
  pizza: { line: "M12 21.5 3.6 6.4c5.2-3.2 11.6-3.2 16.8 0zM5 8.9c4.4-2.4 9.6-2.4 14 0", fill: `${ring(10, 11.4, 1.3)}${ring(14.2, 12.6, 1.2)}${ring(12, 16.2, 1.1)}` },
  donut: { line: `${ring(12, 12, 8)}${ring(12, 12, 2.8)}M7.4 8.4l1 .7M15 7l.4 1.2M17.4 12.8l-1.2.3M9.2 16.4l.7-1M14.9 16.2l-.7-1` },
  bread: { line: "M4 18.5v-6.6A4.4 4.4 0 0 1 6.2 4h11.6A4.4 4.4 0 0 1 20 11.9v6.6zM9 7.4l1.4 2.4M12.6 7.4 14 9.8M16.2 7.4l1.2 2" },

  // ---- More grid cards.
  wall: { line: "M20.5 3.5v17M3.5 12h13M12.6 8l4 4-4 4" },
  xmark: { line: "M3 20.5c2.6-.6 3.8-2.6 6-3.6M11.4 15.6l.8-.4M14.4 6.4l6 6M20.4 6.4l-6 6" },
  roundtrip: { line: "M19.6 12A7.6 7.6 0 1 1 17.4 6.6M19.8 3.4v3.8H16", fill: ring(12, 12, 1.9) },
  stopwatch: { line: `${ring(12, 13.6, 7.2)}M12 13.6V9.4M9.8 2.8h4.4M12 2.8v3.6M18.4 6.8l1.5-1.5` },
  gift: { line: "M4 10h16v3.6H4zM5.6 13.6h12.8v7H5.6zM12 10v10.6M12 10c-1.6-3.8-5.6-4-5.6-1.8 0 1.4 2.8 1.8 5.6 1.8zM12 10c1.6-3.8 5.6-4 5.6-1.8 0 1.4-2.8 1.8-5.6 1.8z" },
};

/** Which drawing each card has (every card its own). */
export const CARD_GLYPHS: Record<string, string> = {
  historic: "marker", hungry: "utensils", grass: "grass", museum: "painting", cheers: "mug", splash: "drop", bridge: "suspension",
  weird: "ufo", spooky: "ghost", chain: "cup", rails: "train", battle: "cannon", photo: "camera", five: "coffee", skip: "skip",
  wild: "star", wild2: "sparkles",
  library: "library", church: "church", school: "school", hall: "hall", post: "post", grocery: "grocery", fuel: "fuel",
  ball: "diamond", tower: "tower", graves: "graves", creek: "bridge", tracks: "crossing",
  corner: "corners", middle: "target", edge: "edge", far: "far", start: "back", run: "run", hole: "hole", dark: "moon", ink: "footprints",
  gameday: "stadium", zoo: "paw", campus: "mortarboard", light: "lighthouse", cave: "cave", mall: "bag", planes: "plane", summit: "mountain",
  line: "stateline", ships: "anchor",
  coffee: "togo", sweet: "cone", books: "books", art: "palette", wish: "fountain", dogs: "bone", view: "binoculars", picnic: "basket",
  putt: "golfflag", bowl: "pin", arcade: "joystick", thrift: "tag", wash: "carwash", pizza: "pizza", donut: "donut", bread: "bread",
  side: "wall", x: "xmark", loop: "roundtrip", rush: "stopwatch", gift: "gift",
};

export function glyphFor(cardId: string): Glyph {
  return GLYPHS[CARD_GLYPHS[cardId] ?? "star"] ?? GLYPHS.star!;
}
