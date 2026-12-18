/**
 * The camera's own controls, where the phone's camera has them (Chrome on Android does, through
 * MediaStreamTrack constraints and ImageCapture): keep focusing, exposing and white-balancing by
 * themselves; focus and expose where you tap; brighter or darker; the light; and a full-size photo
 * from the camera itself instead of a frame of the preview (much sharper, and the flash works).
 * Everything here is "if it can": a phone that can't just carries on as before.
 */

export type CameraCaps = {
  focus: string[];
  exposure: string[];
  whiteBalance: string[];
  /** Can focus and expose on a point. */
  points: boolean;
  /** Brighter or darker (EV). */
  ev: { min: number; max: number; step: number } | null;
  torch: boolean;
};

type Caps = MediaTrackCapabilities & {
  focusMode?: string[];
  exposureMode?: string[];
  whiteBalanceMode?: string[];
  pointsOfInterest?: unknown;
  exposureCompensation?: { min: number; max: number; step: number };
  torch?: boolean;
};

export function readCaps(track: MediaStreamTrack | undefined): CameraCaps {
  const c = ((track?.getCapabilities?.() ?? {}) as Caps) || {};
  const ev = c.exposureCompensation && c.exposureCompensation.max > c.exposureCompensation.min ? { min: c.exposureCompensation.min, max: c.exposureCompensation.max, step: c.exposureCompensation.step || 0.1 } : null;
  return {
    focus: c.focusMode ?? [],
    exposure: c.exposureMode ?? [],
    whiteBalance: c.whiteBalanceMode ?? [],
    points: "pointsOfInterest" in c,
    ev,
    torch: !!c.torch,
  };
}

const apply = (track: MediaStreamTrack, set: Record<string, unknown>) =>
  Object.keys(set).length ? track.applyConstraints({ advanced: [set as MediaTrackConstraintSet] }).then(() => true, () => false) : Promise.resolve(false);

/** Focus, exposure and white balance all keep adjusting by themselves. */
export function autoEverything(track: MediaStreamTrack, caps: CameraCaps) {
  const set: Record<string, unknown> = {};
  if (caps.focus.includes("continuous")) set.focusMode = "continuous";
  if (caps.exposure.includes("continuous")) set.exposureMode = "continuous";
  if (caps.whiteBalance.includes("continuous")) set.whiteBalanceMode = "continuous";
  return apply(track, set);
}

/**
 * Focus and expose on a point of the picture (0 to 1 across and down, in the camera's own frame).
 * `lock`: focus there once and stay (AE/AF lock); otherwise it keeps adjusting around that point.
 */
export async function focusOn(track: MediaStreamTrack, caps: CameraCaps, x: number, y: number, lock = false) {
  const set: Record<string, unknown> = {};
  if (caps.points) set.pointsOfInterest = [{ x: Math.min(1, Math.max(0, x)), y: Math.min(1, Math.max(0, y)) }];
  if (lock && caps.focus.includes("single-shot")) set.focusMode = "single-shot";
  else if (caps.focus.includes("continuous")) set.focusMode = "continuous";
  else if (caps.focus.includes("single-shot")) set.focusMode = "single-shot";
  if (caps.exposure.includes("continuous")) set.exposureMode = "continuous";
  const ok = await apply(track, set);
  // Locked: once it's focused, hold exposure there too.
  if (ok && lock && caps.exposure.includes("manual")) window.setTimeout(() => void apply(track, { exposureMode: "manual" }), 700);
  return ok;
}

/** Brighter (+) or darker (−), in EV, clamped to what the camera can do. */
export function setBrightness(track: MediaStreamTrack, caps: CameraCaps, ev: number) {
  if (!caps.ev) return Promise.resolve(false);
  const v = Math.round(Math.min(caps.ev.max, Math.max(caps.ev.min, ev)) / caps.ev.step) * caps.ev.step;
  return apply(track, { exposureCompensation: v });
}

export function setTorch(track: MediaStreamTrack, on: boolean) {
  return apply(track, { torch: on });
}

type PhotoCaps = { fillLightMode?: string[]; imageWidth?: { max: number } };
type ImageCaptureLike = { takePhoto: (s?: Record<string, unknown>) => Promise<Blob>; getPhotoCapabilities: () => Promise<PhotoCaps> };
const ImageCaptureCtor = () => (globalThis as unknown as { ImageCapture?: new (t: MediaStreamTrack) => ImageCaptureLike }).ImageCapture;

