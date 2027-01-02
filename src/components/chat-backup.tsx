/**
 * Chat backups (chat-backup.ts): export chats as a Signal-format backup with
 * a recovery key, import a backup (ours or Signal's) as read-only history on
 * this phone, and read that history.
 */
import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { Check, ChevronLeft, ChevronRight, Copy, Download, History, MessageSquarePlus, Trash2, Upload } from "lucide-react";
import { useBackClose } from "@/lib/sheet-back";
import { nativeApp } from "@/lib/native";
import type { Thread } from "@/lib/messages";
import type { BackupStep, ExportChat, ExportResult, HistoryImport, HistoryItem, IntoProgress, PreparedImport } from "@/lib/chat-backup";
import type { PickedFolder } from "@/lib/folder-pick";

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

function sizeText(bytes: number) {
  return bytes >= 1e9 ? `${(bytes / 1e9).toFixed(1)} GB` : bytes >= 1e6 ? `${Math.round(bytes / 1e6)} MB` : `${Math.max(1, Math.round(bytes / 1e3))} kB`;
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
      const how = await shareBlob(done.filename, done.blob, "Chat backup");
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
  const [busy, setBusy] = useState(false);
  return (
    <BackupSheet label="Import a backup" onClose={onClose} busy={busy}>
      <ImportSheetBody onDone={onDone} onBusy={setBusy} />
    </BackupSheet>
  );
}

