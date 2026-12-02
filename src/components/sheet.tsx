/**
 * The app's bottom sheet: the frame the picker, the date picker and confirmations open in. Over
 * everything, closes on Escape or a tap outside, clear of the home bar.
 */
import { useEffect, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { X } from "lucide-react";

export function BottomSheet({ title, onClose, children, tall = false }: { title: string; onClose: () => void; children: ReactNode; tall?: boolean }) {
  useEffect(() => {
    const key = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", key);
    return () => window.removeEventListener("keydown", key);
  }, [onClose]);
  return createPortal(
    <div className="fixed inset-0 z-[95] flex flex-col justify-end bg-black/55" onClick={onClose}>
      <div role="dialog" aria-label={title} onClick={(e) => e.stopPropagation()} className={"mx-auto flex w-full max-w-lg flex-col rounded-t-2xl border border-b-0 border-line bg-surface pb-[env(safe-area-inset-bottom)] shadow-2xl " + (tall ? "max-h-[78vh]" : "max-h-[90vh]")}>
        <span aria-hidden className="mx-auto mt-2 block h-1 w-10 rounded-full bg-line" />
        <div className="flex items-center gap-2 px-4 pt-1 pb-2">
          <p className="min-w-0 flex-1 truncate text-[15px] font-semibold">{title}</p>
          <button type="button" aria-label="Close" onClick={onClose} className="grid size-9 place-items-center rounded-full text-muted">
            <X className="size-5" />
          </button>
        </div>
        {children}
      </div>
    </div>,
    document.body,
  );
}

/** "Are you sure?", in the app's look: a title, a line or two, and the button that does it. */
export function ConfirmSheet({ title, body, ok, danger = false, onOk, onClose }: { title: string; body?: ReactNode; ok: string; danger?: boolean; onOk: () => void; onClose: () => void }) {
  return (
    <BottomSheet title={title} onClose={onClose}>
      {body ? <div className="px-4 text-sm text-muted">{body}</div> : null}
      <div className="flex gap-2 px-4 pt-4 pb-4">
        <button type="button" onClick={onClose} className="h-11 flex-1 rounded-xl border border-line text-sm font-semibold">
          Cancel
        </button>
        <button
          type="button"
          onClick={() => {
            onClose();
            onOk();
          }}
          className={"h-11 flex-1 rounded-xl text-sm font-semibold " + (danger ? "bg-[#e2553f] text-white" : "bg-accent text-accent-ink")}
        >
          {ok}
        </button>
      </div>
    </BottomSheet>
  );
}

/** A confirmation as a hook: ask(...) opens it; render `sheet` somewhere. */
export function useConfirm() {
  const [q, setQ] = useState<{ title: string; body?: ReactNode; ok: string; danger?: boolean; then: () => void } | null>(null);
  return {
    ask: (title: string, opts: { body?: ReactNode; ok: string; danger?: boolean }, then: () => void) => setQ({ title, ...opts, then }),
    sheet: q ? <ConfirmSheet title={q.title} body={q.body} ok={q.ok} danger={q.danger} onOk={q.then} onClose={() => setQ(null)} /> : null,
  };
}
