/**
 * Settings → Account → "Your data": download a full account backup as one .zip (account-backup.ts).
 */
import { useState } from "react";
import { Download } from "lucide-react";
import type { AccountBackup, BackupProgress } from "@/lib/account-backup";

function progressLine(p: BackupProgress | null) {
  if (!p) return "";
  if (p.stage === "data") return `Gathering your data… ${p.done.toLocaleString()} of ${p.total.toLocaleString()} items`;
  if (p.stage === "files") return `Downloading pictures and recordings… ${p.done} of ${p.total}`;
  return "Packing the file…";
}

export function AccountBackupSection({ meId }: { meId: string }) {
  const [busy, setBusy] = useState(false);
  const [progress, setProgress] = useState<BackupProgress | null>(null);
  const [done, setDone] = useState<AccountBackup | null>(null);
  const [note, setNote] = useState<string | null>(null);

  const save = async (backup: AccountBackup) => {
    const { shareBlob } = await import("@/lib/share-file");
    const how = await shareBlob(backup.filename, backup.blob, "Account backup");
    setNote(how === "saved" ? "Downloaded." : "Handed to your phone to save.");
  };

  const run = async () => {
    setBusy(true);
    setNote(null);
    setDone(null);
    try {
      const { makeAccountBackup } = await import("@/lib/account-backup");
      const backup = await makeAccountBackup(setProgress);
      setDone(backup);
      await save(backup);
    } catch (err) {
      setNote(err instanceof Error ? `Couldn't make the backup: ${err.message}` : "Couldn't make the backup.");
    } finally {
      setBusy(false);
      setProgress(null);
    }
  };

  return (
    <section className="mt-8" data-testid="account-backup">
      <h2 className="font-serif text-2xl">Your data</h2>
      <p className="mt-1 text-sm text-muted">
        Download everything in your account as one .zip: trips, places, photos, boards, friends, chats, Cryptid Hunt and the rest, with your
        pictures and recordings. Passwords and sign-in keys are left out.
      </p>
      {meId ? (
        <button
          type="button"
          disabled={busy}
          onClick={() => void run()}
          className="mt-3 flex h-12 w-full items-center justify-center gap-2 rounded-lg border border-ink bg-elevated text-sm disabled:opacity-50"
        >
          <Download className="size-4" /> {busy ? "Making your backup…" : "Download my data"}
        </button>
      ) : (
        <p className="mt-3 text-sm text-muted">Sign in to download your data.</p>
      )}
      {busy ? <p className="mt-2 text-xs text-muted" data-testid="account-backup-progress">{progressLine(progress)}</p> : null}
      {done && !busy ? (
        <div className="mt-2 text-xs text-muted" data-testid="account-backup-done">
          <p>
            {done.rows.toLocaleString()} items in {done.tables} kinds of data, {done.files} pictures and recordings
            {done.missing ? ` (${done.missing} couldn't be downloaded; listed in missing.txt)` : ""}.{" "}
            {done.blob.size < 1e6 ? `${Math.max(1, Math.round(done.blob.size / 1e3))} KB` : `${(done.blob.size / 1e6).toFixed(1)} MB`}.
          </p>
          <button type="button" onClick={() => void save(done).catch(() => setNote("Couldn't save the file."))} className="mt-1 underline">
            Save it again
          </button>
        </div>
      ) : null}
      {note ? <p className="mt-2 text-xs text-muted">{note}</p> : null}
      <p className="mt-2 text-xs text-faint">Encrypted chats come out locked. For chats you can read, use Chats → Export chats.</p>
    </section>
  );
}
