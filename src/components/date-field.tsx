/**
 * The app's own date picker: tap the field (whatever it looks like) and a calendar opens in a
 * bottom sheet, instead of the phone's. Days as "YYYY-MM-DD"; min and max are honored.
 */
import { useState, type ReactNode } from "react";
import { ChevronLeft, ChevronRight, ChevronsLeft, ChevronsRight } from "lucide-react";
import { BottomSheet } from "@/components/sheet";

const pad = (n: number) => String(n).padStart(2, "0");
export const todayIso = () => {
  const d = new Date();
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
};
const iso = (y: number, m: number, d: number) => `${y}-${pad(m + 1)}-${pad(d)}`;
const parse = (s: string | null | undefined) => {
  const m = s ? /^(\d{4})-(\d{2})-(\d{2})$/.exec(s) : null;
  return m ? { y: Number(m[1]), m: Number(m[2]) - 1, d: Number(m[3]) } : null;
};
const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
/** "Tue, Dec 1, 2026". */
export function niceDay(s: string) {
  const p = parse(s);
  if (!p) return s;
  return new Date(Date.UTC(p.y, p.m, p.d, 12)).toLocaleDateString("en-US", { weekday: "short", month: "short", day: "numeric", year: "numeric", timeZone: "UTC" });
}

export function DateField({
  value,
  onChange,
  label,
  min,
  max,
  clearable = true,
  className = "",
  placeholder = "Pick a day",
  children,
}: {
  value: string | null;
  onChange: (day: string | null) => void;
  label: string;
  min?: string | null;
  max?: string | null;
  clearable?: boolean;
  className?: string;
  placeholder?: string;
  /** What the field shows (defaults to the date, or the placeholder). */
  children?: ReactNode;
}) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button type="button" aria-haspopup="dialog" aria-label={`${label}: ${value ? niceDay(value) : placeholder}`} onClick={() => setOpen(true)} className={"text-left " + className}>
        {children ?? <span className={value ? "" : "text-faint"}>{value ? niceDay(value) : placeholder}</span>}
      </button>
      {open ? (
        <CalendarSheet
          title={label}
          value={value}
          min={min ?? null}
          max={max ?? null}
          clearable={clearable}
          onPick={(d) => {
            setOpen(false);
            if (d !== value) onChange(d);
          }}
          onClose={() => setOpen(false)}
        />
      ) : null}
    </>
  );
}

function CalendarSheet({ title, value, min, max, clearable, onPick, onClose }: { title: string; value: string | null; min: string | null; max: string | null; clearable: boolean; onPick: (d: string | null) => void; onClose: () => void }) {
  const today = todayIso();
  const start = parse(value) ?? parse(max && today > max ? max : min && today < min ? min : today)!;
  const [view, setView] = useState({ y: start.y, m: start.m });
  const ok = (d: string) => (!min || d >= min) && (!max || d <= max);
  const first = new Date(Date.UTC(view.y, view.m, 1)).getUTCDay();
  const days = new Date(Date.UTC(view.y, view.m + 1, 0)).getUTCDate();
  const step = (months: number) => setView((v) => {
    const n = v.y * 12 + v.m + months;
    return { y: Math.floor(n / 12), m: ((n % 12) + 12) % 12 };
  });
  const cells: (number | null)[] = [...Array(first).fill(null), ...Array.from({ length: days }, (_, i) => i + 1)];
  const nav = "grid size-10 place-items-center rounded-full text-muted active:bg-elevated";
  return (
    <BottomSheet title={title} onClose={onClose}>
      <div className="px-3">
        <div className="flex items-center gap-1">
          <button type="button" aria-label="A year back" onClick={() => step(-12)} className={nav}>
            <ChevronsLeft className="size-5" />
          </button>
          <button type="button" aria-label="A month back" onClick={() => step(-1)} className={nav}>
            <ChevronLeft className="size-5" />
          </button>
          <p className="flex-1 text-center text-[15px] font-semibold" aria-live="polite">
            {MONTHS[view.m]} {view.y}
          </p>
          <button type="button" aria-label="A month on" onClick={() => step(1)} className={nav}>
            <ChevronRight className="size-5" />
          </button>
          <button type="button" aria-label="A year on" onClick={() => step(12)} className={nav}>
            <ChevronsRight className="size-5" />
          </button>
        </div>
        <div className="mt-1 grid grid-cols-7 text-center text-[11px] font-semibold text-faint" aria-hidden>
          {["S", "M", "T", "W", "T", "F", "S"].map((d, i) => (
            <span key={i} className="py-1">
              {d}
            </span>
          ))}
        </div>
        <div className="grid grid-cols-7 gap-y-1" role="grid" aria-label={`${MONTHS[view.m]} ${view.y}`}>
          {cells.map((d, i) => {
            if (!d) return <span key={i} />;
            const day = iso(view.y, view.m, d);
            const on = day === value;
            const can = ok(day);
            return (
              <button
                key={i}
                type="button"
                disabled={!can}
                aria-label={niceDay(day)}
                aria-pressed={on}
                onClick={() => onPick(day)}
                className={
                  "mx-auto grid size-10 place-items-center rounded-full text-[15px] tabular-nums disabled:text-faint/40 " +
                  (on ? "bg-accent font-semibold text-accent-ink" : day === today ? "ring-1 ring-accent" : "active:bg-elevated")
                }
              >
                {d}
              </button>
            );
          })}
        </div>
      </div>
      <div className="flex gap-2 px-4 pt-3 pb-4">
        {clearable && value ? (
          <button type="button" onClick={() => onPick(null)} className="h-11 flex-1 rounded-xl border border-line text-sm font-semibold text-muted">
            Clear
          </button>
        ) : null}
        <button type="button" disabled={!ok(today)} onClick={() => onPick(today)} className="h-11 flex-1 rounded-xl border border-line text-sm font-semibold disabled:text-faint">
          Today
        </button>
      </div>
    </BottomSheet>
  );
}
