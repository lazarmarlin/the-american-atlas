/**
 * GIFs in chats (gifs.ts): the picker (GIPHY's trending ones, or search), a GIF in the chat, and a GIF
 * played across the chat's background like a sky reaction.
 *
 * In the picker, tap a GIF and choose: send it as a message, or play it in the background, which plays
 * it behind the chat for everyone there (and for whoever opens the chat later) and leaves the GIF in the
 * chat with a play button to show it again.
 */
import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { Play, Search, X } from "lucide-react";
import { readGif, searchGifs, type Gif } from "@/lib/gifs";
import { useBackClose } from "@/lib/sheet-back";

/** Play a GIF across the chat's background (friend-chat.tsx listens). */
export const GIF_BACKDROP_EVENT = "gif-backdrop";
export function playGifBackdrop(v: string, s: string, fit = false) {
  window.dispatchEvent(new CustomEvent(GIF_BACKDROP_EVENT, { detail: { v, s, fit } }));
}

// How a background GIF plays: filling the chat (cropped to its shape), or whole and as wide as the
// chat. The last choice is kept on this phone.
const FIT_KEY = "gif-backdrop-fit";
function savedFit() {
  try {
    return localStorage.getItem(FIT_KEY) !== "fill";
  } catch {
    return true;
  }
}

/** A little chat-shaped window showing how the GIF will play behind the messages. */
function BackdropPreview({ gif, fit }: { gif: Gif; fit: boolean }) {
  return (
    <div className="gif-preview" aria-label={fit ? "Preview: fits the width" : "Preview: fills the chat"}>
      <div className={"gif-preview-play" + (fit ? " gif-fit" : "")}>
        <img src={gif.s} alt="" />
      </div>
      <span className="gif-preview-msg" style={{ top: "14%", left: "8%", width: "52%" }} />
      <span className="gif-preview-msg gif-preview-mine" style={{ top: "30%", right: "8%", width: "44%" }} />
      <span className="gif-preview-msg" style={{ top: "46%", left: "8%", width: "36%" }} />
      <span className="gif-preview-bar" />
    </div>
  );
}

