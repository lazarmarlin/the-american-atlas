import { useEffect, useMemo, useRef, useState } from "react";
import { sendSealed } from "@/lib/chat-outbox";
import { Check, Play, Search, Send, Users } from "lucide-react";
import { Sheet } from "@/components/friend-chat";
import { YouMarkerFace } from "@/components/you-marker-face";
import { friendFaces, type FriendFace, type Streak } from "@/lib/chat-pulse";
import { loadStreaks } from "@/lib/chat-pulse-live";
import { DEFAULT_MARKER_ICON } from "@/lib/you-marker";
import { listGroups, type ChatGroup } from "@/lib/chat-groups";
import { prepareMedia, sendPrepared, sizeText, type Prepared } from "@/lib/chat-media";
import { listFriends } from "@/lib/friends";
import type { Mark } from "@/lib/marks";
import { sendToThread, type Thread } from "@/lib/messages";
import { useBackClose } from "@/lib/sheet-back";

type Target = { key: string; thread: Thread; name: string; face?: FriendFace; group?: ChatGroup; streak?: Streak };
type Status = "sending" | "sent" | "failed";

/**
 * Who gets it: everyone you chat with, the ones you talked to last up front as
 * their map avatars, then trip chats and the rest. Pick one or several; the
 * caller sends whatever it built to each (onSend runs once per pick).
 */
