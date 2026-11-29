/** Pick an exported travel log (CSV) and bring it back. What came in is shown by the places list (it outlives this button). */
import { useRef, useState } from "react";
import { Loader2, Upload } from "lucide-react";

export function ImportLogButton({ onImport, className = "", compact = false }: { onImport: (file: File) => Promise<string>; className?: string; compact?: boolean }) {
  const input = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  return (
    <div className={className}>
      <input
        ref={input}
        type="file"
        accept=".csv,text/csv,text/comma-separated-values,text/plain"
        className="hidden"
        aria-label="Travel log file"
        onChange={async (event) => {
          const file = event.target.files?.[0];
          event.target.value = "";
          if (!file) return;
          setBusy(true);
          try {
            await onImport(file);
          } finally {
            setBusy(false);
          }
        }}
      />
      <button
        type="button"
        disabled={busy}
        onClick={() => input.current?.click()}
        className={compact ? "flex h-8 items-center gap-1 rounded-full border border-line px-3 text-xs text-muted disabled:opacity-60" : "flex h-10 items-center gap-1.5 rounded-full bg-ink px-4 text-sm font-medium text-bg disabled:opacity-60"}
      >
        {busy ? <Loader2 className={compact ? "size-3.5 animate-spin" : "size-4 animate-spin"} aria-hidden /> : <Upload className={compact ? "size-3.5" : "size-4"} aria-hidden />}
        {busy ? "Importing…" : compact ? "Import" : "Import a travel log"}
      </button>
    </div>
  );
}
