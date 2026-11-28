/**
 * Videos are always shrunk on the phone before they're uploaded: 720p (the
 * long side at most 1280 px), about 2 Mbit/s, re-encoded with the phone's own
 * encoder (WebCodecs, through Mediabunny). A minute of video comes out around
 * 15 MB, whatever the phone recorded it at. Files are packed with gzip when
 * that saves room (packFile).
 */

/** The longest a video can be (it's shrunk on the phone, which takes a while for long ones). */
export const VIDEO_MAX_SECONDS = 3 * 60;
const LONG_SIDE = 1280;
const VIDEO_BITRATE = 2_000_000;
const AUDIO_BITRATE = 96_000;

export type ShrunkVideo = { blob: Blob; type: string; seconds: number; w: number; h: number };

/** Even numbers (encoders want them). */
const even = (n: number) => Math.max(2, Math.round(n / 2) * 2);

/**
 * The video shrunk to 720p MP4 (or WebM where the phone can't make H.264).
 * `onProgress` gets 0–1. Throws with a reason if it can't be done.
 */
export async function shrinkVideo(file: Blob, onProgress?: (done: number) => void): Promise<ShrunkVideo> {
  if (typeof VideoEncoder === "undefined" || typeof VideoDecoder === "undefined") {
    throw new Error("This phone can't shrink videos here.");
  }
  const mb = await import("mediabunny");
  const input = new mb.Input({ source: new mb.BlobSource(file), formats: mb.ALL_FORMATS });
  const track = await input.getPrimaryVideoTrack();
  if (!track) throw new Error("That file has no video in it.");
  const seconds = await input.computeDuration();
  if (seconds > VIDEO_MAX_SECONDS + 1) throw new Error(`Videos can be up to ${VIDEO_MAX_SECONDS / 60} minutes. Trim it first.`);
  const w0 = await track.getDisplayWidth();
  const h0 = await track.getDisplayHeight();
  const scale = Math.min(1, LONG_SIDE / Math.max(w0, h0));
  const w = even(w0 * scale);
  const h = even(h0 * scale);

  // H.264 in MP4 plays everywhere; VP9/VP8 in WebM where the phone can't encode H.264.
  const videoQuality = new mb.Quality({ bitrate: VIDEO_BITRATE });
  const audioQuality = new mb.Quality({ bitrate: AUDIO_BITRATE });
  let videoCodec: "avc" | "vp9" | "vp8" = "avc";
  if (!(await mb.canEncodeVideo("avc", { width: w, height: h, quality: videoQuality }))) {
    videoCodec = (await mb.canEncodeVideo("vp9", { width: w, height: h, quality: videoQuality })) ? "vp9" : "vp8";
    if (videoCodec === "vp8" && !(await mb.canEncodeVideo("vp8", { width: w, height: h, quality: videoQuality }))) {
      throw new Error("This phone can't shrink videos here.");
    }
  }
  const mp4 = videoCodec === "avc";
  const audioCodec: "aac" | "opus" = mp4 && (await mb.canEncodeAudio("aac", { quality: audioQuality })) ? "aac" : "opus";
  const output = new mb.Output({
    format: mp4 ? new mb.Mp4OutputFormat({ fastStart: "in-memory" }) : new mb.WebMOutputFormat(),
    target: new mb.BufferTarget(),
  });
  const conversion = await mb.Conversion.init({
    input,
    output,
    video: { width: w, height: h, fit: "contain", codec: videoCodec, quality: videoQuality, forceTranscode: true },
    audio: { codec: audioCodec, quality: audioQuality, numberOfChannels: 2, forceTranscode: true },
  });
  if (!conversion.isValid) throw new Error("This video can't be shrunk on this phone.");
  conversion.onProgress = (done) => onProgress?.(Math.max(0, Math.min(1, done)));
  await conversion.execute();
  const buffer = output.target.buffer;
  if (!buffer) throw new Error("Couldn't shrink the video.");
  const type = mp4 ? "video/mp4" : "video/webm";
  return { blob: new Blob([buffer], { type }), type, seconds, w, h };
}

/** A still from the video (a second in, or the middle of a short one) as a small JPEG, for the chat. */
export async function videoPoster(blob: Blob): Promise<{ thumb: string; seconds: number; w: number; h: number }> {
  const url = URL.createObjectURL(blob);
  try {
    const video = document.createElement("video");
    video.muted = true;
    video.playsInline = true;
    video.preload = "auto";
    video.src = url;
    await new Promise<void>((resolve, reject) => {
      video.onloadedmetadata = () => resolve();
      video.onerror = () => reject(new Error("Couldn't read the video."));
    });
    const seconds = Number.isFinite(video.duration) ? video.duration : 0;
    video.currentTime = Math.min(1, seconds / 2 || 0);
    await new Promise<void>((resolve) => {
      const done = () => resolve();
      video.onseeked = done;
      window.setTimeout(done, 2500);
    });
    const w = video.videoWidth || 320;
    const h = video.videoHeight || 240;
    const scale = Math.min(1, 540 / Math.max(w, h));
    const canvas = document.createElement("canvas");
    canvas.width = Math.round(w * scale);
    canvas.height = Math.round(h * scale);
    canvas.getContext("2d")?.drawImage(video, 0, 0, canvas.width, canvas.height);
    let thumb = canvas.toDataURL("image/jpeg", 0.7);
    if (thumb.length > 110_000) thumb = canvas.toDataURL("image/jpeg", 0.45);
    return { thumb, seconds, w, h };
  } finally {
    URL.revokeObjectURL(url);
  }
}

/**
 * A file packed with gzip when that's worth it (at least a tenth smaller);
 * otherwise the file as it is (PDFs, Word files, zips and pictures are
 * already packed, and gzip barely touches them).
 */
export async function packFile(file: Blob): Promise<{ blob: Blob; gz: boolean }> {
  if (typeof CompressionStream === "undefined" || file.size < 2048) return { blob: file, gz: false };
  try {
    const packed = await new Response(file.stream().pipeThrough(new CompressionStream("gzip"))).blob();
    return packed.size <= file.size * 0.9 ? { blob: new Blob([packed], { type: "application/gzip" }), gz: true } : { blob: file, gz: false };
  } catch {
    return { blob: file, gz: false };
  }
}

/** A packed file back as it was. */
export async function unpackFile(blob: Blob, type: string): Promise<Blob> {
  const plain = await new Response(blob.stream().pipeThrough(new DecompressionStream("gzip"))).blob();
  return new Blob([plain], { type: type || "application/octet-stream" });
}
