// A Haunt from where you really are: the nearest Hunt spot within about a third of a mile (from the
// phone's last known location, without asking for it again) becomes the middle Haunt of a game
// against the computer, named for the real place.
import { huntTile, type HuntKind } from "@/lib/cryptids";
import { lastKnownFix, milesBetween } from "@/lib/nearby";
import { tileQuietly } from "@/lib/hunt-tiles";

export type LocalHaunt = { kind: HuntKind; name: string };

export async function localHaunt(): Promise<LocalHaunt | null> {
  const fix = lastKnownFix();
  if (!fix || (fix.t && Date.now() - fix.t > 3 * 3600_000)) return null;
  const tile = await tileQuietly(huntTile(fix.lat, fix.lon)).catch(() => null);
  if (!tile) return null;
  let best: { kind: HuntKind; name: string; miles: number } | null = null;
  for (const [, kind, name, lat, lon] of tile.spots) {
    const miles = milesBetween(fix.lat, fix.lon, lat, lon);
    if (miles <= 0.35 && (!best || miles < best.miles)) best = { kind, name, miles };
  }
  return best ? { kind: best.kind, name: best.name } : null;
}
