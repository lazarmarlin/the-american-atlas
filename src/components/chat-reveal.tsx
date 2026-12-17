// Scratch-to-reveal photos: sent covered, scratched off with a finger. The sender sees how much
// (src/lib/photo-reveal.ts keeps just that number).
import { useEffect, useRef, useState } from "react";
import type { Thread } from "@/lib/messages";

const DONE_AT = 0.62;
const KEEP = "atlas-revealed";
const revealedIds = (): string[] => {
  try {
    return JSON.parse(localStorage.getItem(KEEP) || "[]") as string[];
  } catch {
    return [];
  }
};
export const isRevealed = (id: string) => revealedIds().includes(id);
function markRevealed(id: string) {
  try {
    localStorage.setItem(KEEP, JSON.stringify([...revealedIds().filter((x) => x !== id), id].slice(-500)));
  } catch {
    /* fine */
  }
}

function report(thread: Thread, id: string, pct: number) {
  void import("@/lib/photo-reveal").then(({ setReveal }) => setReveal({ data: { thread, id, pct } })).catch(() => {});
}

export function ScratchCover({ id, thread, onDone }: { id: string; thread: Thread; onDone: () => void }) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const last = useRef<[number, number] | null>(null);
  const sent = useRef(0);
  const [fading, setFading] = useState(false);
  const [gone, setGone] = useState(false);
  const [pct, setPct] = useState(0);

  useEffect(() => {
    const c = canvas.current;
    if (!c) return;
    const r = c.getBoundingClientRect();
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    c.width = Math.max(40, Math.round(r.width * dpr));
    c.height = Math.max(40, Math.round(r.height * dpr));
    const g = c.getContext("2d")!;
    // A frosted, silvery card with a few glints, and the hint.
    const grad = g.createLinearGradient(0, 0, c.width, c.height);
    grad.addColorStop(0, "#b9b3a8");
    grad.addColorStop(0.5, "#e8e2d6");
    grad.addColorStop(1, "#a9a296");
    g.fillStyle = grad;
    g.fillRect(0, 0, c.width, c.height);
    for (let i = 0; i < 900; i++) {
      g.fillStyle = `rgba(255,255,255,${(i % 7) / 30})`;
      g.fillRect((i * 97) % c.width, (i * 53) % c.height, dpr, dpr);
    }
    g.fillStyle = "#4a4338";
    g.font = `600 ${14 * dpr}px system-ui, sans-serif`;
    g.textAlign = "center";
    g.fillText("Scratch to reveal", c.width / 2, c.height / 2);
    g.font = `${20 * dpr}px system-ui`;
    g.fillText("✨", c.width / 2, c.height / 2 - 24 * dpr);
  }, []);

  function scratch(x: number, y: number) {
    const c = canvas.current!;
    const g = c.getContext("2d")!;
    const r = c.getBoundingClientRect();
    const k = c.width / r.width;
    const px = (x - r.left) * k;
    const py = (y - r.top) * (c.height / r.height);
    g.globalCompositeOperation = "destination-out";
    g.lineCap = "round";
    g.lineWidth = 34 * k;
    g.beginPath();
    const [lx, ly] = last.current ?? [px, py];
    g.moveTo(lx, ly);
    g.lineTo(px, py);
    g.stroke();
    last.current = [px, py];
  }

  function measure() {
    const c = canvas.current!;
    const data = c.getContext("2d")!.getImageData(0, 0, c.width, c.height).data;
    let clear = 0;
    let all = 0;
    for (let i = 3; i < data.length; i += 4 * 16) {
      all++;
      if (data[i]! < 40) clear++;
    }
    const share = all ? clear / all : 0;
    setPct(Math.round(share * 100));
    if (share >= DONE_AT) {
      setFading(true);
      markRevealed(id);
      report(thread, id, 100);
      window.setTimeout(() => {
        setGone(true);
        onDone();
      }, 450);
      return;
    }
    // The sender hears about it in steps of 10%.
    const step = Math.floor(share * 10) * 10;
    if (step > sent.current) {
      sent.current = step;
      report(thread, id, step);
    }
  }

  if (gone) return null;
  return (
    <canvas
      ref={canvas}
      data-testid="scratch-cover"
      data-pct={pct}
      aria-label="Covered photo: scratch it to see it"
      className={"absolute inset-0 h-full w-full touch-none rounded-[inherit] transition-opacity duration-500 " + (fading ? "opacity-0" : "")}
      onPointerDown={(e) => {
        e.stopPropagation();
        e.currentTarget.setPointerCapture(e.pointerId);
        last.current = null;
        scratch(e.clientX, e.clientY);
      }}
      onPointerMove={(e) => {
        if (e.buttons === 0 && e.pointerType === "mouse") return;
        if (last.current === null) return;
        scratch(e.clientX, e.clientY);
      }}
      onPointerUp={(e) => {
        e.stopPropagation();
        last.current = null;
        measure();
      }}
      onClick={(e) => e.stopPropagation()}
      onContextMenu={(e) => e.preventDefault()}
    />
  );
}

/** For your own covered photos in a chat: how much each has been scratched off. */
export function useReveals(thread: Thread, ids: string[]) {
  const [pcts, setPcts] = useState<Record<string, number>>({});
  const key = ids.join(",");
  useEffect(() => {
    if (!ids.length) return;
    let dead = false;
    const pull = () => {
      if (document.visibilityState === "hidden") return;
      void import("@/lib/photo-reveal")
        .then(({ revealsOf }) => revealsOf({ data: { thread, ids } }))
        .then((got) => {
          if (!dead) setPcts(got);
        })
        .catch(() => {});
    };
    pull();
    const timer = window.setInterval(pull, 45_000);
    return () => {
      dead = true;
      window.clearInterval(timer);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [thread.kind, thread.id, key]);
  return pcts;
}

export const revealLine = (pct: number | undefined) => (pct === undefined || pct === 0 ? "Covered: not scratched yet" : pct >= 100 ? "Revealed" : `${pct}% revealed`);
