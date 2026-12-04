/**
 * Encrypted chats on screen (e2e-client.ts): the line under a chat's header saying where it stands,
 * and the sheet to turn it on or off, set up your passphrase, open your key on this device, change
 * the passphrase, or start over.
 */
import { useCallback, useEffect, useState } from "react";
import { KeyRound, Lock, LockOpen, X } from "lucide-react";
import { Sheet } from "@/components/friend-chat";
import type { ChatSeal } from "@/lib/e2e";
import type { Thread } from "@/lib/messages";

type Status = "unknown" | "none" | "locked" | "ready";

/** How encryption stands in this chat, and on this device. Only for chats between two people. */
export function useChatSeal(meId: string, thread: Thread) {
  const [seal, setSeal] = useState<ChatSeal | null>(null);
  const [status, setStatus] = useState<Status>("unknown");
  const refresh = useCallback(async () => {
    if (thread.kind !== "friend") return;
    const e = await import("@/lib/e2e-client");
    const [s, st] = await Promise.all([e.sealWith(thread.id, true), e.e2eStatus(meId)]);
    setSeal(s);
    setStatus(st);
  }, [meId, thread.kind, thread.id]);
  useEffect(() => {
    setSeal(null);
    void refresh().catch(() => undefined);
    const t = window.setInterval(() => void refresh().catch(() => undefined), 60_000);
    return () => window.clearInterval(t);
  }, [refresh]);
  return { seal, status, refresh, setSeal };
}

/** The line under the header (nothing when the chat isn't encrypted and nobody's asked). */
/** The "Encrypted. Only you and …" note at the top of encrypted chats: hidden once you've closed it (every chat). */
const LINE_KEY = "e2e-line-hidden";
export function encLineHidden() {
  try {
    return localStorage.getItem(LINE_KEY) === "1";
  } catch {
    return false;
  }
}
export function setEncLineHidden(hidden: boolean) {
  try {
    if (hidden) localStorage.setItem(LINE_KEY, "1");
    else localStorage.removeItem(LINE_KEY);
  } catch {
    /* this time only */
  }
  window.dispatchEvent(new Event(LINE_KEY));
}
function useEncLineHidden() {
  const [hidden, setHidden] = useState(encLineHidden);
  useEffect(() => {
    const on = () => setHidden(encLineHidden());
    window.addEventListener(LINE_KEY, on);
    return () => window.removeEventListener(LINE_KEY, on);
  }, []);
  return hidden;
}

export function EncryptionLine({ name, seal, status, earlier, onOpen }: { name: string; seal: ChatSeal | null; status: Status; earlier?: { done: number; total: number } | null; onOpen: () => void }) {
  const hidden = useEncLineHidden();
  if (!seal || (!seal.on && !seal.waiting)) return null;
  let text: string;
  let act: string | null = null;
  if (seal.on && status === "locked") {
    text = "This chat is encrypted. Enter your passphrase to read and send here.";
    act = "Unlock";
  } else if (seal.on && earlier) text = `Encrypting earlier messages: ${earlier.done.toLocaleString()} of ${earlier.total.toLocaleString()}. Keep the chat open.`;
  else if (seal.on) text = `Encrypted. Only you and ${name} can read this chat.`;
  else if (!seal.mine) {
    text = `${name} turned on encryption. Set a passphrase to join.`;
    act = "Set up";
  } else text = `Waiting for ${name} to set up encryption. Until then, messages aren't encrypted.`;
  // Just saying it's encrypted (nothing to do): can be put away; the chat's menu still says.
  const note = seal.on && status !== "locked" && !earlier;
  if (note && hidden) return null;
  return (
    <div className="flex w-full shrink-0 items-center border-b border-line bg-elevated/60 text-xs text-muted">
      <button type="button" onClick={onOpen} className="flex min-w-0 flex-1 items-center gap-2 px-3 py-1.5 text-left" aria-label="Encryption">
        <Lock className="size-3.5 shrink-0" />
        <span className="min-w-0 flex-1">{text}</span>
        {act ? <span className="shrink-0 rounded-full border border-ink px-2 py-0.5 font-semibold text-ink">{act}</span> : null}
      </button>
      {note ? (
        <button type="button" onClick={() => setEncLineHidden(true)} aria-label="Hide the encrypted note" className="grid size-9 shrink-0 place-items-center">
          <X className="size-3.5" />
        </button>
      ) : null}
    </div>
  );
}

const field = "h-11 w-full rounded-lg border border-line bg-bg px-3 text-base text-ink outline-none placeholder:text-faint";
const primary = "mt-2 h-11 w-full rounded-lg border border-ink bg-elevated text-sm font-semibold disabled:opacity-50";