export function SendToSheet({
  label,
  hint,
  preview,
  previewKind = "photo",
  top = false,
  onClose,
  onSend,
}: {
  /** Over a full-screen viewer (a cryptid's photo). */
  top?: boolean;
  label: string;
  hint?: string;
  /** A picture of what's being sent (a photo, a video's still), shown at the top. */
  preview?: string;
  previewKind?: "photo" | "video" | "place" | "card";
  onClose: () => void;
  onSend: (thread: Thread, name: string) => Promise<void>;
}) {
  const [faces, setFaces] = useState<FriendFace[] | null>(null);
  const [groups, setGroups] = useState<ChatGroup[]>([]);
  const [streaks, setStreaks] = useState<Record<string, Streak>>({});
  const [query, setQuery] = useState("");
  const [picked, setPicked] = useState<string[]>([]);
  const [status, setStatus] = useState<Record<string, Status>>({});
  const [note, setNote] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    friendFaces()
      .then(setFaces)
      // A server from before the faces: names only.
      .catch(() =>
        listFriends()
          .then((rows) => setFaces(rows.map((row) => ({ id: row.id, name: row.name, icon: DEFAULT_MARKER_ICON, color: "#8a857a", lastAt: null }))))
          .catch(() => setFaces([])),
      );
    listGroups().then(setGroups).catch(() => setGroups([]));
    loadStreaks().then(setStreaks).catch(() => undefined);
  }, []);
  useBackClose(onClose);

  const targets = useMemo<Target[]>(
    () => [
      ...(faces ?? []).map((face) => ({ key: `friend:${face.id}`, thread: { kind: "friend" as const, id: face.id }, name: face.name, face, streak: streaks[face.id] })),
      ...groups.map((group) => ({ key: `group:${group.id}`, thread: { kind: "group" as const, id: group.id }, name: group.name, group })),
    ],
    [faces, groups, streaks],
  );
  const q = query.trim().toLowerCase();
  const shown = q ? targets.filter((t) => t.name.toLowerCase().includes(q) || t.group?.members.some((m) => m.name.toLowerCase().includes(q))) : targets;
  // Up front: the people you talked to most recently.
  const recent = q ? [] : targets.filter((t) => t.face?.lastAt).sort((a, b) => (b.face?.lastAt ?? 0) - (a.face?.lastAt ?? 0)).slice(0, 8);
  const byKey = new Map(targets.map((t) => [t.key, t]));
  const chosen = picked.map((key) => byKey.get(key)).filter((t): t is Target => Boolean(t));

  function toggle(key: string) {
    if (busy) return;
    setPicked((cur) => (cur.includes(key) ? cur.filter((k) => k !== key) : [...cur, key]));
  }

  async function send() {
    if (busy || !chosen.length) return;
    setBusy(true);
    setNote(null);
    let failed = 0;
    for (const target of chosen) {
      if (status[target.key] === "sent") continue;
      setStatus((cur) => ({ ...cur, [target.key]: "sending" }));
      try {
        await onSend(target.thread, target.name);
        setStatus((cur) => ({ ...cur, [target.key]: "sent" }));
      } catch (err) {
        failed++;
        setStatus((cur) => ({ ...cur, [target.key]: "failed" }));
        setNote(err instanceof Error ? err.message : "Couldn't send it.");
      }
    }
    setBusy(false);
    if (!failed) window.setTimeout(onClose, 650);
  }

  const names = chosen.map((t) => (t.group ? t.name : t.name.split(" ")[0]));
  const sentAll = chosen.length > 0 && chosen.every((t) => status[t.key] === "sent");
  return (
    <Sheet label={label} onClose={onClose} bare top={top}>
      <div className="flex items-center gap-3">
        <div className="min-w-0 flex-1">
          <h2 className="font-serif text-2xl leading-tight">{label}</h2>
          <p className="mt-0.5 text-sm text-muted">{hint ?? "Pick one or a few."}</p>
        </div>
        {preview ? (
          <div className="relative size-16 shrink-0 -rotate-3 overflow-hidden rounded-xl border-2 border-surface shadow-lg ring-1 ring-line">
            <img src={preview} alt="" className="size-full object-cover" />
            {previewKind === "video" ? (
              <span className="absolute inset-0 grid place-items-center bg-black/25 text-white">
                <Play className="ml-0.5 size-5" fill="currentColor" strokeWidth={0} />
              </span>
            ) : null}
          </div>
        ) : null}
      </div>

      <label className="mt-3 flex h-11 items-center gap-2 rounded-full border border-line bg-bg px-3">
        <Search className="size-4 shrink-0 text-faint" aria-hidden />
        <input value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Search friends and trip chats" className="min-w-0 flex-1 bg-transparent text-base outline-none placeholder:text-faint" />
      </label>

      {faces === null ? <p className="mt-4 text-sm text-muted">Loading…</p> : null}
      {faces && !targets.length ? <p className="mt-4 text-sm text-muted">Add a friend first, from the Friends tab.</p> : null}

      {recent.length ? (
        <div className="-mx-4 mt-3 flex gap-1 overflow-x-auto px-3 pb-1 [scrollbar-width:none]" aria-label="Talked to last">
          {recent.map((t) => (
            <FaceChoice key={t.key} target={t} on={picked.includes(t.key)} status={status[t.key]} onClick={() => toggle(t.key)} />
          ))}
        </div>
      ) : null}

      <ul className="mt-2 grid max-h-[38dvh] gap-0.5 overflow-y-auto">
        {shown.map((t) => (
          <li key={t.key}>
            <RowChoice target={t} on={picked.includes(t.key)} status={status[t.key]} onClick={() => toggle(t.key)} />
          </li>
        ))}
      </ul>

      {note ? <p className="mt-2 text-sm text-accent">{note}</p> : null}
      <div className="mt-3 flex items-center gap-3 border-t border-line pt-3">
        <p className="min-w-0 flex-1 truncate text-sm text-muted">
          {chosen.length ? `${sentAll ? "Sent to" : "To"} ${names.slice(0, 3).join(", ")}${names.length > 3 ? ` +${names.length - 3}` : ""}${sentAll ? "." : ""}` : "No one picked yet"}
        </p>
        <button
          type="button"
          disabled={!chosen.length || busy || sentAll}
          onClick={() => void send()}
          className="flex h-12 shrink-0 items-center gap-2 rounded-full bg-accent pr-5 pl-4 text-[15px] font-semibold text-accent-ink shadow-md transition-transform active:scale-95 disabled:opacity-50"
        >
          {sentAll ? <Check className="size-5" /> : <Send className="size-4" />}
          {busy ? "Sending…" : sentAll ? "Sent" : chosen.length > 1 ? `Send to ${chosen.length}` : "Send"}
        </button>
      </div>
    </Sheet>
  );
}

