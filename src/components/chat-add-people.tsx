/**
 * Add people to a group chat (chat-groups.ts addGroupMembers): your friends who aren't in it yet.
 * Opened from the chat's menu, wherever the chat was opened from.
 */
import { useEffect, useState } from "react";
import { BottomSheet } from "@/components/sheet";

export function AddPeopleSheet({ groupId, title, onAdded, onClose }: { groupId: string; title: string; onAdded?: () => void; onClose: () => void }) {
  const [can, setCan] = useState<{ id: string; name: string }[] | null>(null);
  const [picked, setPicked] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState<string | null>(null);
  useEffect(() => {
    let live = true;
    void Promise.all([import("@/lib/friends").then((m) => m.listFriends()), import("@/lib/chat-groups").then((m) => m.listGroups())])
      .then(([friends, groups]) => {
        if (!live) return;
        const inIt = new Set(groups.find((g) => g.id === groupId)?.members.map((m) => m.id) ?? []);
        setCan(friends.filter((f) => !inIt.has(f.id)).map((f) => ({ id: f.id, name: f.name })));
      })
      .catch(() => live && setNote("Couldn't load your friends. Check your connection."));
    return () => {
      live = false;
    };
  }, [groupId]);

  async function add() {
    setBusy(true);
    setNote(null);
    try {
      const { addGroupMembers } = await import("@/lib/chat-groups");
      await addGroupMembers({ data: { id: groupId, members: picked } });
      onAdded?.();
      onClose();
    } catch (err) {
      setNote(err instanceof Error ? err.message : "Couldn't add them.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <BottomSheet title={`Add people to ${title}`} onClose={onClose}>
      <div className="px-4 pb-4">
        {can == null ? (
          <p className="text-sm text-muted">{note ?? "Loading your friends…"}</p>
        ) : !can.length ? (
          <p className="text-sm text-muted">All your friends are in this chat already.</p>
        ) : (
          <>
            <ul className="grid max-h-64 gap-1 overflow-y-auto">
              {can.map((friend) => {
                const on = picked.includes(friend.id);
                return (
                  <li key={friend.id}>
                    <button
                      type="button"
                      role="checkbox"
                      aria-checked={on}
                      onClick={() => setPicked((cur) => (on ? cur.filter((id) => id !== friend.id) : [...cur, friend.id]))}
                      className={"flex h-11 w-full items-center gap-3 rounded-lg border px-3 text-sm " + (on ? "border-ink bg-elevated" : "border-line")}
                    >
                      <span className={"grid size-5 place-items-center rounded border text-xs " + (on ? "border-ink" : "border-line")}>{on ? "✓" : ""}</span>
                      <span className="truncate">{friend.name}</span>
                    </button>
                  </li>
                );
              })}
            </ul>
            <p className="mt-2 text-xs text-faint">They'll see the whole chat, from the start.</p>
            {note ? <p className="mt-2 text-sm text-muted">{note}</p> : null}
            <button type="button" disabled={!picked.length || busy} onClick={() => void add()} className="mt-2 h-11 w-full rounded-lg border border-ink bg-elevated text-sm disabled:border-line disabled:text-faint">
              {busy ? "Adding…" : picked.length ? `Add ${picked.length === 1 ? "1 person" : `${picked.length} people`}` : "Add"}
            </button>
          </>
        )}
      </div>
    </BottomSheet>
  );
}