/** Which flash the camera itself can fire for a photo ("auto", "flash"), if any. */
export async function flashModes(track: MediaStreamTrack): Promise<string[]> {
  const Ctor = ImageCaptureCtor();
  if (!Ctor) return [];
  try {
    return ((await new Ctor(track).getPhotoCapabilities()).fillLightMode ?? []).filter((m) => m === "auto" || m === "flash");
  } catch {
    return [];
  }
}

/**
 * A photo from the camera itself, at its full size (its own processing, focus and flash), or null if
 * this phone can't (or takes too long): then the preview's frame is used, as before.
 */
export async function takeStill(track: MediaStreamTrack, flash: "off" | "auto" | "flash"): Promise<ImageBitmap | null> {
  const Ctor = ImageCaptureCtor();
  if (!Ctor || typeof createImageBitmap === "undefined") return null;
  try {
    const cap = new Ctor(track);
    const settings: Record<string, unknown> = {};
    if (flash !== "off") settings.fillLightMode = flash;
    const blob = await Promise.race([cap.takePhoto(settings), new Promise<null>((resolve) => window.setTimeout(() => resolve(null), 4000))]);
    if (!blob || !blob.size) return null;
    return await createImageBitmap(blob, { imageOrientation: "from-image" } as ImageBitmapOptions);
  } catch {
    return null;
  }
}

/**
 * Where a tap on the preview is, in the camera's frame (0 to 1): the preview fills the screen
 * (cropped to it), may be zoomed in by cropping the middle, and the front camera is a mirror.
 */
export function tapToFrame(tapX: number, tapY: number, box: { w: number; h: number }, video: { w: number; h: number }, cropZoom: number, mirrored: boolean) {
  const scale = Math.max(box.w / video.w, box.h / video.h) * cropZoom;
  const shownW = video.w * scale;
  const shownH = video.h * scale;
  let x = (tapX - (box.w - shownW) / 2) / shownW;
  const y = (tapY - (box.h - shownH) / 2) / shownH;
  if (mirrored) x = 1 - x;
  return { x: Math.min(1, Math.max(0, x)), y: Math.min(1, Math.max(0, y)) };
}

/**
 * The part of a full photo that matches the preview's frame: the camera's photo is often wider or
 * taller (4:3) than its preview (16:9), with the preview the middle of it.
 */
export function previewInPhoto(photo: { w: number; h: number }, preview: { w: number; h: number }) {
  const s = Math.min(photo.w / preview.w, photo.h / preview.h);
  const w = preview.w * s;
  const h = preview.h * s;
  return { x: (photo.w - w) / 2, y: (photo.h - h) / 2, w, h, scale: s };
}

/**
 * The phone's main back camera. Asking the browser for "the back camera" can hand over the
 * ultra-wide (on many Samsungs it's listed first): wide, bent at the edges and softer. Android names
 * its cameras "camera2 0, facing back", "camera2 2, facing back"…, and the main one is the lowest
 * number. Kept on the phone once found, so the next start goes straight to it.
 */
const MAIN_KEY = "atlas-camera-main-back";
export function rememberedMainBack(): string | null {
  try {
    return localStorage.getItem(MAIN_KEY);
  } catch {
    return null;
  }
}
export function forgetMainBack() {
  try {
    localStorage.removeItem(MAIN_KEY);
  } catch {
    /* fine */
  }
}
export async function findMainBack(): Promise<string | null> {
  try {
    const all = (await navigator.mediaDevices.enumerateDevices()).filter((d) => d.kind === "videoinput" && d.deviceId);
    // Without labels (no permission yet) there's no telling which is which.
    const back = all.filter((d) => /back|rear|environment/i.test(d.label));
    if (!back.length) return null;
    const num = (d: MediaDeviceInfo) => Number(/camera2?\s*(\d+)/i.exec(d.label)?.[1] ?? 99);
    const main = [...back].sort((a, b) => num(a) - num(b))[0]!;
    try {
      localStorage.setItem(MAIN_KEY, main.deviceId);
    } catch {
      /* fine */
    }
    return main.deviceId;
  } catch {
    return null;
  }
}