/** A tick in the corner of a pick, or how its send went. */
function Mark({ on, status, size }: { on: boolean; status?: Status; size: number }) {
  const glyph = status === "sending" ? <span className="size-2 animate-ping rounded-full bg-accent-ink" /> : status === "failed" ? <span className="text-[11px] font-bold">!</span> : <Check className="size-3.5" strokeWidth={3} />;
  return (
    <span
      aria-hidden="true"
      className={"grid shrink-0 place-items-center rounded-full border-2 transition-all duration-200 " + (on || status ? "scale-100 border-surface bg-accent text-accent-ink" : "scale-90 border-line bg-transparent text-transparent")}
      style={{ width: size, height: size }}
    >
      {on || status ? glyph : null}
    </span>
  );
}

function FaceChoice({ target, on, status, onClick }: { target: Target; on: boolean; status?: Status; onClick: () => void }) {
  const face = target.face!;
  return (
    <button type="button" onClick={onClick} aria-pressed={on} aria-label={`${target.name}${on ? ", picked" : ""}`} className="flex w-[4.4rem] shrink-0 flex-col items-center gap-1 py-1">
      <span className={"relative grid size-14 place-items-center rounded-full transition-transform duration-200 " + (on ? "scale-105 ring-[3px] ring-accent ring-offset-2 ring-offset-surface" : "ring-1 ring-line")}>
        <YouMarkerFace icon={face.icon} color={face.color} size={52} />
        <span className="absolute -right-1 -bottom-1">
          <Mark on={on} status={status} size={22} />
        </span>
        {target.streak ? <span className="absolute -top-1 -left-1 rounded-full bg-surface px-1 text-[10px] font-semibold tabular-nums shadow">🔥{target.streak.days}</span> : null}
      </span>
      <span className={"max-w-full truncate text-xs " + (on ? "font-medium text-ink" : "text-muted")}>{target.name.split(" ")[0]}</span>
    </button>
  );
}

function RowChoice({ target, on, status, onClick }: { target: Target; on: boolean; status?: Status; onClick: () => void }) {
  return (
    <button type="button" onClick={onClick} aria-pressed={on} className={"flex h-14 w-full items-center gap-3 rounded-xl px-2 text-left transition-colors " + (on ? "bg-accent/10" : "active:bg-elevated")}>
      {target.face ? (
        <span className="grid size-10 shrink-0 place-items-center rounded-full ring-1 ring-line">
          <YouMarkerFace icon={target.face.icon} color={target.face.color} size={36} />
        </span>
      ) : (
        <span className="grid size-10 shrink-0 place-items-center rounded-full bg-elevated text-muted">
          <Users className="size-5" aria-hidden />
        </span>
      )}
      <span className="min-w-0 flex-1">
        <span className="block truncate text-[15px]">{target.name}</span>
        <span className="block truncate text-xs text-faint">
          {target.group ? `Trip chat · ${target.group.members.length} people` : target.streak ? `🔥 ${target.streak.days}-day streak` : target.face?.lastAt ? "Friend" : "Friend · no messages yet"}
        </span>
      </span>
      <Mark on={on} status={status} size={24} />
    </button>
  );
}

/** Send a place card ("I was here") to friends or trip chats, from a place card. */
export function SendPlaceSheet({ mark, onClose }: { mark: Mark; onClose: () => void }) {
  const lastVisit = [...mark.visits].map((visit) => visit.visitedOn).filter(Boolean).sort().at(-1) ?? null;
  return (
    <SendToSheet
      label={`Send ${mark.name}`}
      hint={lastVisit ? `A card of the place, with your visit on ${lastVisit}.` : "A card of the place."}
      onClose={onClose}
      onSend={async (thread) => {
        await sendSealed({
          data: {
            thread,
            id: newId(),
            kind: "place",
            place: { id: mark.id, state: mark.state, lat: mark.lat, lon: mark.lon, visitedOn: lastVisit },
          },
        });
      }}
    />
  );
}

const shrinking = new WeakMap<File, { promise: Promise<Prepared>; listeners: Set<(done: number) => void> }>();

