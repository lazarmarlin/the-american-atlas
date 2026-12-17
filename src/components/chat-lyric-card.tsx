// Lines from a song, as a card in a chat (sent from a Lyrics board): the song, the lines, and
// where to listen.
import { ArrowUpRight, Music } from "lucide-react";
import { listenLinks, readLyricShare } from "@/lib/lyrics-share";

export default function ChatLyricCard({ body }: { body: string }) {
  const share = readLyricShare(body);
  if (!share) return <p className="break-words whitespace-pre-line">{body}</p>;
  return (
    <div className="min-w-52 py-0.5" data-testid="lyric-card">
      <div className="flex items-center gap-2">
        <span className="grid size-8 shrink-0 place-items-center rounded-full bg-[#c96b9a]/20 text-[#c96b9a]">
          <Music className="size-4" aria-hidden />
        </span>
        <span className="min-w-0">
          <span className="block truncate text-sm font-semibold leading-tight">{share.song}</span>
          {share.artist ? <span className="block truncate text-xs opacity-75">{share.artist}</span> : null}
        </span>
      </div>
      <blockquote className="mt-2 border-l-2 border-[#c96b9a] pl-2.5 font-serif text-[15px] leading-relaxed italic">
        {share.lines.map((line, i) => (line.trim() ? <p key={i}>{line}</p> : <div key={i} className="h-2" aria-hidden />))}
      </blockquote>
      <div className="mt-2 flex flex-wrap gap-x-3 gap-y-1 text-xs opacity-80">
        {listenLinks(share.song, share.artist).map((l) => (
          <a key={l.id} href={l.href} target="_blank" rel="noreferrer" className="inline-flex items-center gap-0.5 underline-offset-2 hover:underline">
            {l.label} <ArrowUpRight className="size-3" aria-hidden />
          </a>
        ))}
      </div>
    </div>
  );
}
