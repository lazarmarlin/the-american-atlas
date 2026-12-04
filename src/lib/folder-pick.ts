/**
 * Picking a whole folder in the Android app (FolderPlugin.java): Signal's on-device backups are a
 * SignalBackups folder, not one file, and the web page's own folder picker doesn't work inside the
 * app. The folder's files come back by path, each read a piece at a time through the plugin.
 */
import { registerPlugin } from "@capacitor/core";
import type { ByteSource } from "@/lib/signal-stream";

type FolderNative = {
  pick: () => Promise<{ name: string; files: { path: string; uri: string; size: number }[] }>;
  read: (o: { uri: string; offset: number; length: number }) => Promise<{ data: string }>;
};

const Folder = registerPlugin<FolderNative>("Folder");

export type FolderEntry = { size: number; open: () => Promise<Uint8Array>; source: () => Promise<ByteSource> };
export type PickedFolder = { name: string; entries: Map<string, FolderEntry> };

const PIECE = 4 * 1024 * 1024;

function unb64(s: string) {
  const bin = atob(s);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

async function readPiece(uri: string, offset: number, length: number) {
  return unb64((await Folder.read({ uri, offset, length })).data);
}

export async function pickFolder(): Promise<PickedFolder> {
  const got = await Folder.pick();
  const entries = new Map<string, FolderEntry>();
  for (const f of got.files) {
    entries.set(f.path, {
      size: f.size,
      open: async () => {
        const parts: Uint8Array[] = [];
        for (let at = 0; at < f.size || at === 0; at += PIECE) {
          const piece = await readPiece(f.uri, at, Math.min(PIECE, Math.max(1, f.size - at)));
          parts.push(piece);
          if (!piece.length || f.size === 0) break;
        }
        const out = new Uint8Array(parts.reduce((n, p) => n + p.length, 0));
        let o = 0;
        for (const p of parts) {
          out.set(p, o);
          o += p.length;
        }
        return out;
      },
      source: async () => ({
        size: f.size,
        chunks: async function* () {
          for (let at = 0; at < f.size; at += PIECE) yield await readPiece(f.uri, at, Math.min(PIECE, f.size - at));
        },
      }),
    });
  }
  return { name: got.name, entries };
}
