# Cryptid Hunt art

**Style:** old naturalist engraving. Fine ink line work on cream paper, mostly black and gray, with one
small hint of color per creature (Mothman's red eyes, say). Full body, centered, about the same scale,
light from the upper left, roughly a three-quarter view, with a clear outline (it becomes the "???"
silhouette). Traditional figures of living cultures (marked `sacred` in the catalog) get something that
stands for the story, such as a trail at night or a pattern, not a drawing of the figure.

**Adding a drawing**

1. Save the drawing, any size and square is best, on plain paper with nothing touching the edges.
2. Run `python3 scripts/prep-cryptid-art.py <drawing> <creature-id>`. The id is in
   `src/lib/cryptid-catalog.ts`, for example `jackalope`. It cuts the paper away and writes
   `<id>.webp` (512 px) and `<id>-t.webp` (160 px) here.
3. Commit and merge. The next deploy puts new or changed drawings on Cloudflare R2
   (`scripts/sync-cryptid-art.mjs`), and phones download each one once and keep it.

Replacing a drawing works the same way. Phones pick up the new version and drop the old one.
