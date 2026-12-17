/**
 * Where you were when a photo was taken, from your own trail: for photos that come without a
 * location (Google Photos strips it from the copies it hands to apps). The nearest point on any
 * of your trails within 20 minutes of the photo's time; if two points either side are close in
 * time, the spot between them.
 */
export type TrailPoint = { lat: number; lon: number; t: number };

export const TRAIL_MATCH_MS = 20 * 60_000;

/** Track points stored as [lon, lat, t]; t in milliseconds (seconds are taken too). */
export function fromTrack(points: unknown): TrailPoint[] {
  if (!Array.isArray(points)) return [];
  const out: TrailPoint[] = [];
  for (const p of points) {
    if (!Array.isArray(p) || p.length < 3) continue;
    const [lon, lat, raw] = p.map(Number);
    if (!Number.isFinite(lat) || !Number.isFinite(lon) || !Number.isFinite(raw)) continue;
    out.push({ lat, lon, t: raw < 1e12 ? raw * 1000 : raw });
  }
  return out;
}

/** The spot at `t`, or null when no trail was recording within `within` of it. */
export function spotAt(trails: TrailPoint[][], t: number, within = TRAIL_MATCH_MS): { lat: number; lon: number; off: number } | null {
  let before: TrailPoint | null = null;
  let after: TrailPoint | null = null;
  for (const trail of trails) {
    for (const p of trail) {
      if (p.t <= t && (!before || p.t > before.t)) before = p;
      if (p.t >= t && (!after || p.t < after.t)) after = p;
    }
  }
  const gapBefore = before ? t - before.t : Infinity;
  const gapAfter = after ? after.t - t : Infinity;
  if (Math.min(gapBefore, gapAfter) > within) return null;
  // Both sides near: the spot between them, as far along as the time is.
  if (before && after && gapBefore <= within && gapAfter <= within && after.t > before.t) {
    const f = (t - before.t) / (after.t - before.t);
    return { lat: before.lat + (after.lat - before.lat) * f, lon: before.lon + (after.lon - before.lon) * f, off: 0 };
  }
  const p = gapBefore <= gapAfter ? before! : after!;
  return { lat: p.lat, lon: p.lon, off: Math.min(gapBefore, gapAfter) };
}
