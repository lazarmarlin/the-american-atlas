/**
 * Map posters, drawn on a canvas as a print-size PNG (2400 × 3600: 16 × 24 in at 150 dpi, or
 * 8 × 12 at 300).
 *
 *  - Year poster: the whole country (Alaska and Hawaii in insets). Counties you got that year
 *    filled in red, ones from before in a light tint, roads you drove that year and your trips'
 *    routes in ink. Title, your name, and the year's numbers.
 *  - Trip poster: zoomed to the trip. Its route, its stops, the counties it took in, state names,
 *    and the trip's numbers.
 *
 * The shapes come from the atlas files the app already has (public/atlas), so nothing new is
 * asked of the server.
 */
import type { Mark } from "@/lib/marks";
import { STATE_NAMES } from "@/lib/state-names";

export const POSTER = { w: 2400, h: 3600 };

const PAPER = "#f4efe4";
const INK = "#1e2019";
const MUTED = "#6f6b60";
const ACCENT = "#d23a28";
const TINT = "#ead9bf";
const COUNTY_LINE = "rgba(30,32,25,0.13)";
const STATE_LINE = "rgba(30,32,25,0.55)";
const SERIF = '"Newsreader", Georgia, serif';
const SANS = '"Outfit", system-ui, sans-serif';

type Ring = [number, number][];
type County = { id: string; st: string; rings: Ring[] };
type State = { abbr: string; rings: Ring[] };

let countiesJob: Promise<County[]> | null = null;
let statesJob: Promise<State[]> | null = null;

function ringsOf(geometry: { type: string; coordinates: unknown }): Ring[] {
  return geometry.type === "Polygon" ? (geometry.coordinates as Ring[]) : (geometry.coordinates as Ring[][]).flat();
}

function loadCounties() {
  countiesJob ??= fetch("/atlas/counties.geojson")
    .then((res) => res.json())
    .then((geo: { features: { properties: { id: string; st: string }; geometry: { type: string; coordinates: unknown } }[] }) =>
      geo.features.map((f) => ({ id: f.properties.id, st: f.properties.st, rings: ringsOf(f.geometry) })),
    )
    .catch((err) => {
      countiesJob = null;
      throw err;
    });
  return countiesJob;
}

function loadStates() {
  statesJob ??= fetch("/atlas/states.geojson")
    .then((res) => res.json())
    .then((geo: { features: { properties: { abbr: string }; geometry: { type: string; coordinates: unknown } }[] }) =>
      geo.features.map((f) => ({ abbr: f.properties.abbr, rings: ringsOf(f.geometry) })),
    )
    .catch((err) => {
      statesJob = null;
      throw err;
    });
  return statesJob;
}

// ---------------------------------------------------------------- projections

type XY = (lon: number, lat: number) => [number, number];

/** Albers equal-area conic, the usual projection for maps of the US. Returns unscaled x, y. */
function albers(lon0: number, lat0: number, p1: number, p2: number) {
  const r = Math.PI / 180;
  const n = (Math.sin(p1 * r) + Math.sin(p2 * r)) / 2;
  const c = Math.cos(p1 * r) ** 2 + 2 * n * Math.sin(p1 * r);
  const rho = (lat: number) => Math.sqrt(c - 2 * n * Math.sin(lat * r)) / n;
  const rho0 = rho(lat0);
  return (lon: number, lat: number): [number, number] => {
    // Alaska's Aleutians cross the date line.
    const l = lon > 0 && lon0 < -100 ? lon - 360 : lon;
    const t = n * (l - lon0) * r;
    const p = rho(lat);
    return [p * Math.sin(t), rho0 - p * Math.cos(t)];
  };
}

type Box = { x: number; y: number; w: number; h: number };

