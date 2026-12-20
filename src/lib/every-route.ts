/**
 * Every ___ in ___ (board-every.tsx): put every place of a kind in a state in one driving order, from
 * where you are, and work out the drive by road and the days it takes.
 *
 * The order: start at the stop nearest you (or at one end of the state, without a location), then
 * always the nearest stop not yet visited, then untangle it (2-opt: reverse any stretch that makes the
 * total shorter) so it doesn't cross itself or double back. The road: OSRM's public router, a stretch
 * of stops at a time; without it, straight lines and a guess at the time (and the board says so).
 */
import { milesBetween, type LatLon } from "@/lib/board-places";

export type Stop = { id: string; name: string; state: string; category: string; lat: number; lon: number };
/** The drive to a stop from the one before (or from your start): miles and minutes. */
export type Leg = { miles: number; minutes: number };

/** The visiting order (indexes into `stops`), starting from `from` if given. */
export function orderStops(stops: Stop[], from: LatLon | null): number[] {
  const n = stops.length;
  if (n <= 1) return stops.map((_, i) => i);
  const d = (i: number, j: number) => milesBetween(stops[i]!, stops[j]!);
  // Where to begin: the stop nearest you, or (no location) the stop farthest from the middle: an end.
  let first = 0;
  if (from) {
    let best = Infinity;
    stops.forEach((s, i) => {
      const m = milesBetween(from, s);
      if (m < best) [best, first] = [m, i];
    });
  } else {
    const mid = { lat: stops.reduce((a, s) => a + s.lat, 0) / n, lon: stops.reduce((a, s) => a + s.lon, 0) / n };
    let far = -1;
    stops.forEach((s, i) => {
      const m = milesBetween(mid, s);
      if (m > far) [far, first] = [m, i];
    });
  }
  // Nearest stop not yet visited, each time.
  const left = new Set(stops.map((_, i) => i));
  const order = [first];
  left.delete(first);
  while (left.size) {
    const at = order[order.length - 1]!;
    let next = -1;
    let best = Infinity;
    for (const j of left) {
      const m = d(at, j);
      if (m < best) [best, next] = [m, j];
    }
    order.push(next);
    left.delete(next);
  }
  // Untangle (2-opt) with the start fixed; the trip ends wherever it ends.
  const dist = (a: number, b: number) => d(order[a]!, order[b]!);
  let better = true;
  for (let pass = 0; better && pass < 40; pass++) {
    better = false;
    for (let i = 1; i < n - 1; i++) {
      for (let k = i + 1; k < n; k++) {
        const before = dist(i - 1, i) + (k + 1 < n ? dist(k, k + 1) : 0);
        const after = dist(i - 1, k) + (k + 1 < n ? dist(i, k + 1) : 0);
        if (after < before - 1e-6) {
          order.splice(i, k - i + 1, ...order.slice(i, k + 1).reverse());
          better = true;
        }
      }
    }
  }
  return order;
}

export type Routed = { legs: Leg[]; line: LatLon[]; roads: boolean };
const CHUNK = 24;

/**
 * The drive through the stops in order (from `from` first, if given): each leg's miles and minutes and
 * the road's line. Asks the router a stretch of stops at a time; `onProgress` gets (done, of).
 */
export async function routeStops(points: LatLon[], onProgress?: (done: number, of: number) => void, signal?: AbortSignal): Promise<Routed> {
  const legs: Leg[] = [];
  const line: LatLon[] = [];
  let roads = true;
  const chunks: LatLon[][] = [];
  for (let i = 0; i < points.length - 1; i += CHUNK - 1) chunks.push(points.slice(i, i + CHUNK));
  for (let c = 0; c < chunks.length; c++) {
    if (signal?.aborted) throw new Error("stopped");
    const part = chunks[c]!;
    let got: { legs: Leg[]; line: LatLon[] } | null = null;
    if (roads) {
      try {
        const coords = part.map((p) => `${p.lon.toFixed(5)},${p.lat.toFixed(5)}`).join(";");
        const res = await fetch(`https://router.project-osrm.org/route/v1/driving/${coords}?overview=simplified&geometries=geojson`, { signal: signal ?? AbortSignal.timeout(25_000) });
        if (!res.ok) throw new Error(`router ${res.status}`);
        const body = (await res.json()) as { code?: string; routes?: { legs: { distance: number; duration: number }[]; geometry: { coordinates: [number, number][] } }[] };
        const r = body.routes?.[0];
        if (body.code !== "Ok" || !r) throw new Error("no route");
        got = {
          legs: r.legs.map((l) => ({ miles: l.distance / 1609.344, minutes: l.duration / 60 })),
          line: r.geometry.coordinates.map(([lon, lat]) => ({ lat, lon })),
        };
      } catch {
        // Can't reach the router (or it has no road): straight lines from here on.
        roads = false;
      }
      // The public router asks for no more than a request a second.
      if (c < chunks.length - 1) await new Promise((r) => setTimeout(r, 1100));
    }
    if (!got) {
      got = { legs: [], line: [...part] };
      for (let i = 1; i < part.length; i++) {
        // Roads wind: about 1.3 times the straight line, at about 45 mph.
        const miles = milesBetween(part[i - 1]!, part[i]!) * 1.3;
        got.legs.push({ miles, minutes: (miles / 45) * 60 });
      }
    }
    legs.push(...got.legs);
    line.push(...(line.length ? got.line.slice(1) : got.line));
    onProgress?.(c + 1, chunks.length);
  }
  return { legs, line, roads };
}

/**
 * Split the trip into days: `hours` behind the wheel a day plus `stopMin` minutes at each stop.
 * Returns each stop's day (1-based), in order. A long leg that doesn't fit still goes on a day by itself.
 */
export function planDays(legs: Leg[], hours: number, stopMin: number): number[] {
  const budget = hours * 60;
  const days: number[] = [];
  let day = 1;
  let used = 0;
  for (const leg of legs) {
    const need = leg.minutes + stopMin;
    if (used > 0 && used + need > budget + stopMin) {
      day++;
      used = 0;
    }
    used += need;
    days.push(day);
  }
  return days;
}

/** Google Maps directions through stops (it takes a start, an end and up to 9 stops between). */
export function mapsLinks(points: (LatLon & { name?: string })[]): string[] {
  const out: string[] = [];
  const fmt = (p: LatLon) => `${p.lat.toFixed(5)},${p.lon.toFixed(5)}`;
  for (let i = 0; i < points.length - 1; i += 10) {
    const part = points.slice(i, i + 11);
    const origin = part[0]!;
    const dest = part[part.length - 1]!;
    const via = part.slice(1, -1).map(fmt).join("|");
    out.push(`https://www.google.com/maps/dir/?api=1&origin=${fmt(origin)}&destination=${fmt(dest)}&travelmode=driving${via ? `&waypoints=${encodeURIComponent(via)}` : ""}`);
  }
  return out;
}

export function hoursWords(minutes: number) {
  const h = Math.floor(minutes / 60);
  const m = Math.round(minutes % 60);
  return h ? `${h} h${m ? ` ${m} min` : ""}` : `${m} min`;
}
