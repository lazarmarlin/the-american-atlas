/**
 * The Lyrics board: songs' words kept together (looked up on LRCLIB, or pasted or typed in).
 * Open a song to read it, tap lines to pick them, and send them to a chat as a card; or send the
 * whole song, as this board. Everyone on the board can add songs.
 */
import { useMemo, useState } from "react";
import { ArrowLeft, ArrowUpRight, Music, Pencil, Plus, Search, Send, Trash2 } from "lucide-react";
import type { FoundSong } from "@/lib/lyrics-lookup";
import type { BoardItem } from "@/lib/boards";
import type { BoardApi } from "@/components/board-kinds";
import { Card } from "@/components/board-kinds";
import { SendToSheet } from "@/components/chat-send";
import { sendSealed } from "@/lib/chat-outbox";
import { listenLinks, lyricShareBody, lyricsFromMeta, lyricsToMeta, MAX_LYRICS } from "@/lib/lyrics-share";

const newMessageId = () => `m-${Date.now().toString(36)}${Math.random().toString(36).slice(2, 8)}`;

export function LyricsBoard({ api }: { api: BoardApi }) {
  const songs = api.board.doc.items.filter((i) => i.meta?.song === true);
  const [open, setOpen] = useState<string | null>(null);
  const [editing, setEditing] = useState<BoardItem | "new" | null>(null);
  const song = songs.find((s) => s.id === open) ?? null;

  if (editing) return <SongEditor api={api} song={editing === "new" ? null : editing} onDone={(id) => { setEditing(null); if (id) setOpen(id); }} />;
  if (song) return <SongView api={api} song={song} onBack={() => setOpen(null)} onEdit={() => setEditing(song)} />;

  return (
    <>
      <Card>
        {songs.length ? (
          <ul className="grid gap-1" aria-label="Songs">
            {songs.map((s) => (
              <li key={s.id}>
                <button type="button" onClick={() => setOpen(s.id)} className="flex w-full items-center gap-3 rounded-xl px-2 py-2.5 text-left active:bg-elevated">
                  <span className="grid size-10 shrink-0 place-items-center rounded-full bg-[#c96b9a]/15 text-[#c96b9a]">
                    <Music className="size-5" aria-hidden />
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="block truncate font-medium">{s.text}</span>
                    <span className="block truncate text-sm text-muted">{s.note || "Artist unknown"}</span>
                  </span>
                </button>
              </li>
            ))}
          </ul>
        ) : (
          <p className="text-sm text-muted">No songs yet. Add one: paste or type its words, then send your favorite lines to a chat.</p>
        )}
        {api.canEdit ? (
          <button type="button" onClick={() => setEditing("new")} className="mt-3 flex h-11 w-full items-center justify-center gap-1.5 rounded-full bg-ink text-sm font-semibold text-bg">
            <Plus className="size-4" /> Add a song
          </button>
        ) : null}
      </Card>
    </>
  );
}

