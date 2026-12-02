/**
 * Which way the phone is pointing (degrees from true north, clockwise), from its compass, for the
 * hunt map's compass and the beam on your marker. Smoothed so it doesn't jitter. Null until the
 * phone reports one (some don't, and desktops never do).
 */
import { useEffect, useState } from "react";

type Listener = (deg: number) => void;
const listeners = new Set<Listener>();
let current: number | null = null;
let started = false;

type OrientationLike = DeviceOrientationEvent & { webkitCompassHeading?: number };

function screenAngle() {
  const a = typeof screen !== "undefined" && screen.orientation ? screen.orientation.angle : 0;
  return Number.isFinite(a) ? a : 0;
}

function take(e: OrientationLike) {
  let deg: number | null = null;
  // iOS: a ready-made compass heading.
  if (typeof e.webkitCompassHeading === "number" && Number.isFinite(e.webkitCompassHeading)) deg = e.webkitCompassHeading;
  // Android: alpha counts counter-clockwise from north (only meaningful when absolute).
  else if (e.absolute && typeof e.alpha === "number") deg = 360 - e.alpha;
  if (deg == null || !Number.isFinite(deg)) return;
  deg = (((deg + screenAngle()) % 360) + 360) % 360;
  // Smooth along the shorter way round, so 359° → 1° doesn't swing all the way back.
  if (current == null) current = deg;
  else {
    const diff = ((deg - current + 540) % 360) - 180;
    current = (current + diff * 0.25 + 360) % 360;
  }
  for (const l of listeners) l(current);
}

function start() {
  if (started || typeof window === "undefined") return;
  started = true;
  // Android Chrome and its web view: an absolute event of its own. Elsewhere, the plain one.
  const w = window as Window;
  w.addEventListener("ondeviceorientationabsolute" in w ? "deviceorientationabsolute" : "deviceorientation", take as EventListener);
}

/** iOS asks before sharing the compass; call from a tap. Elsewhere it's already allowed. */
export async function askForCompass() {
  const D = (typeof DeviceOrientationEvent !== "undefined" ? DeviceOrientationEvent : null) as unknown as { requestPermission?: () => Promise<string> } | null;
  if (D?.requestPermission) await D.requestPermission().catch(() => "denied");
  start();
}

export function onHeading(l: Listener) {
  start();
  listeners.add(l);
  return () => void listeners.delete(l);
}

export const headingNow = () => current;

/** The heading, updated at most a few times a second (null until known). */
export function useHeading(on = true): number | null {
  const [deg, setDeg] = useState<number | null>(current);
  useEffect(() => {
    if (!on) return;
    let last = 0;
    return onHeading((d) => {
      const now = performance.now();
      if (now - last < 120) return;
      last = now;
      setDeg(d);
    });
  }, [on]);
  return deg;
}

const NAMES = ["N", "NE", "E", "SE", "S", "SW", "W", "NW"];
export const cardinal = (deg: number) => NAMES[Math.round(deg / 45) % 8]!;
