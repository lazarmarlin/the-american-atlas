/**
 * Keeps the screen on during a long job (an import or export of a big backup), so the phone doesn't
 * sleep and stop it. Where the browser can't (no Wake Lock), nothing happens. Call the result to let go.
 */
export function keepAwake(): () => void {
  let lock: { release: () => Promise<void> } | null = null;
  let done = false;
  const nav = typeof navigator !== "undefined" ? (navigator as Navigator & { wakeLock?: { request: (t: "screen") => Promise<{ release: () => Promise<void> }> } }) : null;
  const take = () => {
    if (done || !nav?.wakeLock || document.visibilityState !== "visible") return;
    nav.wakeLock
      .request("screen")
      .then((l) => {
        if (done) void l.release();
        else lock = l;
      })
      .catch(() => undefined);
  };
  // The lock goes when the app's in the background: taken again on coming back.
  const back = () => take();
  take();
  if (typeof document !== "undefined") document.addEventListener("visibilitychange", back);
  return () => {
    done = true;
    if (typeof document !== "undefined") document.removeEventListener("visibilitychange", back);
    void lock?.release().catch(() => undefined);
    lock = null;
  };
}
