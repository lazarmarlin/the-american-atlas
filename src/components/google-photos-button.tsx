import { useEffect, useRef, useState } from "react";
import { nativeApp, NATIVE_SCHEME } from "@/lib/native";
import {
  checkGooglePick,
  connectGooglePhotos,
  disconnectGooglePhotos,
  endGooglePick,
  googlePhotoData,
  googlePhotosStatus,
  startGooglePick,
  type GooglePhotosStatus,
  type PickedPhoto,
} from "@/lib/google-photos";

export type GooglePicked = { files: File[]; photos: PickedPhoto[]; videos: number };

const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));

function toFile(photo: PickedPhoto, data: string, mime: string) {
  const raw = atob(data);
  const bytes = new Uint8Array(raw.length);
  for (let i = 0; i < raw.length; i++) bytes[i] = raw.charCodeAt(i);
  const name = /\.(jpe?g|png|webp|heic|gif)$/i.test(photo.name) ? photo.name : `${photo.name}.jpg`;
  return new File([bytes], name, { type: mime, lastModified: photo.takenAt ?? Date.now() });
}

/** Opens a page: the system browser on the phone, a new tab on the web (opened before the address is known, so it isn't blocked). */
async function openPage(getUrl: () => Promise<string>) {
  if (nativeApp) {
    const url = await getUrl();
    const { Browser } = await import("@capacitor/browser");
    await Browser.open({ url });
    return null;
  }
  const tab = window.open("about:blank", "_blank");
  try {
    const url = await getUrl();
    if (tab) tab.location.href = url;
    else window.location.assign(url);
  } catch (err) {
    tab?.close();
    throw err;
  }
  return tab;
}

