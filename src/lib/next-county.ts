/**
 * While tracking: the closest county you haven't been to, how far its nearest
 * edge is, and which way. Counts from the county line, not its middle, since
 * crossing the line is what adds it.
 */
import { loadCounties, type StateInfo } from "@/lib/atlas-model";
import { countyContaining, type CountyRec } from "@/lib/counties";

export type NextCounty = { id: string; name: string; state: string; lat: number; lon: number; miles: number; toward: string };

/** How far to look (miles). Beyond this the chip just isn't shown. */
const NEXT_COUNTY_MILES = 60;

const DIRS = ["N", "NE", "E", "SE", "S", "SW", "W", "NW"];

function toward(fromLat: number, fromLon: number, lat: number, lon: number) {
  const dx = (lon - fromLon) * Math.cos((((fromLat + lat) / 2) * Math.PI) / 180);
  const dy = lat - fromLat;
  const deg = ((Math.atan2(dx, dy) * 180) / Math.PI + 360) % 360;
  return DIRS[Math.round(deg / 45) % 8] as string;
}

/** Miles from a point to the nearest edge of a county, and that edge point. */
function nearestEdge(lat: number, lon: number, county: CountyRec) {
  const kx = 69.172 * Math.cos((lat * Math.PI) / 180);
  const ky = 69;
  let best = Infinity;
  let at: [number, number] = [county.lon, county.lat];
  for (const ring of county.rings) {
    for (let i = 1; i < ring.length; i += 1) {
      const a = ring[i - 1];
      const b = ring[i];
      if (!a || !b) continue;
      const ax = ((a[0] ?? 0) - lon) * kx;
      const ay = ((a[1] ?? 0) - lat) * ky;
      const bx = ((b[0] ?? 0) - lon) * kx;
      const by = ((b[1] ?? 0) - lat) * ky;
      const dx = bx - ax;
      const dy = by - ay;
      const len = dx * dx + dy * dy;
      const t = len ? Math.max(0, Math.min(1, -(ax * dx + ay * dy) / len)) : 0;
      const px = ax + t * dx;
      const py = ay + t * dy;
      const d = Math.hypot(px, py);
      if (d < best) {
        best = d;
        at = [lon + px / kx, lat + py / ky];
      }
    }
  }
  return { miles: best, at };
}

/** The nearest county not in `saved`, within NEXT_COUNTY_MILES, or null. */
export async function nextCounty(lat: number, lon: number, states: StateInfo[], saved: Set<string>): Promise<NextCounty | null> {
  const pad = NEXT_COUNTY_MILES / 55;
  const near = states.filter((s) => lon >= s.w - pad && lon <= s.e + pad && lat >= s.s - pad && lat <= s.n + pad);
  let best: NextCounty | null = null;
  const lists = await Promise.all(near.map(async (state) => ({ state: state.abbr, rows: await loadCounties(state.abbr) })));
  for (const { state, rows } of lists) {
    // The county you're in is about to be added by tracking anyway.
    const here = countyContaining(lat, lon, rows as CountyRec[])?.id;
    for (const county of rows) {
      if (saved.has(county.id) || county.id === here) continue;
      // Quick skip: middle far beyond reach (big western counties still get checked).
      const roughMiles = Math.hypot((county.lon - lon) * 53, (county.lat - lat) * 69);
      if (roughMiles > NEXT_COUNTY_MILES + 120) continue;
      const edge = nearestEdge(lat, lon, county as CountyRec);
      if (edge.miles > NEXT_COUNTY_MILES || (best && edge.miles >= best.miles)) continue;
      best = {
        id: county.id,
        name: county.name,
        state,
        lat: county.lat,
        lon: county.lon,
        miles: edge.miles,
        toward: toward(lat, lon, edge.at[1], edge.at[0]),
      };
    }
  }
  return best;
}

/** The state a point is in (by its counties), or null. */
export async function stateAtPoint(lat: number, lon: number, states: StateInfo[]): Promise<string | null> {
  const near = states.filter((s) => lon >= s.w && lon <= s.e && lat >= s.s && lat <= s.n);
  for (const state of near) {
    const rows = (await loadCounties(state.abbr)) as CountyRec[];
    if (countyContaining(lat, lon, rows)) return state.abbr;
  }
  return null;
}

/** The county a point is in, and its state. */
export async function countyAtPoint(lat: number, lon: number, states: StateInfo[]): Promise<{ id: string; name: string; state: string } | null> {
  for (const state of states.filter((s) => lon >= s.w && lon <= s.e && lat >= s.s && lat <= s.n)) {
    const hit = countyContaining(lat, lon, (await loadCounties(state.abbr)) as CountyRec[]);
    if (hit) return { id: hit.id, name: hit.name, state: state.abbr };
  }
  return null;
}

/** `from`: the state you're in now (another one than `state` at a state line). */
export type CountyQuestion = { id: string; name: string; state: string; from: string; choices: string[] };

/**
 * Name that county: the county about a mile and a half ahead, if it isn't
 * the one you're in, with two other counties from nearby as wrong answers.
 */
export async function countyAhead(lat: number, lon: number, heading: number, states: StateInfo[]): Promise<CountyQuestion | null> {
  const rad = (heading * Math.PI) / 180;
  const near = states.filter((s) => lon >= s.w - 0.6 && lon <= s.e + 0.6 && lat >= s.s - 0.6 && lat <= s.n + 0.6);
  const lists = await Promise.all(near.map(async (state) => ({ state: state.abbr, rows: (await loadCounties(state.abbr)) as CountyRec[] })));
  const at = (aLat: number, aLon: number) => {
    for (const { state, rows } of lists) {
      const hit = countyContaining(aLat, aLon, rows);
      if (hit) return { county: hit, state };
    }
    return null;
  };
  const now = at(lat, lon);
  if (!now) return null;
  const here = now.county;
  // The first different county within about two miles (looked for every half mile, so a fix can't step over it).
  let ahead: { county: CountyRec; state: string } | null = null;
  for (const miles of [0.5, 1, 1.5, 2]) {
    const hit = at(lat + (miles * Math.cos(rad)) / 69, lon + (miles * Math.sin(rad)) / (69 * Math.cos((lat * Math.PI) / 180)));
    if (hit && hit.county.id !== here.id) {
      ahead = hit;
      break;
    }
  }
  if (!ahead) return null;
  const { county, state } = ahead;
  const pool = (lists.find((l) => l.state === state)?.rows ?? [])
    .filter((c) => c.id !== county.id && c.name !== county.name)
    .map((c) => ({ c, d: Math.hypot(c.lon - county.lon, c.lat - county.lat) }))
    .sort((a, b) => a.d - b.d)
    .slice(1, 9)
    .map((row) => row.c.name);
  const decoys: string[] = [];
  for (const name of pool) if (decoys.length < 2 && !decoys.includes(name)) decoys.splice(Math.floor(Math.random() * (decoys.length + 1)), 0, name);
  if (decoys.length < 2) return null;
  const choices = [...decoys];
  choices.splice(Math.floor(Math.random() * 3), 0, county.name);
  return { id: county.id, name: county.name, state, from: now.state, choices };
}
