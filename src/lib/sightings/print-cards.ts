/**
 * Printable SIGHTINGS: a PDF of Letter pages, nine cards a page at real size (2.5 × 3.5 in) with cut
 * marks, the same drawing as the app's cards (draw-card.ts). Optional: card backs (each back page
 * mirrors its front, for double-sided printing, flipped on the long edge), the Haunt and Clock cards,
 * and the rulebook.
 *
 * The PDF is put together here (one JPEG per page), so no PDF library is needed.
 */
import { HAUNT_KINDS, RULES, cardOf } from "@/lib/sightings/cards";
import { CARD_INK, CARD_SANS, CARD_SERIF, drawCard, drawCardBack, drawClockCard, drawHauntCard, loadCardFonts, wrapLines } from "@/lib/sightings/draw-card";
import { cardArt, cardExtras, hauntArt } from "@/lib/sightings/card-images";
import { GUIDE, PRINT_PAGES, type GuideBlock, type Span } from "@/lib/sightings/guide";

const DPI = 240;
const PAGE = { w: 8.5 * DPI, h: 11 * DPI };
const CARD = { w: 2.5 * DPI, h: 3.5 * DPI };
const GRID = { x: (PAGE.w - CARD.w * 3) / 2, y: (PAGE.h - CARD.h * 3) / 2 };

type Face = { kind: "card"; id: string } | { kind: "back" } | { kind: "haunt"; haunt: (typeof HAUNT_KINDS)[number] } | { kind: "clock" };

export type PrintOptions = {
  /** Card ids, repeats included (a deck prints each copy). */
  cards: string[];
  backs: boolean;
  /** The 8 Haunts and the Clock & Sky card. */
  extras: boolean;
  rules: boolean;
  /** The beginner's guide, after the cards. */
  guide?: boolean;
  /** Called with 0..1 as pages are drawn. */
  progress?: (done: number) => void;
};

function page(): { canvas: HTMLCanvasElement; ctx: CanvasRenderingContext2D } {
  const canvas = document.createElement("canvas");
  canvas.width = PAGE.w;
  canvas.height = PAGE.h;
  const ctx = canvas.getContext("2d")!;
  ctx.fillStyle = "#ffffff";
  ctx.fillRect(0, 0, PAGE.w, PAGE.h);
  return { canvas, ctx };
}

/** Short cut lines in the margins, along every card edge. */
function cutMarks(ctx: CanvasRenderingContext2D) {
  ctx.strokeStyle = "#999";
  ctx.lineWidth = 1.5;
  const len = 0.18 * DPI;
  for (let i = 0; i <= 3; i++) {
    const x = GRID.x + i * CARD.w;
    const y = GRID.y + i * CARD.h;
    for (const [x1, y1, x2, y2] of [
      [x, GRID.y - len - 6, x, GRID.y - 6],
      [x, GRID.y + 3 * CARD.h + 6, x, GRID.y + 3 * CARD.h + 6 + len],
      [GRID.x - len - 6, y, GRID.x - 6, y],
      [GRID.x + 3 * CARD.w + 6, y, GRID.x + 3 * CARD.w + 6 + len, y],
    ] as const) {
      ctx.beginPath();
      ctx.moveTo(x1, y1);
      ctx.lineTo(x2, y2);
      ctx.stroke();
    }
  }
}

async function drawFace(ctx: CanvasRenderingContext2D, face: Face, x: number, y: number) {
  if (face.kind === "back") drawCardBack(ctx, x, y, CARD.w);
  else if (face.kind === "haunt") drawHauntCard(ctx, face.haunt, x, y, CARD.w, await hauntArt(face.haunt));
  else if (face.kind === "clock") drawClockCard(ctx, x, y, CARD.w);
  else {
    const card = cardOf(face.id);
    drawCard(ctx, card, x, y, CARD.w, await cardArt(card), await cardExtras(card));
  }
}