/** Turn encryption on or off, set up or open your key, change the passphrase, or start over. */
export function EncryptionSheet({ meId, friendId, name, seal, status, onChanged, onClose }: { meId: string; friendId: string; name: string; seal: ChatSeal | null; status: Status; onChanged: () => void; onClose: () => void }) {
  const [pass, setPass] = useState("");
  const [again, setAgain] = useState("");
  const [oldPass, setOldPass] = useState("");
  const [mode, setMode] = useState<"main" | "change" | "over">("main");
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState<string | null>(null);
  const run = async (work: () => Promise<unknown>, done?: string) => {
    setBusy(true);
    setNote(null);
    try {
      await work();
      setPass("");
      setAgain("");
      setOldPass("");
      setMode("main");
      if (done) setNote(done);
      onChanged();
    } catch (e) {
      setNote(e instanceof Error ? e.message : "That didn't work.");
    } finally {
      setBusy(false);
    }
  };
  const e2e = () => import("@/lib/e2e-client");
  const turn = (on: boolean) =>
    run(async () => {
      const { setChatSeal } = await import("@/lib/e2e");
      const next = await setChatSeal({ data: { friendId, on } });
      (await e2e()).setSealCache(friendId, next);
    }, on ? undefined : "Turned off. New messages here aren't encrypted.");
  const setUp = (thenOn: boolean) =>
    run(async () => {
      if (pass !== again) throw new Error("The two passphrases don't match.");
      await (await e2e()).setUpE2e(meId, pass);
      if (thenOn) {
        const { setChatSeal } = await import("@/lib/e2e");
        (await e2e()).setSealCache(friendId, await setChatSeal({ data: { friendId, on: true } }));
      }
    });
  const passFields = (label: string) => (
    <>
      <input type="password" autoComplete="new-password" value={pass} onChange={(e) => setPass(e.target.value)} placeholder={label} className={field} aria-label={label} />
      <input type="password" autoComplete="new-password" value={again} onChange={(e) => setAgain(e.target.value)} placeholder="The same again" className={field + " mt-2"} aria-label="The same again" />
    </>
  );
  const on = Boolean(seal?.on || seal?.waiting);
  return (
    <Sheet label="Encryption" onClose={onClose}>
      <div className="grid gap-2 text-sm">
        <p className="text-muted">
          Encrypted messages, photos, voice notes, videos and files can only be read on your and {name}'s phones: not by us, and not by anyone who gets hold of the server. Places, boards, polls and the other cards aren't encrypted.
        </p>
        {status === "none" || mode === "over" ? (
          <div className="rounded-xl border border-line p-3">
            <p className="font-semibold">{mode === "over" ? "Start over with a new passphrase" : "Set a passphrase"}</p>
            <p className="mt-1 text-xs text-muted">
              {mode === "over"
                ? "A new key. Encrypted messages from before can't be opened any more (on any device), unless you later remember the old passphrase."
                : `It locks your key, so you can open it on a new phone or the website. At least 8 characters. We can't see it or reset it: if you forget it, your encrypted messages can't be opened on a new device.`}
            </p>
            <div className="mt-2">{passFields("Passphrase")}</div>
            <button type="button" disabled={busy || pass.length < 8 || !again} onClick={() => void setUp(mode !== "over" && !seal?.mine)} className={primary}>
              {busy ? "Setting up…" : mode === "over" ? "Start over" : seal?.waiting ? `Set up and join ${name}` : `Set up and encrypt this chat`}
            </button>
            {mode === "over" ? (
              <button type="button" onClick={() => setMode("main")} className="mt-2 w-full text-xs text-muted underline">
                Never mind
              </button>
            ) : null}
          </div>
        ) : status === "locked" ? (
          <div className="rounded-xl border border-line p-3">
            <p className="flex items-center gap-1.5 font-semibold">
              <KeyRound className="size-4" /> Open your key on this device
            </p>
            <p className="mt-1 text-xs text-muted">Your passphrase opens your encrypted messages here.</p>
            <input type="password" autoComplete="current-password" value={pass} onChange={(e) => setPass(e.target.value)} placeholder="Your passphrase" className={field + " mt-2"} aria-label="Your passphrase" />
            <button type="button" disabled={busy || !pass} onClick={() => void run(async () => (await e2e()).unlockE2e(meId, pass), "Opened. Your encrypted messages show here now.")} className={primary}>
              {busy ? "Opening…" : "Open"}
            </button>
            <button type="button" onClick={() => setMode("over")} className="mt-2 w-full text-xs text-muted underline">
              Forgot it? Start over
            </button>
          </div>
        ) : mode === "change" ? (
          <div className="rounded-xl border border-line p-3">
            <p className="font-semibold">Change your passphrase</p>
            <input type="password" autoComplete="current-password" value={oldPass} onChange={(e) => setOldPass(e.target.value)} placeholder="Your passphrase now" className={field + " mt-2"} aria-label="Your passphrase now" />
            <div className="mt-2">{passFields("A new passphrase")}</div>
            <button
              type="button"
              disabled={busy || !oldPass || pass.length < 8}
              onClick={() =>
                void run(async () => {
                  if (pass !== again) throw new Error("The two passphrases don't match.");
                  await (await e2e()).changePassphrase(oldPass, pass);
                }, "Changed. Use the new one on new devices.")
              }
              className={primary}
            >
              Change it
            </button>
            <button type="button" onClick={() => setMode("main")} className="mt-2 w-full text-xs text-muted underline">
              Never mind
            </button>
          </div>
        ) : (
          <>
            <button type="button" disabled={busy || status !== "ready"} onClick={() => void turn(!on)} className={"flex h-12 items-center gap-2 rounded-xl border px-3 text-left font-semibold " + (on ? "border-line" : "border-ink bg-elevated")}>
              {on ? <LockOpen className="size-4" /> : <Lock className="size-4" />}
              {on ? "Turn off encryption in this chat" : "Encrypt this chat"}
            </button>
            {seal?.on ? <p className="text-xs text-muted">Turned on by {seal.by === "you" ? "you" : name}. Either of you can turn it off; messages sent while it was on stay encrypted.</p> : null}
            {seal?.waiting && seal.mine ? <p className="text-xs text-muted">{name} hasn't set up encryption yet. It starts as soon as they do (they'll see a note in this chat).</p> : null}
            {status === "ready" ? <NotifyKeys /> : null}
            <ShowNote />
            <div className="flex gap-3 text-xs">
              <button type="button" onClick={() => setMode("change")} className="text-muted underline">
                Change passphrase
              </button>
              <button type="button" onClick={() => setMode("over")} className="text-muted underline">
                Start over
              </button>
            </div>
          </>
        )}
        {note ? <p className="rounded-lg bg-elevated px-3 py-2 text-sm" role="status">{note}</p> : null}
      </div>
    </Sheet>
  );
}

