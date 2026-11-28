/** One of the game's drawings (src/lib/glyphs.ts) as an SVG, in one color. */
import type { CSSProperties } from "react";
import type { Glyph } from "@/lib/glyphs";

export function GlyphArt({ glyph, size, color, strokeWidth = 2, className, style }: { glyph: Glyph; size: number; color: string; strokeWidth?: number; className?: string; style?: CSSProperties }) {
  return (
    <svg viewBox="0 0 24 24" width={size} height={size} className={className} style={style} aria-hidden="true" fill="none" stroke={color} strokeWidth={strokeWidth} strokeLinecap="round" strokeLinejoin="round">
      {glyph.fill ? <path d={glyph.fill} fill={color} stroke="none" /> : null}
      {glyph.line ? <path d={glyph.line} /> : null}
    </svg>
  );
}
