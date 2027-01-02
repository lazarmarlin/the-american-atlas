/**
 * Becoming friends: what opens from a friend link (who it's from, and what
 * friends can see, before anything happens), requests to answer, and who
 * you've blocked. The rules are in src/lib/friend-requests.ts.
 */
import { useCallback, useEffect, useState } from "react";
import { Sheet } from "@/components/friend-chat";
import { answerRequest, blockPerson, friendPrivacy, friendRequests, linkInfo, myBlocks, openLink, setFriendPrivacy, unblockPerson, type FriendRequest, type LinkInfo } from "@/lib/friend-requests";

const say = (err: unknown, otherwise: string) => (navigator.onLine === false ? "No connection. Try again with a signal." : err instanceof Error ? err.message : otherwise);

export const WHAT_FRIENDS_SEE = "Friends see each other's places, badges, and the photos and trails you share, and can message you. Live location stays off until you turn it on for someone.";

function Face({ name, photo }: { name: string; photo: string }) {
  return photo ? (
    <img src={photo} alt="" className="size-12 shrink-0 rounded-full object-cover" />
  ) : (
    <span className="grid size-12 shrink-0 place-items-center rounded-full bg-elevated font-serif text-xl">{(name || "F").charAt(0).toUpperCase()}</span>
  );
}

/** A friend link, opened. Nothing happens until you say so. */
export function FriendLinkSheet({ code, onClose, onAdded }: { code: string; onClose: () => void; onAdded: (friend: { id: string; name: string }) => void }) {
  const [info, setInfo] = useState<LinkInfo | null>(null);
  const [note, setNote] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [sent, setSent] = useState(false);
  useEffect(() => {
    let dead = false;
    linkInfo({ data: { code } })
      .then((next) => !dead && setInfo(next))
      .catch((err) => !dead && setNote(say(err, "Couldn't open that link.")));
    return () => {
      dead = true;
    };
  }, [code]);
  const name = info?.name ?? "";
  const go = async () => {
    setBusy(true);
    setNote(null);
    try {
      const done = await openLink({ data: { code } });
      if (done.state === "sent") setSent(true);
      else onAdded(done.friend);
    } catch (err) {
      setNote(say(err, "Couldn't add them."));
    } finally {
      setBusy(false);
    }
  };
  const waiting = sent || info?.state === "asked";
  const line = !info
    ? null
    : waiting
      ? `Request sent. You'll be friends once ${name} accepts.`
      : info.state === "friends"
        ? `You and ${name} are already friends.`
        : info.state === "self"
          ? "That's your own link. Send it to someone else."
          : info.state === "blocked"
            ? `You blocked ${name}. Unblock them first, in Settings › Account.`
            : info.state === "over"
              ? `This invite has been used or has run out. Ask ${name} for a new one.`
              : null;
  return (
    <Sheet label="Friend link" onClose={onClose}>
      {info ? (
        <>
          <div className="flex items-center gap-3" data-testid="friend-link">
            <Face name={name} photo={info.photo} />
            <p className="min-w-0 font-serif text-2xl leading-tight">{info.invite && info.state === "open" ? `${name} invited you` : name}</p>
          </div>
          {line ? (
            <p className="mt-3 text-sm">{line}</p>
          ) : (
            <>
              <p className="mt-3 text-sm text-muted">{WHAT_FRIENDS_SEE}</p>
              {info.invite ? null : <p className="mt-2 text-sm text-muted">{name} gets a request, and sees only your name and picture until they accept.</p>}
            </>
          )}
        </>
      ) : note ? null : (
        <p className="text-sm text-muted">Opening…</p>
      )}
      {note ? <p className="mt-2 text-sm text-accent">{note}</p> : null}
      {info?.state === "open" && !sent ? (
        <button type="button" disabled={busy} onClick={() => void go()} className="mt-4 h-12 w-full rounded-lg border border-ink bg-elevated text-sm disabled:opacity-50">
          {info.invite ? "Be friends" : "Send request"}
        </button>
      ) : null}
    </Sheet>
  );
}