/** The note at the top of encrypted chats: shown, or put away (it says so in the chat's menu either way). */
function ShowNote() {
  const hidden = useEncLineHidden();
  return (
    <label className="flex min-h-11 items-center gap-3 text-sm">
      <input type="checkbox" checked={!hidden} onChange={(e) => setEncLineHidden(!e.target.checked)} className="size-5" />
      <span>Show the "Encrypted" note at the top of encrypted chats</span>
    </label>
  );
}

/**
 * The Android app: notifications for encrypted messages say what they say once the app holds this
 * phone's key (handed over when encryption's set up or opened here). Set up before that: the
 * passphrase hands it over now.
 */
function NotifyKeys() {
  const [held, setHeld] = useState<string[] | null>(null);
  const [kid, setKid] = useState<string | null>(null);
  const [pass, setPass] = useState("");
  const [note, setNote] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const check = useCallback(async () => {
    const { chatKeysHeld } = await import("@/lib/message-watch");
    const { useE2e } = await import("@/lib/e2e-client");
    setHeld(await chatKeysHeld());
    setKid(useE2e.getState().kid);
  }, []);
  useEffect(() => {
    void check();
  }, [check]);
  // The web, or an app from before this: nothing to do here.
  if (held === null) return null;
  if (held.length && (!kid || held.includes(kid))) return <p className="text-xs text-muted">Notifications on this phone say what encrypted messages say.</p>;
  return (
    <div className="rounded-xl border border-line p-3">
      <p className="text-sm font-semibold">Show encrypted messages in notifications</p>
      <p className="mt-1 text-xs text-muted">Notifications say "Encrypted message" until this phone's app has your key. Your passphrase hands it over; it stays locked on this phone.</p>
      <input type="password" autoComplete="current-password" value={pass} onChange={(e) => setPass(e.target.value)} placeholder="Your passphrase" aria-label="Your passphrase for notifications" className={field + " mt-2"} />
      <button
        type="button"
        disabled={busy || !pass}
        onClick={() => {
          setBusy(true);
          setNote(null);
          void import("@/lib/e2e-client")
            .then((e) => e.notifyWithKeys(pass))
            .then(() => {
              setPass("");
              return check();
            })
            .catch((err: unknown) => setNote(err instanceof Error ? err.message : "That didn't work."))
            .finally(() => setBusy(false));
        }}
        className={primary}
      >
        Show them
      </button>
      {note ? <p className="mt-2 text-xs text-red-600">{note}</p> : null}
    </div>
  );
}
