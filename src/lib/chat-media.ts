/**
 * Sending a video or a file in a chat: shrunk (videos, always) or packed
 * (files, when it helps) on the phone, then uploaded straight to R2 with a
 * signed address from the server, then sent as a message pointing at it.
 * While that's going on the chat shows it with its progress (useUploads);
 * the message itself then goes through the outbox like any other.
 */
import { create } from "zustand";
import { sendOrQueue, useOutbox } from "@/lib/chat-outbox";
import { MEDIA_LIMIT, startUpload, type ChatMedia, type ChatMessage, type Thread } from "@/lib/messages";
import { packFile, shrinkVideo, videoPoster } from "@/lib/video-shrink";

export type UploadPhase = "shrinking" | "packing" | "uploading" | "sending" | "failed";

export type Upload = {
  id: string;
  thread: Thread;
  kind: "video" | "file";
  name: string;
  phase: UploadPhase;
  /** 0–1 through the current step. */
  progress: number;
  error?: string;
  /** A video's still, once there is one. */
  poster?: string;
  /** The original, for Retry. */
  file: File;
};

export const useUploads = create<{ list: Upload[] }>(() => ({ list: [] }));

function patch(id: string, change: Partial<Upload>) {
  useUploads.setState((state) => ({ list: state.list.map((u) => (u.id === id ? { ...u, ...change } : u)) }));
}

function remove(id: string) {
  useUploads.setState((state) => ({ list: state.list.filter((u) => u.id !== id) }));
}

/** A video or file made ready to upload (shrunk or packed), with what the message says about it. */
export type Prepared = { kind: "video" | "file"; blob: Blob; type: string; thumb: string; media: Omit<ChatMedia, "bytes"> };

