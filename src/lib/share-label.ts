import type { Shared } from "@/lib/share-in";

/** What the send sheet calls it: "Send the video", "Send 3 files"… */
export function sharedLabel(got: Shared) {
  const photos = got.images?.length ?? 0;
  const files = got.files ?? [];
  const videos = files.filter((f) => f.type.startsWith("video/")).length;
  const others = files.length - videos;
  const parts: string[] = [];
  if (photos) parts.push(photos > 1 ? `${photos} photos` : "the photo");
  if (videos) parts.push(videos > 1 ? `${videos} videos` : "the video");
  if (others) parts.push(others > 1 ? `${others} files` : files.length === 1 ? "the file" : "1 file");
  if (!parts.length) return "Send to a chat";
  const list = parts.length > 1 ? `${parts.slice(0, -1).join(", ")} and ${parts.at(-1)}` : parts[0]!;
  return `Send ${list}`;
}
