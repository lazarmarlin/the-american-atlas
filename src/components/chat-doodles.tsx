// The doodle margin: a thin strip down the right of a chat that anyone in it can scribble in. Each
// doodle is a (sealed) message of its own, never shown as one: it's drawn in the margin beside the
// message it was next to, and scrolls with the conversation. Tap one to see who drew it (and erase
// your own). Hide the margin to a thin line, with a dot when someone draws something new.
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type RefObject } from "react";
import { createPortal } from "react-dom";
import { EyeOff, PenLine } from "lucide-react";
import { splitTag } from "@/lib/chat-tags";

export const MARGIN = 52;
export type DoodleTag = { a: string; y: number; c: string; p: string };
type DoodleRow = { id: string; fromId: string; fromName: string; at: number; body: string };
type Placed = { row: DoodleRow; tag: DoodleTag };

export function readDoodle(body: string): DoodleTag | null {
  const { tag, value } = splitTag(body);
  if (tag !== "doodle") return null;
  try {
    const t = JSON.parse(value) as DoodleTag;
    return typeof t.a === "string" && typeof t.p === "string" && /^[ML0-9 .-]{1,6000}$/.test(t.p) ? { ...t, y: Number(t.y) || 0, c: /^#[0-9a-f]{6}$/i.test(t.c) ? t.c : "#888888" } : null;
  } catch {
    return null;
  }
}

export const doodleBody = (tag: DoodleTag) => `✏️ Drew in the margin\ndoodle:${JSON.stringify(tag)}`;

const hiddenKey = (key: string) => `atlas-doodles-hidden:${key}`;
const seenKey = (key: string) => `atlas-doodles-seen:${key}`;

export function DoodleMargin({
  threadKey,
  rows,
  meId,
  color,
  scroller,
  onSend,
  onErase,
  nameOf,
  onWidth,
  toolSlot,
}: {
  toolSlot: HTMLElement | null;
  threadKey: string;
  rows: DoodleRow[];
  meId: string;
  color: string;
  scroller: RefObject<HTMLDivElement | null>;
  onSend: (tag: DoodleTag) => void;
  onErase: (id: string) => void;
  nameOf: (row: DoodleRow) => string;
  onWidth: (px: number) => void;
}) {
  const doodles = useMemo(() => rows.flatMap((row) => {
    const tag = readDoodle(row.body);
    return tag ? [{ row, tag }] : [];
  }), [rows]);
  const [hidden, setHidden] = useState(() => {
    try {
      return localStorage.getItem(hiddenKey(threadKey)) === "1";
    } catch {
      return false;
    }
  });
  const [drawing, setDrawing] = useState(false);
  const [tops, setTops] = useState<Map<string, number>>(new Map());
  const [height, setHeight] = useState(0);
  const [picked, setPicked] = useState<Placed | null>(null);
  const shown = !hidden && (drawing || doodles.length > 0);
  useEffect(() => onWidth(shown ? MARGIN : 0), [shown, onWidth]);

  // Something new since you hid it: a dot on the line.
  const newest = doodles.reduce((n, d) => Math.max(n, d.row.fromId === meId ? 0 : d.row.at), 0);
  const seen = Number((typeof localStorage !== "undefined" && localStorage.getItem(seenKey(threadKey))) || 0);
  const fresh = hidden && newest > seen;
  const hide = (next: boolean) => {
    setHidden(next);
    setDrawing(false);
    try {
      localStorage.setItem(hiddenKey(threadKey), next ? "1" : "0");
      localStorage.setItem(seenKey(threadKey), String(Date.now()));
    } catch {
      /* fine */
    }
  };

  // Where each doodle sits: by the message it was drawn beside (moved again when messages resize).
  const place = useCallback(() => {
    const box = scroller.current;
    if (!box) return;
    const next = new Map<string, number>();
    for (const d of doodles) {
      const anchor = box.querySelector<HTMLElement>(`#chat-${CSS.escape(d.tag.a)}`);
      if (anchor) next.set(d.row.id, anchor.offsetTop + d.tag.y);
    }
    setTops(next);
    setHeight(box.scrollHeight);
  }, [doodles, scroller]);
  useLayoutEffect(() => {
    place();
    const box = scroller.current;
    if (!box || typeof ResizeObserver === "undefined") return;
    const watch = new ResizeObserver(() => place());
    for (const child of Array.from(box.children)) watch.observe(child);
    return () => watch.disconnect();
  }, [place, scroller, rows]);

  // Drawing: strokes in the strip, sent together once you stop for a moment.
  const strokes = useRef<[number, number][][]>([]);
  const [live, setLive] = useState<[number, number][][]>([]);
  const timer = useRef<number | undefined>(undefined);
  const finish = useCallback(() => {
    const box = scroller.current;
    const all = strokes.current.filter((s) => s.length > 1);
    strokes.current = [];
    setLive([]);
    if (!box || !all.length) return;
    const top = Math.min(...all.flat().map((p) => p[1]));
    // The message beside the top of the drawing (the last one starting above it).
    let anchor: HTMLElement | null = null;
    for (const el of Array.from(box.querySelectorAll<HTMLElement>("[id^='chat-']"))) {
      if (el.offsetTop <= top + 4) anchor = el;
    }
    anchor ??= box.querySelector<HTMLElement>("[id^='chat-']");
    if (!anchor) return;
    const d = all.map((s) => "M" + s.map(([x, y]) => `${Math.round(x)} ${Math.round(y - top)}`).join(" L")).join(" ");
    onSend({ a: anchor.id.slice(5), y: Math.round(top - anchor.offsetTop), c: color, p: d.slice(0, 6000) });
  }, [color, onSend, scroller]);
  const at = (e: React.PointerEvent): [number, number] => {
    const box = scroller.current!;
    const r = box.getBoundingClientRect();
    return [Math.max(1, Math.min(MARGIN - 1, e.clientX - (r.right - MARGIN))), e.clientY - r.top + box.scrollTop];
  };

  return (
    <>
      {/* The controls, in the chat's header: a pen, and hiding the margin. */}
      {toolSlot
        ? createPortal(
            <>
              {shown && !drawing ? (
                <button type="button" aria-label="Hide the doodle margin" onClick={() => hide(true)} className="grid size-9 place-items-center rounded-full text-muted active:bg-elevated">
                  <EyeOff className="size-[18px]" />
                </button>
              ) : null}
              {hidden ? null : (
                <button
                  type="button"
                  data-testid="doodle-pen"
                  aria-pressed={drawing}
                  aria-label={drawing ? "Done drawing" : "Draw in the margin"}
                  onClick={() => {
                    if (drawing) {
                      window.clearTimeout(timer.current);
                      finish();
                    }
                    setDrawing(!drawing);
                  }}
                  className={"grid size-9 place-items-center rounded-full " + (drawing ? "bg-ink text-bg" : "text-muted active:bg-elevated")}
                >
                  <PenLine className="size-[18px]" />
                </button>
              )}
            </>,
            toolSlot,
          )
        : null}
      {hidden ? (
        <button type="button" aria-label={fresh ? "Show the doodle margin (something new)" : "Show the doodle margin"} onClick={() => hide(false)} className="absolute top-0 right-0 bottom-0 z-10 w-3" data-testid="doodle-line">
          <span className="absolute inset-y-6 right-1 w-px bg-line" />
          {fresh ? <span className="absolute top-12 right-0 size-2 rounded-full bg-accent" data-testid="doodle-new" /> : null}
        </button>
      ) : null}
      {shown && scroller.current
        ? createPortal(
          <MarginLayer
            box={scroller.current}
            height={height}
            drawing={drawing}
            doodles={doodles}
            tops={tops}
            meId={meId}
            live={live}
            liveColor={color}
            onPick={setPicked}
            onDown={(e) => {
              window.clearTimeout(timer.current);
              (e.target as Element).setPointerCapture?.(e.pointerId);
              strokes.current.push([at(e)]);
              setLive([...strokes.current]);
            }}
            onMove={(e) => {
              const s = strokes.current.at(-1);
              if (!s || e.buttons === 0) return;
              const p = at(e);
              const q = s.at(-1)!;
              if (Math.hypot(p[0] - q[0], p[1] - q[1]) < 2) return;
              s.push(p);
              setLive([...strokes.current]);
            }}
            onUp={() => {
              window.clearTimeout(timer.current);
              timer.current = window.setTimeout(finish, 1100);
            }}
          />,
          scroller.current,
        )
        : null}
      {picked ? (
        <>
          <button type="button" aria-label="Close" className="fixed inset-0 z-30 cursor-default" onClick={() => setPicked(null)} />
          <div role="dialog" aria-label="Doodle" className="absolute top-3 right-3 z-40 w-52 rounded-xl border border-line bg-bg p-3 text-sm shadow-xl">
            <p>
              <span className="mr-1.5 inline-block size-2.5 rounded-full align-middle" style={{ background: picked.tag.c }} />
              {picked.row.fromId === meId ? "You drew this" : `${nameOf(picked.row)} drew this`}
            </p>
            <p className="text-xs text-faint">{new Date(picked.row.at).toLocaleString(undefined, { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" })}</p>
            {picked.row.fromId === meId ? (
              <button
                type="button"
                onClick={() => {
                  onErase(picked.row.id);
                  setPicked(null);
                }}
                className="mt-2 h-9 w-full rounded-lg border border-line text-sm active:bg-elevated"
              >
                Erase
              </button>
            ) : null}
          </div>
        </>
      ) : null}
    </>
  );
}

/** The strip itself, inside the scrolling messages (so it scrolls with them). */
function MarginLayer({
  box,
  height,
  drawing,
  doodles,
  tops,
  meId,
  live,
  liveColor,
  onPick,
  onDown,
  onMove,
  onUp,
}: {
  box: HTMLDivElement;
  height: number;
  drawing: boolean;
  doodles: Placed[];
  tops: Map<string, number>;
  meId: string;
  live: [number, number][][];
  liveColor: string;
  onPick: (d: Placed) => void;
  onDown: (e: React.PointerEvent) => void;
  onMove: (e: React.PointerEvent) => void;
  onUp: () => void;
}) {
  const now = Date.now();
  // Inside the scrolling messages (made relative for this), their full height: doodles scroll with them.
  return (
    <div
      className={"pointer-events-none absolute top-0 right-0 z-[5] " + (drawing ? "bg-accent/5" : "")}
      style={{ width: MARGIN, height: Math.max(height, box.clientHeight) }}
      data-testid="doodle-margin"
    >
      <span className="absolute inset-y-0 left-0 w-px bg-line/70" />
      {doodles.map((d) => {
        const top = tops.get(d.row.id);
        if (top == null) return null;
        const age = now - d.row.at;
        return (
          <svg
            key={d.row.id}
            data-testid="doodle"
            className={"absolute left-0 overflow-visible " + (drawing ? "" : "pointer-events-auto cursor-pointer")}
            style={{ top, opacity: age > 7 * 86400_000 ? 0.35 : age > 86400_000 ? 0.7 : 1 }}
            width={MARGIN}
            height={1}
            onClick={() => onPick(d)}
            aria-label={d.row.fromId === meId ? "Your doodle" : "A doodle"}
          >
            <path d={d.tag.p} fill="none" stroke={d.tag.c} strokeWidth={2.2} strokeLinecap="round" strokeLinejoin="round" />
            <path d={d.tag.p} fill="none" stroke="transparent" strokeWidth={14} />
          </svg>
        );
      })}
      {drawing ? (
        <div className="pointer-events-auto absolute inset-0 touch-none" data-testid="doodle-pad" onPointerDown={onDown} onPointerMove={onMove} onPointerUp={onUp} onPointerCancel={onUp}>
          <svg className="absolute inset-0 h-full w-full overflow-visible">
            {live.map((s, i) => (
              <polyline key={i} points={s.map((p) => p.join(",")).join(" ")} fill="none" stroke={liveColor} strokeWidth={2.2} strokeLinecap="round" strokeLinejoin="round" />
            ))}
          </svg>
        </div>
      ) : null}
    </div>
  );
}
