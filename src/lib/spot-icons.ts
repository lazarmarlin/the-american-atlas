/**
 * The game map's pictures for everyday places: our own little drawings (no
 * emoji), each on a squircle token with a darker edge underneath, like a board
 * game piece. Drawn once per look into the map's image set.
 *
 * Glyphs are on a 24 × 24 grid: `line` is stroked, `fill` is filled, both white.
 */

type Look = { color: string; line: string; fill?: string };

/** A circle as path data (for Path2D). */
function ring(cx: number, cy: number, r: number) {
  return `M${cx - r} ${cy}a${r} ${r} 0 1 0 ${2 * r} 0a${r} ${r} 0 1 0 ${-2 * r} 0`;
}

export const SPOT_LOOKS: Record<string, Look> = {
  // An open book.
  library: { color: "#2f78c0", line: "M4 6.5c2.6-1.1 5.3-.9 8 1 2.7-1.9 5.4-2.1 8-1v11c-2.6-1.1-5.3-.9-8 1-2.7-1.9-5.4-2.1-8-1zM12 7.5v11" },
  // A steeple with a cross.
  church: { color: "#c8952b", line: "M12 2.8v4.4M10.2 4.6h3.6M7 21v-8.5l5-4.3 5 4.3V21zM4.5 21h15", fill: "M11 21v-3.2a1 1 0 0 1 2 0V21z" },
  // A schoolhouse with its bell tower.
  school: { color: "#d64a3a", line: "M3.5 11.5 12 5l8.5 6.5M6 10v10h12V10M10 7V3.6h4V7", fill: `M10.6 20v-3.4h2.8V20z${ring(12, 12.6, 1.3)}` },
  // A town hall's columns.
  hall: { color: "#5b6b8c", line: "M4 9.2 12 4.5l8 4.7zM6.6 11.5v6.5M10.2 11.5v6.5M13.8 11.5v6.5M17.4 11.5v6.5M4 20.5h16" },
  // A curbside mailbox with its flag up.
  post: { color: "#2a5fa8", line: "M5 17V11.5a4 4 0 0 1 4-4h7a3 3 0 0 1 3 3V17zM9 7.5a4 4 0 0 1 4 4V17M11 17v4.5", fill: "M15.6 10.5V4.2h3.4v2.4h-1.8v3.9z" },
  // A shopping cart.
  grocery: { color: "#3f9a5c", line: "M3 4.5h2.6l2.1 10.5h10.1l2.2-7.3H6.6", fill: `${ring(9.2, 19, 1.5)}${ring(16.4, 19, 1.5)}` },
  // A gas pump and its hose.
  fuel: { color: "#e08a2e", line: "M6 20.5V5a1.2 1.2 0 0 1 1.2-1.2h5.6A1.2 1.2 0 0 1 14 5v15.5M4.5 20.5h11M14 9.5h1.6a1.5 1.5 0 0 1 1.5 1.5v4.5a1.6 1.6 0 0 0 3.2 0V8.2l-2.1-2.4", fill: "M8 6.4h4v3.4H8z" },
  // A water tower on its legs.
  tower: { color: "#2b8a9a", line: "M8.6 13.6 6.6 21M15.4 13.6l2 7.4M12 14.2V21M7.6 17.6h8.8", fill: "M5.6 8.6c0-2.3 2.9-4.4 6.4-4.4s6.4 2.1 6.4 4.4v2.6c0 1.6-2.9 2.9-6.4 2.9s-6.4-1.3-6.4-2.9z" },
  // A headstone.
  graves: { color: "#6c6a64", line: "M7 20.5V10a5 5 0 0 1 10 0v10.5M4 20.5h16M12 10.4v6M9.8 12.6h4.4" },
  // An arch bridge.
  bridge: { color: "#4a5bb5", line: "M2.8 9h18.4M5 9v10M19 9v10M5 19a7 7 0 0 1 14 0M9 9v3.4M12 9v2.6M15 9v3.4" },
  // A railroad crossbuck.
  crossing: { color: "#c99a16", line: "M12 9.6V21M8.6 21h6.8M7.8 16.4h8.4", fill: `M4.6 3.2l15.6 7.6-1.3 2.6-15.6-7.6zM19.4 3.2l1.3 2.6-15.6 7.6-1.3-2.6z${ring(7.8, 16.4, 1.9)}${ring(16.2, 16.4, 1.9)}` },

  // Ball fields and playgrounds: each its own picture.
  baseball: { color: "#3f9a5c", line: `${ring(12, 12, 7.4)}M8 5.9c2.3 2.6 2.3 9.6 0 12.2M16 5.9c-2.3 2.6-2.3 9.6 0 12.2` },
  football: { color: "#8a5a3b", line: "M5.4 18.6C4.2 13.4 8.4 6.6 14.2 5.4c2.2-.5 3.8-.1 4.4.6.6.6 1 2.2.5 4.4-1.2 5.8-8 10-13.2 8.8zM9.6 14.4l4.8-4.8M10.4 11.6l2 2M12.2 9.8l2 2", fill: "" },
  basketball: { color: "#e0702a", line: `${ring(12, 12, 7.6)}M12 4.4v15.2M4.4 12h15.2M6.6 6.6c2.6 2.6 2.6 8.2 0 10.8M17.4 6.6c-2.6 2.6-2.6 8.2 0 10.8` },
  soccer: { color: "#2f8f4e", line: `${ring(12, 12, 7.6)}M12 9.2V4.6M14.6 11l3.9-1.3M13.6 14.1l2.4 3.4M10.4 14.1 8 17.5M9.4 11l-3.9-1.3`, fill: "M12 9.2l2.6 1.8-1 3.1h-3.2l-1-3.1z" },
  tennis: { color: "#8fa82a", line: "M15.4 4.4c2.5 2.5 2.1 6.9-.9 9.9s-7.4 3.4-9.9.9-2.1-6.9.9-9.9 7.4-3.4 9.9-.9zM14.5 14.3l4.8 4.8M7.4 12.6l5.4-5.4M7.6 7.4l5.4 5.4", fill: `${ring(19.2, 5.2, 2.1)}` },
  volleyball: { color: "#3f86a8", line: `${ring(12, 12, 7.6)}M12 12c.4-3.2 2.2-5.8 5.2-7.2M12 12c-2.9 1.4-6 1.4-8.6-.4M12 12c2.6 1.9 4 4.7 3.8 7.8` },
  playground: { color: "#b5539b", line: "M4 20.5 8 4.5h8l4 16M9.8 4.5v9.6M14.2 4.5v9.6M3 20.5h3.4M17.6 20.5H21", fill: "M8.6 13.8h6.8v1.8H8.6z" },
  field: { color: "#3f9a5c", line: `M4 6.5h16v11H4zM12 6.5v11${ring(12, 12, 2.3)}` },
};

