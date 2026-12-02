/**
 * Screens inside a Basecamp tab (Money, Station): a row of big icon tabs, and under it, for a
 * screen that has them, a row of small sub-screen pills. Which one you were on is remembered.
 */
import { useEffect, useState } from "react";
import { Glyph } from "@/components/glyph";

export type Screen<T extends string> = { id: T; label: string; emoji: string; glyph?: string };

const remember = (key: string, value: string) => {
  try {
    localStorage.setItem(key, value);
  } catch {
    /* fine */
  }
};
const recall = (key: string) => {
  try {
    return localStorage.getItem(key);
  } catch {
    return null;
  }
};

/**
 * The screen and sub-screen state for a tab, remembered under `key`, and jumpable from elsewhere
 * with goToScreen(key, view, sub).
 */
export function useScreens<T extends string>(key: string, screens: Screen<T>[], subs: Partial<Record<T, { id: string; label: string }[]>>) {
  const [view, setView] = useState<T>(() => {
    const v = recall(`hunt-${key}-view`);
    return screens.some((x) => x.id === v) ? (v as T) : screens[0]!.id;
  });
  const [sub, setSub] = useState<Record<string, string>>(() => Object.fromEntries(Object.keys(subs).map((k) => [k, recall(`hunt-${key}-sub-${k}`) ?? subs[k as T]![0]!.id])));
  useEffect(() => {
    const go = (e: Event) => {
      const d = (e as CustomEvent<{ key: string; view: T; sub?: string }>).detail;
      if (d.key !== key) return;
      setView(d.view);
      if (d.sub) setSub((s) => ({ ...s, [d.view]: d.sub! }));
    };
    window.addEventListener("hunt-screen", go);
    return () => window.removeEventListener("hunt-screen", go);
  }, [key]);
  const pick = (v: T) => {
    setView(v);
    remember(`hunt-${key}-view`, v);
  };
  const pickSub = (id: string) => {
    setSub((s) => ({ ...s, [view]: id }));
    remember(`hunt-${key}-sub-${view}`, id);
  };
  return { view, sub: sub[view], pick, pickSub, subs: subs[view] };
}

/** Jump to a screen (and sub-screen) of a tab from anywhere: remembered, and switched if it's open. */
export function goToScreen(key: string, view: string, sub?: string) {
  remember(`hunt-${key}-view`, view);
  if (sub) remember(`hunt-${key}-sub-${view}`, sub);
  window.dispatchEvent(new CustomEvent("hunt-screen", { detail: { key, view, sub } }));
}

export function ScreenTabs<T extends string>({ label, screens, view, onPick, subs, sub, onSub }: { label: string; screens: Screen<T>[]; view: T; onPick: (v: T) => void; subs?: { id: string; label: string }[]; sub?: string; onSub: (id: string) => void }) {
  const cols = { 2: "grid-cols-2", 3: "grid-cols-3", 4: "grid-cols-4", 5: "grid-cols-5", 6: "grid-cols-6" }[screens.length] ?? "grid-cols-6";
  return (
    <>
      <div className={`mt-3 grid ${cols} gap-1`} role="tablist" aria-label={`${label} screens`}>
        {screens.map((v) => (
          <button
            key={v.id}
            type="button"
            role="tab"
            aria-selected={view === v.id}
            onClick={() => onPick(v.id)}
            className={"flex h-12 min-w-0 flex-col items-center justify-center gap-0.5 rounded-xl text-[11px] font-semibold " + (view === v.id ? "bg-ink text-bg" : "border border-line text-muted")}
          >
            {v.glyph ? <Glyph name={v.glyph} emoji={v.emoji} size={18} /> : <span aria-hidden className="text-base leading-none">{v.emoji}</span>}
            {v.label}
          </button>
        ))}
      </div>
      {subs ? (
        <div className="mt-2 flex gap-1 overflow-x-auto [scrollbar-width:none]" role="tablist" aria-label={`${screens.find((v) => v.id === view)!.label} screens`}>
          {subs.map((s) => (
            <button key={s.id} type="button" role="tab" aria-selected={sub === s.id} onClick={() => onSub(s.id)} className={"h-8 shrink-0 rounded-full px-3 text-[12px] font-semibold " + (sub === s.id ? "bg-accent text-accent-ink" : "text-muted")}>
              {s.label}
            </button>
          ))}
        </div>
      ) : null}
    </>
  );
}