/** Send a video (from the camera): it's shrunk right away, while you pick who gets it. */
export function SendVideoSheet({ file, onClose }: { file: File; onClose: () => void }) {
  const [progress, setProgress] = useState(0);
  const [ready, setReady] = useState<Prepared | null>(null);
  const [error, setError] = useState<string | null>(null);
  // Once per video, however often this renders.
  let job = shrinking.get(file);
  if (!job) {
    const listeners = new Set<(done: number) => void>();
    const promise = prepareMedia(file, "video", (done) => listeners.forEach((fn) => fn(done)));
    promise.catch(() => undefined);
    job = { promise, listeners };
    shrinking.set(file, job);
  }
  const prepared = useRef(job.promise);
  useEffect(() => {
    let dead = false;
    const listeners = shrinking.get(file)?.listeners;
    listeners?.add(setProgress);
    prepared.current.then(
      (r) => !dead && setReady(r),
      (err) => !dead && setError(err instanceof Error ? err.message : "Couldn't get the video ready."),
    );
    return () => {
      dead = true;
      listeners?.delete(setProgress);
    };
  }, [file]);
  const hint = error ?? (ready ? `Ready · ${sizeText(ready.blob.size)}${ready.media.seconds ? ` · ${Math.floor(ready.media.seconds / 60)}:${String(ready.media.seconds % 60).padStart(2, "0")}` : ""}` : `Making it smaller… ${Math.round(progress * 100)}%`);
  return (
    <SendToSheet
      label="Send the video"
      hint={hint}
      preview={ready?.thumb || undefined}
      previewKind="video"
      onClose={onClose}
      onSend={async (thread) => {
        // Picked before it was ready: wait for it.
        const r = await prepared.current;
        const result = await sendPrepared(thread, newId(), r);
        if (typeof result === "object") throw new Error(result.error);
      }}
    />
  );
}

function newId() {
  return `m-${Date.now().toString(36)}${Math.random().toString(36).slice(2, 8)}`;
}

/** A JPEG data URL of the image, at most `max` px on its longer side. */
async function jpegOf(blob: Blob, max: number, quality: number) {
  const url = URL.createObjectURL(blob);
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = () => reject(new Error("Couldn't read the card."));
      el.src = url;
    });
    const scale = Math.min(1, max / Math.max(img.naturalWidth, img.naturalHeight));
    const canvas = document.createElement("canvas");
    canvas.width = Math.round(img.naturalWidth * scale);
    canvas.height = Math.round(img.naturalHeight * scale);
    const g = canvas.getContext("2d");
    if (!g) throw new Error("Couldn't read the card.");
    g.fillStyle = "#14160f";
    g.fillRect(0, 0, canvas.width, canvas.height);
    g.drawImage(img, 0, 0, canvas.width, canvas.height);
    return canvas.toDataURL("image/jpeg", quality);
  } finally {
    URL.revokeObjectURL(url);
  }
}

/** Send a picture (a recap card) to friends or trip chats, as a photo message. */
export function SendImageSheet({ label, makeImage, onClose }: { label: string; makeImage: () => Promise<Blob>; onClose: () => void }) {
  const picture = useRef<Promise<{ image: string; thumb: string }> | null>(null);
  const [thumb, setThumb] = useState<string | undefined>();
  if (!picture.current) {
    picture.current = (async () => {
      const blob = await makeImage();
      let image = await jpegOf(blob, 1600, 0.85);
      if (image.length > 690000) image = await jpegOf(blob, 1200, 0.75);
      let small = await jpegOf(blob, 540, 0.78);
      if (small.length > 115000) small = await jpegOf(blob, 400, 0.65);
      return { image, thumb: small };
    })();
    picture.current.catch(() => undefined);
  }
  useEffect(() => {
    let dead = false;
    picture.current!.then((p) => !dead && setThumb(p.thumb)).catch(() => undefined);
    return () => {
      dead = true;
    };
  }, []);
  return (
    <SendToSheet
      label={label}
      hint={thumb ? "Sends as a picture." : "Making the card…"}
      preview={thumb}
      previewKind="card"
      onClose={onClose}
      onSend={async (thread) => {
        const { image, thumb: small } = await picture.current!;
        // Through the lock when that chat is encrypted.
        const { send } = await import("@/lib/chat-outbox");
        await send({ thread, id: newId(), kind: "photo", body: "", thumb: small, image, lat: null, lon: null, takenAt: Date.now() });
      }}
    />
  );
}
