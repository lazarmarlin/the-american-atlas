/**
 * The phone's copy of live content (content.ts): kept on the phone (so it's there offline and the
 * moment the app opens), checked with the server when the app opens, every half hour, and whenever
 * the app comes back to the front. New content goes straight into the game; nobody has to update.
 */
import { create } from "zustand";
import { applyLive, type LiveBundle } from "@/lib/content";
import { kvStore } from "@/lib/idb-kv";

const store = kvStore("live-content");
const EVERY_MS = 30 * 60_000;
/** Bumps when new content arrives, so screens that show it can redraw. */
export const useLiveContent = create<{ v: number; checked: number }>(() => ({ v: 0, checked: 0 }));

let started = false;
let busy = false;

async function check() {
  if (busy) return;
  busy = true;
  try {
    const { liveContent, fromWire } = await import("@/lib/content-api");
    const res = await liveContent({ data: { v: useLiveContent.getState().v } });
    if ("same" in res) {
      useLiveContent.setState({ checked: Date.now() });
      return;
    }
    const bundle = fromWire(res);
    applyLive(bundle);
    // A live story's chapters get their notifications too.
    void import("@/lib/story-alerts").then(({ scheduleStoryAlerts }) => scheduleStoryAlerts()).catch(() => {});
    useLiveContent.setState({ v: bundle.v, checked: Date.now() });
    await store.put("bundle", bundle).catch(() => {});
  } catch {
    // Offline or signed out: what's kept stays in use.
  } finally {
    busy = false;
  }
}

/** Once, when the app opens: the kept copy now, then the server's. */
export async function startLiveContent() {
  if (started || typeof window === "undefined") return;
  started = true;
  const kept = await store.get<LiveBundle>("bundle").catch(() => undefined);
  if (kept?.v) {
    applyLive(kept);
    useLiveContent.setState({ v: kept.v });
  }
  void check();
  window.setInterval(() => void check(), EVERY_MS);
  document.addEventListener("visibilitychange", () => {
    if (document.visibilityState === "visible" && Date.now() - useLiveContent.getState().checked > 5 * 60_000) void check();
  });
}

/** Check now (after publishing from the admin screen). */
export const checkLiveContent = () => check();
