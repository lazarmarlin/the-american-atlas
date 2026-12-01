/** Your home on the phone: what the server says (myHome), and whether to show its pin on your map. */
import { create } from "zustand";
import type { Home } from "@/lib/home";

const SHOW_KEY = "atlas.home-pin";

type HomeState = {
  home: Home | null;
  show: boolean;
  set: (home: Home) => void;
  setShow: (show: boolean) => void;
};

function readShow() {
  try {
    return localStorage.getItem(SHOW_KEY) !== "off";
  } catch {
    return true;
  }
}

export const useHome = create<HomeState>((set) => ({
  home: null,
  show: typeof window === "undefined" ? true : readShow(),
  set: (home) => set({ home }),
  setShow: (show) => {
    try {
      localStorage.setItem(SHOW_KEY, show ? "on" : "off");
    } catch {
      /* fine */
    }
    set({ show });
  },
}));

let loading: Promise<void> | null = null;
/** Ask the server once (again when `fresh`). Signed out or offline: no home. */
export function loadHome(fresh = false): Promise<void> {
  if (loading && !fresh) return loading;
  loading = import("@/lib/home")
    .then(({ myHome }) => myHome())
    .then((home) => useHome.getState().set(home))
    .catch(() => {
      loading = null;
    });
  return loading;
}