/** "Add from Google Photos": connect once, pick in Google's own picker, and hand the picked photos back as files. */
export function GooglePhotosButton({ busy, onPicked, onNote }: { busy: boolean; onPicked: (picked: GooglePicked) => void; onNote: (note: string | null) => void }) {
  const [status, setStatus] = useState<GooglePhotosStatus | null>(null);
  const [working, setWorking] = useState<null | "connecting" | "picking" | "fetching">(null);
  const alive = useRef(true);
  const cancel = useRef(false);
  const pickAfterConnect = useRef(false);

  const refresh = async () => {
    const next = await googlePhotosStatus().catch(() => null);
    if (alive.current) setStatus(next);
    return next;
  };

  useEffect(() => {
    alive.current = true;
    void refresh();
    return () => {
      alive.current = false;
      cancel.current = true;
    };
  }, []);

  // Back from connecting: the phone app is reopened by its link; on the web, the tab says so (or you just come back).
  useEffect(() => {
    if (working !== "connecting") return;
    const done = async () => {
      const next = await refresh();
      if (!alive.current || !next?.connected) return;
      setWorking(null);
      onNote(null);
      if (pickAfterConnect.current) {
        pickAfterConnect.current = false;
        void pick();
      }
    };
    const onMessage = (event: MessageEvent) => {
      if ((event.data as { atlas?: string } | null)?.atlas === "google-photos") void done();
    };
    const onVisible = () => document.visibilityState === "visible" && void done();
    window.addEventListener("message", onMessage);
    document.addEventListener("visibilitychange", onVisible);
    window.addEventListener("focus", onVisible);
    const timer = setInterval(() => void done(), 4000);
    const handles: { remove: () => Promise<void> }[] = [];
    if (nativeApp) {
      void import("@capacitor/app").then(({ App }) =>
        App.addListener("appUrlOpen", ({ url }) => {
          if (!url.startsWith(`${NATIVE_SCHEME}://auth/google-photos`)) return;
          void import("@capacitor/browser").then(({ Browser }) => Browser.close().catch(() => undefined));
          if (/ok=1/.test(url)) void done();
          else {
            setWorking(null);
            onNote("Google Photos wasn't connected.");
          }
        }).then((h) => handles.push(h)),
      );
    }
    // Give up waiting after 10 minutes.
    const stop = setTimeout(() => alive.current && setWorking(null), 600_000);
    return () => {
      window.removeEventListener("message", onMessage);
      document.removeEventListener("visibilitychange", onVisible);
      window.removeEventListener("focus", onVisible);
      clearInterval(timer);
      clearTimeout(stop);
      for (const h of handles) void h.remove();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [working]);

  async function connect() {
    onNote("Allow The American Atlas to open your Google Photos, then come back here.");
    setWorking("connecting");
    pickAfterConnect.current = true;
    try {
      await openPage(async () => (await connectGooglePhotos({ data: { native: nativeApp } })).url);
    } catch (err) {
      setWorking(null);
      onNote(err instanceof Error ? err.message : "Couldn't open Google.");
    }
  }

  async function pick() {
    cancel.current = false;
    setWorking("picking");
    onNote("Pick photos in Google Photos (up to 40), then tap Done there.");
    let sessionId: string | null = null;
    try {
      let pollMs = 4000;
      let expiresAt = Date.now() + 30 * 60_000;
      await openPage(async () => {
        const session = await startGooglePick();
        sessionId = session.id;
        pollMs = session.pollMs;
        expiresAt = session.expiresAt;
        // On the web the picker closes itself when you're done.
        return nativeApp ? session.pickerUri : `${session.pickerUri.replace(/\/+$/, "")}/autoclose`;
      });
      let state = null;
      while (!cancel.current && Date.now() < expiresAt) {
        await wait(pollMs);
        if (cancel.current) break;
        state = await checkGooglePick({ data: sessionId! });
        if (state.done) break;
      }
      if (nativeApp) void import("@capacitor/browser").then(({ Browser }) => Browser.close().catch(() => undefined));
      if (!state?.done) {
        onNote(cancel.current ? null : "Nothing was picked.");
        return;
      }
      if (!state.photos.length) {
        onNote(state.videos ? "Only videos were picked: the map takes photos." : "Nothing was picked.");
        return;
      }
      setWorking("fetching");
      const files: File[] = [];
      const photos: PickedPhoto[] = [];
      let failed = 0;
      for (const [i, photo] of state.photos.entries()) {
        if (cancel.current) return;
        onNote(`Bringing in your photos… ${i + 1} of ${state.photos.length}`);
        try {
          const got = await googlePhotoData({ data: { baseUrl: photo.baseUrl } });
          files.push(toFile(photo, got.data, got.mime));
          photos.push(photo);
        } catch {
          failed += 1;
        }
      }
      onNote(failed ? `${failed} couldn't be fetched.` : null);
      if (files.length) onPicked({ files, photos, videos: state.videos });
    } catch (err) {
      const text = err instanceof Error ? err.message : "Couldn't open Google Photos.";
      onNote(text);
      if (/connect/i.test(text)) void refresh();
    } finally {
      if (sessionId) void endGooglePick({ data: sessionId }).catch(() => undefined);
      if (alive.current) setWorking(null);
    }
  }

  async function disconnect() {
    await disconnectGooglePhotos().catch(() => undefined);
    await refresh();
    onNote("Google Photos disconnected.");
  }

  if (!status?.ready) return null;
  const label =
    working === "connecting"
      ? "Waiting for Google…"
      : working === "picking"
        ? "Waiting for your picks…"
        : working === "fetching"
          ? "Bringing in your photos…"
          : "Add from Google Photos";
  return (
    <div className="mt-2">
      <button
        type="button"
        disabled={busy || Boolean(working)}
        onClick={() => void (status.connected ? pick() : connect())}
        className="flex h-11 w-full items-center justify-center gap-2 rounded-lg border border-line text-sm disabled:text-faint"
      >
        <GoogleMark />
        {label}
      </button>
      {working === "picking" || working === "connecting" ? (
        <button
          type="button"
          onClick={() => {
            cancel.current = true;
            pickAfterConnect.current = false;
            setWorking(null);
            onNote(null);
          }}
          className="mt-1 h-9 w-full text-xs text-muted underline"
        >
          Stop waiting
        </button>
      ) : null}
      {status.connected && !working ? (
        <p className="mt-1 text-xs text-faint">
          Google doesn't share where photos were taken, so ones taken while you were recording a trail or trip are placed from your route; you place the rest.{" "}
          <button type="button" onClick={() => void disconnect()} className="underline">
            Disconnect
          </button>
        </p>
      ) : null}
    </div>
  );
}

function GoogleMark() {
  // A neutral pinwheel, not Google's logo.
  return (
    <svg viewBox="0 0 20 20" className="size-4" aria-hidden="true">
      <circle cx="10" cy="10" r="8" fill="none" stroke="currentColor" strokeWidth="1.6" />
      <path d="M10 2v8h8" fill="none" stroke="currentColor" strokeWidth="1.6" />
    </svg>
  );
}
