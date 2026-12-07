/**
 * My stickers (the chat's menu, and the Mine tab of the sticker drawer): your own stickers, to send
 * with a tap; make one from a picture; take ones off. They're kept with your account.
 */
import { useEffect, useRef, useState } from "react";
import { ClipboardPaste, Plus, X } from "lucide-react";
import { BottomSheet } from "@/components/sheet";
import { addMySticker, deleteMySticker, loadMyStickers, makeSticker, useMyStickers } from "@/lib/sticker-store";

/** The grid on its own (for the drawer's Mine tab too). Tap a sticker: onSend with its picture. */
export function MyStickerGrid({ onSend, size = 76 }: { onSend?: (image: string) => void; size?: number }) {
  const list = useMyStickers((s) => s.list);
  const images = useMyStickers((s) => s.images);
  const [editing, setEditing] = useState(false);
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState<string | null>(null);
  const pick = useRef<HTMLInputElement | null>(null);
  useEffect(() => {
    void loadMyStickers();
  }, []);

  async function add(file: File) {
    setBusy(true);
    setNote(null);
    try {
      await addMySticker(await makeSticker(file));
    } catch (err) {
      setNote(err instanceof Error ? err.message : "Couldn't make that a sticker.");
    } finally {
      setBusy(false);
    }
  }

  // A sticker copied from Google Photos (or any picture on the clipboard), straight in.
  const canPaste = typeof navigator !== "undefined" && typeof navigator.clipboard?.read === "function";
  async function paste() {
    setNote(null);
    try {
      const items = await navigator.clipboard.read();
      for (const item of items) {
        const type = item.types.find((t) => t.startsWith("image/"));
        if (type) return void (await add(new File([await item.getType(type)], "pasted", { type })));
      }
      setNote("There's no picture on the clipboard. Copy a sticker first (in Google Photos: tap it, then Copy).");
    } catch {
      setNote("Couldn't read the clipboard. Long-press the message box and paste the sticker there instead.");
    }
  }

  return (
    <div>
      <input
        ref={pick}
        type="file"
        accept="image/png,image/webp,image/jpeg,image/gif"
        className="hidden"
        aria-label="A picture for a sticker"
        onChange={(event) => {
          const file = event.target.files?.[0];
          event.target.value = "";
          if (file) void add(file);
        }}
      />
      <ul className="grid gap-2" style={{ gridTemplateColumns: `repeat(auto-fill, minmax(${size}px, 1fr))` }} aria-label="My stickers">
        <li>
          <button
            type="button"
            disabled={busy}
            onClick={() => pick.current?.click()}
            className="flex aspect-square w-full flex-col items-center justify-center gap-1 rounded-xl border border-dashed border-line text-xs text-muted disabled:opacity-50"
          >
            <Plus className="size-5" aria-hidden />
            {busy ? "Making…" : "Add a picture"}
          </button>
        </li>
        {canPaste ? (
          <li>
            <button
              type="button"
              disabled={busy}
              onClick={() => void paste()}
              className="flex aspect-square w-full flex-col items-center justify-center gap-1 rounded-xl border border-dashed border-line text-xs text-muted disabled:opacity-50"
            >
              <ClipboardPaste className="size-5" aria-hidden />
              Paste
            </button>
          </li>
        ) : null}
        {(list ?? []).map((s) => (
          <li key={s.id} className="relative">
            <button
              type="button"
              aria-label={editing ? "Remove this sticker" : "Send this sticker"}
              disabled={!images[s.id] || (!editing && !onSend)}
              onClick={() => (editing ? void deleteMySticker(s.id).catch((err) => setNote(err instanceof Error ? err.message : "Couldn't remove it.")) : images[s.id] && onSend?.(images[s.id]!))}
              className={"grid aspect-square w-full place-items-center rounded-xl p-1 active:scale-95 " + (editing ? "bg-elevated" : "")}
            >
              {images[s.id] ? <img src={images[s.id]} alt="" className="max-h-full max-w-full object-contain drop-shadow" draggable={false} /> : <span className="size-6 animate-pulse rounded-full bg-line" />}
            </button>
            {editing ? (
              <span className="pointer-events-none absolute top-0.5 right-0.5 grid size-5 place-items-center rounded-full bg-ink text-bg" aria-hidden>
                <X className="size-3.5" />
              </span>
            ) : null}
          </li>
        ))}
      </ul>
      {list && !list.length ? <p className="mt-2 text-xs text-faint">Any picture works; a cut-out (a PNG with a see-through background) looks most like a sticker.</p> : null}
      {note ? <p className="mt-2 text-sm text-muted">{note}</p> : null}
      {list?.length ? (
        <button type="button" onClick={() => setEditing((e) => !e)} className="mt-3 h-9 rounded-full border border-line px-4 text-xs">
          {editing ? "Done" : "Edit"}
        </button>
      ) : null}
    </div>
  );
}

export function MyStickersSheet({ onSend, onClose }: { onSend?: (image: string) => void; onClose: () => void }) {
  return (
    <BottomSheet title="My stickers" onClose={onClose} tall>
      <div className="overflow-y-auto px-4 pb-4">
        <p className="mb-3 text-xs text-faint">Your own stickers, for any chat. They're sent as stickers, not photos.</p>
        <MyStickerGrid onSend={onSend} />
      </div>
    </BottomSheet>
  );
}