/** Fit raw projected points into a box, keeping the shape. */
function fit(project: (lon: number, lat: number) => [number, number], sample: [number, number][], box: Box): XY {
  let [x0, y0, x1, y1] = [Infinity, Infinity, -Infinity, -Infinity];
  for (const [lon, lat] of sample) {
    const [x, y] = project(lon, lat);
    x0 = Math.min(x0, x);
    x1 = Math.max(x1, x);
    y0 = Math.min(y0, y);
    y1 = Math.max(y1, y);
  }
  const k = Math.min(box.w / (x1 - x0 || 1), box.h / (y1 - y0 || 1));
  const ox = box.x + (box.w - (x1 - x0) * k) / 2;
  const oy = box.y + (box.h - (y1 - y0) * k) / 2;
  // y grows downward on the canvas; north is up.
  return (lon, lat) => {
    const [x, y] = project(lon, lat);
    return [ox + (x - x0) * k, oy + (y1 - y) * k];
  };
}

const allPoints = (shapes: { rings: Ring[] }[]) => shapes.flatMap((s) => s.rings.flat());

// ---------------------------------------------------------------- drawing helpers

function tracePath(g: CanvasRenderingContext2D, rings: Ring[], xy: XY) {
  for (const ring of rings) {
    ring.forEach(([lon, lat], i) => {
      const [x, y] = xy(lon, lat);
      if (i) g.lineTo(x, y);
      else g.moveTo(x, y);
    });
    g.closePath();
  }
}

function traceLine(g: CanvasRenderingContext2D, line: number[][], xy: XY) {
  line.forEach(([lon, lat], i) => {
    const [x, y] = xy(lon, lat);
    if (i) g.lineTo(x, y);
    else g.moveTo(x, y);
  });
}

function fitText(g: CanvasRenderingContext2D, text: string, max: number) {
  if (g.measureText(text).width <= max) return text;
  let t = text;
  while (t.length > 1 && g.measureText(`${t}…`).width > max) t = t.slice(0, -1);
  return `${t.trimEnd()}…`;
}

function spaced(g: CanvasRenderingContext2D, text: string, x: number, y: number, gap: number, align: "left" | "center" = "left") {
  const widths = [...text].map((ch) => g.measureText(ch).width);
  const total = widths.reduce((a, b) => a + b, 0) + gap * (text.length - 1);
  let at = align === "center" ? x - total / 2 : x;
  g.textAlign = "left";
  [...text].forEach((ch, i) => {
    g.fillText(ch, at, y);
    at += widths[i] + gap;
  });
}

function frame(g: CanvasRenderingContext2D) {
  g.fillStyle = PAPER;
  g.fillRect(0, 0, POSTER.w, POSTER.h);
  // A faint paper grain.
  let seed = 7;
  const rand = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  g.fillStyle = "rgba(30,32,25,0.025)";
  for (let i = 0; i < 9000; i++) g.fillRect(rand() * POSTER.w, rand() * POSTER.h, 2, 2);
  g.strokeStyle = INK;
  g.lineWidth = 6;
  g.strokeRect(70, 70, POSTER.w - 140, POSTER.h - 140);
  g.lineWidth = 2;
  g.strokeRect(92, 92, POSTER.w - 184, POSTER.h - 184);
}

function header(g: CanvasRenderingContext2D, title: string, subtitle: string) {
  g.fillStyle = ACCENT;
  g.font = `500 44px ${SANS}`;
  spaced(g, "THE AMERICAN ATLAS", POSTER.w / 2, 260, 14, "center");
  g.fillStyle = INK;
  g.textAlign = "center";
  let size = 300;
  g.font = `400 ${size}px ${SERIF}`;
  while (size > 120 && g.measureText(title).width > POSTER.w - 360) {
    size -= 10;
    g.font = `400 ${size}px ${SERIF}`;
  }
  g.fillText(title, POSTER.w / 2, 300 + size * 0.85);
  g.fillStyle = MUTED;
  g.font = `italic 400 70px ${SERIF}`;
  g.fillText(fitText(g, subtitle, POSTER.w - 400), POSTER.w / 2, 300 + size * 0.85 + 110);
  return 300 + size * 0.85 + 170;
}

