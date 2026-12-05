/**
 * A little tap you feel: the app's own (HapticPlugin.java; the Android web view can't vibrate),
 * the browser's vibrate elsewhere. "tick": light (a swipe reaching its point); "press": a long press.
 */
import { nativeApp } from "@/lib/native";

type HapticNative = { tap: (o: { kind: "tick" | "press" }) => Promise<void> };
let plugin: Promise<HapticNative> | null = null;

export function haptic(kind: "tick" | "press" = "tick") {
  if (nativeApp) {
    plugin ??= import("@capacitor/core").then(({ registerPlugin }) => registerPlugin<HapticNative>("Haptic"));
    void plugin.then((p) => p.tap({ kind })).catch(() => undefined);
    return;
  }
  try {
    navigator.vibrate?.(kind === "press" ? 20 : 12);
  } catch {
    /* no vibration here */
  }
}