function footer(ctx: CanvasRenderingContext2D, text: string) {
  ctx.fillStyle = "#888";
  ctx.font = `500 ${0.1 * DPI}px ${CARD_SANS}`;
  ctx.textAlign = "center";
  ctx.fillText(text, PAGE.w / 2, PAGE.h - 0.12 * DPI);
  ctx.textAlign = "left";
}

/** The rulebook on Letter pages, in two columns. */
function rulePages(): HTMLCanvasElement[] {
  const pages: HTMLCanvasElement[] = [];
  const margin = 0.6 * DPI;
  const gutter = 0.35 * DPI;
  const colW = (PAGE.w - margin * 2 - gutter) / 2;
  const body = 0.115 * DPI;
  const lead = body * 1.38;
  let cur = page();
  let col = 0;
  let y = margin;
  const top = () => (pages.length === 0 ? margin + 0.75 * DPI : margin);
  const newCol = () => {
    col += 1;
    if (col > 1) {
      footer(cur.ctx, `SIGHTINGS · Rules · page ${pages.length + 1}`);
      pages.push(cur.canvas);
      cur = page();
      col = 0;
    }
    y = top();
  };
  // Title.
  cur.ctx.fillStyle = CARD_INK;
  cur.ctx.font = `600 ${0.42 * DPI}px ${CARD_SERIF}`;
  cur.ctx.fillText("SIGHTINGS", margin, margin + 0.38 * DPI);
  cur.ctx.font = `500 ${0.13 * DPI}px ${CARD_SANS}`;
  cur.ctx.fillStyle = "#6b5d48";
  cur.ctx.fillText("THE CRYPTID CARD GAME · RULES", margin, margin + 0.6 * DPI);
  y = top();
  for (const section of RULES) {
    const x = () => margin + col * (colW + gutter);
    if (y + lead * 3 > PAGE.h - margin) newCol();
    cur.ctx.fillStyle = "#5a1d1a";
    cur.ctx.font = `600 ${0.17 * DPI}px ${CARD_SERIF}`;
    cur.ctx.fillText(section.title, x(), y + 0.17 * DPI);
    y += 0.3 * DPI;
    for (const para of section.body) {
      cur.ctx.font = `400 ${body}px ${CARD_SANS}`;
      for (const line of wrapLines(cur.ctx, para, colW)) {
        if (y + lead > PAGE.h - margin) newCol();
        cur.ctx.fillStyle = CARD_INK;
        cur.ctx.font = `400 ${body}px ${CARD_SANS}`;
        cur.ctx.fillText(line, x(), y + body);
        y += lead;
      }
      y += body * 0.6;
    }
    y += body * 0.8;
  }
  footer(cur.ctx, `SIGHTINGS · Rules · page ${pages.length + 1}`);
  pages.push(cur.canvas);
  return pages;
}


// The beginner's guide: one wide column, so its tables fit.
type Tok = { text: string; font: string; w: number; gap: number };
const GUIDE_SIZE = 0.118 * DPI;
const fontOf = (s: Span, size: number, bold = false) => (s.i ? `italic 400 ${size}px ${CARD_SERIF}` : `${s.b || bold ? 600 : 400} ${size}px ${CARD_SANS}`);

/** Spans broken into lines no wider than `maxW`. */
function richLines(ctx: CanvasRenderingContext2D, spans: Span[], maxW: number, size: number, bold = false): Tok[][] {
  const toks: Tok[] = [];
  let pendingGap = false;
  for (const span of spans) {
    const font = fontOf(span, size, bold);
    ctx.font = font;
    for (const piece of span.text.split(/(\s+)/)) {
      if (!piece) continue;
      if (/^\s+$/.test(piece)) {
        pendingGap = true;
        continue;
      }
      toks.push({ text: piece, font, w: ctx.measureText(piece).width, gap: pendingGap && toks.length ? ctx.measureText(" ").width : 0 });
      pendingGap = false;
    }
  }
  const lines: Tok[][] = [];
  let line: Tok[] = [];
  let w = 0;
  for (const t of toks) {
    if (line.length && w + t.gap + t.w > maxW) {
      lines.push(line);
      line = [];
      w = 0;
    }
    const tok = line.length ? t : { ...t, gap: 0 };
    line.push(tok);
    w += tok.gap + tok.w;
  }
  if (line.length) lines.push(line);
  return lines;
}

