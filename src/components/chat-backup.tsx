/**
 * Chat backups (chat-backup.ts): export chats as a Signal-format backup with
 * a recovery key, import a backup (ours or Signal's) as read-only history on
 * this phone, and read that history.
 */
import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { Check, ChevronLeft, ChevronRight, Copy, Download, History, Trash2, Upload } from "lucide-react";
import { useBackClose } from "@/lib/sheet-back";
import { nativeApp } from "@/lib/native";
import type { Thread } from "@/lib/messages";
import type { BackupStep, ExportChat, ExportResult, HistoryImport, HistoryItem } from "@/lib/chat-backup";

const field = "h-11 w-full rounded-lg border border-line bg-bg px-3 text-base text-ink outline-none placeholder:text-faint";
const primary = "mt-2 h-11 w-full rounded-lg border border-ink bg-elevated text-sm font-semibold disabled:opacity-50";
const lib = () => import("@/lib/chat-backup");

function BackupSheet({ label, onClose, children, busy = false }: { label: string; onClose: () => void; children: React.ReactNode; busy?: boolean }) {
  useBackClose(() => {
    if (!busy) onClose();
  });
  return createPortal(
    <div
      className="fixed inset-0 z-50 flex items-end justify-center bg-black/60 px-3 pt-[max(1rem,env(safe-area-inset-top))] pb-[max(1.5rem,env(safe-area-inset-bottom))]"
      onClick={() => {
        if (!busy) onClose();
      }}
    >
      <div role="dialog" aria-label={label} className="max-h-full w-full max-w-sm overflow-y-auto rounded-card border border-line bg-surface p-3" onClick={(e) => e.stopPropagation()}>
        <p className="mb-2 text-xs tracking-widest text-faint uppercase">{label}</p>
        {children}
        <button type="button" disabled={busy} onClick={onClose} className="mt-2 h-11 w-full rounded-lg border border-line text-sm disabled:opacity-50">
          {busy ? "Working…" : "Close"}
        </button>
      </div>
    </div>,
    document.body,
  );
}

function Progress({ step }: { step: BackupStep | null }) {
  if (!step) return null;
  const pct = step.total ? Math.min(100, Math.round((step.done / step.total) * 100)) : 0;
  return (
    <div className="mt-3" aria-live="polite">
      <p className="truncate text-xs text-muted">{step.label}…</p>
      <div className="mt-1 h-2 overflow-hidden rounded-full bg-elevated">
        <div className="h-full bg-accent transition-[width]" style={{ width: `${pct}%` }} />
      </div>
    </div>
  );
}

function showKey(key: string) {
  return (key.toUpperCase().match(/.{1,4}/g) ?? []).join(" ");
}