function SongEditor({ api, song, onDone }: { api: BoardApi; song: BoardItem | null; onDone: (id: string | null) => void }) {
  const [title, setTitle] = useState(song?.text ?? "");
  const [artist, setArtist] = useState(song?.note ?? "");
  const [words, setWords] = useState(song ? lyricsFromMeta(song.meta) : "");
  const ok = title.trim().length > 0 && words.trim().length > 0;
  // Looking it up on LRCLIB: by what's typed in Song and Artist.
  const [found, setFound] = useState<FoundSong[] | null>(null);
  const [looking, setLooking] = useState(false);
  const [lookNote, setLookNote] = useState<string | null>(null);
  async function lookUp() {
    if (!title.trim() && !artist.trim()) {
      setLookNote("Type the song (and the artist, if you know it) first.");
      return;
    }
    setLooking(true);
    setLookNote(null);
    try {
      const { findLyrics } = await import("@/lib/lyrics-lookup");
      const rows = await findLyrics({ data: { song: title, artist } });
      setFound(rows);
      if (!rows.length) setLookNote("Nothing found. Check the spelling, or paste the words in.");
    } catch (err) {
      setLookNote(err instanceof Error ? err.message : "Couldn't look it up");
    } finally {
      setLooking(false);
    }
  }
  function pick(f: FoundSong) {
    setTitle(f.song);
    setArtist(f.artist);
    setWords(f.instrumental && !f.words ? "(Instrumental)" : f.words.slice(0, MAX_LYRICS));
    setFound(null);
    setLookNote(f.words.length > MAX_LYRICS ? "That's a long one: it's cut to fit." : null);
  }
  function save() {
    if (!ok) return;
    const meta = { song: true, ...lyricsToMeta(words) };
    if (song) {
      api.update(song.id, { text: title.trim().slice(0, 80), note: artist.trim().slice(0, 140), meta });
      onDone(song.id);
    } else {
      const before = new Set(api.items().map((i) => i.id));
      api.add(title.trim().slice(0, 80), { note: artist.trim().slice(0, 140), meta });
      onDone(api.items().find((i) => !before.has(i.id))?.id ?? null);
    }
  }
  return (
    <Card>
      <p className="text-xs font-semibold tracking-wide text-muted uppercase">{song ? "Edit the song" : "Add a song"}</p>
      <label className="mt-2 block text-sm">
        Song
        <input value={title} onChange={(e) => setTitle(e.target.value)} maxLength={80} className="mt-1 h-11 w-full rounded-lg border border-line bg-bg px-3 outline-none" placeholder="Its title" />
      </label>
      <label className="mt-2 block text-sm">
        Artist
        <input value={artist} onChange={(e) => setArtist(e.target.value)} maxLength={140} className="mt-1 h-11 w-full rounded-lg border border-line bg-bg px-3 outline-none" placeholder="Who sings it" />
      </label>
      <button type="button" disabled={looking} onClick={() => void lookUp()} className="mt-3 flex h-10 w-full items-center justify-center gap-1.5 rounded-full border border-line text-sm disabled:opacity-50">
        <Search className="size-4" /> {looking ? "Looking it up…" : "Look up the words"}
      </button>
      {lookNote ? <p className="mt-1.5 text-sm text-muted">{lookNote}</p> : null}
      {found?.length ? (
        <ul className="mt-2 grid gap-1" aria-label="Found songs">
          {found.map((f) => (
            <li key={`${f.id}-${f.song}`}>
              <button type="button" onClick={() => pick(f)} className="w-full rounded-lg border border-line px-3 py-2 text-left active:bg-elevated">
                <span className="block text-sm font-medium">{f.song}</span>
                <span className="block text-xs text-muted">
                  {[f.artist, f.album, f.seconds ? `${Math.floor(f.seconds / 60)}:${String(f.seconds % 60).padStart(2, "0")}` : ""].filter(Boolean).join(" · ")}
                  {f.instrumental ? " · Instrumental" : ""}
                </span>
              </button>
            </li>
          ))}
        </ul>
      ) : null}
      {found?.length ? <p className="mt-1 text-xs text-faint">From LRCLIB, the open lyrics database.</p> : null}
      <label className="mt-2 block text-sm">
        Words
        <textarea
          value={words}
          onChange={(e) => setWords(e.target.value.slice(0, MAX_LYRICS))}
          rows={12}
          className="mt-1 w-full rounded-lg border border-line bg-bg px-3 py-2 leading-relaxed outline-none"
          placeholder="Paste or type the lyrics, a line per line"
        />
      </label>
      <p className="mt-1 text-right text-xs text-faint">
        {words.length.toLocaleString()} / {MAX_LYRICS.toLocaleString()}
      </p>
      <div className="mt-2 flex gap-2">
        <button type="button" onClick={() => onDone(null)} className="h-11 flex-1 rounded-full border border-line text-sm">
          Cancel
        </button>
        <button type="button" disabled={!ok} onClick={save} className="h-11 flex-1 rounded-full bg-ink text-sm font-semibold text-bg disabled:opacity-40">
          Save
        </button>
      </div>
    </Card>
  );
}

