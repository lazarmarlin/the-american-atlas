/**
 * The app's own drop-down: a button that opens a sheet from the bottom of the screen, in the app's
 * look, instead of the phone's grey system picker. Long lists get a search box; options can be in
 * groups, with an emoji or a glyph and a second line.
 */
import { useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { Check, ChevronDown, Search, X } from "lucide-react";
import { Glyph } from "@/components/glyph";

export type PickerOption = { value: string; label: string; sub?: string; group?: string; emoji?: string; glyph?: string; disabled?: boolean };

export function Picker({
  value,
  onChange,
  options,
  label,
  placeholder = "Pick one",
  title,
  className = "",
  searchable,
}: {
  value: string;
  onChange: (value: string) => void;
  options: PickerOption[];
  /** What it's for (read out, and the sheet's title unless `title` says otherwise). */
  label: string;
  placeholder?: string;
  title?: string;
  /** The button's look (size, border, background). */
  className?: string;
  /** A search box (on by default for long lists). */
  searchable?: boolean;
}) {
  const [open, setOpen] = useState(false);
  const chosen = options.find((o) => o.value === value);
  return (
    <>
      <button
        type="button"
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-label={`${label}: ${chosen?.label ?? placeholder}`}
        onClick={() => setOpen(true)}
        className={"flex min-w-0 items-center gap-2 text-left " + className}
      >
        {chosen?.glyph || chosen?.emoji ? <Glyph name={chosen.glyph ?? ""} emoji={chosen.emoji ?? ""} size={18} /> : null}
        <span className={"min-w-0 flex-1 truncate " + (chosen ? "" : "text-muted")}>{chosen?.label ?? placeholder}</span>
        <ChevronDown aria-hidden className="size-4 shrink-0 text-faint" />
      </button>
      {open ? (
        <PickerSheet
          title={title ?? label}
          options={options}
          value={value}
          searchable={searchable ?? options.length > 12}
          onPick={(v) => {
            setOpen(false);
            if (v !== value) onChange(v);
          }}
          onClose={() => setOpen(false)}
        />
      ) : null}
    </>
  );
}

function PickerSheet({ title, options, value, searchable, onPick, onClose }: { title: string; options: PickerOption[]; value: string; searchable: boolean; onPick: (v: string) => void; onClose: () => void }) {
  const [q, setQ] = useState("");
  const list = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const key = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", key);
    // Start with the chosen one in view.
    list.current?.querySelector('[aria-selected="true"]')?.scrollIntoView({ block: "center" });
    return () => window.removeEventListener("keydown", key);
  }, [onClose]);
  const shown = useMemo(() => {
    const t = q.trim().toLowerCase();
    return t ? options.filter((o) => `${o.label} ${o.sub ?? ""} ${o.group ?? ""}`.toLowerCase().includes(t)) : options;
  }, [q, options]);
  let lastGroup: string | undefined;
  return createPortal(
    <div className="fixed inset-0 z-[95] flex flex-col justify-end bg-black/55" onClick={onClose}>
      <div role="dialog" aria-label={title} onClick={(e) => e.stopPropagation()} className="mx-auto flex max-h-[78vh] w-full max-w-lg flex-col rounded-t-2xl border border-b-0 border-line bg-surface pb-[env(safe-area-inset-bottom)] shadow-2xl">
        <span aria-hidden className="mx-auto mt-2 block h-1 w-10 rounded-full bg-line" />
        <div className="flex items-center gap-2 px-4 pt-1 pb-2">
          <p className="min-w-0 flex-1 truncate text-[15px] font-semibold">{title}</p>
          <button type="button" aria-label="Close" onClick={onClose} className="grid size-9 place-items-center rounded-full text-muted">
            <X className="size-5" />
          </button>
        </div>
        {searchable ? (
          <label className="mx-4 mb-2 flex h-10 items-center gap-2 rounded-full border border-line bg-bg px-3">
            <Search aria-hidden className="size-4 text-faint" />
            <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search" aria-label={`Search ${title}`} className="min-w-0 flex-1 bg-transparent text-base outline-none placeholder:text-faint" />
          </label>
        ) : null}
        <div ref={list} role="listbox" aria-label={title} className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-2 pb-3">
          {shown.length ? (
            shown.map((o) => {
              const head = o.group && o.group !== lastGroup ? o.group : null;
              lastGroup = o.group;
              const on = o.value === value;
              return (
                <div key={o.value}>
                  {head ? <p className="px-3 pt-3 pb-1 text-[11px] font-semibold tracking-wide text-faint uppercase">{head}</p> : null}
                  <button
                    type="button"
                    role="option"
                    aria-selected={on}
                    disabled={o.disabled}
                    onClick={() => onPick(o.value)}
                    className={"flex min-h-12 w-full items-center gap-3 rounded-xl px-3 py-2 text-left disabled:opacity-40 " + (on ? "bg-elevated" : "active:bg-elevated")}
                  >
                    {o.glyph || o.emoji ? <Glyph name={o.glyph ?? ""} emoji={o.emoji ?? ""} size={26} /> : null}
                    <span className="min-w-0 flex-1">
                      <span className={"block text-[15px] " + (on ? "font-semibold" : "")}>{o.label}</span>
                      {o.sub ? <span className="block text-xs text-muted">{o.sub}</span> : null}
                    </span>
                    {on ? <Check aria-hidden className="size-5 shrink-0 text-accent" /> : null}
                  </button>
                </div>
              );
            })
          ) : (
            <p className="px-3 py-6 text-center text-sm text-muted">Nothing matches.</p>
          )}
        </div>
      </div>
    </div>,
    document.body,
  );
}