/** Export chats (all, or one from its menu): makes the file, then shows its key. */
export function ExportSheet({ meId, meName, chats, onClose }: { meId: string; meName: string; chats: ExportChat[] | (() => Promise<ExportChat[]>); onClose: () => void }) {
  const [busy, setBusy] = useState(false);
  const [step, setStep] = useState<BackupStep | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState<ExportResult | null>(null);
  const [saved, setSaved] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const one = Array.isArray(chats) && chats.length === 1 ? chats[0] : null;

  const run = async () => {
    setBusy(true);
    setError(null);
    try {
      const list = Array.isArray(chats) ? chats : await chats();
      if (!list.length) throw new Error("There are no chats to export yet.");
      setDone(await (await lib()).exportChats(meId, meName, list, setStep));
    } catch (err) {
      setError(err instanceof Error ? err.message : "Couldn't make the backup.");
    } finally {
      setBusy(false);
      setStep(null);
    }
  };

  const save = async () => {
    if (!done) return;
    try {
      const { shareBlob } = await import("@/lib/share-file");
      const how = await shareBlob(done.filename, new Blob([done.zip.slice().buffer as ArrayBuffer], { type: "application/zip" }), "Chat backup");
      setSaved(how === "saved" ? "Downloaded." : "Handed to your phone to save.");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Couldn't save the file.");
    }
  };

  return (
    <BackupSheet label={one ? `Export ${one.title}` : "Export chats"} onClose={onClose} busy={busy}>
      {!done ? (
        <div className="grid gap-2 text-sm">
          <p className="text-muted">
            {one ? `Everything in this chat` : "Every chat"}: messages and photos, in Signal's backup format, locked with a new recovery key. Places, trips and other cards come out as a line of text; voice notes, videos and files are left out.
          </p>
          <p className="text-xs text-muted">Encrypted messages are opened on this phone first, so they're in the backup (which is itself encrypted).</p>
          <button type="button" disabled={busy} onClick={() => void run()} className={primary}>
            {busy ? "Making the backup…" : one ? "Export this chat" : "Export all chats"}
          </button>
          <Progress step={step} />
        </div>
      ) : (
        <div className="grid gap-2 text-sm">
          <p className="font-semibold">
            {done.messages.toLocaleString()} message{done.messages === 1 ? "" : "s"} and {done.photos.toLocaleString()} photo{done.photos === 1 ? "" : "s"}.
          </p>
          {done.locked ? <p className="text-xs text-muted">{done.locked} encrypted message{done.locked === 1 ? "" : "s"} couldn't be opened on this phone and were left out.</p> : null}
          <div className="rounded-xl border border-line p-3">
            <p className="font-semibold">Your recovery key</p>
            <p className="mt-1 text-xs text-muted">The only way to open this backup. Write it down or keep it in a password manager: we don't keep a copy and can't get it back.</p>
            <p data-testid="recovery-key" className="mt-2 rounded-lg bg-elevated p-2 text-center font-mono text-sm leading-relaxed tracking-wide break-words select-all">
              {showKey(done.key)}
            </p>
            <button
              type="button"
              onClick={() => {
                void navigator.clipboard?.writeText(showKey(done.key)).then(
                  () => setCopied(true),
                  () => setCopied(false),
                );
              }}
              className="mt-2 flex h-10 w-full items-center justify-center gap-2 rounded-lg border border-line text-sm"
            >
              {copied ? <Check className="size-4" /> : <Copy className="size-4" />}
              {copied ? "Copied" : "Copy the key"}
            </button>
          </div>
          <button type="button" onClick={() => void save()} className={primary + " flex items-center justify-center gap-2"}>
            <Download className="size-4" /> Save the backup file
          </button>
          <p className="text-xs text-faint">{done.filename}</p>
          {saved ? <p className="text-xs text-muted">{saved}</p> : null}
        </div>
      )}
      {error ? <p className="mt-2 text-sm text-red-600">{error}</p> : null}
    </BackupSheet>
  );
}

/** Pick a backup and its key or passphrase; it comes in as read-only history. */
function ImportSheet({ onDone, onClose }: { onDone: (imp: HistoryImport) => void; onClose: () => void }) {
  const [files, setFiles] = useState<File[]>([]);
  const [kind, setKind] = useState<"legacy" | "folder" | "unknown" | null>(null);
  const [secret, setSecret] = useState("");
  const [busy, setBusy] = useState(false);
  const [step, setStep] = useState<BackupStep | null>(null);
  const [error, setError] = useState<string | null>(null);
  const folderInput = useRef<HTMLInputElement>(null);
  const canPickFolder = !nativeApp && typeof document !== "undefined" && "webkitdirectory" in document.createElement("input");

  useEffect(() => {
    folderInput.current?.setAttribute("webkitdirectory", "");
  }, []);

  const picked = async (list: FileList | null) => {
    const all = [...(list ?? [])];
    setFiles(all);
    setError(null);
    setKind(all.length ? (await lib()).kindOf(all) : null);
  };

  const run = async () => {
    setBusy(true);
    setError(null);
    try {
      onDone(await (await lib()).importBackup(files, secret, setStep));
    } catch (err) {
      setError(err instanceof Error ? err.message : "Couldn't read that backup.");
    } finally {
      setBusy(false);
      setStep(null);
    }
  };

  const label = kind === "legacy" ? "The 30-digit passphrase" : "The recovery key (64 letters and numbers)";
  return (
    <BackupSheet label="Import a backup" onClose={onClose} busy={busy}>
      <div className="grid gap-2 text-sm">
        <p className="text-muted">A backup from this app, or from Signal: its on-device backup (the SignalBackups folder, or a .zip of it) or an older Android .backup file. Texts and photos come in as history you can read here, on this phone only.</p>
        <label className="flex h-11 cursor-pointer items-center justify-center gap-2 rounded-lg border border-line text-sm">
          <Upload className="size-4" /> Choose a .zip or .backup file
          <input data-testid="backup-file" type="file" accept=".zip,.backup,application/zip,application/octet-stream" className="sr-only" onChange={(e) => void picked(e.target.files)} />
        </label>
        {canPickFolder ? (
          <label className="flex h-11 cursor-pointer items-center justify-center gap-2 rounded-lg border border-line text-sm">
            Choose the SignalBackups folder
            <input ref={folderInput} type="file" multiple className="sr-only" onChange={(e) => void picked(e.target.files)} />
          </label>
        ) : null}
        {files.length ? <p className="truncate text-xs text-faint">{files.length === 1 ? files[0].name : `${files.length} files from ${files[0].webkitRelativePath.split("/")[0] || "a folder"}`}</p> : null}
        {kind === "unknown" ? <p className="text-xs text-red-600">That doesn't look like a Signal backup.</p> : null}
        {kind === "legacy" || kind === "folder" ? (
          <>
            <input
              type="password"
              autoComplete="off"
              autoCapitalize="none"
              spellCheck={false}
              inputMode={kind === "legacy" ? "numeric" : "text"}
              value={secret}
              onChange={(e) => setSecret(e.target.value)}
              placeholder={label}
              aria-label={label}
              className={field}
            />
            <button type="button" disabled={busy || !secret.trim()} onClick={() => void run()} className={primary}>
              {busy ? "Importing…" : "Import"}
            </button>
          </>
        ) : null}
        <Progress step={step} />
        {error ? <p className="text-sm text-red-600">{error}</p> : null}
      </div>
    </BackupSheet>
  );
}

const when = (at: number) => (at ? new Date(at).toLocaleString(undefined, { dateStyle: "medium", timeStyle: "short" }) : "");
const sourceName = (s: HistoryImport["source"]) => (s === "atlas" ? "This app" : s === "signal-old" ? "Signal (older backup)" : "Signal");

function PhotoFromStore({ k }: { k: string }) {
  const [url, setUrl] = useState<string | null>(null);
  useEffect(() => {
    let dead = false;
    let made: string | null = null;
    void lib()
      .then((l) => l.importedPhoto(k))
      .then((blob) => {
        if (dead || !blob) return;
        made = URL.createObjectURL(blob);
        setUrl(made);
      });
    return () => {
      dead = true;
      if (made) URL.revokeObjectURL(made);
    };
  }, [k]);
  return url ? <img src={url} alt="" loading="lazy" className="mt-1 max-h-72 w-full rounded-lg object-cover" /> : <div className="mt-1 h-40 w-full animate-pulse rounded-lg bg-elevated" />;
}

/** A full-screen, read-only look at what was imported. */
function HistoryScreen({ imp, onClose, onDelete }: { imp: HistoryImport; onClose: () => void; onDelete: () => void }) {
  const [chatId, setChatId] = useState<string | null>(null);
  const [items, setItems] = useState<HistoryItem[] | null>(null);
  const [shown, setShown] = useState(200);
  const [confirm, setConfirm] = useState(false);
  const chat = imp.chats.find((c) => c.id === chatId) ?? null;
  useBackClose(onClose);
  useBackClose(() => setChatId(null), Boolean(chatId));

  useEffect(() => {
    if (!chatId) return;
    setItems(null);
    setShown(200);
    void lib()
      .then((l) => l.importedChat(imp.id, chatId))
      .then(setItems);
  }, [chatId, imp.id]);

  const bottom = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (items && shown === 200) bottom.current?.scrollIntoView();
  }, [items, shown]);

  const list = items ? items.slice(Math.max(0, items.length - shown)) : [];
  return createPortal(
    <div className="safe-top safe-bottom fixed inset-0 z-50 overflow-y-auto bg-bg text-ink" role="dialog" aria-label={chat ? chat.title : imp.name}>
      <div className="mx-auto w-full max-w-lg px-4">
        <button type="button" onClick={() => (chat ? setChatId(null) : onClose())} className="mt-3 flex h-11 items-center gap-1 text-sm text-muted">
          <ChevronLeft className="size-4" aria-hidden="true" />
          {chat ? imp.name : "Chats"}
        </button>
        {!chat ? (
          <>
            <h2 className="font-serif text-2xl break-words">{imp.name}</h2>
            <p className="mt-1 text-xs text-muted">
              {sourceName(imp.source)} · imported {when(imp.at)} · read-only
            </p>
            <ul className="mt-4 grid gap-2">
              {imp.chats.map((c) => (
                <li key={c.id}>
                  <button type="button" onClick={() => setChatId(c.id)} className="flex min-h-14 w-full items-center gap-3 rounded-lg border border-line px-3 py-2 text-left active:bg-elevated">
                    <span className="min-w-0 flex-1">
                      <span className="block truncate">{c.title}</span>
                      <span className="block text-xs text-faint">
                        {c.count.toLocaleString()} message{c.count === 1 ? "" : "s"}
                        {c.last ? ` · ${new Date(c.last).toLocaleDateString()}` : ""}
                      </span>
                    </span>
                    <ChevronRight className="size-4 shrink-0 text-faint" aria-hidden="true" />
                  </button>
                </li>
              ))}
            </ul>
            {confirm ? (
              <div className="mt-6 rounded-xl border border-line p-3 text-sm">
                <p>Remove this imported history from this phone? The backup file itself isn't touched.</p>
                <div className="mt-2 flex gap-2">
                  <button type="button" onClick={onDelete} className="h-10 flex-1 rounded-lg border border-ink bg-elevated font-semibold">
                    Remove
                  </button>
                  <button type="button" onClick={() => setConfirm(false)} className="h-10 flex-1 rounded-lg border border-line">
                    Keep
                  </button>
                </div>
              </div>
            ) : (
              <button type="button" onClick={() => setConfirm(true)} className="mt-6 mb-8 flex h-11 w-full items-center justify-center gap-2 rounded-lg border border-line text-sm text-muted">
                <Trash2 className="size-4" /> Remove from this phone
              </button>
            )}
          </>
        ) : (
          <>
            <h2 className="font-serif text-2xl break-words">{chat.title}</h2>
            <p className="mt-1 text-xs text-muted">Read-only history from {sourceName(imp.source)}</p>
            {!items ? <p className="mt-4 text-sm text-muted">Loading…</p> : null}
            {items && items.length > shown ? (
              <button type="button" onClick={() => setShown((n) => n + 500)} className="mt-4 h-10 w-full rounded-lg border border-line text-sm text-muted">
                Show older ({(items.length - shown).toLocaleString()} more)
              </button>
            ) : null}
            <ol className="mt-4 grid gap-2 pb-8" data-testid="history-messages">
              {list.map((m, i) => {
                const prev = list[i - 1];
                const newDay = !prev || new Date(prev.at).toDateString() !== new Date(m.at).toDateString();
                return (
                  <li key={i} className="grid">
                    {newDay && m.at ? <p className="my-2 text-center text-xs text-faint">{new Date(m.at).toLocaleDateString(undefined, { dateStyle: "medium" })}</p> : null}
                    <div className={"max-w-[85%] rounded-2xl border px-3 py-2 text-sm " + (m.mine ? "justify-self-end border-ink bg-elevated" : "justify-self-start border-line bg-surface")}>
                      {chat.group && !m.mine ? <p className="text-xs font-semibold text-muted">{m.from}</p> : null}
                      {m.quote ? <p className="mb-1 border-l-2 border-line pl-2 text-xs text-muted">{m.quote}</p> : null}
                      {m.photos.map((k) => (
                        <PhotoFromStore key={k} k={k} />
                      ))}
                      {m.text ? <p className="whitespace-pre-wrap break-words">{m.text}</p> : null}
                      <p className="mt-0.5 text-right text-[11px] text-faint">{m.at ? new Date(m.at).toLocaleTimeString(undefined, { timeStyle: "short" }) : ""}</p>
                    </div>
                  </li>
                );
              })}
            </ol>
            <div ref={bottom} />
          </>
        )}
      </div>
    </div>,
    document.body,
  );
}