function statsRow(g: CanvasRenderingContext2D, stats: [string, string][], y: number) {
  const pad = 200;
  const col = (POSTER.w - pad * 2) / stats.length;
  g.strokeStyle = "rgba(30,32,25,0.35)";
  g.lineWidth = 2;
  g.beginPath();
  g.moveTo(pad, y);
  g.lineTo(POSTER.w - pad, y);
  g.stroke();
  stats.forEach(([value, label], i) => {
    const cx = pad + col * i + col / 2;
    if (i) {
      g.beginPath();
      g.moveTo(pad + col * i, y + 60);
      g.lineTo(pad + col * i, y + 300);
      g.stroke();
    }
    g.fillStyle = INK;
    g.textAlign = "center";
    g.font = `400 150px ${SERIF}`;
    g.fillText(fitText(g, value, col - 40), cx, y + 200);
    g.fillStyle = MUTED;
    g.font = `500 38px ${SANS}`;
    spaced(g, label.toUpperCase(), cx, y + 275, 6, "center");
  });
}

function legend(g: CanvasRenderingContext2D, items: { swatch: "fill" | "tint" | "line"; label: string }[], y: number) {
  g.font = `400 40px ${SANS}`;
  const widths = items.map((it) => 70 + g.measureText(it.label).width + 70);
  let x = POSTER.w / 2 - widths.reduce((a, b) => a + b, 0) / 2;
  items.forEach((it, i) => {
    if (it.swatch === "line") {
      g.strokeStyle = INK;
      g.lineWidth = 8;
      g.lineCap = "round";
      g.beginPath();
      g.moveTo(x, y - 14);
      g.lineTo(x + 50, y - 14);
      g.stroke();
    } else {
      g.fillStyle = it.swatch === "fill" ? ACCENT : TINT;
      g.fillRect(x, y - 36, 50, 44);
      g.strokeStyle = STATE_LINE;
      g.lineWidth = 2;
      g.strokeRect(x, y - 36, 50, 44);
    }
    g.fillStyle = INK;
    g.textAlign = "left";
    g.fillText(it.label, x + 70, y);
    x += widths[i];
  });
}

async function fontsReady() {
  if (typeof document === "undefined" || !document.fonts) return;
  await Promise.all([
    document.fonts.load(`400 100px ${SERIF}`),
    document.fonts.load(`italic 400 100px ${SERIF}`),
    document.fonts.load(`500 40px ${SANS}`),
    document.fonts.load(`400 40px ${SANS}`),
  ]).catch(() => undefined);
}

function canvasFor() {
  const canvas = document.createElement("canvas");
  canvas.width = POSTER.w;
  canvas.height = POSTER.h;
  const g = canvas.getContext("2d");
  if (!g) throw new Error("Couldn't draw the poster.");
  g.lineJoin = "round";
  g.lineCap = "round";
  return { canvas, g };
}

function toBlob(canvas: HTMLCanvasElement): Promise<Blob> {
  return new Promise((resolve, reject) => canvas.toBlob((b) => (b ? resolve(b) : reject(new Error("Couldn't save the poster."))), "image/png"));
}

const n = (v: number) => Math.round(v).toLocaleString();
const days = (mark: Mark) => [mark.visitedOn, ...mark.visits.map((v) => v.visitedOn)].filter((d): d is string => !!d);

// ---------------------------------------------------------------- year poster

export type YearPosterInput = { year: number; name: string; marks: Mark[]; lines: number[][][]; miles?: number | null };