/** Shrink a video (always) or pack a file (when it helps). */
export async function prepareMedia(file: File, kind: "video" | "file", onProgress?: (done: number) => void): Promise<Prepared> {
  if (kind === "video") {
    let shrunk;
    try {
      shrunk = await shrinkVideo(file, onProgress);
    } catch (err) {
      // A phone that can't re-encode: a short, already small video can still go as it is.
      const small = file.size <= 25 * 1024 * 1024 && /video\/(mp4|webm)/.test(file.type);
      if (!small || !/can't shrink/i.test(String((err as Error)?.message))) throw err;
      shrunk = { blob: file as Blob, type: file.type, seconds: 0, w: 0, h: 0 };
    }
    const poster = await videoPoster(shrunk.blob).catch(() => ({ thumb: "", seconds: shrunk.seconds, w: shrunk.w, h: shrunk.h }));
    if (shrunk.blob.size > MEDIA_LIMIT.video) throw new Error("That video is too big, even shrunk. Trim it first.");
    return {
      kind,
      blob: shrunk.blob,
      type: shrunk.type,
      thumb: poster.thumb,
      media: { name: file.name || "Video", type: shrunk.type, size: file.size, seconds: Math.round(shrunk.seconds || poster.seconds) || undefined, w: shrunk.w || poster.w, h: shrunk.h || poster.h },
    };
  }
  onProgress?.(0);
  const packed = await packFile(file);
  onProgress?.(1);
  if (packed.blob.size > MEDIA_LIMIT.file) throw new Error("That file is too big (50 MB at most).");
  return {
    kind,
    blob: packed.blob,
    type: packed.gz ? "application/gzip" : file.type || "application/octet-stream",
    thumb: "",
    media: { name: file.name || "File", type: file.type || "application/octet-stream", size: file.size, gz: packed.gz },
  };
}

const uploads = new Map<string, XMLHttpRequest>();

/** PUT to a signed R2 address, with progress. */
export function put(id: string, url: string, blob: Blob, type: string, onProgress: (done: number) => void) {
  return new Promise<void>((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    uploads.set(id, xhr);
    xhr.open("PUT", url);
    xhr.setRequestHeader("Content-Type", type);
    xhr.upload.onprogress = (event) => {
      if (event.lengthComputable) onProgress(event.loaded / event.total);
    };
    xhr.onload = () => {
      uploads.delete(id);
      if (xhr.status >= 200 && xhr.status < 300) resolve();
      else reject(new Error(xhr.status === 403 ? "The upload was turned away (check the bucket's CORS setting)." : `The upload failed (${xhr.status}).`));
    };
    xhr.onerror = () => {
      uploads.delete(id);
      reject(new Error("No connection: the upload didn't go."));
    };
    xhr.onabort = () => {
      uploads.delete(id);
      reject(new Error("Cancelled."));
    };
    xhr.send(blob);
  });
}

/** Upload a prepared video or file to one chat and send the message. */
export async function sendPrepared(thread: Thread, id: string, ready: Prepared, onProgress?: (done: number) => void): Promise<"sent" | "queued" | { error: string }> {
  // An encrypted chat: the bytes are locked before they leave the phone (e2e-client.ts).
  const me = useOutbox.getState().me;
  const locked = me ? await (await import("@/lib/e2e-client")).lockUpload(me, thread, ready.blob) : null;
  const blob = locked ?? ready.blob;
  const type = locked ? "application/octet-stream" : ready.type;
  const { key, url } = await startUpload({ data: { thread, kind: ready.kind, type, size: blob.size, name: locked ? "locked.bin" : ready.media.name, gz: ready.media.gz === true } });
  await put(id, url, blob, type, (done) => onProgress?.(done));
  const media: ChatMedia = { ...ready.media, bytes: ready.blob.size };
  const message: ChatMessage = {
    id,
    fromId: "",
    fromName: "You",
    kind: ready.kind,
    body: "",
    thumb: ready.thumb,
    at: Date.now(),
    lat: null,
    lon: null,
    takenAt: null,
    place: null,
    media,
  };
  return sendOrQueue(thread, { thread, id, kind: ready.kind, ref: key, thumb: ready.thumb, media: ready.media, ...(locked ? { sealedUpload: true } : {}) }, message);
}

/**
 * Send a video or a file in a chat, showing it with its progress meanwhile.
 * Resolves when it's sent (or waiting in the outbox); a failure stays in the
 * chat with Retry.
 */
export async function sendMedia(thread: Thread, file: File, kind: "video" | "file", id: string): Promise<"sent" | "queued" | { error: string }> {
  const existing = useUploads.getState().list.find((u) => u.id === id);
  if (existing) patch(id, { phase: kind === "video" ? "shrinking" : "packing", progress: 0, error: undefined });
  else useUploads.setState((state) => ({ list: [...state.list, { id, thread, kind, name: file.name || (kind === "video" ? "Video" : "File"), phase: kind === "video" ? "shrinking" : "packing", progress: 0, file }] }));
  try {
    const ready = await prepareMedia(file, kind, (done) => patch(id, { progress: done }));
    // Cancelled while it was being shrunk.
    if (!useUploads.getState().list.some((u) => u.id === id)) return { error: "Cancelled." };
    patch(id, { phase: "uploading", progress: 0, poster: ready.thumb || undefined });
    const result = await sendPrepared(thread, id, ready, (done) => patch(id, { progress: done }));
    if (typeof result === "object") {
      patch(id, { phase: "failed", error: result.error });
      return result;
    }
    remove(id);
    return result;
  } catch (err) {
    const error = err instanceof Error ? err.message : "Couldn't send it.";
    if (error === "Cancelled.") remove(id);
    else patch(id, { phase: "failed", error });
    return { error };
  }
}

export function retryMedia(id: string) {
  const upload = useUploads.getState().list.find((u) => u.id === id);
  if (upload) return sendMedia(upload.thread, upload.file, upload.kind, id);
  return Promise.resolve({ error: "Gone." } as const);
}

export function cancelMedia(id: string) {
  uploads.get(id)?.abort();
  remove(id);
}

/** "1.4 MB" */
export function sizeText(bytes: number) {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${Math.round(bytes / 1024)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(bytes < 10 * 1024 * 1024 ? 1 : 0)} MB`;
}
