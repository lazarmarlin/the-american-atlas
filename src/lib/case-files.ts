/**
 * Case files: for each cryptid, five pieces of evidence. Close the case with all five for its
 * full file (origin, first report, where it's told) and a plaque in your display case.
 *  - a sighting (you caught one)
 *  - its tracks (you followed them in the camera)
 *  - trail cam footage of it
 *  - a clear photo
 *  - a specimen jar (the Shelf)
 * Tracks and trail cam footage live on the phone; the server checks the rest when you close it.
 */
import type { Specimen } from "@/lib/cryptids";

export type Evidence = "sighting" | "tracks" | "trailcam" | "photo" | "jar";
export const EVIDENCE: { id: Evidence; name: string; how: string }[] = [
  { id: "sighting", name: "A sighting", how: "Catch one." },
  { id: "tracks", name: "Its tracks", how: "Follow its tracks in the camera." },
  { id: "trailcam", name: "Trail cam footage", how: "Catch it on one of your trail cams." },
  { id: "photo", name: "A clear photo", how: "Get a clear shot of it." },
  { id: "jar", name: "A specimen jar", how: "Find a specimen of it (the Shelf)." },
];

const TRACKS_KEY = "hunt-tracks-seen";

export function tracksSeen(): Set<string> {
  try {
    return new Set(JSON.parse(localStorage.getItem(TRACKS_KEY) ?? "[]") as string[]);
  } catch {
    return new Set();
  }
}

/** The camera showed its tracks and you followed them. */
export function logTracks(kind: string) {
  try {
    const seen = tracksSeen();
    if (seen.has(kind)) return;
    seen.add(kind);
    localStorage.setItem(TRACKS_KEY, JSON.stringify([...seen]));
  } catch {
    /* not kept */
  }
}

/** What evidence you have for a creature. */
export async function evidenceFor(kind: string, mine: Specimen[], jars: Set<string>): Promise<Set<Evidence>> {
  const have = new Set<Evidence>();
  // What the app shows you (lab catches only show in the test app, and count there).
  const caught = mine.filter((s) => s.kind === kind);
  if (caught.length) have.add("sighting");
  if (tracksSeen().has(kind)) have.add("tracks");
  if (jars.has(kind)) have.add("jar");
  const { loadCams } = await import("@/lib/trail-cams");
  const cams = await loadCams().catch(() => null);
  if (cams?.cams.some((c) => c.sightings.some((s) => s.kind === kind && s.at <= Date.now()))) have.add("trailcam");
  const { getHuntPhoto } = await import("@/lib/hunt-photos");
  for (const s of caught) {
    const p = await getHuntPhoto(s.id);
    if (p?.clear) {
      have.add("photo");
      break;
    }
  }
  return have;
}
