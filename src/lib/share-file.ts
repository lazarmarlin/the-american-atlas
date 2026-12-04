import { nativeApp } from "@/lib/native";

/** Hand a text file to the phone's share sheet (the app), or download it (website). */
export async function shareTextFile(filename: string, text: string, mime: string, title: string): Promise<"shared" | "saved"> {
  if (nativeApp) {
    const [{ Filesystem, Directory, Encoding }, { Share }] = await Promise.all([import("@capacitor/filesystem"), import("@capacitor/share")]);
    const file = await Filesystem.writeFile({ path: filename, data: text, directory: Directory.Cache, encoding: Encoding.UTF8 });
    await Share.share({ title, files: [file.uri], dialogTitle: title });
    return "shared";
  }
  const url = URL.createObjectURL(new Blob([text], { type: mime }));
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  a.click();
  window.setTimeout(() => URL.revokeObjectURL(url), 10_000);
  return "saved";
}

/** Hand a photo (a data URL) to the phone's share sheet (save it, send it), or download it (website). */
export async function sharePhoto(filename: string, dataUrl: string, title: string): Promise<"shared" | "saved"> {
  if (nativeApp) {
    const [{ Filesystem, Directory }, { Share }] = await Promise.all([import("@capacitor/filesystem"), import("@capacitor/share")]);
    const file = await Filesystem.writeFile({ path: safeName(filename), data: dataUrl.split(",")[1] ?? "", directory: Directory.Cache });
    await Share.share({ title, files: [file.uri], dialogTitle: title });
    return "shared";
  }
  const a = document.createElement("a");
  a.href = dataUrl;
  a.download = safeName(filename);
  a.click();
  return "saved";
}

/** Hand any file to the phone's share sheet (save it to Files or Drive, send it), or download it (website). */
export async function shareBlob(filename: string, blob: Blob, title: string): Promise<"shared" | "saved"> {
  const name = safeName(filename);
  if (nativeApp) {
    const [{ Filesystem, Directory }, { Share }] = await Promise.all([import("@capacitor/filesystem"), import("@capacitor/share")]);
    // A piece at a time (3 MB, a multiple of 3 so each piece's base64 joins up): a big backup never sits in memory as text.
    const piece = 3 * 1024 * 1024;
    let uri = "";
    for (let at = 0; at < blob.size || at === 0; at += piece) {
      const data = await blobToBase64(blob.slice(at, at + piece));
      if (at === 0) uri = (await Filesystem.writeFile({ path: name, data, directory: Directory.Cache })).uri;
      else await Filesystem.appendFile({ path: name, data, directory: Directory.Cache });
      if (blob.size === 0) break;
    }
    await Share.share({ title, files: [uri], dialogTitle: title });
    return "shared";
  }
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = name;
  a.click();
  window.setTimeout(() => URL.revokeObjectURL(url), 60_000);
  return "saved";
}

function blobToBase64(blob: Blob) {
  return new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result).split(",")[1] ?? "");
    reader.onerror = () => reject(reader.error ?? new Error("Couldn't read the file"));
    reader.readAsDataURL(blob);
  });
}

/** A file name that's safe on the phone's storage. */
function safeName(name: string) {
  return [...name].map((c) => (c.charCodeAt(0) < 32 || '\\/:*?"<>|'.includes(c) ? "_" : c)).join("").slice(0, 100) || "file";
}

/**
 * A file someone sent in a chat: downloaded, unpacked if it was packed, then
 * handed to the phone's share sheet (open it in another app or save it) on
 * the app, or downloaded on the website.
 */
export async function openSentFile(link: string, name: string, type: string, gz: boolean): Promise<"shared" | "saved"> {
  const res = await fetch(link);
  if (!res.ok) throw new Error(res.status === 404 ? "That file is gone." : "Couldn't download it.");
  let blob = await res.blob();
  if (gz) {
    const { unpackFile } = await import("@/lib/video-shrink");
    blob = await unpackFile(blob, type);
  } else if (type) blob = new Blob([blob], { type });
  const filename = safeName(name);
  if (nativeApp) {
    const [{ Filesystem, Directory }, { Share }] = await Promise.all([import("@capacitor/filesystem"), import("@capacitor/share")]);
    const file = await Filesystem.writeFile({ path: filename, data: await blobToBase64(blob), directory: Directory.Cache });
    await Share.share({ title: name, files: [file.uri], dialogTitle: `Open ${name}` });
    return "shared";
  }
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  a.click();
  window.setTimeout(() => URL.revokeObjectURL(url), 30_000);
  return "saved";
}
