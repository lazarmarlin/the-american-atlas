/**
 * A file the server keeps (a full photo, a voice note, a wallpaper): asked for
 * as a link and downloaded straight from Cloudflare R2, then handed on as a
 * data: URL exactly like before (saving it, adding it to the map, caching it
 * on the phone all keep working). See src/lib/files.server.ts.
 *
 * Falls back to having the server send the file itself: an older server
 * (it ignores `link` and sends it anyway), a file still in the database, or a
 * download R2 refuses (no CORS setting yet, no signal).
 */
export async function getFile(ask: (link: boolean) => Promise<{ image: string }>): Promise<string> {
  const first = await ask(true);
  const link = first.image;
  if (!/^https?:\/\//.test(link)) return link;
  try {
    const res = await fetch(link);
    if (!res.ok) throw new Error(String(res.status));
    const blob = await res.blob();
    return await new Promise<string>((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(String(reader.result));
      reader.onerror = () => reject(reader.error ?? new Error("Couldn't read the file"));
      reader.readAsDataURL(blob);
    });
  } catch {
    return (await ask(false)).image;
  }
}
