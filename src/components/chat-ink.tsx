// Drawing on the chat: ink right over the messages. Tap the pen (in the chat's header) and the chat
// turns to glass: draw with one finger, scroll with two. Or long-press a message → Mark up, to draw
// on that one message exactly. Each drawing is a sealed message of its own, never shown as one:
// every stroke is pinned to the message it started on (or, marking up, to that bubble), so it lands
// in the same place on any phone. Pick any color; a small badge with the artist's initial (in their
// own color) says who drew what. Ink stays, fading as it gets older. While someone draws, the
// others watch it appear (the live pointer, carried by the chat's presence beat).
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type RefObject } from "react";
import { createPortal } from "react-dom";
import { Eraser, Eye, EyeOff, PenLine, Undo2 } from "lucide-react";
import { create } from "zustand";
import { splitTag } from "@/lib/chat-tags";
import type { Thread } from "@/lib/messages";

/**
 * [the message it's pinned to, color, points "x y x y …", how (else the drawing's `m`)]:
 *  "p" drawn on or around a bubble on the left: pixels from the bubble's top-left corner, so a circle
 *      stays around its message on any phone;
 *  "e" drawn on or around a bubble, measured from its edges: a bubble's size differs from phone to
 *      phone (fonts, screen width, how its words wrap), so pixels from one corner slid the ink
 *      sideways (off the screen, even). Each coordinate says where it is against the bubble:
 *      before it (−px from its near edge), over it (1000 + thousandths of the bubble), or past it
 *      (3000 + px from its far edge). A circle around a message stays around it at any size, and
 *      a smile beside it stays beside it;
 *  "c" drawn in the open: x in thousandths of the chat's width when drawn (the tag's `w`; older ones
 *      have none and are read as drawn on a phone), y in pixels below the row's top. Shown at the
 *      size it was drawn, centered, so it never stretches;
 *  "b" marking up one bubble: x and y in thousandths of the bubble.
 */
export type StrokeKind = "p" | "e" | "c" | "b";
export type Stroke = [string, string, string] | [string, string, string, StrokeKind];
/** `z`: the size of each bubble the strokes were pinned to, on the artist's screen, so the drawing can be
 *  rebuilt at its own size on a phone where that bubble wraps differently. */
export type InkTag = { m: "c" | "b"; s: Stroke[]; w?: number; z?: Record<string, [number, number]> };
/** The width older open drawings are read at. */
const PHONE_W = 400;

export const INK_COLORS = ["#e03131", "#f08c00", "#fab005", "#2f9e44", "#1c7ed6", "#7048e8", "#e64980", "#212529", "#f8f9fa"];
const WIDTH = 3;

