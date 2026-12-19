/**
 * Townsfolk tips (claude/new-players-and-wagers.md): one line from whoever would know, set off by what
 * just happened. At most one a session; each shows once; "No more tips" turns them all off; every tip
 * you've seen is kept for the field manual.
 */
import { create } from "zustand";

export type TipId = "bolted" | "bag-full" | "rain" | "full-moon" | "no-bait" | "no-road" | "wager-loss";
export const TIPS: Record<TipId, { who: string; text: string }> = {
  bolted: { who: "Hal Brandt", text: "A ghillie suit buys you one more shot before it runs." },
  "bag-full": { who: "Hal Brandt", text: "That’s all the bag holds of one thing. Sell extras on Squatchslist." },
  rain: { who: "Gordon Pike", text: "Gear breaks more in the wet. Get something waterproof, or a policy." },
  "full-moon": { who: "Walt Embry", text: "Full moon tonight. It brings out things you won’t see otherwise." },
  "no-bait": { who: "Luann", text: "Bait brings the rare ones. Cook it at your station and set it out at a spot." },
  "no-road": { who: "Nancy Greer", text: "The Long Road starts at the truck stop. Bring your walking shoes." },
  "wager-loss": { who: "Luann", text: "That’s the table, hon. Go catch something and come back tomorrow." },
};

const SEEN = "hunt-tips-seen";
const OFF = "hunt-tips-off";
const SESSION = "hunt-tip-this-session";
const read = <T,>(k: string, d: T): T => {
  try {
    const v = localStorage.getItem(k);
    return v ? (JSON.parse(v) as T) : d;
  } catch {
    return d;
  }
};
export const tipsSeen = (): TipId[] => read<TipId[]>(SEEN, []);
export const tipsOff = (): boolean => read<boolean>(OFF, false);
export function setTipsOff(off: boolean) {
  try {
    localStorage.setItem(OFF, JSON.stringify(off));
  } catch {
    // Fine.
  }
  if (off) useTip.setState({ tip: null });
}

export const useTip = create<{ tip: TipId | null }>(() => ({ tip: null }));

/** Something happened that a tip is for: shows it if it's new, tips are on, and none has shown this session. */
export function tip(id: TipId) {
  if (typeof window === "undefined" || tipsOff() || useTip.getState().tip) return;
  const seen = tipsSeen();
  if (seen.includes(id)) return;
  try {
    if (sessionStorage.getItem(SESSION)) return;
    sessionStorage.setItem(SESSION, id);
    localStorage.setItem(SEEN, JSON.stringify([...seen, id]));
  } catch {
    return;
  }
  useTip.setState({ tip: id });
}