export async function drawYearPoster({ year, name, marks, lines, miles }: YearPosterInput): Promise<Blob> {
  const [counties, states] = await Promise.all([loadCounties(), loadStates(), fontsReady()]);
  const { canvas, g } = canvasFor();
  frame(g);
  const top = header(g, String(year), name ? `${name}'s year on the road` : "A year on the road");

  const inYear = (m: Mark) => days(m).some((d) => d.startsWith(`${year}-`));
  const yearCounties = new Set(marks.filter((m) => m.category === "county" && inYear(m)).map((m) => m.id));
  const earlierCounties = new Set(marks.filter((m) => m.category === "county" && !yearCounties.has(m.id)).map((m) => m.id));
  const roads = marks.filter((m) => m.id.startsWith("r:") && inYear(m) && m.paths?.length);
  const yearStates = new Set(marks.filter(inYear).map((m) => m.state).filter(Boolean));
  const yearPlaces = marks.filter(inYear).length;

  // The lower 48 in the main box; Alaska and Hawaii below it on the left.
  // The map, legend and numbers as one block, centered between the title and the footer.
  const mapH = 1420;
  const block = mapH + 140 + 340;
  const mapTop = top + Math.max(40, (POSTER.h - 220 - top - block) / 2);
  const main: Box = { x: 170, y: mapTop, w: POSTER.w - 340, h: mapH };
  const lower = states.filter((s) => s.abbr !== "AK" && s.abbr !== "HI");
  const insetY = main.y + main.h - 360;
  const views: Record<string, XY> = {};
  const mainXY = fit(albers(-96, 37.5, 29.5, 45.5), allPoints(lower), main);
  const ak = states.find((s) => s.abbr === "AK");
  const hi = states.find((s) => s.abbr === "HI");
  const akXY = ak ? fit(albers(-154, 50, 55, 65), allPoints([ak]), { x: 170, y: insetY, w: 520, h: 380 }) : mainXY;
  const hiXY = hi ? fit(albers(-157, 3, 8, 18), allPoints([hi]), { x: 720, y: insetY + 180, w: 330, h: 200 }) : mainXY;
  const xyFor = (st: string) => (st === "AK" ? akXY : st === "HI" ? hiXY : mainXY);
  for (const s of states) views[s.abbr] = xyFor(s.abbr);

  // Counties: every one faintly, yours filled.
  for (const c of counties) {
    const xy = xyFor(c.st);
    g.beginPath();
    tracePath(g, c.rings, xy);
    if (yearCounties.has(c.id)) {
      g.fillStyle = ACCENT;
      g.fill("evenodd");
    } else if (earlierCounties.has(c.id)) {
      g.fillStyle = TINT;
      g.fill("evenodd");
    }
    g.strokeStyle = COUNTY_LINE;
    g.lineWidth = 1.2;
    g.stroke();
  }
  // State lines.
  g.strokeStyle = STATE_LINE;
  g.lineWidth = 3;
  for (const s of states) {
    g.beginPath();
    tracePath(g, s.rings, views[s.abbr]);
    g.stroke();
  }
  // Roads driven this year and the trips' routes: ink with a paper-colored edge, so they read over red.
  const lineXY = (lon: number, lat: number) => (lat > 51 || lon < -130 ? (lat > 30 ? akXY : hiXY) : mainXY);
  for (const [color, width] of [
    [PAPER, 11],
    [INK, 5],
  ] as const) {
    g.strokeStyle = color;
    g.lineWidth = width;
    for (const road of roads) {
      const xy = xyFor(road.state);
      for (const path of road.paths) {
        g.beginPath();
        traceLine(g, path, xy);
        g.stroke();
      }
    }
    for (const line of lines) {
      if (line.length < 2) continue;
      g.beginPath();
      traceLine(g, line, lineXY(line[0][0], line[0][1]));
      g.stroke();
    }
  }

  legend(
    g,
    [
      { swatch: "fill", label: `Counties in ${year}` },
      { swatch: "tint", label: "Counties before" },
      { swatch: "line", label: "Roads & routes" },
    ],
    main.y + main.h + 140,
  );
  statsRow(
    g,
    [
      [n(yearCounties.size), yearCounties.size === 1 ? "county" : "counties"],
      [n(yearStates.size), yearStates.size === 1 ? "state" : "states"],
      [n(yearPlaces), yearPlaces === 1 ? "place" : "places"],
      miles != null ? [n(miles), "miles"] : [n(roads.length), roads.length === 1 ? "road" : "roads"],
    ],
    main.y + main.h + 260,
  );
  g.fillStyle = MUTED;
  g.textAlign = "center";
  g.font = `400 38px ${SANS}`;
  const allCounties = yearCounties.size + earlierCounties.size;
  g.fillText(`${n(allCounties)} of ${n(counties.length)} counties all time`, POSTER.w / 2, POSTER.h - 150);
  return toBlob(canvas);
}

