/**
 * The Layers chip's picker: the usual map, satellite or terrain under everything, and 3D (the ground
 * raised and the map tilted; two fingers up or down tilt it more or less). See map-layers.ts.
 */
import { Box, Check, X } from "lucide-react";
import { MAP_BASES, useMapBase, type MapBase } from "@/lib/map-layers";
import { useTheme } from "@/lib/theme";

/**
 * A picture of each: the same spot (Emerald Bay, Lake Tahoe) as the app draws it, in the theme's
 * light or dark (public/map-previews, a few KB each).
 */
const preview = (base: MapBase, theme: "light" | "dark") => `/map-previews/${base}-${theme}.webp`;

export function MapLayersPicker({ onClose }: { onClose: () => void }) {
  const base = useMapBase((s) => s.base);
  const three = useMapBase((s) => s.three);
  const set = useMapBase((s) => s.set);
  const theme = useTheme((s) => s.theme) === "light" ? "light" : "dark";
  return (
    <div role="dialog" aria-label="Map layers" className="pointer-events-auto mt-1 w-[min(19rem,calc(100vw-2rem))] rounded-2xl border border-line bg-surface/97 p-3 shadow-lg backdrop-blur-sm">
      <div className="flex items-center justify-between">
        <p className="text-[11px] tracking-[0.14em] text-faint uppercase">Map layers</p>
        <button type="button" onClick={onClose} aria-label="Close map layers" className="-mr-1 grid size-7 place-items-center rounded-full text-muted">
          <X className="size-4" />
        </button>
      </div>
      <div role="radiogroup" aria-label="Under the map" className="mt-2 grid grid-cols-3 gap-2">
        {MAP_BASES.map((b) => (
          <button key={b.id} type="button" role="radio" aria-checked={base === b.id} onClick={() => set({ base: b.id })} className="text-center">
            <span className={"relative mx-auto block aspect-square w-full overflow-hidden rounded-xl border-2 bg-elevated " + (base === b.id ? "border-accent" : "border-line")}>
              <img src={preview(b.id, theme)} alt="" draggable={false} className="size-full object-cover select-none" />
              {base === b.id ? (
                <span className="absolute top-1 right-1 grid size-5 place-items-center rounded-full bg-accent text-accent-ink">
                  <Check className="size-3" strokeWidth={3} />
                </span>
              ) : null}
            </span>
            <span className={"mt-1 block text-[12px] " + (base === b.id ? "font-medium text-ink" : "text-muted")}>{b.name}</span>
          </button>
        ))}
      </div>
      <p className="mt-1.5 text-[11px] leading-snug text-faint">{MAP_BASES.find((b) => b.id === base)?.line}</p>
      <label className={"mt-3 flex items-center gap-2.5 rounded-xl border border-line px-3 py-2 " + (base === "map" ? "opacity-50" : "")}>
        <Box className="size-4 shrink-0 text-muted" aria-hidden />
        <span className="min-w-0 flex-1">
          <span className="block text-[13px] leading-tight">3D</span>
          <span className="block text-[11px] leading-snug text-faint">{base === "map" ? "With satellite or terrain." : "Hills stand up. Two fingers up or down to tilt."}</span>
        </span>
        <input type="checkbox" role="switch" checked={three && base !== "map"} disabled={base === "map"} onChange={(e) => set({ three: e.target.checked })} className="size-5 accent-[var(--color-accent)]" aria-label="3D" />
      </label>
    </div>
  );
}
