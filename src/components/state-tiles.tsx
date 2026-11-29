/**
 * The states as a grid of tiles, roughly where they sit on a map. Used by
 * the license plate game and the "Where am I?" guess in chat.
 */

import { STATE_TILES, TILE_NAMES } from "@/lib/state-tiles";

/** One tile per state. `look(abbr)` says how each is drawn. */
export function StateTiles({
  onTap,
  look,
  label,
  skip = [],
}: {
  onTap: (abbr: string) => void;
  look: (abbr: string) => { on: boolean; color?: string };
  label?: (abbr: string) => string;
  skip?: string[];
}) {
  return (
    <div className="grid gap-[3px]" style={{ gridTemplateColumns: "repeat(11, minmax(0, 1fr))" }}>
      {Array.from({ length: 8 * 11 }, (_, cell) => {
        const tile = STATE_TILES.find(([abbr, c, r]) => c === cell % 11 && r === Math.floor(cell / 11) && !skip.includes(abbr));
        if (!tile) return <span key={cell} />;
        const [abbr] = tile;
        const { on, color } = look(abbr);
        return (
          <button
            key={abbr}
            type="button"
            aria-pressed={on}
            aria-label={label ? label(abbr) : TILE_NAMES[abbr]}
            onClick={() => onTap(abbr)}
            className={"grid aspect-square place-items-center rounded-[5px] text-[10px] font-medium tracking-tight transition-colors " + (on ? (color ? "text-bg" : "bg-ink text-bg") : "bg-bg/70 text-faint active:bg-elevated")}
            style={on && color ? { background: color } : undefined}
          >
            {abbr}
          </button>
        );
      })}
    </div>
  );
}