function drawLine(ctx: CanvasRenderingContext2D, line: Tok[], x: number, baseline: number, color: string) {
  ctx.fillStyle = color;
  for (const t of line) {
    x += t.gap;
    ctx.font = t.font;
    ctx.fillText(t.text, x, baseline);
    x += t.w;
  }
}

function guidePages(): HTMLCanvasElement[] {
  const pages: HTMLCanvasElement[] = [];
  const margin = 0.75 * DPI;
  const width = PAGE.w - margin * 2;
  const size = GUIDE_SIZE;
  const lead = size * 1.45;
  const bottom = PAGE.h - margin;
  let cur = page();
  let y = margin;
  const finish = () => {
    footer(cur.ctx, `SIGHTINGS · A beginner's guide · page ${pages.length + 1}`);
    pages.push(cur.canvas);
  };
  const ensure = (h: number) => {
    if (y + h > bottom) {
      finish();
      cur = page();
      y = margin;
    }
  };
  const para = (spans: Span[], x: number, w: number, color = CARD_INK) => {
    for (const line of richLines(cur.ctx, spans, w, size)) {
      ensure(lead);
      drawLine(cur.ctx, line, x, y + size, color);
      y += lead;
    }
  };
  const table = (b: Extract<GuideBlock, { t: "table" }>) => {
    const ctx = cur.ctx;
    const cols = b.head.length;
    const pad = 0.06 * DPI;
    const tsize = size * 0.92;
    const tlead = tsize * 1.35;
    // Width: each column's longest cell, capped, then scaled to the page.
    const natural = Array.from({ length: cols }, (_, j) => {
      let most = 0;
      for (const row of [b.head, ...b.rows]) {
        const text = (row[j] ?? []).map((s) => s.text).join("");
        ctx.font = `400 ${tsize}px ${CARD_SANS}`;
        most = Math.max(most, Math.min(ctx.measureText(text).width, width * 0.55));
      }
      return Math.max(most, 0.6 * DPI) + pad * 2;
    });
    const total = natural.reduce((a, b) => a + b, 0);
    const widths = natural.map((n) => (n * width) / total);
    const layout = (row: Span[][], bold: boolean) => {
      const lines = row.map((c, j) => richLines(ctx, c, widths[j]! - pad * 2, tsize, bold));
      return { lines, h: Math.max(1, ...lines.map((l) => l.length)) * tlead + pad * 2 };
    };
    const drawRow = (row: Span[][], bold: boolean, fill: string | null) => {
      const { lines, h } = layout(row, bold);
      ensure(h);
      if (fill) {
        cur.ctx.fillStyle = fill;
        cur.ctx.fillRect(margin, y, width, h);
      }
      let x = margin;
      lines.forEach((cell, j) => {
        cell.forEach((line, k) => drawLine(cur.ctx, line, x + pad, y + pad + tsize + k * tlead, CARD_INK));
        x += widths[j]!;
      });
      cur.ctx.strokeStyle = "#cdbf9f";
      cur.ctx.lineWidth = 1.5;
      cur.ctx.beginPath();
      cur.ctx.moveTo(margin, y + h);
      cur.ctx.lineTo(margin + width, y + h);
      cur.ctx.stroke();
      y += h;
    };
    // Keep the header with at least its first row.
    ensure(layout(b.head, true).h + (b.rows[0] ? layout(b.rows[0], false).h : 0));
    drawRow(b.head, true, "#efe6d2");
    for (const row of b.rows) {
      if (y + layout(row, false).h > bottom) {
        ensure(Infinity);
        drawRow(b.head, true, "#efe6d2");
      }
      drawRow(row, false, null);
    }
  };
  // Title.
  cur.ctx.fillStyle = CARD_INK;
  cur.ctx.font = `600 ${0.42 * DPI}px ${CARD_SERIF}`;
  cur.ctx.fillText("SIGHTINGS", margin, margin + 0.38 * DPI);
  cur.ctx.font = `500 ${0.13 * DPI}px ${CARD_SANS}`;
  cur.ctx.fillStyle = "#6b5d48";
  cur.ctx.fillText("A BEGINNER'S GUIDE · FOR PLAYERS NEW TO CARD GAMES", margin, margin + 0.6 * DPI);
  y = margin + 0.85 * DPI;
  for (const section of GUIDE) {
    if (section.title) {
      ensure(0.42 * DPI + lead * 3);
      y += 0.12 * DPI;
      cur.ctx.fillStyle = "#5a1d1a";
      cur.ctx.font = `600 ${0.2 * DPI}px ${CARD_SERIF}`;
      cur.ctx.fillText(section.title, margin, y + 0.2 * DPI);
      y += 0.32 * DPI;
    }
    for (const b of section.blocks) {
      if (b.t === "h3") {
        ensure(0.3 * DPI + lead * 2);
        y += 0.06 * DPI;
        cur.ctx.fillStyle = "#3d3428";
        cur.ctx.font = `600 ${0.145 * DPI}px ${CARD_SERIF}`;
        cur.ctx.fillText(b.text, margin, y + 0.145 * DPI);
        y += 0.24 * DPI;
      } else if (b.t === "p") {
        para(b.spans, margin, width);
        y += size * 0.55;
      } else if (b.t === "ul" || b.t === "ol") {
        const indent = 0.22 * DPI;
        b.items.forEach((item, k) => {
          ensure(lead);
          cur.ctx.fillStyle = "#5a1d1a";
          cur.ctx.font = `600 ${size}px ${CARD_SANS}`;
          cur.ctx.fillText(b.t === "ul" ? "•" : `${k + 1}.`, margin + 0.04 * DPI, y + size);
          para(item, margin + indent, width - indent);
          y += size * 0.3;
        });
        y += size * 0.4;
      } else if (b.t === "code") {
        const rows = b.text.split("\n");
        const csize = size * 0.9;
        const h = rows.length * csize * 1.3 + 0.16 * DPI;
        ensure(h);
        cur.ctx.fillStyle = "#f3ecdc";
        cur.ctx.fillRect(margin, y, width, h);
        cur.ctx.fillStyle = CARD_INK;
        cur.ctx.font = `500 ${csize}px "Courier New", monospace`;
        rows.forEach((r, k) => cur.ctx.fillText(r, margin + 0.12 * DPI, y + 0.08 * DPI + csize + k * csize * 1.3));
        y += h + size * 0.6;
      } else if (b.t === "table") {
        table(b);
        y += size * 0.8;
      }
    }
  }
  finish();
  return pages;
}