/** Settings › Chats › Backups. */
export function ChatBackups({ meId, meName }: { meId: string; meName: string }) {
  const [imports, setImports] = useState<HistoryImport[] | null>(null);
  const [sheet, setSheet] = useState<"export" | "import" | null>(null);
  const [open, setOpen] = useState<HistoryImport | null>(null);

  useEffect(() => {
    void lib()
      .then((l) => l.listImports())
      .then(setImports);
  }, []);

  const allChats = async (): Promise<ExportChat[]> => {
    const { messageBoard } = await import("@/lib/messages");
    const board = await messageBoard();
    return board.map((b) => ({ thread: b.thread as Thread, title: b.title }));
  };

  return (
    <section className="mt-6">
      <h2 className="font-serif text-2xl">Backups</h2>
      <p className="mt-1 text-sm text-muted">Export your chats as a Signal-format backup, or bring in one from Signal to read here. A single chat can be exported from its menu too.</p>
      {meId ? (
        <div className="mt-3 grid grid-cols-2 gap-2">
          <button type="button" onClick={() => setSheet("export")} className="flex h-12 items-center justify-center gap-2 rounded-lg border border-ink bg-elevated text-sm">
            <Download className="size-4" /> Export chats
          </button>
          <button type="button" onClick={() => setSheet("import")} className="flex h-12 items-center justify-center gap-2 rounded-lg border border-line text-sm">
            <Upload className="size-4" /> Import
          </button>
        </div>
      ) : (
        <p className="mt-3 text-sm text-muted">Sign in to export your chats.</p>
      )}
      {!meId ? (
        <button type="button" onClick={() => setSheet("import")} className="mt-2 flex h-12 w-full items-center justify-center gap-2 rounded-lg border border-line text-sm">
          <Upload className="size-4" /> Import a backup
        </button>
      ) : null}
      {imports?.length ? (
        <ul className="mt-3 grid gap-2">
          {imports.map((imp) => (
            <li key={imp.id}>
              <button type="button" onClick={() => setOpen(imp)} className="flex min-h-14 w-full items-center gap-3 rounded-lg border border-line px-3 py-2 text-left active:bg-elevated">
                <History className="size-[18px] shrink-0 text-muted" aria-hidden="true" />
                <span className="min-w-0 flex-1">
                  <span className="block truncate">{imp.name}</span>
                  <span className="block text-xs text-faint">
                    {sourceName(imp.source)} · {imp.chats.length} chat{imp.chats.length === 1 ? "" : "s"}
                    {imp.photos ? ` · ${imp.photos} photo${imp.photos === 1 ? "" : "s"}` : ""}
                  </span>
                </span>
                <ChevronRight className="size-4 shrink-0 text-faint" aria-hidden="true" />
              </button>
            </li>
          ))}
        </ul>
      ) : null}
      {sheet === "export" ? <ExportSheet meId={meId} meName={meName} chats={allChats} onClose={() => setSheet(null)} /> : null}
      {sheet === "import" ? (
        <ImportSheet
          onClose={() => setSheet(null)}
          onDone={(imp) => {
            setImports((cur) => [imp, ...(cur ?? [])]);
            setSheet(null);
            setOpen(imp);
          }}
        />
      ) : null}
      {open ? (
        <HistoryScreen
          imp={open}
          onClose={() => setOpen(null)}
          onDelete={() => {
            const id = open.id;
            setOpen(null);
            setImports((cur) => (cur ?? []).filter((x) => x.id !== id));
            void lib().then((l) => l.deleteImport(id));
          }}
        />
      ) : null}
    </section>
  );
}