/** People waiting for an answer, at the top of Friends. */
export function FriendRequests({ onAccepted }: { onAccepted: () => void }) {
  const [rows, setRows] = useState<FriendRequest[]>([]);
  const [blocking, setBlocking] = useState<FriendRequest | null>(null);
  const [note, setNote] = useState<string | null>(null);
  const load = useCallback(() => {
    friendRequests()
      .then(setRows)
      .catch(() => undefined);
  }, []);
  useEffect(() => {
    load();
    const t = window.setInterval(() => document.visibilityState === "visible" && load(), 60_000);
    return () => window.clearInterval(t);
  }, [load]);
  const act = async (row: FriendRequest, work: () => Promise<unknown>, done?: () => void) => {
    setNote(null);
    setRows((cur) => cur.filter((r) => r.id !== row.id));
    try {
      await work();
      done?.();
    } catch (err) {
      setNote(say(err, "Couldn't do that."));
      load();
    }
  };
  if (!rows.length && !note && !blocking) return null;
  return (
    <section className="mt-4 px-2" data-testid="friend-requests">
      {rows.length ? <h3 className="font-serif text-xl">{rows.length === 1 ? "Friend request" : "Friend requests"}</h3> : null}
      {note ? <p className="mt-1 text-sm text-accent">{note}</p> : null}
      <ul className="mt-2 grid gap-2">
        {rows.map((row) => (
          <li key={row.id} className="rounded-lg border border-ink bg-elevated/40 p-3">
            <div className="flex items-center gap-3">
              <Face name={row.name} photo={row.photo} />
              <p className="min-w-0 flex-1 text-sm">
                <span className="block truncate font-medium">{row.name}</span>
                <span className="text-muted">wants to be friends</span>
              </p>
            </div>
            <div className="mt-3 flex gap-2">
              <button type="button" onClick={() => void act(row, () => answerRequest({ data: { id: row.id, yes: true } }), onAccepted)} className="h-11 flex-1 rounded-lg border border-ink bg-elevated text-sm">
                Accept
              </button>
              <button type="button" onClick={() => void act(row, () => answerRequest({ data: { id: row.id, yes: false } }))} className="h-11 flex-1 rounded-lg border border-line text-sm">
                Decline
              </button>
              <button type="button" onClick={() => setBlocking(row)} className="h-11 rounded-lg px-3 text-sm text-faint">
                Block
              </button>
            </div>
          </li>
        ))}
      </ul>
      {blocking ? (
        <BlockSheet
          person={blocking}
          onClose={() => setBlocking(null)}
          onBlocked={() => {
            setRows((cur) => cur.filter((r) => r.id !== blocking.id));
            setBlocking(null);
          }}
        />
      ) : null}
    </section>
  );
}

/** "Block Ben?": what it does, said before it's done. */
export function BlockSheet({ person, groups = [], onClose, onBlocked }: { person: { id: string; name: string }; groups?: string[]; onClose: () => void; onBlocked: () => void }) {
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState<string | null>(null);
  const first = person.name.split(" ")[0] || person.name;
  return (
    <Sheet label={`Block ${first}?`} onClose={onClose}>
      <p className="text-sm text-muted">
        You won't be friends, and {first} can't send you requests, messages or group invites. They aren't told.
      </p>
      {groups.length ? <p className="mt-2 text-sm text-muted">{sharedGroups(groups)} There, {first}'s messages fold away.</p> : null}
      {note ? <p className="mt-2 text-sm text-accent">{note}</p> : null}
        <button
          type="button"
          disabled={busy}
          onClick={() => {
            setBusy(true);
            blockPerson({ data: { id: person.id } })
              .then(onBlocked)
              .catch((err) => setNote(say(err, "Couldn't block them.")))
              .finally(() => setBusy(false));
          }}
          className="mt-4 h-11 w-full rounded-lg border border-ink bg-elevated text-sm text-accent disabled:opacity-50"
        >
          Block
        </button>
    </Sheet>
  );
}

/** "You're still in 2 groups together: Natchez Trace, Beach week." */
export function sharedGroups(names: string[]) {
  return names.length ? `You're still in ${names.length} ${names.length === 1 ? "group" : "groups"} together: ${names.join(", ")}.` : "";
}

/** Settings › Account: what friends see, and who you've blocked. */
export function FriendPrivacy() {
  const [dates, setDates] = useState<boolean | null>(null);
  const [blocked, setBlocked] = useState<{ id: string; name: string }[]>([]);
  const [note, setNote] = useState<string | null>(null);
  useEffect(() => {
    friendPrivacy()
      .then((row) => setDates(row.showDates))
      .catch(() => undefined);
    myBlocks()
      .then(setBlocked)
      .catch(() => undefined);
  }, []);
  return (
    <section className="mt-8" data-testid="friend-privacy">
      <h2 className="font-serif text-2xl">Friends and privacy</h2>
      <label className="mt-3 flex min-h-12 items-center justify-between gap-3 rounded-lg border border-line px-3 py-2 text-sm">
        <span>
          Show friends the dates I visited
          <span className="mt-0.5 block text-xs text-muted">Off: they see your places, but not when you went.</span>
        </span>
        <input
          type="checkbox"
          className="size-5 shrink-0"
          disabled={dates === null}
          checked={dates ?? true}
          onChange={(e) => {
            const showDates = e.target.checked;
            setDates(showDates);
            setNote(null);
            setFriendPrivacy({ data: { showDates } }).catch((err) => {
              setDates(!showDates);
              setNote(say(err, "Couldn't save that."));
            });
          }}
        />
      </label>
      {note ? <p className="mt-2 text-sm text-accent">{note}</p> : null}
      {blocked.length ? (
        <>
          <h3 className="mt-4 text-sm font-medium">Blocked</h3>
          <ul className="mt-1 divide-y divide-line rounded-lg border border-line">
            {blocked.map((row) => (
              <li key={row.id} className="flex items-center justify-between gap-3 px-3 py-1 text-sm">
                <span className="min-w-0 truncate">{row.name}</span>
                <button
                  type="button"
                  onClick={() => {
                    setNote(null);
                    unblockPerson({ data: { id: row.id } })
                      .then(() => setBlocked((cur) => cur.filter((r) => r.id !== row.id)))
                      .catch((err) => setNote(say(err, "Couldn't unblock them.")));
                  }}
                  className="h-11 px-2 text-muted underline"
                >
                  Unblock
                </button>
              </li>
            ))}
          </ul>
        </>
      ) : null}
    </section>
  );
}