/** The superellipse ("squircle") a token is cut to, centered in a box. */
function squirclePath(cx: number, cy: number, r: number, n = 4.2) {
  const path = new Path2D();
  for (let i = 0; i <= 72; i++) {
    const t = (i / 72) * Math.PI * 2;
    const cos = Math.cos(t);
    const sin = Math.sin(t);
    const x = cx + r * Math.sign(cos) * Math.abs(cos) ** (2 / n);
    const y = cy + r * Math.sign(sin) * Math.abs(sin) ** (2 / n);
    if (i === 0) path.moveTo(x, y);
    else path.lineTo(x, y);
  }
  path.closePath();
  return path;
}

/** Darker (k < 1) or lighter (k > 1) version of a #rrggbb color. */
function shade(hex: string, k: number) {
  const n = Number.parseInt(hex.slice(1), 16);
  const ch = (v: number) => Math.max(0, Math.min(255, Math.round(k < 1 ? v * k : v + (255 - v) * (k - 1))));
  return `rgb(${ch((n >> 16) & 255)},${ch((n >> 8) & 255)},${ch(n & 255)})`;
}

/** One token, 64 × 64 (shown at half size: pixelRatio 2). Null off the browser. */
export function drawSpotIcon(look: string): ImageData | null {
  if (typeof document === "undefined") return null;
  const spec = SPOT_LOOKS[look] ?? SPOT_LOOKS.field;
  const size = 64;
  const canvas = document.createElement("canvas");
  canvas.width = size;
  canvas.height = size;
  const g = canvas.getContext("2d");
  if (!g) return null;
  const r = 25;
  const cx = size / 2;
  const cy = size / 2 - 2;
  // The piece's edge underneath, a soft shadow, then the face with a light rim.
  g.save();
  g.shadowColor = "rgba(0,0,0,0.35)";
  g.shadowBlur = 4;
  g.shadowOffsetY = 2;
  g.fillStyle = shade(spec.color, 0.62);
  g.fill(squirclePath(cx, cy + 3.5, r));
  g.restore();
  const face = squirclePath(cx, cy, r);
  g.fillStyle = spec.color;
  g.fill(face);
  g.lineWidth = 2.5;
  g.strokeStyle = "rgba(255,255,255,0.9)";
  g.stroke(squirclePath(cx, cy, r - 1.4));
  // The drawing, white.
  g.save();
  const scale = 1.42;
  g.translate(cx - 12 * scale, cy - 12 * scale);
  g.scale(scale, scale);
  g.lineCap = "round";
  g.lineJoin = "round";
  g.lineWidth = 2;
  g.strokeStyle = "#ffffff";
  g.fillStyle = "#ffffff";
  if (spec.fill) g.fill(new Path2D(spec.fill));
  g.stroke(new Path2D(spec.line));
  g.restore();
  return g.getImageData(0, 0, size, size);
}

/** Which picture a spot gets: its own look (a ball field's sport) or its kind's. */
export function spotLookOf(kind: string, look?: string) {
  return look && SPOT_LOOKS[look] ? look : SPOT_LOOKS[kind] ? kind : "field";
}
