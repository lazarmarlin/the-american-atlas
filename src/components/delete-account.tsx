/** Settings → Account → "Delete my account": what goes, what stays, and a word to type before it does. */
import { useState } from "react";
import { Sheet } from "@/components/friend-chat";
import { isConnectionError } from "@/lib/chat-outbox";

/** Everything the app keeps on this phone or browser: nothing of the account stays behind. */
async function clearDevice(meId: string) {
  const { stopMessageWatch } = await import("@/lib/message-watch");
  await stopMessageWatch().catch(() => undefined);
  const { forgetE2e } = await import("@/lib/e2e-client");
  await Promise.resolve(forgetE2e(meId)).catch(() => undefined);
  const { clearGhostLocal } = await import("@/lib/ghost-trail");
  await clearGhostLocal().catch(() => undefined);
  const dbs = (await indexedDB.databases?.().catch(() => [])) ?? [];
  // Open ones are deleted once the page has gone.
  for (const { name } of dbs) if (name) indexedDB.deleteDatabase(name);
  try {
    localStorage.clear();
    sessionStorage.clear();
  } catch {
    /* nothing kept */
  }
}

export function DeleteAccount({ meId, onBackup }: { meId: string; onBackup: () => void }) {
  const [open, setOpen] = useState(false);
  const [word, setWord] = useState("");
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState<string | null>(null);
  const ready = word.trim().toLowerCase() === "delete";
  if (!meId) return null;

  async function go() {
    setBusy(true);
    setNote(null);
    try {
      const { useSettings } = await import("@/lib/atlas-settings");
      const { deleteAccount } = await import("@/lib/account-delete");
      await deleteAccount({ data: { confirm: word } });
      useSettings.getState().setTrackTravel(false);
      await clearDevice(meId).catch(() => undefined);
      const { signOut } = await import("@/lib/auth/client");
      await signOut().catch(() => undefined);
      window.location.replace("/");
    } catch (err) {
      setNote(isConnectionError(err) ? "No connection. Nothing was finished; try again with a signal." : err instanceof Error ? err.message : "Couldn't delete it. Try again.");
      setBusy(false);
    }
  }

  return (
    <section className="mt-10 border-t border-line pt-6" data-testid="delete-account">
      <h2 className="font-serif text-2xl">Delete my account</h2>
      <p className="mt-1 text-sm text-muted">Deletes everything in your account for good.</p>
      <button type="button" onClick={() => setOpen(true)} className="mt-3 h-11 w-full rounded-lg border border-line text-sm text-accent">
        Delete my account…
      </button>
      {open ? (
        <Sheet label="Delete your account?" onClose={() => (busy ? undefined : setOpen(false))} top>
          <div className="text-[15px]">
            <p>This can't be undone. It deletes:</p>
            <ul className="mt-1 list-disc pl-5 text-sm text-muted">
              <li>your places, trips, trails, photos and badges</li>
              <li>boards you made, for everyone on them</li>
              <li>your Cryptid Hunt, Star Route and other games</li>
              <li>every message, photo and recording you sent</li>
            </ul>
            <p className="mt-3 text-sm text-muted">Friends keep only what they wrote to you. Games you're in the middle of end with no result.</p>
            <button
              type="button"
              disabled={busy}
              onClick={() => {
                setOpen(false);
                onBackup();
              }}
              className="mt-3 h-11 w-full rounded-lg border border-line text-sm"
            >
              Download my data first
            </button>
            <label className="mt-4 block text-sm">
              Type <b>delete</b> to confirm
              <input
                value={word}
                onChange={(event) => setWord(event.target.value)}
                autoCapitalize="none"
                autoComplete="off"
                autoCorrect="off"
                spellCheck={false}
                disabled={busy}
                className="mt-1 h-11 w-full rounded-lg border border-line bg-bg px-3 text-base text-ink outline-none"
              />
            </label>
            {note ? <p className="mt-2 text-sm text-accent">{note}</p> : null}
            <button type="button" disabled={!ready || busy} onClick={() => void go()} className="mt-3 h-12 w-full rounded-lg border border-ink bg-elevated text-accent disabled:opacity-40">
              {busy ? "Deleting everything…" : "Delete my account"}
            </button>
          </div>
        </Sheet>
      ) : null}
    </section>
  );
}
