/** A naturalist glyph (art/glyphs, shipped as public/hunt-glyphs) where there is one; the emoji until then. */
import { useGlyphSrc } from "@/lib/live-glyphs";

/**
 * The app is dark: the sepia engravings are brightened to read on it. On paper (the newspaper, a
 * clipping, the pickup card) they show as drawn.
 */
export function Glyph({ name, emoji = "", size = 24, className = "", alt = "", paper = false }: { name?: string | null; emoji?: string; size?: number; className?: string; alt?: string; paper?: boolean }) {
  // A picture that came with the app, or a live one put on Cloudflare since (live-glyphs.ts).
  const src = useGlyphSrc(name);
  if (src) {
    return (
      <img
        src={src}
        alt={alt}
        width={size}
        height={size}
        draggable={false}
        className={"inline-block shrink-0 object-contain align-middle " + className}
        style={paper ? undefined : { filter: "brightness(1.65) contrast(1.08) drop-shadow(0 1px 1px rgba(0,0,0,0.5))" }}
      />
    );
  }
  return (
    <span className={className} style={{ fontSize: Math.round(size * 0.85), lineHeight: 1 }} aria-hidden>
      {emoji}
    </span>
  );
}
