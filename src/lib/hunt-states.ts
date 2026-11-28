/**
 * Which state a point is in, from the atlas's simplified state shapes: the
 * same answer on the phone and the server, so a regional spawns in the same
 * places for everyone.
 */
import statesText from "../../public/atlas/states.geojson?raw";
import { pointInPolygons } from "@/lib/geo-hit";

type Shape = { abbr: string; box: [number, number, number, number]; polys: number[][][][] };
let shapes: Shape[] | null = null;

function load(): Shape[] {
  if (shapes) return shapes;
  const data = JSON.parse(statesText) as { features: { properties: { abbr: string }; geometry: { type: string; coordinates: number[][][] | number[][][][] } }[] };
  shapes = data.features.map((f) => {
    const polys = (f.geometry.type === "Polygon" ? [f.geometry.coordinates] : f.geometry.coordinates) as number[][][][];
    let w = 180, s = 90, e = -180, n = -90;
    for (const poly of polys) for (const ring of poly) for (const [x, y] of ring) {
      if (x! < w) w = x!;
      if (x! > e) e = x!;
      if (y! < s) s = y!;
      if (y! > n) n = y!;
    }
    return { abbr: f.properties.abbr, box: [w, s, e, n], polys };
  });
  return shapes;
}

const memo = new Map<string, string | null>();

export function huntStateOf(lat: number, lon: number): string | null {
  const key = `${lat.toFixed(4)},${lon.toFixed(4)}`;
  const hit = memo.get(key);
  if (hit !== undefined) return hit;
  let found: string | null = null;
  for (const shape of load()) {
    const [w, s, e, n] = shape.box;
    if (lon < w || lon > e || lat < s || lat > n) continue;
    if (pointInPolygons(lon, lat, shape.polys)) {
      found = shape.abbr;
      break;
    }
  }
  if (memo.size > 5000) memo.clear();
  memo.set(key, found);
  return found;
}
