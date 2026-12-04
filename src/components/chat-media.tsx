/**
 * Videos and files in a chat: the bubbles, one being sent (shrinking,
 * uploading, with progress), and the full-screen player.
 */
import { useEffect, useState } from "react";
import { createPortal } from "react-dom";
import { File as FileIcon, FileArchive, FileAudio, FileImage, FileSpreadsheet, FileText, FileVideo, Play, RotateCw, X } from "lucide-react";
import { cancelMedia, retryMedia, sizeText, type Upload } from "@/lib/chat-media";
import { loadThreadPhoto, type ChatMedia, type Thread } from "@/lib/messages";
import { useBackClose } from "@/lib/sheet-back";

/** "1:05" */
function clock(seconds: number) {
  const s = Math.max(0, Math.round(seconds));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
}

/** The picture for a kind of file. */
function fileGlyph(type: string, name: string) {
  const ext = /\.([a-z0-9]+)$/i.exec(name)?.[1]?.toLowerCase() ?? "";
  if (/pdf|msword|wordprocessing|text\//.test(type) || ["pdf", "doc", "docx", "txt", "rtf", "md", "odt"].includes(ext)) return FileText;
  if (/sheet|excel|csv/.test(type) || ["xls", "xlsx", "csv", "ods", "numbers"].includes(ext)) return FileSpreadsheet;
  if (/zip|compressed|tar|gzip|rar|7z/.test(type) || ["zip", "rar", "7z", "tar", "gz"].includes(ext)) return FileArchive;
  if (type.startsWith("image/")) return FileImage;
  if (type.startsWith("audio/")) return FileAudio;
  if (type.startsWith("video/")) return FileVideo;
  return FileIcon;
}

/** The color behind a file's picture, by kind (PDF red, sheets green, documents blue…). */
function fileTint(type: string, name: string) {
  const ext = /\.([a-z0-9]+)$/i.exec(name)?.[1]?.toLowerCase() ?? "";
  if (type === "application/pdf" || ext === "pdf") return "#d64a3a";
  if (/sheet|excel|csv/.test(type) || ["xls", "xlsx", "csv"].includes(ext)) return "#3f9a5c";
  if (/msword|wordprocessing/.test(type) || ["doc", "docx"].includes(ext)) return "#2f78c0";
  if (/zip|compressed|rar|7z/.test(type) || ["zip", "rar", "7z"].includes(ext)) return "#e3ad35";
  return "#6c6a64";
}

/** A video in the chat: its still, a play button and how long it is. */
export function VideoBubble({ thumb, media, onPlay }: { thumb: string; media: ChatMedia | null | undefined; onPlay: () => void }) {
  const tall = media?.h && media?.w ? media.h > media.w : false;
  return (
    <button type="button" onClick={onPlay} aria-label={`Play the video${media?.seconds ? `, ${clock(media.seconds)}` : ""}`} className="relative block overflow-hidden rounded-md bg-black">
      {thumb ? (
        <img src={thumb} alt="" className={"mx-auto block h-auto w-auto max-w-full " + (tall ? "max-h-80" : "max-h-60")} />
      ) : (
        <span className="block h-40 w-56" />
      )}
      <span className="absolute inset-0 grid place-items-center bg-black/15">
        <span className="grid size-14 place-items-center rounded-full bg-black/55 text-white ring-2 ring-white/80 backdrop-blur-sm">
          <Play className="ml-1 size-7" fill="currentColor" strokeWidth={0} />
        </span>
      </span>
      {media?.seconds ? <span className="absolute right-1.5 bottom-1.5 rounded-full bg-black/65 px-2 py-0.5 text-[11px] font-medium text-white tabular-nums">{clock(media.seconds)}</span> : null}
    </button>
  );
}

/** A file in the chat: its kind, name and size; a tap opens it. */
export function FileBubble({ media, busy, onOpen }: { media: ChatMedia | null | undefined; busy: boolean; onOpen: () => void }) {
  const name = media?.name ?? "File";
  const Glyph = fileGlyph(media?.type ?? "", name);
  return (
    <button type="button" onClick={onOpen} disabled={busy} aria-label={`Open ${name}`} className="flex w-full items-center gap-3 py-1 text-left disabled:opacity-70">
      <span className="grid size-11 shrink-0 place-items-center rounded-xl text-white" style={{ background: fileTint(media?.type ?? "", name) }}>
        <Glyph className="size-5" aria-hidden />
      </span>
      <span className="min-w-0 flex-1">
        <span className="block truncate text-sm font-medium">{name}</span>
        <span className="block text-xs text-muted">
          {media?.size ? sizeText(media.size) : ""}
          {busy ? " · Opening…" : " · Tap to open"}
        </span>
      </span>
    </button>
  );
}

const PHASE: Record<Upload["phase"], string> = { shrinking: "Shrinking the video", packing: "Packing the file", uploading: "Uploading", sending: "Sending", failed: "Not sent" };

/** One being sent: what it is, how far along, and Cancel (or Retry if it failed). */
export function UploadBubble({ upload }: { upload: Upload }) {
  const Glyph = upload.kind === "video" ? FileVideo : fileGlyph(upload.file.type, upload.name);
  const failed = upload.phase === "failed";
  const pct = Math.round(upload.progress * 100);
  return (
    <div className="flex flex-col items-end" aria-live="polite">
      <div className="w-64 max-w-[78%] overflow-hidden rounded-2xl rounded-br-md border border-line bg-elevated">
        {upload.poster ? (
          <img src={upload.poster} alt="" className={"block max-h-48 w-full object-cover " + (failed ? "opacity-50" : "opacity-80")} />
        ) : null}
        <div className="flex items-center gap-3 px-3 py-2">
          {upload.poster ? null : (
            <span className="grid size-10 shrink-0 place-items-center rounded-xl bg-surface text-ink">
              <Glyph className="size-5" aria-hidden />
            </span>
          )}
          <span className="min-w-0 flex-1">
            <span className="block truncate text-sm">{upload.name}</span>
            <span className={"block text-xs " + (failed ? "text-accent" : "text-muted")}>
              {failed ? upload.error || PHASE.failed : `${PHASE[upload.phase]}${upload.phase === "packing" ? "…" : ` ${pct}%`}`}
            </span>
          </span>
          {failed ? (
            <button type="button" onClick={() => void retryMedia(upload.id)} aria-label="Retry" className="grid size-9 place-items-center rounded-full border border-line">
              <RotateCw className="size-4" />
            </button>
          ) : null}
          <button type="button" onClick={() => cancelMedia(upload.id)} aria-label={failed ? "Remove" : "Cancel"} className="grid size-9 place-items-center rounded-full border border-line">
            <X className="size-4" />
          </button>
        </div>
        {failed ? null : (
          <div className="h-1 w-full bg-surface">
            <div className={"h-full bg-accent transition-[width] duration-300 " + (upload.phase === "shrinking" || upload.phase === "packing" ? "opacity-60" : "")} style={{ width: `${Math.max(4, pct)}%` }} />
          </div>
        )}
      </div>
    </div>
  );
}

/** A video, full screen, streamed straight from where it's kept. */
export function VideoViewer({ thread, id, thumb, onClose, meId }: { thread: Thread; id: string; thumb: string; onClose: () => void; meId?: string }) {
  const [src, setSrc] = useState<string | null>(null);
  const [note, setNote] = useState<string | null>(null);
  useBackClose(onClose);
  useEffect(() => {
    let live = true;
    loadThreadPhoto({ data: { thread, id, link: true } })
      // An encrypted chat's video: fetched and opened here first (e2e-client.ts).
      .then(async (row) => (meId ? (await import("@/lib/e2e-client")).chatFile(meId, thread, id, row.image, true) : row.image))
      .then((url) => live && setSrc(url))
      .catch((err: unknown) => live && setNote(err instanceof Error ? err.message : "Couldn't open the video."));
    return () => {
      live = false;
    };
  }, [thread, id]);
  return createPortal(
    <div role="dialog" aria-label="Video" className="fixed inset-0 z-[70] flex flex-col bg-black text-white">
      <div className="flex shrink-0 justify-end p-3 pt-[max(0.75rem,env(safe-area-inset-top))]">
        <button type="button" onClick={onClose} aria-label="Close" className="grid size-11 place-items-center rounded-full bg-white/10">
          <X className="size-5" />
        </button>
      </div>
      <div className="grid min-h-0 flex-1 place-items-center pb-[max(1rem,env(safe-area-inset-bottom))]">
        {src ? (
          <video src={src} poster={thumb || undefined} controls autoPlay playsInline className="max-h-full max-w-full" onError={() => setNote("This video won't play here.")} />
        ) : thumb ? (
          <img src={thumb} alt="" className="max-h-full max-w-full opacity-60" />
        ) : null}
        {note ? <p className="absolute inset-x-0 bottom-24 px-6 text-center text-sm">{note}</p> : null}
      </div>
    </div>,
    document.body,
  );
}