function ImportSheetBody({ onDone, onBusy }: { onDone: (imp: HistoryImport) => void; onBusy?: (busy: boolean) => void }) {
  const [files, setFiles] = useState<File[] | PickedFolder>([]);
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

  // In the Android app: Android's own folder picker (Signal saves a SignalBackups folder, not a file).
  const pickNativeFolder = async () => {
    setError(null);
    try {
      const { pickFolder } = await import("@/lib/folder-pick");
      const folder = await pickFolder();
      setFiles(folder);
      setKind((await lib()).kindOf(folder));
    } catch (err) {
      const msg = err instanceof Error ? err.message : "";
      if (!/No folder picked/.test(msg)) setError(msg || "Couldn't open that folder.");
    }
  };
  const picked = async (list: FileList | null) => {
    const all = [...(list ?? [])];
    setFiles(all);
    setError(null);
    setKind(all.length ? (await lib()).kindOf(all) : null);
  };

  // Read first (texts, and how many photos); asked before thousands of photos come in.
  const [prepared, setPrepared] = useState<PreparedImport | null>(null);
  const [room, setRoom] = useState<number | null>(null);
  const work = async (job: () => Promise<void>) => {
    setBusy(true);
    onBusy?.(true);
    setError(null);
    try {
      await job();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Couldn't read that backup.");
    } finally {
      setBusy(false);
      onBusy?.(false);
      setStep(null);
    }
  };
  const run = () =>
    work(async () => {
      const l = await lib();
      const p = await l.prepareImport(files, secret, setStep);
      if (p.note || (p.photos && (p.photos >= l.ASK_PHOTOS || p.photoBytes >= l.ASK_PHOTO_BYTES))) {
        setRoom(await l.roomLeft());
        setPrepared(p);
        return;
      }
      onDone(await p.keep(true, setStep));
    });
  const keep = (withPhotos: boolean) =>
    work(async () => {
      if (prepared) onDone(await prepared.keep(withPhotos, setStep));
    });

  if (prepared) {
    const short = room != null && prepared.photoBytes > room;
    return (
      <div className="grid gap-2 text-sm" data-testid="photo-choice">
        <p className="font-semibold">
          {prepared.messages.toLocaleString()} messages in {prepared.chats.toLocaleString()} chat{prepared.chats === 1 ? "" : "s"}
        </p>
        <p className="text-muted">
          And {prepared.photos.toLocaleString()} photos, about {sizeText(prepared.photoBytes)}. They're kept on this phone{room != null ? ` (${sizeText(room)} free for the app)` : ""}.
        </p>
        {short ? <p className="text-xs text-red-600">That's more room than this phone has for the app: bring in the texts only.</p> : null}
        {prepared.note ? <p className="text-xs text-red-600">{prepared.note}</p> : null}
        {prepared.note ? null : (
          <button type="button" disabled={busy || short} onClick={() => void keep(true)} className={primary}>
            Texts and photos
          </button>
        )}
        <button type="button" disabled={busy} onClick={() => void keep(false)} className="h-11 w-full rounded-lg border border-line text-sm font-semibold disabled:opacity-50">
          Texts only
        </button>
        <Progress step={step} />
        {error ? <p className="text-sm text-red-600">{error}</p> : null}
      </div>
    );
  }

  const label = kind === "legacy" ? "The 30-digit passphrase" : "The recovery key (64 letters and numbers)";
  return (
      <div className="grid gap-2 text-sm">
        <p className="text-muted">A backup from this app, or from Signal: its on-device backup (the SignalBackups folder, or a .zip of it) or an older Android .backup file. Texts and photos come in as history you can read here, on this phone only.</p>
        <label className="flex h-11 cursor-pointer items-center justify-center gap-2 rounded-lg border border-line text-sm">
          <Upload className="size-4" /> Choose a .zip or .backup file
          <input data-testid="backup-file" type="file" accept=".zip,.backup,application/zip,application/octet-stream" className="sr-only" onChange={(e) => void picked(e.target.files)} />
        </label>
        {nativeApp ? (
          <button type="button" onClick={() => void pickNativeFolder()} className="flex h-11 items-center justify-center gap-2 rounded-lg border border-line text-sm" data-testid="pick-folder">
            Choose the SignalBackups folder
          </button>
        ) : null}
        {canPickFolder ? (
          <label className="flex h-11 cursor-pointer items-center justify-center gap-2 rounded-lg border border-line text-sm">
            Choose the SignalBackups folder
            <input ref={folderInput} type="file" multiple className="sr-only" onChange={(e) => void picked(e.target.files)} />
          </label>
        ) : null}
        {!Array.isArray(files) ? (
          <p className="truncate text-xs text-faint">
            The {files.name} folder ({files.entries.size.toLocaleString()} files)
          </p>
        ) : files.length ? (
          <p className="truncate text-xs text-faint">{files.length === 1 ? files[0].name : `${files.length} files from ${files[0].webkitRelativePath.split("/")[0] || "a folder"}`}</p>
        ) : null}
        {nativeApp ? <p className="text-xs text-faint">Signal keeps it in Documents › SignalBackups (or wherever you chose). Pick that folder, not one of the signal-backup folders in it, so the photos come too.</p> : null}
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
  );
}
type Target = { thread: Thread; title: string };
type Source = { imp: HistoryImport; chatId: string; title: string };

/**
 * Signal history into a chat here, for everyone in it: pick the imported Signal
 * chat (from a chat's menu) or the chat here (from the history), say who's who, go.
 */
export function IntoChatSheet({ meId, source: fixedSource, target: fixedTarget, onClose }: { meId: string; source?: Source; target?: Target; onClose: () => void }) {
  const [source, setSource] = useState<Source | null>(fixedSource ?? null);
  const [target, setTarget] = useState<Target | null>(fixedTarget ?? null);
  const [imports, setImports] = useState<HistoryImport[] | null>(null);
  const [targets, setTargets] = useState<Target[] | null>(null);
  const [people, setPeople] = useState<{ id: string; name: string }[] | null>(null);
  const [senders, setSenders] = useState<{ name: string; count: number }[] | null>(null);
  const [who, setWho] = useState<Record<string, string | null>>({});
  const [mineCount, setMineCount] = useState(0);
  const [importing, setImporting] = useState(false);
  const [busy, setBusy] = useState(false);
  const [step, setStep] = useState<BackupStep | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState<{ added: number; skipped: number; leftOut: number } | null>(null);
  const [removed, setRemoved] = useState<number | null>(null);

  // What to pick from.
  useEffect(() => {
    if (!source) void lib().then((l) => l.listImports()).then(setImports).catch(() => undefined);
  }, [source]);
  useEffect(() => {
    if (target) return;
    void (async () => {
      const { messageBoard } = await import("@/lib/messages");
      setTargets((await messageBoard()).filter((b) => !b.past).map((b) => ({ thread: b.thread as Thread, title: b.title })));
    })().catch(() => setTargets([]));
  }, [target]);

  // Who's who, once both are picked.
  useEffect(() => {
    if (!source || !target) return;
    let dead = false;
    setPeople(null);
    setSenders(null);
    void (async () => {
      const l = await lib();
      let list: { id: string; name: string }[];
      if (target.thread.kind === "friend") list = [{ id: target.thread.id, name: target.title }];
      else {
        const { listGroups } = await import("@/lib/chat-groups");
        const g = (await listGroups()).find((x) => x.id === target.thread.id);
        list = (g?.members ?? []).filter((m) => m.id !== meId);
      }
      const s = await l.sendersOf(source.imp.id, source.chatId);
      const items = await l.importedChat(source.imp.id, source.chatId);
      if (dead) return;
      setPeople(list);
      setSenders(s);
      setMineCount(items.filter((i) => i.mine).length);
      setWho(l.guessMatch(s.map((x) => x.name), list, target.thread.kind === "friend"));
      setStopped(await l.intoProgress(meId, source.imp.id, source.chatId, target.thread));
    })().catch((err: unknown) => setError(err instanceof Error ? err.message : "Couldn't read that chat."));
    return () => {
      dead = true;
    };
  }, [source, target, meId]);

  const count = mineCount + (senders ?? []).reduce((n, s) => n + (who[s.name] ? s.count : 0), 0);
  // Photos: how many would go up, and (lots of them) asked rather than assumed.
  const [photoInfo, setPhotoInfo] = useState<{ photos: number; photoBytes: number } | null>(null);
  const [withPhotos, setWithPhotos] = useState<boolean | null>(null);
  useEffect(() => {
    if (!source || !senders) return;
    void lib()
      .then((l) => l.intoCounts(source.imp.id, source.chatId, who).then((c) => ({ c, ask: l.ASK_PHOTOS })))
      .then(({ c, ask }) => {
        setPhotoInfo(c);
        setWithPhotos((cur) => cur ?? c.photos < ask);
      });
  }, [source, senders, who]);
  // An import that stopped part way: carry on from there.
  const [stopped, setStopped] = useState<IntoProgress | null>(null);
  const run = async (resume: boolean) => {
    if (!source || !target) return;
    setBusy(true);
    setError(null);
    try {
      const l = await lib();
      if (!resume) await l.clearIntoProgress(meId, source.imp.id, source.chatId, target.thread);
      setDone(await l.importIntoChat(meId, source.imp.id, source.chatId, target.thread, who, setStep, { photos: resume && stopped ? stopped.photos : withPhotos !== false, resume }));
      setStopped(null);
    } catch (err) {
      setError(`${err instanceof Error ? err.message : "Couldn't add those messages."} What's in so far stays: carry on when you're ready.`);
      setStopped(await (await lib()).intoProgress(meId, source.imp.id, source.chatId, target.thread));
    } finally {
      setBusy(false);
      setStep(null);
    }
  };
  const undo = async () => {
    if (!target) return;
    setBusy(true);
    try {
      const { removeImported } = await import("@/lib/chat-import");
      setRemoved((await removeImported({ data: { thread: target.thread } })).removed);
      setDone(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Couldn't remove them.");
    } finally {
      setBusy(false);
    }
  };

  const row = "flex min-h-12 w-full items-center gap-3 rounded-lg border border-line px-3 py-2 text-left active:bg-elevated";
  return (
    <BackupSheet label={target && fixedTarget ? `Signal history into ${target.title}` : "Add to a chat here"} onClose={onClose} busy={busy}>
      {importing ? (
        <ImportSheetBody
          onDone={(imp) => {
            setImporting(false);
            setImports((cur) => [imp, ...(cur ?? [])]);
          }}
        />
      ) : !source ? (
        <div className="grid gap-2 text-sm">
          <p className="text-muted">Which Signal chat? Its texts and photos go into this chat, for everyone in it, each marked as from Signal.</p>
          {imports === null ? <p className="text-muted">Loading…</p> : null}
          {(imports ?? []).flatMap((imp) =>
            imp.chats.map((c) => (
              <button key={`${imp.id}:${c.id}`} type="button" onClick={() => setSource({ imp, chatId: c.id, title: c.title })} className={row}>
                <span className="min-w-0 flex-1">
                  <span className="block truncate">{c.title}</span>
                  <span className="block truncate text-xs text-faint">
                    {c.count.toLocaleString()} messages · {imp.name}
                  </span>
                </span>
                <ChevronRight className="size-4 shrink-0 text-faint" aria-hidden="true" />
              </button>
            )),
          )}
          <button type="button" onClick={() => setImporting(true)} className={primary + " flex items-center justify-center gap-2"}>
            <Upload className="size-4" /> {imports?.length ? "Import another Signal backup" : "Import a Signal backup first"}
          </button>
        </div>
      ) : !target ? (
        <div className="grid gap-2 text-sm">
          <p className="text-muted">Which chat here should {source.title} go into? Everyone in it will see the messages, marked as from Signal.</p>
          {targets === null ? <p className="text-muted">Loading…</p> : null}
          {(targets ?? []).map((t) => (
            <button key={`${t.thread.kind}:${t.thread.id}`} type="button" onClick={() => setTarget(t)} className={row}>
              <span className="min-w-0 flex-1 truncate">{t.title}</span>
              <span className="text-xs text-faint">{t.thread.kind === "group" ? "trip chat" : ""}</span>
              <ChevronRight className="size-4 shrink-0 text-faint" aria-hidden="true" />
            </button>
          ))}
          {targets && !targets.length ? <p className="text-muted">No chats yet. Start one with a friend first.</p> : null}
        </div>
      ) : done ? (
        <div className="grid gap-2 text-sm" data-testid="into-done">
          <p className="font-semibold">
            Added {done.added.toLocaleString()} message{done.added === 1 ? "" : "s"} to {target.title}.
          </p>
          {done.skipped ? <p className="text-xs text-muted">{done.skipped.toLocaleString()} were already there.</p> : null}
          {done.leftOut ? <p className="text-xs text-muted">{done.leftOut.toLocaleString()} from people you left out weren't added.</p> : null}
          <button type="button" disabled={busy} onClick={() => void undo()} className="mt-1 h-10 w-full rounded-lg border border-line text-xs text-muted">
            Undo: remove everything you imported into {target.title}
          </button>
        </div>
      ) : (
        <div className="grid gap-2 text-sm">
          <p className="text-muted">
            <span className="font-semibold text-ink">{source.title}</span> into <span className="font-semibold text-ink">{target.title}</span>. Everyone in {target.title} will see them, at their Signal dates, marked as from Signal and added by you. No one gets notified.
          </p>
          {removed !== null ? <p className="text-xs text-muted">Removed {removed} imported message{removed === 1 ? "" : "s"}.</p> : null}
          {!senders || !people ? <p className="text-muted">Reading the chat…</p> : null}
          {senders && people ? (
            <div className="rounded-xl border border-line p-3">
              <p className="text-xs text-muted">Who's who</p>
              <p className="mt-1 text-sm">You in Signal → you ({mineCount.toLocaleString()})</p>
              {senders.map((s) => (
                <label key={s.name} className="mt-2 grid gap-1">
                  <span className="text-sm">
                    {s.name} <span className="text-xs text-faint">({s.count.toLocaleString()})</span>
                  </span>
                  <select
                    aria-label={`Who is ${s.name}`}
                    value={who[s.name] ?? ""}
                    onChange={(e) => setWho((cur) => ({ ...cur, [s.name]: e.target.value || null }))}
                    className="h-10 rounded-lg border border-line bg-bg px-2 text-sm"
                  >
                    {people.map((p) => (
                      <option key={p.id} value={p.id}>
                        {p.name}
                      </option>
                    ))}
                    <option value="">Leave their messages out</option>
                  </select>
                </label>
              ))}
            </div>
          ) : null}
          {photoInfo?.photos ? (
            <label className="flex min-h-11 items-center gap-3 rounded-lg border border-line px-3 py-2">
              <input type="checkbox" checked={withPhotos === true} onChange={(e) => setWithPhotos(e.target.checked)} className="size-5" />
              <span className="min-w-0 flex-1">
                <span className="block text-sm">Photos too</span>
                <span className="block text-xs text-faint">
                  {photoInfo.photos.toLocaleString()} photo{photoInfo.photos === 1 ? "" : "s"}, about {sizeText(photoInfo.photoBytes)} to upload
                </span>
              </span>
            </label>
          ) : null}
          {stopped && stopped.done < stopped.total && !busy ? (
            <div className="rounded-xl border border-ink p-3" data-testid="into-stopped">
              <p className="text-sm">
                Stopped at {stopped.done.toLocaleString()} of {stopped.total.toLocaleString()}.
              </p>
              <button type="button" onClick={() => void run(true)} className={primary}>
                Carry on from there
              </button>
            </div>
          ) : null}
          <button type="button" disabled={busy || !senders || !count} onClick={() => void run(false)} className={stopped && stopped.done < stopped.total ? "mt-1 h-10 w-full rounded-lg border border-line text-xs text-muted" : primary}>
            {busy ? "Adding…" : stopped && stopped.done < stopped.total ? "Start over" : `Add ${count.toLocaleString()} message${count === 1 ? "" : "s"}`}
          </button>
          {busy ? <p className="text-xs text-muted">Keep the app open: the screen stays on until it's done. If it stops, it carries on from where it got to.</p> : null}
          <Progress step={step} />
        </div>
      )}
      {error ? <p className="mt-2 text-sm text-red-600">{error}</p> : null}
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
function HistoryScreen({ meId, imp, onClose, onDelete }: { meId: string; imp: HistoryImport; onClose: () => void; onDelete: () => void }) {
  const [chatId, setChatId] = useState<string | null>(null);
  const [into, setInto] = useState(false);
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
            {meId ? (
              <button type="button" onClick={() => setInto(true)} className="mt-3 flex h-11 w-full items-center justify-center gap-2 rounded-lg border border-ink bg-elevated text-sm">
                <MessageSquarePlus className="size-4" /> Add to a chat here
              </button>
            ) : null}
            {into ? <IntoChatSheet meId={meId} source={{ imp, chatId: chat.id, title: chat.title }} onClose={() => setInto(false)} /> : null}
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
                      {m.photosLeft ? <p className="text-xs text-faint italic">{m.photosLeft === 1 ? "A photo" : `${m.photosLeft} photos`} (not brought in)</p> : null}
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
      .then(setImports)
      .catch(() => undefined);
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
          meId={meId}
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
