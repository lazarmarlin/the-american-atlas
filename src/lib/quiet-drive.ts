/**
 * A quiet screen while driving. In Drive mode, above 3 mph, nothing covers the map or asks for a tap:
 * badges, City squares cards and quiz buttons wait. GPS speed jumps around at red lights, so you've only
 * stopped once it's been under 3 mph for 20 seconds; a full card waits for two minutes of it (or for
 * Drive to end). Buttons on the move are only for a passenger, who says so once a drive.
 */
import { create } from "zustand";
import { groundMph } from "@/lib/motion";

export const MOVING_MPH = 3;
export const STOPPED_MS = 20_000;
export const PARKED_MS = 2 * 60_000;

export type Motion = { moving: boolean; slowSince: number | null };

/** The next motion, from the last one and the speed now (null: no news, nothing changes). */
export function nextMotion(was: Motion, mph: number | null, now: number): Motion {
  if (mph == null) return was;
  if (mph >= MOVING_MPH) return was.moving && was.slowSince == null ? was : { moving: true, slowSince: null };
  const slowSince = was.slowSince ?? now;
  const moving = was.moving && now - slowSince < STOPPED_MS;
  return moving === was.moving && slowSince === was.slowSince ? was : { moving, slowSince };
}

export const useQuietDrive = create<
  Motion & {
    /** Drive mode is on. */
    driving: boolean;
    /** Two minutes stopped. */
    parked: boolean;
    /** Who's holding the phone this drive (null: not said yet). */
    passenger: boolean | null;
  }
>(() => ({ driving: false, moving: false, slowSince: null, parked: false, passenger: null }));

export function setQuietDriving(driving: boolean) {
  if (useQuietDrive.getState().driving === driving) return;
  useQuietDrive.setState({ driving, moving: false, slowSince: null, parked: false, passenger: null });
  if (driving) tickQuiet();
}

/** Look at the speed again (every couple of seconds in Drive mode). */
export function tickQuiet(now = Date.now()) {
  const was = useQuietDrive.getState();
  if (!was.driving) return;
  const next = nextMotion(was, groundMph(8_000, now), now);
  const parked = !next.moving && next.slowSince != null && now - next.slowSince >= PARKED_MS;
  if (next !== was || parked !== was.parked) useQuietDrive.setState({ moving: next.moving, slowSince: next.slowSince, parked });
}

export function sayPassenger(passenger: boolean) {
  useQuietDrive.setState({ passenger });
}
