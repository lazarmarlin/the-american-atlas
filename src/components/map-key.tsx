/**
 * The map's key: what each fill, line and pin on the atlas map means, in the colors it's drawn in
 * (your own county and trail colors included). Opened from the Key chip by the map filters; the
 * place types (your pins' colors) have their own list beside it.
 */
import { X } from "lucide-react";

type Row = { label: string; line: string; swatch: React.ReactNode };

const fill = (color: string, opacity: number, edge?: string) => (
  <span className="block size-4 rounded-[3px] border" style={{ backgroundColor: hexAlpha(color, opacity), borderColor: edge ?? "transparent" }} />
);
const stroke = (color: string, dashed = false, width = 3) => (
  <span className="block h-0 w-5" style={{ borderTop: `${width}px ${dashed ? "dashed" : "solid"} ${color}` }} />
);
const dot = (color: string, ring = false) => <span className={"block size-3 rounded-full " + (ring ? "ring-2 ring-surface" : "")} style={{ background: color }} />;

function hexAlpha(hex: string, a: number) {
  const m = /^#([0-9a-f]{6})$/i.exec(hex);
  if (!m) return hex;
  const n = parseInt(m[1]!, 16);
  return `rgba(${(n >> 16) & 255}, ${(n >> 8) & 255}, ${n & 255}, ${a})`;
}

export function MapKey({ countyColor, ghostColor, onClose }: { countyColor: string; ghostColor: string; onClose: () => void }) {
  const rows: Row[] = [
    { label: "States", line: "Shade in as you visit more of each one.", swatch: fill("#8a857a", 0.35, "#8a857a") },
    { label: "Counties you've been to", line: "Filled in your county color (Settings).", swatch: fill(countyColor, 0.55, countyColor) },
    { label: "Numbered roads", line: "Interstates, US routes, state routes (the Roads switch).", swatch: stroke("#3d7ab5") },
    { label: "National parks and forests", line: "Darker green, with a bright edge.", swatch: fill("#3fa45b", 0.45, "#8ee0a4") },
    { label: "State parks", line: "Pale green.", swatch: fill("#c6efb0", 0.6, "#e7f8dc") },
    { label: "Reservations", line: "Blue, with a light edge.", swatch: fill("#3d7ab5", 0.35, "#d7e6f5") },
    { label: "Towns and cities", line: "Tan; gold around the one you've picked.", swatch: fill("#c4a484", 0.35, "#e2b15a") },
    { label: "Your places", line: "A pin each, colored by type (Show place types).", swatch: dot("#e0a040", true) },
    { label: "Trips", line: "Dashed: the way a trip went.", swatch: stroke("currentColor", true, 2) },
    { label: "Your ghost trail", line: "Where you've been while tracking.", swatch: stroke(ghostColor) },
    { label: "A friend's trail", line: "Gold, so it doesn't blend into yours.", swatch: stroke("#e2b15a") },
    { label: "Photos", line: "Where a photo was taken.", swatch: <span className="block size-4 rounded-[4px] border-2 border-surface bg-muted shadow-sm" /> },
    { label: "Friends", line: "Their faces, where they're sharing from.", swatch: <span className="block size-4 rounded-full border-2 border-surface bg-[#3d8fd4]" /> },
  ];
  return (
    <div role="dialog" aria-label="Map key" className="pointer-events-auto mt-1 w-[min(19rem,calc(100vw-2rem))] rounded-2xl border border-line bg-surface/97 p-3 shadow-lg backdrop-blur-sm">
      <div className="flex items-center justify-between">
        <p className="text-[11px] tracking-[0.14em] text-faint uppercase">Map key</p>
        <button type="button" onClick={onClose} aria-label="Close the key" className="-mr-1 grid size-7 place-items-center rounded-full text-muted">
          <X className="size-4" />
        </button>
      </div>
      <ul className="mt-1 grid max-h-[50vh] gap-2 overflow-y-auto">
        {rows.map((row) => (
          <li key={row.label} className="flex items-start gap-2.5">
            <span className="mt-0.5 grid w-5 shrink-0 place-items-center text-ink">{row.swatch}</span>
            <span className="min-w-0">
              <span className="block text-[13px] leading-tight">{row.label}</span>
              <span className="block text-[11px] leading-snug text-faint">{row.line}</span>
            </span>
          </li>
        ))}
      </ul>
    </div>
  );
}
