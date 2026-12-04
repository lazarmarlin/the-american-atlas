/**
 * Photo previews kept on R2 come as links (messages.ts › listThread). The phone turns each into the
 * picture itself (a data: URL) once, so the chat it keeps works offline and the link going stale
 * (after two days) doesn't matter. One that can't be fetched stays a link and is asked for again.
 */
import type { ChatMessage } from "@/lib/messages";

const got = new Map<string, string>();

async function inline(url: string): Promise<string> {
  const res = await fetch(url);
  if (!res.ok) throw new Error(String(res.status));
  const blob = await res.blob();
  return new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = () => reject(reader.error ?? new Error("Couldn't read the preview"));
    reader.readAsDataURL(blob);
  });
}

export async function inlineThumbs(rows: ChatMessage[]): Promise<ChatMessage[]> {
  const todo = rows.filter((r) => /^https?:\/\//.test(r.thumb ?? "") && !got.has(r.id));
  for (let i = 0; i < todo.length; i += 6) {
    await Promise.all(
      todo.slice(i, i + 6).map(async (r) => {
        try {
          got.set(r.id, await inline(r.thumb));
        } catch {
          /* stays a link */
        }
      }),
    );
  }
  return rows.map((r) => (/^https?:\/\//.test(r.thumb ?? "") && got.has(r.id) ? { ...r, thumb: got.get(r.id)! } : r));
}