function jpeg(canvas: HTMLCanvasElement): Promise<Uint8Array> {
  return new Promise((resolve, reject) =>
    canvas.toBlob(
      (blob) => (blob ? blob.arrayBuffer().then((b) => resolve(new Uint8Array(b)), reject) : reject(new Error("Couldn't draw a page."))),
      "image/jpeg",
      0.88,
    ),
  );
}

/** A PDF of full-page JPEGs (Letter). */
export function pdfOf(pages: Uint8Array[], w = PAGE.w, h = PAGE.h): Blob {
  const enc = new TextEncoder();
  const parts: Uint8Array[] = [];
  const offsets: number[] = [];
  let size = 0;
  const push = (data: Uint8Array | string) => {
    const bytes = typeof data === "string" ? enc.encode(data) : data;
    parts.push(bytes);
    size += bytes.length;
  };
  const obj = (n: number, body: () => void) => {
    offsets[n] = size;
    push(`${n} 0 obj\n`);
    body();
    push("\nendobj\n");
  };
  push("%PDF-1.4\n%\u00e2\u00e3\u00cf\u00d3\n");
  const count = pages.length;
  // 1: catalog, 2: pages, then 3 objects a page: page, contents, image.
  const kids = pages.map((_, i) => `${3 + i * 3} 0 R`).join(" ");
  obj(1, () => push("<< /Type /Catalog /Pages 2 0 R >>"));
  obj(2, () => push(`<< /Type /Pages /Kids [${kids}] /Count ${count} >>`));
  pages.forEach((img, i) => {
    const pageN = 3 + i * 3;
    const draw = `q 612 0 0 792 0 0 cm /Im${i} Do Q`;
    obj(pageN, () => push(`<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Resources << /XObject << /Im${i} ${pageN + 2} 0 R >> >> /Contents ${pageN + 1} 0 R >>`));
    obj(pageN + 1, () => push(`<< /Length ${draw.length} >>\nstream\n${draw}\nendstream`));
    obj(pageN + 2, () => {
      push(`<< /Type /XObject /Subtype /Image /Width ${w} /Height ${h} /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length ${img.length} >>\nstream\n`);
      push(img);
      push("\nendstream");
    });
  });
  const xref = size;
  const total = 3 + count * 3;
  let table = `xref\n0 ${total}\n0000000000 65535 f \n`;
  for (let n = 1; n < total; n++) table += `${String(offsets[n]).padStart(10, "0")} 00000 n \n`;
  push(table);
  push(`trailer\n<< /Size ${total} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF\n`);
  return new Blob(parts as BlobPart[], { type: "application/pdf" });
}