// ---------------------------------------------------------------- trip poster

export type TripPosterInput = {
  name: string;
  dates: string;
  lines: [number, number][][];
  /** Stops: [lon, lat, new (1) or not (0)]. */
  dots: [number, number, number][];
  marks: Mark[];
  /** County ids the trip took in. */
  counties: string[];
  stats: { miles: number; stops: number; fresh: number; counties: number; states: number };
  who?: string;
};

export async function drawTripPoster(trip: TripPosterInput): Promise<Blob> {
  const [counties, states] = await Promise.all([loadCounties(), loadStates(), fontsReady()]);
  const { canvas, g } = canvasFor();
  frame(g);
  const top = header(g, trip.name || "A trip", [trip.dates, trip.who].filter(Boolean).join(" · ") || "On the road");

  const pts: [number, number][] = [...trip.lines.flat(), ...trip.dots.map((d) => [d[0], d[1]] as [number, number])];
  if (!pts.length) throw new Error("This trip has no route or stops to draw yet.");
  let [w, s, e, nn] = [180, 90, -180, -90];
  for (const [lon, lat] of pts) {
    w = Math.min(w, lon);
    e = Math.max(e, lon);
    s = Math.min(s, lat);
    nn = Math.max(nn, lat);
  }
  // Room around it: at least ~40 miles, so a short trip shows its surroundings.
  const pad = Math.max(0.35, (e - w) * 0.14, (nn - s) * 0.14);
  w -= pad;
  e += pad;
  s -= pad;
  nn += pad;
  const box: Box = { x: 170, y: top + 40, w: POSTER.w - 340, h: 1900 };
  const mid = (s + nn) / 2;
  const project = albers((w + e) / 2, mid, mid - 5, mid + 5);
  // Fill the box: widen whichever way the trip is short, so the map has no blank bands.
  const corners: [number, number][] = [
    [w, s],
    [e, s],
    [w, nn],
    [e, nn],
  ];
  const xy0 = fit(project, corners, box);
  const [ax, ay] = xy0(w, nn);
  const [bx, by] = xy0(e, s);
  const sx = box.w / (bx - ax || 1);
  const sy = box.h / (by - ay || 1);
  const k = Math.min(sx, sy);
  // Extra degrees each way so the drawn area covers the box.
  const extraLon = ((sx / k - 1) * (e - w)) / 2;
  const extraLat = ((sy / k - 1) * (nn - s)) / 2;
  const view = { w: w - extraLon, e: e + extraLon, s: s - extraLat, n: nn + extraLat };
  const xy = fit(
    project,
    [
      [view.w, view.s],
      [view.e, view.s],
      [view.w, view.n],
      [view.e, view.n],
    ],
    box,
  );
  const inView = (rings: Ring[]) => rings.some((ring) => ring.some(([lon, lat]) => lon > view.w - 1 && lon < view.e + 1 && lat > view.s - 1 && lat < view.n + 1));

  g.save();
  g.beginPath();
  g.rect(box.x, box.y, box.w, box.h);
  g.clip();
  const tripCounties = new Set(trip.counties);
  const mine = new Set(trip.marks.filter((m) => m.category === "county").map((m) => m.id));
  for (const c of counties) {
    if (!inView(c.rings)) continue;
    g.beginPath();
    tracePath(g, c.rings, xy);
    if (tripCounties.has(c.id)) {
      g.fillStyle = "rgba(210,58,40,0.55)";
      g.fill("evenodd");
    } else if (mine.has(c.id)) {
      g.fillStyle = TINT;
      g.fill("evenodd");
    }
    g.strokeStyle = "rgba(30,32,25,0.2)";
    g.lineWidth = 1.5;
    g.stroke();
  }
  const near = states.filter((st) => inView(st.rings));
  g.strokeStyle = STATE_LINE;
  g.lineWidth = 4;
  for (const st of near) {
    g.beginPath();
    tracePath(g, st.rings, xy);
    g.stroke();
  }
  // State names, quietly, at the middle of each state's part in view.
  g.font = `500 44px ${SANS}`;
  g.fillStyle = "rgba(30,32,25,0.32)";
  for (const st of near) {
    let [sx0, sy0, sx1, sy1] = [Infinity, Infinity, -Infinity, -Infinity];
    for (const ring of st.rings)
      for (const [lon, lat] of ring) {
        const [x, y] = xy(lon, lat);
        if (x < box.x || x > box.x + box.w || y < box.y || y > box.y + box.h) continue;
        sx0 = Math.min(sx0, x);
        sx1 = Math.max(sx1, x);
        sy0 = Math.min(sy0, y);
        sy1 = Math.max(sy1, y);
      }
    if (!Number.isFinite(sx0) || sx1 - sx0 < 220 || sy1 - sy0 < 120) continue;
    spaced(g, (STATE_NAMES[st.abbr] ?? st.abbr).toUpperCase(), (sx0 + sx1) / 2, (sy0 + sy1) / 2, 10, "center");
  }
  // The route: a paper-colored halo under the ink, so it reads over the counties.
  for (const [color, width] of [
    [PAPER, 22],
    [INK, 10],
  ] as const) {
    g.strokeStyle = color;
    g.lineWidth = width;
    for (const line of trip.lines) {
      if (line.length < 2) continue;
      g.beginPath();
      traceLine(g, line, xy);
      g.stroke();
    }
  }
  for (const [lon, lat, fresh] of trip.dots) {
    const [x, y] = xy(lon, lat);
    g.beginPath();
    g.arc(x, y, fresh ? 18 : 13, 0, Math.PI * 2);
    g.fillStyle = fresh ? ACCENT : PAPER;
    g.fill();
    g.lineWidth = 5;
    g.strokeStyle = INK;
    g.stroke();
  }
  const first = trip.lines[0]?.[0];
  const last = trip.lines.at(-1)?.at(-1);
  if (first && last) {
    for (const [pt, label] of [
      [first, "START"],
      [last, "END"],
    ] as const) {
      const [x, y] = xy(pt[0], pt[1]);
      g.beginPath();
      g.arc(x, y, 26, 0, Math.PI * 2);
      g.fillStyle = label === "END" ? INK : PAPER;
      g.fill();
      g.lineWidth = 8;
      g.strokeStyle = INK;
      g.stroke();
      g.font = `600 38px ${SANS}`;
      g.fillStyle = INK;
      spaced(g, label, x, y - 50, 6, "center");
    }
  }
  g.restore();
  g.strokeStyle = INK;
  g.lineWidth = 3;
  g.strokeRect(box.x, box.y, box.w, box.h);

  legend(
    g,
    [
      { swatch: "line", label: "The route" },
      { swatch: "fill", label: "Counties on this trip" },
      { swatch: "tint", label: "Counties before" },
    ],
    box.y + box.h + 120,
  );
  const st = trip.stats;
  statsRow(
    g,
    [
      [n(st.miles), st.miles === 1 ? "mile" : "miles"],
      [n(st.stops), st.stops === 1 ? "stop" : "stops"],
      [n(st.counties), st.counties === 1 ? "county" : "counties"],
      [n(st.states), st.states === 1 ? "state" : "states"],
    ],
    box.y + box.h + 220,
  );
  if (st.fresh) {
    g.fillStyle = MUTED;
    g.textAlign = "center";
    g.font = `400 38px ${SANS}`;
    g.fillText(`${n(st.fresh)} of the stops were new places`, POSTER.w / 2, POSTER.h - 150);
  }
  return toBlob(canvas);
}