export function GifPicker({ onSend, onClose }: { onSend: (gif: Gif, bg: boolean, fit: boolean) => void; onClose: () => void }) {
  useBackClose(onClose);
  const [q, setQ] = useState("");
  const [gifs, setGifs] = useState<Gif[]>([]);
  const [next, setNext] = useState<number | null>(0);
  const [ready, setReady] = useState(true);
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState(false);
  const [pick, setPick] = useState<Gif | null>(null);
  const [fit, setFitState] = useState(savedFit);
  const setFit = (f: boolean) => {
    setFitState(f);
    try {
      localStorage.setItem(FIT_KEY, f ? "fit" : "fill");
    } catch {
      /* fine */
    }
  };
  const asked = useRef(0);

  const load = async (query: string, offset: number) => {
    const n = ++asked.current;
    setBusy(true);
    setErr("");
    try {
      const page = await searchGifs({ data: { q: query, offset } });
      if (n !== asked.current) return;
      setReady(page.ready);
      setGifs((g) => (offset ? [...g, ...page.gifs] : page.gifs));
      setNext(page.next);
    } catch (e) {
      if (n === asked.current) setErr(e instanceof Error ? e.message : "Couldn't load GIFs.");
    } finally {
      if (n === asked.current) setBusy(false);
    }
  };
  // Trending to start; then what you type, a moment after you stop typing.
  useEffect(() => {
    const t = window.setTimeout(() => void load(q.trim(), 0), q ? 350 : 0);
    return () => window.clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [q]);

  // Two columns, each GIF going under whichever column is shorter.
  const cols: Gif[][] = [[], []];
  const tall = [0, 0];
  for (const g of gifs) {
    const c = tall[0]! <= tall[1]! ? 0 : 1;
    cols[c]!.push(g);
    tall[c]! += g.h / g.w;
  }

  if (typeof document === "undefined") return null;
  return createPortal(
    <div className="fixed inset-0 z-[80] flex flex-col justify-end bg-black/40" onClick={onClose}>
      <section role="dialog" aria-label="GIFs" onClick={(e) => e.stopPropagation()} className="flex h-[82dvh] flex-col rounded-t-[22px] bg-surface text-ink shadow-2xl">
        <div className="flex items-center gap-2 px-3 pt-3">
          <label className="flex h-11 flex-1 items-center gap-2 rounded-full bg-elevated px-3.5">
            <Search className="size-4 text-muted" />
            <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search GIFs" aria-label="Search GIFs" enterKeyHint="search" className="min-w-0 flex-1 bg-transparent text-[16px] outline-none" />
          </label>
          <button type="button" aria-label="Close" onClick={onClose} className="grid size-11 place-items-center rounded-full bg-elevated">
            <X className="size-5" />
          </button>
        </div>
        <div
          className="mt-3 min-h-0 flex-1 overflow-y-auto px-3"
          onScroll={(e) => {
            const el = e.currentTarget;
            if (next !== null && !busy && el.scrollTop + el.clientHeight > el.scrollHeight - 400) void load(q.trim(), next);
          }}
        >
          {!ready ? (
            <p className="mt-10 px-6 text-center text-sm text-muted">GIF search isn't set up on this server yet. It needs a GIPHY key (GIPHY_API_KEY) in the server's settings.</p>
          ) : err && !gifs.length ? (
            <p className="mt-10 text-center text-sm text-muted">{err}</p>
          ) : !gifs.length && !busy ? (
            <p className="mt-10 text-center text-sm text-muted">No GIFs for that. Try another word.</p>
          ) : (
            <div className="flex gap-1.5">
              {cols.map((col, ci) => (
                <div key={ci} className="flex min-w-0 flex-1 flex-col gap-1.5">
                  {col.map((g) => (
                    <button key={g.id} type="button" aria-label={g.title || "GIF"} onClick={() => setPick(g)} className={"gif-tile" + (pick?.id === g.id ? " gif-tile-on" : "")} style={{ aspectRatio: `${g.w} / ${g.h}` }}>
                      <img src={g.s} alt="" loading="lazy" decoding="async" draggable={false} />
                    </button>
                  ))}
                </div>
              ))}
            </div>
          )}
          {busy ? <p className="py-4 text-center text-xs text-muted">Loading…</p> : null}
          {/* GIPHY asks for this wherever its search is shown. */}
          <p className="py-3 text-center text-[11px] font-semibold tracking-wide text-faint">Powered by GIPHY</p>
        </div>
        {pick ? (
          <div className="gif-pickbar safe-bottom">
            <BackdropPreview gif={pick} fit={fit} />
            <div className="flex min-w-0 flex-1 flex-col gap-1.5">
              <div className="gif-seg" role="radiogroup" aria-label="In the background">
                <button type="button" role="radio" aria-checked={!fit} onClick={() => setFit(false)} className={!fit ? "gif-seg-on" : ""}>
                  Fill
                </button>
                <button type="button" role="radio" aria-checked={fit} onClick={() => setFit(true)} className={fit ? "gif-seg-on" : ""}>
                  Fit width
                </button>
              </div>
              <button
                type="button"
                onClick={() => {
                  onSend(pick, true, fit);
                  onClose();
                }}
                className="h-10 rounded-full bg-accent px-4 text-sm font-semibold text-white"
              >
                Play in the background
              </button>
              <button
                type="button"
                onClick={() => {
                  onSend(pick, false, false);
                  onClose();
                }}
                className="h-10 rounded-full border border-line px-4 text-sm font-semibold"
              >
                Just send it
              </button>
            </div>
          </div>
        ) : null}
      </section>
    </div>,
    document.body,
  );
}

/** A GIF in the chat. One sent to the background has a play button to show it there again. */
export function ChatGifCard({ body, mine }: { body: string; mine: boolean }) {
  const g = readGif(body);
  if (!g) return <p className="break-words">GIF</p>;
  // One sent to the background is a small preview: the real show is behind the chat.
  const w = Math.min(g.bg ? 120 : 220, g.w);
  return (
    <div className={"gif-card" + (g.bg ? " gif-card-bg" : "") + (mine ? " ml-auto" : "")} style={{ width: w, aspectRatio: `${g.w} / ${g.h}` }}>
      <img src={g.s} alt={g.title || "GIF"} loading="lazy" decoding="async" draggable={false} />
      <span className="gif-badge" aria-hidden>
        GIF
      </span>
      {g.bg ? (
        <button type="button" aria-label="Play it in the background" onClick={() => playGifBackdrop(g.v, g.s, g.fit)} onPointerDown={(e) => e.stopPropagation()} className="gif-replay">
          <Play className="size-3.5" fill="currentColor" />
        </button>
      ) : null}
    </div>
  );
}

const BACKDROP_MS = 6500;

/** A GIF across the chat's background, behind the messages, for a few seconds. */
export function GifBackdrop({ v, s, fit = false, play, floor = 0, onDone }: { v: string; s: string; fit?: boolean; play: number; floor?: number; onDone: () => void }) {
  const [video, setVideo] = useState(true);
  useEffect(() => {
    const t = window.setTimeout(onDone, BACKDROP_MS);
    return () => window.clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [play]);
  return (
    <div key={play} aria-hidden className={"gif-backdrop pointer-events-none absolute inset-x-0 top-0 -z-10 overflow-hidden" + (fit ? " gif-fit" : "")} style={{ bottom: floor }}>
      {video ? <video src={v} autoPlay muted loop playsInline onError={() => setVideo(false)} /> : <img src={s} alt="" />}
    </div>
  );
}