export function readInk(body: string): InkTag | null {
  const { tag, value } = splitTag(body);
  if (tag !== "ink") return null;
  return parseInk(value);
}
function parseInk(value: string): InkTag | null {
  try {
    const t = JSON.parse(value) as InkTag;
    if ((t.m !== "c" && t.m !== "b") || !Array.isArray(t.s)) return null;
    const s = t.s.filter((k) => Array.isArray(k) && typeof k[0] === "string" && /^#[0-9a-f]{6}$/i.test(String(k[1])) && /^[-0-9 ]{1,8000}$/.test(String(k[2])) && (k[3] === undefined || k[3] === "p" || k[3] === "e" || k[3] === "c" || k[3] === "b"));
    const w = typeof t.w === "number" && t.w >= 200 && t.w <= 4000 ? Math.round(t.w) : undefined;
    const z: Record<string, [number, number]> = {};
    if (t.z && typeof t.z === "object") {
      for (const [id, v] of Object.entries(t.z).slice(0, 60)) if (Array.isArray(v) && v.length === 2 && v.every((n) => typeof n === "number" && n > 0 && n < 5000)) z[id] = [v[0], v[1]];
    }
    return s.length ? { m: t.m, s, ...(w ? { w } : {}), ...(Object.keys(z).length ? { z } : {}) } : null;
  } catch {
    return null;
  }
}
export const inkBody = (tag: InkTag) => `✏️ Drew on the chat\nink:${JSON.stringify(tag)}`;

/** Each person's own color for their badge (the ink can be any color; this says who). */
const BADGE = ["#c2410c", "#0f766e", "#7c3aed", "#be185d", "#1d4ed8", "#15803d", "#a16207", "#475569"];
export function badgeColor(id: string) {
  let h = 0;
  for (const ch of id) h = (h * 31 + ch.charCodeAt(0)) >>> 0;
  return BADGE[h % BADGE.length]!;
}

type Drawing = false | { mode: "c" } | { mode: "b"; id: string };
type InkState = { drawing: Drawing; color: string; hidden: Record<string, boolean>; undo: number; eraser: boolean; gone: string[] };
export const useInk = create<InkState>(() => ({ drawing: false, color: INK_COLORS[0]!, hidden: readHidden(), undo: 0, eraser: false, gone: readGone() }));
/** Other people's drawings you erased: gone on this device (theirs to keep). */
function readGone(): string[] {
  try {
    return JSON.parse(localStorage.getItem("atlas-ink-gone") || "[]") as string[];
  } catch {
    return [];
  }
}
function hideForMe(id: string) {
  const gone = [...useInk.getState().gone.filter((x) => x !== id), id].slice(-2000);
  useInk.setState({ gone });
  try {
    localStorage.setItem("atlas-ink-gone", JSON.stringify(gone));
  } catch {
    /* fine */
  }
}
/** Ink may go this far below the last message, no further (so drawing never stretches the chat). */
const BELOW = 28;
/** The bottom of the messages themselves (not this layer), in content coordinates. */
function contentBottom(box: HTMLElement) {
  let bottom = 0;
  for (const el of Array.from(box.children) as HTMLElement[]) {
    if (el.dataset.inkLayer !== undefined) continue;
    bottom = Math.max(bottom, el.offsetTop + el.offsetHeight);
  }
  return bottom;
}
function readHidden(): Record<string, boolean> {
  try {
    return JSON.parse(localStorage.getItem("atlas-ink-hidden") || "{}") as Record<string, boolean>;
  } catch {
    return {};
  }
}
function setHidden(key: string, on: boolean) {
  const hidden = { ...useInk.getState().hidden, [key]: on };
  useInk.setState({ hidden });
  try {
    localStorage.setItem("atlas-ink-hidden", JSON.stringify(hidden));
  } catch {
    /* fine */
  }
}
/** Long-press → Mark up: draw on that one message. */
export const markUp = (id: string) => useInk.setState({ drawing: { mode: "b", id } });

type InkRow = { id: string; fromId: string; fromName: string; at: number; body: string };
type Box = { x: number; y: number; w: number; h: number };

/** Where things are inside the scrolling messages (content coordinates, so ink scrolls with them). */
function within(box: HTMLElement, el: Element): Box {
  const r = el.getBoundingClientRect();
  const b = box.getBoundingClientRect();
  return { x: r.left - b.left + box.scrollLeft, y: r.top - b.top + box.scrollTop, w: r.width, h: r.height };
}
const rowEl = (box: HTMLElement, id: string) => box.querySelector<HTMLElement>(`#chat-${CSS.escape(id)}`);
const bubbleEl = (box: HTMLElement, id: string) => box.querySelector<HTMLElement>(`[data-bubble="${CSS.escape(id)}"]`);

/** A stroke's points on screen (content coordinates), or null when its message isn't drawn. */
/** Where a drawing's open strokes go across: the width they were drawn at, centered on this chat.
 *  Always from the middle, so a drawing sent in pieces (a pause sends what's drawn) stays together. */
type Frame = { drawn: number; shift: number };
function frameOf(box: HTMLElement, tag: Pick<InkTag, "w">): Frame {
  const w = box.clientWidth;
  const drawn = tag.w ?? Math.min(w, PHONE_W);
  return { drawn, shift: (w - drawn) / 2 };
}

/** A bubble where it is on this screen, or (asDrawn) where it was on the artist's screen: in a chat the
 *  two sides swap for the other person (my messages are on my right and their left), so a bubble the
 *  artist saw on the left is on the right here, mirrored. */
type Look = (id: string, el: HTMLElement) => Box;

function placeStroke(box: HTMLElement, mode: "c" | "b", stroke: Stroke, frame: Frame, look?: Look): [number, number][] | null {
  const boxOf = (id: string, el: HTMLElement) => (look ? look(id, el) : within(box, el));
  const nums = stroke[2].trim().split(/\s+/).map(Number);
  const pts: [number, number][] = [];
  const kind = stroke[3] ?? mode;
  if (kind === "p") {
    const bubble = bubbleEl(box, stroke[0]);
    if (!bubble) return null;
    const b = boxOf(stroke[0], bubble);
    for (let i = 0; i + 1 < nums.length; i += 2) pts.push([b.x + nums[i]!, b.y + nums[i + 1]!]);
  } else if (kind === "e") {
    const bubble = bubbleEl(box, stroke[0]);
    if (!bubble) return null;
    const b = boxOf(stroke[0], bubble);
    for (let i = 0; i + 1 < nums.length; i += 2) pts.push([fromEdges(nums[i]!, b.x, b.w), fromEdges(nums[i + 1]!, b.y, b.h)]);
  } else if (kind === "c") {
    const row = rowEl(box, stroke[0]);
    if (!row) return null;
    const top = within(box, row).y;
    for (let i = 0; i + 1 < nums.length; i += 2) pts.push([(nums[i]! / 1000) * frame.drawn + frame.shift, top + nums[i + 1]!]);
  } else {
    const bubble = bubbleEl(box, stroke[0]);
    if (!bubble) return null;
    const b = within(box, bubble);
    for (let i = 0; i + 1 < nums.length; i += 2) pts.push([b.x + (nums[i]! / 1000) * b.w, b.y + (nums[i + 1]! / 1000) * b.h]);
  }
  return pts.length ? pts : null;
}

/** One coordinate against a bubble's span [start, start + size] (the "e" kind, above). */
function toEdges(v: number, start: number, size: number): number {
  if (v < start) return Math.max(-2000, Math.round(v - start));
  if (v > start + size) return 3000 + Math.min(2000, Math.round(v - start - size));
  return 1000 + Math.round(((v - start) / Math.max(1, size)) * 1000);
}
function fromEdges(n: number, start: number, size: number): number {
  if (n < 1000) return start + n;
  if (n >= 3000) return start + size + (n - 3000);
  return start + ((n - 1000) / 1000) * size;
}

/** Screen points (content coordinates) → a stroke pinned the way `mode` says. */
function pinStroke(box: HTMLElement, drawing: Exclude<Drawing, false>, color: string, pts: [number, number][]): Stroke | null {
  if (pts.length < 2) return null;
  if (drawing.mode === "b") {
    const bubble = bubbleEl(box, drawing.id);
    if (!bubble) return null;
    const b = within(box, bubble);
    const enc = pts.map(([x, y]) => `${Math.round(Math.max(-600, Math.min(1600, ((x - b.x) / b.w) * 1000)))} ${Math.round(Math.max(-600, Math.min(1600, ((y - b.y) / b.h) * 1000)))}`);
    return [drawing.id, color, enc.join(" ")];
  }
  // On or around a message: pinned to that bubble (in pixels from its corner), so it stays with it.
  const xs = pts.map((p) => p[0]);
  const ys = pts.map((p) => p[1]);
  const area = { x0: Math.min(...xs), x1: Math.max(...xs), y0: Math.min(...ys), y1: Math.max(...ys) };
  let best: { el: HTMLElement; b: Box; score: number } | null = null;
  for (const el of Array.from(box.querySelectorAll<HTMLElement>("[data-bubble]"))) {
    const b = within(box, el);
    // How much the drawing and the bubble (with a little room around it) overlap.
    const pad = 22;
    const w = Math.min(area.x1, b.x + b.w + pad) - Math.max(area.x0, b.x - pad);
    const h = Math.min(area.y1, b.y + b.h + pad) - Math.max(area.y0, b.y - pad);
    if (w <= 0 || h <= 0) continue;
    const score = w * h;
    if (!best || score > best.score) best = { el, b, score };
  }
  if (best) {
    const b = best.b;
    const enc = pts.map(([x, y]) => `${toEdges(x, b.x, b.w)} ${toEdges(y, b.y, b.h)}`);
    return [best.el.dataset.bubble!, color, enc.join(" "), "e"];
  }
  // In the open: the message whose row the stroke started on (the last row starting above it).
  const startY = pts[0]![1];
  let anchor: HTMLElement | null = null;
  for (const el of Array.from(box.querySelectorAll<HTMLElement>(":scope > [id^='chat-']"))) {
    if (within(box, el).y <= startY + 2) anchor = el;
  }
  anchor ??= box.querySelector<HTMLElement>(":scope > [id^='chat-']");
  if (!anchor) return null;
  const top = within(box, anchor).y;
  const w = box.clientWidth;
  const enc = pts.map(([x, y]) => `${Math.round((x / w) * 1000)} ${Math.round(y - top)}`);
  return [anchor.id.slice(5), color, enc.join(" "), "c"];
}

/** The artist's dot: just off the drawing's top corner (left, or right when it's at the left edge), never on the ink. */
function badgeSpot(pts: [number, number][], w: number): [number, number] {
  let x0 = Infinity;
  let x1 = -Infinity;
  let y0 = Infinity;
  for (const [x, y] of pts) {
    x0 = Math.min(x0, x);
    x1 = Math.max(x1, x);
    y0 = Math.min(y0, y);
  }
  const gap = 10;
  const x = x0 - gap >= 8 ? x0 - gap : Math.min(w - 8, x1 + gap);
  return [x, Math.max(8, y0 - gap)];
}

/** Whether a message sits on the other side for this viewer than it did for the artist: in a chat your
 *  own messages are on your right, so the artist's and yours swap; anyone else's stay put. */
function swaps(box: HTMLElement, msgId: string, artist: string, me: string): boolean {
  if (artist === me) return false;
  const from = rowEl(box, msgId)?.dataset.from;
  return from === artist || from === me;
}

/** The size of each bubble these strokes are pinned to, as it is on this (the artist's) screen. */
function sizesOf(box: HTMLElement, strokes: Stroke[]): Record<string, [number, number]> {
  const z: Record<string, [number, number]> = {};
  for (const k of strokes) {
    const el = bubbleEl(box, k[0]);
    if (!el || z[k[0]]) continue;
    const b = within(box, el);
    z[k[0]] = [Math.round(b.w), Math.round(b.h)];
  }
  return z;
}

type Laid = { pts: [number, number][][]; colors: string[]; anchors: string[]; markup: boolean };

/**
 * One drawing laid out as the artist saw it: every stroke placed against its bubble where it was on the
 * artist's screen (the other side, when a message swaps sides; the size it was then, when we know it),
 * so the drawing keeps its own shape and stays in one piece. Where it then goes is `judge`'s (and `place`'s, for a drawing sent in pieces).
 */
function layDrawing(box: HTMLElement, tag: InkTag, artist: string, me: string): Laid | null {
  const W = box.clientWidth;
  const frame = frameOf(box, tag);
  const asDrawn: Look = (id, el) => asTheArtistSaw(box, id, el, tag, artist, me, W);
  const pts: [number, number][][] = [];
  const colors: string[] = [];
  const anchors: string[] = [];
  for (const stroke of tag.s) {
    const p = placeStroke(box, tag.m, stroke, frame, asDrawn);
    if (!p) continue;
    pts.push(p);
    colors.push(stroke[1]);
    anchors.push(stroke[0]);
  }
  if (!pts.length) return null;
  // Marking up one bubble is drawn on the bubble itself, in its proportions: already in place.
  const markup = tag.m === "b" || tag.s.every((k) => (k[3] ?? tag.m) === "b");
  return { pts, colors, anchors, markup };
}

/** A bubble where it was on the artist's screen: on the other side if it swaps, at the artist's size if known. */
function asTheArtistSaw(box: HTMLElement, id: string, el: HTMLElement, tag: Pick<InkTag, "z">, artist: string, me: string, W: number): Box {
  const b = within(box, el);
  const [w, h] = tag.z?.[id] ?? [b.w, b.h];
  const rightHere = b.x + b.w / 2 > W / 2;
  const rightThen = swaps(box, id, artist, me) ? !rightHere : rightHere;
  // Bubbles hug their side: a left one starts at the same margin, a right one ends at it.
  const margin = rightHere ? W - (b.x + b.w) : b.x;
  return { x: rightThen ? W - margin - w : margin, y: b.y, w, h };
}

/**
 * Where one piece of a drawing goes on this screen:
 *  - on or around a message (most of it over the bubble, or around most of the bubble): it goes with
 *    that message, wherever and however wide it is here ({ dx });
 *  - beside messages, in the open: it stays, unless the messages it's beside swapped sides for this
 *    viewer ({ beside: true }): then it goes to the open space on this side, moved with the rest of
 *    its drawing (see `place`), never mirrored, so words still read the right way.
 */
function judge(box: HTMLElement, laid: Laid, tag: InkTag, artist: string, me: string): { dx: number } | { beside: true } {
  if (laid.markup) return { dx: 0 };
  const W = box.clientWidth;
  const all = laid.pts.flat();
  const bb = { x0: Math.min(...all.map((p) => p[0])), x1: Math.max(...all.map((p) => p[0])), y0: Math.min(...all.map((p) => p[1])), y1: Math.max(...all.map((p) => p[1])) };
  const area = Math.max(1, (bb.x1 - bb.x0) * (bb.y1 - bb.y0));
  // The message it's about: of the bubbles it's pinned to, the one it covers most (as the artist saw them).
  let main: { id: string; then: Box; now: Box; cover: number } | null = null;
  for (const id of new Set(laid.anchors)) {
    const el = bubbleEl(box, id);
    if (!el) continue;
    const then = asTheArtistSaw(box, id, el, tag, artist, me, W);
    const cover = Math.max(0, Math.min(bb.x1, then.x + then.w) - Math.max(bb.x0, then.x)) * Math.max(0, Math.min(bb.y1, then.y + then.h) - Math.max(bb.y0, then.y));
    if (!main || cover > main.cover) main = { id, then, now: within(box, el), cover };
  }
  if (!main) return { dx: 0 };
  const onIt = main.cover / area >= 0.5 || main.cover / Math.max(1, main.then.w * main.then.h) >= 0.6;
  if (onIt) return { dx: main.now.x + main.now.w / 2 - (main.then.x + main.then.w / 2) };
  return swaps(box, main.id, artist, me) ? { beside: true } : { dx: 0 };
}

const shiftX = (all: [number, number][][], dx: number) => (dx ? all.map((p) => p.map(([x, y]) => [x + dx, y] as [number, number])) : all);

/** A drawing that would run off the side (a phone narrower than the artist's, or ink pinned the old
 *  way to a right-side bubble) slides back on, whole, so nothing is cut off. */
function onScreen(all: [number, number][][], w: number): [number, number][][] {
  let x0 = Infinity;
  let x1 = -Infinity;
  for (const pts of all) {
    for (const [x] of pts) {
      x0 = Math.min(x0, x);
      x1 = Math.max(x1, x);
    }
  }
  const margin = 6;
  let dx = 0;
  if (x1 - x0 > w - margin * 2) dx = margin - x0; // wider than the screen: line up its left side
  else if (x1 > w - margin) dx = w - margin - x1;
  else if (x0 < margin) dx = margin - x0;
  return dx ? all.map((pts) => pts.map(([x, y]) => [x + dx, y] as [number, number])) : all;
}

const pathOf = (pts: [number, number][]) => "M" + pts.map(([x, y]) => `${x.toFixed(1)} ${y.toFixed(1)}`).join(" L");

/** Older ink fades: full for a day, down to a fifth after two weeks. */
function fade(age: number) {
  const days = age / 86400_000;
  return days < 1 ? 1 : Math.max(0.2, 1 - (days - 1) / 13 * 0.8);
}

type Placed = { row: InkRow; paths: { d: string; color: string }[]; pts: [number, number][][]; badge: [number, number] };
type LiveInk = { id: string; name: string; tag: InkTag };

export function ChatInk({
  thread,
  meId,
  rows,
  scroller,
  toolSlot,
  pointers,
  nameOf,
  onSend,
  onErase,
}: {
  thread: Thread;
  meId: string;
  rows: InkRow[];
  scroller: RefObject<HTMLDivElement | null>;
  toolSlot: HTMLElement | null;
  /** Others drawing right now: their (opened) pointer text. */
  pointers: { id: string; name: string; text: string }[];
  nameOf: (row: InkRow) => string;
  onSend: (tag: InkTag) => void;
  onErase: (id: string) => void;
}) {
  const key = `${thread.kind}:${thread.id}`;
  const drawing = useInk((s) => s.drawing);
  const color = useInk((s) => s.color);
  const hidden = useInk((s) => s.hidden[key] === true);
  const gone = useInk((s) => s.gone);
  const eraser = useInk((s) => s.eraser);
  const inks = useMemo(() => rows.flatMap((row) => {
    const tag = gone.includes(row.id) ? null : readInk(row.body);
    return tag ? [{ row, tag }] : [];
  }), [rows, gone]);
  const live = useMemo<LiveInk[]>(() => pointers.flatMap((p) => {
    const tag = parseInk(p.text);
    return tag ? [{ id: p.id, name: p.name, tag }] : [];
  }), [pointers]);

  // Where everything sits now (again whenever messages move or resize).
  const [placed, setPlaced] = useState<Placed[]>([]);
  const [livePlaced, setLivePlaced] = useState<{ id: string; name: string; paths: { d: string; color: string }[]; tip: [number, number] | null }[]>([]);
  const [size, setSize] = useState({ w: 0, h: 0 });
  const [spot, setSpot] = useState<Box | null>(null);
  const place = useCallback(() => {
    const box = scroller.current;
    if (!box) return;
    setSize({ w: box.clientWidth, h: Math.max(contentBottom(box) + BELOW, box.clientHeight) });
    const W = box.clientWidth;
    // Every drawing laid out as its artist saw it.
    const laid = inks.flatMap(({ row, tag }) => {
      const l = layDrawing(box, tag, row.fromId, meId);
      return l ? [{ row, tag, laid: l }] : [];
    });
    // Each piece judged on its own: on a message, it goes with the message. Pieces in the open beside
    // messages that swapped sides go to the open space on this side; one artist's such pieces sent
    // seconds apart and near each other are one drawing (a pause sends what's drawn so far), so they
    // move by the same amount and stay in one piece, words in order.
    const judged = laid.map((d) => ({ ...d, j: judge(box, d.laid, d.tag, d.row.fromId, meId) }));
    const yRange = (l: Laid) => {
      const ys = l.pts.flat().map((p) => p[1]);
      return [Math.min(...ys), Math.max(...ys)] as const;
    };
    const groups: (typeof judged)[] = [];
    for (const d of [...judged].sort((a, b) => a.row.at - b.row.at)) {
      if (!("beside" in d.j)) {
        groups.push([d]);
        continue;
      }
      const g = groups.find((x) => {
        const last = x[x.length - 1]!;
        if (!("beside" in last.j) || last.row.fromId !== d.row.fromId || d.row.at - last.row.at > 20_000) return false;
        const [a0, a1] = yRange(last.laid);
        const [b0, b1] = yRange(d.laid);
        return Math.max(a0, b0) - Math.min(a1, b1) < 140;
      });
      if (g) g.push(d);
      else groups.push([d]);
    }
    const out: Placed[] = [];
    for (const g of groups) {
      let shift = (d: (typeof g)[number]) => ("dx" in d.j ? d.j.dx : 0);
      if (g.some((d) => "beside" in d.j)) {
        const xs = g.flatMap((d) => d.laid.pts.flat().map((p) => p[0]));
        const dx = W - (Math.min(...xs) + Math.max(...xs));
        shift = () => dx;
      }
      const moved = g.map((d) => ({ d, pts: shiftX(d.laid.pts, shift(d)) }));
      // Then the whole drawing onto the screen, if it hangs off a side.
      const fit = onScreen(moved.flatMap((m) => m.pts), W);
      let k = 0;
      for (const m of moved) {
        const pts = fit.slice(k, k + m.pts.length);
        k += m.pts.length;
        out.push({ row: m.d.row, paths: pts.map((p, i) => ({ d: pathOf(p), color: m.d.laid.colors[i]! })), pts, badge: badgeSpot(pts.flat(), W) });
      }
    }
    setPlaced(out);
    setLivePlaced(
      live.map((l) => {
        const laid = layDrawing(box, l.tag, l.id, meId);
        if (!laid) return { id: l.id, name: l.name, paths: [], tip: null };
        const j = judge(box, laid, l.tag, l.id, meId);
        const xs = laid.pts.flat().map((p) => p[0]);
        let pts = shiftX(laid.pts, "dx" in j ? j.dx : W - (Math.min(...xs) + Math.max(...xs)));
        pts = onScreen(pts, W);
        return { id: l.id, name: l.name, paths: pts.map((p, i) => ({ d: pathOf(p), color: laid.colors[i]! })), tip: pts.at(-1)?.at(-1) ?? null };
      }),
    );
    setSpot(drawing && drawing.mode === "b" ? (bubbleEl(box, drawing.id) ? within(box, bubbleEl(box, drawing.id)!) : null) : null);
  }, [inks, live, scroller, drawing, meId]);
  useLayoutEffect(() => {
    place();
    const box = scroller.current;
    if (!box || typeof ResizeObserver === "undefined") return;
    const watch = new ResizeObserver(() => place());
    watch.observe(box);
    // The messages (not this layer: measuring itself would make it grow and grow).
    const watchRows = () => {
      for (const child of Array.from(box.children) as HTMLElement[]) if (child.dataset.inkLayer === undefined) watch.observe(child);
    };
    watchRows();
    // Messages added or taken away (scrolling up shows older ones above): everything below moves.
    const added = new MutationObserver(() => {
      watchRows();
      place();
    });
    added.observe(box, { childList: true });
    return () => {
      watch.disconnect();
      added.disconnect();
    };
  }, [place, scroller, rows]);

  // Marking up a message: bring it to the middle of the screen.
  useEffect(() => {
    const box = scroller.current;
    if (!box || !drawing || drawing.mode !== "b") return;
    bubbleEl(box, drawing.id)?.scrollIntoView({ block: "center", behavior: "smooth" });
    const t = window.setTimeout(place, 450);
    return () => window.clearTimeout(t);
  }, [drawing, scroller, place]);

  // ---------------------------------------------------------------- drawing
  const pending = useRef<Stroke[]>([]);
  const current = useRef<[number, number][] | null>(null);
  const fingers = useRef(new Map<number, number>());
  const [ink, setInk] = useState<{ strokes: Stroke[]; now: [number, number][] | null }>({ strokes: [], now: null });
  const idle = useRef<number | undefined>(undefined);

  const shareLive = useCallback(() => {
    if (!drawing) return;
    const box = scroller.current;
    const now = current.current && box ? pinStroke(box, drawing, color, current.current) : null;
    const strokes = [...pending.current, ...(now ? [now] : [])];
    void import("@/lib/chat-pulse-live").then(({ setLivePointer }) =>
      setLivePointer(strokes.length ? thread : null, meId, strokes.length ? JSON.stringify({ m: drawing.mode, s: strokes.slice(-6), w: box?.clientWidth, ...(box ? { z: sizesOf(box, strokes.slice(-6)) } : {}) }).slice(0, 8000) : null),
    );
  }, [drawing, color, scroller, thread, meId]);

  // The mode the waiting strokes were drawn in (still known once drawing has ended).
  const mode = useRef<"c" | "b">("c");
  if (drawing) mode.current = drawing.mode;
  const flush = useCallback(() => {
    window.clearTimeout(idle.current);
    const strokes = pending.current;
    pending.current = [];
    setInk({ strokes: [], now: null });
    void import("@/lib/chat-pulse-live").then(({ setLivePointer }) => setLivePointer(null));
    const box = scroller.current;
    const w = box?.clientWidth;
    if (strokes.length) onSend({ m: mode.current, s: strokes, ...(w ? { w: Math.round(w) } : {}), ...(box ? { z: sizesOf(box, strokes) } : {}) });
  }, [onSend, scroller]);

  // Undo (the toolbar): the last stroke not yet sent.
  const undo = useInk((s) => s.undo);
  useEffect(() => {
    if (!undo) return;
    pending.current.pop();
    setInk({ strokes: [...pending.current], now: null });
    shareLive();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [undo]);

  // Leaving drawing (Done, or the chat closing): send what's drawn.
  const flushRef = useRef(flush);
  flushRef.current = flush;
  useEffect(() => () => flushRef.current(), []);
  useEffect(() => {
    if (!drawing) {
      flushRef.current();
      if (useInk.getState().eraser) useInk.setState({ eraser: false });
    }
  }, [drawing]);

  const at = (e: React.PointerEvent): [number, number] => {
    const box = scroller.current!;
    const b = box.getBoundingClientRect();
    return [e.clientX - b.left + box.scrollLeft, Math.min(size.h - 2, e.clientY - b.top + box.scrollTop)];
  };

  // The eraser: your own drawings go for everyone; someone else's go on this device.
  const erased = useRef(new Set<string>());
  const eraseAt = (p: [number, number]) => {
    for (const ink of placed) {
      if (erased.current.has(ink.row.id)) continue;
      if (!ink.pts.some((pts) => pts.some(([x, y]) => Math.hypot(x - p[0], y - p[1]) < 16))) continue;
      erased.current.add(ink.row.id);
      if (ink.row.fromId === meId) onErase(ink.row.id);
      else hideForMe(ink.row.id);
    }
  };

  const pad = drawing ? (
    <div
      className="pointer-events-auto absolute top-0 left-0 z-[6] touch-none"
      style={{ width: size.w, height: size.h, cursor: eraser ? "cell" : "crosshair" }}
      data-testid="ink-pad"
      onPointerDown={(e) => {
        window.clearTimeout(idle.current);
        fingers.current.set(e.pointerId, e.clientY);
        e.currentTarget.setPointerCapture(e.pointerId);
        // A second finger: scrolling, not drawing.
        if (fingers.current.size > 1) {
          current.current = null;
          setInk((s) => ({ ...s, now: null }));
          return;
        }
        if (eraser) {
          eraseAt(at(e));
          return;
        }
        current.current = [at(e)];
        setInk((s) => ({ ...s, now: current.current }));
      }}
      onPointerMove={(e) => {
        if (fingers.current.size > 1) {
          const was = fingers.current.get(e.pointerId);
          if (was != null && scroller.current) scroller.current.scrollTop -= (e.clientY - was) / fingers.current.size;
          fingers.current.set(e.pointerId, e.clientY);
          return;
        }
        if (eraser) {
          if (e.pointerType !== "mouse" || e.buttons) eraseAt(at(e));
          return;
        }
        const now = current.current;
        if (!now || (e.pointerType === "mouse" && e.buttons === 0)) return;
        const p = at(e);
        const q = now.at(-1)!;
        if (Math.hypot(p[0] - q[0], p[1] - q[1]) < 2.5) return;
        now.push(p);
        setInk((s) => ({ ...s, now: [...now] }));
        shareLive();
      }}
      onPointerUp={(e) => {
        fingers.current.delete(e.pointerId);
        const box = scroller.current;
        const now = current.current;
        current.current = null;
        if (box && now && drawing) {
          const stroke = pinStroke(box, drawing, color, now);
          if (stroke) pending.current.push(stroke);
        }
        setInk({ strokes: [...pending.current], now: null });
        shareLive();
        // A moment without drawing: it goes to the chat (still drawing: you can keep going).
        idle.current = window.setTimeout(() => flushRef.current(), 2500);
      }}
      onPointerCancel={(e) => {
        fingers.current.delete(e.pointerId);
        current.current = null;
        setInk((s) => ({ ...s, now: null }));
      }}
    />
  ) : null;

  const [picked, setPicked] = useState<Placed | null>(null);
  const box = scroller.current;
  const now = Date.now();
  const pendingPaths = box && drawing ? ink.strokes.map((s) => ({ pts: placeStroke(box, drawing.mode, s, { drawn: box.clientWidth, shift: 0 }), color: s[1] })) : [];

  return (
    <>
      {/* The pen and the eye, in the chat's header. */}
      {toolSlot
        ? createPortal(
            <>
              {inks.length && !drawing ? (
                <button type="button" aria-label={hidden ? "Show drawings" : "Hide drawings"} aria-pressed={hidden} onClick={() => setHidden(key, !hidden)} className="grid size-9 place-items-center rounded-full text-muted active:bg-elevated">
                  {hidden ? <EyeOff className="size-[18px]" /> : <Eye className="size-[18px]" />}
                </button>
              ) : null}
              <button
                type="button"
                data-testid="ink-pen"
                aria-pressed={!!drawing}
                aria-label={drawing ? "Stop drawing" : "Draw on the chat"}
                onClick={() => {
                  if (drawing) useInk.setState({ drawing: false });
                  else {
                    if (hidden) setHidden(key, false);
                    useInk.setState({ drawing: { mode: "c" } });
                  }
                }}
                className={"grid size-9 place-items-center rounded-full " + (drawing ? "bg-ink text-bg" : "text-muted active:bg-elevated")}
              >
                <PenLine className="size-[18px]" />
              </button>
            </>,
            toolSlot,
          )
        : null}
      {box
        ? createPortal(
            <div className="pointer-events-none absolute top-0 left-0 z-[5] overflow-hidden" style={{ width: size.w, height: size.h }} data-testid="ink-layer" data-ink-layer="">
              {/* Marking up one message: the rest of the chat dims around it. */}
              {spot ? <div className="absolute rounded-2xl" style={{ left: spot.x - 4, top: spot.y - 4, width: spot.w + 8, height: spot.h + 8, boxShadow: "0 0 0 200vmax rgba(0,0,0,0.42)" }} /> : null}
              <svg width={size.w} height={size.h} className="absolute inset-0 overflow-visible">
                {hidden
                  ? null
                  : placed.map((p) => (
                      <g key={p.row.id} data-testid="ink" data-from={p.row.fromId} style={{ opacity: fade(now - p.row.at) }}>
                        {p.paths.map((path, i) => (
                          <path key={i} d={path.d} fill="none" stroke={path.color} strokeWidth={WIDTH} strokeLinecap="round" strokeLinejoin="round" style={path.color === "#f8f9fa" ? { filter: "drop-shadow(0 0 1px rgba(0,0,0,0.6))" } : undefined} />
                        ))}
                      </g>
                    ))}
                {pendingPaths.map((p, i) => (p.pts ? <path key={`p${i}`} d={pathOf(p.pts)} fill="none" stroke={p.color} strokeWidth={WIDTH} strokeLinecap="round" strokeLinejoin="round" /> : null))}
                {ink.now && ink.now.length > 1 ? <path d={pathOf(ink.now)} fill="none" stroke={color} strokeWidth={WIDTH} strokeLinecap="round" strokeLinejoin="round" /> : null}
                {/* Someone else drawing right now. */}
                {livePlaced.map((l) => (
                  <g key={l.id} data-testid="ink-live" opacity={0.75}>
                    {l.paths.map((path, i) => (
                      <path key={i} d={path.d} fill="none" stroke={path.color} strokeWidth={WIDTH} strokeLinecap="round" strokeLinejoin="round" strokeDasharray="1 0" />
                    ))}
                    {l.tip ? <circle cx={l.tip[0]} cy={l.tip[1]} r={7} fill={badgeColor(l.id)} className="ink-tip" /> : null}
                  </g>
                ))}
              </svg>
              {/* Who drew what: their initial, in their own color, where each drawing starts. */}
              {hidden
                ? null
                : placed.map((p) => (
                    <button
                      key={p.row.id}
                      type="button"
                      data-testid="ink-badge"
                      aria-label={`${p.row.fromId === meId ? "Your drawing" : `Drawn by ${nameOf(p.row)}`}`}
                      onClick={() => setPicked(p)}
                      className={"absolute grid size-6 place-items-center " + (drawing ? "" : "pointer-events-auto")}
                      style={{ left: p.badge[0] - 12, top: p.badge[1] - 12, opacity: Math.max(0.55, fade(now - p.row.at)) }}
                    >
                      {/* A small dot in the artist's own color (tap for who). */}
                      <span className="block size-2 rounded-full ring-1 ring-white shadow-sm" style={{ background: badgeColor(p.row.fromId) }} />
                    </button>
                  ))}
              {livePlaced.map((l) =>
                l.tip ? (
                  <span key={l.id} className="absolute rounded-full px-1.5 py-0.5 text-[10px] text-white shadow" style={{ left: l.tip[0] + 9, top: l.tip[1] - 22, background: badgeColor(l.id) }}>
                    {l.name}
                  </span>
                ) : null,
              )}
              {pad}
            </div>,
            box,
          )
        : null}
      {picked ? (
        <>
          <button type="button" aria-label="Close" className="fixed inset-0 z-30 cursor-default" onClick={() => setPicked(null)} />
          <div role="dialog" aria-label="Drawing" className="absolute top-3 right-3 z-40 w-56 rounded-xl border border-line bg-bg p-3 text-sm shadow-xl">
            <p className="flex items-center gap-2">
              <span className="grid size-5 place-items-center rounded-full text-[10px] font-bold text-white" style={{ background: badgeColor(picked.row.fromId) }}>
                {(picked.row.fromId === meId ? "Me" : nameOf(picked.row)).slice(0, 1).toUpperCase()}
              </span>
              {picked.row.fromId === meId ? "You drew this" : `${nameOf(picked.row)} drew this`}
            </p>
            <p className="mt-0.5 text-xs text-faint">{new Date(picked.row.at).toLocaleString(undefined, { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" })}</p>
            <button
              type="button"
              onClick={() => {
                if (picked.row.fromId === meId) onErase(picked.row.id);
                else hideForMe(picked.row.id);
                setPicked(null);
              }}
              className="mt-2 h-9 w-full rounded-lg border border-line text-sm active:bg-elevated"
            >
              {picked.row.fromId === meId ? "Erase" : "Erase for me"}
            </button>
          </div>
        </>
      ) : null}
    </>
  );
}

/** In place of the message box while drawing: colors, undo, done. */
export function InkToolbar() {
  const drawing = useInk((s) => s.drawing);
  const color = useInk((s) => s.color);
  const eraser = useInk((s) => s.eraser);
  if (!drawing) return null;
  return (
    <div className="flex items-center gap-2 border-t border-line bg-surface px-3 pt-2 safe-bottom" role="toolbar" aria-label="Drawing">
      <div className="flex min-w-0 flex-1 items-center gap-1.5 overflow-x-auto py-1">
        {INK_COLORS.map((c) => (
          <button
            key={c}
            type="button"
            aria-label={`Ink ${c}`}
            aria-pressed={color === c}
            onClick={() => useInk.setState({ color: c, eraser: false })}
            className={"size-7 shrink-0 rounded-full border-2 " + (color === c && !eraser ? "border-ink scale-110" : "border-line")}
            style={{ background: c }}
          />
        ))}
      </div>
      <button
        type="button"
        aria-label="Eraser"
        aria-pressed={eraser}
        onClick={() => useInk.setState({ eraser: !eraser })}
        className={"grid size-9 place-items-center rounded-full " + (eraser ? "bg-ink text-bg" : "text-muted active:bg-elevated")}
      >
        <Eraser className="size-[18px]" />
      </button>
      <button type="button" aria-label="Undo" onClick={() => useInk.setState((s) => ({ undo: s.undo + 1 }))} className="grid size-9 place-items-center rounded-full text-muted active:bg-elevated">
        <Undo2 className="size-[18px]" />
      </button>
      <button type="button" onClick={() => useInk.setState({ drawing: false })} className="h-9 shrink-0 rounded-full bg-ink px-4 text-sm font-medium text-bg">
        {drawing.mode === "b" ? "Done" : "Done drawing"}
      </button>
    </div>
  );
}
