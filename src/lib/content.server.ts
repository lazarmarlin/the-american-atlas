/**
 * The server's side of live content (content.ts): reading and writing the manifest and packs on R2,
 * and keeping the latest applied, so server functions that need it (stories, trophies, Critter
 * accounts) see what the phones see. Re-read at most every couple of minutes.
 */
import { applyLive, MANIFEST_KEY, packKey, PACK_KINDS, type LiveBundle, type Manifest } from "@/lib/content";

const FRESH_MS = 2 * 60_000;
// On globalThis: in development a module can load twice, and a publish must clear the copy that's read.
const g = globalThis as { __liveContent?: { bodies: Map<string, unknown>; cached: { at: number; bundle: LiveBundle } | null; loading: Promise<LiveBundle> | null; gen: number } };
/** gen goes up with every write, so a read that started before it isn't kept. */
const live = (g.__liveContent ??= { bodies: new Map(), cached: null, loading: null, gen: 0 });
live.gen ??= 0;
const bodies = live.bodies;

const EMPTY: LiveBundle = { v: 0, packs: [], images: {} };

export async function readManifest(): Promise<Manifest> {
  const { filesOn, readText } = await import("@/lib/files.server");
  if (!filesOn()) return { v: 0, packs: [], images: {} };
  const text = await readText(MANIFEST_KEY);
  if (!text) return { v: 0, packs: [], images: {} };
  try {
    const m = JSON.parse(text) as Manifest;
    return { v: Number(m.v) || 0, packs: Array.isArray(m.packs) ? m.packs.filter((p) => (PACK_KINDS as readonly string[]).includes(p.kind)) : [], images: m.images && typeof m.images === "object" ? m.images : {} };
  } catch {
    return { v: 0, packs: [], images: {} };
  }
}

export async function writeManifest(m: Manifest) {
  const { writeText } = await import("@/lib/files.server");
  await writeText(MANIFEST_KEY, JSON.stringify(m));
  live.cached = null;
  live.gen++;
}

async function build(): Promise<LiveBundle> {
  const m = await readManifest();
  const { readText } = await import("@/lib/files.server");
  const packs: LiveBundle["packs"] = [];
  for (const p of m.packs) {
    if (!bodies.has(p.h)) {
      const text = await readText(packKey(p.h)).catch(() => null);
      if (!text) continue;
      try {
        bodies.set(p.h, JSON.parse(text));
      } catch {
        continue;
      }
    }
    packs.push({ id: p.id, kind: p.kind, body: bodies.get(p.h) });
  }
  const images: Record<string, string> = {};
  const replace: string[] = [];
  for (const [name, { h, src }] of Object.entries(m.images)) {
    images[name] = h;
    if (src === "admin") replace.push(name);
  }
  return { v: m.v, packs, images, replace };
}

/** The live content (cached a couple of minutes), applied to the server's copy of the game. */
export async function liveBundle(): Promise<LiveBundle> {
  if (live.cached && Date.now() - live.cached.at < FRESH_MS) {
    applyLive(live.cached.bundle);
    return live.cached.bundle;
  }
  const gen = live.gen;
  live.loading ??= build()
    .catch(() => live.cached?.bundle ?? EMPTY)
    .then((bundle) => {
      if (live.gen === gen) live.cached = { at: Date.now(), bundle };
      return bundle;
    })
    .finally(() => {
      live.loading = null;
    });
  const bundle = await live.loading;
  // Written to while it was being read: read it again.
  if (live.gen !== gen) return liveBundle();
  applyLive(bundle);
  return bundle;
}

/** Before anything that depends on live content (a story, a trophy, a Critter account). Never throws. */
export async function ensureLive() {
  await liveBundle().catch(() => undefined);
}
