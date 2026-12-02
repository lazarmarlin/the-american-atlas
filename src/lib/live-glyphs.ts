/**
 * Pictures that weren't in this build of the app: new art put on Cloudflare since (live content,
 * content.ts). The phone learns their names and versions from the server, downloads each one the
 * first time it's shown, and keeps it (IndexedDB), so it's there offline after that.
 */
import { create } from "zustand";
import { GLYPH_NAMES } from "@/lib/glyph-names";
import { kvStore } from "@/lib/idb-kv";

type State = {
  /** name → version (a content hash), for the live pictures the server has. */
  live: Record<string, string>;
  /** name → a URL to show (an object URL of the kept copy), and which version it is. */
  urls: Record<string, { v: string; url: string }>;
  /** Published from the app: shown instead of the app's own copy. */
  replace: Record<string, true>;
};
export const useLiveGlyphs = create<State>(() => ({ live: {}, urls: {}, replace: {} }));

export function setLiveGlyphs(live: Record<string, string>, replace: string[] = []) {
  useLiveGlyphs.setState({ live, replace: Object.fromEntries(replace.map((n) => [n, true as const])) });
}
/** Whether to show the app's own copy (it has one, and it hasn't been replaced). */
const bundled = (name: string) => GLYPH_NAMES.has(name) && !useLiveGlyphs.getState().replace[name];

/** Whether there's a picture for this name: in the app, or live. */
export const hasGlyph = (name: string | null | undefined) => Boolean(name && (GLYPH_NAMES.has(name) || useLiveGlyphs.getState().live[name]));

/** Where to load a picture from now (null: not yet, or none). Asks for a live one the first time. */
export function glyphSrc(name: string): string | null {
  if (bundled(name)) return `/hunt-glyphs/${name}.webp`;
  const { live, urls } = useLiveGlyphs.getState();
  if (!live[name]) return GLYPH_NAMES.has(name) ? `/hunt-glyphs/${name}.webp` : null;
  if (urls[name]?.v === live[name]) return urls[name]!.url;
  want(name);
  return GLYPH_NAMES.has(name) ? `/hunt-glyphs/${name}.webp` : null;
}

const store = kvStore("live-glyphs");
const asked = new Set<string>();
let queue: string[] = [];
let timer: ReturnType<typeof setTimeout> | null = null;

function want(name: string) {
  const key = `${name}.${useLiveGlyphs.getState().live[name]}`;
  if (typeof window === "undefined" || asked.has(key)) return;
  asked.add(key);
  queue.push(name);
  timer ??= setTimeout(() => void fetchQueued(), 30);
}

async function fetchQueued() {
  timer = null;
  const names = queue;
  queue = [];
  const { live } = useLiveGlyphs.getState();
  const missing: string[] = [];
  // Kept copies first.
  for (const name of names) {
    const v = live[name];
    const kept = v ? await store.get<Blob>(`${name}.${v}`).catch(() => null) : null;
    if (kept) show(name, v!, kept);
    else missing.push(name);
  }
  if (!missing.length) return;
  try {
    const { liveImageLinks } = await import("@/lib/content-api");
    const links = await liveImageLinks({ data: { names: missing } });
    await Promise.all(
      Object.entries(links).map(async ([name, { v, url }]) => {
        const res = await fetch(url);
        if (!res.ok) throw new Error(String(res.status));
        const blob = await res.blob();
        await store.put(`${name}.${v}`, blob).catch(() => {});
        show(name, v, blob);
      }),
    );
  } catch {
    // Try again next time it's shown.
    for (const n of missing) asked.delete(`${n}.${live[n]}`);
  }
}

function show(name: string, v: string, blob: Blob) {
  const url = URL.createObjectURL(blob);
  useLiveGlyphs.setState((s) => ({ urls: { ...s.urls, [name]: { v, url } } }));
}

/** A picture's URL, updating when a live one arrives. */
export function useGlyphSrc(name: string | null | undefined): string | null {
  const live = useLiveGlyphs((s) => (name ? s.live[name] : undefined));
  const kept = useLiveGlyphs((s) => (name ? s.urls[name] : undefined));
  const url = kept && kept.v === live ? kept.url : undefined;
  const replaced = useLiveGlyphs((s) => Boolean(name && s.replace[name]));
  if (!name) return null;
  if (GLYPH_NAMES.has(name) && !replaced) return `/hunt-glyphs/${name}.webp`;
  if (url) return url;
  if (live) want(name);
  // Until a replacement arrives, the app's own copy.
  return GLYPH_NAMES.has(name) ? `/hunt-glyphs/${name}.webp` : null;
}
