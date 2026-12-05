/**
 * Shared to the app from Android's share menu (ShareInPlugin.java): a link (an Instagram post, a
 * YouTube video), some text, or photos. atlas-app.tsx asks which chat they go to.
 */
import { registerPlugin } from "@capacitor/core";
import { nativeApp } from "@/lib/native";

export type Shared = { text?: string; subject?: string; images?: string[] };
type ShareInNative = {
  take: () => Promise<Shared>;
  addListener: (event: "shared", fn: (got: Shared) => void) => Promise<{ remove: () => Promise<void> }>;
};

const has = (got: Shared | null | undefined): got is Shared => Boolean(got && (got.text?.trim() || got.images?.length));

/**
 * What a share should say in the chat: the text, with the subject in front when it isn't already
 * in it (some apps put the title there and only the link in the text).
 */
export function sharedText(got: Shared) {
  const text = (got.text ?? "").trim();
  const subject = (got.subject ?? "").trim();
  if (!subject || text.includes(subject) || /^https?:\/\/\S+$/.test(subject)) return text;
  return text ? `${subject}\n${text}` : subject;
}

/** Calls `fn` with each share: one waiting from when the app was opened by it, and any later ones. */
export function watchShares(fn: (got: Shared) => void): () => void {
  // For browser tests in development: pretend something was shared.
  if (import.meta.env?.DEV && typeof window !== "undefined") (window as Window & { __shareIn?: (got: Shared) => void }).__shareIn = (got) => has(got) && fn(got);
  if (!nativeApp) return () => {};
  const ShareIn = registerPlugin<ShareInNative>("ShareIn");
  let stop: (() => void) | null = null;
  let dead = false;
  void ShareIn.take()
    .then((got) => {
      if (!dead && has(got)) fn(got);
    })
    .catch(() => undefined);
  void ShareIn.addListener("shared", (got) => {
    if (has(got)) fn(got);
  })
    .then((handle) => {
      if (dead) void handle.remove();
      else stop = () => void handle.remove();
    })
    .catch(() => undefined);
  return () => {
    dead = true;
    stop?.();
  };
}
