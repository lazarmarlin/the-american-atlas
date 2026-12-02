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

const RAD = Math.PI / 180;

/**
 * Which way you're facing, from the phone's full orientation (W3C alpha, beta, gamma, absolute).
 * Held up or tilted the way you hold a phone to look at a map, that's the way the back of the phone
 * points, flattened onto the ground (the same as the top edge when it's tipped toward you). Only
 * when the phone lies nearly flat does it go by the top edge (alpha alone); alpha alone with the
 * phone held up points the wrong way, which is what the beam used to do.
 */
export function facingOf(alpha: number, beta: number, gamma: number, angle = 0): number | null {
  const a = alpha * RAD;
  const b = beta * RAD;
  const g = gamma * RAD;
  // The back camera's direction, on the ground: east (vx) and north (vy).
  const vx = -Math.cos(a) * Math.sin(g) - Math.sin(a) * Math.sin(b) * Math.cos(g);
  const vy = -Math.sin(a) * Math.sin(g) + Math.cos(a) * Math.sin(b) * Math.cos(g);
  if (Math.hypot(vx, vy) > 0.26) return ((Math.atan2(vx, vy) / RAD) % 360 + 360) % 360;
  // Nearly flat: the top of the screen (which side that is depends on how the screen is turned).
  return (((360 - alpha + angle) % 360) + 360) % 360;
}

function take(e: OrientationLike) {
  let deg: number | null = null;
  // iOS: a ready-made compass heading (already for the way the screen is turned).
  if (typeof e.webkitCompassHeading === "number" && Number.isFinite(e.webkitCompassHeading)) deg = (e.webkitCompassHeading + screenAngle()) % 360;
  // Android: from the full orientation (only meaningful when it's relative to north: absolute).
  else if (e.absolute && typeof e.alpha === "number") deg = facingOf(e.alpha, e.beta ?? 0, e.gamma ?? 0, screenAngle());
  if (deg == null || !Number.isFinite(deg)) return;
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
    let trail = 0;
    const stop = onHeading((d) => {
      const now = performance.now();
      window.clearTimeout(trail);
      // At most every 120 ms, and the last one always lands (the phone may stop reporting when still).
      if (now - last < 120) {
        trail = window.setTimeout(() => setDeg(headingNow()), 130);
        return;
      }
      last = now;
      setDeg(d);
    });
    return () => {
      stop();
      window.clearTimeout(trail);
    };
  }, [on]);
  return deg;
}

const NAMES = ["N", "NE", "E", "SE", "S", "SW", "W", "NW"];
export const cardinal = (deg: number) => NAMES[Math.round(deg / 45) % 8]!;
