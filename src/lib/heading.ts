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
/** The latest reading straight from the compass, before the fix and the smoothing (for fixing it). */
let raw: number | null = null;

/**
 * A phone's compass can sit off by tens of degrees (a magnet in a case, a car's steel). Fixing it
 * (heading-fix.tsx) walks a few steps and compares with the way GPS says you went: the difference is
 * kept on this phone and added to every reading.
 */
const OFFSET_KEY = "hunt-heading-offset";
const norm = (d: number) => ((d % 360) + 360) % 360;
let offset = (() => {
  try {
    const v = Number(typeof localStorage !== "undefined" ? localStorage.getItem(OFFSET_KEY) : 0);
    return Number.isFinite(v) ? norm(v) : 0;
  } catch {
    return 0;
  }
})();
export const headingOffset = () => offset;
export function setHeadingOffset(deg: number) {
  offset = norm(Math.round(deg));
  try {
    if (offset) localStorage.setItem(OFFSET_KEY, String(offset));
    else localStorage.removeItem(OFFSET_KEY);
  } catch {
    /* private mode: it holds until the app closes */
  }
  // Start the smoothing over, so the beam turns to the fixed way at once.
  current = null;
  if (raw != null) emit(norm(raw + offset));
}
export const rawHeadingNow = () => raw;

function emit(deg: number) {
  if (current == null) current = deg;
  else {
    const diff = ((deg - current + 540) % 360) - 180;
    current = (current + diff * 0.25 + 360) % 360;
  }
  for (const l of listeners) l(current);
}

type OrientationLike = DeviceOrientationEvent & { webkitCompassHeading?: number };

function screenAngle() {
  const a = typeof screen !== "undefined" && screen.orientation ? screen.orientation.angle : 0;
  return Number.isFinite(a) ? a : 0;
}

const RAD = Math.PI / 180;

/**
 * Which way you're facing, from the phone's full orientation (W3C alpha, beta, gamma, absolute).
 * Held the way you hold a phone to look at a map (flat to fairly tipped up), it's the way the top
 * edge points, flattened onto the ground: that doesn't change when the phone rolls a little in your
 * hand (turning about its long side leaves the top edge where it was), which the old way (the back
 * of the phone) did, swinging the beam off to one side. Held nearly upright (looking through the
 * camera), the top points at the sky, so it's the way the back of the phone points; in between, a
 * blend of the two, so it never jumps.
 */
export function facingOf(alpha: number, beta: number, gamma: number, angle = 0): number | null {
  const a = alpha * RAD;
  const b = beta * RAD;
  const g = gamma * RAD;
  // The top edge's direction (the screen's top, turned with the screen): only alpha matters.
  const top = (((360 - alpha + angle) % 360) + 360) % 360;
  const tilt = Math.abs(beta);
  if (tilt <= UPRIGHT_FROM) return top;
  // The back camera's direction, on the ground: east (vx) and north (vy).
  const vx = -Math.cos(a) * Math.sin(g) - Math.sin(a) * Math.sin(b) * Math.cos(g);
  const vy = -Math.sin(a) * Math.sin(g) + Math.cos(a) * Math.sin(b) * Math.cos(g);
  if (Math.hypot(vx, vy) < 0.26) return top;
  const back = ((Math.atan2(vx, vy) / RAD) % 360 + 360) % 360;
  const w = Math.min(1, (tilt - UPRIGHT_FROM) / (UPRIGHT_AT - UPRIGHT_FROM));
  // Blend along the shorter way round.
  const diff = ((back - top + 540) % 360) - 180;
  return (top + diff * w + 360) % 360;
}
/** Tipped up past this (degrees from flat), the back of the phone starts to count; past UPRIGHT_AT, only it. */
const UPRIGHT_FROM = 62;
const UPRIGHT_AT = 80;

function take(e: OrientationLike) {
  let deg: number | null = null;
  // iOS: a ready-made compass heading (already for the way the screen is turned).
  if (typeof e.webkitCompassHeading === "number" && Number.isFinite(e.webkitCompassHeading)) deg = (e.webkitCompassHeading + screenAngle()) % 360;
  // Android: from the full orientation (only meaningful when it's relative to north: absolute).
  else if (e.absolute && typeof e.alpha === "number") deg = facingOf(e.alpha, e.beta ?? 0, e.gamma ?? 0, screenAngle());
  if (deg == null || !Number.isFinite(deg)) return;
  raw = norm(deg);
  // Smooth along the shorter way round, so 359° → 1° doesn't swing all the way back.
  emit(norm(raw + offset));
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