/** Draws the sheets and returns the PDF. */
export async function printableCards(opts: PrintOptions): Promise<Blob> {
  await loadCardFonts();
  const faces: Face[] = opts.cards.map((id) => ({ kind: "card", id }));
  if (opts.extras) {
    for (const haunt of HAUNT_KINDS) faces.push({ kind: "haunt", haunt });
    faces.push({ kind: "clock" });
  }
  const sheets = Math.ceil(faces.length / 9);
  const guide = opts.guide ? guidePages() : [];
  const totalPages = sheets * (opts.backs ? 2 : 1) + (opts.rules ? PRINT_PAGES.rules : 0) + guide.length;
  const out: Uint8Array[] = [];
  const tick = () => opts.progress?.(out.length / Math.max(1, totalPages));
  // Load the art first (all at once), then draw.
  await Promise.all(faces.map((f) => (f.kind === "card" ? cardArt(cardOf(f.id)) : null)));
  for (let s = 0; s < sheets; s++) {
    const chunk = faces.slice(s * 9, s * 9 + 9);
    const front = page();
    for (let i = 0; i < chunk.length; i++) await drawFace(front.ctx, chunk[i]!, GRID.x + (i % 3) * CARD.w, GRID.y + Math.floor(i / 3) * CARD.h);
    cutMarks(front.ctx);
    footer(front.ctx, `SIGHTINGS · sheet ${s + 1} of ${sheets} · print at 100% (actual size)`);
    out.push(await jpeg(front.canvas));
    tick();
    if (opts.backs) {
      // Mirrored left to right, so each back lands behind its front when flipped on the long edge.
      const back = page();
      for (let i = 0; i < chunk.length; i++) drawCardBack(back.ctx, GRID.x + (2 - (i % 3)) * CARD.w, GRID.y + Math.floor(i / 3) * CARD.h, CARD.w);
      cutMarks(back.ctx);
      out.push(await jpeg(back.canvas));
      tick();
    }
  }
  // The rulebook and the guide go last, so the card sheets start on page 1 and every front keeps its
  // back on the other side of the paper, however many pages they take.
  for (const p of [...(opts.rules ? rulePages() : []), ...guide]) {
    out.push(await jpeg(p));
    tick();
  }
  return pdfOf(out);
}
