/**
 * Real AR for the cryptid camera (the app on Android, with ARCore): the phone finds the ground and the
 * creature stands on it, so you can walk up to it and around it. Everywhere else (the web, iPhone,
 * phones without ARCore, apps from before this) the tilt camera is used.
 *
 * The native side is RealArPlugin.kt. It draws the camera behind the page, so while it runs the
 * page is made see-through (the `real-ar` class on <html>, styles.css) and only the camera's own
 * buttons show.
 */
import { registerPlugin, type PluginListenerHandle } from "@capacitor/core";
import { nativeApp } from "@/lib/native";

/** Where it is from you: in the frame, how far (m), which way (degrees from where you face, right +). */
type Seen = { inView: boolean; dist: number; bearing?: number; shown?: boolean; spotInView?: boolean };

type RealArApi = {
  available(): Promise<{ supported: boolean; installed: boolean }>;
  start(options: { image: string; tall: number; up: number; restoreColor: string; fuzz?: number; debug?: boolean }): Promise<void>;
  place(): Promise<{ placed: boolean; dist?: number }>;
  tracks(options: { images: string[]; pattern: string; size: number; stride: number; side: number; length: number; bend: number }): Promise<{ placed: boolean; count?: number; ms?: number }>;
  moveTo(options: { bearing: number; dist: number; seconds: number }): Promise<{ moved: boolean; dist?: number }>;
  duck(options: { up: boolean; seconds?: number }): Promise<void>;
  snap(): Promise<Seen & { image: string }>;
  stop(): Promise<void>;
  addListener(event: "floor", fn: (e: { found: boolean }) => void): Promise<PluginListenerHandle>;
  addListener(event: "view", fn: (e: Seen) => void): Promise<PluginListenerHandle>;
  addListener(event: "tracking", fn: (e: { reason: string }) => void): Promise<PluginListenerHandle>;
  addListener(event: "debug", fn: (e: Record<string, string | number>) => void): Promise<PluginListenerHandle>;
  addListener(event: "failed", fn: (e: { message: string }) => void): Promise<PluginListenerHandle>;
};

/** The phone side; a test can stand in a fake one first (window.__realArMock) to try the camera in a browser. */
const mock = typeof window !== "undefined" ? (window as unknown as { __realArMock?: RealArApi }).__realArMock : undefined;
const RealAr: RealArApi = mock ?? registerPlugin<RealArApi>("RealAr");

let asked: Promise<boolean> | null = null;

/** Can this phone do real AR? (Asked once; false off the Android app or on an older app.) */
export function realArAvailable(): Promise<boolean> {
  if (!mock && (!nativeApp || !/android/i.test(navigator.userAgent))) return Promise.resolve(false);
  asked ??= RealAr.available()
    .then((a) => a.supported)
    .catch(() => false);
  return asked;
}

/** Whether the camera opens in real AR (your last pick; real AR by default where it works). */
export function prefersRealAr() {
  try {
    return localStorage.getItem("hunt-real-ar") !== "0";
  } catch {
    return true;
  }
}
export function setPrefersRealAr(on: boolean) {
  try {
    localStorage.setItem("hunt-real-ar", on ? "1" : "0");
  } catch {
    // Not kept.
  }
}

/** What ARCore says when it loses track, in plain words. */
export function trackingNote(reason: string): string | null {
  switch (reason) {
    case "":
    case "NONE":
      return null;
    case "INSUFFICIENT_LIGHT":
      return "Too dark to see the ground";
    case "EXCESSIVE_MOTION":
      return "Slow down: move the phone gently";
    case "INSUFFICIENT_FEATURES":
      return "Aim at grass, dirt or gravel, not a blank floor";
    case "CAMERA_UNAVAILABLE":
      return "The camera's busy with another app";
    default:
      return "Hold on: finding your place again";
  }
}

/** The test app turns on the AR readout (what the phone thinks is going on). */
export const arDebug = () => typeof window !== "undefined" && (window as unknown as { __arDebug?: boolean }).__arDebug === true;

export { RealAr };
