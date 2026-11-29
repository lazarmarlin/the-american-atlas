/**
 * Pieces every board screen shares: the kind's icon tile, a progress bar and the small uppercase
 * label. Each kind's look and the dates and money in words are in src/lib/board-look.ts.
 */
import type { ReactNode } from "react";
import type { BoardKind } from "@/lib/boards";
import { KIND_LOOK } from "@/lib/board-look";

/** The kind's icon on its own soft tile. */

export function BoardKindIcon({ kind, size = "md" }: { kind: BoardKind; size?: "sm" | "md" | "lg" }) {
  const look = KIND_LOOK[kind];
  const Icon = look.icon;
  const box = size === "lg" ? "size-12 rounded-2xl" : size === "sm" ? "size-9 rounded-xl" : "size-11 rounded-xl";
  return (
    <span className={"grid shrink-0 place-items-center " + box} style={{ background: `${look.tint}24`, color: look.tint }}>
      <Icon className={size === "lg" ? "size-6" : size === "sm" ? "size-4" : "size-5"} strokeWidth={1.9} />
    </span>
  );
}

export function Bar({ kind, done, total }: { kind: BoardKind; done: number; total: number }) {
  const share = total ? done / total : 0;
  return (
    <span className="block h-1.5 overflow-hidden rounded-full bg-line" aria-hidden="true">
      <span className="block h-full rounded-full transition-[width] duration-500" style={{ width: `${Math.round(share * 100)}%`, background: KIND_LOOK[kind].tint }} />
    </span>
  );
}

export function Label({ children }: { children: ReactNode }) {
  return <p className="text-[11px] tracking-[0.14em] text-faint uppercase">{children}</p>;
}

