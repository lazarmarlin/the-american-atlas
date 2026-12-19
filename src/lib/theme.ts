/**
 * The look (Settings › Map & look): follow the phone (light or dark), always light or dark, or one of
 * the colored themes (PALETTES: Lake, Pine, Dusk, Highway… on dark; Desert, Glacier… on light). This device only.
 * Put on <html data-theme="light|dark"> (light or dark underneath: the map, the glyphs) and
 * <html data-palette="…"> for a colored one (styles.css swaps the colors), in the browser's theme
 * color, and in the status bar on the phone.
 */
import { create } from "zustand";

export type Theme = "light" | "dark";
export type Palette = "hollow" | "lake" | "pine" | "dusk" | "desert" | "highway" | "redwood" | "aurora" | "neon" | "ocean" | "glacier" | "prairie" | "coral";
export type ThemePref = "system" | Theme | Palette;

/** The colored themes: what they're called, light or dark underneath, and their colors for the picker and the bars. */
export const PALETTES: { id: Palette; name: string; base: Theme; bg: string; accent: string }[] = [
  { id: "hollow", name: "Hollow Creek", base: "light", bg: "#f3ecdb", accent: "#8a3b2e" },
  { id: "lake", name: "Lake", base: "dark", bg: "#0e1620", accent: "#3b9cf0" },
  { id: "pine", name: "Pine", base: "dark", bg: "#0f1812", accent: "#4fbf74" },
  { id: "dusk", name: "Dusk", base: "dark", bg: "#15121c", accent: "#b07cf0" },
  { id: "desert", name: "Desert", base: "light", bg: "#f6ecdc", accent: "#c8641e" },
  { id: "highway", name: "Highway", base: "dark", bg: "#141516", accent: "#f2c230" },
  { id: "redwood", name: "Redwood", base: "dark", bg: "#1a1210", accent: "#e2714b" },
  { id: "aurora", name: "Aurora", base: "dark", bg: "#0d1718", accent: "#3fd6bf" },
  { id: "neon", name: "Neon", base: "dark", bg: "#120d16", accent: "#ff4fa3" },
  { id: "ocean", name: "Deep Sea", base: "dark", bg: "#0a1222", accent: "#f2a33a" },
  { id: "glacier", name: "Glacier", base: "light", bg: "#eef4f8", accent: "#1d68a8" },
  { id: "prairie", name: "Prairie", base: "light", bg: "#f3f2e2", accent: "#4a7118" },
  { id: "coral", name: "Coral", base: "light", bg: "#fbf0ec", accent: "#bd3346" },
];
const paletteOf = (pref: ThemePref) => PALETTES.find((p) => p.id === pref) ?? null;
const PREFS: ThemePref[] = ["system", "light", "dark", ...PALETTES.map((p) => p.id)];
const KEY = "atlas.theme";

const readPref = (): ThemePref => {
  try {
    const v = localStorage.getItem(KEY);
    return PREFS.includes(v as ThemePref) ? (v as ThemePref) : "system";
  } catch {
    return "system";
  }
};
const systemTheme = (): Theme => (typeof window !== "undefined" && window.matchMedia?.("(prefers-color-scheme: light)").matches ? "light" : "dark");
const resolve = (pref: ThemePref): Theme => (pref === "system" ? systemTheme() : (paletteOf(pref)?.base ?? (pref as Theme)));

/** The colors each theme's chrome takes (the browser bar, the status bar). */
export const THEME_BG: Record<Theme, string> = { dark: "#121410", light: "#f5f1e8" };

function apply(theme: Theme, pref: ThemePref = useTheme.getState().pref) {
  if (typeof document === "undefined") return;
  const el = document.documentElement;
  el.dataset.theme = theme;
  const palette = paletteOf(pref);
  if (palette) el.dataset.palette = palette.id;
  else delete el.dataset.palette;
  el.style.colorScheme = theme;
  document.querySelector('meta[name="theme-color"]')?.setAttribute("content", palette?.bg ?? THEME_BG[theme]);
  // The phone's status and navigation bars: dark icons on light, light icons on dark.
  void import("@capacitor/core")
    .then(async ({ Capacitor, SystemBars, SystemBarsStyle }) => {
      if (!Capacitor.isNativePlatform()) return;
      await SystemBars.setStyle({ style: theme === "light" ? SystemBarsStyle.Light : SystemBarsStyle.Dark });
    })
    .catch(() => {});
}

type State = { pref: ThemePref; theme: Theme; setPref: (pref: ThemePref) => void };

export const useTheme = create<State>((set) => ({
  pref: typeof window === "undefined" ? "system" : readPref(),
  theme: typeof window === "undefined" ? "dark" : resolve(readPref()),
  setPref: (pref) => {
    try {
      localStorage.setItem(KEY, pref);
    } catch {
      // Storage blocked: it lasts this visit.
    }
    const theme = resolve(pref);
    set({ pref, theme });
    apply(theme, pref);
  },
}));

/** The theme right now (outside React). */
export const currentTheme = (): Theme => useTheme.getState().theme;

let started = false;
/** Put the theme on the page and follow the phone's setting when it changes (once, at start). */
export function startTheme() {
  if (started || typeof window === "undefined") return;
  started = true;
  apply(useTheme.getState().theme, useTheme.getState().pref);
  window.matchMedia?.("(prefers-color-scheme: light)").addEventListener?.("change", () => {
    const { pref } = useTheme.getState();
    if (pref !== "system") return;
    const theme = systemTheme();
    useTheme.setState({ theme });
    apply(theme, pref);
  });
}

/** Run in <head> before the page draws, so a light-mode page doesn't flash dark first. */
export const THEME_BOOT = `try{var p=localStorage.getItem("${KEY}");var pal=${JSON.stringify(Object.fromEntries(PALETTES.map((x) => [x.id, x.base])))};var d=document.documentElement;var t=p==="light"||p==="dark"?p:pal[p]?pal[p]:(matchMedia("(prefers-color-scheme: light)").matches?"light":"dark");d.dataset.theme=t;if(pal[p])d.dataset.palette=p;d.style.colorScheme=t;}catch(e){}`;
