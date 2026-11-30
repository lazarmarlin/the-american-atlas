/** A naturalist glyph (art/glyphs, shipped as public/hunt-glyphs) where there is one; the emoji until then. */
import { GLYPH_NAMES } from "@/lib/glyph-names";

export function Glyph({ name, emoji = "", size = 24, className = "", alt = "" }: { name?: string | null; emoji?: string; size?: number; className?: string; alt?: string }) {
  if (name && GLYPH_NAMES.has(name)) {
    return <img src={`/hunt-glyphs/${name}.webp`} alt={alt} width={size} height={size} draggable={false} className={"inline-block shrink-0 object-contain align-middle " + className} />;
  }
  return (
    <span className={className} style={{ fontSize: Math.round(size * 0.85), lineHeight: 1 }} aria-hidden>
      {emoji}
    </span>
  );
}
