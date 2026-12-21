import { useEffect, useState } from "react";
import { CloudOff, RefreshCw, X } from "lucide-react";
import { clearTurned, flushFieldLog, loadFieldLog, useFieldLog } from "@/lib/field-log";

/**
 * The field log on the hunt map (field-log.ts): how many things are waiting for signal, a moment
 * of "synced" once they've gone, and anything the server didn't count, with why.
 */
export function FieldLogBar() {
  const notes = useFieldLog((s) => s.notes);
  const syncing = useFieldLog((s) => s.syncing);
  const turned = useFieldLog((s) => s.turned);
  const synced = useFieldLog((s) => s.synced);
  const [offline, setOffline] = useState(() => typeof navigator !== "undefined" && navigator.onLine === false);
  const [showSynced, setShowSynced] = useState(false);
  const [open, setOpen] = useState(false);
  useEffect(() => {
    void loadFieldLog();
    const on = () => setOffline(navigator.onLine === false);
    window.addEventListener("online", on);
    window.addEventListener("offline", on);
    return () => {
      window.removeEventListener("online", on);
      window.removeEventListener("offline", on);
    };
  }, []);
  useEffect(() => {
    if (!synced) return;
    setShowSynced(true);
    const t = window.setTimeout(() => setShowSynced(false), 4000);
    return () => window.clearTimeout(t);
  }, [synced]);

  const waiting = notes.length;
  if (!waiting && !turned.length && !showSynced && !offline) return null;
  const line = syncing
    ? `Syncing ${waiting} field ${waiting === 1 ? "note" : "notes"}…`
    : waiting
      ? `${waiting} field ${waiting === 1 ? "note" : "notes"} waiting for signal`
      : showSynced && synced
        ? `Synced ${synced.n} field ${synced.n === 1 ? "note" : "notes"}`
        : offline
          ? "No signal: keep hunting, it all syncs later"
          : turned.length
            ? `${turned.length} didn't count`
            : "";
  return (
    <div className="journal pointer-events-auto mx-auto w-fit max-w-[calc(100%-1.5rem)]">
      <div className="flex items-center gap-2 rounded-full border border-[#6b4a2a]/40 bg-[#f8f2e3]/95 py-1 pr-1 pl-3 text-[13px] text-[#2a2620] shadow-md" role="status" aria-label="Field log">
        {syncing ? <RefreshCw className="size-3.5 shrink-0 animate-spin" aria-hidden /> : waiting || offline ? <CloudOff className="size-3.5 shrink-0" aria-hidden /> : <span aria-hidden className="size-2 shrink-0 rounded-full bg-[#4f7a3a]" />}
        <span className="min-w-0 truncate font-medium">{line}</span>
        {turned.length ? (
          <button type="button" onClick={() => setOpen((v) => !v)} className="h-7 shrink-0 rounded-full bg-[#8a3b2e] px-2.5 text-[12px] font-semibold text-white">
            {turned.length} didn&rsquo;t count
          </button>
        ) : waiting && !syncing && !offline ? (
          <button type="button" onClick={() => void flushFieldLog()} className="h-7 shrink-0 rounded-full bg-[#2a2620] px-2.5 text-[12px] font-semibold text-[#f8f2e3]">
            Sync now
          </button>
        ) : (
          <span className="w-1" />
        )}
      </div>
      {open && turned.length ? (
        <div className="mt-1.5 rounded-xl border border-[#6b4a2a]/40 bg-[#f8f2e3] p-3 text-[13px] text-[#2a2620] shadow-lg" role="dialog" aria-label="Didn't count">
          <div className="flex items-center gap-2">
            <p className="flex-1 font-serif text-[15px] font-semibold">Done with no signal, but didn&rsquo;t count</p>
            <button type="button" aria-label="Close" onClick={() => setOpen(false)} className="grid size-8 place-items-center rounded-full">
              <X className="size-4" aria-hidden />
            </button>
          </div>
          <ul className="mt-1 grid gap-1.5">
            {turned.map((t, i) => (
              <li key={i} className="leading-snug">
                <b>{t.label}</b>: {t.why}
              </li>
            ))}
          </ul>
          <button
            type="button"
            onClick={() => {
              clearTurned();
              setOpen(false);
            }}
            className="mt-2 h-9 w-full rounded-full border border-[#2a2620] text-[13px] font-semibold"
          >
            Got it
          </button>
        </div>
      ) : null}
    </div>
  );
}