function SongView({ api, song, onBack, onEdit }: { api: BoardApi; song: BoardItem; onBack: () => void; onEdit: () => void }) {
  const lines = useMemo(() => lyricsFromMeta(song.meta).split("\n"), [song.meta]);
  const [picked, setPicked] = useState<Set<number>>(new Set());
  const [sending, setSending] = useState<"lines" | null>(null);
  const [note, setNote] = useState<string | null>(null);
  const toggle = (i: number) =>
    setPicked((cur) => {
      const next = new Set(cur);
      if (next.has(i)) next.delete(i);
      else next.add(i);
      return next;
    });
  const pickedLines = [...picked].sort((a, b) => a - b).map((i) => lines[i] ?? "");
  const body = lyricShareBody(song.text, song.note, pickedLines);

  return (
    <>
      <Card>
        <div className="flex items-start gap-2">
          <button type="button" onClick={onBack} aria-label="Back to the songs" className="-ml-2 grid size-9 place-items-center rounded-full active:bg-elevated">
            <ArrowLeft className="size-5" />
          </button>
          <div className="min-w-0 flex-1">
            <h3 className="font-serif text-xl leading-tight">{song.text}</h3>
            <p className="text-sm text-muted">{song.note || "Artist unknown"}</p>
          </div>
          {api.canEdit ? (
            <>
              <button type="button" onClick={onEdit} aria-label="Edit the song" className="grid size-9 place-items-center rounded-full text-muted active:bg-elevated">
                <Pencil className="size-4" />
              </button>
              <button type="button" onClick={() => { api.remove(song.id); onBack(); }} aria-label="Delete the song" className="grid size-9 place-items-center rounded-full text-muted active:bg-elevated">
                <Trash2 className="size-4" />
              </button>
            </>
          ) : null}
        </div>
        <div className="mt-2 flex flex-wrap gap-1.5">
          {listenLinks(song.text, song.note).map((l) => (
            <a key={l.id} href={l.href} target="_blank" rel="noreferrer" className="flex h-8 items-center gap-1 rounded-full border border-line px-2.5 text-xs text-muted">
              {l.label} <ArrowUpRight className="size-3" aria-hidden />
            </a>
          ))}
        </div>
        <p className="mt-3 text-xs text-faint">Tap lines to pick them, then send them to a chat.</p>
        <div className="mt-1" role="group" aria-label="Lyrics">
          {lines.map((line, i) =>
            line.trim() ? (
              <button
                key={i}
                type="button"
                aria-pressed={picked.has(i)}
                onClick={() => toggle(i)}
                className={"block w-full rounded-md px-2 py-1 text-left leading-relaxed " + (picked.has(i) ? "bg-[#c96b9a]/20 font-medium" : "active:bg-elevated")}
              >
                {line}
              </button>
            ) : (
              <div key={i} className="h-4" aria-hidden />
            ),
          )}
        </div>
      </Card>
      {note ? <p className="mx-4 mt-2 text-sm text-muted">{note}</p> : null}
      <div className="sticky bottom-0 mx-4 mt-3 flex gap-2 bg-bg pt-2 pb-3">
        <button
          type="button"
          disabled={!picked.size}
          onClick={() => setSending("lines")}
          className="flex h-11 flex-1 items-center justify-center gap-1.5 rounded-full bg-ink text-sm font-semibold text-bg disabled:opacity-40"
        >
          <Send className="size-4" />
          {picked.size ? `Send ${picked.size} ${picked.size === 1 ? "line" : "lines"}` : "Pick lines to send"}
        </button>
        {picked.size ? (
          <button type="button" onClick={() => setPicked(new Set())} className="h-11 rounded-full border border-line px-4 text-sm">
            Clear
          </button>
        ) : null}
      </div>
      {sending ? (
        <SendToSheet
          label={`Send lines from ${song.text}`}
          hint={body.length >= 490 ? "That's a lot of lines: the card shows as many as fit. Send the whole board for all of it." : "A card with the song and the lines you picked."}
          previewKind="card"
          onClose={() => setSending(null)}
          onSend={async (thread) => {
            await sendSealed({ data: { thread, id: newMessageId(), kind: "text", body } });
            setNote(`Sent ${picked.size} ${picked.size === 1 ? "line" : "lines"}.`);
            setPicked(new Set());
          }}
        />
      ) : null}
    </>
  );
}
