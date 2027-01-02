/**
 * Spoken announcements while driving (SpeechPlugin.java on the phone; the
 * browser's own voice on the website). Quiet unless turned on in Settings or
 * with the speaker in Drive mode, and spaced out so it doesn't chatter.
 */
import { registerPlugin } from "@capacitor/core";
import { useDrive, type VoiceLevel } from "@/lib/drive-settings";
import { nativeApp } from "@/lib/native";

const Speech = registerPlugin<{ speak(options: { text: string }): Promise<void>; stop(): Promise<void> }>("Speech");

let lastAt = 0;

/**
 * Say it, if the voice is on at this level. `important` (a new state) skips
 * the spacing; everything else waits at least 15 s after the last one.
 */
export function announce(text: string, level: Exclude<VoiceLevel, "off">, important = false) {
  const voice = useDrive.getState().voice;
  if (voice === "off" || (level === "all" && voice !== "all")) return false;
  const now = Date.now();
  if (!important && now - lastAt < 15_000) return false;
  lastAt = now;
  speak(text);
  return true;
}

/** Say it now, whatever the setting (the "test" button). */
export function speak(text: string) {
  if (nativeApp) {
    void Speech.speak({ text }).catch(() => {});
    return;
  }
  try {
    const say = new SpeechSynthesisUtterance(text);
    say.lang = "en-US";
    window.speechSynthesis?.speak(say);
  } catch {
    /* no voice here */
  }
}

/** How a number of points reads aloud. */
export function pointsText(points: number) {
  return points ? `${points} ${points === 1 ? "point" : "points"}` : "";
}

const WAYS = ["north", "northeast", "east", "southeast", "south", "southwest", "west", "northwest"];

/** How far and which way, as said aloud: "2 miles north", "half a mile east", "right here". */
export function wayText(from: { lat: number; lon: number }, to: { lat: number; lon: number }) {
  const dy = (to.lat - from.lat) * 69;
  const dx = (to.lon - from.lon) * 69 * Math.cos((from.lat * Math.PI) / 180);
  const miles = Math.hypot(dx, dy);
  if (miles < 0.05) return "right here";
  const way = WAYS[Math.round(((Math.atan2(dx, dy) * 180) / Math.PI + 360) / 45) % 8];
  const far = miles < 0.35 ? "a quarter mile" : miles < 0.65 ? "half a mile" : miles < 1.5 ? "1 mile" : `${Math.round(miles)} miles`;
  return `${far} ${way}`;
}
