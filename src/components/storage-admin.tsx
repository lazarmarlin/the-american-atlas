/**
 * Settings › (bottom of the menu) Storage, for admins only: how full the database and the file
 * storage are, against the free plans' room. Nothing shows for anyone else.
 */
import { useEffect, useState } from "react";
import { RefreshCw } from "lucide-react";
import type { StorageReport } from "@/lib/storage-report";

/** Neon's free plan: 1 GB a project. Cloudflare R2's free allowance: 10 GB. */
const DB_ROOM = 1024 ** 3;
const FILES_ROOM = 10 * 1024 ** 3;

const KIND_NAMES: Record<string, string> = {
  thumb: "Photo previews",
  chat: "Chat photos",
  photo: "Photos on the map",
  voice: "Voice notes",
  video: "Videos",
  file: "Files",
  wall: "Chat wallpapers",
};

export function bytesText(n: number) {
  if (n < 1024) return `${n} B`;
  if (n < 1024 ** 2) return `${(n / 1024).toFixed(0)} KB`;
  if (n < 1024 ** 3) return `${(n / 1024 ** 2).toFixed(n < 10 * 1024 ** 2 ? 1 : 0)} MB`;
  return `${(n / 1024 ** 3).toFixed(2)} GB`;
}

function Meter({ used, room, label }: { used: number; room: number; label: string }) {
  const share = Math.min(1, used / room);
  const pct = used / room;
  const tone = pct > 0.85 ? "#d7263d" : pct > 0.6 ? "#e0a640" : "#3a9d5d";
  return (
    <div className="mt-2">
      <div className="flex items-baseline justify-between gap-2">
        <span className="font-serif text-2xl leading-none">{bytesText(used)}</span>
        <span className="text-xs text-muted">
          {pct < 0.001 ? "<0.1" : (pct * 100).toFixed(pct < 0.1 ? 1 : 0)}% of {label}
        </span>
      </div>
      <span className="mt-2 block h-2 overflow-hidden rounded-full bg-line" aria-hidden="true">
        <span className="block h-full rounded-full" style={{ width: `${Math.max(1, share * 100)}%`, background: tone }} />
      </span>
    </div>
  );
}

export function StorageAdmin() {
  const [report, setReport] = useState<StorageReport | null>(null);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const load = () => {
    setBusy(true);
    setErr(null);
    void import("@/lib/storage-report")
      .then(({ storageReport }) => storageReport())
      .then(setReport)
      .catch((e) => setErr(e instanceof Error ? e.message : "Couldn't check."))
      .finally(() => setBusy(false));
  };
  useEffect(load, []);
  if (!report?.admin) return null;
  const { db, files } = report;
  return (
    <section className="mt-8 rounded-card border border-dashed border-accent bg-surface p-3" aria-label="Storage">
      <div className="flex items-center justify-between gap-2">
        <p className="text-xs font-semibold tracking-wide text-accent uppercase">Storage · admin</p>
        <button type="button" onClick={load} disabled={busy} aria-label="Check again" className="grid size-9 place-items-center rounded-full text-muted disabled:opacity-50">
          <RefreshCw className={"size-4 " + (busy ? "animate-spin" : "")} />
        </button>
      </div>
      {err || report.error ? <p className="mt-1 text-sm text-muted">{err ?? report.error}</p> : null}

      {db ? (
        <div className="mt-2">
          <p className="text-sm font-medium">Database (Neon)</p>
          <Meter used={db.bytes} room={DB_ROOM} label="the free plan's 1 GB" />
          <p className="mt-2 text-xs text-muted">
            {db.messages.toLocaleString()} messages{db.imported ? `, ${db.imported.toLocaleString()} of them from Signal` : ""}
          </p>
          <ul className="mt-2 grid gap-0.5 text-sm">
            {db.tables.slice(0, 8).map((t) => (
              <li key={t.name} className="flex justify-between gap-2">
                <span className="truncate">
                  {t.name} {t.rows > 0 ? <span className="text-xs text-faint">~{t.rows.toLocaleString()} rows</span> : null}
                </span>
                <span className="tabular-nums">{bytesText(t.bytes)}</span>
              </li>
            ))}
          </ul>
          {db.inline.length ? (
            <p className="mt-2 text-xs text-muted">
              Still in the database (moving to R2 bit by bit): {db.inline.map((r) => `${r.what.toLowerCase()} ${r.n.toLocaleString()} · ${bytesText(r.bytes)}`).join("; ")}
            </p>
          ) : (
            <p className="mt-2 text-xs text-muted">No photos left in the database: they're all on R2.</p>
          )}
        </div>
      ) : null}

      {files ? (
        <div className="mt-5">
          <p className="text-sm font-medium">File storage (Cloudflare R2)</p>
          {files.on ? (
            <>
              <Meter used={files.bytes} room={FILES_ROOM} label="R2's free 10 GB" />
              <p className="mt-2 text-xs text-muted">
                {files.partial ? "At least " : ""}
                {files.count.toLocaleString()} files
                {files.partial ? " (stopped counting partway: a big bucket)" : ""}
              </p>
              <ul className="mt-2 grid gap-0.5 text-sm">
                {files.kinds.map((k) => (
                  <li key={k.kind} className="flex justify-between gap-2">
                    <span className="truncate">
                      {KIND_NAMES[k.kind] ?? k.kind} <span className="text-xs text-faint">{k.count.toLocaleString()}</span>
                    </span>
                    <span className="tabular-nums">{bytesText(k.bytes)}</span>
                  </li>
                ))}
              </ul>
            </>
          ) : (
            <p className="mt-1 text-sm text-muted">R2 isn't set up on this server.</p>
          )}
        </div>
      ) : null}
      {report.at ? <p className="mt-4 text-[11px] text-faint">Checked {new Date(report.at).toLocaleTimeString([], { hour: "numeric", minute: "2-digit" })}</p> : null}
    </section>
  );
}
